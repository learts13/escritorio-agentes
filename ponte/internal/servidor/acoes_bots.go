package servidor

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"slices"
	"time"

	"firmopolis/ponte/internal/acoesbots"
)

// Uma lista é vinculada ao cliente e à configuração que ele viu. Nem nomes de
// moradores nem ids do espelho servem de endereço. A chave nunca integra a resposta.
type destinoBot struct {
	ID       string `json:"id"`
	Nome     string `json:"nome"`
	Provedor string `json:"provedor"`
	Vinculo  string `json:"vinculo"`
}
type retornoBot struct {
	V        int          `json:"v"`
	Tipo     string       `json:"tipo"`
	ID       string       `json:"id"`
	Estado   string       `json:"estado"`
	Destinos []destinoBot `json:"destinos,omitempty"`
	Texto    string       `json:"texto,omitempty"`
	Cotas    *resumoCotas `json:"cotas,omitempty"`
}
type alvoBot struct {
	destino  acoesbots.Destino
	conversa acoesbots.Conversa
}
type sessaoBots struct {
	alvos    map[string]*alvoBot
	ultimoID string
	perfil   *acoesbots.Perfil
	consulta string
}

// Permite reconhecer o mesmo destino em outra aba desta ponte, sem fornecer o
// endereço ou uma credencial de envio. Reiniciar a ponte exige nova autorização.
var chaveVinculo = []byte(rand.Text())

func vinculoBot(origem string, d acoesbots.Destino) string {
	mac := hmac.New(sha256.New, chaveVinculo)
	_ = json.NewEncoder(mac).Encode([]string{origem, d.Provedor, d.Nome, d.URL, d.Chave})
	return hex.EncodeToString(mac.Sum(nil))
}

var idBot = regexp.MustCompile(`^[a-zA-Z0-9]{16,64}$`)

func (s *Servidor) acaoBot(ctx context.Context, cl *cliente, sessao *sessaoBots, origem, tipo, id, alvo, texto string) retornoBot {
	r := retornoBot{V: 1, Tipo: "bots_resultado", Estado: "desligado"}
	if !idBot.MatchString(id) {
		return r
	}
	r.ID = id
	if origem == "" || s.op.Demo || s.op.AcoesBots == nil || s.op.Origens == nil || !slices.Contains(s.op.Origens(), origem) {
		return r
	}
	cfg, err := acoesbots.Ler(s.op.AcoesBots())
	if err != nil || cfg.Origem != origem {
		sessao.alvos = nil
		return r
	}
	lim := cfg.CotasEfetivas()
	if tipo == "bots_cotas" {
		if !s.bots.reservarConsulta(lim) {
			r.Estado = "cota"
			r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
			return r
		}
		r.Estado = "cotas"
		r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
		return r
	}
	if tipo == "bots_cancelar_debate" {
		if alvo != "" && !idBot.MatchString(alvo) {
			r.Estado = "invalido"
			return r
		}
		cancelou := s.bots.cancelarDebate(alvo)
		if cancelou {
			s.debateAtivo.Store(false)
			r.Estado = "cancelado"
		} else {
			r.Estado = "ocioso"
		}
		r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
		return r
	}
	if tipo == "bots_listar" {
		if !s.bots.reservarConsulta(lim) {
			r.Estado = "cota"
			r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
			return r
		}
		sessao.alvos = make(map[string]*alvoBot)
		for _, d := range cfg.Destinos {
			codigo := rand.Text()
			sessao.alvos[codigo] = &alvoBot{destino: d}
			r.Destinos = append(r.Destinos, destinoBot{codigo, d.Nome, d.Provedor, vinculoBot(origem, d)})
		}
		r.Estado = "pronto"
		r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
		return r
	}
	a := sessao.alvos[alvo]
	if a == nil || !slices.Contains(cfg.Destinos, a.destino) {
		return r
	}
	if tipo == "bots_nova" && a.destino.Provedor == "MausBot" {
		if !s.bots.reservarConsulta(lim) {
			r.Estado = "cota"
			r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
			return r
		}
		a.conversa = acoesbots.Conversa{}
		r.Estado = "nova"
		r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
		return r
	}
	// Uma chamada por segundo na ponte inteira, sem bloquear o consumidor do mapa.
	agora := time.Now().UnixNano()
	antes := s.ultimaAcaoBot.Load()
	if id == sessao.ultimoID || agora-antes < int64(time.Second) || !s.ultimaAcaoBot.CompareAndSwap(antes, agora) {
		r.Estado = "ocupado"
		r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
		return r
	}
	if tipo == "bots_enviar" {
		if !s.bots.reservarEnvio(lim) {
			r.Estado = "cota"
			r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
			return r
		}
	} else if !s.bots.reservarConsulta(lim) {
		r.Estado = "cota"
		r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
		return r
	}
	sessao.ultimoID = id
	r.Estado, r.Texto = a.conversa.Executar(ctx, a.destino, tipo, id, texto)
	r.Cotas = s.bots.resumo(cl, lim, s.debateAtivo.Load())
	return r
}

// A leitura do socket continua durante a geração. Ao fechar o diálogo ou enviar
// bots_cancelar_debate, o cancelamento interrompe a requisição em curso e os próximos turnos.
func (s *Servidor) iniciarDebate(ctx context.Context, cl *cliente, origem string, sessao *sessaoBots, id, texto, tipo, acao string) {
	publicar := func(estado, fala string) bool {
		return s.publicarBot(cl, retornoBot{V: 1, Tipo: "bots_resultado", ID: id, Estado: estado, Texto: fala})
	}
	ler := func() acoesbots.Config {
		if ctx.Err() == nil && origem != "" && !s.op.Demo && s.op.AcoesBots != nil && s.op.Origens != nil && slices.Contains(s.op.Origens(), origem) {
			if cfg, err := acoesbots.Ler(s.op.AcoesBots()); err == nil && cfg.Origem == origem {
				return cfg
			}
		}
		return acoesbots.Config{}
	}
	cfg := ler()
	lim := cfg.CotasEfetivas()
	modelo := cfg.ModeloLocal
	preparar, externo := tipo == "bots_preparar", tipo == "bots_externo"
	segundaRodada := acao == "duas_rodadas"
	if (preparar || tipo == "bots_perfil") && texto != "" {
		publicar("invalido", "")
		return
	}
	if tipo == "bots_perfil" {
		if !s.bots.reservarConsulta(lim) {
			s.publicarBot(cl, retornoBot{V: 1, Tipo: "bots_resultado", ID: id, Estado: "cota", Cotas: s.bots.resumo(cl, lim, s.debateAtivo.Load())})
			return
		}
		sessao.perfil, sessao.consulta = cfg.Externo, id
		if cfg.Externo == nil {
			s.publicarBot(cl, retornoBot{V: 1, Tipo: "bots_resultado", ID: id, Estado: "sem_perfil", Cotas: s.bots.resumo(cl, lim, s.debateAtivo.Load())})
			return
		}
		s.publicarBot(cl, retornoBot{V: 1, Tipo: "bots_resultado", ID: id, Estado: "perfil", Texto: cfg.Externo.Rotulo(), Cotas: s.bots.resumo(cl, lim, s.debateAtivo.Load())})
		return
	}
	if externo {
		perfil := sessao.perfil
		sessao.perfil = nil
		if perfil == nil || sessao.consulta != id || cfg.Externo == nil || *perfil != *cfg.Externo || (acao != "curto" && !segundaRodada) {
			publicar("desligado", "")
			return
		}
	} else if modelo == "" {
		publicar("desligado", "")
		return
	}
	if !s.debateAtivo.CompareAndSwap(false, true) {
		s.publicarBot(cl, retornoBot{V: 1, Tipo: "bots_resultado", ID: id, Estado: "ocupado", Cotas: s.bots.resumo(cl, lim, true)})
		return
	}
	debateCtx, cancelar := context.WithCancel(ctx)
	if motivo := s.bots.iniciarDebate(cl, id, lim, preparar, cancelar); motivo != "" {
		cancelar()
		s.debateAtivo.Store(false)
		s.publicarBot(cl, retornoBot{V: 1, Tipo: "bots_resultado", ID: id, Estado: motivo, Cotas: s.bots.resumo(cl, lim, s.debateAtivo.Load())})
		return
	}
	go func() {
		defer func() {
			cancelar()
			if s.bots.encerrarDebate(id) {
				s.debateAtivo.Store(false)
			}
		}()
		autorizado := func() bool {
			if debateCtx.Err() != nil {
				return false
			}
			atual := ler()
			return atual.Origem == origem && atual.ModeloLocal == modelo && (!externo || (atual.Externo != nil && *atual.Externo == *cfg.Externo))
		}
		if preparar {
			if !publicar("preparando", "") {
				return
			}
			if acoesbots.Preparar(debateCtx, modelo, autorizado) {
				publicar("preparado", "")
			} else if debateCtx.Err() == nil {
				publicar("indisponivel", "")
			}
			return
		}
		var err error
		if externo {
			err = acoesbots.DebaterExterno(debateCtx, modelo, texto, segundaRodada, *cfg.Externo, autorizado, publicar)
		} else {
			err = acoesbots.Debater(debateCtx, modelo, texto, segundaRodada, autorizado, publicar)
		}
		if err != nil && debateCtx.Err() == nil {
			publicar("indisponivel", "")
		}
	}()
}

func (s *Servidor) publicarBot(cl *cliente, msg retornoBot) bool {
	select {
	case cl.fila <- codificar(msg):
		return true
	default:
		cl.fechar()
		return false
	}
}
