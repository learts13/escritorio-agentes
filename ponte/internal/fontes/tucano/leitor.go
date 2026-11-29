package tucano

import (
	"context"
	"errors"
	"log"
	"reflect"
	"time"

	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

// Resultado é o Ninho de agora. Workspace nil: tirar tudo.
type Resultado struct {
	Workspace *maestri.Workspace
	Moradores []mundo.Morador
}

// Opcoes do leitor; durações zeradas valem o padrão (os testes encurtam).
type Opcoes struct {
	Config      func() (Config, bool) // o tucano.json, relido a cada PassoEquipe
	Passo       time.Duration         // entre os list_runs (5 s); também a base do recuo
	PassoEquipe time.Duration         // entre os get_state e as releituras do arquivo (60 s)
	Fora        time.Duration         // sem nenhuma resposta boa por este tempo, os tucaninhos saem (3 min)
	Agora       func() time.Time
}

func padroes(op Opcoes) Opcoes {
	if op.Passo <= 0 {
		op.Passo = 5 * time.Second
	}
	if op.PassoEquipe <= 0 {
		op.PassoEquipe = time.Minute
	}
	if op.Fora <= 0 {
		op.Fora = 3 * time.Minute
	}
	if op.Agora == nil {
		op.Agora = time.Now
	}
	return op
}

type leitor struct {
	op     Opcoes
	config Config

	cliente  *Cliente // nil: sem config, ou parado (401 ou nível) até o arquivo mudar
	iniciado bool
	equipe   *Equipe
	equipeEm time.Time
	proxima  time.Time // a próxima chamada
	boa      time.Time // a última resposta boa
	falhas   int
	cortou   bool // o corte nos 24 já foi para o log

	atual   Resultado
	vistoEm map[string]time.Time
}

// Rodar lê o Tucano até ctx acabar. Entrega quando algo muda e, a cada PassoEquipe, de novo o
// que está valendo (quem recebe compara). entregar devolve false quando o resultado se perdeu
// (fila cheia): ele volta a ser entregue a cada Passo até entrar.
func Rodar(ctx context.Context, op Opcoes, entregar func(Resultado) bool) {
	l := &leitor{op: padroes(op), vistoEm: map[string]time.Time{}}
	var releitura time.Time
	var entregue Resultado
	for {
		reforco := false
		if agora := l.op.Agora(); !agora.Before(releitura) {
			l.reler()
			releitura, reforco = agora.Add(l.op.PassoEquipe), true
		}
		if l.cliente != nil && !l.op.Agora().Before(l.proxima) {
			l.ciclo(ctx)
		}
		if ctx.Err() != nil {
			return
		}
		if l.atual.Workspace != nil && l.op.Agora().Sub(l.boa) >= l.op.Fora {
			log.Printf("tucano: %v sem resposta boa; os tucaninhos saem", l.op.Fora)
			l.tirar()
		}
		pendente := false
		if !reflect.DeepEqual(l.atual, entregue) || reforco && l.atual.Workspace != nil {
			if entregar(l.atual) {
				entregue = l.atual
			} else {
				pendente = !reflect.DeepEqual(l.atual, entregue)
			}
		}
		acordar := releitura
		if repetir := l.op.Agora().Add(l.op.Passo); pendente && repetir.Before(acordar) {
			acordar = repetir
		}
		if l.cliente != nil && l.proxima.Before(acordar) {
			acordar = l.proxima
		}
		if fim := l.boa.Add(l.op.Fora); l.atual.Workspace != nil && fim.Before(acordar) {
			acordar = fim
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(max(time.Millisecond, acordar.Sub(l.op.Agora()))):
		}
	}
}

// reler troca o cliente quando o tucano.json muda.
func (l *leitor) reler() {
	c, ok := l.op.Config()
	if !ok {
		c = Config{}
	}
	// Mudanças do escritor não reiniciam a leitura nem levam a chave talk para o cliente leitor.
	c.Responder = ConfigResposta{}
	if c == l.config {
		return
	}
	l.tirar()
	l.config, l.cliente, l.iniciado, l.falhas, l.proxima, l.cortou = c, nil, false, 0, time.Time{}, false
	l.vistoEm = map[string]time.Time{}
	if ok {
		l.cliente = NovoCliente(c)
	}
}

// tirar esvazia o Ninho; o get_state volta a ser pedido antes de mostrá-lo de novo.
func (l *leitor) tirar() { l.atual, l.equipe = Resultado{}, nil }

// ciclo pede o get_state (quando é a hora) e o list_runs.
func (l *leitor) ciclo(ctx context.Context) {
	err := l.ler(ctx)
	if ctx.Err() != nil {
		return
	}
	agora := l.op.Agora()
	var espera ErrEspera
	switch {
	case err == nil:
		if l.falhas > 0 {
			log.Print("tucano: voltou a responder")
		}
		l.falhas, l.proxima = 0, agora.Add(l.op.Passo)
	case errors.Is(err, ErrChaveRecusada):
		log.Print("tucano: chave recusada (401); parado até o " + ArquivoConfig + " mudar")
		l.cliente = nil
		l.tirar()
	case errors.Is(err, ErrNivel):
		log.Printf("tucano: a chave do Tucano tem nível %s; gere uma chave Ler e tire esta em Configurações › Harnesses", NivelDe(err))
		l.cliente = nil
		l.tirar()
	default:
		if l.falhas == 0 {
			log.Printf("%v; tentando de novo com espera crescente", err) // só frases da ponte (cliente.go)
		}
		depois := min(l.op.Passo<<min(l.falhas, 20), esperaMax)
		if errors.As(err, &espera) {
			depois = espera.Depois
		}
		l.falhas++
		l.proxima = agora.Add(depois)
	}
}

func (l *leitor) ler(ctx context.Context) error {
	if !l.iniciado {
		if err := l.cliente.Iniciar(ctx); err != nil {
			return err
		}
		l.iniciado, l.boa = true, l.op.Agora()
	}
	if l.equipe == nil || l.op.Agora().Sub(l.equipeEm) >= l.op.PassoEquipe {
		e, err := l.cliente.Equipe(ctx)
		if err != nil {
			return err
		}
		l.equipe, l.equipeEm, l.boa = &e, l.op.Agora(), l.op.Agora()
		if cortados := ativos(e) - maxMoradores; cortados > 0 && !l.cortou {
			l.cortou = true
			log.Printf("tucano: mostrando %d agentes; %d ficaram de fora", maxMoradores, cortados)
		}
	}
	runs, err := l.cliente.Execucoes(ctx)
	if err != nil {
		return err
	}
	agora := l.op.Agora()
	l.boa = agora
	antes := map[string]mundo.Morador{}
	for _, m := range l.atual.Moradores {
		antes[m.ID] = m
	}
	ws, moradores := Montar(*l.equipe, runs, agora, antes, l.vistoEm)
	for _, m := range moradores {
		if _, ok := l.vistoEm[m.ID]; !ok {
			l.vistoEm[m.ID] = agora
		}
	}
	l.atual = Resultado{ws, moradores}
	return nil
}

func ativos(e Equipe) (n int) {
	for _, a := range e.Agentes {
		if !a.Arquivado {
			n++
		}
	}
	return n
}
