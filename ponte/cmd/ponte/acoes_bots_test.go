package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"firmopolis/ponte/internal/acoesbots"
	"firmopolis/ponte/internal/servidor"
)

func TestSetupAcoesBots(t *testing.T) {
	raiz := pastaTemp(t)
	for _, v := range []string{"HOME", "USERPROFILE", "APPDATA", "XDG_CONFIG_HOME"} {
		t.Setenv(v, raiz)
	}
	dir, err := servidor.DirConfig()
	if err != nil {
		t.Fatal(err)
	}
	chave := strings.Repeat("p", 40)
	in := filepath.Join(raiz, "config.json")
	out := filepath.Join(dir, acoesbots.Arquivo)
	cfg := fmt.Sprintf(`{"origem":"https://firma.exemplo","destinos":[{"nome":"Pesquisa","provedor":"MausBot","url":"https://bot.exemplo/hooks/api/bots/123/messages","chave":"%s"}]}`, chave)
	if err := os.WriteFile(in, []byte(cfg), 0600); err != nil {
		t.Fatal(err)
	}
	var saida bytes.Buffer
	cmd := func(modo string) error { return setup([]string{modo, "--acoes-bots-arquivo", in}, &saida) }
	if cmd("--aplicar") == nil {
		t.Fatal("origem não cadastrada")
	}
	if err := servidor.GravarOrigens(dir, []string{"https://firma.exemplo"}); err != nil {
		t.Fatal(err)
	}
	if err := cmd("--plano"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(out); !os.IsNotExist(err) {
		t.Fatal("plano escreveu")
	}
	if err := cmd("--aplicar"); err != nil {
		t.Fatal(err)
	}
	if _, err := acoesbots.Ler(out); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(saida.String(), chave) || strings.Contains(saida.String(), "bot.exemplo") {
		t.Fatal("setup revelou o destino")
	}
	if runtime.GOOS != "windows" {
		if err := os.Chmod(in, 0644); err != nil {
			t.Fatal(err)
		}
		if cmd("--aplicar") == nil {
			t.Fatal("aceitou arquivo aberto")
		}
	}
	if setup([]string{"--aplicar", "--sem-acoes-bots", "--sem-mausbot"}, &saida) == nil {
		t.Fatal("misturou leitura com ação")
	}
	if err := setup([]string{"--aplicar", "--sem-acoes-bots"}, &saida); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(out); !os.IsNotExist(err) {
		t.Fatal("continua ligado")
	}
}

func TestPerfilDebate(t *testing.T) {
	raiz := pastaTemp(t)
	for _, v := range []string{"HOME", "USERPROFILE", "APPDATA", "XDG_CONFIG_HOME"} {
		t.Setenv(v, raiz)
	}
	dir, err := servidor.DirConfig()
	if err != nil {
		t.Fatal(err)
	}
	origem := "https://firma.exemplo"
	if err := servidor.GravarOrigens(dir, []string{origem}); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	plano := []string{"--lia", "codex", "--bento", "claude"}
	arq := filepath.Join(dir, acoesbots.Arquivo)
	if configurarDebate(plano, &out) != nil {
		t.Fatal("prévia")
	}
	if _, err := os.Stat(arq); !os.IsNotExist(err) {
		t.Fatal("prévia gravou")
	}
	cfg := acoesbots.Config{Origem: origem, Destinos: []acoesbots.Destino{{Nome: "Pesquisa", Provedor: "MausBot", URL: "https://bot.exemplo/hooks/api/bots/123/messages", Chave: strings.Repeat("z", 40)}}}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		t.Fatal(err)
	}
	if err := configurarDebate(append(plano, "--aplicar"), &out); err != nil {
		t.Fatal(err)
	}
	c, err := acoesbots.Ler(arq)
	if err != nil || c.Externo == nil || c.Externo.Bento != "claude" || c.ModeloLocal != "gemma3:4b" || len(c.Destinos) != 1 || c.Destinos[0] != cfg.Destinos[0] || strings.Contains(out.String(), cfg.Destinos[0].Chave) {
		t.Fatal("perfil não preservou os destinos")
	}
	if configurarDebate([]string{"--lia", "ollama", "--bento", "ollama", "--aplicar"}, &out) != nil {
		t.Fatal("desativação")
	}
	c, err = acoesbots.Ler(arq)
	if err != nil || c.Externo != nil || len(c.Destinos) != 1 {
		t.Fatal("desativação incompleta")
	}
}
