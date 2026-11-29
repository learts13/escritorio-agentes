package tucano

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestTextoDoEscritor(t *testing.T) {
	for _, caso := range []struct{ texto, quer string }{
		{"  cafe\u0301  ", "café"}, {strings.Repeat("😀", 1000), strings.Repeat("😀", 1000)},
		{" /comando", ""}, {"x\u200by", ""}, {"\na", ""}, {"a\u2028b", ""}, {"\xff", ""}, {strings.Repeat("x", 1001), ""},
	} {
		limpo, ok := TextoResposta(caso.texto)
		if limpo != caso.quer || ok != (caso.quer != "") {
			t.Fatalf("normalização inesperada: %q, %v", limpo, ok)
		}
	}
}

const (
	chaveFalarTeste = "tk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
	dmTeste         = "3596f45e-1817-4035-aa32-6a8c5464a870"
	msgTeste        = "cb223609-aeff-4ae2-a352-78e57bb13795"
)

type mcpEscrita struct {
	nivel   string
	caso    string
	agora   int64
	leu     atomic.Int64
	enviou  atomic.Int64
	recebeu chan map[string]any
}

func falsoEscritor(t *testing.T, caso string) (Config, *mcpEscrita) {
	t.Helper()
	arquivo, err := os.ReadFile("testdata/dm-resposta.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Mensagens []map[string]any `json:"messages"`
	}
	if json.Unmarshal(arquivo, &fixture) != nil {
		t.Fatal("fixture inválida")
	}
	f := &mcpEscrita{nivel: "talk", caso: caso, agora: time.Now().Add(-time.Minute).UnixMilli(), recebeu: make(chan map[string]any, 10)}
	switch caso {
	case "read", "configure", "desconhecido":
		f.nivel = caso
	}
	var chamadasDestino atomic.Int64
	destino := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { chamadasDestino.Add(1) }))
	t.Cleanup(func() {
		destino.Close()
		if chamadasDestino.Load() != 0 {
			t.Error("redirect recebeu chamada")
		}
	})
	for i, m := range fixture.Mensagens {
		m["at"] = f.agora + int64(i)
	}
	if caso == "sem thread" || caso == "fim" {
		delete(fixture.Mensagens[1], "thread")
	}
	if caso == "fim" {
		fixture.Mensagens[1]["status"] = "done"
	}
	if caso == "pergunta mais nova" {
		fixture.Mensagens = append(fixture.Mensagens, map[string]any{"id": "outra", "at": f.agora + 2, "thread": "raiz",
			"author": "Ipê", "status": "waiting_input"})
	}
	if caso == "página incompleta" {
		fixture.Mensagens = fixture.Mensagens[1:]
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p struct {
			Metodo string `json:"method"`
			Params struct {
				Nome string         `json:"name"`
				Args map[string]any `json:"arguments"`
			} `json:"params"`
		}
		if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
			t.Error(err)
			http.Error(w, "JSON", 400)
			return
		}
		chave := r.Header.Get("Authorization")
		nivel := f.nivel
		switch chave {
		case "Bearer " + chaveFalarTeste:
			f.leu.Add(1)
		case "Bearer " + chaveTeste:
			nivel = "read"
			if p.Metodo == "tools/call" && p.Params.Nome != "get_state" && p.Params.Nome != "list_runs" {
				t.Error("escritor usou a chave de leitura")
			}
		default:
			t.Error("chave de teste inesperada")
			http.Error(w, "chave", 401)
			return
		}
		agentes := []map[string]any{{"id": "a", "name": "Ipê", "archived": caso == "arquivado"}}
		switch caso {
		case "homônimos":
			agentes = append(agentes, map[string]any{"id": "b", "name": "Ipê"})
		case "alias de agente":
			agentes = append(agentes, map[string]any{"id": "b", "name": "[" + dmTeste + "]"})
		}
		var saida any
		idRPC := 1
		texto := func(d any, cerca bool) any {
			b, _ := json.Marshal(d)
			s := string(b)
			if cerca {
				s = "Aviso do MCP\nBEGIN CONTENT 0123456789ab\n" + s + "\nEND CONTENT 0123456789ab"
			}
			return map[string]any{"content": []map[string]any{{"type": "text", "text": s}}}
		}
		switch p.Metodo {
		case "initialize":
			saida = map[string]string{"protocolVersion": "2025-06-18"}
		case "tools/list":
			ferramentas := []map[string]string{{"name": "get_state"}}
			if nivel != "read" || caso == "read disfarçado" {
				ferramentas = append(ferramentas, map[string]string{"name": "send_message"})
			}
			saida = map[string]any{"tools": ferramentas}
		case "tools/call":
			switch p.Params.Nome {
			case "get_state":
				if caso == "401" && chave == "Bearer "+chaveFalarTeste {
					w.WriteHeader(401)
					return
				}
				if caso == "troca de nível" && f.leu.Load() > 3 {
					nivel = "configure"
				}
				if caso == "read disfarçado" {
					nivel = "read"
				}
				saida = texto(map[string]any{"you": map[string]string{"key_level": nivel},
					"agents": agentes, "channels": []any{}}, true)
			case "list_runs":
				if p.Params.Args["agent"] != "a" || p.Params.Args["limit"] != float64(100) ||
					p.Params.Args["since"].(float64) <= 0 {
					t.Error("list_runs sem escopo")
				}
				rotulo := "DM Ipê"
				if caso == "canal" {
					rotulo = "#algum-canal"
				}
				saida = texto([]map[string]any{{"message": "pergunta", "agent": "Ipê", "status": "waiting_input",
					"conversation": rotulo, "at": f.agora + 1}}, false)
			case "list_conversations":
				conv := []map[string]any{{"id": dmTeste, "kind": "dm", "name": "DM with Ipê"}}
				if caso == "colisão nome" {
					conv = append(conv, map[string]any{"id": "outro", "kind": "channel", "name": "#" + dmTeste})
				}
				if caso == "colisão ID" {
					conv = append(conv, map[string]any{"id": dmTeste, "kind": "channel", "name": "#outro"})
				}
				if caso == "DMs múltiplas" {
					conv = append(conv, map[string]any{"id": msgTeste, "kind": "dm", "name": "DM with Ipê"})
				}
				saida = texto(conv, false)
			case "read_conversation":
				if p.Params.Args["conversation"] != dmTeste {
					t.Error("tentou ler outra conversa")
				}
				saida = texto(map[string]any{"conversation": "DM with Ipê", "messages": fixture.Mensagens}, true)
			case "send_message":
				f.enviou.Add(1)
				f.recebeu <- p.Params.Args
				switch caso {
				case "redirect":
					http.Redirect(w, r, destino.URL, http.StatusTemporaryRedirect)
					return
				case "429":
					w.Header().Set("Retry-After", "600")
					w.WriteHeader(429)
					return
				case "timeout":
					<-r.Context().Done()
					return
				case "envelope inválido":
					idRPC = 2
				}
				saida = texto(map[string]string{"message": msgTeste, "conversation": "DM with Ipê",
					"texto": "SENTINELA_RETORNO"}, caso != "cerca inválida")
			default:
				t.Error("ferramenta fora da lista fechada")
			}
		default:
			t.Error("método fora da lista fechada")
		}
		json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": idRPC, "result": saida})
	}))
	t.Cleanup(srv.Close)
	return Config{URL: srv.URL + "/mcp", Chave: chaveTeste, Responder: ConfigResposta{true, chaveFalarTeste}}, f
}

func TestEscritorConfereDestinoERecibo(t *testing.T) {
	for _, caso := range []struct {
		nome, estado string
		envios       int64
	}{
		{"thread", "enviado", 1}, {"sem thread", "enviado", 1}, {"homônimos", "recusado", 0},
		{"arquivado", "recusado", 0}, {"colisão nome", "recusado", 0}, {"colisão ID", "recusado", 0},
		{"DMs múltiplas", "recusado", 0}, {"alias de agente", "recusado", 0}, {"canal", "recusado", 0}, {"fim", "recusado", 0},
		{"pergunta mais nova", "recusado", 0}, {"página incompleta", "recusado", 0},
		{"cerca inválida", "indeterminado", 1}, {"envelope inválido", "indeterminado", 1},
		{"429", "indeterminado", 1}, {"redirect", "indeterminado", 1}, {"timeout", "indeterminado", 1},
		{"read", "recusado", 0}, {"read disfarçado", "recusado", 0}, {"configure", "recusado", 0}, {"desconhecido", "recusado", 0},
	} {
		t.Run(caso.nome, func(t *testing.T) {
			c, f := falsoEscritor(t, caso.nome)
			e := NovoEscritor(c)
			autorizou := 0
			recibo, err := e.Responder(context.Background(), "tucano:a", " cafe\u0301 ", func(context.Context) error {
				autorizou++
				if caso.nome == "timeout" {
					e.cliente.http.Timeout = 35 * time.Millisecond
				}
				return nil
			})
			if recibo.Estado != caso.estado || f.enviou.Load() != caso.envios || autorizou != int(caso.envios) {
				t.Fatalf("recibo=%+v erro=%v envios=%d autorizações=%d", recibo, err, f.enviou.Load(), autorizou)
			}
			if caso.nome == "429" {
				var espera ErrEspera
				if !errors.As(err, &espera) || espera.Depois != 10*time.Minute {
					t.Fatalf("Retry-After: %v", err)
				}
			}
			if caso.envios == 1 {
				p := <-f.recebeu
				if p["to"] != dmTeste || p["wait_seconds"] != float64(0) || p["text"] != "café" {
					t.Fatal("payload incorreto")
				}
				if thread, tem := p["thread"]; caso.nome == "sem thread" && tem || caso.nome != "sem thread" && thread != "raiz" {
					t.Fatal("thread incorreta")
				}
			}
		})
	}
}

func TestEscritorFalhaFechadoSemAfetarLeitor(t *testing.T) {
	c, f := falsoEscritor(t, "401")
	e := NovoEscritor(c)
	if err := e.Provar(context.Background()); !errors.Is(err, ErrChaveRecusada) {
		t.Fatal(err)
	}
	chamadas := f.leu.Load()
	if err := e.Provar(context.Background()); !errors.Is(err, ErrChaveRecusada) || f.leu.Load() != chamadas {
		t.Fatal("escritor tentou chave recusada novamente")
	}
	if n, err := Testar(context.Background(), c); n != 1 || err != nil {
		t.Fatalf("leitor afetado: %d %v", n, err)
	}
	c.Responder.Chave = c.Chave
	if NovoEscritor(c) != nil {
		t.Fatal("chave compartilhada")
	}
	c.Responder.Chave = "formato inválido"
	if NovoEscritor(c) != nil {
		t.Fatal("config inválida")
	}

	c, f = falsoEscritor(t, "troca de nível")
	e = NovoEscritor(c)
	if err := e.Provar(context.Background()); err != nil {
		t.Fatal(err)
	}
	recibo, err := e.Responder(context.Background(), "tucano:a", "texto", func(context.Context) error {
		t.Error("autorizou após perda de nível")
		return nil
	})
	if f.enviou.Load() != 0 || recibo.Motivo != "chave" || !errors.Is(err, ErrNivel) {
		t.Fatalf("perda de nível: %+v %v", recibo, err)
	}
}

func TestEscritorNaoRepeteComConcorrenciaOuAutorizacaoPerdida(t *testing.T) {
	for _, perdeu := range []bool{true, false} {
		c, f := falsoEscritor(t, "cerca inválida")
		var despacho atomic.Bool
		var grupo sync.WaitGroup
		for range 2 {
			grupo.Go(func() {
				e := NovoEscritor(c) // duas pontes com o mesmo relé
				e.Responder(context.Background(), "tucano:a", "texto", func(context.Context) error {
					if !despacho.CompareAndSwap(false, true) || perdeu {
						return ErrAutorizacao
					}
					return nil
				})
			})
		}
		grupo.Wait()
		esperado := int64(1)
		if perdeu {
			esperado = 0
		}
		if f.enviou.Load() != esperado {
			t.Fatalf("perdeu=%v: realizou %d envios", perdeu, f.enviou.Load())
		}
	}
}
