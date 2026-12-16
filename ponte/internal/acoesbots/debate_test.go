package acoesbots

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

type transporteTeste func(*http.Request) (*http.Response, error)

func (f transporteTeste) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestDebatePrivado(t *testing.T) {
	for _, caso := range []string{"completo", "curto", "cancelar_replica", "revogar_revisao", "remoto", "revogado", "cancelado", "sem_resposta", "truncada", "sintese_incompleta"} {
		t.Run(caso, func(t *testing.T) {
			chamadas := 0
			esperado := []string{"proposta", "contraponto", "replica", "revisao", "sintese"}
			if caso == "curto" {
				esperado = []string{"proposta", "contraponto", "sintese"}
			}
			var prazo time.Time
			cliente := &http.Client{Transport: transporteTeste(func(r *http.Request) (*http.Response, error) {
				fim, ok := r.Context().Deadline()
				if !ok || (!prazo.IsZero() && !fim.Equal(prazo)) || time.Until(fim) > 3*time.Minute || time.Until(fim) < 2*time.Minute {
					t.Fatal("as chamadas devem compartilhar os três minutos da rodada")
				}
				prazo = fim
				if r.URL.Host != "127.0.0.1:11434" || r.Method != "POST" {
					t.Fatal("host ou método inesperado")
				}
				var req struct {
					Model    string
					Messages []struct{ Role, Content string }
					Stream   bool
					Format   json.RawMessage
				}
				if json.NewDecoder(r.Body).Decode(&req) != nil || req.Model != "teste:1b" || req.Stream {
					t.Fatal("pedido inesperado")
				}
				resposta := `{"model_info":{"general.architecture":"local"}}`
				switch r.URL.Path {
				case "/api/show":
					if len(req.Messages) != 0 {
						t.Fatal("texto na consulta de metadados")
					}
					if caso == "remoto" {
						resposta = `{"remote_model":"abc","model_info":{"a":1}}`
					}
				case "/api/chat":
					chamadas++
					if len(req.Messages) != 2 || req.Messages[0].Role != "system" || req.Messages[1].Role != "user" || !strings.HasSuffix(req.Messages[1].Content, "ideia") {
						t.Fatal("faltou a questão")
					}
					for i := 1; i < chamadas; i++ {
						if !strings.Contains(req.Messages[1].Content, fmt.Sprint("fala", i)) {
							t.Error("faltou o turno anterior")
						}
					}
					resposta = fmt.Sprintf(`{"done":true,"message":{"role":"assistant","content":"fala%d"}}`, chamadas)
					if chamadas == len(esperado) {
						var esquema struct {
							Type     string
							Required []string
						}
						if json.Unmarshal(req.Format, &esquema) != nil || esquema.Type != "object" || !slices.Equal(esquema.Required, []string{"responsavel", "verificar"}) {
							t.Fatal("faltou o esquema da síntese")
						}
						sintese := `{"verificar":"Conferir a entrega","responsavel":""}`
						if caso == "sintese_incompleta" {
							sintese = `{"verificar":"Conferir a entrega"}`
						}
						resposta = fmt.Sprintf(`{"done":true,"message":{"role":"assistant","content":%q}}`, sintese)
					} else if req.Format != nil {
						t.Fatal("formato inesperado antes da síntese")
					}
					if caso == "truncada" {
						resposta = `{"done":true,"done_reason":"length","message":{"role":"assistant","content":"texto incompleto"}}`
					}
					if caso == "sem_resposta" {
						resposta = `{"done":false}`
					}
				default:
					t.Fatal("rota inesperada")
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(resposta))}, nil
			})}
			ctx, cancelar := context.WithCancel(context.Background())
			defer cancelar()
			var falas []string
			err := debater(ctx, cliente, "teste:1b", "ideia", caso != "curto", func() bool {
				return (caso != "revogado" || len(falas) == 0) && (caso != "revogar_revisao" || len(falas) < 4)
			}, func(estado, texto string) bool {
				if estado == "sintese" && (!strings.HasPrefix(texto, "Verificar — Conferir a entrega\n") || !strings.HasSuffix(texto, "Quem decide?")) {
					t.Fatal(texto)
				}
				falas = append(falas, estado)
				if caso == "cancelado" || caso == "cancelar_replica" && estado == "replica" {
					cancelar()
				}
				return true
			})
			if caso == "completo" || caso == "curto" {
				if err != nil || !slices.Equal(falas, esperado) || chamadas != len(esperado) {
					t.Fatal(falas, err)
				}
			} else if caso == "cancelar_replica" || caso == "revogar_revisao" {
				n := 3
				if caso == "revogar_revisao" {
					n = 4
				}
				if err == nil || chamadas != n || !slices.Equal(falas, esperado[:n]) {
					t.Fatal(falas, err)
				}
			} else if caso == "sintese_incompleta" {
				if err == nil || chamadas != 5 || len(falas) != 4 {
					t.Fatal("síntese parcial publicada", falas, err)
				}
			} else if err == nil || chamadas > 1 || caso == "remoto" && chamadas != 0 {
				t.Fatal("deveria interromper o debate")
			}
		})
	}
}
func TestModeloLocal(t *testing.T) {
	for _, modelo := range []string{"m:cloud", "modelo-cloud", "http://fora", "a/b", "", "a b"} {
		if ModeloValido(modelo) {
			t.Fatal(modelo)
		}
	}
	if !ModeloValido("gemma3:4b") {
		t.Fatal("nome local")
	}
}

func TestPrepararSemPauta(t *testing.T) {
	for _, caso := range []string{"local", "remoto", "revogado", "incompleto", "descarregado"} {
		t.Run(caso, func(t *testing.T) {
			var rotas []string
			cliente := &http.Client{Transport: transporteTeste(func(r *http.Request) (*http.Response, error) {
				if fim, ok := r.Context().Deadline(); !ok || time.Until(fim) > 5*time.Minute || time.Until(fim) < 4*time.Minute {
					t.Fatal("o preparo local deve ter cinco minutos")
				}
				rotas = append(rotas, r.URL.Path)
				var dados map[string]any
				if json.NewDecoder(r.Body).Decode(&dados) != nil || dados["model"] != "teste:1b" || r.URL.Host != "127.0.0.1:11434" {
					t.Fatal("destino incorreto")
				}
				corpo := `{"model_info":{"general.architecture":"teste"}}`
				switch r.URL.Path {
				case "/api/show":
					if len(dados) != 1 {
						t.Fatal("dados extras na consulta")
					}
					if caso == "remoto" {
						corpo = `{"remote_host":"fora","model_info":{"a":1}}`
					}
				case "/api/generate":
					if len(dados) != 3 || dados["keep_alive"] != "5m" || dados["stream"] != false {
						t.Fatal("a preparação deve ser vazia")
					}
					corpo = `{"done":true,"done_reason":"load"}`
					if caso == "incompleto" {
						corpo = `{"done":false,"done_reason":"load"}`
					}
					if caso == "descarregado" {
						corpo = `{"done":true,"done_reason":"unload"}`
					}
				default:
					t.Fatal("rota inesperada")
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(corpo))}, nil
			})}
			ok := preparar(context.Background(), cliente, "teste:1b", func() bool { return caso != "revogado" || len(rotas) == 0 })
			if ok != (caso == "local") {
				t.Fatal("estado incorreto")
			}
			n := 2
			if caso == "remoto" || caso == "revogado" {
				n = 1
			}
			if len(rotas) != n || rotas[0] != "/api/show" {
				t.Fatal(rotas)
			}
		})
	}
}

func TestFormatarSintese(t *testing.T) {
	const valida = `{"verificar":"  Contar\n conclusões ","responsavel":"Ana"}`
	texto, err := formatarSintese(valida, "Exigimos 18 de 20. Ana decide.")
	if err != nil || !strings.HasPrefix(texto, "Verificar — Contar conclusões\nCritério da equipe — Exigimos 18 de 20.\nDecisão — Ana\nAvançar se — ") || !strings.Contains(texto, "\nAdiar se — ") || strings.Contains(texto, "A definir") {
		t.Fatal(texto, err)
	}
	texto, err = formatarSintese(valida, "Podemos avançar?")
	if err != nil || strings.Contains(texto, "Ana") || strings.Contains(texto, "18") || !strings.Contains(texto, "A definir — Quais resultados") || !strings.HasSuffix(texto, "Quem decide?") {
		t.Fatal(texto, err)
	}
	for _, bruto := range []string{
		valida[:len(valida)-1],
		strings.Replace(valida, `"Ana"`, "null", 1),
		strings.Replace(valida, `"Ana"`, "18", 1),
		strings.Replace(valida, `Contar\n conclusões`, "  ", 1),
		strings.Replace(valida, "verificar", "outro", 1),
		strings.Replace(valida, "{", `{"outro":"x",`, 1),
	} {
		if texto, err := formatarSintese(bruto, ""); err == nil || texto != "" {
			t.Fatal(bruto)
		}
	}
}

func TestCriteriosExplicitos(t *testing.T) {
	pauta := "Temos 20 pessoas. A equipe exige 99.5% de sucesso?\nCritério: mínimo de 99.5%. Só se não houver erros.\nÉ necessário registrar falhas"
	esperado := []string{"Critério: mínimo de 99.5%.", "Só se não houver erros.", "É necessário registrar falhas"}
	if obtido := criteriosExplicitos(pauta); !slices.Equal(obtido, esperado) {
		t.Fatal(obtido)
	}
}

func TestCriteriosInformais(t *testing.T) {
	for _, frase := range []string{
		"Só libera se 9 de 10 concluírem.",
		"So avancamos se todos passarem.",
		"Pra publicar, tem que passar na revisão.",
		"Para aprovar é preciso atingir 99,5%.",
		"Não pode ter erro de login.",
		"Nao podem ocorrer falhas.",
		"Só passa se o relatório estiver completo.",
	} {
		if obtido := criteriosExplicitos(frase); !slices.Equal(obtido, []string{frase}) {
			t.Errorf("%q virou %q", frase, obtido)
		}
	}
	for _, frase := range []string{
		"Temos 20 voluntários e dois dias.",
		"Só libera se todos passarem?",
		"A equipe não exige aprovação.",
		"Nao e necessario registrar as tentativas.",
		"Não é obrigatório chegar a 90%.",
		"Ana vai testar o login.",
	} {
		if obtido := criteriosExplicitos(frase); len(obtido) != 0 {
			t.Errorf("critério indevido em %q", frase)
		}
	}
}

func TestSinteseDecisaoExplicita(t *testing.T) {
	const resposta = `{"verificar":"Contar conclusões.","responsavel":"equipe"}`
	for _, caso := range []struct{ pauta, nome string }{
		{"A equipe exige 18 de 20. A decisão cabe à Ana. Testes pendentes.", "Ana"},
		{"Quem decide é a Bia. A equipe testa.", "Bia"},
		{"A decisão cabe ao João Paulo.", "João Paulo"},
		{"Quem decide é a Bia?", ""},
	} {
		texto, err := formatarSintese(resposta, caso.pauta)
		if err != nil || caso.nome == "" && !strings.HasSuffix(texto, "Quem decide?") || caso.nome != "" && !strings.Contains(texto, "\nDecisão — "+caso.nome+"\n") {
			t.Errorf("%s: %s (%v)", caso.pauta, texto, err)
		}
	}
}
