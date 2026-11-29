package tucano

import (
	"fmt"
	"reflect"
	"testing"
	"time"

	"firmopolis/ponte/internal/maestri"
	"firmopolis/ponte/internal/mundo"
)

var agora = time.UnixMilli(1764000000000)

func atras(d time.Duration) time.Time { return agora.Add(-d) }

func run(agente, status string, em time.Time, dura time.Duration) Execucao {
	return Execucao{Agente: agente, Status: status, Em: em, Fim: em.Add(dura)}
}

func um(t *testing.T, runs []Execucao, antes map[string]mundo.Morador, visto map[string]time.Time) mundo.Morador {
	t.Helper()
	_, ms := Montar(Equipe{Nome: "N", Agentes: []Agente{{ID: "a", Nome: "Ana", Papel: "P"}}}, runs, agora, antes, visto)
	if len(ms) != 1 {
		t.Fatalf("moradores: %+v", ms)
	}
	return ms[0]
}

func TestMontarMorador(t *testing.T) {
	m := um(t, nil, nil, map[string]time.Time{"tucano:a": atras(time.Hour)})
	quer := mundo.Morador{ID: "tucano:a", Nome: "Ana", Papel: "P", Provedor: "tucano", Estado: mundo.Ocioso,
		WorkspaceID: "tucano", Projeto: "N", Desde: atras(time.Hour)}
	if !reflect.DeepEqual(m, quer) {
		t.Fatalf("%+v", m)
	}
	if m := um(t, nil, nil, nil); !m.Desde.Equal(agora) {
		t.Fatalf("visto agora: %v", m.Desde)
	}
}

func TestEstadoPorPrecedencia(t *testing.T) {
	min1, min2, min3, min4 := atras(time.Minute), atras(2*time.Minute), atras(3*time.Minute), atras(4*time.Minute)
	todas := []Execucao{run("Ana", "failed", min1, 0), run("Ana", "working", min2, 0), run("Ana", "waiting_input", min3, 0), run("Ana", "waiting_approval", min4, 0), run("Ana", "done", atras(time.Second), 0)}
	for i, quer := range []struct {
		estado mundo.Estado
		desde  time.Time
	}{{mundo.EsperandoPermissao, min4}, {mundo.EsperandoResposta, min3}, {mundo.Ocupado, min2}, {mundo.Erro, min1}} {
		m := um(t, todas[:4-i], nil, nil)
		if m.Estado != quer.estado || !m.Desde.Equal(quer.desde) {
			t.Errorf("com %d execuções: %s %v", 4-i, m.Estado, m.Desde)
		}
	}
	// empate de peso: a mais nova
	for _, ordem := range [][]Execucao{{run("Ana", "working", min3, 0), run("Ana", "working", min1, 0)}, {run("Ana", "working", min1, 0), run("Ana", "working", min3, 0)}} {
		if m := um(t, ordem, nil, nil); !m.Desde.Equal(min1) {
			t.Errorf("desempate: %v", m.Desde)
		}
	}
	for _, s := range []string{"done", "stopped", "paused"} {
		if m := um(t, []Execucao{run("Ana", s, min1, time.Second)}, nil, nil); m.Estado != mundo.Ocioso {
			t.Errorf("%s: %s", s, m.Estado)
		}
	}
	for _, s := range []string{"limit_reached", "interrupted"} {
		if m := um(t, []Execucao{run("Ana", s, min1, time.Second)}, nil, nil); m.Estado != mundo.Erro {
			t.Errorf("%s: %s", s, m.Estado)
		}
	}
}

func TestErroContaPeloFim(t *testing.T) {
	// começou há 1 h e acabou há 9 min: ainda é erro
	if m := um(t, []Execucao{run("Ana", "failed", atras(time.Hour), 51*time.Minute)}, nil, nil); m.Estado != mundo.Erro {
		t.Fatal(m.Estado)
	}
	fim := atras(10*time.Minute + time.Second)
	m := um(t, []Execucao{run("Ana", "failed", fim.Add(-time.Minute), time.Minute)}, nil, nil)
	if m.Estado != mundo.Ocioso || !m.Desde.Equal(fim) {
		t.Fatalf("passou de 10 min: %s %v", m.Estado, m.Desde)
	}
}

func TestExecucaoAbertaVelhaNaoConta(t *testing.T) {
	for _, s := range []string{"working", "waiting_input", "waiting_approval"} {
		if m := um(t, []Execucao{run("Ana", s, atras(24*time.Hour+time.Second), 0)}, nil, nil); m.Estado != mundo.Ocioso {
			t.Errorf("%s há mais de 24 h: %s", s, m.Estado)
		}
		if m := um(t, []Execucao{run("Ana", s, atras(23*time.Hour), 0)}, nil, nil); m.Estado == mundo.Ocioso {
			t.Errorf("%s há 23 h conta", s)
		}
	}
}

func TestDesdeEstavel(t *testing.T) {
	antes := map[string]mundo.Morador{"tucano:a": {ID: "tucano:a", Estado: mundo.Ocupado, Desde: atras(time.Hour)}}
	if m := um(t, []Execucao{run("Ana", "working", atras(time.Second), 0)}, antes, nil); !m.Desde.Equal(atras(time.Hour)) {
		t.Fatalf("mesmo estado: %v", m.Desde)
	}
	fim := atras(time.Minute)
	m := um(t, []Execucao{run("Ana", "done", atras(2*time.Minute), time.Minute), run("Ana", "done", atras(time.Hour), time.Minute)}, antes, nil)
	if m.Estado != mundo.Ocioso || !m.Desde.Equal(fim) {
		t.Fatalf("ocioso: o fim da mais nova: %v", m.Desde)
	}
}

func TestNomeAmbiguoOuDesconhecido(t *testing.T) {
	e := Equipe{Agentes: []Agente{{ID: "a", Nome: "Ana"}, {ID: "b", Nome: "Ana"}, {ID: "c", Nome: "Caio", Chefe: "Ana"}, {ID: "d", Nome: "Duda", Chefe: "Ninguém"}, {ID: "v", Nome: "Duda", Arquivado: true}}}
	ws, ms := Montar(e, []Execucao{run("Ana", "working", agora, 0), run("Zé", "working", agora, 0), run("Duda", "working", agora, 0)}, agora, nil, nil)
	if len(ms) != 4 || len(ws.Bands) != 0 {
		t.Fatalf("%+v %+v", ms, ws)
	}
	for _, m := range ms {
		// o arquivado não conta para a ambiguidade: Duda é única
		if quer := map[string]mundo.Estado{"tucano:a": mundo.Ocioso, "tucano:b": mundo.Ocioso, "tucano:c": mundo.Ocioso, "tucano:d": mundo.Ocupado}[m.ID]; m.Estado != quer || m.BandID != "" {
			t.Errorf("%s: %s %s", m.ID, m.Estado, m.BandID)
		}
	}
}

func TestTetoDe24PorNome(t *testing.T) {
	var e Equipe
	for i := 29; i >= 0; i-- {
		e.Agentes = append(e.Agentes, Agente{ID: fmt.Sprint("a", i), Nome: fmt.Sprintf("N%02d", i)})
	}
	e.Agentes = append(e.Agentes, Agente{ID: "arq", Nome: "A", Arquivado: true})
	_, ms := Montar(e, nil, agora, nil, nil)
	if len(ms) != 24 || ms[0].Nome != "N00" || ms[23].Nome != "N23" {
		t.Fatalf("%d %s %s", len(ms), ms[0].Nome, ms[len(ms)-1].Nome)
	}
	_, ms = Montar(Equipe{Agentes: []Agente{{ID: "z", Nome: "Ana"}, {ID: "a", Nome: "Ana"}}}, nil, agora, nil, nil)
	if ms[0].ID != "tucano:a" {
		t.Fatal("empate no nome: pelo id")
	}
}

func TestSetores(t *testing.T) {
	e := Equipe{Agentes: []Agente{
		{ID: "c", Nome: "Carla", Chefe: "Bruno"}, {ID: "a", Nome: "Alice"}, {ID: "b", Nome: "Bruno", Chefe: "Alice"},
		{ID: "s", Nome: "Solto"},
		{ID: "x", Nome: "Xis", Chefe: "Ypsilon"}, {ID: "y", Nome: "Ypsilon", Chefe: "Xis"}, {ID: "w", Nome: "Wando", Chefe: "Xis"},
		{ID: "eu", Nome: "Eu", Chefe: "Eu"},
		{ID: "o", Nome: "Orfa", Chefe: "Velho"}, {ID: "p", Nome: "Pupilo", Chefe: "Orfa"}, {ID: "v", Nome: "Velho", Arquivado: true},
	}}
	ws, ms := Montar(e, nil, agora, nil, nil)
	quer := &maestri.Workspace{ID: "tucano", Nome: "Ninho", Bands: []maestri.Band{
		{ID: "tucano:setor:a", Nome: "Setor de Alice", Membros: []string{"tucano:a", "tucano:b", "tucano:c"}},
		{ID: "tucano:setor:o", Nome: "Setor de Orfa", Membros: []string{"tucano:o", "tucano:p"}}}}
	if !reflect.DeepEqual(ws, quer) {
		t.Fatalf("%+v", ws)
	}
	for _, m := range ms {
		banda := map[string]mundo.Opcional{"tucano:a": "tucano:setor:a", "tucano:b": "tucano:setor:a", "tucano:c": "tucano:setor:a",
			"tucano:o": "tucano:setor:o", "tucano:p": "tucano:setor:o"}[m.ID]
		if m.BandID != banda || m.Gerente != (m.ID == "tucano:a" || m.ID == "tucano:o") {
			t.Errorf("%s: %q %v", m.ID, m.BandID, m.Gerente)
		}
	}
	if ws, _ := Montar(Equipe{}, nil, agora, nil, nil); ws.Bands == nil {
		t.Fatal("bands nunca é null no JSON")
	}
}

func TestTetoDe32Setores(t *testing.T) {
	var e Equipe
	for i := 0; i < 40; i++ {
		chefe := fmt.Sprintf("C%02d%s", i, "ççççççççççççççççççççççççççççççççççççç")
		e.Agentes = append(e.Agentes, Agente{ID: fmt.Sprint("c", i), Nome: chefe}, Agente{ID: fmt.Sprint("f", i), Nome: fmt.Sprintf("A%02d", i), Chefe: chefe})
	}
	ws, ms := Montar(e, nil, agora, nil, nil)
	// 40 setores; só os 24 com alguém no teto de moradores viram band (setor vazio não entra, nem gasta o teto de 32)
	if len(ws.Bands) != 24 || ws.Bands[0].ID != "tucano:setor:c0" || ws.Bands[23].ID != "tucano:setor:c23" || len([]rune(ws.Bands[0].Nome)) != 49 {
		t.Fatalf("%d %+v", len(ws.Bands), ws.Bands[0])
	}
	nas := map[mundo.Opcional]bool{"": true}
	for _, b := range ws.Bands {
		nas[mundo.Opcional(b.ID)] = true
	}
	for j, b := range ws.Bands { // só os membros que aparecem no teto de 24 (A00..A23; os chefes Cnn ficam de fora)
		if quer := []string{fmt.Sprint("tucano:f", j)}; !reflect.DeepEqual(b.Membros, quer) {
			t.Errorf("%s: %v", b.ID, b.Membros)
		}
	}
	for _, m := range ms { // A00..A23: os de setor cortado ficam sem band
		if !nas[m.BandID] {
			t.Errorf("%s aponta para um setor cortado: %s", m.ID, m.BandID)
		}
	}
}
