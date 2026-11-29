package tucano

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

const (
	chaveTeste = "tk_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij0123_-Q"
	nonceTeste = "0123456789ab"
)

type chamada struct {
	Em                       time.Time
	Metodo, Ferramenta, Args string
	Auth, Agente, Origem     string
}

// falso é o /mcp do Tucano de mentira: responde como o mcp.ts e anota cada chamada.
type falso struct {
	*httptest.Server
	mu         sync.Mutex
	chamadas   []chamada
	estado     map[string]any
	execucoes  []map[string]any
	talk       bool                        // o tools/list mostra o send_message
	cursor     string                      // o nextCursor do tools/list
	status     int                         // diferente de zero: responde este status
	retryAfter string                      // com o status
	cerca      func(corpo string) string   // troca o texto do get_state
	cru        func(w http.ResponseWriter) // responde no lugar de tudo
}

func novoFalso(t *testing.T) *falso {
	t.Helper()
	dados, err := os.ReadFile("testdata/estado.json")
	if err != nil {
		t.Fatal(err)
	}
	f := &falso{}
	if err := json.Unmarshal(dados, &f.estado); err != nil {
		t.Fatal(err)
	}
	f.Server = httptest.NewServer(f)
	t.Cleanup(f.Close)
	return f
}

func (f *falso) config() Config { return Config{URL: f.URL + "/mcp", Chave: chaveTeste} }

func (f *falso) mudar(fn func()) { f.mu.Lock(); defer f.mu.Unlock(); fn() }

func (f *falso) nivel(n string) {
	f.mudar(func() { f.estado["you"].(map[string]any)["key_level"] = n })
}

func (f *falso) vistas() []chamada {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]chamada(nil), f.chamadas...)
}

func (f *falso) n() int { return len(f.vistas()) }

func cercar(corpo string) string {
	return "aviso do Tucano\nBEGIN CONTENT " + nonceTeste + "\n" + corpo + "\nEND CONTENT " + nonceTeste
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
		Args: string(p.Params.Arguments), Auth: r.Header.Get("Authorization"), Agente: r.Header.Get("User-Agent"), Origem: r.Header.Get("Origin")})
	switch {
	case f.cru != nil:
		f.cru(w)
		return
	case f.status != 0:
		if f.retryAfter != "" {
			w.Header().Set("Retry-After", f.retryAfter)
		}
		w.WriteHeader(f.status)
		io.WriteString(w, `{"error":{"message":"SENTINELA-erro-http"}}`)
		return
	case r.Header.Get("Authorization") != "Bearer "+chaveTeste:
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	texto := func(s string) map[string]any {
		return map[string]any{"content": []map[string]any{{"type": "text", "text": s}}}
	}
	var res any
	switch p.Method {
	case "initialize":
		res = map[string]any{"protocolVersion": "2025-06-18"}
	case "tools/list":
		nomes := []map[string]any{{"name": "get_state"}, {"name": "list_runs"}, {"name": "read_conversation"}}
		if f.talk {
			nomes = append(nomes, map[string]any{"name": "send_message"})
		}
		lista := map[string]any{"tools": nomes}
		if f.cursor != "" {
			lista["nextCursor"] = f.cursor
		}
		res = lista
	case "tools/call":
		switch p.Params.Name {
		case "get_state":
			b, _ := json.MarshalIndent(f.estado, "", "  ")
			cerca := cercar
			if f.cerca != nil {
				cerca = f.cerca
			}
			res = texto(cerca(string(b)))
		case "list_runs":
			runs := f.execucoes
			if runs == nil {
				runs = []map[string]any{}
			}
			b, _ := json.Marshal(runs)
			res = texto(string(b))
		}
	}
	json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": p.ID, "result": res})
}

func execucao(agente, status string, em time.Time, segundos int) map[string]any {
	e := map[string]any{"message": "m1", "agent": agente, "conversation": "#SENTINELA-conversa", "at": em.UnixMilli(),
		"status": status, "tokens": 10, "costUsd": 0.1}
	if segundos >= 0 {
		e["seconds"] = segundos
	}
	if strings.Contains("failed limit_reached interrupted", status) {
		e["error"] = "SENTINELA-texto-do-erro"
	}
	return e
}
