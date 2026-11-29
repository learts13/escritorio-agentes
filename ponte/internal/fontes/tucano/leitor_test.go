package tucano

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"firmopolis/ponte/internal/mundo"
)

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
	if op.PassoEquipe == 0 {
		op.PassoEquipe = 40 * time.Millisecond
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

func TestLeitorLeESoChamaAListaFixa(t *testing.T) {
	f := novoFalso(t)
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", func() bool { return l.estado("tucano:ag_ana") == mundo.Ocioso })
	f.mudar(func() { f.execucoes = []map[string]any{execucao("Ana", "working", time.Now(), -1)} })
	ate(t, "ocupado", func() bool { return l.estado("tucano:ag_ana") == mundo.Ocupado })
	f.mudar(func() { f.execucoes = []map[string]any{execucao("Ana", "done", time.Now(), 1)} })
	ate(t, "ocioso", func() bool { return l.estado("tucano:ag_ana") == mundo.Ocioso })
	ate(t, "outro get_state", func() bool {
		n := 0
		for _, c := range f.vistas() {
			if c.Ferramenta == "get_state" {
				n++
			}
		}
		return n >= 3
	})
	f.mudar(func() { f.estado["tucano"] = "Novo nome" })
	ate(t, "o nome novo", func() bool { r, _ := l.ultimo(); return len(r.Moradores) > 0 && r.Moradores[0].Projeto == "Novo nome" })
	permitidas := map[string]bool{"initialize||": true, "tools/list||": true, "tools/call|get_state|{}": true, `tools/call|list_runs|{"limit":100}`: true}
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

func TestLeitorEntregaSoMudancasEReforca(t *testing.T) {
	f := novoFalso(t)
	l := rodar(t, f.config(), Opcoes{PassoEquipe: time.Hour})
	ate(t, "a primeira entrega", l.mostrando)
	ate(t, "vários ciclos", func() bool { return f.n() > 10 })
	if _, n := l.ultimo(); n != 1 {
		t.Fatalf("sem mudança, uma entrega só: %d", n)
	}
	// a cada PassoEquipe o estado vai de novo: um resultado perdido (fila cheia) se corrige
	l = rodar(t, f.config(), Opcoes{})
	ate(t, "o reforço", func() bool { _, n := l.ultimo(); return n >= 3 })
}

func TestLeitorRecusaNivel(t *testing.T) {
	for nome, preparar := range map[string]func(*falso){
		"talk":         func(f *falso) { f.nivel("talk") },
		"configure":    func(f *falso) { f.nivel("configure") },
		"send_message": func(f *falso) { f.talk = true },
	} {
		t.Run(nome, func(t *testing.T) {
			saida := capturarLog(t)
			f := novoFalso(t)
			preparar(f)
			l := rodar(t, f.config(), Opcoes{})
			ate(t, "o aviso", func() bool { return strings.Contains(saida.String(), "gere uma chave Ler") })
			parado(t, f, 200*time.Millisecond)
			if l.mostrando() || strings.Count(saida.String(), "\n") != 1 {
				t.Fatalf("%v %q", l.mostrando(), saida.String())
			}
		})
	}
}

func TestLeitorNivelMudaNoCaminho(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	f.nivel("configure")
	ate(t, "a saída", func() bool { return !l.mostrando() })
	parado(t, f, 200*time.Millisecond)
	if !strings.Contains(saida.String(), "nível configure") {
		t.Fatal(saida.String())
	}
}

func TestLeitor401ParaAteOArquivoMudar(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	f.mudar(func() { f.status = 401 })
	ate(t, "a saída", func() bool { return !l.mostrando() })
	parado(t, f, 200*time.Millisecond)
	if strings.Count(saida.String(), "\n") != 1 || !strings.Contains(saida.String(), "401") {
		t.Fatalf("uma linha só: %q", saida.String())
	}
	f.mudar(func() { f.status = 0 })
	parado(t, f, 150*time.Millisecond) // o mesmo arquivo: nada, mesmo com o Tucano aceitando
	c := f.config()
	c.URL = strings.Replace(c.URL, "127.0.0.1", "localhost", 1)
	l.trocar(c, true)
	ate(t, "volta a ler", l.mostrando)
}

// A entrega que tira o Ninho cai na fila cheia: sem Workspace não há reforço, e mesmo assim
// o nil chega depois.
func TestLeitorReentregaASaidaPerdida(t *testing.T) {
	capturarLog(t)
	f := novoFalso(t)
	l := rodar(t, f.config(), Opcoes{PassoEquipe: time.Hour})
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

func TestLeitorSemConfig(t *testing.T) {
	f := novoFalso(t)
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "os moradores", l.mostrando)
	l.trocar(Config{}, false)
	ate(t, "a saída", func() bool { return !l.mostrando() })
	parado(t, f, 150*time.Millisecond)
}

func TestLeitorEsperaORetryAfter(t *testing.T) {
	for _, st := range []int{429, 503} {
		t.Run(http.StatusText(st), func(t *testing.T) {
			t.Parallel()
			f := novoFalso(t)
			f.status, f.retryAfter = st, "1" // abaixo do mínimo: vale 5 s
			l := rodar(t, f.config(), Opcoes{})
			ate(t, "o primeiro pedido", func() bool { return f.n() == 1 })
			f.mudar(func() { f.status = 0 })
			ate(t, "os moradores", l.mostrando)
			v := f.vistas()
			if d := v[1].Em.Sub(v[0].Em); d < 5*time.Second || d > 8*time.Second {
				t.Fatalf("esperou %v", d)
			}
		})
	}
}

func TestLeitorRecuaESaiDepoisDeFora(t *testing.T) {
	for nome, falha := range map[string]func(w http.ResponseWriter){
		"500":    func(w http.ResponseWriter) { w.WriteHeader(500) },
		"grande": func(w http.ResponseWriter) { io.WriteString(w, strings.Repeat("a", maxCorpo+1)) },
		"corta":  func(w http.ResponseWriter) { panic(http.ErrAbortHandler) },
	} {
		t.Run(nome, func(t *testing.T) {
			saida := capturarLog(t)
			f := novoFalso(t)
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
			if strings.Count(s, "tentando de novo") != 1 || strings.Count(s, "os tucaninhos saem") != 1 || !strings.Contains(s, "voltou") {
				t.Fatalf("log: %q", s)
			}
		})
	}
}

func TestOpcoesPadrao(t *testing.T) {
	op := padroes(Opcoes{})
	if op.Passo != 5*time.Second || op.PassoEquipe != time.Minute || op.Fora != 3*time.Minute || op.Agora == nil {
		t.Fatalf("%+v", op)
	}
}

func TestLeitorAvisaOCorteUmaVez(t *testing.T) {
	saida := capturarLog(t)
	f := novoFalso(t)
	var agentes []any
	for i := range 30 {
		agentes = append(agentes, map[string]any{"id": fmt.Sprint("a", i), "name": fmt.Sprint("N", i)})
	}
	f.estado["agents"] = agentes
	l := rodar(t, f.config(), Opcoes{})
	ate(t, "vários get_state", func() bool { return f.n() > 20 })
	if r, _ := l.ultimo(); len(r.Moradores) != 24 || strings.Count(saida.String(), "ficaram de fora") != 1 {
		t.Fatalf("%d %q", len(r.Moradores), saida.String())
	}
}
