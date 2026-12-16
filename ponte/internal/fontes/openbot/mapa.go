package openbot

import (
	"cmp"
	"slices"
	"time"

	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

const (
	// IDWorkspace é o id fixo da sala do OpenBot: uma fila por ponte.
	IDWorkspace            = "openbot"
	prefixoID              = "openbot:"
	maxMoradores, maxBands = 24, 32
	maxNomeBand            = 60
	// erroDura é por quanto tempo depois da última mudança uma tarefa bloqueada ou vetada aparece como erro.
	erroDura = 10 * time.Minute
	// bandaFila é a banda única de quem não tem projeto liberado na config.
	bandaFila = "Fila"
)

// estadoDe dá o estado e o peso de uma tarefa da fila; peso 0 não define estado (ocioso). Proposta a
// validar com o Helbert (README): o que está em andamento conta como ocupado, o que travou há pouco como
// erro e o resto como livre.
func estadoDe(t Tarefa, agora time.Time) (mundo.Estado, int) {
	switch t.Estado {
	case "implementacao", "deploy_homolog", "deploy_prod", "revisao", "spec":
		return mundo.Ocupado, 2
	case "bloqueado", "vetado":
		if agora.Sub(t.AtualizadoEm) <= erroDura {
			return mundo.Erro, 1
		}
	}
	return mundo.Ocioso, 0
}

// resumir escolhe a tarefa que define o estado do dono: a de maior peso e, no empate, a mais recente (e a
// de id maior, se a hora for a mesma). Sem tarefa ativa, vale a última atualização vista.
func resumir(tarefas []Tarefa, agora time.Time) (mundo.Estado, time.Time, string) {
	estado, peso := mundo.Ocioso, 0
	var desde, recente time.Time
	var idEstado, idRecente int
	var projetoEstado, projetoRecente string
	for _, t := range tarefas {
		if t.AtualizadoEm.After(recente) || t.AtualizadoEm.Equal(recente) && t.ID > idRecente {
			recente, idRecente, projetoRecente = t.AtualizadoEm, t.ID, t.Projeto
		}
		s, p := estadoDe(t, agora)
		if p == 0 {
			continue
		}
		if p > peso || p == peso && (t.AtualizadoEm.After(desde) || t.AtualizadoEm.Equal(desde) && t.ID > idEstado) {
			estado, peso, desde, idEstado, projetoEstado = s, p, t.AtualizadoEm, t.ID, t.Projeto
		}
	}
	if peso == 0 {
		return mundo.Ocioso, recente, projetoRecente
	}
	return estado, desde, projetoEstado
}

// Montar é o quadro no contrato v1: a sala "OpenBot" e um morador por dono de tarefa (até 24, por nome).
// projetos é a lista dos que podem virar banda; vazia, todo mundo fica na banda "Fila" e nenhum nome de
// projeto sai daqui. O desde é sempre o da tarefa escolhida por resumir (a hora da transição para o novo
// estado, mesmo que a aparência seja a mesma) e, sem tarefa com hora, a primeira vez em que apareceu
// (vistoEm) ou agora. Função pura.
func Montar(tarefas []Tarefa, projetos []string, agora time.Time, vistoEm map[string]time.Time) (*maestri.Workspace, []mundo.Morador) {
	porDono := map[string][]Tarefa{}
	for _, t := range tarefas {
		if t.Dono != "" {
			porDono[t.Dono] = append(porDono[t.Dono], t)
		}
	}
	donos := make([]string, 0, len(porDono))
	for d := range porDono {
		donos = append(donos, d)
	}
	slices.SortFunc(donos, cmp.Compare)
	if len(donos) > maxMoradores {
		donos = donos[:maxMoradores]
	}
	semProjetos := len(projetos) == 0
	moradores := make([]mundo.Morador, len(donos))
	banda := make([]string, len(donos))
	membros := map[string][]string{} // banda → ids
	for i, dono := range donos {
		id := prefixoID + dono
		estado, desde, projeto := resumir(porDono[dono], agora)
		if desde.IsZero() {
			var visto bool
			if desde, visto = vistoEm[id]; !visto {
				desde = agora
			}
		}
		if semProjetos {
			banda[i] = bandaFila
		} else if slices.Contains(projetos, projeto) {
			banda[i] = projeto
		}
		if banda[i] != "" {
			membros[banda[i]] = append(membros[banda[i]], id)
		}
		moradores[i] = mundo.Morador{ID: id, Nome: dono, Papel: "bot", Provedor: mundo.ProvedorOpenBot, Estado: estado,
			WorkspaceID: IDWorkspace, Desde: desde}
	}
	bands := []maestri.Band{}
	existentes := map[string]bool{}
	nomes := make([]string, 0, len(membros))
	for nome := range membros {
		nomes = append(nomes, nome)
	}
	slices.SortFunc(nomes, cmp.Compare)
	for _, nome := range nomes[:min(len(nomes), maxBands)] {
		bands = append(bands, maestri.Band{ID: idBanda(nome), Nome: nome, Membros: membros[nome]})
		existentes[nome] = true
	}
	for i, m := range moradores { // o nome do projeto só sai quando a banda dele existe
		if nome := banda[i]; nome != "" && existentes[nome] {
			m.BandID = mundo.Opcional(idBanda(nome))
			if !semProjetos {
				m.Projeto = mundo.Opcional(nome)
			}
			moradores[i] = m
		}
	}
	return &maestri.Workspace{ID: IDWorkspace, Nome: "OpenBot", Bands: bands}, moradores
}

func idBanda(nome string) string { return prefixoID + "banda:" + nome }

// donos conta os donos distintos com tarefa na fila (o que o teto de 24 corta).
func donos(tarefas []Tarefa) int {
	vistos := map[string]bool{}
	for _, t := range tarefas {
		if t.Dono != "" {
			vistos[t.Dono] = true
		}
	}
	return len(vistos)
}
