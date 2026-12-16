package servidor

import (
	"context"
	"reflect"

	"firmopolis/ponte/internal/fontes/openbot"
	"firmopolis/ponte/internal/mundo"
)

// Os moradores do OpenBot não passam pelo registro (não têm processo, sessão nem terminal): o
// leitor entrega o conjunto inteiro, e aqui ele vira as mesmas mensagens dos outros moradores. Nunca
// viram pedido de terminal, e a ponte não escreve na fila.

func init() { openbot.Versao = Versao }

// lerOpenBot liga o leitor (fora da demonstração). O HTTP roda na goroutine dele, nunca no
// consumidor único; com a fila cheia, o resultado se perde e o leitor o entrega de novo.
func (s *Servidor) lerOpenBot(ctx context.Context) {
	if s.op.OpenBot == nil || s.demo != nil {
		return
	}
	op := openbot.Opcoes{Config: s.op.OpenBot, Passo: s.op.OpenBotPasso, Releitura: s.op.OpenBotReleitura, Fora: s.op.OpenBotFora}
	openbot.Rodar(ctx, op, func(r openbot.Resultado) bool { return s.enfileirar(func() { s.definirOpenBot(r) }) })
}

// definirOpenBot troca a sala do OpenBot: publica quem chegou, mudou ou saiu e, se o workspace
// mudou, reenvia o snapshot (os workspaces só vão nele).
func (s *Servidor) definirOpenBot(r openbot.Resultado) {
	s.mu.Lock()
	defer s.mu.Unlock()
	antes := s.openbot
	s.openbot = r
	sumiram := map[string]mundo.Morador{}
	for _, m := range antes.Moradores {
		sumiram[m.ID] = m
	}
	for _, m := range r.Moradores {
		if velho, ok := sumiram[m.ID]; !ok || !reflect.DeepEqual(velho, m) {
			s.publicar(&m, "")
		}
		delete(sumiram, m.ID)
	}
	for _, m := range antes.Moradores { // na ordem de antes, não na do mapa
		if _, saiu := sumiram[m.ID]; saiu {
			s.publicar(nil, m.ID)
		}
	}
	if !reflect.DeepEqual(antes.Workspace, r.Workspace) {
		s.transmitir(s.snapshot())
	}
}
