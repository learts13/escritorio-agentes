package acoesbots

import (
	"context"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
)

// Apenas com um modelo já instalado e a nuvem do Ollama desativada.
// Usa pautas fictícias e fixas, sem abrir a configuração nem a ata de ninguém.
func TestDebateReal(t *testing.T) {
	modelo := os.Getenv("PONTE_TESTE_OLLAMA")
	if modelo == "" {
		t.Skip("defina PONTE_TESTE_OLLAMA com o nome do modelo local para testar a inferência")
	}
	const original = "Queremos liberar uma atualização na sexta. Temos 20 voluntários para testar e só dois dias. Como decidir se devemos liberar para toda a equipe? Ainda não há responsável definido."
	const regra = "A equipe exige que pelo menos 18 dos 20 participantes concluam o agendamento sem ajuda e que não haja nenhum erro crítico."
	const criterios = "Devemos abrir a nova agenda para todos? " + regra + " A decisão cabe à Ana. Os testes ainda não aconteceram."
	t.Run("informal", func(t *testing.T) {
		const condicao = "Só libera se 9 de 10 conseguirem entrar sem ajuda."
		const bloqueio = "Não pode ter erro de login."
		sintese := rodadaReal(t, modelo, "Temos dois dias. "+condicao+" "+bloqueio+" Quem decide é a Bia. Como testar?")
		if !strings.Contains(sintese, "\nCritério da equipe — "+condicao+" "+bloqueio+"\nDecisão — Bia\n") {
			t.Error("faltou a regra informal ou a responsável")
		}
	})
	t.Run("em_aberto", func(t *testing.T) {
		sintese := rodadaReal(t, modelo, original)
		if !strings.Contains(sintese, "\nA definir — Quais resultados") || !strings.HasSuffix(sintese, "Quem decide?") {
			t.Error("faltou apontar a decisão em aberto")
		}
	})
	t.Run("criterios_informados", func(t *testing.T) {
		sintese := rodadaReal(t, modelo, criterios)
		if !strings.Contains(sintese, "\nCritério da equipe — "+regra+"\nDecisão — Ana\n") {
			t.Error("a síntese deve preservar a regra inteira e quem decide")
		}
	})
}

func rodadaReal(t *testing.T, modelo, pauta string) string {
	t.Helper()
	numeros := regexp.MustCompile(`[0-9]+`)
	previstos := numeros.FindAllString(strings.ReplaceAll(pauta, "dois dias", "2 dias"), -1)
	var sintese string
	esperado := []string{"proposta", "contraponto", "replica", "revisao", "sintese"}
	inicio := time.Now()
	n := 0
	err := Debater(context.Background(), modelo, pauta, true, func() bool { return true }, func(etapa, texto string) bool {
		if n >= len(esperado) || etapa != esperado[n] || texto == "" {
			t.Fatalf("resposta inesperada na fala %d", n+1)
		}
		t.Logf("%s (%s)\n%s", etapa, time.Since(inicio).Round(time.Millisecond), texto)
		for _, valor := range numeros.FindAllString(texto, -1) {
			if !slices.Contains(previstos, valor) {
				t.Errorf("%s introduziu o número %s", etapa, valor)
			}
		}
		if etapa == "sintese" {
			sintese = texto
			linha, _, _ := strings.Cut(texto, "\n")
			if len(strings.Fields(strings.TrimPrefix(linha, "Verificar — "))) > 24 {
				t.Error("instrução de verificação longa demais")
			}
		}
		n++
		return true
	})
	if err != nil || n != len(esperado) {
		t.Fatalf("rodada incompleta após %d falas (%v)", n, err)
	}
	return sintese
}
