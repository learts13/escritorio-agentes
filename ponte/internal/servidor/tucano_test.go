package servidor

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"

	"firmopolis/ponte/internal/fontes/tucano"
	"firmopolis/ponte/internal/historico"
	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

var desdeTucano = time.Now().Truncate(time.Millisecond)

func ninho(estado mundo.Estado, ids ...string) tucano.Resultado {
	r := tucano.Resultado{Workspace: &maestri.Workspace{ID: "tucano", Nome: "Ninho", Bands: []maestri.Band{
		{ID: "tucano:setor:a", Nome: "Setor de Ana", Membros: []string{"tucano:a"}}}}}
	for _, id := range ids {
		r.Moradores = append(r.Moradores, mundo.Morador{ID: "tucano:" + id, Nome: id, Provedor: mundo.ProvedorTucano,
			Estado: estado, WorkspaceID: "tucano", Desde: desdeTucano})
	}
	return r
}

// proxima confere que nada mais chega: depois do marcador (um clima), nenhuma outra mensagem.
func proxima(t *testing.T, a *ambiente, c *websocket.Conn) {
	t.Helper()
	a.s.definirAmbiente(a.s.ambiente)
	if m := ler(t, c); m["tipo"] != "clima" {
		t.Fatalf("mensagem a mais: %v", m)
	}
}

func ids(lista any) (r []string) {
	for _, x := range lista.([]any) {
		r = append(r, x.(map[string]any)["id"].(string))
	}
	return r
}

func TestTucanoNoServidor(t *testing.T) {
	hist, err := historico.Abrir(t.TempDir(), historico.RetencaoPadrao)
	if err != nil {
		t.Fatal(err)
	}
	defer hist.Fechar()
	a := subir(t, Opcoes{Historico: hist}, false)
	a.s.vincular([]maestri.Workspace{{ID: "w1", Nome: "Loja", Bands: []maestri.Band{}}}, nil)
	a.s.aplicar([]mundo.Sinal{sinal("Edit")})
	c, _, err := a.conectar(t, comToken())
	if err != nil {
		t.Fatal(err)
	}
	ler(t, c) // snapshot
	ler(t, c) // dia

	// chega o Ninho: um morador por tucaninho e o snapshot de novo, com o workspace
	a.s.definirTucano(ninho(mundo.Ocioso, "a", "b"))
	for _, id := range []string{"tucano:a", "tucano:b"} {
		if m := ler(t, c); m["tipo"] != "morador" || m["morador"].(map[string]any)["id"] != id || m["morador"].(map[string]any)["provedor"] != "tucano" {
			t.Fatalf("morador: %v", m)
		}
	}
	snap := ler(t, c)
	if snap["tipo"] != "snapshot" {
		t.Fatalf("workspace novo reenvia o snapshot: %v", snap)
	}
	if w := ids(snap["workspaces"]); strings.Join(w, ",") != "w1,tucano" {
		t.Fatalf("o Tucano vem depois do Maestri: %v", w)
	}
	if m := ids(snap["moradores"]); len(m) != 3 || strings.HasPrefix(m[0], "tucano:") || m[1] != "tucano:a" || m[2] != "tucano:b" {
		t.Fatalf("moradores: %v", m)
	}
	if len(a.s.workspaces) != 1 {
		t.Fatal("o snapshot não mexe nos workspaces do Maestri")
	}

	// o mesmo resultado não publica nada
	a.s.definirTucano(ninho(mundo.Ocioso, "a", "b"))
	proxima(t, a, c)

	// muda um, sai outro
	r := ninho(mundo.Ocioso, "a")
	r.Moradores[0].Estado, r.Moradores[0].Desde = mundo.EsperandoPermissao, desdeTucano.Add(time.Millisecond)
	a.s.definirTucano(r)
	if m := ler(t, c); m["tipo"] != "morador" || m["morador"].(map[string]any)["estado"] != "esperando_permissao" {
		t.Fatalf("mudou: %v", m)
	}
	if m := ler(t, c); m["tipo"] != "saiu" || m["id"] != "tucano:b" {
		t.Fatalf("saiu: %v", m)
	}
	proxima(t, a, c)
	var estados []mundo.Estado
	for _, e := range hist.Hoje() {
		if e.MoradorID == "tucano:a" {
			estados = append(estados, e.Estado)
		}
	}
	if len(estados) != 2 || estados[0] != mundo.Ocioso || estados[1] != mundo.EsperandoPermissao {
		t.Fatalf("histórico: %v", estados)
	}

	// nenhum pendente, e decidir/responder com o id do tucaninho não fazem nada
	r = ninho(mundo.EsperandoResposta, "a")
	a.s.definirTucano(r)
	ler(t, c)
	if p := a.s.dec.Lista(); len(p) != 0 {
		t.Fatalf("tucaninho nunca vira pendente: %+v", p)
	}
	if a.s.decidir("tucano:a", "permitir", "local") {
		t.Fatal("decidir recusado")
	}
	if m := a.s.responder("tucano:a", "oi", "local"); m != MotivoEncerrado {
		t.Fatalf("responder: %q", m)
	}
	proxima(t, a, c)

	// o Ninho some
	a.s.definirTucano(tucano.Resultado{})
	if m := ler(t, c); m["tipo"] != "saiu" || m["id"] != "tucano:a" {
		t.Fatalf("saiu: %v", m)
	}
	if s := ler(t, c); s["tipo"] != "snapshot" || len(s["workspaces"].([]any)) != 1 || len(s["moradores"].([]any)) != 1 {
		t.Fatalf("sem o Ninho: %v", s)
	}
}

func TestTucanoDesligadoNaDemo(t *testing.T) {
	s := Novo(Opcoes{Demo: true, Tucano: func() (tucano.Config, bool) { t.Error("a demo não lê o Tucano"); return tucano.Config{}, false }})
	ctx, cancelar := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancelar()
	s.lerTucano(ctx)
}

// saida junta o log sem corrida.
type saida struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *saida) Write(p []byte) (int, error) { s.mu.Lock(); defer s.mu.Unlock(); return s.b.Write(p) }
func (s *saida) String() string              { s.mu.Lock(); defer s.mu.Unlock(); return s.b.String() }

// Do /mcp (falso) ao /ws, ao espelho, ao histórico e ao log: nem a chave nem nada do que a
// ponte não lê aparece em lugar nenhum.
func TestTucanoNadaVaza(t *testing.T) {
	const chave = "tk_VAZAVAZAVAZAVAZAVAZAVAZAVAZAVAZAVAZAVAZA123"
	if !tucano.ChaveValida(chave) {
		t.Fatal("chave de teste inválida")
	}
	estado, err := os.ReadFile("../fontes/tucano/testdata/estado.json")
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(estado), "SENTINELA"); n < 12 {
		t.Fatalf("a fixture perdeu sentinelas: %d", n)
	}
	var mu sync.Mutex
	falhar := false
	mcp := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		corpo, _ := io.ReadAll(r.Body)
		mu.Lock()
		defer mu.Unlock()
		if falhar {
			w.Header().Set("X-SENTINELA", "SENTINELA-header")
			w.WriteHeader(500)
			io.WriteString(w, "SENTINELA-corpo "+r.Header.Get("Authorization"))
			return
		}
		texto := ""
		switch {
		case bytes.Contains(corpo, []byte("get_state")):
			texto = "BEGIN CONTENT 0123456789ab\n" + string(estado) + "\nEND CONTENT 0123456789ab"
		case bytes.Contains(corpo, []byte("list_runs")):
			b, _ := json.Marshal([]map[string]any{{"message": "SENTINELA-mensagem", "agent": "Ana", "conversation": "SENTINELA-conversa",
				"at": time.Now().UnixMilli(), "status": "failed", "error": "SENTINELA-erro", "tokens": 1, "costUsd": 1}})
			texto = string(b)
		}
		json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": map[string]any{
			"tools": []map[string]any{{"name": "get_state", "description": "SENTINELA-ferramenta"}}, "content": []map[string]any{{"type": "text", "text": texto}}}})
	}))
	defer mcp.Close()
	rec := &recebedor{}
	servidorEspelho := httptest.NewServer(rec)
	defer servidorEspelho.Close()
	logado := &saida{}
	antes := log.Writer()
	log.SetOutput(logado)
	defer log.SetOutput(antes)
	dirHist := t.TempDir()
	hist, err := historico.Abrir(dirHist, historico.RetencaoPadrao)
	if err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Historico: hist, EsperaEspelho: 10 * time.Millisecond, VidaEspelho: time.Hour,
		Espelho:     func() (ConfigEspelho, bool) { return ConfigEspelho{URL: servidorEspelho.URL, Chave: chaveTeste}, true },
		Tucano:      func() (tucano.Config, bool) { return tucano.Config{URL: mcp.URL + "/mcp", Chave: chave}, true },
		TucanoPasso: 20 * time.Millisecond, TucanoFora: 200 * time.Millisecond}, true)
	navegador := comToken()
	navegador.Set("Origin", "https://firmo.exemplo.com")
	a.s.op.Origens = func() []string { return []string{"https://firmo.exemplo.com"} }
	jogo, _, err := a.conectar(t, comToken())
	if err != nil {
		t.Fatal(err)
	}
	web, _, err := a.conectar(t, navegador)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancelar := context.WithCancel(context.Background())
	fim := make(chan struct{})
	go func() { defer close(fim); a.s.lerTucano(ctx) }()
	go a.s.espelhar(ctx)
	var quadros strings.Builder
	ate := func(c *websocket.Conn, trecho string) {
		for {
			prazo, soltar := context.WithTimeout(context.Background(), 5*time.Second)
			_, d, err := c.Read(prazo)
			soltar()
			if err != nil {
				t.Fatalf("esperando %q: %v\n%s", trecho, err, quadros.String())
			}
			quadros.Write(d)
			if strings.Contains(string(d), trecho) {
				return
			}
		}
	}
	for _, c := range []*websocket.Conn{jogo, web} {
		ate(c, `"nome":"Ninho"`)
	}
	esperar(t, func() bool {
		rec.mu.Lock()
		defer rec.mu.Unlock()
		for _, corpo := range rec.corpos {
			if strings.Contains(corpo, `"provedor":"tucano"`) && strings.Contains(corpo, `"nome":"Ninho"`) {
				return !strings.Contains(corpo, `"pendentes"`)
			}
		}
		return false
	})
	mu.Lock()
	falhar = true
	mu.Unlock()
	for _, c := range []*websocket.Conn{jogo, web} {
		ate(c, `"tipo":"saiu"`)
	}
	cancelar()
	<-fim
	hist.Fechar()
	tudo := map[string]string{"/ws": quadros.String(), "log": logado.String()}
	rec.mu.Lock()
	tudo["espelho"] = strings.Join(rec.corpos, "\n")
	rec.mu.Unlock()
	gravados := 0
	filepath.WalkDir(dirHist, func(p string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			b, _ := os.ReadFile(p)
			tudo["histórico "+d.Name()] = string(b)
			gravados += strings.Count(string(b), "tucano:ag_ana")
		}
		return nil
	})
	if gravados == 0 || !strings.Contains(tudo["log"], "tucano") || !strings.Contains(tudo["/ws"], "Loja do Ninho") {
		t.Fatalf("o teste não percorreu o caminho todo: %d %q", gravados, tudo["log"])
	}
	for onde, texto := range tudo {
		for _, proibido := range []string{chave, "VAZAVAZA", "SENTINELA"} {
			if strings.Contains(texto, proibido) {
				t.Errorf("%q vazou em %s: %s", proibido, onde, texto)
			}
		}
	}
}

// Desligado por padrão: sem um tucano.json válido, a ponte não chama ninguém, não loga e não
// mostra o Ninho.
func TestTucanoDesligadoSemArquivo(t *testing.T) {
	chamadas := 0
	mcp := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { chamadas++ }))
	defer mcp.Close()
	for nome, conteudo := range map[string]string{"sem arquivo": "", "quebrado": "{", "chave inválida": `{"url":"` + mcp.URL + `/mcp","chave":"tk_curta"}`} {
		dir := t.TempDir()
		if conteudo != "" {
			os.WriteFile(filepath.Join(dir, tucano.ArquivoConfig), []byte(conteudo), 0o600)
		}
		logado := &saida{}
		antes := log.Writer()
		log.SetOutput(logado)
		s := Novo(Opcoes{Tucano: func() (tucano.Config, bool) { return tucano.LerConfig(dir) }, TucanoPasso: time.Millisecond, TucanoEquipe: 5 * time.Millisecond})
		ctx, cancelar := context.WithTimeout(context.Background(), 100*time.Millisecond)
		s.lerTucano(ctx)
		cancelar()
		log.SetOutput(antes)
		if snap := s.snapshot(); chamadas != 0 || logado.String() != "" || len(s.fila) != 0 || len(snap.Workspaces) != 0 || len(snap.Moradores) != 0 {
			t.Fatalf("%s: %d chamadas, log %q, fila %d, %+v", nome, chamadas, logado.String(), len(s.fila), snap)
		}
	}
}
