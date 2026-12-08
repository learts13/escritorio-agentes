# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""O tema ativo: escolha, validação e fallback para o tema padrão."""
import json
import os
import shutil
import struct
import tempfile
import unittest
import zlib

from temas import PNG, PNG_MAX, PADRAO, TemaInvalido, Temas


def png(largura, altura):
    """Um PNG RGBA válido, do tamanho pedido, feito só com a biblioteca padrão."""
    def pedaco(tipo, dados):
        return struct.pack(">I", len(dados)) + tipo + dados + struct.pack(">I", zlib.crc32(tipo + dados) & 0xFFFFFFFF)
    cabecalho = struct.pack(">IIBBBBB", largura, altura, 8, 6, 0, 0, 0)
    linha = b"\x00" + b"\x00\x00\x00\x00" * largura
    return PNG + pedaco(b"IHDR", cabecalho) + pedaco(b"IDAT", zlib.compress(linha * altura)) + pedaco(b"IEND", b"")


class Base(unittest.TestCase):
    def setUp(self):
        raiz = tempfile.TemporaryDirectory()
        self.addCleanup(raiz.cleanup)
        self.dados = os.path.join(raiz.name, "dados")
        self.estatico = os.path.join(raiz.name, "static")
        os.makedirs(self.dados)
        self.eventos = []
        self.temas = Temas(self.dados, self.estatico, registrar=lambda evento, resultado: self.eventos.append((evento, resultado)))

    def tema(self, nome, sprites=None, quadros=None, versao="abc123def456", licenca="arte propria",
             png_bytes=None, json_bytes=None):
        pasta = os.path.join(self.estatico, "tema") if nome == PADRAO else os.path.join(self.dados, "temas", nome)
        os.makedirs(pasta, exist_ok=True)
        if json_bytes is None:
            json_bytes = json.dumps({"versao": versao, "sprites": sprites if sprites is not None else {"mesa": [0, 0, 16, 16]},
                                     "quadros": quadros if quadros is not None else {}, "licenca": licenca}).encode("utf-8")
        with open(os.path.join(pasta, "atlas.json"), "wb") as arquivo:
            arquivo.write(json_bytes)
        with open(os.path.join(pasta, "atlas.png"), "wb") as arquivo:
            arquivo.write(png_bytes if png_bytes is not None else png(64, 64))
        return pasta

    def escolher(self, nome):
        with open(os.path.join(self.dados, "tema.json"), "w", encoding="utf-8") as arquivo:
            json.dump({"tema": nome}, arquivo)


class Padrao(Base):
    def test_sem_escolha_usa_o_tema_padrao(self):
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16], "cadeira": [16, 0, 16, 16]})
        ativo = self.temas.ativo()
        self.assertEqual((ativo["nome"], ativo["padrao"], ativo["estado"]), (PADRAO, True, "padrao"))
        self.assertEqual(set(ativo["sprites"]), {"mesa", "cadeira"})
        self.assertTrue(self.temas.bytes_png().startswith(PNG))
        self.assertEqual(self.eventos, [("tema", "padrao")])

    def test_o_tema_do_repositorio_passa_na_validacao(self):
        raiz = os.path.dirname(os.path.abspath(__file__))
        temas = Temas(tempfile.mkdtemp(), os.path.join(raiz, "static"))
        ativo = temas.ativo()
        self.assertEqual(ativo["estado"], "padrao")
        self.assertGreater(len(ativo["sprites"]), 100)
        self.assertTrue(temas.bytes_png().startswith(PNG))


class Escolha(Base):
    def test_tema_valido_e_aplicado(self):
        self.tema(PADRAO)
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]}, quadros={"cafe": 6}, versao="0f2af82f28a8")
        self.escolher("verde")
        ativo = self.temas.ativo()
        self.assertEqual((ativo["nome"], ativo["padrao"], ativo["estado"]), ("verde", False, "aplicado"))
        self.assertEqual(ativo["quadros"], {"cafe": 6})
        self.assertEqual(self.temas.pecas(), {"planta"})
        self.assertEqual(self.temas.nomes(), [PADRAO, "verde"])

    def test_nome_desconhecido_cai_no_padrao(self):
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16]})
        self.escolher("verde")
        ativo = self.temas.ativo()
        self.assertEqual((ativo["nome"], ativo["estado"]), (PADRAO, "invalido"))
        self.assertEqual(set(ativo["sprites"]), {"mesa"})

    def test_nome_com_barra_ou_ponto_ponto_nao_vira_caminho(self):
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16]})
        for nome in ("../../etc", "..", "verde/../..", "Verde", "a" * 33, "x y"):
            with self.subTest(nome=nome):
                self.escolher(nome)
                ativo = self.temas.ativo()
                self.assertEqual((ativo["nome"], ativo["estado"]), (PADRAO, "invalido"))
                self.assertEqual(set(ativo["sprites"]), {"mesa"})

    def test_escolher_grava_e_aplica(self):
        self.tema(PADRAO)
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.assertEqual(self.temas.escolher("verde"), "verde")
        with open(os.path.join(self.dados, "tema.json"), encoding="utf-8") as arquivo:
            self.assertEqual(json.load(arquivo), {"tema": "verde"})
        self.assertEqual(self.temas.ativo()["nome"], "verde")
        self.assertEqual(self.temas.escolher(PADRAO), PADRAO)
        self.assertEqual(self.temas.ativo()["estado"], "padrao")

    def test_escolher_recusa_nome_desconhecido(self):
        self.tema(PADRAO)
        for nome in ("azul", "../x", "", None, 3):
            with self.subTest(nome=nome):
                with self.assertRaises(TemaInvalido):
                    self.temas.escolher(nome)
        self.assertFalse(os.path.exists(os.path.join(self.dados, "tema.json")))

    def test_escolher_recusa_atlas_invalido_sem_gravar(self):
        self.tema(PADRAO)
        self.tema("quebrado", png_bytes=b"GIF89a" + b"\x00" * 40)   # tem os dois arquivos, mas não passa na validação
        self.assertIn("quebrado", self.temas.nomes())
        with self.assertRaises(TemaInvalido):
            self.temas.escolher("quebrado")
        self.assertFalse(os.path.exists(os.path.join(self.dados, "tema.json")))

    def test_troca_de_tema_sem_reiniciar(self):
        self.tema(PADRAO)
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.tema("azul", sprites={"flor": [0, 0, 8, 8]})
        self.temas.escolher("verde")
        self.assertEqual(self.temas.ativo()["nome"], "verde")
        self.temas.escolher("azul")
        self.assertEqual(self.temas.pecas(), {"flor"})


class Listagem(Base):
    """A lista da tela (Personalizar > Tema do escritório) e o instante do tema ativo."""

    def test_listar_traz_licenca_pecas_e_qual_esta_ativo(self):
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16], "cadeira": [16, 0, 16, 16]})
        self.tema("verde", sprites={"planta": [0, 0, 8, 8], "vaso": [8, 0, 8, 8]}, licenca="arte da empresa")
        self.tema("azul", sprites={"flor": [0, 0, 8, 8]}, licenca="")
        self.tema("quebrado", png_bytes=b"GIF89a" + b"\x00" * 40)   # tem os dois arquivos, mas não passa na validação
        self.assertEqual(self.temas.listar(), [
            {"nome": PADRAO, "licenca": "arte propria", "pecas": 2, "padrao": True, "ativo": True},
            {"nome": "azul", "licenca": "", "pecas": 1, "padrao": False, "ativo": False},
            {"nome": "verde", "licenca": "arte da empresa", "pecas": 2, "padrao": False, "ativo": False},
        ])
        self.temas.escolher("verde")
        self.assertEqual([(t["nome"], t["ativo"]) for t in self.temas.listar()],
                         [(PADRAO, False), ("azul", False), ("verde", True)])

    def test_escolha_que_nao_vale_lista_o_padrao_como_ativo(self):
        self.tema(PADRAO)
        self.escolher("verde")   # nome que não existe: a instalação caiu no padrão
        self.assertEqual([(t["nome"], t["ativo"]) for t in self.temas.listar()], [(PADRAO, True)])

    def test_pasta_com_o_nome_do_padrao_nao_vira_tema_proprio(self):
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16]})
        pasta = os.path.join(self.dados, "temas", PADRAO)
        os.makedirs(pasta)
        for arquivo in ("atlas.json", "atlas.png"):
            shutil.copy(os.path.join(self.estatico, "tema", arquivo), os.path.join(pasta, arquivo))
        self.assertEqual(self.temas.nomes(), [PADRAO])
        self.assertEqual([t["nome"] for t in self.temas.listar()], [PADRAO])
        self.assertEqual(self.temas.pecas(), {"mesa"})   # o padrão é o de static/tema, não o da pasta de dados

    def test_atualizado_e_o_arquivo_mais_novo_do_tema_ativo(self):
        self.tema(PADRAO)
        self.tema("verde")
        self.escolher("verde")
        escolha = os.path.join(self.dados, "tema.json")
        for pasta in (os.path.join(self.estatico, "tema"), os.path.join(self.dados, "temas", "verde")):
            for arquivo in ("atlas.json", "atlas.png"):
                os.utime(os.path.join(pasta, arquivo), (1000, 1000))
        os.utime(escolha, (2000, 2000))
        self.assertEqual(self.temas.atualizado(), 2000)   # o arquivo mais novo é a escolha
        os.utime(escolha, (1000, 1000))
        self.assertEqual(self.temas.atualizado(), 1000)   # agora é o atlas do tema
        vazio = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, vazio, ignore_errors=True)
        self.assertIsNone(Temas(vazio, os.path.join(vazio, "static")).atualizado())   # nada para servir


class Andar(Base):
    """Um andar extra: a escolha dele em dados/andares/<id>/tema.json; sem ela, herda a do prédio."""
    def setUp(self):
        super().setUp()
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16]})
        self.pasta_andar = os.path.join(self.dados, "andares", "a1b2c3d4")
        os.makedirs(self.pasta_andar)
        self.andar = Temas(self.dados, self.estatico, escolha=os.path.join(self.pasta_andar, "tema.json"), herdar=self.temas)

    def escolher_no_andar(self, nome):
        with open(os.path.join(self.pasta_andar, "tema.json"), "w", encoding="utf-8") as arquivo:
            json.dump({"tema": nome}, arquivo)

    def test_sem_escolha_herda_o_tema_do_predio(self):
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.temas.escolher("verde")
        ativo = self.andar.ativo()
        self.assertEqual((ativo["nome"], ativo["estado"]), ("verde", "herdado"))
        self.assertEqual(self.andar.pecas(), {"planta"})
        self.assertEqual(self.andar.bytes_png(), self.temas.bytes_png())
        self.assertEqual([(t["nome"], t["ativo"]) for t in self.andar.listar()], [(PADRAO, False), ("verde", True)])

    def test_sem_escolha_no_predio_usa_o_padrao(self):
        self.assertEqual((self.andar.ativo()["nome"], self.andar.ativo()["estado"]), (PADRAO, "herdado"))
        self.assertEqual(self.andar.pecas(), {"mesa"})

    def test_escolha_propria_vale_no_andar_sem_mexer_no_predio(self):
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.tema("azul", sprites={"flor": [0, 0, 8, 8]})
        self.temas.escolher("verde")
        self.assertEqual(self.andar.escolher("azul"), "azul")
        self.assertEqual((self.andar.ativo()["nome"], self.andar.ativo()["estado"]), ("azul", "aplicado"))
        self.assertEqual(self.andar.pecas(), {"flor"})
        self.assertEqual(self.temas.ativo()["nome"], "verde")
        with open(os.path.join(self.pasta_andar, "tema.json"), encoding="utf-8") as arquivo:
            self.assertEqual(json.load(arquivo), {"tema": "azul"})

    def test_escolher_o_padrao_no_andar_nao_herda(self):
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.temas.escolher("verde")
        self.assertEqual(self.andar.escolher(PADRAO), PADRAO)
        self.assertEqual((self.andar.ativo()["nome"], self.andar.ativo()["estado"]), (PADRAO, "padrao"))
        self.assertEqual(self.andar.pecas(), {"mesa"})

    def test_escolha_propria_invalida_segue_o_predio(self):
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.tema("quebrado", png_bytes=b"GIF89a" + b"\x00" * 40)
        self.temas.escolher("verde")
        for nome in ("azul", "quebrado", "../x"):
            with self.subTest(nome=nome):
                self.escolher_no_andar(nome)
                self.assertEqual((self.andar.ativo()["nome"], self.andar.ativo()["estado"]), ("verde", "invalido"))

    def test_escolher_none_apaga_a_escolha_e_volta_a_herdar(self):
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.tema("azul", sprites={"flor": [0, 0, 8, 8]})
        self.temas.escolher("verde")
        self.andar.escolher("azul")
        self.assertEqual(self.andar.escolher(None), "verde")   # o nome que passou a valer
        self.assertEqual((self.andar.ativo()["nome"], self.andar.ativo()["estado"]), ("verde", "herdado"))
        self.assertFalse(os.path.exists(os.path.join(self.pasta_andar, "tema.json")))
        self.assertEqual(self.andar.escolher(None), "verde")   # sem arquivo, nada a apagar

    def test_escolher_none_no_predio_e_recusado(self):
        with self.assertRaises(TemaInvalido):
            self.temas.escolher(None)
        self.assertFalse(os.path.exists(os.path.join(self.dados, "tema.json")))

    def test_troca_do_predio_vale_na_hora_em_quem_herda(self):
        self.tema("verde", sprites={"planta": [0, 0, 8, 8]})
        self.tema("azul", sprites={"flor": [0, 0, 8, 8]})
        self.temas.escolher("verde")
        self.assertEqual(self.andar.ativo()["nome"], "verde")
        self.temas.escolher("azul")
        self.assertEqual((self.andar.ativo()["nome"], self.andar.ativo()["estado"]), ("azul", "herdado"))
        self.assertEqual(self.andar.pecas(), {"flor"})


class Validacao(Base):
    def setUp(self):
        super().setUp()
        self.tema(PADRAO, sprites={"mesa": [0, 0, 16, 16]})
        self.escolher("verde")

    def test_json_sem_sprites_cai_no_padrao(self):
        self.tema("verde", json_bytes=json.dumps({"versao": "abc123def456", "quadros": {}}).encode("utf-8"))
        self.assertEqual((self.temas.ativo()["nome"], self.temas.ativo()["estado"]), (PADRAO, "invalido"))

    def test_json_ilegivel_cai_no_padrao(self):
        self.tema("verde", json_bytes=b"{nao e json")
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_caixa_fora_da_imagem_cai_no_padrao(self):
        self.tema("verde", sprites={"planta": [60, 60, 16, 16]}, png_bytes=png(64, 64))
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_caixa_com_booleano_cai_no_padrao(self):
        self.tema("verde", sprites={"planta": [True, 0, 8, 8]})
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_nome_de_peca_fora_do_formato_cai_no_padrao(self):
        self.tema("verde", sprites={"planta|segredo": [0, 0, 8, 8]})
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_quadro_fora_do_formato_cai_no_padrao(self):
        self.tema("verde", quadros={"cafe": 0})
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_versao_fora_do_formato_cai_no_padrao(self):
        self.tema("verde", versao="v1")
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_licenca_longa_cai_no_padrao(self):
        self.tema("verde", licenca="a" * 201)
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_arquivo_que_nao_e_png_cai_no_padrao(self):
        self.tema("verde", png_bytes=b"GIF89a" + b"\x00" * 40)
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_png_acima_do_teto_cai_no_padrao(self):
        self.tema("verde", png_bytes=PNG + b"\x00" * (PNG_MAX + 1))
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_png_acima_das_dimensoes_cai_no_padrao(self):
        self.tema("verde", png_bytes=png(5000, 10))
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_json_acima_do_teto_cai_no_padrao(self):
        self.tema("verde", json_bytes=b'{"versao": "abc123def456", "sprites": {}, "quadros": {}, "licenca": "' + b"a" * (256 * 1024) + b'"}')
        self.assertEqual(self.temas.ativo()["nome"], PADRAO)

    def test_padrao_invalido_nao_quebra(self):
        self.tema(PADRAO, png_bytes=b"nao e png")
        ativo = self.temas.ativo()
        self.assertEqual((ativo["nome"], ativo["estado"], ativo["sprites"]), (PADRAO, "invalido", {}))
        self.assertEqual(self.temas.bytes_png(), b"")

    def test_png_truncado_no_cabecalho_cai_no_padrao(self):
        # assinatura e IHDR presentes, sem os 8 bytes de largura e altura: é um tema inválido, não uma exceção
        for resto in (b"", b"\x00", b"\x00" * 6, b"\x00" * 7):
            with self.subTest(resto=resto):
                self.tema("verde", png_bytes=PNG + b"\x00\x00\x00\x0d" + b"IHDR" + resto)
                self.assertEqual((self.temas.ativo()["nome"], self.temas.ativo()["estado"]), (PADRAO, "invalido"))
                self.assertEqual([t["nome"] for t in self.temas.listar()], [PADRAO])
                with self.assertRaises(TemaInvalido):
                    self.temas.escolher("verde")


if __name__ == "__main__":
    unittest.main()
