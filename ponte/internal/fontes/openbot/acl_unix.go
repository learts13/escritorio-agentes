//go:build !windows

package openbot

import (
	"io/fs"
	"os"
)

// arquivoPrivado: no Unix só o dono pode ter permissão (0600).
func arquivoPrivado(_ string, info fs.FileInfo) bool {
	return info.Mode().Perm()&0o077 == 0
}

// ArquivoPrivado confere a permissão de um arquivo antes de lê-lo como token.
func ArquivoPrivado(nome string) bool {
	info, err := os.Stat(nome)
	return err == nil && info.Mode().IsRegular() && arquivoPrivado(nome, info)
}
