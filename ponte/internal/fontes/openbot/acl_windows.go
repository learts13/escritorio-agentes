//go:build windows

package openbot

import (
	"io/fs"
	"os"
	"syscall"
	"unsafe"
)

// No Windows o que vale é a ACL: o GetNamedSecurityInfoW devolve o SECURITY_DESCRIPTOR e o parser em
// acl.go decide. Compila e passa em GOOS=windows, mas este caminho não é executado em Windows real
// nesta máquina; o README registra o limite.

const (
	seObjetoArquivo = 1
	infoDono        = 0x00000001
	infoDacl        = 0x00000004
)

var (
	modAdvapi32                     = syscall.NewLazyDLL("advapi32.dll")
	procGetNamedSecurityInfoW       = modAdvapi32.NewProc("GetNamedSecurityInfoW")
	procGetSecurityDescriptorLength = modAdvapi32.NewProc("GetSecurityDescriptorLength")
	modKernel32                     = syscall.NewLazyDLL("kernel32.dll")
	procLocalFree                   = modKernel32.NewProc("LocalFree")
)

// arquivoPrivado lê a ACL do arquivo e aplica a regra fechada.
func arquivoPrivado(nome string, _ fs.FileInfo) bool {
	usuario := sidDoProcesso()
	if usuario == "" {
		return false
	}
	caminho, err := syscall.UTF16PtrFromString(nome)
	if err != nil {
		return false
	}
	var sd *byte
	resultado, _, _ := procGetNamedSecurityInfoW.Call(
		uintptr(unsafe.Pointer(caminho)), seObjetoArquivo, infoDono|infoDacl,
		0, 0, 0, 0, uintptr(unsafe.Pointer(&sd)))
	if resultado != 0 || sd == nil {
		return false
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(sd)))
	tam, _, _ := procGetSecurityDescriptorLength.Call(uintptr(unsafe.Pointer(sd)))
	if tam == 0 {
		return false
	}
	return descriptorPrivado(unsafe.Slice(sd, tam), usuario)
}

// ArquivoPrivado confere a ACL de um arquivo antes de lê-lo como token.
func ArquivoPrivado(nome string) bool {
	info, err := os.Stat(nome)
	return err == nil && info.Mode().IsRegular() && arquivoPrivado(nome, info)
}

// sidDoProcesso devolve o SID do usuário da ponte.
func sidDoProcesso() string {
	t, err := syscall.OpenCurrentProcessToken()
	if err != nil {
		return ""
	}
	defer t.Close()
	u, err := t.GetTokenUser()
	if err != nil {
		return ""
	}
	sid, err := u.User.Sid.String()
	if err != nil {
		return ""
	}
	return sid
}
