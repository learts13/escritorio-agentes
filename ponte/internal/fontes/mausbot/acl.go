package mausbot

import (
	"encoding/binary"
	"fmt"
	"strings"
)

// O parser de DACL é Go puro (compila e é testado no Linux): o acl_windows.go só vai buscar o
// SECURITY_DESCRIPTOR e o SID do processo. A regra é fechada: a DACL só pode conceder acesso ao dono,
// ao usuário do processo, ao SYSTEM e aos Administrators; o dono precisa ser um desses. DACL nula conta
// como aberta. ACEs de herança pura, de negação e de auditoria não concedem acesso e são ignoradas.

const (
	seDaclPresent  = 0x0004
	seSelfRelativo = 0x8000
	aceHerancaPura = 0x08

	sidSistema       = "S-1-5-18"
	sidAdministrador = "S-1-5-32-544"
)

// aceSeguro é uma ACE já interpretada: o tipo, as flags e o SID (quando a ACE o traz).
type aceSeguro struct {
	tipo  byte
	flags byte
	sid   string
}

// descriptorPrivado decide pelo SECURITY_DESCRIPTOR cru e pelo SID do usuário do processo.
func descriptorPrivado(sd []byte, usuario string) bool {
	dono, aces, present, ok := analisarDescriptor(sd)
	return ok && aclPrivada(dono, aces, present, usuario)
}

// analisarDescriptor lê o dono e as ACEs de um SECURITY_DESCRIPTOR auto-relativo.
func analisarDescriptor(sd []byte) (dono string, aces []aceSeguro, present, ok bool) {
	if len(sd) < 20 {
		return "", nil, false, false
	}
	controle := binary.LittleEndian.Uint16(sd[2:4])
	if controle&seSelfRelativo == 0 {
		return "", nil, false, false
	}
	dono, ok = sidEm(sd, binary.LittleEndian.Uint32(sd[4:8]))
	if !ok {
		return "", nil, false, false
	}
	if controle&seDaclPresent == 0 {
		return dono, nil, false, true
	}
	aces, ok = aceSeguros(sd, binary.LittleEndian.Uint32(sd[16:20]))
	if !ok {
		return "", nil, false, false
	}
	return dono, aces, true, true
}

// aceSeguros percorre a ACL e devolve cada ACE; uma ACL malformada não vira acesso.
func aceSeguros(sd []byte, off uint32) ([]aceSeguro, bool) {
	if int(off)+8 > len(sd) {
		return nil, false
	}
	acl := sd[off:]
	tam := binary.LittleEndian.Uint16(acl[2:4])
	if int(tam) < 8 || int(tam) > len(acl) {
		return nil, false
	}
	acl = acl[:tam]
	quantas := binary.LittleEndian.Uint16(acl[4:6])
	pos := 8
	var lista []aceSeguro
	for i := 0; i < int(quantas); i++ {
		if pos+4 > len(acl) {
			return nil, false
		}
		tipo, flags := acl[pos], acl[pos+1]
		tamAce := binary.LittleEndian.Uint16(acl[pos+2 : pos+4])
		if tamAce < 4 || pos+int(tamAce) > len(acl) {
			return nil, false
		}
		ace, ok := montarAce(tipo, flags, acl[pos:pos+int(tamAce)])
		if !ok {
			return nil, false
		}
		lista = append(lista, ace)
		pos += int(tamAce)
	}
	return lista, true
}

// montarAce acha o SID conforme o tipo: os ACEs de objeto (5, 6 e 11) pulam os GUIDs presentes.
func montarAce(tipo, flags byte, corpo []byte) (aceSeguro, bool) {
	a := aceSeguro{tipo: tipo, flags: flags}
	switch tipo {
	case 0, 1, 9, 10: // allowed/denied e as variantes de callback: máscara e SID
		if len(corpo) < 8 {
			return a, false
		}
		sid, ok := sidEm(corpo, 8)
		if !ok {
			return a, false
		}
		a.sid = sid
	case 5, 6, 11, 12: // ACEs de objeto: máscara, flags e GUIDs opcionais antes do SID
		if len(corpo) < 12 {
			return a, false
		}
		flagsObjeto := binary.LittleEndian.Uint32(corpo[8:12])
		pos := 12
		if flagsObjeto&0x1 != 0 {
			pos += 16
		}
		if flagsObjeto&0x2 != 0 {
			pos += 16
		}
		sid, ok := sidEm(corpo, uint32(pos))
		if !ok {
			return a, false
		}
		a.sid = sid
	}
	return a, true
}

// sidEm converte o SID binário (revisão, autoridade e subautoridades) para S-1-....
func sidEm(dados []byte, off uint32) (string, bool) {
	if int(off)+8 > len(dados) {
		return "", false
	}
	sub := int(dados[off+1])
	tam := 8 + 4*sub
	if int(off)+tam > len(dados) {
		return "", false
	}
	sid := dados[off : off+uint32(tam)]
	var autoridade uint64
	for _, b := range sid[2:8] {
		autoridade = autoridade<<8 | uint64(b)
	}
	var sb strings.Builder
	fmt.Fprintf(&sb, "S-1-%d", autoridade)
	for i := 0; i < sub; i++ {
		fmt.Fprintf(&sb, "-%d", binary.LittleEndian.Uint32(sid[8+4*i:12+4*i]))
	}
	return sb.String(), true
}

// aclPrivada aplica a regra fechada ao dono e às ACEs que concedem acesso.
func aclPrivada(dono string, aces []aceSeguro, present bool, usuario string) bool {
	if usuario == "" || !present {
		return false
	}
	if dono != usuario && dono != sidSistema && dono != sidAdministrador {
		return false
	}
	for _, a := range aces {
		if a.flags&aceHerancaPura != 0 || !concede(a.tipo) {
			continue
		}
		if a.sid != dono && a.sid != usuario && a.sid != sidSistema && a.sid != sidAdministrador {
			return false
		}
	}
	return true
}

// concede diz se o tipo de ACE dá acesso (os de negação e os de auditoria não dão).
func concede(tipo byte) bool {
	switch tipo {
	case 0, 5, 9, 11: // ACCESS_ALLOWED* (simples, de objeto e de callback)
		return true
	}
	return false
}
