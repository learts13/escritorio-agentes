// Package acoesbots envia somente ações explícitas para destinos escolhidos no PC.
// As credenciais de leitura da fila e da frota não habilitam este pacote.
package acoesbots

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"firmopolis/ponte/internal/fontes/mausbot"
)

const Arquivo = "acoes-bots.json"

// Cotas limita frequência e volume diário na ponte local para conter custos e bloqueios.
// Campos zerados usam os limites padrão seguros.
type Cotas struct {
	EnviosPorMinuto int `json:"envios_por_minuto,omitempty"`
	EnviosPorDia    int `json:"envios_por_dia,omitempty"`
	DebatesPorHora  int `json:"debates_por_hora,omitempty"`
	DebatesPorDia   int `json:"debates_por_dia,omitempty"`
	ConsultasPorMin int `json:"consultas_por_minuto,omitempty"`
}

const (
	padraoEnviosMin    = 6
	padraoEnviosDia    = 60
	padraoDebatesHora  = 6
	padraoDebatesDia   = 20
	padraoConsultasMin = 30

	maxEnviosMin    = 100
	maxEnviosDia    = 1000
	maxDebatesHora  = 60
	maxDebatesDia   = 200
	maxConsultasMin = 300
)

func (c Cotas) valido() bool {
	return c.EnviosPorMinuto >= 0 && c.EnviosPorMinuto <= maxEnviosMin &&
		c.EnviosPorDia >= 0 && c.EnviosPorDia <= maxEnviosDia &&
		c.DebatesPorHora >= 0 && c.DebatesPorHora <= maxDebatesHora &&
		c.DebatesPorDia >= 0 && c.DebatesPorDia <= maxDebatesDia &&
		c.ConsultasPorMin >= 0 && c.ConsultasPorMin <= maxConsultasMin
}

func (c Config) CotasEfetivas() Cotas {
	r := Cotas{
		EnviosPorMinuto: padraoEnviosMin,
		EnviosPorDia:    padraoEnviosDia,
		DebatesPorHora:  padraoDebatesHora,
		DebatesPorDia:   padraoDebatesDia,
		ConsultasPorMin: padraoConsultasMin,
	}
	if c.Cotas == nil {
		return r
	}
	if c.Cotas.EnviosPorMinuto > 0 {
		r.EnviosPorMinuto = c.Cotas.EnviosPorMinuto
	}
	if c.Cotas.EnviosPorDia > 0 {
		r.EnviosPorDia = c.Cotas.EnviosPorDia
	}
	if c.Cotas.DebatesPorHora > 0 {
		r.DebatesPorHora = c.Cotas.DebatesPorHora
	}
	if c.Cotas.DebatesPorDia > 0 {
		r.DebatesPorDia = c.Cotas.DebatesPorDia
	}
	if c.Cotas.ConsultasPorMin > 0 {
		r.ConsultasPorMin = c.Cotas.ConsultasPorMin
	}
	return r
}

type Config struct {
	Externo     *Perfil   `json:"debate_externo,omitempty"`
	Origem      string    `json:"origem"`
	Destinos    []Destino `json:"destinos,omitempty"`
	ModeloLocal string    `json:"modelo_local,omitempty"`
	Cotas       *Cotas    `json:"cotas,omitempty"`
}
type Destino struct {
	Nome     string `json:"nome"`
	Provedor string `json:"provedor"`
	URL      string `json:"url"`
	Chave    string `json:"chave"`
}

var (
	rotaOpen  = regexp.MustCompile(`^/v1/webhooks/[A-Za-z0-9_-]{1,256}$`)
	rotaMaus  = regexp.MustCompile(`^/hooks/api/bots/[A-Za-z0-9_-]{1,200}/messages$`)
	chaveMaus = regexp.MustCompile(`^[A-Za-z0-9_+=./-]{24,256}$`)
)

func (d Destino) valido() bool {
	if d.Nome == "" || strings.TrimSpace(d.Nome) != d.Nome || utf8.RuneCountInString(d.Nome) > 48 ||
		strings.IndexFunc(d.Nome, func(r rune) bool { return !unicode.IsPrint(r) }) >= 0 {
		return false
	}
	u, err := url.Parse(d.URL)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || strings.Contains(d.URL, "#") || u.RawPath != "" || len(d.URL) > 1024 {
		return false
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "::1" || u.Hostname() == "localhost")) {
		return false
	}
	switch d.Provedor {
	case "MausBot":
		baixa := strings.ToLower(d.Chave)
		return rotaMaus.MatchString(u.Path) && chaveMaus.MatchString(d.Chave) &&
			!strings.HasPrefix(d.Chave, "omb_sess_") && !strings.HasPrefix(d.Chave, "dmf_") &&
			!strings.HasPrefix(d.Chave, "whsec_") && !strings.HasPrefix(baixa, "sk-") &&
			!strings.HasPrefix(d.Chave, "AIza") && !strings.HasPrefix(d.Chave, "ghp_") &&
			!strings.HasPrefix(d.Chave, "github_pat_")
	case "OpenBot":
		chave, ok := strings.CutPrefix(d.Chave, "whsec_")
		b, err := base64.StdEncoding.DecodeString(chave)
		return ok && len(chave) == 44 && err == nil && len(b) == 32 && rotaOpen.MatchString(u.Path)
	}
	return false
}

func Ler(arquivo string) (Config, error) {
	var c Config
	info, err := os.Lstat(arquivo)
	if err != nil || !info.Mode().IsRegular() || !mausbot.ArquivoPrivado(arquivo) || info.Size() > 64<<10 {
		return c, errors.New("use um arquivo privado de até 64 KiB (0600 no Unix, ACL do usuário no Windows)")
	}
	f, err := os.Open(arquivo)
	if err != nil {
		return c, errors.New("não foi possível abrir o arquivo de ações")
	}
	defer f.Close()
	atual, err := f.Stat()
	if err != nil || !os.SameFile(info, atual) {
		return c, errors.New("o arquivo mudou durante a leitura")
	}
	b, err := io.ReadAll(io.LimitReader(f, 64<<10+1))
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err != nil || len(b) > 64<<10 || !utf8.Valid(b) || dec.Decode(&c) != nil || dec.Decode(new(any)) != io.EOF || c.Origem == "" || (len(c.Destinos) == 0 && c.ModeloLocal == "" && c.Externo == nil) || len(c.Destinos) > 24 {
		return Config{}, errors.New("informe a origem, até 24 destinos ou um modelo local no JSON de ações")
	}
	if c.Cotas != nil && !c.Cotas.valido() {
		return Config{}, errors.New("cotas inválidas no JSON de ações")
	}
	if c.Externo != nil && !c.Externo.Valido(c.ModeloLocal) {
		return Config{}, errors.New("perfil externo de debate inválido")
	}
	if c.ModeloLocal != "" && !ModeloValido(c.ModeloLocal) {
		return Config{}, errors.New("use o nome de um modelo instalado localmente no Ollama")
	}
	nomes := map[string]bool{}
	for _, d := range c.Destinos {
		nome := strings.ToLower(d.Nome)
		// Apenas o nome e o provedor saem para o navegador. Uma chave colada
		// por engano no nome de outro destino também deve barrar a lista.
		for _, outro := range c.Destinos {
			if outro.Chave != "" && strings.Contains(d.Nome, outro.Chave) {
				return Config{}, errors.New("remova credenciais dos nomes dos destinos")
			}
		}
		if !d.valido() || nomes[nome] {
			return Config{}, errors.New("confira nomes únicos, provedor, URL da Bot API ou do webhook e chave de cada destino")
		}
		nomes[nome] = true
	}
	return c, nil
}

// Gravar substitui a lista inteira. Nunca testa uma conexão fazendo um envio real.
func Gravar(dir string, c Config) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, "acoes-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(c)
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if !mausbot.ArquivoPrivado(f.Name()) {
		return errors.New("a pasta precisa de permissões privadas")
	}
	return os.Rename(f.Name(), filepath.Join(dir, Arquivo))
}
