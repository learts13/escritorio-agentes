package acoesbots

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var nomeModelo = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}(:[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63})?$`)

func ModeloValido(nome string) bool {
	return nomeModelo.MatchString(nome) && !strings.Contains(strings.ToLower(nome), "cloud")
}

// O endereço nunca vem da página. Não seguir proxy do ambiente ou redirecionamento.
var ollama = &http.Client{
	Transport:     &http.Transport{Proxy: nil},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func consultar(ctx context.Context, cliente *http.Client, rota string, entrada, saida any) bool {
	corpo, err := json.Marshal(entrada)
	if err != nil {
		return false
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://127.0.0.1:11434/api/"+rota, bytes.NewReader(corpo))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := cliente.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return false
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20+1))
	return err == nil && len(b) <= 1<<20 && json.Unmarshal(b, saida) == nil
}

const regrasDebate = " Responda em português brasileiro. Use somente fatos e números presentes na pergunta original. Nunca acrescente prazos, quantidades, responsáveis ou metas. Em testes use dados fictícios. Não execute ações."

var turnos = [...]struct{ estado, instrucao string }{
	{"proposta", "Você é Lia. Proponha em duas frases como coletar evidências antes de tomar a decisão. Diga exatamente o que registrar. Respeite todas as condições da equipe."},
	{"contraponto", "Você é Bento. Em duas frases, identifique um risco de interpretação dos resultados e uma maneira de evitá-lo com os mesmos recursos. Não crie novos critérios de aprovação."},
	{"replica", "Você é Lia. Responda ao risco apontado por Bento em duas frases curtas. Reafirme as condições originais da equipe com os números exatos, se houver. Ajuste apenas a forma de medir os resultados, sem substituir a meta."},
	{"revisao", "Você é Bento. Compare a réplica de Lia com a pergunta original. Se ela omitiu ou trocou um critério, indique a correção. Senão, diga como conferir se a mudança resolve o risco. Use até duas frases curtas, sem inventar resultados."},
	{"sintese", `Você é Lia. Considere a última avaliação de Bento ao escolher a verificação. Retorne JSON com dois campos.
responsavel: copie apenas o nome de quem decide na pergunta original. Se não há responsável definido, escreva "".
verificar: escreva UMA frase de até 12 palavras sobre o que registrar. Os critérios já aparecem em outra linha. Não repita metas, números, nomes ou justificativas.`},
}

var formatoSintese = json.RawMessage(`{
 "type":"object",
 "properties":{"responsavel":{"type":"string"},"verificar":{"type":"string","minLength":1}},
 "required":["responsavel","verificar"],
 "additionalProperties":false
}`)

// Prefira deixar a decisão aberta a promover um prazo ou uma sugestão
// a critério de aprovação. Preserve as frases explícitas, inclusive decimais.
var fimFrase = regexp.MustCompile(`[.!?](?:\s+|$)|\n+`)
var exigencia = regexp.MustCompile(`(?i)(?:^|\s)(?:(?:exige|exigimos|exigem|somente se|apenas se|s[óo] se|é obrigatório|é necessário)\b|(?:crit[ée]rios?|requisitos?|metas?)(?: de [^:]+)?:)`)
var condicaoInformal = regexp.MustCompile(`(?i)\b(?:` +
	`s[óo] (?:libera|aprova|publica|avan[çc]a)(?:mos|r)? se|` +
	`s[óo] (?:vai|passa) se|` +
	`n[ãa]o podem? (?:ter|haver|ocorrer|falhar)|` +
	`(?:pra|para) (?:liberar|aprovar|publicar|avan[çc]ar),? (?:tem que|precisa|[ée] preciso)` +
	`)\b`)
var semExigencia = regexp.MustCompile(`(?i)\bn[ãa]o (?:exige|exigimos|exigem|[ée] necess[áa]rio|[ée] obrigat[óo]rio)\b`)

func criteriosExplicitos(pergunta string) []string {
	var criterios []string
	pergunta += "\n"
	inicio := 0
	for _, fim := range fimFrase.FindAllStringIndex(pergunta, -1) {
		frase := strings.Join(strings.Fields(pergunta[inicio:fim[1]]), " ")
		inicio = fim[1]
		if strings.HasSuffix(frase, "?") || semExigencia.MatchString(frase) {
			continue
		}
		if exigencia.MatchString(frase) || condicaoInformal.MatchString(frase) {
			criterios = append(criterios, frase)
		}
	}
	return criterios
}

// Uma atribuição explícita da pauta prevalece sobre a interpretação do modelo.
var decisaoExplicita = regexp.MustCompile(`(?i)(?:^|[.!?\n]\s*)(?:a decisão cabe (?:a|à|ao)|quem decide é(?: a| o)?)\s+([^.!?\n,;]+)(?:[.!\n]|$)`)

func formatarSintese(bruto, pergunta string) (string, error) {
	var campos map[string]*string
	if json.Unmarshal([]byte(bruto), &campos) != nil || len(campos) != 2 || campos["responsavel"] == nil || campos["verificar"] == nil {
		return "", errModelo
	}
	normalizar := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	verificar := normalizar(*campos["verificar"])
	if verificar == "" {
		return "", errModelo
	}
	linhas := []string{"Verificar — " + verificar}
	var pendencias []string
	if criterios := criteriosExplicitos(pergunta); len(criterios) > 0 {
		linhas = append(linhas, "Critério da equipe — "+strings.Join(criterios, " "))
	} else {
		pendencias = append(pendencias, "Quais resultados permitem avançar e quais falhas impedem a aprovação?")
	}
	nome := normalizar(*campos["responsavel"])
	if trecho := decisaoExplicita.FindStringSubmatch(pergunta); trecho != nil {
		nome = normalizar(trecho[1])
	}
	if nome != "" && strings.Contains(normalizar(pergunta), nome) {
		linhas = append(linhas, "Decisão — "+nome)
	} else {
		pendencias = append(pendencias, "Quem decide?")
	}
	linhas = append(linhas, "Avançar se — Os resultados atenderem a todos os critérios combinados.", "Adiar se — Faltarem critérios ou evidências, ou algum requisito falhar.")
	if len(pendencias) > 0 {
		linhas = append(linhas, "A definir — "+strings.Join(pendencias, " "))
	}
	return strings.Join(linhas, "\n"), nil
}

var errModelo = errors.New("modelo local indisponível")

// O modelo deve existir localmente antes de qualquer carga ou inferência.
func modeloInstalado(ctx context.Context, cliente *http.Client, modelo string) bool {
	var meta struct {
		Remoto string         `json:"remote_model"`
		Host   string         `json:"remote_host"`
		Info   map[string]any `json:"model_info"`
	}
	return ModeloValido(modelo) && consultar(ctx, cliente, "show", map[string]string{"model": modelo}, &meta) &&
		meta.Remoto == "" && meta.Host == "" && len(meta.Info) > 0
}

// Preparar carrega os pesos sem receber texto do navegador ou iniciar uma conversa.
func Preparar(ctx context.Context, modelo string, autorizado func() bool) bool {
	return preparar(ctx, ollama, modelo, autorizado)
}

func preparar(ctx context.Context, cliente *http.Client, modelo string, autorizado func() bool) bool {
	ctx, cancelar := context.WithTimeout(ctx, 5*time.Minute)
	defer cancelar()
	if !autorizado() || !modeloInstalado(ctx, cliente, modelo) || !autorizado() {
		return false
	}
	var resp struct {
		Done   bool
		Motivo string `json:"done_reason"`
	}
	req := map[string]any{"model": modelo, "stream": false, "keep_alive": "5m"}
	return consultar(ctx, cliente, "generate", req, &resp) && resp.Done && resp.Motivo == "load" && autorizado()
}

// Debater produz só texto. O chamador revalida a autorização a cada turno.
func Debater(ctx context.Context, modelo, texto string, segundaRodada bool, autorizado func() bool, publicar func(string, string) bool) error {
	return debater(ctx, ollama, modelo, texto, segundaRodada, autorizado, publicar)
}

func debater(ctx context.Context, cliente *http.Client, modelo, texto string, segundaRodada bool, autorizado func() bool, publicar func(string, string) bool) error {
	return executarDebate(ctx, cliente, modelo, texto, segundaRodada, Perfil{"ollama", "ollama"}, autorizado, publicar)
}

func DebaterExterno(ctx context.Context, modelo, texto string, segundaRodada bool, perfil Perfil, autorizado func() bool, publicar func(string, string) bool) error {
	if !perfil.Valido(modelo) || perfil.Disponivel() != nil {
		return errModelo
	}
	return executarDebate(ctx, ollama, modelo, texto, segundaRodada, perfil, autorizado, publicar)
}

func executarDebate(ctx context.Context, cliente *http.Client, modelo, texto string, segundaRodada bool, perfil Perfil, autorizado func() bool, publicar func(string, string) bool) error {
	// O primeiro turno pode precisar carregar os pesos na CPU. Todos os
	// turnos dividem o mesmo prazo, inclusive as consultas de metadados.
	ctx, cancelar := context.WithTimeout(ctx, 3*time.Minute)
	defer cancelar()
	if ((perfil.Lia == "ollama" || perfil.Bento == "ollama") && !ModeloValido(modelo)) || strings.TrimSpace(texto) == "" || utf8.RuneCountInString(texto) > 1000 {
		return errModelo
	}
	pauta := ""
	for _, turno := range turnos {
		if !segundaRodada && (turno.estado == "replica" || turno.estado == "revisao") {
			continue
		}
		if ctx.Err() != nil || !autorizado() {
			return errModelo
		}
		motor := perfil.Lia
		if turno.estado == "contraponto" || turno.estado == "revisao" {
			motor = perfil.Bento
		}
		pergunta := pauta + "Pergunta original da equipe\n" + texto
		sistema := turno.instrucao + regrasDebate
		var fala string
		var err error
		if motor == "ollama" {
			if !modeloInstalado(ctx, cliente, modelo) || !autorizado() {
				return errModelo
			}
			req := map[string]any{"model": modelo, "stream": false, "options": map[string]any{"num_predict": 350, "temperature": 0},
				"messages": []map[string]string{
					{"role": "system", "content": sistema},
					{"role": "user", "content": pergunta},
				}}
			if turno.estado == "sintese" {
				req["format"] = formatoSintese
			}
			var resp struct {
				Done    bool
				Motivo  string `json:"done_reason"`
				Message struct{ Content, Role string }
			}
			if !consultar(ctx, cliente, "chat", req, &resp) || !resp.Done || resp.Motivo == "length" || resp.Message.Role != "assistant" {
				return errModelo
			}
			fala = resp.Message.Content
		} else {
			if turno.estado == "sintese" {
				sistema += " Devolva somente JSON válido, sem Markdown. Esquema: " + string(formatoSintese)
			}
			if strings.Contains(motor, ":") {
				fala, err = pedirAPI(ctx, cliente, motor, sistema, pergunta)
			} else {
				fala, err = pedirCLI(ctx, motor, sistema, pergunta)
			}
			if err != nil {
				return errModelo
			}
		}
		fala = strings.TrimSpace(fala)
		if turno.estado == "sintese" {
			var err error
			fala, err = formatarSintese(fala, texto)
			if err != nil {
				return err
			}
		}
		if fala == "" || utf8.RuneCountInString(fala) > 3000 || !autorizado() || !publicar(turno.estado, fala) {
			return errModelo
		}
		pauta += turno.estado + "\n" + fala + "\n\n"
	}
	return nil
}
