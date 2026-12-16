package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"firmopolis/ponte/internal/fontes/openbot"
)

// setupOpenBot grava ou apaga o openbot.json. O token entra só por arquivo (um argumento ficaria
// no ps e no histórico do shell) e nunca é mostrado inteiro.
func setupOpenBot(dir, endereco, arquivo string, aplicar bool, saida io.Writer) error {
	if endereco == "" {
		// pela existência do arquivo, não pelo LerConfig: um openbot.json aberto a outros (0644) ou
		// inválido também é apagado, e a mensagem não diz que não há nada a tirar
		if _, err := os.Lstat(filepath.Join(dir, openbot.ArquivoConfig)); errors.Is(err, os.ErrNotExist) {
			fmt.Fprintln(saida, "OpenBot: já está desligado; nada a tirar.")
		} else {
			fmt.Fprintln(saida, "OpenBot: a ponte para de ler a fila (apaga "+openbot.ArquivoConfig+").")
		}
		if !aplicar {
			fmt.Fprintln(saida, "\nNada foi alterado. Para desligar: ponte setup --aplicar --sem-openbot")
			return nil
		}
		if err := openbot.GravarConfig(dir, openbot.Config{}); err != nil {
			return err
		}
		fmt.Fprintln(saida, "\nPronto. Vale em até 60 s, sem reiniciar. Revogue também o token na fila.")
		return nil
	}
	url, err := openbot.NormalizarURL(endereco)
	if err != nil {
		return err
	}
	if !openbot.ArquivoPrivado(arquivo) {
		return errors.New("use um arquivo privado (0600 no Unix; ACL só do seu usuário no Windows) com o token da fila na 1ª linha (dmf_ e mais 43 caracteres)")
	}
	token, err := lerChavePrivada(arquivo, openbot.TokenValido)
	if err != nil {
		return errors.New("use um arquivo privado (0600 no Unix; ACL só do seu usuário no Windows) com o token da fila na 1ª linha (dmf_ e mais 43 caracteres)")
	}
	fmt.Fprintln(saida, "OpenBot: a ponte passa a ler "+url+" com o token "+openbot.Mascarar(token)+": o dono, o projeto")
	fmt.Fprintln(saida, "liberado, o estado e a hora de cada tarefa, que vão ao mapa (e ao espelho, se ligado). Fica em")
	fmt.Fprintln(saida, openbot.ArquivoConfig+", que só você lê.")
	if !aplicar {
		fmt.Fprintln(saida, "\nNada foi alterado. Para gravar: ponte setup --aplicar --openbot "+url+" --openbot-token-arquivo <arquivo>")
		return nil
	}
	c := openbot.Config{URL: url, Token: token}
	ctx, cancelar := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancelar()
	tarefas, err := openbot.Testar(ctx, c)
	switch {
	case errors.Is(err, openbot.ErrNivel):
		return errors.New("a fila recusou a leitura (nível, escopo ou ferramenta ausente); nada foi gravado. Confira o token e o endereço do /mcp")
	case errors.Is(err, openbot.ErrTokenRecusado):
		return errors.New("a fila recusou o token (401); nada foi gravado. Gere outro token da fila")
	case err != nil:
		return fmt.Errorf("não deu para conferir o token (%w); nada foi gravado", err)
	}
	if err := openbot.GravarConfig(dir, c); err != nil {
		return err
	}
	fmt.Fprintf(saida, "\nPronto: leitura confirmada, %d tarefas na fila; vale em até 60 s, sem reiniciar a ponte (a ponte\n", tarefas)
	fmt.Fprintln(saida, "precisa ser desta versão). Agora apague o arquivo do token.")
	return nil
}
