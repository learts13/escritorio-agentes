package tucano

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

var (
	errConversa    = errors.New("tucano: pergunta privada não confirmada")
	ErrAutorizacao = errors.New("tucano: despacho não autorizado")
	uuidV4         = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$`)
)

func IDPedido(id string) bool { return uuidV4.MatchString(id) }

// TextoResposta valida a linha em código Unicode, antes e depois da normalização.
func TextoResposta(texto string) (string, bool) {
	if !utf8.ValidString(texto) || strings.ContainsFunc(texto, func(r rune) bool {
		return unicode.In(r, unicode.Cc, unicode.Cf, unicode.Zl, unicode.Zp)
	}) {
		return "", false
	}
	texto = norm.NFC.String(strings.TrimSpace(texto))
	if texto == "" || strings.HasPrefix(texto, "/") || len(texto) > 4000 || utf8.RuneCountInString(texto) > 1000 {
		return "", false
	}
	return texto, true
}

// Escritor possui somente a chave talk. O leitor continua com suas quatro chamadas fixas.
type Escritor struct {
	cliente  *Cliente
	mu       sync.Mutex
	recusada bool
	iniciado bool
}

func NovoEscritor(c Config) *Escritor {
	if !c.PodeResponder() {
		return nil
	}
	url, err := NormalizarURL(c.URL)
	if err != nil {
		return nil
	}
	cliente := NovoCliente(Config{URL: url, Chave: c.Responder.Chave})
	cliente.escrita = true
	return &Escritor{cliente: cliente}
}

func (e *Escritor) chamar(ctx context.Context, chamada string, args map[string]any) (resultado, error) {
	if e.recusada {
		return resultado{}, ErrChaveRecusada
	}
	var r resultado
	var err error
	switch chamada {
	case "initialize", "tools/list":
		r, err = e.cliente.chamar(ctx, chamada)
	case "get_state", "list_runs", "list_conversations", "read_conversation", "send_message":
		r, err = e.cliente.rpc(ctx, "tools/call", map[string]any{"name": chamada, "arguments": args})
	default:
		return resultado{}, errFormato
	}
	if errors.Is(err, ErrChaveRecusada) {
		e.recusada = true
	}
	return r, err
}

func (e *Escritor) dados(ctx context.Context, ferramenta string, args map[string]any, cerca bool, destino any) error {
	r, err := e.chamar(ctx, ferramenta, args)
	if err != nil {
		return err
	}
	if len(r.Content) != 1 || r.Content[0].Type != "text" {
		return errFormato
	}
	texto := r.Content[0].Text
	if cerca {
		var ok bool
		texto, ok = desfazerCerca(texto)
		if !ok {
			return errFormato
		}
	}
	if json.Unmarshal([]byte(texto), destino) != nil {
		return errFormato
	}
	return nil
}

type identidade struct {
	ID   string `json:"id"`
	Nome string `json:"name"`
}

type estadoEscritor struct {
	You struct {
		Nivel string `json:"key_level"`
	} `json:"you"`
	Agentes []struct {
		identidade
		Arquivado bool   `json:"archived"`
		Handle    string `json:"handle"`
	} `json:"agents"`
	Canais []identidade `json:"channels"`
}

func (e *Escritor) provar(ctx context.Context) (estadoEscritor, error) {
	var estado estadoEscritor
	if !e.iniciado {
		if _, err := e.chamar(ctx, "initialize", nil); err != nil {
			return estado, err
		}
		e.iniciado = true
	}
	r, err := e.chamar(ctx, "tools/list", nil)
	if err != nil {
		return estado, err
	}
	n := 0
	for _, t := range r.Tools {
		if t.Name == "send_message" {
			n++
		}
	}
	if n != 1 || r.NextCursor != "" {
		return estado, ErrNivel
	}
	if err := e.dados(ctx, "get_state", map[string]any{}, true, &estado); err != nil {
		return estado, err
	}
	if estado.You.Nivel != "talk" {
		return estado, ErrNivel
	}
	return estado, nil
}

// Provar habilita a retirada só depois de conferir o nível exato.
func (e *Escritor) Provar(ctx context.Context) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	_, err := e.provar(ctx)
	return err
}

type alvoDM struct{ id, thread string }

func (estado estadoEscritor) nomeUnico(id string) string {
	nome := ""
	for _, a := range estado.Agentes {
		if a.ID == id {
			if nome != "" || a.Arquivado || a.Nome == "" || strings.TrimSpace(a.Nome) != a.Nome {
				return ""
			}
			nome = a.Nome
		}
	}
	for _, a := range estado.Agentes {
		if a.ID != id && strings.EqualFold(norm.NFC.String(strings.TrimSpace(a.Nome)), norm.NFC.String(nome)) {
			return ""
		}
	}
	return nome
}

// chaveDestino reproduz a comparação de nomes do MCP para detectar aliases que
// poderiam ser escolhidos se a DM sumisse antes da chamada.
func chaveDestino(nome string) string {
	if strings.HasPrefix(nome, "@") || strings.HasPrefix(nome, "#") {
		nome = nome[1:]
	}
	nome = strings.Map(func(r rune) rune {
		if r >= 0x0300 && r <= 0x036f {
			return -1
		}
		return unicode.ToLower(r)
	}, norm.NFD.String(nome))
	nome = strings.Join(strings.Fields(nome), "-")
	nome = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			return r
		}
		return -1
	}, nome)
	return nome[:min(60, len(nome))]
}

// O list_runs usa "DM <nome>". As outras duas ferramentas usam "DM with <nome>".
// dmFor nas versões homologáveis cria o destino como UUIDv4, que também é o nome
// canônico que o MCP procuraria primeiro entre canais. Recusamos colisões nas duas listas.
func (e *Escritor) conferirDM(ctx context.Context, estado estadoEscritor, id string, agora time.Time) (alvoDM, error) {
	nome := estado.nomeUnico(id)
	if nome == "" {
		return alvoDM{}, errConversa
	}
	var runs []struct {
		Msg      string `json:"message"`
		Agente   string `json:"agent"`
		Conversa string `json:"conversation"`
		Estado   string `json:"status"`
		Em       int64  `json:"at"`
	}
	desde := agora.Add(-24 * time.Hour).UnixMilli()
	if err := e.dados(ctx, "list_runs", map[string]any{"agent": id, "since": desde, "limit": 100}, false, &runs); err != nil {
		return alvoDM{}, err
	}
	// Uma espera simultânea do mesmo agente deixa ambígua a pergunta que a ficha representa.
	pergunta := ""
	var perguntaEm int64
	for _, r := range runs {
		if r.Estado != "waiting_input" && r.Estado != "waiting_approval" {
			continue
		}
		if pergunta != "" || !formatoID.MatchString(r.Msg) || r.Agente != nome || r.Estado != "waiting_input" ||
			r.Conversa != "DM "+nome || r.Em < desde || r.Em > agora.UnixMilli() {
			return alvoDM{}, errConversa
		}
		pergunta, perguntaEm = r.Msg, r.Em
	}
	if pergunta == "" {
		return alvoDM{}, errConversa
	}

	rotulo := "DM with " + nome
	var conversas []struct {
		identidade
		Tipo string `json:"kind"`
	}
	if err := e.dados(ctx, "list_conversations", map[string]any{}, false, &conversas); err != nil {
		return alvoDM{}, err
	}
	dm := ""
	for _, c := range conversas {
		if c.Tipo == "dm" && c.Nome == rotulo {
			if dm != "" || !uuidV4.MatchString(c.ID) {
				return alvoDM{}, errConversa
			}
			dm = c.ID
		}
	}
	if dm == "" {
		return alvoDM{}, errConversa
	}
	colide := func(c identidade) bool {
		return c.ID == dm || chaveDestino(c.Nome) == dm
	}
	for _, c := range estado.Canais {
		if colide(c) {
			return alvoDM{}, errConversa
		}
	}
	for _, c := range conversas {
		if (c.Tipo == "channel" && colide(c.identidade)) || (c.ID == dm && (c.Tipo != "dm" || c.Nome != rotulo)) {
			return alvoDM{}, errConversa
		}
	}
	// Se a DM sumir entre chamadas, o MCP tenta interpretar o ID como referência a um agente.
	for _, a := range estado.Agentes {
		if a.ID == dm || chaveDestino(a.Nome) == dm || strings.EqualFold(strings.TrimPrefix(a.Handle, "@"), dm) {
			return alvoDM{}, errConversa
		}
	}

	var pagina struct {
		Conversa  string `json:"conversation"`
		Mensagens []struct {
			ID     string `json:"id"`
			Autor  string `json:"author"`
			Estado string `json:"status"`
			Thread string `json:"thread"`
			Em     int64  `json:"at"`
		} `json:"messages"`
	}
	if err := e.dados(ctx, "read_conversation", map[string]any{"conversation": dm, "limit": 100}, true, &pagina); err != nil {
		return alvoDM{}, err
	}
	if pagina.Conversa != rotulo {
		return alvoDM{}, errConversa
	}
	for i, m := range pagina.Mensagens {
		if m.ID != pergunta {
			continue
		}
		if m.Autor != nome || m.Estado != "waiting_input" || m.Em != perguntaEm ||
			(m.Thread != "" && !formatoID.MatchString(m.Thread)) {
			return alvoDM{}, errConversa
		}
		raizes := 0
		for j, outra := range pagina.Mensagens {
			if outra.ID == m.Thread && outra.Thread == "" && outra.Em <= m.Em {
				raizes++
			}
			if j != i && (outra.ID == pergunta || (outra.Thread == m.Thread &&
				outra.Estado == "waiting_input" && (j > i || outra.Em >= m.Em))) {
				return alvoDM{}, errConversa
			}
		}
		if m.Thread == "" || raizes == 1 {
			return alvoDM{dm, m.Thread}, nil
		}
		return alvoDM{}, errConversa
	}
	return alvoDM{}, errConversa
}

// VerificarDM antecipa apenas a disponibilidade da ação. A prova é refeita no despacho.
func (e *Escritor) VerificarDM(ctx context.Context, agenteID string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	id, ok := strings.CutPrefix(agenteID, prefixoID)
	if !ok || !formatoID.MatchString(id) {
		return errConversa
	}
	estado, err := e.provar(ctx)
	if err != nil {
		return err
	}
	_, err = e.conferirDM(ctx, estado, id, time.Now())
	return err
}

type Recibo struct{ Estado, Motivo string }

// Responder não repete send_message. Qualquer falta de prova após autorizar fica indeterminada.
func (e *Escritor) Responder(ctx context.Context, agenteID, texto string, autorizar func(context.Context) error) (Recibo, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	id, ok := strings.CutPrefix(agenteID, prefixoID)
	limpo, valido := TextoResposta(texto)
	if !ok || !formatoID.MatchString(id) || !valido {
		return Recibo{"recusado", "conversa"}, errConversa
	}
	estado, err := e.provar(ctx)
	var dm alvoDM
	if err == nil {
		dm, err = e.conferirDM(ctx, estado, id, time.Now())
	}
	if err != nil {
		var espera ErrEspera
		motivo := "indisponivel"
		switch {
		case errors.Is(err, errConversa), errors.Is(err, errFormato):
			motivo = "conversa"
		case errors.Is(err, ErrNivel), errors.Is(err, ErrChaveRecusada):
			motivo = "chave"
		case errors.As(err, &espera):
			motivo = "limite"
		}
		return Recibo{"recusado", motivo}, err
	}
	if ctx.Err() != nil {
		return Recibo{"expirado", "prazo"}, ctx.Err()
	}
	if err := autorizar(ctx); err != nil {
		// A resposta do relé pode ter se perdido depois de gravar o despacho.
		return Recibo{}, err
	}
	args := map[string]any{"to": dm.id, "text": limpo, "wait_seconds": 0}
	if dm.thread != "" {
		args["thread"] = dm.thread
	}
	var recibo struct {
		ID       string `json:"message"`
		Conversa string `json:"conversation"`
	}
	err = e.dados(ctx, "send_message", args, true, &recibo)
	if err == nil && uuidV4.MatchString(recibo.ID) && recibo.Conversa == "DM with "+estado.nomeUnico(id) {
		return Recibo{Estado: "enviado"}, nil
	}
	if err == nil {
		err = errFormato
	}
	return Recibo{"indeterminado", "sem_confirmacao"}, err
}
