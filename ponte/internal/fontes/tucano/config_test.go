package tucano

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNormalizarURL(t *testing.T) {
	bons := map[string]string{
		"http://127.0.0.1:7337/mcp":      "http://127.0.0.1:7337/mcp",
		" HTTP://LocalHost:47817/MCP/ ":  "http://localhost:47817/mcp",
		"http://[::1]:7337/mcp":          "http://[::1]:7337/mcp",
		"https://Tucano.Exemplo.com/mcp": "https://tucano.exemplo.com/mcp",
	}
	for in, quer := range bons {
		if got, err := NormalizarURL(in); err != nil || got != quer {
			t.Errorf("%q: %q %v", in, got, err)
		}
	}
	for _, ruim := range []string{"", "127.0.0.1:7337/mcp", "http://10.0.0.5/mcp", "http://tucano.exemplo.com/mcp", "http://127.0.0.1.exemplo.com/mcp",
		"ftp://127.0.0.1/mcp", "https://u:s@x.com/mcp", "https://u@x.com/mcp", "https://x.com/mcp?a=1", "https://x.com/mcp?", "https://x.com/mcp#a",
		"https://x.com", "https://x.com/", "https://x.com/api/mcp", "https://x.com/mcpx", "https://x.com/m%63p", "https:///mcp"} {
		if got, err := NormalizarURL(ruim); err == nil {
			t.Errorf("%q deveria ser recusado: %q", ruim, got)
		}
	}
}

func TestChaveValidaEMascarar(t *testing.T) {
	if !ChaveValida(chaveTeste) {
		t.Fatal("a chave de teste vale")
	}
	for _, ruim := range []string{"", "tk_", chaveTeste[:45], chaveTeste + "a", "sk_" + chaveTeste[3:], chaveTeste[:45] + "!", " " + chaveTeste, chaveTeste + "\n"} {
		if ChaveValida(ruim) {
			t.Errorf("%q não vale", ruim)
		}
	}
	if m := Mascarar(chaveTeste); m != "tk_…3_-Q" {
		t.Fatalf("máscara: %q", m)
	}
	if m := Mascarar("curta"); strings.Contains(m, "curta") {
		t.Fatalf("chave inválida não aparece: %q", m)
	}
}

func TestConfigAbertaFicaDesligada(t *testing.T) {
	if os.PathSeparator != '/' {
		t.Skip("permissão Unix")
	}
	saida := capturarLog(t)
	dir := t.TempDir()
	if err := GravarConfig(dir, Config{URL: "http://127.0.0.1:7337/mcp", Chave: chaveTeste}); err != nil {
		t.Fatal(err)
	}
	arquivo := filepath.Join(dir, ArquivoConfig)
	for _, modo := range []os.FileMode{0o640, 0o604, 0o644} {
		os.Chmod(arquivo, modo)
		if _, ok := LerConfig(dir); ok {
			t.Errorf("%04o: deveria ficar desligado", modo)
		}
	}
	if log := saida.String(); strings.Count(log, "\n") != 1 || !strings.Contains(log, "0640") || strings.Contains(log, dir) || strings.Contains(log, chaveTeste[3:]) {
		t.Fatalf("um aviso só, sem caminho nem chave: %q", log)
	}
	os.Chmod(arquivo, 0o600)
	if _, ok := LerConfig(dir); !ok {
		t.Fatal("0600 volta a valer")
	}
}

func TestGravarELerConfig(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "ponte")
	if _, ok := LerConfig(dir); ok {
		t.Fatal("sem arquivo: desligado")
	}
	c := Config{URL: "http://127.0.0.1:7337/mcp", Chave: chaveTeste}
	arquivo := filepath.Join(dir, ArquivoConfig)
	os.MkdirAll(dir, 0o700)
	os.WriteFile(arquivo, []byte("velho"), 0o644)
	if err := GravarConfig(dir, c); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(arquivo); err != nil || os.PathSeparator == '/' && info.Mode().Perm() != 0o600 {
		t.Fatalf("0600: %v %v", info.Mode(), err)
	}
	if sobras, _ := os.ReadDir(dir); len(sobras) != 1 {
		t.Fatalf("a gravação atômica não deixa temporário: %v", sobras)
	}
	if got, ok := LerConfig(dir); !ok || got != c {
		t.Fatalf("ler: %+v %v", got, ok)
	}
	for _, ruim := range []string{"{", `{"url":"http://10.0.0.5/mcp","chave":"` + chaveTeste + `"}`, `{"url":"http://127.0.0.1:7337/mcp","chave":"tk_x"}`} {
		os.WriteFile(arquivo, []byte(ruim), 0o600)
		if _, ok := LerConfig(dir); ok {
			t.Errorf("arquivo inválido: %s", ruim)
		}
	}
	if err := GravarConfig(dir, Config{}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(arquivo); !os.IsNotExist(err) {
		t.Fatal("config vazia apaga")
	}
	if err := GravarConfig(dir, Config{}); err != nil {
		t.Fatal("apagar de novo não é erro")
	}
}
