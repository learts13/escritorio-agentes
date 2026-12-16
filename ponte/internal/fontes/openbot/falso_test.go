package openbot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"

	"firmopolis/ponte/internal/mundo"
)

const tokenTeste = "dmf_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij0123_-Q"

type chamada struct {
	Em                       time.Time
	Metodo, Ferramenta, Args string
	Auth, Agente             string
}

// falso é o /mcp da fila de mentira: responde como o FastMCP (JSON-RPC, sem sessão) e anota cada chamada.
type falso struct {
	*httptest.Server
	mu          sync.Mutex
	chamadas    []chamada
	tarefas     []map[string]any
	status      int                         // diferente de zero: responde este status
	retryAfter  string                      // com o status
	semListar   bool                        // o tools/list não traz listar_tarefas
	negado      bool                        // o listar_tarefas responde com erro de permissão
	erro        string                      // o listar_tarefas responde com este erro (sem ser permissão)
	rpcErro     bool                        // responde um erro de JSON-RPC
	estruturado bool                        // a lista vem só em structuredContent (sem texto)
	soTexto     bool                        // a lista vem só num bloco de texto (sem structuredContent)
	cru         func(w http.ResponseWriter) // responde no lugar de tudo
}

func novoFalso(t *testing.T) *falso {
	t.Helper()
	f := &falso{}
	f.Server = httptest.NewServer(f)
	t.Cleanup(f.Close)
	return f
}

func (f *falso) config() Config { return Config{URL: f.URL + "/mcp", Token: tokenTeste} }

func (f *falso) mudar(fn func()) { f.mu.Lock(); defer f.mu.Unlock(); fn() }

func (f *falso) vistas() []chamada {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]chamada(nil), f.chamadas...)
}

func (f *falso) n() int { return len(f.vistas()) }

// tarefa é uma linha da fila com o que a ponte não pode ler marcado com SENTINELA.
func tarefa(id int, dono, projeto, estado string, em time.Time) map[string]any {
	return map[string]any{"id": id, "projeto": projeto, "titulo": "SENTINELA-titulo", "dono": dono, "estado": estado, "versao": 3,
		"prazo_min": 30, "criado_em": em.Format(time.RFC3339), "atualizado_em": em.Format(time.RFC3339Nano),
		"pareceres":      []map[string]any{{"resultado": "PASS", "evidencia": "SENTINELA-parecer"}},
		"dados_externos": []map[string]any{{"texto": "SENTINELA-dado-externo"}},
		"custos":         []map[string]any{{"chave": "SENTINELA-custo", "valor": 1.5}}}
}

func (f *falso) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	corpo, _ := io.ReadAll(r.Body)
	var p struct {
		ID     any    `json:"id"`
		Method string `json:"method"`
		Params struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		} `json:"params"`
	}
	json.Unmarshal(corpo, &p)
	f.mu.Lock()
	defer f.mu.Unlock()
	f.chamadas = append(f.chamadas, chamada{Em: time.Now(), Metodo: p.Method, Ferramenta: p.Params.Name,
		Args: string(p.Params.Arguments), Auth: r.Header.Get("Authorization"), Agente: r.Header.Get("User-Agent")})
	switch {
	case f.cru != nil:
		f.cru(w)
		return
	case f.status != 0:
		if f.retryAfter != "" {
			w.Header().Set("Retry-After", f.retryAfter)
		}
		w.WriteHeader(f.status)
		io.WriteString(w, `{"erro":"SENTINELA-erro-http"}`)
		return
	case r.Header.Get("Authorization") != "Bearer "+tokenTeste:
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	if f.rpcErro {
		json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": p.ID,
			"error": map[string]any{"code": -32602, "message": "SENTINELA-erro-jsonrpc"}})
		return
	}
	texto := func(s string, erro bool) map[string]any {
		return map[string]any{"content": []map[string]any{{"type": "text", "text": s}}, "isError": erro}
	}
	var res any
	switch p.Method {
	case "initialize":
		res = map[string]any{"protocolVersion": "2025-06-18", "serverInfo": map[string]any{"name": "dm-fila"}}
	case "tools/list":
		nomes := []map[string]any{{"name": "criar_tarefa"}, {"name": "transitar"}, {"name": "ler_tarefa"}, {"name": "listar_tarefas"}}
		if f.semListar {
			nomes = nomes[:3]
		}
		res = map[string]any{"tools": nomes}
	case "tools/call":
		switch {
		case p.Params.Name != "listar_tarefas":
			res = texto("SENTINELA-ferramenta-inesperada", true)
		case f.negado:
			res = texto("SENTINELA: leitor_externo nao pode listar_tarefas", true)
		case f.erro != "":
			res = texto(f.erro, true)
		default:
			b, _ := json.Marshal(f.tarefas)
			switch {
			case f.estruturado: // só structuredContent, sem texto
				res = map[string]any{"content": []any{}, "structuredContent": map[string]any{"result": json.RawMessage(b)}}
			case f.soTexto: // só um bloco de texto com o array
				res = texto(string(b), false)
			default: // o envelope real do FastMCP: um bloco de texto por tarefa e o array em structuredContent
				blocos := []map[string]any{}
				for _, t := range f.tarefas {
					linha, _ := json.MarshalIndent(t, "", "  ")
					blocos = append(blocos, map[string]any{"type": "text", "text": string(linha)})
				}
				res = map[string]any{"content": blocos, "structuredContent": map[string]any{"result": json.RawMessage(b)},
					"isError": false}
			}
		}
	}
	json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": p.ID, "result": res})
}

// ---------- config -------------------------------------------------------------------------------------------------

func TestOpenBotNormalizarURL(t *testing.T) {
	bons := map[string]string{
		"http://127.0.0.1:7410/mcp":    "http://127.0.0.1:7410/mcp",
		" HTTP://LocalHost:7410/MCP/ ": "http://localhost:7410/mcp",
		"http://[::1]:7410/mcp":        "http://[::1]:7410/mcp",
		"https://Fila.Exemplo.com/mcp": "https://fila.exemplo.com/mcp",
	}
	for in, quer := range bons {
		if got, err := NormalizarURL(in); err != nil || got != quer {
			t.Errorf("%q: %q %v", in, got, err)
		}
	}
	for _, ruim := range []string{"", "127.0.0.1:7410/mcp", "http://10.0.0.5/mcp", "http://fila.exemplo.com/mcp", "http://127.0.0.1.exemplo.com/mcp",
		"ftp://127.0.0.1/mcp", "https://u:s@x.com/mcp", "https://u@x.com/mcp", "https://x.com/mcp?a=1", "https://x.com/mcp?", "https://x.com/mcp#a",
		"https://x.com", "https://x.com/", "https://x.com/api/mcp", "https://x.com/mcpx", "https://x.com/m%63p", "https:///mcp"} {
		if got, err := NormalizarURL(ruim); err == nil {
			t.Errorf("%q deveria ser recusado: %q", ruim, got)
		}
	}
}

func TestOpenBotTokenValidoEMascarar(t *testing.T) {
	if !TokenValido(tokenTeste) {
		t.Fatal("o token de teste vale")
	}
	for _, ruim := range []string{"", "dmf_", tokenTeste[:46], tokenTeste + "a", "tk_" + tokenTeste[4:], tokenTeste[:46] + "!", " " + tokenTeste, tokenTeste + "\n"} {
		if TokenValido(ruim) {
			t.Errorf("%q não vale", ruim)
		}
	}
	if m := Mascarar(tokenTeste); m != "dmf_…3_-Q" {
		t.Fatalf("máscara: %q", m)
	}
	if m := Mascarar("curta"); strings.Contains(m, "curta") {
		t.Fatalf("token inválido não aparece: %q", m)
	}
}

func TestOpenBotConfigAusenteAbertaOuInvalidaNaoLoga(t *testing.T) {
	saida := capturarLog(t)
	dir := t.TempDir()
	if _, ok := LerConfig(dir); ok {
		t.Fatal("sem arquivo: desligado")
	}
	c := Config{URL: "http://127.0.0.1:7410/mcp", Token: tokenTeste}
	if err := GravarConfig(dir, c); err != nil {
		t.Fatal(err)
	}
	arquivo := filepath.Join(dir, ArquivoConfig)
	if os.PathSeparator == '/' {
		for _, modo := range []os.FileMode{0o640, 0o604, 0o644} {
			os.Chmod(arquivo, modo)
			if _, ok := LerConfig(dir); ok {
				t.Errorf("%04o: deveria ficar desligado", modo)
			}
		}
		os.Chmod(arquivo, 0o600)
	}
	valido := `{"url":"http://127.0.0.1:7410/mcp","token":"` + tokenTeste + `"}`
	for _, ruim := range []string{"{", `{"url":"http://10.0.0.5/mcp","token":"` + tokenTeste + `"}`, `{"url":"http://127.0.0.1:7410/mcp","token":"dmf_x"}`,
		`{"url":"","token":"` + tokenTeste + `"}`, `{"url":"http://127.0.0.1:7410/mcp"}`} {
		os.WriteFile(arquivo, []byte(ruim), 0o600)
		if _, ok := LerConfig(dir); ok {
			t.Errorf("arquivo inválido: %s", ruim)
		}
	}
	os.WriteFile(arquivo, []byte(valido), 0o600)
	if got, ok := LerConfig(dir); !ok || got.URL != c.URL || got.Token != c.Token || len(got.Projetos) != 0 {
		t.Fatalf("0600 válido: %+v %v", got, ok)
	}
	if log := saida.String(); log != "" {
		t.Fatalf("config ausente, aberta ou inválida não registra nada: %q", log)
	}
}

func TestOpenBotGravarELerConfig(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "ponte")
	arquivo := filepath.Join(dir, ArquivoConfig)
	os.MkdirAll(dir, 0o700)
	os.WriteFile(arquivo, []byte("velho"), 0o644)
	c := Config{URL: "https://fila.exemplo.com/mcp", Token: tokenTeste, Projetos: []string{" Loja ", "ERP", "Loja", "", "x" + strings.Repeat("y", 80)}}
	if err := GravarConfig(dir, c); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(arquivo); err != nil || os.PathSeparator == '/' && info.Mode().Perm() != 0o600 {
		t.Fatalf("0600: %v %v", info.Mode(), err)
	}
	if sobras, _ := os.ReadDir(dir); len(sobras) != 1 {
		t.Fatalf("a gravação atômica não deixa temporário: %v", sobras)
	}
	got, ok := LerConfig(dir)
	if !ok || got.URL != c.URL || got.Token != c.Token || !slices.Equal(got.Projetos, []string{"ERP", "Loja", "x" + strings.Repeat("y", 59)}) {
		t.Fatalf("ler: %+v %v", got, ok)
	}
	if c.Projetos = normalizarProjetos(c.Projetos); !c.igual(got) {
		t.Fatalf("igual: %+v %+v", c, got)
	}
	if err := GravarConfig(dir, Config{}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(arquivo); !os.IsNotExist(err) {
		t.Fatal("config vazia apaga")
	}
	if err := GravarConfig(dir, Config{}); err != nil {
		t.Fatal("apagar de novo não é erro")
	}
}

// ---------- cliente ------------------------------------------------------------------------------------------------

func TestOpenBotDecodificaSoOsCamposPermitidos(t *testing.T) {
	f := novoFalso(t)
	quando := time.Now().Truncate(time.Millisecond)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "revisao", quando)}
	ts, err := NovoCliente(f.config()).Tarefas(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(ts) != 1 || ts[0].ID != 1 || ts[0].Dono != "Trinity" || ts[0].Projeto != "Loja" || ts[0].Estado != "revisao" || !ts[0].AtualizadoEm.Equal(quando) {
		t.Fatalf("%+v", ts)
	}
	tipo := reflect.TypeOf(Tarefa{})
	for _, campo := range []string{"Titulo", "Pareceres", "DadosExternos", "Custos", "PrazoMin", "Versao", "CriadoEm"} {
		if _, ok := tipo.FieldByName(campo); ok {
			t.Fatalf("Tarefa decodifica %s", campo)
		}
	}
	// o que a ponte entrega (o que vai ao WebSocket e ao espelho) não tem nada além de nome, projeto, estado e hora
	ws, moradores := Montar(ts, []string{"Loja"}, quando, nil)
	bruto, _ := json.Marshal(struct {
		W any
		M any
	}{ws, moradores})
	for _, sentinela := range []string{"SENTINELA", "parecer", "dado-externo", "custo", "prazo", "versao", "titulo"} {
		if strings.Contains(string(bruto), sentinela) {
			t.Fatalf("%q vazou: %s", sentinela, bruto)
		}
	}
}

func TestOpenBotErrosDoServidor(t *testing.T) {
	f := novoFalso(t)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "pedido", time.Now())}
	ctx := context.Background()
	if n, err := Testar(ctx, f.config()); err != nil || n != 1 {
		t.Fatalf("testar: %d %v", n, err)
	}
	// a lista em structuredContent (sem texto) também vale
	f.mudar(func() { f.estruturado = true })
	if ts, err := NovoCliente(f.config()).Tarefas(ctx); err != nil || len(ts) != 1 || ts[0].Dono != "Trinity" {
		t.Fatalf("estruturado: %+v %v", ts, err)
	}
	// um erro de ferramenta que não é de permissão é falha de leitura, não de nível
	f.mudar(func() { f.estruturado = false; f.erro = "SENTINELA: database is locked" })
	if _, err := NovoCliente(f.config()).Tarefas(ctx); err != errFerramenta {
		t.Fatalf("ferramenta: %v", err)
	}
	f.mudar(func() { f.erro = ""; f.negado = true })
	if _, err := NovoCliente(f.config()).Tarefas(ctx); err != ErrNivel {
		t.Fatalf("permissão: %v", err)
	}
	f.mudar(func() { f.negado = false; f.rpcErro = true })
	_, err := NovoCliente(f.config()).Tarefas(ctx)
	if err == nil || strings.Contains(err.Error(), "SENTINELA") || !strings.Contains(err.Error(), "-32602") {
		t.Fatalf("jsonrpc: %v", err)
	}
	// texto que não é a lista, e a chamada fora da lista
	f.mudar(func() {
		f.rpcErro = false
		f.cru = func(w http.ResponseWriter) {
			io.WriteString(w, `{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"SENTINELA-nao-e-json"}]}}`)
		}
	})
	if _, err := NovoCliente(f.config()).Tarefas(ctx); err != errFormato {
		t.Fatalf("formato: %v", err)
	}
	f.mudar(func() { f.cru = nil })
	if _, err := NovoCliente(f.config()).chamar(ctx, "ler_tarefa"); err == nil || !strings.Contains(err.Error(), "fora da lista") {
		t.Fatalf("lista fechada: %v", err)
	}
}

func TestOpenBotTetoDeResposta(t *testing.T) {
	f := novoFalso(t)
	f.mudar(func() {
		f.cru = func(w http.ResponseWriter) { io.WriteString(w, strings.Repeat("a", maxCorpo+1)) }
	})
	if _, err := NovoCliente(f.config()).Tarefas(context.Background()); err == nil || !strings.Contains(err.Error(), "grande demais") {
		t.Fatalf("teto de resposta: %v", err)
	}
}

func TestOpenBotSemRedirecionamento(t *testing.T) {
	alvo := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Error("o token não pode seguir o redirect") }))
	defer alvo.Close()
	f := novoFalso(t)
	f.mudar(func() {
		f.cru = func(w http.ResponseWriter) {
			http.Redirect(w, &http.Request{Method: http.MethodPost}, alvo.URL+"/mcp", http.StatusTemporaryRedirect)
		}
	})
	if err := NovoCliente(f.config()).Iniciar(context.Background()); err == nil || !strings.Contains(err.Error(), "307") {
		t.Fatalf("redirect: %v", err)
	}
	if f.n() != 1 {
		t.Fatalf("uma chamada só: %d", f.n())
	}
}

func TestOpenBotEsperaHTTP(t *testing.T) {
	for _, c := range []struct {
		valor string
		min   time.Duration
		max   time.Duration
	}{{"1", 5 * time.Second, 5 * time.Second}, {"", 5 * time.Second, 5 * time.Second}, {"x", 5 * time.Second, 5 * time.Second},
		{"999999999999999999999", 5 * time.Second, math.MaxInt64}, {time.Now().Add(time.Hour).UTC().Format(http.TimeFormat), time.Hour - time.Minute, time.Hour}} {
		if d := EsperaHTTP(c.valor); d < c.min || d > c.max {
			t.Errorf("%q: %v", c.valor, d)
		}
	}
	// o valor absurdo não estoura; quem corta em 5 min é o cliente, no ErrEspera
	f := novoFalso(t)
	f.status, f.retryAfter = http.StatusTooManyRequests, "999999999999999999999"
	_, err := NovoCliente(f.config()).Tarefas(context.Background())
	var espera ErrEspera
	if !errors.As(err, &espera) || espera.Depois != esperaMax {
		t.Fatalf("teto do recuo: %v", err)
	}
}

// ---------- leitor -------------------------------------------------------------------------------------------------

func TestOpenBotLeitorLeESoChamaAListaFixa(t *testing.T) {
	f := novoFalso(t)
	agora := time.Now()
	f.tarefas = []map[string]any{
		tarefa(1, "Trinity", "Loja", "implementacao", agora.Add(-time.Minute)),
		tarefa(2, "Link", "Loja", "pedido", agora.Add(-2*time.Minute)),
	}
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", func() bool {
		return l.estado("openbot:Trinity") == mundo.Ocupado && l.estado("openbot:Link") == mundo.Ocioso
	})
	f.mudar(func() { f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "fechado", agora)} })
	ate(t, "ocioso", func() bool { return l.estado("openbot:Trinity") == mundo.Ocioso })
	ate(t, "outro listar_tarefas", func() bool {
		n := 0
		for _, c := range f.vistas() {
			if c.Ferramenta == "listar_tarefas" {
				n++
			}
		}
		return n >= 3
	})
	permitidas := map[string]bool{"initialize||": true, "tools/list||": true, "tools/call|listar_tarefas|{}": true}
	inicios := 0
	for _, c := range f.vistas() {
		if !permitidas[c.Metodo+"|"+c.Ferramenta+"|"+c.Args] {
			t.Fatalf("fora da lista: %+v", c)
		}
		if c.Metodo == "initialize" {
			inicios++
		}
	}
	if inicios != 1 {
		t.Fatalf("initialize só ao ligar: %d", inicios)
	}
}

func TestOpenBotEntregaSoMudancasEReforca(t *testing.T) {
	f := novoFalso(t)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
	l := rodar(t, f.config(), Opcoes{Releitura: time.Hour})
	ate(t, "a primeira entrega", l.mostrando)
	ate(t, "vários ciclos", func() bool { return f.n() > 10 })
	if _, n := l.ultimo(); n != 1 {
		t.Fatalf("sem mudança, uma entrega só: %d", n)
	}
	l = rodar(t, f.config(), Opcoes{})
	ate(t, "o reforço", func() bool { _, n := l.ultimo(); return n >= 3 })
}

func TestOpenBot401ParaAteAConfigMudar(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	f.mudar(func() { f.status = 401 })
	ate(t, "a saída", func() bool { return !l.mostrando() })
	parado(t, f, 200*time.Millisecond)
	if strings.Count(saida.String(), "\n") != 1 || !strings.Contains(saida.String(), "401") {
		t.Fatalf("uma linha só: %q", saida.String())
	}
	f.mudar(func() { f.status = 0 })
	parado(t, f, 150*time.Millisecond) // o mesmo arquivo: nada, mesmo com a fila aceitando
	c := f.config()
	c.URL = strings.Replace(c.URL, "127.0.0.1", "localhost", 1)
	l.trocar(c, true)
	ate(t, "volta a ler", l.mostrando)
}

func TestOpenBotNivelParaAteAConfigMudar(t *testing.T) {
	for nome, preparar := range map[string]func(*falso){
		"403":        func(f *falso) { f.status = 403 },
		"permissao":  func(f *falso) { f.negado = true },
		"sem_listar": func(f *falso) { f.semListar = true },
	} {
		t.Run(nome, func(t *testing.T) {
			saida := capturarLog(t)
			f := novoFalso(t)
			preparar(f)
			l := rodar(t, f.config(), Opcoes{})
			ate(t, "o aviso", func() bool { return strings.Contains(saida.String(), "recusada") })
			parado(t, f, 200*time.Millisecond)
			if l.mostrando() || strings.Count(saida.String(), "\n") != 1 || strings.Contains(saida.String(), "SENTINELA") {
				t.Fatalf("%v %q", l.mostrando(), saida.String())
			}
		})
	}
}

func TestOpenBotEsperaORetryAfter(t *testing.T) {
	for _, st := range []int{429, 503} {
		t.Run(http.StatusText(st), func(t *testing.T) {
			t.Parallel()
			f := novoFalso(t)
			f.status, f.retryAfter = st, "1" // abaixo do mínimo: vale 5 s
			l := rodar(t, f.config(), Opcoes{})
			ate(t, "o primeiro pedido", func() bool { return f.n() == 1 })
			f.mudar(func() {
				f.status = 0
				f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
			})
			ate(t, "os moradores", l.mostrando)
			v := f.vistas()
			if d := v[1].Em.Sub(v[0].Em); d < 5*time.Second || d > 8*time.Second {
				t.Fatalf("esperou %v", d)
			}
		})
	}
}

func TestOpenBotRecuaESaiDepoisDeFora(t *testing.T) {
	for nome, falha := range map[string]func(w http.ResponseWriter){
		"500":    func(w http.ResponseWriter) { w.WriteHeader(500) },
		"grande": func(w http.ResponseWriter) { io.WriteString(w, strings.Repeat("a", maxCorpo+1)) },
		"corta":  func(w http.ResponseWriter) { panic(http.ErrAbortHandler) },
	} {
		t.Run(nome, func(t *testing.T) {
			saida := capturarLog(t)
			f := novoFalso(t)
			f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
			l := rodar(t, f.config(), Opcoes{Passo: 10 * time.Millisecond, Fora: 400 * time.Millisecond})
			ate(t, "os moradores", l.mostrando)
			inicio := time.Now()
			f.mudar(func() { f.cru = falha })
			n := f.n()
			time.Sleep(150 * time.Millisecond)
			if !l.mostrando() {
				t.Fatal("antes do prazo, ficam no mapa")
			}
			ate(t, "a saída", func() bool { return !l.mostrando() })
			if d := time.Since(inicio); d < 300*time.Millisecond || d > 3*time.Second {
				t.Fatalf("saíram em %v", d)
			}
			// recuo 10, 20, 40, 80, 160... ms: em 400 ms cabem poucas tentativas
			if tentativas := f.n() - n; tentativas > 9 {
				t.Fatalf("sem recuo: %d tentativas", tentativas)
			}
			f.mudar(func() { f.cru = nil })
			ate(t, "a volta", l.mostrando)
			s := saida.String()
			if strings.Count(s, "tentando de novo") != 1 || strings.Count(s, "os moradores saem") != 1 || !strings.Contains(s, "voltou") {
				t.Fatalf("log: %q", s)
			}
		})
	}
}

func TestOpenBotSemConfigNaoChamaNemLoga(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
	l := rodar(t, Config{}, Opcoes{})
	time.Sleep(120 * time.Millisecond)
	if l.mostrando() || f.n() != 0 || saida.String() != "" {
		t.Fatalf("sem config: nada é chamado nem registrado (%v %d %q)", l.mostrando(), f.n(), saida.String())
	}
	l.trocar(f.config(), true)
	ate(t, "os moradores", l.mostrando)
	l.trocar(Config{}, false)
	ate(t, "a saída", func() bool { return !l.mostrando() })
	parado(t, f, 150*time.Millisecond)
}

// A entrega que tira a sala cai na fila cheia: sem Workspace não há reforço, e mesmo assim o nil chega depois.
func TestOpenBotReentregaASaidaPerdida(t *testing.T) {
	capturarLog(t)
	f := novoFalso(t)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
	l := rodar(t, f.config(), Opcoes{Releitura: time.Hour})
	ate(t, "os moradores", l.mostrando)
	l.descartarProxima()
	f.mudar(func() { f.status = 401 })
	ate(t, "a saída depois da perda", func() bool { return !l.mostrando() })
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.perdidas) != 1 || l.perdidas[0].Workspace != nil {
		t.Fatalf("a perda devia ser a saída: %+v", l.perdidas)
	}
}

func TestOpenBotTetoDeMoradores(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	var lista []map[string]any
	for i := range 30 {
		lista = append(lista, tarefa(i+1, fmt.Sprintf("Bot %02d", i), "Loja", "implementacao", time.Now()))
	}
	f.tarefas = lista
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	r, _ := l.ultimo()
	if len(r.Moradores) != maxMoradores || r.Moradores[0].Nome != "Bot 00" || r.Moradores[maxMoradores-1].Nome != "Bot 23" ||
		strings.Count(saida.String(), "ficaram de fora") != 1 {
		t.Fatalf("%d %q", len(r.Moradores), saida.String())
	}
}

func TestOpenBotTokenNuncaExposto(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	f.tarefas = []map[string]any{tarefa(1, "Trinity", "Loja", "implementacao", time.Now())}
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	r, _ := l.ultimo()
	entrega, _ := json.Marshal(r)
	segredo := tokenTeste[4:]
	for nome, texto := range map[string]string{"log": saida.String(), "entrega": string(entrega), "máscara": Mascarar(tokenTeste)} {
		if strings.Contains(texto, segredo) || strings.Contains(texto, tokenTeste) {
			t.Fatalf("%s expõe o token: %q", nome, texto)
		}
	}
	for _, c := range f.vistas() {
		if c.Auth != "Bearer "+tokenTeste {
			t.Fatalf("cabeçalho: %q", c.Auth)
		}
	}
}

func TestOpenBotEnvelopeRealDoFastMCP(t *testing.T) {
	f := novoFalso(t)
	quando := time.Date(2026, 12, 11, 10, 15, 0, 0, time.UTC)
	f.tarefas = []map[string]any{tarefa(7, "Trinity", "firmopolis", "implementacao", quando)}
	ctx := context.Background()
	ts, err := NovoCliente(f.config()).Tarefas(ctx)
	if err != nil || len(ts) != 1 || ts[0].ID != 7 || ts[0].Dono != "Trinity" || !ts[0].AtualizadoEm.Equal(quando) {
		t.Fatalf("envelope real: %+v %v", ts, err)
	}
	// lista vazia: content [] e structuredContent.result []
	f.mudar(func() { f.tarefas = []map[string]any{} })
	if ts, err := NovoCliente(f.config()).Tarefas(ctx); err != nil || len(ts) != 0 {
		t.Fatalf("vazia: %+v %v", ts, err)
	}
	// só structuredContent, sem texto
	f.mudar(func() {
		f.tarefas = []map[string]any{tarefa(7, "Trinity", "firmopolis", "implementacao", quando)}
		f.estruturado = true
	})
	if ts, err := NovoCliente(f.config()).Tarefas(ctx); err != nil || len(ts) != 1 {
		t.Fatalf("estruturado: %+v %v", ts, err)
	}
	// só um bloco de texto com o array
	f.mudar(func() { f.estruturado = false; f.soTexto = true })
	if ts, err := NovoCliente(f.config()).Tarefas(ctx); err != nil || len(ts) != 1 {
		t.Fatalf("só texto: %+v %v", ts, err)
	}
	// structuredContent presente e inválido: null, objeto ou escalar nunca viram lista
	for nome, bruto := range map[string]string{
		"nulo":   `null`,
		"objeto": `{}`,
		"numero": `7`,
	} {
		f.mudar(func() {
			f.soTexto = false
			f.cru = func(w http.ResponseWriter) {
				io.WriteString(w, `{"jsonrpc":"2.0","id":1,"result":{"content":[],"structuredContent":{"result":`+bruto+`},"isError":false}}`)
			}
		})
		if _, err := NovoCliente(f.config()).Tarefas(ctx); err != errFormato {
			t.Fatalf("%s: %v", nome, err)
		}
	}
	// vários blocos de texto sem structuredContent não são a lista
	f.mudar(func() {
		f.cru = func(w http.ResponseWriter) {
			io.WriteString(w, `{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"[]"},{"type":"text","text":"[]"}],"isError":false}}`)
		}
	})
	if _, err := NovoCliente(f.config()).Tarefas(ctx); err != errFormato {
		t.Fatalf("vários blocos: %v", err)
	}
}

func TestOpenBotTokenRefletidoNaoEscapa(t *testing.T) {
	f := novoFalso(t)
	f.tarefas = []map[string]any{
		tarefa(1, strings.Repeat("a", 30)+tokenTeste+strings.Repeat("b", 20), "Loja", "implementacao", time.Now()),
		tarefa(2, "Trinity", strings.Repeat("c", 55)+tokenTeste, "implementacao", time.Now()),
	}
	ts, err := NovoCliente(f.config()).Tarefas(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	entrega, _ := json.Marshal(ts)
	// sem a correção, o truncamento em 40/60 runas deixaria os primeiros 10 caracteres do token no
	// campo: qualquer corrida de 8 já reprova.
	if temCorridaDeToken(string(entrega), tokenTeste) {
		t.Fatalf("token no campo publicado: %s", entrega)
	}
	for _, tre := range ts {
		if len([]rune(tre.Dono)) > maxNome || len([]rune(tre.Projeto)) > maxNomeBand {
			t.Fatalf("campo truncado antes de filtrar: %+v", tre)
		}
	}
}

func TestOpenBotCortaCampoAntesDeFiltrar(t *testing.T) {
	if got := cortarCampo(strings.Repeat("a", maxCampo+10)); len(got) != maxCampo {
		t.Fatalf("corte em 64 KiB: %d", len(got))
	}
	// não parte um caractere de 2 bytes no limite
	texto := strings.Repeat("a", maxCampo-1) + "é"
	got := cortarCampo(texto)
	if len(got) != maxCampo-1 || !utf8.ValidString(got) {
		t.Fatalf("limite no meio do caractere: %d %v", len(got), utf8.ValidString(got))
	}
	// o token começa antes do corte e termina depois: o corte deixa 10 caracteres e o semToken, que
	// roda depois do corte, os remove
	campo := strings.Repeat("x", maxCampo-10) + tokenTeste
	got = semToken(cortarCampo(campo), tokenTeste)
	if len(got) >= maxCampo || len(got) < maxCampo-10 || temCorridaDeToken(got, tokenTeste) {
		t.Fatalf("filtro depois do corte: %d", len(got))
	}
}

// temCorridaDeToken diz se o texto tem alguma sequência de 8 ou mais caracteres do token.
func temCorridaDeToken(texto, token string) bool {
	if len(token) < 8 {
		return strings.Contains(texto, token)
	}
	for i := 0; i+8 <= len(token); i++ {
		if strings.Contains(texto, token[i:i+8]) {
			return true
		}
	}
	return false
}

func TestOpenBotSemTokenTrataCorridaCurta(t *testing.T) {
	segredo := tokenTeste[4:]
	if got := semToken("antes "+segredo[:8]+" depois", tokenTeste); strings.Contains(got, segredo[:8]) || got != "antes  depois" {
		t.Fatalf("corrida de 8: %q", got)
	}
	if got := semToken("x"+tokenTeste, tokenTeste); got != "x" {
		t.Fatalf("token inteiro: %q", got)
	}
}

func TestOpenBotHoraDaTarefaEscolhida(t *testing.T) {
	agora := time.Date(2026, 12, 11, 11, 0, 0, 0, time.UTC)
	antigo, novo := agora.Add(-time.Hour), agora.Add(-time.Minute)
	// a mesma pessoa continua ocupada, mas a tarefa escolhida é outra, mais recente: a hora é a da nova.
	// A regra antiga (que reusava o desde do morador anterior quando o estado visual era igual) deixaria
	// a hora da tarefa velha; aqui a chamada nem aceita mais um "antes".
	_, ms := Montar([]Tarefa{{ID: 1, Dono: "Trinity", Estado: "implementacao", AtualizadoEm: antigo}}, nil, agora, nil)
	_, ms = Montar([]Tarefa{{ID: 2, Dono: "Trinity", Estado: "implementacao", AtualizadoEm: novo}}, nil, agora, nil)
	if len(ms) != 1 || !ms[0].Desde.Equal(novo) {
		t.Fatalf("desde: %+v", ms)
	}
}

func TestOpenBotRecuoComecaEmCincoSegundos(t *testing.T) {
	f := novoFalso(t)
	f.status = 500
	agora := time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)
	l := &leitor{op: padroes(Opcoes{Agora: func() time.Time { return agora }}), config: f.config(),
		cliente: NovoCliente(f.config()), vistoEm: map[string]time.Time{}}
	for _, esperado := range []time.Duration{5, 10, 20, 40, 80, 160, 300} {
		l.ciclo(context.Background())
		if d := l.proxima.Sub(agora); d != esperado*time.Second {
			t.Fatalf("falha %d: esperou %v, queria %v", l.falhas, d, esperado*time.Second)
		}
	}
	// a leitura normal volta a 30 s
	f.mudar(func() { f.status = 0; f.tarefas = []map[string]any{} })
	l.ciclo(context.Background())
	if d := l.proxima.Sub(agora); d != 30*time.Second {
		t.Fatalf("sucesso: %v", d)
	}
}

func TestOpenBotOpcoesPadrao(t *testing.T) {
	op := padroes(Opcoes{})
	if op.Passo != 30*time.Second || op.Recuo != 5*time.Second || op.Releitura != time.Minute || op.Fora != 3*time.Minute || op.Agora == nil {
		t.Fatalf("%+v", op)
	}
}

// ---------- mapa ----------------------------------------------------------------------------------------------------

func TestOpenBotMontarEstadosEBandas(t *testing.T) {
	agora := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)
	tarefas := []Tarefa{
		{ID: 1, Dono: "Trinity", Projeto: "Loja", Estado: "implementacao", AtualizadoEm: agora.Add(-time.Hour)},
		{ID: 2, Dono: "Link", Projeto: "Loja", Estado: "bloqueado", AtualizadoEm: agora.Add(-time.Minute)},
		{ID: 3, Dono: "Smith", Projeto: "ERP", Estado: "bloqueado", AtualizadoEm: agora.Add(-time.Hour)}, // fora da janela
		{ID: 4, Dono: "Niobe", Projeto: "ERP", Estado: "fechado", AtualizadoEm: agora.Add(-2 * time.Hour)},
		{ID: 5, Dono: "", Projeto: "Loja", Estado: "implementacao", AtualizadoEm: agora}, // sem dono: ninguém
		{ID: 6, Dono: "Dozer", Estado: "vetado", AtualizadoEm: agora.Add(-30 * time.Second)},
	}
	// sem projetos liberados: uma banda só, nenhum nome de projeto sai
	ws, ms := Montar(tarefas, nil, agora, nil)
	if ws.ID != "openbot" || ws.Nome != "OpenBot" || len(ws.Bands) != 1 || ws.Bands[0].Nome != "Fila" || len(ws.Bands[0].Membros) != 5 {
		t.Fatalf("%+v", ws)
	}
	nomes := []string{}
	for _, m := range ms {
		nomes = append(nomes, m.Nome)
		if m.Provedor != mundo.ProvedorOpenBot || m.Papel != "bot" || m.Gerente || m.Ajudantes != 0 || m.Atividade != nil || m.Solto ||
			m.Projeto != "" || m.BandID != "openbot:banda:Fila" || m.WorkspaceID != "openbot" || m.ID != "openbot:"+m.Nome {
			t.Fatalf("%+v", m)
		}
	}
	if !slices.Equal(nomes, []string{"Dozer", "Link", "Niobe", "Smith", "Trinity"}) {
		t.Fatalf("por nome: %v", nomes)
	}
	estados := map[string]mundo.Estado{}
	desde := map[string]time.Time{}
	for _, m := range ms {
		estados[m.Nome], desde[m.Nome] = m.Estado, m.Desde
	}
	if estados["Trinity"] != mundo.Ocupado || estados["Link"] != mundo.Erro || estados["Dozer"] != mundo.Erro ||
		estados["Smith"] != mundo.Ocioso || estados["Niobe"] != mundo.Ocioso {
		t.Fatalf("estados: %v", estados)
	}
	if !desde["Trinity"].Equal(agora.Add(-time.Hour)) || !desde["Link"].Equal(agora.Add(-time.Minute)) ||
		!desde["Smith"].Equal(agora.Add(-time.Hour)) || !desde["Niobe"].Equal(agora.Add(-2*time.Hour)) {
		t.Fatalf("desde: %v", desde)
	}
	// com a Loja liberada: banda só da Loja, projeto só de quem está nela
	ws, ms = Montar(tarefas, []string{"Loja"}, agora, nil)
	if len(ws.Bands) != 1 || ws.Bands[0].Nome != "Loja" || !slices.Equal(ws.Bands[0].Membros, []string{"openbot:Link", "openbot:Trinity"}) {
		t.Fatalf("%+v", ws)
	}
	for _, m := range ms {
		switch m.Nome {
		case "Link", "Trinity":
			if m.BandID != "openbot:banda:Loja" || m.Projeto != "Loja" {
				t.Fatalf("%+v", m)
			}
		default:
			if m.BandID != "" || m.Projeto != "" {
				t.Fatalf("%+v", m)
			}
		}
	}
	// sem tarefa com hora, vale a primeira vez em que apareceu
	visto := map[string]time.Time{"openbot:Novo": agora.Add(-5 * time.Minute)}
	_, ms = Montar(append(tarefas, Tarefa{ID: 7, Dono: "Novo"}), []string{"Loja"}, agora.Add(time.Minute), visto)
	for _, m := range ms {
		switch m.Nome {
		case "Novo":
			if !m.Desde.Equal(agora.Add(-5*time.Minute)) || m.Estado != mundo.Ocioso || m.BandID != "" {
				t.Fatalf("%+v", m)
			}
		case "Trinity":
			if !m.Desde.Equal(agora.Add(-time.Hour)) {
				t.Fatalf("o desde não podia ter mudado: %+v", m)
			}
		}
	}
}

func TestOpenBotMontarTetos(t *testing.T) {
	agora := time.Now()
	var tarefas []Tarefa
	for i := range 30 {
		tarefas = append(tarefas, Tarefa{ID: i + 1, Dono: fmt.Sprintf("Bot %02d", i), Estado: "implementacao", AtualizadoEm: agora})
	}
	_, ms := Montar(tarefas, nil, agora, nil)
	if len(ms) != maxMoradores || ms[0].Nome != "Bot 00" || ms[maxMoradores-1].Nome != "Bot 23" {
		t.Fatalf("%d", len(ms))
	}
	if donos(tarefas) != 30 {
		t.Fatalf("donos: %d", donos(tarefas))
	}
	// 40 projetos liberados: a lista fica em 32, e com 24 moradores ninguém fica com banda que não existe
	var projetos []string
	for i := range 40 {
		projetos = append(projetos, fmt.Sprintf("P%02d", i))
	}
	if got := normalizarProjetos(projetos); len(got) != maxBands || got[0] != "P00" || got[maxBands-1] != "P31" {
		t.Fatalf("teto da lista: %v", got)
	}
	for i := range tarefas {
		tarefas[i].Projeto = fmt.Sprintf("P%02d", i)
	}
	ws, ms := Montar(tarefas, projetos, agora, nil)
	if len(ws.Bands) != maxMoradores { // uma banda por morador, nunca mais que o teto da lista
		t.Fatalf("bands: %d", len(ws.Bands))
	}
	existentes := map[string]bool{}
	for _, b := range ws.Bands {
		existentes[b.ID] = true
	}
	for _, m := range ms {
		if m.BandID == "" || !existentes[string(m.BandID)] {
			t.Fatalf("banda que não existe: %+v", m)
		}
	}
}

// ---------- apoio ---------------------------------------------------------------------------------------------------

// registro junta o log da ponte sem corrida.
type registro struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (r *registro) Write(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.b.Write(p)
}

func (r *registro) String() string { r.mu.Lock(); defer r.mu.Unlock(); return r.b.String() }

func capturarLog(t *testing.T) *registro {
	r := &registro{}
	antes := log.Writer()
	log.SetOutput(r)
	t.Cleanup(func() { log.SetOutput(antes) })
	return r
}

type leitura struct {
	mu        sync.Mutex
	entregas  []Resultado
	config    Config
	ligado    bool
	descartar int // as próximas entregas que a fila "cheia" perde
	perdidas  []Resultado
}

func (l *leitura) descartarProxima() { l.mu.Lock(); defer l.mu.Unlock(); l.descartar++ }

func (l *leitura) ultimo() (Resultado, int) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.entregas) == 0 {
		return Resultado{}, 0
	}
	return l.entregas[len(l.entregas)-1], len(l.entregas)
}

func (l *leitura) trocar(c Config, ligado bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.config, l.ligado = c, ligado
}

func (l *leitura) estado(id string) mundo.Estado {
	r, _ := l.ultimo()
	for _, m := range r.Moradores {
		if m.ID == id {
			return m.Estado
		}
	}
	return ""
}

func (l *leitura) mostrando() bool { r, _ := l.ultimo(); return r.Workspace != nil }

func rodar(t *testing.T, c Config, op Opcoes) *leitura {
	t.Helper()
	l := &leitura{config: c, ligado: true}
	op.Config = func() (Config, bool) { l.mu.Lock(); defer l.mu.Unlock(); return l.config, l.ligado }
	if op.Passo == 0 {
		op.Passo = 10 * time.Millisecond
	}
	if op.Recuo == 0 {
		op.Recuo = 10 * time.Millisecond
	}
	if op.Releitura == 0 {
		op.Releitura = 40 * time.Millisecond
	}
	ctx, cancelar := context.WithCancel(context.Background())
	fim := make(chan struct{})
	go func() {
		defer close(fim)
		Rodar(ctx, op, func(r Resultado) bool {
			l.mu.Lock()
			defer l.mu.Unlock()
			if l.descartar > 0 {
				l.descartar--
				l.perdidas = append(l.perdidas, r)
				return false
			}
			l.entregas = append(l.entregas, r)
			return true
		})
	}()
	t.Cleanup(func() { cancelar(); <-fim })
	return l
}

func ate(t *testing.T, o string, ok func() bool) {
	t.Helper()
	for prazo := time.Now().Add(10 * time.Second); !ok(); time.Sleep(2 * time.Millisecond) {
		if time.Now().After(prazo) {
			t.Fatal("não aconteceu: " + o)
		}
	}
}

func parado(t *testing.T, f *falso, por time.Duration) {
	t.Helper()
	time.Sleep(30 * time.Millisecond)
	n := f.n()
	time.Sleep(por)
	if f.n() != n {
		t.Fatalf("a ponte seguiu chamando: %+v", f.vistas()[n:])
	}
}
