package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"firmopolis/ponte/internal/fontes/mausbot"
)

// setupMausBot grava ou apaga o mausbot.json. O token de sessão, quando há, entra só por arquivo
// (um argumento ficaria no ps e no histórico do shell) e nunca é mostrado inteiro.
func setupMausBot(dir, endereco, arquivo string, aplicar bool, saida io.Writer) error {
	if endereco == "" {
		// pela existência do arquivo, não pelo LerConfig: um mausbot.json aberto a outros (0644) ou
		// inválido também é apagado, e a mensagem não diz que não há nada a tirar
		if _, err := os.Lstat(filepath.Join(dir, mausbot.ArquivoConfig)); errors.Is(err, os.ErrNotExist) {
			fmt.Fprintln(saida, "MausBot: já está desligado; nada a tirar.")
		} else {
			fmt.Fprintln(saida, "MausBot: a ponte para de ler os bots (apaga "+mausbot.ArquivoConfig+").")
		}
		if !aplicar {
			fmt.Fprintln(saida, "\nNada foi alterado. Para desligar: ponte setup --aplicar --sem-mausbot")
			return nil
		}
		if err := mausbot.GravarConfig(dir, mausbot.Config{}); err != nil {
			return err
		}
		fmt.Fprintln(saida, "\nPronto. Vale em até 60 s, sem reiniciar. Encerre também a sessão do token no OpenMausBot.")
		return nil
	}
	url, err := mausbot.NormalizarURL(endereco)
	if err != nil {
		return err
	}
	token := ""
	if arquivo != "" {
		if !mausbot.ArquivoPrivado(arquivo) {
			return errors.New("use um arquivo privado (0600 no Unix; ACL só do seu usuário no Windows) com o token de sessão na 1ª linha (omb_sess_ e mais 43 caracteres)")
		}
		if token, err = lerChavePrivada(arquivo, mausbot.TokenValido); err != nil {
			return errors.New("use um arquivo privado (0600 no Unix; ACL só do seu usuário no Windows) com o token de sessão na 1ª linha (omb_sess_ e mais 43 caracteres)")
		}
	}
	fmt.Fprintln(saida, "MausBot: a ponte passa a ler "+url+" com "+mausbot.Mascarar(token)+": o nome, o time e o estado de")
	fmt.Fprintln(saida, "cada bot, que vão ao mapa (e ao espelho, se ligado). Fica em "+mausbot.ArquivoConfig+", que só você lê.")
	if !aplicar {
		gravar := "ponte setup --aplicar --mausbot " + url
		if arquivo != "" {
			gravar += " --mausbot-token-arquivo <arquivo>"
		}
		fmt.Fprintln(saida, "\nNada foi alterado. Para gravar: "+gravar)
		return nil
	}
	c := mausbot.Config{URL: url, Token: token}
	ctx, cancelar := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancelar()
	bots, err := mausbot.Testar(ctx, c)
	switch {
	case errors.Is(err, mausbot.ErrNivel):
		return errors.New("o endereço não é de um OpenMausBot, ou a leitura foi recusada (403); nada foi gravado. Confira o endereço e, se o servidor exige sessão, o token")
	case errors.Is(err, mausbot.ErrTokenRecusado):
		return errors.New("o OpenMausBot recusou a leitura (401): sem token, ou token revogado; nada foi gravado. Se o servidor exige sessão, passe --mausbot-token-arquivo")
	case err != nil:
		return fmt.Errorf("não deu para conferir a leitura (%w); nada foi gravado", err)
	}
	if err := mausbot.GravarConfig(dir, c); err != nil {
		return err
	}
	fmt.Fprintf(saida, "\nPronto: leitura confirmada, %d bots; vale em até 60 s, sem reiniciar a ponte (a ponte\n", bots)
	fmt.Fprintln(saida, "precisa ser desta versão). Agora apague o arquivo do token.")
	return nil
}
