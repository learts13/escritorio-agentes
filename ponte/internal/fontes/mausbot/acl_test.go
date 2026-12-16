package mausbot

import (
	"encoding/binary"
	"testing"
)

// ACLs sintéticas: o parser é Go puro, então o caminho de decisão roda no Linux. O acl_windows.go só
// entrega o SECURITY_DESCRIPTOR e o SID do processo.

func sidBytes(autoridade uint64, subs ...uint32) []byte {
	b := make([]byte, 8+4*len(subs))
	b[0], b[1] = 1, byte(len(subs))
	for i := 0; i < 6; i++ {
		b[2+i] = byte(autoridade >> (8 * (5 - i)))
	}
	for i, s := range subs {
		binary.LittleEndian.PutUint32(b[8+4*i:], s)
	}
	return b
}

func aceSimples(tipo, flags byte, sid []byte) []byte {
	a := make([]byte, 8+len(sid))
	a[0], a[1] = tipo, flags
	binary.LittleEndian.PutUint16(a[2:], uint16(len(a)))
	binary.LittleEndian.PutUint32(a[4:], 0x1F01FF)
	copy(a[8:], sid)
	return a
}

func aceObjeto(tipo byte, flagsObjeto uint32, sid []byte) []byte {
	tam := 12 + len(sid)
	if flagsObjeto&1 != 0 {
		tam += 16
	}
	if flagsObjeto&2 != 0 {
		tam += 16
	}
	a := make([]byte, tam)
	a[0] = tipo
	binary.LittleEndian.PutUint16(a[2:], uint16(tam))
	binary.LittleEndian.PutUint32(a[4:], 0x1F01FF)
	binary.LittleEndian.PutUint32(a[8:], flagsObjeto)
	pos := 12
	if flagsObjeto&1 != 0 {
		pos += 16
	}
	if flagsObjeto&2 != 0 {
		pos += 16
	}
	copy(a[pos:], sid)
	return a
}

func aclBin(aces ...[]byte) []byte {
	tam := 8
	for _, a := range aces {
		tam += len(a)
	}
	acl := make([]byte, tam)
	acl[0] = 2
	binary.LittleEndian.PutUint16(acl[2:], uint16(tam))
	binary.LittleEndian.PutUint16(acl[4:], uint16(len(aces)))
	pos := 8
	for _, a := range aces {
		copy(acl[pos:], a)
		pos += len(a)
	}
	return acl
}

func descritor(dono []byte, present bool, aces ...[]byte) []byte {
	acl := aclBin(aces...)
	offDono := 20
	offDacl := offDono + len(dono)
	sd := make([]byte, offDacl+len(acl))
	sd[0] = 1
	controle := uint16(seSelfRelativo)
	if present {
		controle |= seDaclPresent
	}
	binary.LittleEndian.PutUint16(sd[2:], controle)
	binary.LittleEndian.PutUint32(sd[4:], uint32(offDono))
	binary.LittleEndian.PutUint32(sd[16:], uint32(offDacl))
	copy(sd[offDono:], dono)
	copy(sd[offDacl:], acl)
	return sd
}

func TestAclPrivadaNoLinux(t *testing.T) {
	usuario := sidBytes(5, 21, 1, 2, 3) // S-1-5-21-1-2-3
	sistema := sidBytes(5, 18)
	admins := sidBytes(5, 32, 544)
	todos := sidBytes(1) // S-1-1 (Everyone)

	casos := []struct {
		nome   string
		sd     []byte
		querOk bool
	}{
		{"só dono, SYSTEM e Administrators", descritor(usuario, true,
			aceSimples(0, 0, usuario), aceSimples(0, 0, sistema), aceSimples(0, 0, admins)), true},
		{"Everyone: aberta", descritor(usuario, true, aceSimples(0, 0, todos)), false},
		{"DACL nula: aberta", descritor(usuario, false), false},
		{"negação não conta", descritor(usuario, true, aceSimples(0, 0, usuario), aceSimples(1, 0, todos)), true},
		{"ACL de herança pura é ignorada", descritor(usuario, true,
			aceSimples(0, 0, usuario), aceSimples(0, aceHerancaPura, todos)), true},
		{"ACE de objeto: Everyone", descritor(usuario, true, aceObjeto(5, 0, todos)), false},
		{"ACE de objeto: dono", descritor(usuario, true, aceObjeto(5, 3, usuario)), true},
		{"dono fora da regra", descritor(sidBytes(5, 21, 9, 9, 9), true,
			aceSimples(0, 0, sidBytes(5, 21, 9, 9, 9))), false},
		{"truncado", []byte{1, 0, 0x04, 0x80}, false},
	}
	for _, c := range casos {
		if got := descriptorPrivado(c.sd, "S-1-5-21-1-2-3"); got != c.querOk {
			t.Errorf("%s: %v", c.nome, got)
		}
	}
}
