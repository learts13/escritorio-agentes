package main

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"

	"firmopolis/ponte/internal/acoesbots"
	"firmopolis/ponte/internal/servidor"
)

func setupAcoesBots(dir, arquivo string, aplicar bool, saida io.Writer) error {
	if arquivo == "" {
		fmt.Fprintln(saida, "Desligar todos os envios a bots e debates com IA neste computador. As fontes de leitura continuam como estão.")
		if aplicar {
			if err := os.Remove(filepath.Join(dir, acoesbots.Arquivo)); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
		}
	} else {
		cfg, err := acoesbots.Ler(arquivo)
		if err != nil {
			return err
		}
		origem, err := servidor.NormalizarOrigem(cfg.Origem)
		if err != nil || !slices.Contains(servidor.LerOrigens(dir), origem) {
			return errors.New("use a origem do escritório já liberada por ponte setup --aplicar --origem")
		}
		cfg.Origem = origem
		lim := cfg.CotasEfetivas()
		fmt.Fprintf(saida, "A origem %s com o token local da ponte poderá usar %d destino(s). A lista substitui a anterior. Mensagens e rotinas podem gerar custos no provedor.\n", origem, len(cfg.Destinos))
		fmt.Fprintf(saida, "Cotas ativas: até %d envio(s)/min e %d/dia; até %d debate(s)/h e %d/dia; até %d consulta(s)/min.\n",
			lim.EnviosPorMinuto, lim.EnviosPorDia, lim.DebatesPorHora, lim.DebatesPorDia, lim.ConsultasPorMin)
		if cfg.Externo != nil {
			fmt.Fprintln(saida, "Debate externo opcional, sujeito a custos.", cfg.Externo.Rotulo())
		}
		if cfg.ModeloLocal != "" {
			fmt.Fprintln(saida, "O debate usará o Ollama em 127.0.0.1:11434. Desative a nuvem no Ollama antes de usar.")
		} else {
			fmt.Fprintln(saida, "Debates com IA local ficarão desligados.")
		}
		if aplicar {
			if err := acoesbots.Gravar(dir, cfg); err != nil {
				return err
			}
		}
	}
	if !aplicar {
		fmt.Fprintln(saida, "Plano apenas. Nada foi alterado ou enviado.")
	} else {
		fmt.Fprintln(saida, "Configuração aplicada. Reabra Ações dos bots. Nenhuma mensagem de teste foi enviada.")
	}
	return nil
}
