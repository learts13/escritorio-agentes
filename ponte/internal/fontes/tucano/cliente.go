package tucano

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Versao vai no User-Agent; o servidor da ponte a preenche com a dela.
var Versao = "dev"

const (
	prazoHTTP = 5 * time.Second
	maxCorpo  = 4 << 20
	// esperaMin e esperaMax limitam o retry-after do 429 e do 503 e o recuo das falhas.
	esperaMin = 5 * time.Second
	esperaMax = 5 * time.Minute

	maxNome, maxPapel, maxNomeTucano = 40, 40, 60
	maxAgentes                       = 500 // do get_state, o resto é ignorado
	nivelLer                         = "read"
)

var (
	// ErrChaveRecusada é o 401: a chave foi tirada ou nunca valeu.
	ErrChaveRecusada = errors.New("tucano: chave recusada")
	// ErrNivel: a chave pode mais que ler (ou não tem o acesso de leitura).
	ErrNivel = errors.New("tucano: a chave não é de nível Ler")

	errFormato = errors.New("tucano: resposta em formato inesperado")
)

// ErrEspera é o 429 ou o 503: nada antes de Depois.
type ErrEspera struct{ Depois time.Duration }

func (e ErrEspera) Error() string { return "tucano: pediu para esperar " + e.Depois.String() }

// erroNivel é o ErrNivel que sabe o nível da chave, para o aviso. O valor é sempre um dos
// textos da ponte, nunca o que o Tucano mandou.
type erroNivel string

func (e erroNivel) Error() string      { return ErrNivel.Error() }
func (e erroNivel) Is(alvo error) bool { return alvo == ErrNivel }

// NivelDe é o nível da chave num ErrNivel (um texto da ponte).
func NivelDe(err error) string {
	var e erroNivel
	if errors.As(err, &e) {
		return string(e)
	}
	return "desconhecido"
}

// Agente é o que a ponte guarda de um agente. Chefe é o nome que vem em reports_to.
type Agente struct {
	ID, Nome, Papel, Chefe string
	Arquivado              bool
}

type Equipe struct {
	Nome, Nivel string
	Agentes     []Agente
}

// Execucao é uma linha do list_runs. Fim é Em mais a duração (sem ela, Em).
type Execucao struct {
	Agente, Status string
	Em             time.Time
	Fim            time.Time
	Erro           bool
}

// Cliente é o MCP mínimo do Tucano: um POST por chamada, sem sessão. Os erros trazem só
// frases da ponte e o código HTTP, nunca o corpo, os headers ou o texto do Tucano.
type Cliente struct {
	c       Config
	http    *http.Client
	escrita bool
}

func NovoCliente(c Config) *Cliente {
	c.Responder = ConfigResposta{}
	return &Cliente{c: c, http: &http.Client{Timeout: prazoHTTP,
		// nunca segue redirect: a chave só vai ao host configurado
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
}

// chamar é a lista fechada do que a ponte pede ao Tucano: nada fora deste switch sai daqui.
func (c *Cliente) chamar(ctx context.Context, chamada string) (resultado, error) {
	metodo, params := chamada, any(map[string]any{})
	switch chamada {
	case "initialize":
		params = map[string]any{"protocolVersion": "2025-06-18", "capabilities": map[string]any{},
			"clientInfo": map[string]any{"name": "firmopolis-ponte", "version": Versao}}
	case "tools/list":
	case "get_state":
		metodo, params = "tools/call", map[string]any{"name": "get_state", "arguments": map[string]any{}}
	case "list_runs":
		metodo, params = "tools/call", map[string]any{"name": "list_runs", "arguments": map[string]any{"limit": 100}}
	default:
		return resultado{}, errors.New("tucano: chamada fora da lista")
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
		return resultado{}, errors.New("tucano: endereço inválido")
	}
	// POST sem chave de idempotência e sem GetBody: o transporte não pode refazer a mutação.
	pedido.GetBody = nil
	pedido.Header.Set("Authorization", "Bearer "+c.c.Chave)
	pedido.Header.Set("Content-Type", "application/json")
	pedido.Header.Set("Accept", "application/json, text/event-stream")
	pedido.Header.Set("User-Agent", "firmopolis-ponte/"+Versao)
	resp, err := c.http.Do(pedido)
	if err != nil {
		return resultado{}, errors.New("tucano: sem resposta")
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusOK:
	case http.StatusUnauthorized:
		return resultado{}, ErrChaveRecusada
	case http.StatusTooManyRequests, http.StatusServiceUnavailable:
		depois := EsperaHTTP(resp.Header.Get("Retry-After"))
		if !c.escrita {
			depois = min(depois, esperaMax)
		}
		return resultado{}, ErrEspera{depois}
	default:
		return resultado{}, fmt.Errorf("tucano: respondeu %d", resp.StatusCode)
	}
	dados, err := io.ReadAll(io.LimitReader(resp.Body, maxCorpo+1))
	if err != nil {
		return resultado{}, errors.New("tucano: sem resposta")
	}
	if len(dados) > maxCorpo {
		return resultado{}, errors.New("tucano: resposta grande demais")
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
		if r.Error.Code == -32602 && strings.Contains(r.Error.Message, "needs a key with more access") {
			return resultado{}, erroNivel("sem acesso de leitura")
		}
		return resultado{}, fmt.Errorf("tucano: respondeu o erro %d", r.Error.Code)
	}
	if r.Result == nil || r.Result.IsError {
		return resultado{}, errFormato
	}
	return *r.Result, nil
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

// texto é o conteúdo de uma ferramenta.
func (c *Cliente) texto(ctx context.Context, ferramenta string) (string, error) {
	r, err := c.chamar(ctx, ferramenta)
	if err != nil {
		return "", err
	}
	if len(r.Content) == 0 || r.Content[0].Type != "text" {
		return "", errFormato
	}
	return r.Content[0].Text, nil
}

// Iniciar abre a conversa e faz a primeira prova de nível: o send_message (ferramenta de
// nível talk, presente em toda chave talk e configure) não pode aparecer.
func (c *Cliente) Iniciar(ctx context.Context) error {
	if _, err := c.chamar(ctx, "initialize"); err != nil {
		return err
	}
	r, err := c.chamar(ctx, "tools/list")
	if err != nil {
		return err
	}
	if len(r.Tools) == 0 || r.NextCursor != "" { // lista paginada: o send_message podia estar na página seguinte
		return errFormato
	}
	for _, t := range r.Tools {
		if t.Name == "send_message" {
			return erroNivel("talk ou configure")
		}
	}
	return nil
}

var (
	abreCerca = regexp.MustCompile(`^BEGIN CONTENT ([0-9a-f]{12})$`)
	formatoID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

// desfazerCerca devolve o JSON entre "BEGIN CONTENT <nonce>" e "END CONTENT <nonce>", que
// precisa ser a última linha. Qualquer desvio descarta a resposta inteira.
func desfazerCerca(texto string) (string, bool) {
	linhas := strings.Split(strings.TrimRight(texto, " \t\r\n"), "\n")
	for i, l := range linhas {
		if m := abreCerca.FindStringSubmatch(l); m != nil {
			fim := len(linhas) - 1
			if fim <= i || linhas[fim] != "END CONTENT "+m[1] {
				return "", false
			}
			return strings.Join(linhas[i+1:fim], "\n"), true
		}
	}
	return "", false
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

// Equipe lê o get_state e faz a segunda prova de nível: you.key_level igual a "read".
func (c *Cliente) Equipe(ctx context.Context) (Equipe, error) {
	texto, err := c.texto(ctx, "get_state")
	if err != nil {
		return Equipe{}, err
	}
	corpo, ok := desfazerCerca(texto)
	if !ok {
		return Equipe{}, errFormato
	}
	// só estes campos: o resto (instruções, canais, pessoas...) não entra em struct nenhuma
	var d struct {
		Tucano string `json:"tucano"`
		You    struct {
			KeyLevel string `json:"key_level"`
		} `json:"you"`
		Agents []struct {
			ID        string `json:"id"`
			Name      string `json:"name"`
			Role      string `json:"role"`
			Archived  bool   `json:"archived"`
			ReportsTo string `json:"reports_to"`
		} `json:"agents"`
	}
	if json.Unmarshal([]byte(corpo), &d) != nil {
		return Equipe{}, errFormato
	}
	switch d.You.KeyLevel {
	case nivelLer:
	case "talk", "configure":
		return Equipe{}, erroNivel(d.You.KeyLevel)
	default:
		return Equipe{}, erroNivel("desconhecido")
	}
	e := Equipe{Nome: limpar(d.Tucano, maxNomeTucano), Nivel: nivelLer}
	ativos := 0 // o corte conta só os ativos: arquivados no começo da lista não tiram ninguém do mapa
	for _, a := range d.Agents {
		if ativos == maxAgentes {
			break
		}
		if formatoID.MatchString(a.ID) {
			e.Agentes = append(e.Agentes, Agente{ID: a.ID, Nome: limpar(a.Name, maxNome), Papel: limpar(a.Role, maxPapel),
				Chefe: limpar(a.ReportsTo, maxNome), Arquivado: a.Archived})
			if !a.Archived {
				ativos++
			}
		}
	}
	return e, nil
}

// statusConhecidos é o RunStatus do Tucano; o que não está aqui conta como done.
var statusConhecidos = map[string]bool{"working": true, "waiting_input": true, "waiting_approval": true, "done": true,
	"stopped": true, "limit_reached": true, "failed": true, "interrupted": true, "paused": true}

// Execucoes lê o list_runs (as 100 mais novas, JSON puro).
func (c *Cliente) Execucoes(ctx context.Context) ([]Execucao, error) {
	texto, err := c.texto(ctx, "list_runs")
	if err != nil {
		return nil, err
	}
	var d []struct {
		Agent   string  `json:"agent"`
		Status  string  `json:"status"`
		At      int64   `json:"at"`
		Seconds float64 `json:"seconds"`
		Error   any     `json:"error"` // só conta se existe; o texto é descartado
	}
	if json.Unmarshal([]byte(texto), &d) != nil {
		return nil, errFormato
	}
	execucoes := make([]Execucao, 0, len(d))
	for _, r := range d {
		e := Execucao{Agente: limpar(r.Agent, maxNome), Status: r.Status, Em: time.UnixMilli(r.At), Erro: r.Error != nil && r.Error != ""}
		if !statusConhecidos[e.Status] {
			e.Status = "done"
		}
		e.Fim = e.Em.Add(time.Duration(max(0, min(r.Seconds, 1e9)) * float64(time.Second)))
		execucoes = append(execucoes, e)
	}
	return execucoes, nil
}

// Testar confere a chave (o nível inclusive) e conta os agentes: é o que o setup roda.
func Testar(ctx context.Context, c Config) (agentes int, err error) {
	cliente := NovoCliente(c)
	if err := cliente.Iniciar(ctx); err != nil {
		return 0, err
	}
	e, err := cliente.Equipe(ctx)
	if err != nil {
		return 0, err
	}
	for _, a := range e.Agentes {
		if !a.Arquivado {
			agentes++
		}
	}
	return agentes, nil
}
