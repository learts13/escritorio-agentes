package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"firmopolis/ponte/internal/fontes/tucano"
)

// setupTucano grava ou apaga o tucano.json. A chave entra só por arquivo (um argumento ficaria
// no ps e no histórico do shell) e nunca é mostrada inteira.
func setupTucano(dir, endereco, arquivo string, aplicar bool, saida io.Writer) error {
	if endereco == "" {
		// pela existência do arquivo, não pelo LerConfig: um tucano.json aberto a outros (0644) ou inválido
		// também é apagado, e a mensagem não diz que não há nada a tirar
		if _, err := os.Lstat(filepath.Join(dir, tucano.ArquivoConfig)); errors.Is(err, os.ErrNotExist) {
			fmt.Fprintln(saida, "Tucano: já está desligado; nada a tirar.")
		} else {
			fmt.Fprintln(saida, "Tucano: a ponte para de ler o Tucano (apaga "+tucano.ArquivoConfig+").")
		}
		if !aplicar {
			fmt.Fprintln(saida, "\nNada foi alterado. Para desligar: ponte setup --aplicar --sem-tucano")
			return nil
		}
		if err := tucano.GravarConfig(dir, tucano.Config{}); err != nil {
			return err
		}
		fmt.Fprintln(saida, "\nPronto. Vale em até 60 s, sem reiniciar. Tire também a chave no Tucano (Configurações > Harnesses).")
		return nil
	}
	url, err := tucano.NormalizarURL(endereco)
	if err != nil {
		return err
	}
	chave, err := lerChaveTucano(arquivo)
	if err != nil {
		return err
	}
	fmt.Fprintln(saida, "Tucano: a ponte passa a ler "+url+" com a chave "+tucano.Mascarar(chave)+": o nome, o papel,")
	fmt.Fprintln(saida, "o setor e o estado dos agentes, que vão ao mapa (e ao espelho, se ligado). Fica em "+tucano.ArquivoConfig+",")
	fmt.Fprintln(saida, "que só você lê.")
	if !aplicar {
		fmt.Fprintln(saida, "\nNada foi alterado. Para gravar: ponte setup --aplicar --tucano "+url+" --tucano-chave-arquivo <arquivo>")
		return nil
	}
	c := tucano.Config{URL: url, Chave: chave}
	ctx, cancelar := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancelar()
	agentes, err := tucano.Testar(ctx, c)
	switch {
	case errors.Is(err, tucano.ErrNivel):
		return fmt.Errorf("a chave do Tucano tem nível %s; nada foi gravado. Tire essa chave no Tucano (Configurações > Harnesses) e gere uma Ler", tucano.NivelDe(err))
	case errors.Is(err, tucano.ErrChaveRecusada):
		return errors.New("o Tucano recusou a chave (401); nada foi gravado. Gere uma chave Ler em Configurações > Harnesses")
	case err != nil:
		return fmt.Errorf("não deu para conferir a chave (%w); nada foi gravado", err)
	}
	if err := tucano.GravarConfig(dir, c); err != nil {
		return err
	}
	fmt.Fprintf(saida, "\nPronto: nível Ler confirmado, %d agentes; vale em até 60 s, sem reiniciar a ponte (a ponte\n", agentes)
	fmt.Fprintln(saida, "precisa ser desta versão). Agora apague o arquivo da chave.")
	return nil
}

// lerChaveTucano lê a 1ª linha do arquivo. Os erros não repetem o caminho: quem passa a própria
// chave no lugar dele não a vê na tela.
func lerChaveTucano(arquivo string) (string, error) {
	dados, err := os.ReadFile(arquivo)
	if err != nil {
		return "", errors.New("não deu para ler o arquivo da chave")
	}
	linha, _, _ := strings.Cut(string(dados), "\n")
	if linha = strings.TrimSpace(linha); !tucano.ChaveValida(linha) {
		return "", errors.New("a 1ª linha do arquivo não é uma chave do Tucano (tk_ e mais 43 caracteres)")
	}
	return linha, nil
}
