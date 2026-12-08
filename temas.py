# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Tema visual do escritório: qual atlas de arte cada andar usa.

Um tema é uma pasta com atlas.json e atlas.png, na mesma forma de static/tema, e a instalação inteira escolhe da mesma
pasta (dados/temas). A escolha fica em dados/tema.json ({"tema": "<nome>"}), a do prédio, e em
dados/andares/<id>/tema.json, a de cada andar extra: sem escolha própria, ou com uma que não passa na validação, o andar
segue a do prédio; sem a do prédio, vale o tema padrão.

- O nome do tema é dado, não caminho: só [a-z0-9-]{1,32}, resolvido dentro de dados/temas.
- O atlas é dado, não código: o JSON e o PNG são validados antes de servir; tema inválido cai no padrão.
- Sem rede e sem registrar conteúdo de atlas: quem chama registra, no máximo, o resultado.
"""
import json
import os
import re
import struct
import threading

from acesso import gravar

NOME = re.compile(r"[a-z0-9-]{1,32}")
PECA = re.compile(r"[a-z0-9_]{1,40}")
VERSAO = re.compile(r"[0-9a-f]{6,32}")
PNG = b"\x89PNG\r\n\x1a\n"
JSON_MAX = 256 * 1024
PNG_MAX = 2 * 1024 * 1024
LADO_MAX = 4096
LICENCA_MAX = 200
QUADROS_MAX = 64
PADRAO = "padrao"


class TemaInvalido(Exception):
    """O tema pedido não existe ou não passou na validação."""


def _inteiro(valor):
    return isinstance(valor, int) and not isinstance(valor, bool)


class Temas:
    def __init__(self, dados, estatico, registrar=None, escolha=None, herdar=None):
        self.dados, self.estatico, self.registrar = dados, estatico, registrar
        self.escolha = escolha or os.path.join(dados, "tema.json")   # o arquivo de escolha desta instância
        self.herdar = herdar   # os temas do prédio: valem quando não há escolha própria (o andar segue o prédio)
        self.trava = threading.Lock()
        self._chave = self._png = None
        self._tema = None
        self._instante = None

    def ativo(self):
        """O tema em uso: nome, versao, sprites, quadros, licenca, padrao e estado."""
        with self.trava:
            return dict(self._carregar())

    def nomes(self):
        """Os temas que a instalação pode escolher: o padrão e os de dados/temas."""
        achados = []
        try:
            entradas = os.listdir(os.path.join(self.dados, "temas"))
        except OSError:
            entradas = []
        for entrada in sorted(entradas):
            pasta = os.path.join(self.dados, "temas", entrada)
            if entrada == PADRAO or not NOME.fullmatch(entrada) or not os.path.isdir(pasta):
                continue
            if all(os.path.isfile(os.path.join(pasta, arquivo)) for arquivo in ("atlas.json", "atlas.png")):
                achados.append(entrada)
        return [PADRAO, *achados]

    def escolher(self, nome):
        """Grava a escolha e devolve o nome que passou a valer; tema que o servidor não consegue servir é recusado, para
        ninguém ficar com uma escolha que não vale. None tira a escolha de quem herda: o andar volta a seguir o prédio."""
        if nome is None and self.herdar is not None:
            try:
                os.unlink(self.escolha)
            except FileNotFoundError:
                pass
            with self.trava:
                self._chave = None
            return self.ativo()["nome"]
        if not (isinstance(nome, str) and NOME.fullmatch(nome) and nome in self.nomes()):
            raise TemaInvalido("tema desconhecido")
        self._ler(nome)
        gravar(self.escolha, json.dumps({"tema": nome}).encode("utf-8"))   # atômico e 0600, como o resto de dados/
        with self.trava:
            self._chave = None
        return nome

    def listar(self):
        """Os temas que a instalação pode escolher: nome, licença, quantidade de peças, qual é o padrão e qual está
        ativo. Pasta com arquivo que não passa na validação não entra (o tema ativo já caiu no padrão)."""
        ativo = self.ativo()
        lista = []
        for nome in self.nomes():
            try:
                tema, _ = self._ler(nome)
            except TemaInvalido:
                continue
            lista.append({"nome": nome, "licenca": tema["licenca"], "pecas": len(tema["sprites"]),
                          "padrao": nome == PADRAO, "ativo": nome == ativo["nome"]})
        return lista

    def pecas(self):
        """Os nomes de sprite do tema ativo, para a planta pública."""
        return set(self.ativo()["sprites"])

    def atualizado(self):
        """O instante (em segundos) do arquivo mais novo do tema ativo, para o Last-Modified da resposta."""
        with self.trava:
            self._carregar()
            return int(self._instante / 10 ** 9) if self._instante else None

    def bytes_png(self):
        """O atlas.png do tema ativo; vazio se nem o padrão serve."""
        with self.trava:
            self._carregar()
            return self._png

    def _pasta(self, nome):
        return os.path.join(self.estatico, "tema") if nome == PADRAO else os.path.join(self.dados, "temas", nome)

    def _mtime(self, caminho):
        try:
            return os.stat(caminho).st_mtime_ns
        except OSError:
            return None

    def _escolha(self, caminho):
        """(nome pedido, havia escolha, a escolha era inválida)."""
        try:
            with open(caminho, encoding="utf-8") as arquivo:
                pedido = json.load(arquivo).get("tema")
        except (OSError, ValueError, AttributeError):
            return PADRAO, False, False
        if isinstance(pedido, str) and NOME.fullmatch(pedido):
            return pedido, True, False
        return PADRAO, True, True

    def _carregar(self):
        escolha = self.escolha
        pedido, havia, invalido = self._escolha(escolha)
        pastas = [self._pasta(pedido)] if pedido != PADRAO else []
        pastas.append(self._pasta(PADRAO))
        chave = [(escolha, self._mtime(escolha))]
        for pasta in pastas:
            for arquivo in ("atlas.json", "atlas.png"):
                caminho = os.path.join(pasta, arquivo)
                chave.append((caminho, self._mtime(caminho)))
        base = png_base = None
        if self.herdar is not None:   # o que o prédio escolheu também muda o que vale aqui
            with self.herdar.trava:
                base, png_base = dict(self.herdar._carregar()), self.herdar._png
                chave.extend(self.herdar._chave)
        chave = tuple(chave)
        if chave == self._chave and self._tema is not None:
            return self._tema
        estado, tema, png = "padrao", None, b""
        if invalido:
            estado = "invalido"
        elif havia or base is None:   # sem herança, a falta de escolha vale o padrão
            try:
                tema, png = self._ler(pedido)
                estado = "aplicado" if pedido != PADRAO else "padrao"
            except TemaInvalido:
                estado = "invalido"
        if tema is None and base is not None:   # sem escolha própria, ou uma que não vale: segue o prédio
            tema, png = {k: base[k] for k in ("nome", "versao", "sprites", "quadros", "licenca", "padrao")}, png_base
            estado = "invalido" if havia else "herdado"
        if tema is None:
            try:
                tema, png = self._ler(PADRAO)
            except TemaInvalido:
                tema = {"nome": PADRAO, "versao": "", "sprites": {}, "quadros": {}, "licenca": "", "padrao": True}
        tema["estado"] = estado
        self._chave, self._tema, self._png = chave, tema, png
        self._instante = max((m for _, m in chave if m is not None), default=None)
        if self.registrar:
            self.registrar("tema", estado)
        return tema

    def _ler(self, nome):
        pasta = self._pasta(nome)
        try:
            with open(os.path.join(pasta, "atlas.json"), "rb") as arquivo:
                bruto = arquivo.read(JSON_MAX + 1)
            with open(os.path.join(pasta, "atlas.png"), "rb") as arquivo:
                png = arquivo.read(PNG_MAX + 1)
        except OSError:
            raise TemaInvalido("tema sem atlas")
        if len(bruto) > JSON_MAX:
            raise TemaInvalido("atlas.json acima do teto")
        if len(png) > PNG_MAX or len(png) < 24 or not png.startswith(PNG) or png[12:16] != b"IHDR":
            raise TemaInvalido("atlas.png invalido")   # sem os 24 bytes do cabeçalho não há largura nem altura para ler
        largura, altura = struct.unpack(">II", png[16:24])
        if not (0 < largura <= LADO_MAX and 0 < altura <= LADO_MAX):
            raise TemaInvalido("atlas.png fora do teto de dimensoes")
        try:
            dados = json.loads(bruto.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise TemaInvalido("atlas.json ilegivel")
        if not isinstance(dados, dict):
            raise TemaInvalido("atlas.json fora do formato")
        versao, sprites, quadros = dados.get("versao"), dados.get("sprites"), dados.get("quadros")
        licenca = dados.get("licenca", "")
        if not (isinstance(versao, str) and VERSAO.fullmatch(versao)):
            raise TemaInvalido("versao fora do formato")
        if not isinstance(sprites, dict) or not isinstance(quadros, dict):
            raise TemaInvalido("sprites ou quadros fora do formato")
        for peca, caixa in sprites.items():
            if not (isinstance(peca, str) and PECA.fullmatch(peca)):
                raise TemaInvalido("nome de peca fora do formato")
            if not (isinstance(caixa, list) and len(caixa) == 4 and all(_inteiro(valor) for valor in caixa)):
                raise TemaInvalido("caixa fora do formato")
            x, y, largura_peca, altura_peca = caixa
            if min(caixa) < 0 or largura_peca <= 0 or altura_peca <= 0:
                raise TemaInvalido("caixa invalida")
            if x + largura_peca > largura or y + altura_peca > altura:
                raise TemaInvalido("caixa fora da imagem")
        for quadro, total in quadros.items():
            if not (isinstance(quadro, str) and PECA.fullmatch(quadro) and _inteiro(total) and 1 <= total <= QUADROS_MAX):
                raise TemaInvalido("quadro fora do formato")
        if not isinstance(licenca, str) or len(licenca) > LICENCA_MAX:
            raise TemaInvalido("licenca fora do formato")
        return {"nome": nome, "versao": versao, "sprites": sprites, "quadros": quadros,
                "licenca": licenca, "padrao": nome == PADRAO}, png
