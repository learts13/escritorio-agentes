package main

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"firmopolis/ponte/internal/fontes/tucano"
	"firmopolis/ponte/internal/servidor"
)

const chaveTucano = "tk_SEGREDOSEGREDOSEGREDOSEGREDOSEGREDOSEGR9z8y"

// tucanoDeTeste isola a pasta da ponte e sobe um /mcp falso com o nível dado.
func tucanoDeTeste(t *testing.T, nivel *string, status *int) (dir, url, arquivo string) {
	t.Helper()
	raiz := t.TempDir()
	for _, v := range []string{"HOME", "USERPROFILE", "APPDATA", "XDG_CONFIG_HOME"} {
		t.Setenv(v, raiz)
	}
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if *status != 0 {
			w.WriteHeader(*status)
			return
		}
		corpo, _ := io.ReadAll(r.Body)
		texto := `BEGIN CONTENT 0123456789ab\n{\"tucano\":\"T\",\"you\":{\"key_level\":\"` + *nivel + `\"},\"agents\":[{\"id\":\"a\",\"name\":\"Ana\"},{\"id\":\"b\",\"name\":\"Bia\"}]}\nEND CONTENT 0123456789ab`
		if bytes.Contains(corpo, []byte("get_state")) {
			io.WriteString(w, `{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"`+texto+`"}]}}`)
			return
		}
		io.WriteString(w, `{"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"get_state"}]}}`)
	}))
	t.Cleanup(s.Close)
	arquivo = filepath.Join(raiz, "chave.txt")
	os.WriteFile(arquivo, []byte("  "+chaveTucano+" \r\nsegunda linha\n"), 0o600)
	dir, err := servidor.DirConfig()
	if err != nil || !strings.HasPrefix(dir, raiz) {
		t.Skipf("a pasta da ponte não ficou isolada neste sistema: %s %v", dir, err)
	}
	return dir, s.URL + "/mcp", arquivo
}

func semChave(t *testing.T, textos ...string) {
	t.Helper()
	for _, s := range textos {
		if strings.Contains(s, chaveTucano) || strings.Contains(s, "SEGREDO") {
			t.Fatalf("a chave apareceu: %s", s)
		}
	}
}

func TestSetupTucano(t *testing.T) {
	nivel, status := "read", 0
	dir, url, arquivo := tucanoDeTeste(t, &nivel, &status)
	var saida bytes.Buffer
	if err := setup([]string{"--plano", "--tucano", url, "--tucano-chave-arquivo", arquivo}, &saida); err != nil {
		t.Fatal(err)
	}
	if s := saida.String(); !strings.Contains(s, url) || !strings.Contains(s, "tk_…9z8y") || !strings.Contains(s, "Nada foi alterado") {
		t.Fatal(s)
	}
	if _, ok := tucano.LerConfig(dir); ok {
		t.Fatal("o --plano não grava")
	}
	semChave(t, saida.String())

	for _, caso := range []struct {
		nivel  string
		status int
		motivo string
	}{{"configure", 0, "nível configure"}, {"talk", 0, "nível talk"}, {"read", 401, "401"}, {"read", 500, "500"}} {
		nivel, status = caso.nivel, caso.status
		saida.Reset()
		err := setup([]string{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", arquivo}, &saida)
		if err == nil || !strings.Contains(err.Error(), caso.motivo) || !strings.Contains(err.Error(), "nada foi gravado") {
			t.Fatalf("%+v: %v", caso, err)
		}
		if _, err := os.Stat(filepath.Join(dir, tucano.ArquivoConfig)); !os.IsNotExist(err) {
			t.Fatalf("%+v: gravou", caso)
		}
		semChave(t, saida.String(), err.Error())
	}

	nivel, status = "read", 0
	saida.Reset()
	if err := setup([]string{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", arquivo}, &saida); err != nil {
		t.Fatal(err)
	}
	for _, trecho := range []string{"nível Ler confirmado, 2 agentes", "60 s, sem reiniciar", "apague o arquivo da chave"} {
		if !strings.Contains(saida.String(), trecho) {
			t.Fatalf("falta %q: %s", trecho, saida.String())
		}
	}
	semChave(t, saida.String())
	if c, ok := tucano.LerConfig(dir); !ok || c != (tucano.Config{URL: url, Chave: chaveTucano}) {
		t.Fatalf("%v %v", ok, c.URL)
	}

	if err := setup([]string{"--plano", "--sem-tucano"}, &saida); err != nil {
		t.Fatal(err)
	}
	if _, ok := tucano.LerConfig(dir); !ok {
		t.Fatal("o --plano --sem-tucano não apaga")
	}
	if err := setup([]string{"--aplicar", "--sem-tucano"}, &saida); err != nil {
		t.Fatal(err)
	}
	if _, ok := tucano.LerConfig(dir); ok {
		t.Fatal("apaga")
	}
	semChave(t, saida.String())
}

func TestSemTucanoComArquivoAbertoApagaEAvisa(t *testing.T) {
	nivel, status := "read", 0
	dir, _, _ := tucanoDeTeste(t, &nivel, &status)
	var saida bytes.Buffer
	if err := setup([]string{"--plano", "--sem-tucano"}, &saida); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(saida.String(), "já está desligado") {
		t.Fatalf("sem o arquivo: %s", saida.String())
	}
	os.MkdirAll(dir, 0o700)
	arquivo := filepath.Join(dir, tucano.ArquivoConfig)
	os.WriteFile(arquivo, []byte(`{"url":"http://127.0.0.1:7337/mcp","chave":"`+chaveTucano+`"}`), 0o600)
	if err := os.Chmod(arquivo, 0o644); err != nil { // aberto a outros: o LerConfig já não lê
		t.Fatal(err)
	}
	saida.Reset()
	if err := setup([]string{"--aplicar", "--sem-tucano"}, &saida); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(saida.String(), "já está desligado") || !strings.Contains(saida.String(), "apaga "+tucano.ArquivoConfig) {
		t.Fatalf("mensagem errada: %s", saida.String())
	}
	if _, err := os.Stat(arquivo); !os.IsNotExist(err) {
		t.Fatal("o tucano.json 0644 ficou")
	}
	semChave(t, saida.String())
}

func TestSetupTucanoRecusaUsoErrado(t *testing.T) {
	nivel, status := "read", 0
	dir, url, arquivo := tucanoDeTeste(t, &nivel, &status)
	vazio := filepath.Join(t.TempDir(), "vazio")
	os.WriteFile(vazio, []byte("\n"+chaveTucano), 0o600)
	for _, args := range [][]string{
		{"--tucano", url, "--tucano-chave-arquivo", arquivo},
		{"--aplicar", "--tucano", url}, {"--aplicar", "--tucano-chave-arquivo", arquivo},
		{"--aplicar", "--tucano", url, "--sem-tucano", "--tucano-chave-arquivo", arquivo},
		{"--desfazer", "--sem-tucano"}, {"--aplicar", "--sem-tucano", "--autostart"}, {"--aplicar", "--sem-tucano", "--cidade", "x"},
		{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", arquivo, "--home", "y"},
		{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", arquivo, "--sem-espelho"},
		{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", arquivo, "--origem", "https://x.com"},
		{"--aplicar", "--tucano", "http://10.0.0.5/mcp", "--tucano-chave-arquivo", arquivo},
		{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", arquivo + ".nao"},
		{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", vazio},
		{"--aplicar", "--tucano", url, "--tucano-chave-arquivo", chaveTucano},
		{"--aplicar", "--tucano", url, "--tucano-chave", chaveTucano},
	} {
		var saida bytes.Buffer
		err := setup(args, &saida)
		if err == nil {
			t.Errorf("%v deveria falhar", args)
			continue
		}
		semChave(t, saida.String(), err.Error())
	}
	if _, ok := tucano.LerConfig(dir); ok {
		t.Fatal("uso errado não grava")
	}
}

func TestSetupTucanoResponderPlanoEDesligamento(t *testing.T) {
	nivel, status := "read", 0
	dir, endereco, _ := tucanoDeTeste(t, &nivel, &status)
	chaveFalar := "tk_" + strings.Repeat("s", 43)
	chaveRele := strings.Repeat("ab", 32)
	leitor := tucano.Config{URL: endereco, Chave: chaveTucano}
	if err := tucano.GravarConfig(dir, leitor); err != nil {
		t.Fatal(err)
	}
	const origem = "https://firmopolis.test"
	if err := servidor.GravarEspelho(dir, servidor.ConfigEspelho{URL: origem, Chave: strings.Repeat("cd", 32)}); err != nil {
		t.Fatal(err)
	}
	fala := filepath.Join(t.TempDir(), "fala")
	rele := filepath.Join(t.TempDir(), "rele")
	for p, chave := range map[string]string{fala: chaveFalar, rele: chaveRele} {
		if err := os.WriteFile(p, []byte(chave), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	var saida bytes.Buffer
	flags := []string{"--tucano-responder", "--tucano-talk-chave-arquivo", fala, "--tucano-rele-chave-arquivo", rele}
	if err := setup(append([]string{"--plano"}, flags...), &saida); err != nil || !strings.Contains(saida.String(), origem) {
		t.Fatal(err, saida.String())
	}
	for _, segredo := range []string{chaveTucano, chaveFalar, chaveRele, fala, rele} {
		if strings.Contains(saida.String(), segredo) {
			t.Fatal("plano mostrou credencial ou caminho")
		}
	}
	if _, ok := servidor.LerTucanoRele(dir); ok {
		t.Fatal("plano gravou relé")
	}

	// A mesma chave é recusada antes de qualquer chamada externa.
	if err := os.WriteFile(fala, []byte(chaveTucano), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := setup(append([]string{"--aplicar"}, flags...), &saida); err == nil || !strings.Contains(err.Error(), "independentes") {
		t.Fatal("config compartilhada não foi recusada")
	}

	escritor := leitor
	escritor.Responder = tucano.ConfigResposta{Ligado: true, Chave: chaveFalar}
	if err := tucano.GravarConfig(dir, escritor); err != nil {
		t.Fatal(err)
	}
	if err := servidor.GravarTucanoRele(dir, servidor.ConfigTucanoRele{URL: origem, Chave: chaveRele}); err != nil {
		t.Fatal(err)
	}
	if err := setup([]string{"--aplicar", "--sem-tucano-responder"}, &saida); err != nil {
		t.Fatal(err)
	}
	if c, ok := tucano.LerConfig(dir); !ok || c != leitor {
		t.Fatal("desligar a escrita alterou o leitor")
	}
	if _, ok := servidor.LerTucanoRele(dir); ok {
		t.Fatal("desligar a escrita manteve o relé")
	}
}
