package servidor

import (
	"context"
	"reflect"

	"firmopolis/ponte/internal/fontes/mausbot"
	"firmopolis/ponte/internal/mundo"
)

// Os moradores do MausBot não passam pelo registro (não têm processo, sessão nem terminal): o
// leitor entrega o conjunto inteiro, e aqui ele vira as mesmas mensagens dos outros moradores. Nunca
// viram pedido de terminal, e a ponte não escreve no OpenMausBot.

func init() { mausbot.Versao = Versao }

// lerMausBot liga o leitor (fora da demonstração). O HTTP roda na goroutine dele, nunca no
// consumidor único; com a fila cheia, o resultado se perde e o leitor o entrega de novo.
func (s *Servidor) lerMausBot(ctx context.Context) {
	if s.op.MausBot == nil || s.demo != nil {
		return
	}
	op := mausbot.Opcoes{Config: s.op.MausBot, Passo: s.op.MausBotPasso, Releitura: s.op.MausBotReleitura, Fora: s.op.MausBotFora}
	mausbot.Rodar(ctx, op, func(r mausbot.Resultado) bool { return s.enfileirar(func() { s.definirMausBot(r) }) })
}

// definirMausBot troca a sala do MausBot: publica quem chegou, mudou ou saiu e, se o workspace
// mudou, reenvia o snapshot (os workspaces só vão nele).
func (s *Servidor) definirMausBot(r mausbot.Resultado) {
	s.mu.Lock()
	defer s.mu.Unlock()
	antes := s.mausbot
	s.mausbot = r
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
