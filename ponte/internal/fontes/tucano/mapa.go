package tucano

import (
	"cmp"
	"slices"
	"time"

	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

const (
	// IDWorkspace é o id fixo do Ninho: um Tucano por ponte.
	IDWorkspace            = "tucano"
	prefixoID              = "tucano:"
	maxMoradores, maxBands = 24, 32
	maxNomeBand            = 60
	// abertaMax descarta a execução aberta há mais de um dia (órfã); erroDura é por quanto
	// tempo depois do fim uma falha aparece.
	abertaMax = 24 * time.Hour
	erroDura  = 10 * time.Minute
)

// estadoDe dá o estado e o peso de uma execução; peso 0 não define estado (ocioso).
func estadoDe(r Execucao, agora time.Time) (mundo.Estado, int) {
	aberta := agora.Sub(r.Em) <= abertaMax
	switch r.Status {
	case "waiting_approval":
		if aberta {
			return mundo.EsperandoPermissao, 4
		}
	case "waiting_input":
		if aberta {
			return mundo.EsperandoResposta, 3
		}
	case "working":
		if aberta {
			return mundo.Ocupado, 2
		}
	case "failed", "limit_reached", "interrupted":
		if agora.Sub(r.Fim) <= erroDura {
			return mundo.Erro, 1
		}
	}
	return mundo.Ocioso, 0
}

// Montar é o time no contrato v1: o workspace "Ninho", com uma band por setor, e um morador
// por agente não arquivado (até 24, por nome). antes são os moradores do ciclo anterior (o
// desde fica enquanto o estado não muda) e vistoEm, quando cada um apareceu. Função pura.
func Montar(e Equipe, runs []Execucao, agora time.Time, antes map[string]mundo.Morador, vistoEm map[string]time.Time) (*maestri.Workspace, []mundo.Morador) {
	var vivos []Agente
	for _, a := range e.Agentes {
		if !a.Arquivado {
			vivos = append(vivos, a)
		}
	}
	slices.SortFunc(vivos, func(a, b Agente) int { return cmp.Or(cmp.Compare(a.Nome, b.Nome), cmp.Compare(a.ID, b.ID)) })

	// o Tucano identifica o chefe e a execução pelo nome: só vale o nome único
	porNome := map[string]int{} // nome → índice em vivos; -1: repetido
	for i, a := range vivos {
		if _, repetido := porNome[a.Nome]; repetido {
			porNome[a.Nome] = -1
		} else {
			porNome[a.Nome] = i
		}
	}
	unico := func(nome string) (int, bool) {
		i, ok := porNome[nome]
		return i, ok && i >= 0 && nome != ""
	}
	bands, banda, chefe := setores(vivos, unico)

	doAgente := map[int][]Execucao{}
	for _, r := range runs {
		if i, ok := unico(r.Agente); ok {
			doAgente[i] = append(doAgente[i], r)
		}
	}
	vivos = vivos[:min(len(vivos), maxMoradores)]
	moradores := make([]mundo.Morador, len(vivos))
	for i, a := range vivos {
		id := prefixoID + a.ID
		estado, peso := mundo.Ocioso, 0
		var desde, ultimoFim time.Time
		for _, r := range doAgente[i] {
			if r.Fim.After(ultimoFim) {
				ultimoFim = r.Fim
			}
			if s, p := estadoDe(r, agora); p > 0 && (p > peso || p == peso && r.Em.After(desde)) {
				estado, peso, desde = s, p, r.Em
			}
		}
		if peso == 0 {
			desde = ultimoFim
		}
		if desde.IsZero() {
			var visto bool
			if desde, visto = vistoEm[id]; !visto {
				desde = agora
			}
		}
		if m, ok := antes[id]; ok && m.Estado == estado {
			desde = m.Desde
		}
		moradores[i] = mundo.Morador{ID: id, Nome: a.Nome, Papel: a.Papel, Provedor: mundo.ProvedorTucano, Estado: estado,
			Gerente: chefe[i], WorkspaceID: IDWorkspace, BandID: mundo.Opcional(banda[i]), Projeto: mundo.Opcional(e.Nome), Desde: desde}
	}
	return &maestri.Workspace{ID: IDWorkspace, Nome: "Ninho", Bands: bands}, moradores
}

// setores monta as bands pelo organograma: cada agente sobe pela cadeia de chefes até a raiz;
// a raiz com alguém abaixo é um setor. Quem está num ciclo (ou chega nele) fica sem band.
// banda e chefe são por índice em vivos.
func setores(vivos []Agente, unico func(string) (int, bool)) (bands []maestri.Band, banda map[int]string, chefe map[int]bool) {
	arvore := map[int][]int{} // raiz → a árvore dela, a própria raiz inclusive
	for i := range vivos {
		raiz, vistos := i, map[int]bool{i: true}
		for {
			acima, ok := unico(vivos[raiz].Chefe)
			if !ok {
				arvore[raiz] = append(arvore[raiz], i)
				break
			}
			if vistos[acima] {
				break
			}
			raiz, vistos[acima] = acima, true
		}
	}
	raizes := []int{}
	for raiz, membros := range arvore {
		if len(membros) > 1 {
			raizes = append(raizes, raiz)
		}
	}
	nome := func(raiz int) string { return limpar("Setor de "+vivos[raiz].Nome, maxNomeBand) }
	slices.SortFunc(raizes, func(a, b int) int {
		return cmp.Or(cmp.Compare(nome(a), nome(b)), cmp.Compare(vivos[a].ID, vivos[b].ID))
	})
	bands, banda, chefe = []maestri.Band{}, map[int]string{}, map[int]bool{}
	for _, raiz := range raizes {
		if len(bands) == maxBands {
			break
		}
		b := maestri.Band{ID: prefixoID + "setor:" + vivos[raiz].ID, Nome: nome(raiz), Membros: []string{}}
		for _, i := range arvore[raiz] {
			if i < maxMoradores { // só quem aparece (vivos já vem por nome; o teto corta o fim)
				b.Membros = append(b.Membros, prefixoID+vivos[i].ID)
			}
		}
		if len(b.Membros) == 0 { // o setor inteiro ficou depois do teto: sem band vazia no mapa
			continue
		}
		for _, i := range arvore[raiz] {
			banda[i] = b.ID
		}
		chefe[raiz] = true
		bands = append(bands, b)
	}
	return bands, banda, chefe
}
