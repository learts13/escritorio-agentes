// Package mausbot lê os bots de um OpenMausBot (GET /api/health e GET /api/bots?messages=0) e os
// entrega como moradores do contrato v1. Só essas duas chamadas existem (cliente.go); o token de
// sessão, quando há, fica na pasta da ponte e não vai a log, WebSocket, espelho nem histórico. De
// cada bot saem só o id, o nome, o time e os sinais de presença: título, descrição, tarefas,
// mensagens, transcrição e o texto da atividade não são repassados.
package mausbot

import (
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// ArquivoConfig fica na pasta da ponte (0600).
const ArquivoConfig = "mausbot.json"

// Config é o mausbot.json. Token é opcional: sem ele a ponte lê sem Authorization; o OpenMausBot pode
// recusar (403) um programa sem sessão pareada, e aí o token de arquivo é obrigatório.
type Config struct {
	URL   string `json:"url"`
	Token string `json:"token,omitempty"`
}

func (c Config) vazio() bool { return c.URL == "" && c.Token == "" }

// igual compara duas configs.
func (c Config) igual(o Config) bool { return c.URL == o.URL && c.Token == o.Token }

// NormalizarURL devolve o endereço base em minúsculas e sem a barra do fim, ou erro. Vale http só no
// próprio PC e https em qualquer host. Usuário, caminho, query e fragmento são recusados.
func NormalizarURL(s string) (string, error) {
	limpo := strings.TrimRight(strings.ToLower(strings.TrimSpace(s)), "/")
	u, err := url.Parse(limpo)
	if err != nil || u.Host == "" || u.Opaque != "" || u.User != nil || u.ForceQuery || u.RawQuery != "" ||
		strings.Contains(limpo, "#") || u.EscapedPath() != "" {
		return "", errors.New("use o endereço do OpenMausBot, como http://127.0.0.1:8799")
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
	return u.Scheme + "://" + u.Host, nil
}

var formatoToken = regexp.MustCompile(`^omb_sess_[A-Za-z0-9_-]{43}$`)

// TokenValido confere o formato do token de sessão do OpenMausBot (omb_sess_ e mais 43 caracteres).
func TokenValido(t string) bool { return formatoToken.MatchString(t) }

// Mascarar é o que pode ser mostrado de um token: os 4 últimos caracteres.
func Mascarar(t string) string {
	switch {
	case t == "":
		return "sem token"
	case !TokenValido(t):
		return "omb_sess_…"
	}
	return "omb_sess_…" + t[len(t)-4:]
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
		URL   string `json:"url"`
		Token string `json:"token"`
	}
	if json.Unmarshal(dados, &bruto) != nil || bruto.Token != "" && !TokenValido(bruto.Token) {
		return Config{}, false
	}
	c := Config{URL: bruto.URL, Token: bruto.Token}
	if c.URL, err = NormalizarURL(c.URL); err != nil {
		return Config{}, false
	}
	return c, true
}

// GravarConfig grava o mausbot.json (só o usuário lê), de forma atômica. Config vazia apaga.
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
	dados, err := json.Marshal(c)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "mausbot-*.tmp") // já nasce 0600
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
