package servidor

import (
	"context"
	"sync"
	"time"

	"firmopolis/ponte/internal/acoesbots"
)

type resumoCotas struct {
	EnviosMin      int  `json:"envios_min"`
	EnviosMinMax   int  `json:"envios_min_max"`
	EnviosDia      int  `json:"envios_dia"`
	EnviosDiaMax   int  `json:"envios_dia_max"`
	DebatesHora    int  `json:"debates_hora"`
	DebatesHoraMax int  `json:"debates_hora_max"`
	DebatesDia     int  `json:"debates_dia"`
	DebatesDiaMax  int  `json:"debates_dia_max"`
	DebateAtivo    bool `json:"debate_ativo"`
	DebateDono     bool `json:"debate_dono"`
}

// controleBots aplica cotas por janela e por dia civil local na ponte e acompanha
// o debate ativo para permitir cancelamento explícito e liberação justa.
type controleBots struct {
	mu    sync.Mutex
	agora func() time.Time

	consultasMin []time.Time
	enviosMin    []time.Time
	debatesHora  []time.Time

	diaCivil   string
	enviosDia  int
	debatesDia int

	debateID       string
	debateDono     *cliente
	debateCancelar context.CancelFunc
}

func (c *controleBots) relogio() time.Time {
	if c.agora != nil {
		return c.agora()
	}
	return time.Now()
}

func podarJanela(lista []time.Time, limite time.Time) []time.Time {
	i := 0
	for i < len(lista) && lista[i].Before(limite) {
		i++
	}
	if i == 0 {
		return lista
	}
	return append(lista[:0], lista[i:]...)
}

func (c *controleBots) virarDia(now time.Time) {
	hoje := now.Format("2006-01-02")
	if c.diaCivil != hoje {
		c.diaCivil = hoje
		c.enviosDia = 0
		c.debatesDia = 0
	}
}

func (c *controleBots) reservarConsulta(lim acoesbots.Cotas) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.relogio()
	c.virarDia(now)
	c.consultasMin = podarJanela(c.consultasMin, now.Add(-time.Minute))
	if len(c.consultasMin) >= lim.ConsultasPorMin {
		return false
	}
	c.consultasMin = append(c.consultasMin, now)
	return true
}

func (c *controleBots) reservarEnvio(lim acoesbots.Cotas) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.relogio()
	c.virarDia(now)
	c.enviosMin = podarJanela(c.enviosMin, now.Add(-time.Minute))
	if len(c.enviosMin) >= lim.EnviosPorMinuto || c.enviosDia >= lim.EnviosPorDia {
		return false
	}
	c.enviosMin = append(c.enviosMin, now)
	c.enviosDia++
	return true
}

func (c *controleBots) iniciarDebate(cl *cliente, id string, lim acoesbots.Cotas, preparar bool, cancelar context.CancelFunc) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.relogio()
	c.virarDia(now)
	if c.debateID != "" {
		return "ocupado"
	}
	if !preparar {
		c.debatesHora = podarJanela(c.debatesHora, now.Add(-time.Hour))
		if len(c.debatesHora) >= lim.DebatesPorHora || c.debatesDia >= lim.DebatesPorDia {
			return "cota"
		}
		c.debatesHora = append(c.debatesHora, now)
		c.debatesDia++
	}
	c.debateID = id
	c.debateDono = cl
	c.debateCancelar = cancelar
	return ""
}

func (c *controleBots) encerrarDebate(id string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.debateID != id {
		return false
	}
	c.debateID = ""
	c.debateDono = nil
	c.debateCancelar = nil
	return true
}

func (c *controleBots) cancelarDebate(alvoID string) bool {
	c.mu.Lock()
	if c.debateID == "" || (alvoID != "" && c.debateID != alvoID) {
		c.mu.Unlock()
		return false
	}
	cancelar := c.debateCancelar
	c.debateID = ""
	c.debateDono = nil
	c.debateCancelar = nil
	c.mu.Unlock()
	if cancelar != nil {
		cancelar()
	}
	return true
}

func (c *controleBots) cancelarDoCliente(cl *cliente) {
	c.mu.Lock()
	if c.debateDono != cl || c.debateID == "" {
		c.mu.Unlock()
		return
	}
	cancelar := c.debateCancelar
	c.debateID = ""
	c.debateDono = nil
	c.debateCancelar = nil
	c.mu.Unlock()
	if cancelar != nil {
		cancelar()
	}
}

func (c *controleBots) resumo(cl *cliente, lim acoesbots.Cotas, ativoLegado bool) *resumoCotas {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.relogio()
	c.virarDia(now)
	c.enviosMin = podarJanela(c.enviosMin, now.Add(-time.Minute))
	c.debatesHora = podarJanela(c.debatesHora, now.Add(-time.Hour))
	ativo := c.debateID != "" || ativoLegado
	return &resumoCotas{
		EnviosMin:      len(c.enviosMin),
		EnviosMinMax:   lim.EnviosPorMinuto,
		EnviosDia:      c.enviosDia,
		EnviosDiaMax:   lim.EnviosPorDia,
		DebatesHora:    len(c.debatesHora),
		DebatesHoraMax: lim.DebatesPorHora,
		DebatesDia:     c.debatesDia,
		DebatesDiaMax:  lim.DebatesPorDia,
		DebateAtivo:    ativo,
		DebateDono:     ativo && c.debateDono == cl && cl != nil,
	}
}
