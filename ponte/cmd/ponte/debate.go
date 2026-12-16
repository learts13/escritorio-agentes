package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"

	"firmopolis/ponte/internal/acoesbots"
	"firmopolis/ponte/internal/servidor"
)

func configurarDebate(args []string, out io.Writer) error {
	fs := flag.NewFlagSet("debate", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	aplicar := fs.Bool("aplicar", false, "")
	origem := fs.String("origem", "", "")
	modelo := fs.String("modelo", "", "")
	lia := fs.String("lia", "", "")
	bento := fs.String("bento", "", "")
	if err := fs.Parse(args); errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(out, "ponte debate [--origem URL] [--modelo gemma3:4b] [--lia MOTOR] [--bento MOTOR] [--aplicar]\nMotores: ollama, codex, claude, agy, openai:MODELO, gemini:MODELO, minimax:MODELO ou go:MODELO. Nunca passe chaves aqui.")
		return nil
	} else if err != nil || fs.NArg() != 0 {
		return errors.New("opções inválidas. Consulte ponte debate --help")
	}
	dir, err := servidor.DirConfig()
	if err != nil {
		return err
	}
	arquivo := filepath.Join(dir, acoesbots.Arquivo)
	var cfg acoesbots.Config
	if _, err := os.Lstat(arquivo); !errors.Is(err, os.ErrNotExist) {
		anterior, err := acoesbots.Ler(arquivo)
		if err != nil {
			return err
		}
		cfg = anterior
	}
	origens := servidor.LerOrigens(dir)
	if *origem == "" {
		*origem = cfg.Origem
		if *origem == "" && len(origens) == 1 {
			*origem = origens[0]
		}
	}
	normal, err := servidor.NormalizarOrigem(*origem)
	if err != nil || !slices.Contains(origens, normal) {
		return errors.New("escolha com --origem um escritório já liberado por ponte setup --origem URL --aplicar")
	}
	if cfg.Origem != "" && cfg.Origem != normal {
		return errors.New("a origem difere da configuração privada existente")
	}
	cfg.Origem = normal
	if *modelo != "" {
		cfg.ModeloLocal = *modelo
	}
	if cfg.ModeloLocal == "" {
		cfg.ModeloLocal = "gemma3:4b"
	}
	if !acoesbots.ModeloValido(cfg.ModeloLocal) {
		return errors.New("nome de modelo Ollama inválido")
	}
	perfil := acoesbots.Perfil{Lia: "ollama", Bento: "ollama"}
	if cfg.Externo != nil {
		perfil = *cfg.Externo
	}
	if *lia != "" {
		perfil.Lia = *lia
	}
	if *bento != "" {
		perfil.Bento = *bento
	}
	fmt.Fprintln(out, "Escritório", normal, "· Local com Ollama, nuvem desativada. Se necessário, rode ollama pull", cfg.ModeloLocal)
	if perfil.Lia == "ollama" && perfil.Bento == "ollama" {
		cfg.Externo = nil
		fmt.Fprintln(out, "Perfil externo desligado.")
	} else {
		if !perfil.Valido(cfg.ModeloLocal) {
			return errors.New("motor inválido. Consulte ponte debate --help")
		}
		cfg.Externo = &perfil
		fmt.Fprintln(out, perfil.Rotulo(), "· A origem autorizada poderá enviar perguntas e falas aos provedores e gerar custos.")
		if err := perfil.Disponivel(); err != nil {
			fmt.Fprintln(out, "Antes de usar,", err)
		}
	}
	if !*aplicar {
		fmt.Fprintln(out, "Prévia. Acrescente --aplicar para salvar.")
		return nil
	}
	if err := acoesbots.Gravar(dir, cfg); err != nil {
		return err
	}
	fmt.Fprintln(out, "Configuração salva. Abra a mesa e escolha Debater com IA.")
	return nil
}
