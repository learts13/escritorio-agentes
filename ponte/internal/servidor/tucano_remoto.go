package servidor

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"firmopolis/ponte/internal/fontes/tucano"
	"firmopolis/ponte/internal/mundo"
)

const ArquivoTucanoRele = "tucano-rele.json"
const rotaTucano = "/api/ponte/tucano/"

type ConfigTucanoRele struct {
	URL   string `json:"url"`
	Chave string `json:"chave"`
}

var formatoChaveRele = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)

func ChaveTucanoReleValida(chave string) bool { return formatoChaveRele.MatchString(chave) }

func OrigemTucanoReleValida(origem string) bool {
	u, err := url.Parse(origem)
	espelho, normal := NormalizarEspelho(origem)
	return err == nil && normal == nil && origem == espelho && u.Scheme == "https" && u.Hostname() != "" &&
		u.Path == "" && !u.ForceQuery && !strings.Contains(origem, "#") && u.Port() != "443" && u.Port() != "0"
}

func (c ConfigTucanoRele) valida() bool {
	return OrigemTucanoReleValida(c.URL) && ChaveTucanoReleValida(c.Chave)
}

func LerTucanoRele(dir string) (ConfigTucanoRele, bool) {
	f, err := os.Open(filepath.Join(dir, ArquivoTucanoRele))
	if err != nil {
		return ConfigTucanoRele{}, false
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 4096 || (os.PathSeparator == '/' && info.Mode().Perm() != 0o600) {
		return ConfigTucanoRele{}, false
	}
	dados, err := io.ReadAll(io.LimitReader(f, 4097))
	var c ConfigTucanoRele
	if err != nil || len(dados) > 4096 || json.Unmarshal(dados, &c) != nil || !c.valida() {
		return ConfigTucanoRele{}, false
	}
	return c, true
}

func GravarTucanoRele(dir string, c ConfigTucanoRele) error {
	arquivo := filepath.Join(dir, ArquivoTucanoRele)
	if c == (ConfigTucanoRele{}) {
		if err := os.Remove(arquivo); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		return nil
	}
	if !c.valida() {
		return errors.New("o relé requer uma origem HTTPS e uma chave hexadecimal")
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, "tucano-rele-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	escrito := json.NewEncoder(f).Encode(c)
	fechado := f.Close()
	if escrito != nil || fechado != nil {
		return errors.New("não foi possível gravar o relé do Tucano")
	}
	return os.Rename(f.Name(), arquivo)
}

type pedidoTucano struct {
	ID     string    `json:"pedido_id"`
	Agente string    `json:"agente_id"`
	Texto  string    `json:"texto"`
	Vence  time.Time `json:"vence_em"`
}

type erroRele struct {
	status int
	espera time.Duration
}

func (e erroRele) Error() string { return fmt.Sprintf("relé do Tucano respondeu %d", e.status) }

func pausaRele(err error) time.Duration {
	var e erroRele
	if errors.As(err, &e) {
		return e.espera
	}
	return 0
}

func chamarTucanoRele(ctx context.Context, cliente *http.Client, c ConfigTucanoRele, acao string, dados map[string]any, resposta *pedidoTucano, elegiveis ...string) error {
	if !c.valida() {
		return errors.New("configuração inválida do relé")
	}
	corpo, err := json.Marshal(dados)
	if err != nil {
		return errors.New("pedido inválido do relé")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.URL+rotaTucano+acao, bytes.NewReader(corpo))
	if err != nil {
		return errors.New("endereço inválido do relé")
	}
	req.GetBody = nil
	req.Header.Set("Authorization", "Bearer "+c.Chave)
	req.Header.Set("Content-Type", "application/json")
	if len(elegiveis) > 0 && acao == "retirar" {
		req.Header.Set("X-Tucano-DM", strings.Join(elegiveis, ","))
	}
	resp, err := cliente.Do(req)
	if err != nil {
		return errors.New("relé do Tucano sem resposta")
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNoContent {
		return nil
	}
	if resp.StatusCode == http.StatusOK && resposta != nil {
		corpo, err := io.ReadAll(io.LimitReader(resp.Body, (8<<10)+1))
		if err == nil && len(corpo) <= 8<<10 && utf8.Valid(corpo) && json.Unmarshal(corpo, resposta) == nil &&
			tucano.IDPedido(resposta.ID) && !resposta.Vence.IsZero() {
			return nil
		}
		return errors.New("relé do Tucano devolveu um pedido inválido")
	}
	e := erroRele{status: resp.StatusCode}
	if e.status == 429 || e.status == 503 {
		e.espera = tucano.EsperaHTTP(resp.Header.Get("Retry-After"))
	}
	return e
}

// TestarTucanoRele verifica HTTPS e Bearer com um UUID descartável, sem retirar pedidos.
func TestarTucanoRele(ctx context.Context, c ConfigTucanoRele) error {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return errors.New("não foi possível preparar a prova do relé")
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	id := fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
	err := chamarTucanoRele(ctx, clienteSemRedirect(5*time.Second), c, "autorizar", map[string]any{"pedido_id": id}, nil)
	var e erroRele
	if errors.As(err, &e) && e.status == http.StatusConflict {
		return nil
	}
	return errors.New("não foi possível validar o relé do Tucano")
}

func (s *Servidor) tucanosEsperando() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	var ids []string
	for _, m := range s.tucano.Moradores {
		if m.Estado == mundo.EsperandoResposta {
			ids = append(ids, m.ID)
		}
	}
	return ids
}

type provaTucano struct {
	em time.Time
	ok bool
}

func sondarTucano(ctx context.Context, escritor *tucano.Escritor, ids []string, provas map[string]provaTucano) error {
	var candidato string
	var maisAntiga time.Time
	for id := range provas {
		if !slices.Contains(ids, id) {
			delete(provas, id)
		}
	}
	for _, id := range ids {
		em := provas[id].em
		if time.Since(em) >= 12*time.Second && (candidato == "" || em.Before(maisAntiga)) {
			candidato, maisAntiga = id, em
		}
	}
	if candidato == "" {
		return nil
	}
	err := escritor.VerificarDM(ctx, candidato)
	provas[candidato] = provaTucano{time.Now(), err == nil}
	return err
}

// tucanoRemoto faz uma retirada por vez, fora do consumidor do mapa. A autorização
// única é gravada na VPS. Uma resposta HTTP perdida jamais inicia outro envio.
func (s *Servidor) tucanoRemoto(ctx context.Context) {
	cliente := clienteSemRedirect(5 * time.Second)
	var ultimaConfig tucano.Config
	var ultimoRele ConfigTucanoRele
	var escritor *tucano.Escritor
	var provadoAte, mcpDepois, releDepois, proximaSonda time.Time
	provas := map[string]provaTucano{}
	for {
		c, _ := s.op.Tucano()
		rele, temRele := s.op.TucanoRele()
		espelho, temEspelho := s.op.Espelho()
		if c != ultimaConfig {
			ultimaConfig, escritor = c, tucano.NovoEscritor(c)
			provadoAte, mcpDepois, proximaSonda = time.Time{}, time.Time{}, time.Time{}
			clear(provas)
		}
		agora := time.Now()
		ligado := escritor != nil && temRele && temEspelho && rele.URL == espelho.URL && !strings.EqualFold(rele.Chave, espelho.Chave)
		if ultimoRele != (ConfigTucanoRele{}) && (!ligado || ultimoRele != rele) && !agora.Before(releDepois) {
			err := chamarTucanoRele(ctx, cliente, ultimoRele, "retirar", map[string]any{"pronto": false}, nil)
			releDepois = time.Now().Add(pausaRele(err))
			ultimoRele = ConfigTucanoRele{}
		}
		if ligado && !agora.Before(releDepois) {
			ultimoRele = rele
			if agora.After(provadoAte) && !agora.Before(mcpDepois) {
				if err := escritor.Provar(ctx); err == nil {
					provadoAte = time.Now().Add(30 * time.Second)
				} else {
					mcpDepois = time.Now().Add(5 * time.Second)
					var espera tucano.ErrEspera
					if errors.As(err, &espera) {
						mcpDepois = time.Now().Add(espera.Depois)
					}
				}
			}
			pronto := time.Now().Before(provadoAte) && !time.Now().Before(mcpDepois)
			ids := s.tucanosEsperando()
			var elegiveis []string
			if pronto {
				for _, id := range ids {
					if p := provas[id]; p.ok && time.Since(p.em) < 20*time.Second {
						elegiveis = append(elegiveis, id)
					}
				}
			}
			var pedido pedidoTucano
			err := chamarTucanoRele(ctx, cliente, rele, "retirar", map[string]any{"pronto": pronto}, &pedido, elegiveis...)
			releDepois = time.Now().Add(pausaRele(err))
			if err == nil && pronto && pedido.ID != "" {
				recibo, mcpErr, releErr := s.despacharTucano(ctx, cliente, c, rele, escritor, pedido)
				releDepois = time.Now().Add(pausaRele(releErr))
				var espera tucano.ErrEspera
				switch {
				case errors.As(mcpErr, &espera):
					mcpDepois = time.Now().Add(espera.Depois)
				case errors.Is(mcpErr, tucano.ErrChaveRecusada), errors.Is(mcpErr, tucano.ErrNivel):
					provadoAte = time.Time{}
				}
				if recibo.Estado != "" {
					// Só o recibo enumerado atravessa o relé. Perder a confirmação do recibo
					// é seguro: a VPS fecha o despacho como indeterminado quando vence.
					dados := map[string]any{"pedido_id": pedido.ID, "estado": recibo.Estado}
					if recibo.Motivo != "" {
						dados["motivo"] = recibo.Motivo
					}
					err := chamarTucanoRele(ctx, cliente, rele, "resultado", dados, nil)
					releDepois = maxTempo(releDepois, time.Now().Add(pausaRele(err)))
				}
				delete(provas, pedido.Agente)
			} else if err == nil && pronto && !time.Now().Before(proximaSonda) {
				sonda, cancelar := context.WithTimeout(ctx, 7*time.Second)
				err := sondarTucano(sonda, escritor, ids, provas)
				cancelar()
				proximaSonda = time.Now().Add(4 * time.Second)
				var espera tucano.ErrEspera
				switch {
				case errors.As(err, &espera):
					mcpDepois = time.Now().Add(espera.Depois)
					clear(provas)
				case errors.Is(err, tucano.ErrChaveRecusada), errors.Is(err, tucano.ErrNivel):
					provadoAte = time.Time{}
					clear(provas)
				}
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(2 * time.Second):
		}
	}
}

func (s *Servidor) despacharTucano(ctx context.Context, cliente *http.Client, c tucano.Config, rele ConfigTucanoRele,
	escritor *tucano.Escritor, pedido pedidoTucano) (tucano.Recibo, error, error) {
	if !time.Now().Before(pedido.Vence) {
		return tucano.Recibo{Estado: "expirado", Motivo: "prazo"}, nil, nil
	}
	if !slices.Contains(s.tucanosEsperando(), pedido.Agente) {
		return tucano.Recibo{Estado: "recusado", Motivo: "conversa"}, nil, nil
	}
	validar := func() bool {
		atual, ok := s.op.Tucano()
		r, okRele := s.op.TucanoRele()
		espelho, okEspelho := s.op.Espelho()
		return ok && okRele && okEspelho && atual == c && r == rele && espelho.URL == r.URL &&
			!strings.EqualFold(espelho.Chave, r.Chave) && slices.Contains(s.tucanosEsperando(), pedido.Agente)
	}
	prazo, cancelar := context.WithDeadline(ctx, minTempo(pedido.Vence, time.Now().Add(45*time.Second)))
	defer cancelar()
	var releErr error
	mudou := false // o estado mudou entre autorizar e enviar: nada saiu
	recibo, err := escritor.Responder(prazo, pedido.Agente, pedido.Texto, func(ctx context.Context) error {
		if !validar() {
			return tucano.ErrAutorizacao
		}
		releErr = chamarTucanoRele(ctx, cliente, rele, "autorizar", map[string]any{"pedido_id": pedido.ID}, nil)
		if releErr != nil {
			return releErr
		}
		if mudou = !validar(); mudou {
			return tucano.ErrAutorizacao
		}
		return nil
	})
	if mudou {
		recibo = tucano.Recibo{Estado: "recusado", Motivo: "conversa"}
	}
	return recibo, err, releErr
}

func maxTempo(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}

func minTempo(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}
