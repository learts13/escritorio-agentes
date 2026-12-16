// Package openbot lê o quadro de tarefas da fila do OpenBot (dm-fila, POST /mcp) com um token da fila
// e o entrega como moradores do contrato v1. Só três chamadas existem (cliente.go); o token fica na pasta
// da ponte e não vai a log, WebSocket, espelho nem histórico. Da fila saem só o dono, o projeto (quando
// liberado na config), o estado e o horário de cada tarefa: título, pareceres, dados externos, custos e
// texto de erro nem são decodificados.
package openbot

import (
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// ArquivoConfig fica na pasta da ponte (0600).
const ArquivoConfig = "openbot.json"

// Config é o openbot.json. Projetos é a lista dos projetos que podem aparecer como banda no mapa: vazia,
// nenhum nome de projeto sai da ponte e todo mundo fica numa banda só, a "Fila".
type Config struct {
	URL      string   `json:"url"`
	Token    string   `json:"token"`
	Projetos []string `json:"projetos,omitempty"`
}

func (c Config) vazio() bool { return c.URL == "" && c.Token == "" && len(c.Projetos) == 0 }

// igual compara duas configs; a lista de projetos entra na comparação.
func (c Config) igual(o Config) bool {
	return c.URL == o.URL && c.Token == o.Token && slices.Equal(c.Projetos, o.Projetos)
}

// NormalizarURL devolve o endereço do /mcp em minúsculas e sem a barra do fim, ou erro. Vale http só no
// próprio PC e https em qualquer host. Usuário, query e fragmento são recusados.
func NormalizarURL(s string) (string, error) {
	limpo := strings.TrimRight(strings.ToLower(strings.TrimSpace(s)), "/")
	u, err := url.Parse(limpo)
	if err != nil || u.Host == "" || u.Opaque != "" || u.User != nil || u.ForceQuery || u.RawQuery != "" ||
		strings.Contains(limpo, "#") || u.EscapedPath() != "/mcp" {
		return "", errors.New("use o endereço do MCP da fila, como http://127.0.0.1:7410/mcp")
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

var formatoToken = regexp.MustCompile(`^dmf_[A-Za-z0-9_-]{43}$`)

// TokenValido confere o formato do token da fila (dmf_ e mais 43 caracteres).
func TokenValido(t string) bool { return formatoToken.MatchString(t) }

// Mascarar é o que pode ser mostrado de um token: os 4 últimos caracteres.
func Mascarar(t string) string {
	if !TokenValido(t) {
		return "dmf_…"
	}
	return "dmf_…" + t[len(t)-4:]
}

// LerConfig devolve a configuração válida, ou ok falso (falta, erro, inválida ou legível por outros
// usuários: desligado, sem registrar nada no log).
func LerConfig(dir string) (Config, bool) {
	arquivo := filepath.Join(dir, ArquivoConfig)
	f, err := os.Open(arquivo)
	if err != nil {
		return Config{}, false
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 64<<10 {
		return Config{}, false
	}
	if !arquivoPrivado(arquivo, info) { // 0600 no Unix; a ACL no Windows
		return Config{}, false
	}
	dados, err := io.ReadAll(io.LimitReader(f, 64<<10))
	if err != nil {
		return Config{}, false
	}
	var bruto struct {
		URL      string   `json:"url"`
		Token    string   `json:"token"`
		Projetos []string `json:"projetos"`
	}
	if json.Unmarshal(dados, &bruto) != nil || !TokenValido(bruto.Token) {
		return Config{}, false
	}
	c := Config{URL: bruto.URL, Token: bruto.Token, Projetos: normalizarProjetos(bruto.Projetos)}
	if c.URL, err = NormalizarURL(c.URL); err != nil {
		return Config{}, false
	}
	return c, true
}

// normalizarProjetos limpa, ordena e corta a lista dos projetos liberados para banda.
func normalizarProjetos(lista []string) []string {
	var limpa []string
	for _, p := range lista {
		if p = limpar(p, maxNomeBand); p != "" && !slices.Contains(limpa, p) {
			limpa = append(limpa, p)
		}
	}
	slices.Sort(limpa)
	return limpa[:min(len(limpa), maxBands)]
}

// GravarConfig grava o openbot.json (só o usuário lê), de forma atômica. Config vazia apaga.
func GravarConfig(dir string, c Config) error {
	arquivo := filepath.Join(dir, ArquivoConfig)
	if c.vazio() {
		if err := os.Remove(arquivo); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		return nil
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	c.Projetos = normalizarProjetos(c.Projetos)
	dados, err := json.Marshal(c)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "openbot-*.tmp") // já nasce 0600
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
