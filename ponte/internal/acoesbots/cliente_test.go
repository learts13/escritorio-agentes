package acoesbots

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestWebhookAssinado(t *testing.T) {
	const id = "ffacbbf42d9a496b982d56b9f8e10de1"
	chave := "whsec_" + base64.StdEncoding.EncodeToString(make([]byte, 32))
	var chamadas atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		corpo, _ := io.ReadAll(r.Body)
		mac := hmac.New(sha256.New, []byte(chave))
		fmt.Fprintf(mac, "%s.%s.", r.Header.Get("X-OpenBot-Timestamp"), id)
		mac.Write(corpo)
		if r.Header.Get("X-OpenBot-Signature") != "sha256="+hex.EncodeToString(mac.Sum(nil)) || r.Header.Get("X-OpenBot-Delivery-Id") != id || r.Header.Get("Authorization") != "" || r.Method != "POST" {
			t.Error("assinatura ou metadados")
		}
		var payload struct {
			Type string
			Data struct{ Message string }
		}
		if json.Unmarshal(corpo, &payload) != nil || payload.Type != "firmopolis.task" || payload.Data.Message != "separar A & B" {
			t.Error("evento inesperado")
		}
		if chamadas.Add(1) == 1 {
			w.WriteHeader(202)
		} else {
			w.WriteHeader(200)
		}
		fmt.Fprint(w, chave)
	}))
	defer srv.Close()
	d := Destino{"Triagem", "OpenBot", srv.URL + "/v1/webhooks/abc-123", chave}
	var c Conversa
	for _, esperado := range []string{"recebido", "duplicado"} {
		if estado, tela := c.Executar(context.Background(), d, "bots_enviar", id, "separar A & B"); estado != esperado || tela != "" {
			t.Fatal("resposta do webhook")
		}
	}
	if chamadas.Load() != 2 {
		t.Fatal("envio repetido")
	}
}

func TestMausBotConversa(t *testing.T) {
	chave := strings.Repeat("m", 36)
	var chamadas atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth/session" {
			w.WriteHeader(401)
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+chave {
			t.Error("sem chave")
		}
		n := chamadas.Add(1)
		if n == 1 || n == 4 {
			var p struct {
				Message, Thread string
				Wait            int
			}
			if r.Method != "POST" || json.NewDecoder(r.Body).Decode(&p) != nil || p.Wait != 6 || p.Message != "oi" || n == 1 && p.Thread != "" || n == 4 && p.Thread != "abc/1" {
				t.Error("conversa incorreta")
			}
		} else if r.Method != "GET" || r.URL.Query().Get("thread") != "abc/1" {
			t.Error("consulta incorreta")
		}
		switch n {
		case 1:
			w.WriteHeader(202)
			fmt.Fprint(w, `{"thread":"abc/1","status":"working"}`)
		case 2:
			w.WriteHeader(202)
			fmt.Fprint(w, `{"thread":"abc/1","status":"needs_approval"}`)
		default:
			fmt.Fprintf(w, `{"thread":"abc/1","reply":"Olá %s"}`, chave)
		}
	}))
	defer srv.Close()
	d := Destino{"Pesquisa", "MausBot", srv.URL + "/hooks/api/bots/123/messages", chave}
	var c Conversa
	for _, x := range []struct{ acao, texto, estado string }{
		{"consultar", "", "invalido"}, {"enviar", "oi", "working"}, {"enviar", "oi", "invalido"}, {"consultar", "", "needs_approval"}, {"consultar", "", "resposta"}, {"enviar", "oi", "resposta"},
	} {
		estado, texto := c.Executar(context.Background(), d, "bots_"+x.acao, "id", x.texto)
		if estado != x.estado || strings.Contains(texto, chave) || estado == "resposta" && !strings.Contains(texto, "Olá") {
			t.Fatalf("esperava %s, veio %s", x.estado, estado)
		}
	}
	if chamadas.Load() != 4 {
		t.Fatal("chamadas indevidas")
	}
}

func TestDestinosERecusas(t *testing.T) {
	chave := strings.Repeat("k", 40)
	for _, ruim := range []string{"http://fora.exemplo/hooks/api/bots/1/messages", "https://ok.exemplo/api/bots", "https://ok.exemplo/hooks/api/bots/../messages", "https://ok.exemplo/hooks/api/bots/1/messages?x=y", "https://login@ok.exemplo/hooks/api/bots/1/messages"} {
		if (Destino{"Pesquisa", "MausBot", ruim, chave}).valido() {
			t.Fatal("destino indevido")
		}
	}
	for codigo, esperado := range map[int]string{302: "incerto", 401: "recusado", 403: "recusado", 429: "ocupado", 503: "incerto", 200: "incerto"} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/outro" {
				t.Error("seguiu redirect")
			}
			w.Header().Set("Location", "/outro")
			w.WriteHeader(codigo)
			fmt.Fprint(w, chave)
		}))
		var c Conversa
		d := Destino{"Pesquisa", "MausBot", srv.URL + "/hooks/api/bots/1/messages", chave}
		estado, texto := c.Executar(context.Background(), d, "bots_enviar", "id", "oi")
		srv.Close()
		if estado != esperado || texto != "" {
			t.Fatalf("%d: %s", codigo, estado)
		}
	}
}

func TestListaPrivadaDeDestinos(t *testing.T) {
	dir := t.TempDir()
	bot := Destino{"Pesquisa", "MausBot", "https://bot.exemplo/hooks/api/bots/123/messages", strings.Repeat("b", 40)}
	outro := func(nome, chave string) Destino {
		d := bot
		d.Nome, d.Chave = nome, chave
		return d
	}
	for _, d := range []Destino{
		outro("pesquisa", strings.Repeat("s", 40)),
		outro("Equipe "+bot.Chave, strings.Repeat("s", 40)),
		outro("A", "omb_sess_"+strings.Repeat("a", 43)),
		outro("B", "dmf_"+strings.Repeat("a", 43)),
		outro("C", "whsec_"+strings.Repeat("a", 44)),
		outro("D", "sk-"+strings.Repeat("a", 36)),
		outro("E", "AIza"+strings.Repeat("a", 36)),
		outro("F", "ghp_"+strings.Repeat("a", 36)),
	} {
		if err := Gravar(dir, Config{Origem: "https://firma.exemplo", Destinos: []Destino{bot, d}}); err != nil {
			t.Fatal(err)
		}
		if _, err := Ler(filepath.Join(dir, Arquivo)); err == nil || strings.Contains(err.Error(), bot.Chave) {
			t.Fatal("lista inválida aceita ou chave exposta")
		}
	}
}

func TestCotasValidacaoEDefaults(t *testing.T) {
	dir := t.TempDir()
	padrao := (Config{Origem: "https://firma.exemplo", ModeloLocal: "gemma3:4b"}).CotasEfetivas()
	if padrao.EnviosPorMinuto != 6 || padrao.EnviosPorDia != 60 || padrao.DebatesPorHora != 6 || padrao.DebatesPorDia != 20 || padrao.ConsultasPorMin != 30 {
		t.Fatalf("cotas padrão inesperadas: %+v", padrao)
	}
	for _, ruim := range []Cotas{
		{EnviosPorMinuto: -1},
		{EnviosPorDia: 5000},
		{DebatesPorHora: 100},
		{DebatesPorDia: 500},
		{ConsultasPorMin: 999},
	} {
		if err := Gravar(dir, Config{Origem: "https://firma.exemplo", ModeloLocal: "gemma3:4b", Cotas: &ruim}); err != nil {
			t.Fatal(err)
		}
		if _, err := Ler(filepath.Join(dir, Arquivo)); err == nil {
			t.Fatalf("aceitou cota inválida: %+v", ruim)
		}
	}
	ok := Cotas{EnviosPorMinuto: 3, EnviosPorDia: 12, DebatesPorHora: 2, DebatesPorDia: 5, ConsultasPorMin: 15}
	if err := Gravar(dir, Config{Origem: "https://firma.exemplo", ModeloLocal: "gemma3:4b", Cotas: &ok}); err != nil {
		t.Fatal(err)
	}
	lido, err := Ler(filepath.Join(dir, Arquivo))
	if err != nil || lido.CotasEfetivas() != ok {
		t.Fatalf("cotas válidas não carregaram: err=%v cotas=%+v", err, lido.CotasEfetivas())
	}
}

func TestMausBotRecusaEscopoAmploNaIntrospeccao(t *testing.T) {
	chave := strings.Repeat("m", 36)
	for _, caso := range []struct {
		nome     string
		status   int
		corpo    string
		esperado string
		envios   int32
	}{
		{"admin", 200, `{"kind":"bot","scopes":["client","admin"]}`, "recusado", 0},
		{"sessao", 200, `{"kind":"session","scopes":["client"]}`, "recusado", 0},
		{"actsAsMe", 200, `{"kind":"bot","scopes":["bot"],"actsAsMe":true}`, "recusado", 0},
		{"acts_as_owner", 200, `{"kind":"bot","scopes":["bot"],"acts_as_owner":true}`, "recusado", 0},
		{"bot_dedicado_401", 401, `{"error":"unauthorized"}`, "resposta", 1},
		{"bot_dedicado_404", 404, `not found`, "resposta", 1},
		{"bot_dedicado_200", 200, `{"kind":"bot","scopes":["bot"],"actsAsMe":false}`, "resposta", 1},
	} {
		t.Run(caso.nome, func(t *testing.T) {
			var posts atomic.Int32
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/api/auth/session" {
					w.WriteHeader(caso.status)
					fmt.Fprint(w, caso.corpo)
					return
				}
				posts.Add(1)
				fmt.Fprint(w, `{"thread":"t1","reply":"ok"}`)
			}))
			defer srv.Close()
			d := Destino{"Pesquisa", "MausBot", srv.URL + "/hooks/api/bots/123/messages", chave}
			var c Conversa
			estado, _ := c.Executar(context.Background(), d, "bots_enviar", "id1", "olá")
			if estado != caso.esperado || posts.Load() != caso.envios {
				t.Fatalf("caso %s: estado=%s (esperado %s), posts=%d (esperado %d)", caso.nome, estado, caso.esperado, posts.Load(), caso.envios)
			}
		})
	}
}
