package servidor

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"firmopolis/ponte/internal/acoesbots"
	"github.com/coder/websocket"
)

func TestBotsSomenteNaSessaoAutorizada(t *testing.T) {
	var envios atomic.Int32
	prov := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth/session" {
			w.WriteHeader(401)
			return
		}
		envios.Add(1)
		fmt.Fprint(w, `{"thread":"segredo-da-conversa","reply":"Recebi!"}`)
	}))
	defer prov.Close()
	dir := t.TempDir()
	destino := acoesbots.Destino{Provedor: "MausBot", Nome: "Pesquisa", URL: prov.URL + "/hooks/api/bots/123/messages", Chave: strings.Repeat("q", 36)}
	cfg := acoesbots.Config{Origem: origemApp, Destinos: []acoesbots.Destino{destino}}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		t.Fatal(err)
	}
	arquivo := filepath.Join(dir, acoesbots.Arquivo)
	const outra = "https://outro.exemplo.org"
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp, outra} }, AcoesBots: func() string { return arquivo }}, true)
	abrir := func(origem string) *websocket.Conn {
		c, _, err := a.conectarNavegador(t, origem, Subprotocolo, "token."+tokenTeste)
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	pedir := func(c *websocket.Conn, tipo, alvo, esperado string) map[string]any {
		escrever(t, c, fmt.Sprintf(`{"v":1,"id":"0123456789abcdef","tipo":"bots_%s","acao":"%s","texto":"teste"}`, tipo, alvo))
		m := lerTipo(t, c, "bots_resultado")
		b, _ := json.Marshal(m)
		if strings.Contains(string(b), destino.Chave) || strings.Contains(string(b), destino.URL) || strings.Contains(string(b), "segredo-da-conversa") {
			t.Fatal("vazou dado privado")
		}
		if m["estado"] != esperado {
			t.Fatalf("%s, veio %v", esperado, m["estado"])
		}
		return m
	}
	pedir(abrir(outra), "listar", "", "desligado")
	c := abrir(origemApp)
	m := pedir(c, "listar", "", "pronto")
	alvo := m["destinos"].([]any)[0].(map[string]any)
	id := alvo["id"].(string)
	v := alvo["vinculo"].(string)
	outro := pedir(abrir(origemApp), "listar", "", "pronto")["destinos"].([]any)[0].(map[string]any)
	alterado := destino
	alterado.Chave += "x"
	if len(v) != 64 || v != outro["vinculo"] || id == outro["id"] || v == vinculoBot(outra, destino) || v == vinculoBot(origemApp, alterado) {
		t.Fatal("vínculo deve identificar exclusivamente a configuração, sem substituir o id da sessão")
	}
	pedir(c, "enviar", v, "desligado")
	pedir(abrir(origemApp), "enviar", id, "desligado")
	pedir(c, "enviar", id, "resposta")
	if err := os.Remove(arquivo); err != nil {
		t.Fatal(err)
	}
	pedir(c, "enviar", id, "desligado")
	if envios.Load() != 1 {
		t.Fatal("envio fora da sessão")
	}
}

func TestDebateRestrito(t *testing.T) {
	dir := t.TempDir()
	const outra = "https://outra.exemplo.org"
	cfg := acoesbots.Config{Origem: origemApp, ModeloLocal: "teste:1b"}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp, outra} }, AcoesBots: func() string { return filepath.Join(dir, acoesbots.Arquivo) }}, true)
	// Nenhuma conexão ao Ollama, mesmo se o desenvolvedor já tiver um modelo instalado.
	a.s.debateAtivo.Store(true)
	for origem, esperado := range map[string]string{outra: "desligado", origemApp: "ocupado"} {
		c, _, err := a.conectarNavegador(t, origem, Subprotocolo, "token."+tokenTeste)
		if err != nil {
			t.Fatal(err)
		}
		escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"bots_preparar","texto":"indevido"}`)
		if lerTipo(t, c, "bots_resultado")["estado"] != "invalido" {
			t.Fatal("preparo com texto")
		}
		escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"bots_preparar"}`)
		if lerTipo(t, c, "bots_resultado")["estado"] != esperado {
			t.Fatal("preparo sem autorização ou concorrente")
		}
		escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"bots_debater","texto":"pauta privada"}`)
		if lerTipo(t, c, "bots_resultado")["estado"] != esperado {
			t.Fatal("debate curto sem autorização ou concorrente")
		}
		escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"bots_debater","acao":"duas_rodadas","texto":"pauta privada"}`)
		m := lerTipo(t, c, "bots_resultado")
		if m["estado"] != esperado || m["texto"] != nil || m["destinos"] != nil {
			t.Fatal("resposta inesperada")
		}
	}
}

// O que o navegador recebe do perfil é só o nome fixo dos provedores: uma chave colada no
// lugar do modelo não vai para a tela.
func TestPerfilNaoExpoeSegredoNaTela(t *testing.T) {
	dir := t.TempDir()
	const segredo = "CHAVE_COLADA_NO_LUGAR_DO_MODELO"
	cfg := acoesbots.Config{Origem: origemApp, Externo: &acoesbots.Perfil{Lia: "minimax:" + segredo, Bento: "codex"}}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp} }}, true)
	a.s.op.AcoesBots = func() string { return filepath.Join(dir, acoesbots.Arquivo) }
	c, _, err := a.conectarNavegador(t, origemApp, Subprotocolo, "token."+tokenTeste)
	if err != nil {
		t.Fatal(err)
	}
	escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"bots_perfil"}`)
	m := lerTipo(t, c, "bots_resultado")
	if m["estado"] != "perfil" || m["texto"] != "Lia · MiniMax / Bento · Codex" {
		t.Fatalf("o perfil na tela não pode levar o texto do motor: %v", m)
	}
}

// Exercita a carga pelo WebSocket da ponte sem consultar a configuração de uso.
func TestPreparoReal(t *testing.T) {
	modelo := os.Getenv("PONTE_TESTE_OLLAMA")
	if modelo == "" {
		t.Skip("defina PONTE_TESTE_OLLAMA para carregar um modelo instalado")
	}
	dir := t.TempDir()
	if err := acoesbots.Gravar(dir, acoesbots.Config{Origem: origemApp, ModeloLocal: modelo}); err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp} }, AcoesBots: func() string { return filepath.Join(dir, acoesbots.Arquivo) }}, true)
	c, _, err := a.conectarNavegador(t, origemApp, Subprotocolo, "token."+tokenTeste)
	if err != nil {
		t.Fatal(err)
	}
	escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"bots_preparar"}`)
	ctx, cancelar := context.WithTimeout(context.Background(), 305*time.Second)
	defer cancelar()
	for _, estado := range []string{"preparando", "preparado"} {
		for {
			_, dados, err := c.Read(ctx)
			if err != nil {
				t.Fatal(err)
			}
			var r retornoBot
			if json.Unmarshal(dados, &r) != nil || r.Tipo != "bots_resultado" {
				continue
			}
			if r.ID != "0123456789abcdef" || r.Estado != estado || r.Texto != "" {
				t.Fatalf("esperava %s, veio %s", estado, r.Estado)
			}
			break
		}
	}
}

func TestPerfilExternoPorSessao(t *testing.T) {
	dir := t.TempDir()
	cfg := acoesbots.Config{Origem: origemApp, Externo: &acoesbots.Perfil{Lia: "codex", Bento: "agy"}}
	gravar := func() {
		if err := acoesbots.Gravar(dir, cfg); err != nil {
			t.Fatal(err)
		}
	}
	gravar()
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp} }, AcoesBots: func() string { return filepath.Join(dir, acoesbots.Arquivo) }}, true)
	a.s.debateAtivo.Store(true)
	c, _, err := a.conectarNavegador(t, origemApp, Subprotocolo, "token."+tokenTeste)
	if err != nil {
		t.Fatal(err)
	}
	conferir := func(tipo, esperado string) {
		escrever(t, c, `{"v":1,"id":"0123456789abcdef","tipo":"`+tipo+`","acao":"curto"}`)
		m := lerTipo(t, c, "bots_resultado")
		if m["estado"] != esperado || esperado == "perfil" && m["texto"] != cfg.Externo.Rotulo() {
			t.Fatal(tipo, m["estado"])
		}
	}
	conferir("bots_debater", "desligado")
	conferir("bots_externo", "desligado")
	conferir("bots_perfil", "perfil")
	cfg.Externo.Bento = "claude"
	gravar()
	conferir("bots_externo", "desligado")
	conferir("bots_perfil", "perfil")
	conferir("bots_externo", "ocupado")
	conferir("bots_externo", "desligado")
}

func TestCotasEnviosConsultasEDebates(t *testing.T) {
	var envios atomic.Int32
	prov := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth/session" {
			w.WriteHeader(401)
			return
		}
		envios.Add(1)
		fmt.Fprint(w, `{"thread":"t1","reply":"ok"}`)
	}))
	defer prov.Close()
	dir := t.TempDir()
	destino := acoesbots.Destino{Provedor: "MausBot", Nome: "Pesquisa", URL: prov.URL + "/hooks/api/bots/123/messages", Chave: strings.Repeat("q", 36)}
	cfg := acoesbots.Config{
		Origem:      origemApp,
		ModeloLocal: "teste:1b",
		Destinos:    []acoesbots.Destino{destino},
		Cotas:       &acoesbots.Cotas{EnviosPorMinuto: 1, EnviosPorDia: 2, DebatesPorHora: 1, DebatesPorDia: 1, ConsultasPorMin: 4},
	}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp} }, AcoesBots: func() string { return filepath.Join(dir, acoesbots.Arquivo) }}, true)
	agora := time.Date(2026, 12, 16, 10, 0, 0, 0, time.Local)
	a.s.bots.agora = func() time.Time { return agora }

	c, _, err := a.conectarNavegador(t, origemApp, Subprotocolo, "token."+tokenTeste)
	if err != nil {
		t.Fatal(err)
	}
	// 1) bots_cotas devolve os tetos configurados (consulta 1/4)
	escrever(t, c, `{"v":1,"id":"cotas00000000001","tipo":"bots_cotas"}`)
	m := lerTipo(t, c, "bots_resultado")
	if m["estado"] != "cotas" || m["cotas"] == nil {
		t.Fatalf("esperava estado cotas, veio %v", m)
	}
	// 2) bots_listar (consulta 2/4)
	escrever(t, c, `{"v":1,"id":"listar0000000001","tipo":"bots_listar"}`)
	m = lerTipo(t, c, "bots_resultado")
	if m["estado"] != "pronto" {
		t.Fatalf("listar falhou: %v", m)
	}
	alvo := m["destinos"].([]any)[0].(map[string]any)["id"].(string)

	// 3) 1º envio entra na cota (1/1 por minuto)
	escrever(t, c, fmt.Sprintf(`{"v":1,"id":"enviar0000000001","tipo":"bots_enviar","acao":"%s","texto":"oi"}`, alvo))
	m = lerTipo(t, c, "bots_resultado")
	if m["estado"] != "resposta" {
		t.Fatalf("1º envio falhou: %v", m)
	}
	// 2º envio após 2 s (passa do 1/s, mas estoura cota de 1/min)
	a.s.ultimaAcaoBot.Store(0)
	escrever(t, c, fmt.Sprintf(`{"v":1,"id":"enviar0000000002","tipo":"bots_enviar","acao":"%s","texto":"oi 2"}`, alvo))
	m = lerTipo(t, c, "bots_resultado")
	if m["estado"] != "cota" {
		t.Fatalf("esperava cota no 2º envio, veio %v", m["estado"])
	}
	// Avança 2 minutos: libera envio/min, mas estoura cota diária no 3º envio
	agora = agora.Add(2 * time.Minute)
	a.s.ultimaAcaoBot.Store(0)
	escrever(t, c, fmt.Sprintf(`{"v":1,"id":"enviar0000000003","tipo":"bots_enviar","acao":"%s","texto":"oi 3"}`, alvo))
	if lerTipo(t, c, "bots_resultado")["estado"] != "resposta" {
		t.Fatal("envio após janela de 1 min deveria passar")
	}
	agora = agora.Add(2 * time.Minute)
	a.s.ultimaAcaoBot.Store(0)
	escrever(t, c, fmt.Sprintf(`{"v":1,"id":"enviar0000000004","tipo":"bots_enviar","acao":"%s","texto":"oi 4"}`, alvo))
	if lerTipo(t, c, "bots_resultado")["estado"] != "cota" {
		t.Fatal("3º envio no dia deveria estourar cota diária (2)")
	}
	if envios.Load() != 2 {
		t.Fatalf("esperava 2 envios reais, foram %d", envios.Load())
	}

	// 4) Limite de consultas (bots_listar / bots_nova / bots_cotas): 4 por minuto
	for i := 0; i < 4; i++ {
		escrever(t, c, fmt.Sprintf(`{"v":1,"id":"nova00000000000%d","tipo":"bots_nova","acao":"%s"}`, i, alvo))
		if st := lerTipo(t, c, "bots_resultado")["estado"]; st != "nova" {
			t.Fatalf("consulta %d deveria passar, veio %v", i, st)
		}
	}
	escrever(t, c, fmt.Sprintf(`{"v":1,"id":"nova000000000099","tipo":"bots_nova","acao":"%s"}`, alvo))
	if st := lerTipo(t, c, "bots_resultado")["estado"]; st != "cota" {
		t.Fatalf("5ª consulta no minuto deveria retornar cota, veio %v", st)
	}

	// 5) Virada do dia zera cota diária de envios
	agora = agora.Add(24 * time.Hour)
	a.s.ultimaAcaoBot.Store(0)
	escrever(t, c, fmt.Sprintf(`{"v":1,"id":"enviar0000000005","tipo":"bots_enviar","acao":"%s","texto":"novo dia"}`, alvo))
	if st := lerTipo(t, c, "bots_resultado")["estado"]; st != "resposta" {
		t.Fatalf("virada de dia deveria liberar cota, veio %v", st)
	}
}

func TestCancelarDebateLiberaSala(t *testing.T) {
	dir := t.TempDir()
	cfg := acoesbots.Config{Origem: origemApp, ModeloLocal: "teste:1b"}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Origens: func() []string { return []string{origemApp} }, AcoesBots: func() string { return filepath.Join(dir, acoesbots.Arquivo) }}, true)
	c1, _, err := a.conectarNavegador(t, origemApp, Subprotocolo, "token."+tokenTeste)
	if err != nil {
		t.Fatal(err)
	}
	c2, _, err := a.conectarNavegador(t, origemApp, Subprotocolo, "token."+tokenTeste)
	if err != nil {
		t.Fatal(err)
	}
	// Simula um debate ativo pertencente a outro cliente com contexto cancelável
	ctxDebate, cancelar := context.WithCancel(context.Background())
	defer cancelar()
	a.s.debateAtivo.Store(true)
	if motivo := a.s.bots.iniciarDebate(nil, "debateativo00001", cfg.CotasEfetivas(), false, cancelar); motivo != "" {
		t.Fatalf("não iniciou debate simulado: %s", motivo)
	}
	// Outro cliente consulta cotas e vê debate_ativo=true
	escrever(t, c2, `{"v":1,"id":"cotas00000000010","tipo":"bots_cotas"}`)
	m := lerTipo(t, c2, "bots_resultado")
	cotas := m["cotas"].(map[string]any)
	if cotas["debate_ativo"] != true {
		t.Fatalf("esperava debate_ativo=true, veio %v", cotas)
	}
	// Outro cliente cancela o debate preso e libera a sala imediatamente
	escrever(t, c2, `{"v":1,"id":"cancelar00000001","tipo":"bots_cancelar_debate"}`)
	m = lerTipo(t, c2, "bots_resultado")
	if m["estado"] != "cancelado" {
		t.Fatalf("esperava cancelado, veio %v", m)
	}
	if ctxDebate.Err() == nil {
		t.Fatal("cancelamento deveria encerrar o contexto do debate ativo")
	}
	if a.s.debateAtivo.Load() {
		t.Fatal("debateAtivo deveria voltar para false")
	}
	// Novo cancelamento sem debate ativo devolve ocioso
	escrever(t, c1, `{"v":1,"id":"cancelar00000002","tipo":"bots_cancelar_debate"}`)
	if st := lerTipo(t, c1, "bots_resultado")["estado"]; st != "ocioso" {
		t.Fatalf("esperava ocioso sem debate ativo, veio %v", st)
	}
}
