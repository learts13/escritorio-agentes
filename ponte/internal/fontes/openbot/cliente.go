package openbot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Versao vai no User-Agent; o servidor da ponte a preenche com a dela.
var Versao = "dev"

const (
	prazoHTTP = 5 * time.Second
	maxCorpo  = 4 << 20
	// esperaMin e esperaMax limitam o retry-after do 429 e do 503 e o recuo das falhas.
	esperaMin = 5 * time.Second
	esperaMax = 5 * time.Minute

	maxNome = 40
)

var (
	// ErrTokenRecusado é o 401: o token foi revogado ou nunca valeu.
	ErrTokenRecusado = errors.New("openbot: token recusado")
	// ErrNivel é a leitura recusada: 403, ferramenta sem permissão, ou um MCP que não é o da fila. Só muda com a config.
	ErrNivel = errors.New("openbot: a leitura da fila foi recusada")

	errFormato    = errors.New("openbot: resposta em formato inesperado")
	errFerramenta = errors.New("openbot: a leitura da fila falhou")
)

// ErrEspera é o 429 ou o 503: nada antes de Depois.
type ErrEspera struct{ Depois time.Duration }

func (e ErrEspera) Error() string { return "openbot: pediu para esperar " + e.Depois.String() }

// Tarefa é o que a ponte guarda de uma tarefa da fila; o resto da linha (título, prazo, versão, data de
// criação) não entra em struct nenhuma.
type Tarefa struct {
	ID           int
	Dono         string
	Projeto      string
	Estado       string
	AtualizadoEm time.Time
}

// Cliente é o MCP mínimo da fila: um POST por chamada, sem sessão. Os erros trazem só frases da ponte e o
// código HTTP, nunca o corpo, os headers ou o texto da fila.
type Cliente struct {
	c    Config
	http *http.Client
}

func NovoCliente(c Config) *Cliente {
	return &Cliente{c: c, http: &http.Client{Timeout: prazoHTTP,
		// nunca segue redirect: o token só vai ao host configurado
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

// resultado é o que a ponte lê de um result do JSON-RPC.
type resultado struct {
	Content []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
	IsError bool `json:"isError"`
	Tools   []struct {
		Name string `json:"name"`
	} `json:"tools"`
	NextCursor string `json:"nextCursor"`
	// o FastMCP devolve a lista também em structuredContent.result
	Estruturado *struct {
		Result json.RawMessage `json:"result"`
	} `json:"structuredContent"`
}

// chamar é a lista fechada do que a ponte pede à fila: nada fora deste switch sai daqui.
func (c *Cliente) chamar(ctx context.Context, chamada string) (resultado, error) {
	metodo, params := chamada, any(map[string]any{})
	switch chamada {
	case "initialize":
		params = map[string]any{"protocolVersion": "2025-06-18", "capabilities": map[string]any{},
			"clientInfo": map[string]any{"name": "firmopolis-ponte", "version": Versao}}
	case "tools/list":
	case "listar_tarefas":
		metodo, params = "tools/call", map[string]any{"name": "listar_tarefas", "arguments": map[string]any{}}
	default:
		return resultado{}, errors.New("openbot: chamada fora da lista")
	}
	return c.rpc(ctx, metodo, params)
}

func (c *Cliente) rpc(ctx context.Context, metodo string, params any) (resultado, error) {
	corpo, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": metodo, "params": params})
	if err != nil {
		return resultado{}, errFormato
	}
	pedido, err := http.NewRequestWithContext(ctx, http.MethodPost, c.c.URL, bytes.NewReader(corpo))
	if err != nil {
		return resultado{}, errors.New("openbot: endereço inválido")
	}
	pedido.GetBody = nil
	pedido.Header.Set("Authorization", "Bearer "+c.c.Token)
	pedido.Header.Set("Content-Type", "application/json")
	pedido.Header.Set("Accept", "application/json, text/event-stream")
	pedido.Header.Set("User-Agent", "firmopolis-ponte/"+Versao)
	resp, err := c.http.Do(pedido)
	if err != nil {
		return resultado{}, errors.New("openbot: sem resposta")
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusOK:
	case http.StatusUnauthorized:
		return resultado{}, ErrTokenRecusado
	case http.StatusForbidden:
		return resultado{}, ErrNivel
	case http.StatusTooManyRequests, http.StatusServiceUnavailable:
		return resultado{}, ErrEspera{min(EsperaHTTP(resp.Header.Get("Retry-After")), esperaMax)}
	default:
		return resultado{}, fmt.Errorf("openbot: respondeu %d", resp.StatusCode)
	}
	dados, err := io.ReadAll(io.LimitReader(resp.Body, maxCorpo+1))
	if err != nil {
		return resultado{}, errors.New("openbot: sem resposta")
	}
	if len(dados) > maxCorpo {
		return resultado{}, errors.New("openbot: resposta grande demais")
	}
	var r struct {
		JSONRPC string     `json:"jsonrpc"`
		ID      int        `json:"id"`
		Result  *resultado `json:"result"`
		Error   *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if json.Unmarshal(dados, &r) != nil || r.JSONRPC != "2.0" || r.ID != 1 || (r.Result != nil && r.Error != nil) {
		return resultado{}, errFormato
	}
	if r.Error != nil {
		if negado(r.Error.Message) {
			return resultado{}, ErrNivel
		}
		return resultado{}, fmt.Errorf("openbot: respondeu o erro %d", r.Error.Code)
	}
	if r.Result == nil {
		return resultado{}, errFormato
	}
	if r.Result.IsError {
		if len(r.Result.Content) > 0 && negado(r.Result.Content[0].Text) {
			return resultado{}, ErrNivel
		}
		return resultado{}, errFerramenta
	}
	return *r.Result, nil
}

// negadas são as marcas de uma recusa por permissão no texto do servidor. O texto nunca sai daqui: só a
// classificação vira erro da ponte.
var negadas = []string{"nao pode", "não pode", "permiss", "forbidden", "unauthorized", "not authorized", "access denied"}

func negado(texto string) bool {
	t := strings.ToLower(texto)
	for _, m := range negadas {
		if strings.Contains(t, m) {
			return true
		}
	}
	return false
}

// EsperaHTTP respeita os segundos ou a data do Retry-After. O leitor conserva seu teto de recuo.
func EsperaHTTP(valor string) time.Duration {
	const maxSegundos = math.MaxInt64 / int64(time.Second)
	s, err := strconv.ParseUint(valor, 10, 64)
	if err == nil || errors.Is(err, strconv.ErrRange) {
		return max(esperaMin, time.Duration(min(s, uint64(maxSegundos)))*time.Second)
	}
	if data, err := http.ParseTime(valor); err == nil {
		return max(esperaMin, time.Until(data))
	}
	return esperaMin
}

// limpar tira os controles e os espaços das pontas e corta em max runas.
func limpar(s string, max int) string {
	s = strings.TrimSpace(strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, s))
	if r := []rune(s); len(r) > max {
		s = strings.TrimSpace(string(r[:max]))
	}
	return s
}

// maxCampo limita o campo cru antes de filtrar: um campo livre não pode obrigar o filtro a varrer megabytes.
const maxCampo = 64 << 10

// cortarCampo corta em maxCampo bytes sem partir um caractere.
func cortarCampo(s string) string {
	if len(s) <= maxCampo {
		return s
	}
	s = s[:maxCampo]
	for len(s) > 0 {
		r, tamanho := utf8.DecodeLastRuneInString(s)
		if r != utf8.RuneError || tamanho > 1 {
			break
		}
		s = s[:len(s)-1]
	}
	return s
}

// semToken remove o token inteiro e qualquer sequência de 8 ou mais caracteres dele. Roda antes de
// limpar/truncar: um token refletido num campo livre não pode escapar pela posição de corte.
func semToken(s, token string) string {
	if token == "" {
		return s
	}
	s = strings.ReplaceAll(s, token, "")
	if len(token) < 8 {
		return s
	}
	gramas := make(map[string]bool, len(token)-7)
	for i := 0; i+8 <= len(token); i++ {
		gramas[token[i:i+8]] = true
	}
	var b strings.Builder
	for i := 0; i < len(s); {
		if i+8 <= len(s) && gramas[s[i:i+8]] {
			i += 8
			continue
		}
		b.WriteByte(s[i])
		i++
	}
	return b.String()
}

// Iniciar abre a conversa e confere que o MCP é o da fila: a lista de ferramentas, sem paginação, precisa
// trazer listar_tarefas.
func (c *Cliente) Iniciar(ctx context.Context) error {
	if _, err := c.chamar(ctx, "initialize"); err != nil {
		return err
	}
	r, err := c.chamar(ctx, "tools/list")
	if err != nil {
		return err
	}
	if len(r.Tools) == 0 || r.NextCursor != "" { // lista paginada: a ferramenta podia estar na página seguinte
		return errFormato
	}
	for _, t := range r.Tools {
		if t.Name == "listar_tarefas" {
			return nil
		}
	}
	return ErrNivel
}

// Tarefas lê o quadro da fila (listar_tarefas, sem filtro de estado). Só id, dono, projeto, estado e
// atualizado_em são decodificados.
func (c *Cliente) Tarefas(ctx context.Context) ([]Tarefa, error) {
	r, err := c.chamar(ctx, "listar_tarefas")
	if err != nil {
		return nil, err
	}
	var bruto []struct {
		ID           int    `json:"id"`
		Dono         string `json:"dono"`
		Projeto      string `json:"projeto"`
		Estado       string `json:"estado"`
		AtualizadoEm string `json:"atualizado_em"`
	}
	// O FastMCP manda a lista em structuredContent.result (o array) e repete cada tarefa como um bloco
	// de texto. structuredContent manda; sem ele, só vale exatamente um bloco de texto com a lista.
	switch {
	case r.Estruturado != nil:
		if err := decodificarLista(r.Estruturado.Result, &bruto); err != nil {
			return nil, err
		}
	case len(r.Content) == 1 && r.Content[0].Type == "text":
		if err := decodificarLista(json.RawMessage(r.Content[0].Text), &bruto); err != nil {
			return nil, err
		}
	default:
		return nil, errFormato
	}
	tarefas := make([]Tarefa, 0, len(bruto))
	for _, t := range bruto {
		quando, _ := time.Parse(time.RFC3339, t.AtualizadoEm)
		tarefas = append(tarefas, Tarefa{ID: t.ID,
			Dono:    limpar(semToken(cortarCampo(t.Dono), c.c.Token), maxNome),
			Projeto: limpar(semToken(cortarCampo(t.Projeto), c.c.Token), maxNomeBand),
			Estado:  limpar(semToken(cortarCampo(t.Estado), c.c.Token), 40), AtualizadoEm: quando})
	}
	return tarefas, nil
}

// decodificarLista aceita só um array JSON; null, objeto ou vazio não são lista.
func decodificarLista(raw json.RawMessage, bruto any) error {
	var lista []json.RawMessage
	if len(raw) == 0 || json.Unmarshal(raw, &lista) != nil || lista == nil {
		return errFormato
	}
	if json.Unmarshal(raw, bruto) != nil {
		return errFormato
	}
	return nil
}

// Testar confere o token (e a leitura da fila) e conta as tarefas: é o que o setup roda.
func Testar(ctx context.Context, c Config) (tarefas int, err error) {
	cliente := NovoCliente(c)
	if err := cliente.Iniciar(ctx); err != nil {
		return 0, err
	}
	ts, err := cliente.Tarefas(ctx)
	return len(ts), err
}
