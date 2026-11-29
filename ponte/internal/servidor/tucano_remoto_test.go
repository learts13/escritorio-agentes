package servidor

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"firmopolis/ponte/internal/fontes/tucano"
	"firmopolis/ponte/internal/mundo"
)

func TestTucanoReleArquivoEOpcaoHTTPS(t *testing.T) {
	pasta := t.TempDir()
	c := ConfigTucanoRele{"https://firmopolis.test", strings.Repeat("ab", 32)}
	if err := GravarTucanoRele(pasta, c); err != nil {
		t.Fatal(err)
	}
	if volta, ok := LerTucanoRele(pasta); !ok || c != volta {
		t.Fatal("configuração não recuperada")
	}
	if os.PathSeparator == '/' {
		arquivo := filepath.Join(pasta, ArquivoTucanoRele)
		if info, err := os.Stat(arquivo); err != nil || info.Mode().Perm() != 0o600 {
			t.Fatal("arquivo do relé fora de 0600")
		}
		if err := os.Chmod(arquivo, 0o644); err != nil {
			t.Fatal(err)
		}
		if _, ok := LerTucanoRele(pasta); ok {
			t.Fatal("arquivo de relé que outros podem ler")
		}
	}
	for _, url := range []string{"http://127.0.0.1", "https://firmopolis.test/", "https://firmopolis.test/path",
		"https://firmopolis.test?#", "https://u:p@firmopolis.test", "https://firmopolis.test:443"} {
		if OrigemTucanoReleValida(url) {
			t.Fatalf("URL aceita: %s", url)
		}
	}
}

func TestTucanoReleTLSNaoRedirecionaNemMandaCookie(t *testing.T) {
	chave := strings.Repeat("ab", 32)
	var destino atomic.Int64
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { destino.Add(1) }))
	defer target.Close()
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+chave || r.Header.Get("Origin") != "" || r.Header.Get("Cookie") != "" {
			t.Error("cabeçalho inesperado")
		}
		var d map[string]any
		if err := json.NewDecoder(r.Body).Decode(&d); err != nil {
			t.Error(err)
		}
		if r.URL.Path == rotaTucano+"retirar" {
			if len(d) != 1 || d["pronto"] != true || r.Header.Get("X-Tucano-DM") != "tucano:a" {
				t.Error("pedido de retirada inválido")
			}
			w.Header().Set("Retry-After", "30")
			w.WriteHeader(429)
			return
		}
		http.Redirect(w, r, target.URL, http.StatusTemporaryRedirect)
	}))
	defer srv.Close()

	cliente := clienteSemRedirect(time.Second)
	cliente.Transport = srv.Client().Transport // só aceita o certificado do servidor falso
	c := ConfigTucanoRele{srv.URL, chave}
	err := chamarTucanoRele(context.Background(), cliente, c, "retirar", map[string]any{"pronto": true}, &pedidoTucano{}, "tucano:a")
	if pausaRele(err) != 30*time.Second {
		t.Fatal(err)
	}
	err = chamarTucanoRele(context.Background(), cliente, c, "autorizar", map[string]any{"pedido_id": "teste"}, nil)
	var falha erroRele
	if !errors.As(err, &falha) || falha.status != 307 || destino.Load() != 0 {
		t.Fatal("relé seguiu redirecionamento")
	}
}

// mcpDeResposta é um /mcp mínimo com uma pergunta privada aberta. falha: o send_message responde 500.
func mcpDeResposta(t *testing.T, falha bool, envios *atomic.Int64) *httptest.Server {
	t.Helper()
	const dm = "3596f45e-1817-4035-aa32-6a8c5464a870"
	em := time.Now().Add(-time.Minute).UnixMilli()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p struct {
			Metodo string `json:"method"`
			Params struct {
				Nome string `json:"name"`
			} `json:"params"`
		}
		if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
			t.Error(err)
		}
		texto := func(d any, cerca bool) any {
			b, _ := json.Marshal(d)
			s := string(b)
			if cerca {
				s = "aviso\nBEGIN CONTENT 0123456789ab\n" + s + "\nEND CONTENT 0123456789ab"
			}
			return map[string]any{"content": []map[string]any{{"type": "text", "text": s}}}
		}
		var saida any
		switch cmp.Or(p.Params.Nome, p.Metodo) {
		case "initialize":
			saida = map[string]string{"protocolVersion": "2025-06-18"}
		case "tools/list":
			saida = map[string]any{"tools": []map[string]string{{"name": "send_message"}}}
		case "get_state":
			saida = texto(map[string]any{"you": map[string]string{"key_level": "talk"},
				"agents": []map[string]string{{"id": "a", "name": "Ipê"}}}, true)
		case "list_runs":
			saida = texto([]map[string]any{{"message": "pergunta", "agent": "Ipê", "status": "waiting_input",
				"conversation": "DM Ipê", "at": em}}, false)
		case "list_conversations":
			saida = texto([]map[string]string{{"id": dm, "kind": "dm", "name": "DM with Ipê"}}, false)
		case "read_conversation":
			saida = texto(map[string]any{"conversation": "DM with Ipê", "messages": []map[string]any{
				{"id": "pergunta", "at": em, "author": "Ipê", "status": "waiting_input"}}}, true)
		case "send_message":
			envios.Add(1)
			if falha {
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			saida = texto(map[string]string{"message": "cb223609-aeff-4ae2-a352-78e57bb13795",
				"conversation": "DM with Ipê"}, true)
		default:
			t.Error("chamada inesperada ao MCP")
		}
		json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": saida})
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestTucanoRemotoDespachaNoMaximoUmaVez(t *testing.T) {
	for _, caso := range []struct {
		nome           string
		mudou, falha   bool
		estado, motivo string
		envios         int64
	}{
		{nome: "enviado", estado: "enviado", envios: 1},
		{nome: "estado mudou depois de autorizar", mudou: true, estado: "recusado", motivo: "conversa"},
		{nome: "falha depois de autorizar", falha: true, estado: "indeterminado", motivo: "sem_confirmacao", envios: 1},
	} {
		t.Run(caso.nome, func(t *testing.T) {
			var envios, autorizacoes atomic.Int64
			mcp := mcpDeResposta(t, caso.falha, &envios)
			const pedido = "0f8b6f0e-2c55-4c5e-9c1a-6f1f2d3e4a5b"
			resultados := make(chan map[string]any, 10)
			ciclos := make(chan struct{}, 10)
			var s *Servidor
			var retirado atomic.Bool
			rele := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var d map[string]any
				if err := json.NewDecoder(r.Body).Decode(&d); err != nil {
					t.Error(err)
				}
				switch strings.TrimPrefix(r.URL.Path, rotaTucano) {
				case "retirar":
					if retirado.CompareAndSwap(false, true) {
						json.NewEncoder(w).Encode(pedidoTucano{pedido, "tucano:a", "texto", time.Now().Add(30 * time.Second)})
						return
					}
					select {
					case ciclos <- struct{}{}:
					default:
					}
				case "autorizar":
					autorizacoes.Add(1)
					if caso.mudou {
						s.mu.Lock()
						s.tucano = tucano.Resultado{}
						s.mu.Unlock()
					}
				case "resultado":
					resultados <- d
				}
				w.WriteHeader(http.StatusNoContent)
			}))
			defer rele.Close()
			// O laço cria o próprio cliente; assim ele aceita o certificado do relé falso.
			padrao := http.DefaultTransport
			http.DefaultTransport = rele.Client().Transport
			defer func() { http.DefaultTransport = padrao }()

			config := tucano.Config{URL: mcp.URL + "/mcp", Chave: "tk_" + strings.Repeat("a", 43),
				Responder: tucano.ConfigResposta{Ligado: true, Chave: "tk_" + strings.Repeat("b", 43)}}
			s = Novo(Opcoes{
				Tucano: func() (tucano.Config, bool) { return config, true },
				TucanoRele: func() (ConfigTucanoRele, bool) {
					return ConfigTucanoRele{rele.URL, strings.Repeat("ab", 32)}, true
				},
				Espelho: func() (ConfigEspelho, bool) {
					return ConfigEspelho{URL: rele.URL, Chave: strings.Repeat("cd", 32)}, true
				},
			})
			s.tucano.Moradores = []mundo.Morador{{ID: "tucano:a", Estado: mundo.EsperandoResposta}}
			ctx, cancelar := context.WithCancel(context.Background())
			fim := make(chan struct{})
			go func() { defer close(fim); s.tucanoRemoto(ctx) }()
			defer func() { cancelar(); <-fim }()

			select {
			case d := <-resultados:
				motivo, _ := d["motivo"].(string)
				if d["pedido_id"] != pedido || d["estado"] != caso.estado || motivo != caso.motivo {
					t.Fatalf("recibo inesperado: %v", d)
				}
			case <-time.After(10 * time.Second):
				t.Fatal("sem recibo")
			}
			// Mais uma volta completa do laço: nada é reenviado.
			select {
			case <-ciclos:
			case <-time.After(10 * time.Second):
				t.Fatal("o laço não voltou ao relé")
			}
			if envios.Load() != caso.envios || autorizacoes.Load() != 1 || len(resultados) != 0 {
				t.Fatalf("envios=%d autorizações=%d recibos extras=%d", envios.Load(), autorizacoes.Load(), len(resultados))
			}
		})
	}
}
