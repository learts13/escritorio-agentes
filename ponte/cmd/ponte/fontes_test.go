package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"firmopolis/ponte/internal/fontes/mausbot"
	"firmopolis/ponte/internal/servidor"
)

// As flags conflitantes do MausBot são recusadas antes de qualquer escrita: o mausbot.json existente
// fica onde está.
func TestSetupMausBotRecusaFlagsConflitantes(t *testing.T) {
	raiz := pastaTemp(t)
	for _, v := range []string{"HOME", "USERPROFILE", "APPDATA", "XDG_CONFIG_HOME"} {
		t.Setenv(v, raiz)
	}
	dir, err := servidor.DirConfig()
	if err != nil {
		t.Fatal(err)
	}
	if err := mausbot.GravarConfig(dir, mausbot.Config{URL: "http://127.0.0.1:8799"}); err != nil {
		t.Fatal(err)
	}
	arquivo := filepath.Join(dir, mausbot.ArquivoConfig)
	antes, err := os.ReadFile(arquivo)
	if err != nil {
		t.Fatal(err)
	}
	var saida bytes.Buffer
	token := filepath.Join(pastaTemp(t), "token")
	if err := setup([]string{"--aplicar", "--sem-mausbot", "--mausbot-token-arquivo", token}, &saida); err == nil {
		t.Fatal("--sem-mausbot com --mausbot-token-arquivo deveria falhar")
	}
	depois, err := os.ReadFile(arquivo)
	if err != nil || !bytes.Equal(antes, depois) {
		t.Fatalf("a config foi alterada: %v", err)
	}
}
