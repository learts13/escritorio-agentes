package mausbot

import (
	"cmp"
	"slices"
	"time"

	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

const (
	// IDWorkspace é o id fixo da sala do MausBot: um OpenMausBot por ponte.
	IDWorkspace            = "mausbot"
	prefixoID              = "mausbot:"
	maxMoradores, maxBands = 24, 32
	maxNomeBand            = 60
)

// estadoDe é o estado do morador pelo que o OpenMausBot diz do bot, com a mesma conta do CLI
// oficial: esperando você; trabalhando ou esperando colegas; o resto é ocioso. Proposta a validar
// com o Helbert (README): "esperando colegas" entra como ocupado, e a lista não traz "falhou" nem
// "pausado" (o CLI também não distingue).
func estadoDe(b Bot) mundo.Estado {
	switch {
	case b.EsperandoVoce:
		return mundo.EsperandoResposta
	case b.Ocupado, b.EsperandoTime:
		return mundo.Ocupado
	}
	return mundo.Ocioso
}

// Montar é a frota no contrato v1: a sala "MausBot", uma banda por time e um morador por bot (até
// 24, por nome). antes são os moradores do ciclo anterior: se o estado mudou, o desde é agora, a hora
// da transição. vistoEm é quando cada um apareceu. Função pura.
func Montar(bots []Bot, agora time.Time, antes map[string]mundo.Morador, vistoEm map[string]time.Time) (*maestri.Workspace, []mundo.Morador) {
	ordenados := slices.Clone(bots)
	slices.SortFunc(ordenados, func(a, b Bot) int { return cmp.Or(cmp.Compare(a.Nome, b.Nome), cmp.Compare(a.ID, b.ID)) })
	ordenados = ordenados[:min(len(ordenados), maxMoradores)]
	moradores := make([]mundo.Morador, len(ordenados))
	banda := make([]string, len(ordenados))
	membros := map[string][]string{} // banda → ids
	for i, b := range ordenados {
		id := prefixoID + b.ID
		estado := estadoDe(b)
		desde, visto := vistoEm[id]
		if !visto {
			desde = agora
		}
		if m, ok := antes[id]; ok {
			if m.Estado == estado {
				desde = m.Desde
			} else {
				desde = agora // a hora da transição para o novo estado
			}
		}
		if b.Secao != "" { // sem time, sem banda
			banda[i] = b.Secao
			membros[b.Secao] = append(membros[b.Secao], id)
		}
		moradores[i] = mundo.Morador{ID: id, Nome: b.Nome, Papel: "bot", Provedor: mundo.ProvedorMausBot, Estado: estado,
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
	for i, m := range moradores { // o nome do time só sai quando a banda dele existe
		if nome := banda[i]; nome != "" && existentes[nome] {
			m.BandID = mundo.Opcional(idBanda(nome))
			moradores[i] = m
		}
	}
	return &maestri.Workspace{ID: IDWorkspace, Nome: "MausBot", Bands: bands}, moradores
}

func idBanda(nome string) string { return prefixoID + "banda:" + nome }
