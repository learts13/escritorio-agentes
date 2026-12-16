package openbot

import (
	"context"
	"errors"
	"log"
	"reflect"
	"time"

	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

// Resultado é a sala do OpenBot de agora. Workspace nil: tirar tudo.
type Resultado struct {
	Workspace *maestri.Workspace
	Moradores []mundo.Morador
}

// Opcoes do leitor; durações zeradas valem o padrão (os testes encurtam).
type Opcoes struct {
	Config    func() (Config, bool) // o openbot.json, relido a cada Releitura
	Passo     time.Duration         // entre os listar_tarefas (30 s)
	Recuo     time.Duration         // primeira espera depois de uma falha (5 s); dobra até esperaMax
	Releitura time.Duration         // entre as releituras do arquivo (60 s)
	Fora      time.Duration         // sem nenhuma resposta boa por este tempo, os moradores saem (3 min)
	Agora     func() time.Time
}

func padroes(op Opcoes) Opcoes {
	if op.Passo <= 0 {
		op.Passo = 30 * time.Second
	}
	if op.Recuo <= 0 {
		op.Recuo = esperaMin
	}
	if op.Releitura <= 0 {
		op.Releitura = time.Minute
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
	proxima  time.Time // a próxima chamada
	boa      time.Time // a última resposta boa
	falhas   int
	cortou   bool // o corte nos 24 já foi para o log

	atual   Resultado
	vistoEm map[string]time.Time
}

// Rodar lê a fila até ctx acabar. Entrega quando algo muda e, a cada Releitura, de novo o que está valendo
// (quem recebe compara). entregar devolve false quando o resultado se perdeu (fila cheia): ele volta a ser
// entregue a cada Passo até entrar.
func Rodar(ctx context.Context, op Opcoes, entregar func(Resultado) bool) {
	l := &leitor{op: padroes(op), vistoEm: map[string]time.Time{}}
	var releitura time.Time
	var entregue Resultado
	for {
		reforco := false
		if agora := l.op.Agora(); !agora.Before(releitura) {
			l.reler()
			releitura, reforco = agora.Add(l.op.Releitura), true
		}
		if l.cliente != nil && !l.op.Agora().Before(l.proxima) {
			l.ciclo(ctx)
		}
		if ctx.Err() != nil {
			return
		}
		if l.atual.Workspace != nil && l.op.Agora().Sub(l.boa) >= l.op.Fora {
			log.Printf("openbot: %v sem resposta boa; os moradores saem", l.op.Fora)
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

// reler troca o cliente quando o openbot.json muda.
func (l *leitor) reler() {
	c, ok := l.op.Config()
	if !ok {
		c = Config{}
	}
	if c.igual(l.config) {
		return
	}
	l.tirar()
	l.config, l.cliente, l.iniciado, l.falhas, l.proxima, l.cortou = c, nil, false, 0, time.Time{}, false
	l.vistoEm = map[string]time.Time{}
	if ok {
		l.cliente = NovoCliente(c)
	}
}

// tirar esvazia a sala; a fila volta a ser pedida antes de mostrá-la de novo.
func (l *leitor) tirar() { l.atual = Resultado{} }

// ciclo pede o listar_tarefas.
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
			log.Print("openbot: voltou a responder")
		}
		l.falhas, l.proxima = 0, agora.Add(l.op.Passo)
	case errors.Is(err, ErrTokenRecusado):
		log.Print("openbot: token recusado (401); parado até o " + ArquivoConfig + " mudar")
		l.cliente = nil
		l.tirar()
	case errors.Is(err, ErrNivel):
		log.Print("openbot: a leitura da fila foi recusada (nível, escopo ou endereço); parado até o " + ArquivoConfig + " mudar")
		l.cliente = nil
		l.tirar()
	default:
		if l.falhas == 0 {
			log.Printf("%v; tentando de novo com espera crescente", err) // só frases da ponte (cliente.go)
		}
		depois := min(l.op.Recuo<<min(l.falhas, 20), esperaMax)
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
	tarefas, err := l.cliente.Tarefas(ctx)
	if err != nil {
		return err
	}
	agora := l.op.Agora()
	l.boa = agora
	if cortados := donos(tarefas) - maxMoradores; cortados > 0 && !l.cortou {
		l.cortou = true
		log.Printf("openbot: mostrando %d donos; %d ficaram de fora", maxMoradores, cortados)
	}
	ws, moradores := Montar(tarefas, l.config.Projetos, agora, l.vistoEm)
	for _, m := range moradores {
		if _, ok := l.vistoEm[m.ID]; !ok {
			l.vistoEm[m.ID] = agora
		}
	}
	l.atual = Resultado{ws, moradores}
	return nil
}
