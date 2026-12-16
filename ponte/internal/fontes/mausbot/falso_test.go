package mausbot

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

const tokenTeste = "omb_sess_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij0123_-Q"

type chamada struct {
	Em                     time.Time
	Metodo, Caminho, Query string
	Auth, Agente           string
}

// falso é um OpenMausBot de mentira: a sonda pública e a frota sem transcrição, e anota cada chamada.
type falso struct {
	*httptest.Server
	mu          sync.Mutex
	chamadas    []chamada
	bots        []map[string]any
	status      int                                          // diferente de zero: responde este status
	retryAfter  string                                       // com o status
	app         string                                       // o que a sonda diz; vazio: "openmausbot"
	exigirToken bool                                         // a frota sem Bearer responde 401
	botsCorpo   string                                       // corpo cru de /api/bots (para simular bots ausente, null, objeto...)
	sessao      func(w http.ResponseWriter, r *http.Request) // resposta crua de /api/auth/session
	cru         func(w http.ResponseWriter)                  // responde no lugar de tudo
}

func novoFalso(t *testing.T) *falso {
	t.Helper()
	f := &falso{app: "openmausbot"}
	f.Server = httptest.NewServer(f)
	t.Cleanup(f.Close)
	return f
}

func (f *falso) config() Config { return Config{URL: f.URL, Token: tokenTeste} }

func (f *falso) mudar(fn func()) { f.mu.Lock(); defer f.mu.Unlock(); fn() }

func (f *falso) vistas() []chamada {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]chamada(nil), f.chamadas...)
}

func (f *falso) n() int { return len(f.vistas()) }

func contarCaminho(f *falso, caminho string) (n int) {
	for _, c := range f.vistas() {
		if c.Caminho == caminho {
			n++
		}
	}
	return n
}

// bot é um bot com o que a ponte não pode ler marcado com SENTINELA.
func bot(id, nome, secao, atividade string, ocupado, esperandoTime bool) map[string]any {
	m := map[string]any{"id": id, "name": nome, "title": "SENTINELA-titulo", "description": "SENTINELA-descricao",
		"section": secao, "chiefOfStaff": true, "modelSelection": map[string]any{"model": "SENTINELA-modelo"},
		"busy": ocupado, "waitingForTeammates": esperandoTime, "activity": atividade, "unread": 3,
		"threadId": "SENTINELA-thread", "tasks": []map[string]any{{"title": "SENTINELA-tarefa"}},
		"messages": []map[string]any{{"text": "SENTINELA-mensagem"}}}
	if secao == "" {
		m["section"] = nil // sem time
	}
	return m
}

func (f *falso) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.chamadas = append(f.chamadas, chamada{Em: time.Now(), Metodo: r.Method, Caminho: r.URL.Path, Query: r.URL.RawQuery,
		Auth: r.Header.Get("Authorization"), Agente: r.Header.Get("User-Agent")})
	switch {
	case f.cru != nil:
		f.cru(w)
		return
	case f.status != 0:
		if f.retryAfter != "" {
			w.Header().Set("Retry-After", f.retryAfter)
		}
		w.WriteHeader(f.status)
		io.WriteString(w, `{"error":"SENTINELA-erro-http"}`)
		return
	}
	switch r.URL.Path {
	case "/api/health":
		json.NewEncoder(w).Encode(map[string]any{"app": f.app})
	case "/api/auth/session":
		if f.sessao != nil {
			f.sessao(w, r)
			return
		}
		if r.Header.Get("Authorization") == "Bearer "+tokenTeste {
			json.NewEncoder(w).Encode(map[string]any{"kind": "session", "scopes": []string{"client"}, "id": "s1"})
		} else {
			json.NewEncoder(w).Encode(map[string]any{"kind": "loopback", "scopes": []string{"admin", "client"}})
		}
	case "/api/bots":
		if f.exigirToken && r.Header.Get("Authorization") != "Bearer "+tokenTeste {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if f.botsCorpo != "" {
			io.WriteString(w, f.botsCorpo)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"bots": f.bots, "groups": []any{}, "SENTINELA": "SENTINELA-topo"})
	default:
		w.WriteHeader(http.StatusNotFound)
		io.WriteString(w, `{"error":"SENTINELA-rota"}`)
	}
}

// ---------- config -------------------------------------------------------------------------------------------------

func TestMausBotNormalizarURL(t *testing.T) {
	bons := map[string]string{
		"http://127.0.0.1:8799":    "http://127.0.0.1:8799",
		" HTTP://LocalHost:8799/ ": "http://localhost:8799",
		"http://[::1]:8799":        "http://[::1]:8799",
		"https://Maus.Exemplo.com": "https://maus.exemplo.com",
	}
	for in, quer := range bons {
		if got, err := NormalizarURL(in); err != nil || got != quer {
			t.Errorf("%q: %q %v", in, got, err)
		}
	}
	for _, ruim := range []string{"", "127.0.0.1:8799", "http://10.0.0.5", "http://maus.exemplo.com", "http://127.0.0.1.exemplo.com",
		"ftp://127.0.0.1", "https://u:s@x.com", "https://u@x.com", "https://x.com?a=1", "https://x.com?", "https://x.com#a",
		"https://x.com/api", "https://x.com/mausbot", "https:///"} {
		if got, err := NormalizarURL(ruim); err == nil {
			t.Errorf("%q deveria ser recusado: %q", ruim, got)
		}
	}
}

func TestMausBotTokenValidoEMascarar(t *testing.T) {
	if !TokenValido(tokenTeste) {
		t.Fatal("o token de teste vale")
	}
	for _, ruim := range []string{"", "omb_sess_", tokenTeste[:51], tokenTeste + "a", "omb_pair_" + tokenTeste[9:], tokenTeste[:51] + "!", " " + tokenTeste, tokenTeste + "\n"} {
		if TokenValido(ruim) {
			t.Errorf("%q não vale", ruim)
		}
	}
	if m := Mascarar(tokenTeste); m != "omb_sess_…3_-Q" {
		t.Fatalf("máscara: %q", m)
	}
	if m := Mascarar(""); m != "sem token" {
		t.Fatalf("sem token: %q", m)
	}
	if m := Mascarar("curta"); strings.Contains(m, "curta") {
		t.Fatalf("token inválido não aparece: %q", m)
	}
}

func TestMausBotConfigAusenteAbertaOuInvalidaNaoLoga(t *testing.T) {
	saida := capturarLog(t)
	dir := t.TempDir()
	if _, ok := LerConfig(dir); ok {
		t.Fatal("sem arquivo: desligado")
	}
	c := Config{URL: "http://127.0.0.1:8799", Token: tokenTeste}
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
	for _, ruim := range []string{"{", `{"url":"http://10.0.0.5","token":"` + tokenTeste + `"}`, `{"url":"http://127.0.0.1:8799","token":"omb_sess_x"}`,
		`{"url":"","token":"` + tokenTeste + `"}`, `{"token":"` + tokenTeste + `"}`, `{"url":"http://127.0.0.1:8799","token":"omb_pair_` + tokenTeste[9:] + `"}`} {
		os.WriteFile(arquivo, []byte(ruim), 0o600)
		if _, ok := LerConfig(dir); ok {
			t.Errorf("arquivo inválido: %s", ruim)
		}
	}
	// sem token vale: a ponte lê sem Authorization (o OpenMausBot pode exigir sessão pareada)
	os.WriteFile(arquivo, []byte(`{"url":"http://127.0.0.1:8799"}`), 0o600)
	if got, ok := LerConfig(dir); !ok || got.URL != c.URL || got.Token != "" {
		t.Fatalf("sem token: %+v %v", got, ok)
	}
	os.WriteFile(arquivo, []byte(`{"url":"http://127.0.0.1:8799","token":"`+tokenTeste+`"}`), 0o600)
	if got, ok := LerConfig(dir); !ok || got.URL != c.URL || got.Token != c.Token {
		t.Fatalf("0600 válido: %+v %v", got, ok)
	}
	if log := saida.String(); log != "" {
		t.Fatalf("config ausente, aberta ou inválida não registra nada: %q", log)
	}
}

func TestMausBotGravarELerConfig(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "ponte")
	arquivo := filepath.Join(dir, ArquivoConfig)
	os.MkdirAll(dir, 0o700)
	os.WriteFile(arquivo, []byte("velho"), 0o644)
	c := Config{URL: "https://maus.exemplo.com", Token: tokenTeste}
	if err := GravarConfig(dir, c); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(arquivo); err != nil || os.PathSeparator == '/' && info.Mode().Perm() != 0o600 {
		t.Fatalf("0600: %v", err)
	}
	if sobras, _ := os.ReadDir(dir); len(sobras) != 1 {
		t.Fatalf("a gravação atômica não deixa temporário: %v", sobras)
	}
	if got, ok := LerConfig(dir); !ok || !c.igual(got) {
		t.Fatalf("ler: %+v %v", got, ok)
	}
	// só o endereço, sem token: não é config vazia, então fica gravada
	if err := GravarConfig(dir, Config{URL: c.URL}); err != nil {
		t.Fatal(err)
	}
	if got, ok := LerConfig(dir); !ok || got.URL != c.URL || got.Token != "" {
		t.Fatalf("sem token: %+v %v", got, ok)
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

func TestMausBotDecodificaSoOsCamposPermitidos(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "waiting-on-you", false, false), bot("b2", "Link", "", "SENTINELA-atividade", true, false)}
	bs, err := NovoCliente(f.config()).Bots(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(bs) != 2 || bs[0] != (Bot{ID: "b1", Nome: "Trinity", Secao: "Produto", EsperandoVoce: true}) || bs[1] != (Bot{ID: "b2", Nome: "Link", Ocupado: true}) {
		t.Fatalf("%+v", bs)
	}
	tipo := reflect.TypeOf(Bot{})
	for _, campo := range []string{"Titulo", "Descricao", "Tarefas", "Mensagens", "Atividade", "ThreadID", "Unread", "ChiefOfStaff", "Modelo", "Transcricao"} {
		if _, ok := tipo.FieldByName(campo); ok {
			t.Fatalf("Bot decodifica %s", campo)
		}
	}
	// o que a ponte entrega (o que vai ao WebSocket e ao espelho) não tem nada além de nome, time e estado
	ws, moradores := Montar(bs, time.Now(), nil, nil)
	bruto, _ := json.Marshal(struct {
		W any
		M any
	}{ws, moradores})
	for _, sentinela := range []string{"SENTINELA", "titulo", "descricao", "tarefa", "mensagem", "thread", "modelo", "unread"} {
		if strings.Contains(string(bruto), sentinela) {
			t.Fatalf("%q vazou: %s", sentinela, bruto)
		}
	}
}

func TestMausBotSoAsTresChamadas(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	// com token: Bearer só na frota; a sonda é pública
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	ate(t, "vários GET /api/bots", func() bool { return f.n() > 10 })
	for _, c := range f.vistas() {
		switch c.Caminho {
		case "/api/health":
			if c.Metodo != http.MethodGet || c.Auth != "" {
				t.Fatalf("sonda: %+v", c)
			}
		case "/api/auth/session":
			if c.Metodo != http.MethodGet || c.Query != "" || c.Auth != "Bearer "+tokenTeste {
				t.Fatalf("sessão: %+v", c)
			}
		case "/api/bots":
			if c.Metodo != http.MethodGet || c.Query != "messages=0" || c.Auth != "Bearer "+tokenTeste {
				t.Fatalf("frota: %+v", c)
			}
		default:
			t.Fatalf("fora da lista: %+v", c)
		}
	}
	if v := f.vistas(); len(v) == 0 || v[0].Caminho != "/api/health" || contarCaminho(f, "/api/health") != 1 {
		t.Fatalf("a sonda abre a conversa uma vez só: %+v", v)
	}
	if contarCaminho(f, "/api/auth/session") != 1 {
		t.Fatalf("a introspecção de sessão é uma vez só: %+v", f.vistas())
	}
	// sem token: nenhum cabeçalho de autorização
	f2 := novoFalso(t)
	f2.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	l2 := rodar(t, Config{URL: f2.URL}, Opcoes{})
	ate(t, "os moradores sem token", l2.mostrando)
	for _, c := range f2.vistas() {
		if c.Auth != "" {
			t.Fatalf("sem token, sem Authorization: %+v", c)
		}
	}
}

func TestMausBotErrosDoServidor(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	ctx := context.Background()
	if n, err := Testar(ctx, f.config()); err != nil || n != 1 {
		t.Fatalf("testar: %d %v", n, err)
	}
	f.mudar(func() { f.status = 401 })
	if _, err := NovoCliente(f.config()).Bots(ctx); err != ErrTokenRecusado {
		t.Fatalf("401: %v", err)
	}
	f.mudar(func() { f.status = 403 })
	if _, err := NovoCliente(f.config()).Bots(ctx); err != ErrNivel {
		t.Fatalf("403: %v", err)
	}
	f.mudar(func() { f.status = 500 })
	if _, err := NovoCliente(f.config()).Bots(ctx); err == nil || strings.Contains(err.Error(), "SENTINELA") || !strings.Contains(err.Error(), "500") {
		t.Fatalf("500: %v", err)
	}
	// a sonda precisa responder que é um OpenMausBot
	f.mudar(func() { f.status = 0; f.app = "outro-app" })
	if err := NovoCliente(f.config()).Iniciar(ctx); err != ErrNivel {
		t.Fatalf("app errado: %v", err)
	}
	f.mudar(func() {
		f.app = "openmausbot"
		f.cru = func(w http.ResponseWriter) { io.WriteString(w, "<html>SENTINELA-nao-e-json</html>") }
	})
	if err := NovoCliente(f.config()).Iniciar(ctx); err != errFormato {
		t.Fatalf("formato: %v", err)
	}
	// a frota sem token num servidor que exige sessão: 401
	f.mudar(func() { f.cru = nil; f.exigirToken = true })
	if _, err := NovoCliente(Config{URL: f.URL}).Bots(ctx); err != ErrTokenRecusado {
		t.Fatalf("sem token: %v", err)
	}
	// a chamada fora da lista não sai daqui
	if _, err := NovoCliente(f.config()).buscar(ctx, "/api/bots/b1/messages"); err == nil || !strings.Contains(err.Error(), "fora da lista") {
		t.Fatalf("lista fechada: %v", err)
	}
}

func TestMausBotTetoDeResposta(t *testing.T) {
	f := novoFalso(t)
	f.mudar(func() {
		f.cru = func(w http.ResponseWriter) { io.WriteString(w, strings.Repeat("a", maxCorpo+1)) }
	})
	if _, err := NovoCliente(f.config()).Bots(context.Background()); err == nil || !strings.Contains(err.Error(), "grande demais") {
		t.Fatalf("teto de resposta: %v", err)
	}
}

func TestMausBotSemRedirecionamento(t *testing.T) {
	alvo := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Error("o token não pode seguir o redirect") }))
	defer alvo.Close()
	f := novoFalso(t)
	f.mudar(func() {
		f.cru = func(w http.ResponseWriter) {
			http.Redirect(w, &http.Request{Method: http.MethodGet}, alvo.URL+"/api/bots", http.StatusTemporaryRedirect)
		}
	})
	if _, err := NovoCliente(f.config()).Bots(context.Background()); err == nil || !strings.Contains(err.Error(), "307") {
		t.Fatalf("redirect: %v", err)
	}
	if f.n() != 1 {
		t.Fatalf("uma chamada só: %d", f.n())
	}
}

func TestMausBotEsperaHTTP(t *testing.T) {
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
	_, err := NovoCliente(f.config()).Bots(context.Background())
	var espera ErrEspera
	if !errors.As(err, &espera) || espera.Depois != esperaMax {
		t.Fatalf("teto do recuo: %v", err)
	}
}

// ---------- leitor -------------------------------------------------------------------------------------------------

func TestMausBotLeitorLeEEntregaMudancas(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{
		bot("b1", "Trinity", "Produto", "", true, false),
		bot("b2", "Link", "Produto", "waiting-on-you", false, false),
		bot("b3", "Smith", "", "", false, true),
		bot("b4", "Niobe", "", "", false, false),
	}
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", func() bool {
		return l.estado("mausbot:b1") == mundo.Ocupado && l.estado("mausbot:b2") == mundo.EsperandoResposta &&
			l.estado("mausbot:b3") == mundo.Ocupado && l.estado("mausbot:b4") == mundo.Ocioso
	})
	f.mudar(func() { f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", false, false)} })
	ate(t, "ocioso, e só quem ficou", func() bool { return l.estado("mausbot:b1") == mundo.Ocioso && l.estado("mausbot:b2") == "" })
}

func TestMausBotEntregaSoMudancasEReforca(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	l := rodar(t, f.config(), Opcoes{Releitura: time.Hour})
	ate(t, "a primeira entrega", l.mostrando)
	ate(t, "vários ciclos", func() bool { return f.n() > 10 })
	if _, n := l.ultimo(); n != 1 {
		t.Fatalf("sem mudança, uma entrega só: %d", n)
	}
	l = rodar(t, f.config(), Opcoes{})
	ate(t, "o reforço", func() bool { _, n := l.ultimo(); return n >= 3 })
}

func TestMausBot401ParaAteAConfigMudar(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	f.mudar(func() { f.status = 401 })
	ate(t, "a saída", func() bool { return !l.mostrando() })
	parado(t, f, 200*time.Millisecond)
	if strings.Count(saida.String(), "\n") != 1 || !strings.Contains(saida.String(), "401") {
		t.Fatalf("uma linha só: %q", saida.String())
	}
	f.mudar(func() { f.status = 0 })
	parado(t, f, 150*time.Millisecond) // o mesmo arquivo: nada, mesmo com a frota aceitando
	c := f.config()
	c.URL = strings.Replace(c.URL, "127.0.0.1", "localhost", 1)
	l.trocar(c, true)
	ate(t, "volta a ler", l.mostrando)
}

func TestMausBotNivelParaAteAConfigMudar(t *testing.T) {
	for nome, preparar := range map[string]func(*falso){
		"403":       func(f *falso) { f.status = 403 },
		"outro_app": func(f *falso) { f.app = "outro-app" },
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

func TestMausBotEsperaORetryAfter(t *testing.T) {
	for _, st := range []int{429, 503} {
		t.Run(http.StatusText(st), func(t *testing.T) {
			t.Parallel()
			f := novoFalso(t)
			f.status, f.retryAfter = st, "1" // abaixo do mínimo: vale 5 s
			l := rodar(t, f.config(), Opcoes{})
			ate(t, "o primeiro pedido", func() bool { return f.n() == 1 })
			f.mudar(func() {
				f.status = 0
				f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
			})
			ate(t, "os moradores", l.mostrando)
			v := f.vistas()
			if d := v[1].Em.Sub(v[0].Em); d < 5*time.Second || d > 8*time.Second {
				t.Fatalf("esperou %v", d)
			}
		})
	}
}

func TestMausBotRecuaESaiDepoisDeFora(t *testing.T) {
	for nome, falha := range map[string]func(w http.ResponseWriter){
		"500":    func(w http.ResponseWriter) { w.WriteHeader(500) },
		"grande": func(w http.ResponseWriter) { io.WriteString(w, strings.Repeat("a", maxCorpo+1)) },
		"corta":  func(w http.ResponseWriter) { panic(http.ErrAbortHandler) },
	} {
		t.Run(nome, func(t *testing.T) {
			saida := capturarLog(t)
			f := novoFalso(t)
			f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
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

func TestMausBotSemConfigNaoChamaNemLoga(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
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
func TestMausBotReentregaASaidaPerdida(t *testing.T) {
	capturarLog(t)
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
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

func TestMausBotTetoDeMoradores(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	var lista []map[string]any
	for i := range 30 {
		lista = append(lista, bot(fmt.Sprintf("b%02d", i), fmt.Sprintf("Bot %02d", i), "Produto", "", true, false))
	}
	f.bots = lista
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	r, _ := l.ultimo()
	if len(r.Moradores) != maxMoradores || r.Moradores[0].Nome != "Bot 00" || r.Moradores[maxMoradores-1].Nome != "Bot 23" ||
		strings.Count(saida.String(), "ficaram de fora") != 1 {
		t.Fatalf("%d %q", len(r.Moradores), saida.String())
	}
}

func TestMausBotTokenNuncaExposto(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	r, _ := l.ultimo()
	entrega, _ := json.Marshal(r)
	segredo := tokenTeste[9:]
	for nome, texto := range map[string]string{"log": saida.String(), "entrega": string(entrega), "máscara": Mascarar(tokenTeste)} {
		if strings.Contains(texto, segredo) || strings.Contains(texto, tokenTeste) {
			t.Fatalf("%s expõe o token: %q", nome, texto)
		}
	}
	for _, c := range f.vistas() {
		if c.Caminho == "/api/bots" && c.Auth != "Bearer "+tokenTeste {
			t.Fatalf("cabeçalho: %q", c.Auth)
		}
	}
}

func TestMausBotRecusaSessaoAdmin(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{bot("b1", "Trinity", "Produto", "", true, false)}
	ctx := context.Background()
	if err := NovoCliente(f.config()).Iniciar(ctx); err != nil {
		t.Fatalf("sessão client: %v", err)
	}
	casos := map[string]struct {
		corpo  string
		token  bool
		espera error
	}{
		"admin":            {`{"kind":"session","scopes":["admin","client"]}`, true, ErrNivel},
		"sem client":       {`{"kind":"session","scopes":["outro"]}`, true, ErrNivel},
		"token loopback":   {`{"kind":"loopback","scopes":["admin","client"]}`, true, ErrNivel},
		"sem token sessão": {`{"kind":"session","scopes":["client"]}`, false, ErrNivel},
	}
	for nome, caso := range casos {
		corpo := caso.corpo
		f.mudar(func() { f.sessao = func(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, corpo) } })
		cfg := f.config()
		if !caso.token {
			cfg = Config{URL: f.URL}
		}
		if err := NovoCliente(cfg).Iniciar(ctx); err != caso.espera {
			t.Fatalf("%s: %v", nome, err)
		}
	}
}

func TestMausBotSoPresenca(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{
		{"id": "b1", "name": "A", "activity": "waiting-on-you"},
		{"id": "b2", "name": "B", "activity": map[string]any{"texto": "waiting-on-you"}},
		{"id": "b3", "name": "C", "activity": 42},
		{"id": "b4", "name": "D", "activity": "waiting-on-you-extra"},
	}
	bs, err := NovoCliente(f.config()).Bots(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(bs) != 4 || !bs[0].EsperandoVoce || bs[1].EsperandoVoce || bs[2].EsperandoVoce || bs[3].EsperandoVoce {
		t.Fatalf("presença: %+v", bs)
	}
	bruto, _ := json.Marshal(bs)
	for _, sentinela := range []string{"waiting-on-you", "texto"} {
		if strings.Contains(string(bruto), sentinela) {
			t.Fatalf("o texto da atividade vazou: %s", bruto)
		}
	}
}

func TestMausBotExigeBotsComoLista(t *testing.T) {
	f := novoFalso(t)
	ctx := context.Background()
	for nome, corpo := range map[string]string{
		"ausente": `{"groups":[]}`,
		"nulo":    `{"bots":null}`,
		"objeto":  `{"bots":{}}`,
	} {
		c := corpo
		f.mudar(func() { f.botsCorpo = c })
		if _, err := NovoCliente(f.config()).Bots(ctx); err != errFormato {
			t.Fatalf("%s: %v", nome, err)
		}
	}
	f.mudar(func() { f.botsCorpo = `{"bots":[]}` })
	if bs, err := NovoCliente(f.config()).Bots(ctx); err != nil || len(bs) != 0 {
		t.Fatalf("lista vazia: %+v %v", bs, err)
	}
}

func TestMausBotTokenRefletidoNaoEscapa(t *testing.T) {
	f := novoFalso(t)
	f.bots = []map[string]any{
		bot(strings.Repeat("a", 30)+tokenTeste+strings.Repeat("z", 20), "Nome", "Produto", "", true, false),
		bot("b2", strings.Repeat("n", 45)+tokenTeste, strings.Repeat("s", 55)+tokenTeste, "", true, false),
	}
	bs, err := NovoCliente(f.config()).Bots(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	entrega, _ := json.Marshal(bs)
	// sem a correção, o truncamento em 40/60 runas deixaria os primeiros 10 caracteres do token no
	// campo: qualquer corrida de 8 já reprova.
	if temCorridaDeToken(string(entrega), tokenTeste) {
		t.Fatalf("token no campo publicado: %s", entrega)
	}
	for _, b := range bs {
		if len([]rune(b.ID)) > maxNome || len([]rune(b.Nome)) > maxNome || len([]rune(b.Secao)) > maxNomeBand {
			t.Fatalf("campo truncado antes de filtrar: %+v", b)
		}
	}
}

func TestMausBotCortaCampoAntesDeFiltrar(t *testing.T) {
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

func TestMausBotSemTokenTrataCorridaCurta(t *testing.T) {
	segredo := tokenTeste[9:]
	if got := semToken("antes "+segredo[:8]+" depois", tokenTeste); strings.Contains(got, segredo[:8]) || got != "antes  depois" {
		t.Fatalf("corrida de 8: %q", got)
	}
	if got := semToken("x"+tokenTeste, tokenTeste); got != "x" {
		t.Fatalf("token inteiro: %q", got)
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

func TestMausBotTransicaoUsaHoraNova(t *testing.T) {
	agora := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)
	visto := map[string]time.Time{"mausbot:b1": agora.Add(-time.Hour)}
	antes := map[string]mundo.Morador{"mausbot:b1": {ID: "mausbot:b1", Estado: mundo.Ocioso, Desde: agora.Add(-time.Hour)}}
	_, ms := Montar([]Bot{{ID: "b1", Nome: "Trinity", Ocupado: true}}, agora, antes, visto)
	if len(ms) != 1 || ms[0].Estado != mundo.Ocupado || !ms[0].Desde.Equal(agora) {
		t.Fatalf("transição: %+v", ms)
	}
	antes = map[string]mundo.Morador{"mausbot:b1": {ID: "mausbot:b1", Estado: mundo.Ocupado, Desde: agora.Add(-10 * time.Minute)}}
	_, ms = Montar([]Bot{{ID: "b1", Nome: "Trinity", Ocupado: true}}, agora, antes, visto)
	if !ms[0].Desde.Equal(agora.Add(-10 * time.Minute)) {
		t.Fatalf("mesmo estado: %+v", ms[0])
	}
}

func TestMausBotOpcoesPadrao(t *testing.T) {
	op := padroes(Opcoes{})
	if op.Passo != 5*time.Second || op.Releitura != time.Minute || op.Fora != 3*time.Minute || op.Agora == nil {
		t.Fatalf("%+v", op)
	}
}

// ---------- mapa ----------------------------------------------------------------------------------------------------

func TestMausBotMontarEstadosEBandas(t *testing.T) {
	agora := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)
	bots := []Bot{
		{ID: "b1", Nome: "Trinity", Secao: "Produto", Ocupado: true},
		{ID: "b2", Nome: "Link", Secao: "Produto", EsperandoVoce: true},
		{ID: "b3", Nome: "Smith", Secao: "Operações", EsperandoTime: true},
		{ID: "b4", Nome: "Niobe"},
		{ID: "b5", Nome: "Dozer", EsperandoVoce: true, Ocupado: true},
	}
	ws, ms := Montar(bots, agora, nil, nil)
	if ws.ID != "mausbot" || ws.Nome != "MausBot" || len(ws.Bands) != 2 || ws.Bands[0].Nome != "Operações" || ws.Bands[1].Nome != "Produto" ||
		!slices.Equal(ws.Bands[0].Membros, []string{"mausbot:b3"}) || !slices.Equal(ws.Bands[1].Membros, []string{"mausbot:b2", "mausbot:b1"}) {
		t.Fatalf("%+v", ws)
	}
	nomes := []string{}
	for _, m := range ms {
		nomes = append(nomes, m.Nome)
		if m.Provedor != mundo.ProvedorMausBot || m.Papel != "bot" || m.Gerente || m.Ajudantes != 0 || m.Atividade != nil || m.Solto ||
			m.Projeto != "" || m.WorkspaceID != "mausbot" || !m.Desde.Equal(agora) {
			t.Fatalf("%+v", m)
		}
		switch m.Nome {
		case "Link", "Trinity":
			if m.BandID != "mausbot:banda:Produto" {
				t.Fatalf("%+v", m)
			}
		case "Smith":
			if m.BandID != "mausbot:banda:Operações" {
				t.Fatalf("%+v", m)
			}
		default:
			if m.BandID != "" {
				t.Fatalf("sem time, sem banda: %+v", m)
			}
		}
	}
	if !slices.Equal(nomes, []string{"Dozer", "Link", "Niobe", "Smith", "Trinity"}) {
		t.Fatalf("por nome: %v", nomes)
	}
	estados := map[string]mundo.Estado{}
	for _, m := range ms {
		estados[m.Nome] = m.Estado
	}
	if estados["Trinity"] != mundo.Ocupado || estados["Link"] != mundo.EsperandoResposta || estados["Smith"] != mundo.Ocupado ||
		estados["Niobe"] != mundo.Ocioso || estados["Dozer"] != mundo.EsperandoResposta {
		t.Fatalf("estados: %v", estados)
	}
	// o estado não muda: o desde fica; quem mudou de estado ou acabou de chegar, não
	antes := map[string]mundo.Morador{}
	for _, m := range ms {
		antes[m.ID] = m
	}
	visto := map[string]time.Time{"mausbot:b6": agora.Add(-5 * time.Minute)}
	_, ms = Montar([]Bot{{ID: "b1", Nome: "Trinity", Secao: "Produto"}, {ID: "b6", Nome: "Novo", Secao: "Produto"}}, agora.Add(time.Minute), antes, visto)
	for _, m := range ms {
		switch m.Nome {
		case "Trinity":
			if !m.Desde.Equal(agora.Add(time.Minute)) || m.Estado != mundo.Ocioso {
				t.Fatalf("mudou de estado: %+v", m)
			}
		case "Novo":
			if !m.Desde.Equal(agora.Add(-5*time.Minute)) || m.Estado != mundo.Ocioso || m.BandID != "mausbot:banda:Produto" {
				t.Fatalf("%+v", m)
			}
		}
	}
}

func TestMausBotMontarTetos(t *testing.T) {
	agora := time.Now()
	var bots []Bot
	for i := range 30 {
		bots = append(bots, Bot{ID: fmt.Sprintf("b%02d", i), Nome: fmt.Sprintf("Bot %02d", i), Secao: fmt.Sprintf("Time %02d", i)})
	}
	ws, ms := Montar(bots, agora, nil, nil)
	if len(ms) != maxMoradores || ms[0].Nome != "Bot 00" || ms[maxMoradores-1].Nome != "Bot 23" || len(ws.Bands) != maxMoradores {
		t.Fatalf("%d moradores, %d bandas", len(ms), len(ws.Bands))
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
