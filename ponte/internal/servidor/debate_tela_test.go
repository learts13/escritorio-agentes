package servidor

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"firmopolis/ponte/internal/acoesbots"
)

// Teste opcional com navegador, WebSocket e modelo locais. A configuração do
// usuário e a ponte que ele já tenha aberta ficam fora deste teste.
func TestDebateTelaReal(t *testing.T) {
	modelo := os.Getenv("PONTE_TESTE_TELA")
	if modelo == "" {
		t.Skip("defina PONTE_TESTE_TELA com o nome de um modelo local")
	}
	origem := origemApp
	if previa := os.Getenv("PONTE_PREVIA_MAPA"); previa != "" {
		normal, err := NormalizarOrigem(previa)
		if err != nil || normal != previa || !strings.HasPrefix(normal, "http://127.0.0.1:") {
			t.Fatal("use uma prévia de teste em 127.0.0.1")
		}
		origem = normal
	}
	dir := t.TempDir()
	if err := acoesbots.Gravar(dir, acoesbots.Config{Origem: origem, ModeloLocal: modelo}); err != nil {
		t.Fatal(err)
	}
	a := subir(t, Opcoes{Origens: func() []string { return []string{origem} }, AcoesBots: func() string { return filepath.Join(dir, acoesbots.Arquivo) }}, true)
	ctx, cancelar := context.WithTimeout(context.Background(), 9*time.Minute)
	defer cancelar()
	cmd := exec.CommandContext(ctx, "node", "ferramentas/checar_debate_real.mjs")
	cmd.Dir = filepath.Join("..", "..", "..")
	cmd.Env = append(os.Environ(), "TESTE_ORIGEM="+origem, "TESTE_PONTE="+a.host, "TESTE_CHAVE="+tokenTeste)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
}
