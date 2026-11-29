// Package tucano lê o time de um Tucano pelo servidor MCP dele (POST /mcp), com uma chave de
// nível Ler, e o entrega como moradores do contrato v1. Só quatro chamadas existem
// (cliente.go); a chave fica na pasta da ponte e não vai a log, WebSocket, espelho nem
// histórico. Do Tucano saem só nome, papel, organograma, nome do workspace e o estado das
// execuções: instruções, conversas, custos e texto de erro nem são decodificados.
package tucano

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
)

// ArquivoConfig fica na pasta da ponte (0600).
const ArquivoConfig = "tucano.json"

// Config é o tucano.json.
type Config struct {
	URL       string         `json:"url"`
	Chave     string         `json:"chave"`
	Responder ConfigResposta `json:"responder,omitzero"`
}

// ConfigResposta é independente do leitor. Configuração inválida desliga só a escrita.
type ConfigResposta struct {
	Ligado bool   `json:"ligado"`
	Chave  string `json:"chave"`
}

func (c Config) PodeResponder() bool {
	return c.Responder.Ligado && ChaveValida(c.Chave) && ChaveValida(c.Responder.Chave) && c.Chave != c.Responder.Chave
}

// NormalizarURL devolve o endereço do /mcp em minúsculas e sem a barra do fim, ou erro. Vale
// http só no próprio PC e https em qualquer host. Usuário, query e fragmento são recusados.
func NormalizarURL(s string) (string, error) {
	limpo := strings.TrimRight(strings.ToLower(strings.TrimSpace(s)), "/")
	u, err := url.Parse(limpo)
	if err != nil || u.Host == "" || u.Opaque != "" || u.User != nil || u.ForceQuery || u.RawQuery != "" ||
		strings.Contains(limpo, "#") || u.EscapedPath() != "/mcp" {
		return "", errors.New("use o endereço do MCP do Tucano, como http://127.0.0.1:7337/mcp")
	}
	switch u.Scheme {
	case "https":
	case "http":
		if h := u.Hostname(); h != "localhost" && h != "127.0.0.1" && h != "::1" {
			return "", errors.New("http só vale no próprio PC (127.0.0.1 ou localhost); fora dele, use https")
		}
	default:
		return "", errors.New("o endereço começa com http:// (no próprio PC) ou https://")
	}
	return u.Scheme + "://" + u.Host + "/mcp", nil
}

var formatoChave = regexp.MustCompile(`^tk_[A-Za-z0-9_-]{43}$`)

// ChaveValida confere o formato da chave de harness do Tucano.
func ChaveValida(c string) bool { return formatoChave.MatchString(c) }

// Mascarar é o que pode ser mostrado de uma chave: os 4 últimos caracteres.
func Mascarar(c string) string {
	if !ChaveValida(c) {
		return "tk_…"
	}
	return "tk_…" + c[len(c)-4:]
}

// avisouAberto evita repetir o aviso da permissão a cada releitura.
var avisouAberto atomic.Bool

// LerConfig devolve a configuração válida, ou ok falso (falta, erro, inválida ou legível por
// outros usuários: desligado).
func LerConfig(dir string) (Config, bool) {
	f, err := os.Open(filepath.Join(dir, ArquivoConfig))
	if err != nil {
		return Config{}, false
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 64<<10 {
		return Config{}, false
	}
	if os.PathSeparator == '/' && info.Mode().Perm()&0o077 != 0 { // no Windows a permissão Unix não diz nada
		if !avisouAberto.Swap(true) {
			log.Printf("tucano: o %s está aberto a outros usuários (%04o); a ponte não lê o Tucano até ele voltar a 0600", ArquivoConfig, info.Mode().Perm())
		}
		return Config{}, false
	}
	avisouAberto.Store(false)
	dados, err := io.ReadAll(io.LimitReader(f, 64<<10))
	if err != nil {
		return Config{}, false
	}
	var bruto struct {
		URL       string          `json:"url"`
		Chave     string          `json:"chave"`
		Responder json.RawMessage `json:"responder"`
	}
	if json.Unmarshal(dados, &bruto) != nil || !ChaveValida(bruto.Chave) {
		return Config{}, false
	}
	c := Config{URL: bruto.URL, Chave: bruto.Chave}
	if os.PathSeparator != '/' || info.Mode().Perm() == 0o600 {
		if json.Unmarshal(bruto.Responder, &c.Responder) != nil {
			c.Responder = ConfigResposta{}
		}
	}
	if c.URL, err = NormalizarURL(c.URL); err != nil {
		return Config{}, false
	}
	return c, true
}

// GravarConfig grava o tucano.json (só o usuário lê), de forma atômica. Config vazia apaga.
func GravarConfig(dir string, c Config) error {
	arquivo := filepath.Join(dir, ArquivoConfig)
	if c == (Config{}) {
		if err := os.Remove(arquivo); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		return nil
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	dados, err := json.Marshal(c)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "tucano-*.tmp") // já nasce 0600
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(dados); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), arquivo)
}
