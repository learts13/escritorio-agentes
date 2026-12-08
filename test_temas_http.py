# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""As rotas do tema por HTTP: o atlas público sem sessão (a tela de visita), o atlas de um andar extra só com sessão e
acesso, o tema ativo depois da troca, a lista e a escolha para quem administra o andar (o do prédio ou o do andar), o
400 de nome inválido, o 415 de quem não manda JSON, o 304 do cache e o andar voltando a seguir o prédio."""
import json
import os
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from types import SimpleNamespace

PASTA = tempfile.mkdtemp(prefix="escritorio-temas-")
os.environ["ESCRITORIO_DADOS"] = PASTA
os.environ["ESCRITORIO_TIMES"] = os.path.join(PASTA, "times.json")
with open(os.environ["ESCRITORIO_TIMES"], "w", encoding="utf-8") as _f:
    json.dump({"conversas": "ler"}, _f)
os.environ["AGENTES_ORG"] = "00000000-0000-4000-8000-000000000000"
import escritorio as e  # noqa: E402
from temas import PNG, Temas  # noqa: E402
from test_temas import png  # noqa: E402

ANDAR = "a1b2c3d4"   # o andar extra de teste (8 hex, como os de andares.py)


class Acesso:
    """O mínimo que as rotas de tema usam: sessão por token e papel por andar. Caio administra o prédio; dani administra
    o andar de teste (e só ele); ana é membro do prédio e do andar; bia é membro só do prédio."""
    def sessao(self, token):
        return {"ana": "ana", "bia": "bia", "caio": "caio", "dani": "dani"}.get(token)

    def sessao_ativa(self, token, geracao=None):
        return self.sessao(token), 1

    def papel(self, usuario, andar):
        if andar == ANDAR:
            return {"dani": "admin", "ana": "membro"}.get(usuario)
        if andar != "principal":
            return None
        return {"caio": "admin", "ana": "membro", "bia": "membro"}.get(usuario)


class PaginaTeste(e.Pagina):
    def _token(self):   # sem cookie: o token vem do cabeçalho de teste
        return self.headers.get("X-Teste-Token", "")


class Rotas(unittest.TestCase):
    def setUp(self):   # um servidor e uma pasta de dados por teste: a escolha de um teste não vaza para o outro
        self.base_anterior = e.BASE
        self.pasta = tempfile.mkdtemp(prefix="temas-http-")
        self.addCleanup(shutil.rmtree, self.pasta, ignore_errors=True)
        with open(os.path.join(e.ESTATICO, "tema", "atlas.json"), encoding="utf-8") as arquivo:
            self.padrao = json.load(arquivo)
        self.servidor = e.Servidor(("127.0.0.1", 0), PaginaTeste)
        self.servidor.acesso = Acesso()
        self.servidor.temas = Temas(self.pasta, e.ESTATICO)
        self.servidor.temas_andares = {}
        self.andar = SimpleNamespace(id=ANDAR, pasta=os.path.join(self.pasta, "andares", ANDAR))
        os.makedirs(self.andar.pasta)
        self.servidor.andares = {ANDAR: self.andar}
        self.base = e.BASE = "http://127.0.0.1:" + str(self.servidor.server_port)
        self.thread = threading.Thread(target=self.servidor.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.servidor.shutdown()
        self.servidor.server_close()
        self.thread.join()
        e.BASE = self.base_anterior

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(PASTA, ignore_errors=True)

    def pedir(self, rota, corpo=None, token="caio", cabecalhos=None, tipo="application/json"):
        dados = None if corpo is None else (corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode("utf-8"))
        req = urllib.request.Request(self.base + rota, data=dados,
                                     headers={"Content-Type": tipo, "Origin": self.base, "X-Teste-Token": token,
                                              **(cabecalhos or {})})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as x:
            return x.code, x.read(), dict(x.headers)

    def tema(self, nome, sprites, quadros=None, versao="abc123def456", licenca="arte de teste", png_bytes=None):
        pasta = os.path.join(self.pasta, "temas", nome)
        os.makedirs(pasta, exist_ok=True)
        with open(os.path.join(pasta, "atlas.json"), "w", encoding="utf-8") as arquivo:
            json.dump({"versao": versao, "sprites": sprites, "quadros": quadros or {}, "licenca": licenca}, arquivo)
        with open(os.path.join(pasta, "atlas.png"), "wb") as arquivo:
            arquivo.write(png_bytes if png_bytes is not None else png(64, 64))
        return pasta

    def test_atlas_publico_sem_sessao(self):
        """A tela de visita abre sem sessão: os dois caminhos respondem o tema ativo, com os cabeçalhos do estático."""
        st, corpo, cab = self.pedir("/tema/atlas.json", token="")
        self.assertEqual(st, 200)
        atlas = json.loads(corpo)
        self.assertEqual((atlas["versao"], atlas["sprites"], atlas["quadros"], atlas["licenca"]),
                         (self.padrao["versao"], self.padrao["sprites"], self.padrao["quadros"], self.padrao["licenca"]))
        self.assertEqual((cab["Content-Type"], cab["Cache-Control"]), ("application/json", "no-cache"))
        st, corpo, cab = self.pedir("/tema/atlas.png", token="")
        self.assertEqual(st, 200)
        self.assertTrue(corpo.startswith(PNG))
        self.assertEqual((cab["Content-Type"], cab["Cache-Control"]), ("image/png", "public, max-age=3600"))

    def test_escolher_grava_e_o_atlas_servido_muda(self):
        pasta = self.tema("verde", {"planta": [0, 0, 8, 8]}, quadros={"cafe": 6}, versao="111111111111")
        st, corpo, _ = self.pedir("/api/tema", {"tema": "verde"})
        self.assertEqual(st, 200)
        with open(os.path.join(self.pasta, "tema.json"), encoding="utf-8") as arquivo:
            self.assertEqual(json.load(arquivo), {"tema": "verde"})
        self.assertEqual([(t["nome"], t["ativo"], t["padrao"], t["pecas"], t["licenca"]) for t in json.loads(corpo)["temas"]],
                         [("padrao", False, True, len(self.padrao["sprites"]), self.padrao["licenca"]),
                          ("verde", True, False, 1, "arte de teste")])
        st, corpo, _ = self.pedir("/tema/atlas.json", token="")
        self.assertEqual(json.loads(corpo), {"versao": "111111111111", "sprites": {"planta": [0, 0, 8, 8]},
                                             "quadros": {"cafe": 6}, "licenca": "arte de teste"})
        with open(os.path.join(pasta, "atlas.png"), "rb") as arquivo:
            esperado = arquivo.read()
        st, corpo, _ = self.pedir("/tema/atlas.png", token="")
        self.assertEqual((st, corpo), (200, esperado))

    def test_lista_e_escolha_so_para_quem_administra_o_predio(self):
        self.assertEqual(self.pedir("/api/temas", token="")[0], 401)   # a visita
        self.assertEqual(self.pedir("/api/temas", token="ana")[0], 403)   # membro
        self.assertEqual(self.pedir("/api/temas")[0], 200)   # admin do prédio
        self.assertEqual(self.pedir("/api/tema", {"tema": "padrao"}, token="")[0], 401)
        self.assertEqual(self.pedir("/api/tema", {"tema": "padrao"}, token="ana")[0], 403)
        self.assertFalse(os.path.exists(os.path.join(self.pasta, "tema.json")))   # quem não administra não grava

    def test_nome_invalido_nao_grava(self):
        self.tema("verde", {"planta": [0, 0, 8, 8]})
        for nome in ("azul", "../x", "Verde", "", 3, None):
            with self.subTest(nome=nome):
                st, corpo, _ = self.pedir("/api/tema", {"tema": nome})
                self.assertEqual((st, json.loads(corpo)["erro"]), (400, "tema"))
        self.assertFalse(os.path.exists(os.path.join(self.pasta, "tema.json")))

    def test_tema_com_atlas_invalido_nao_entra_na_lista_nem_e_aplicado(self):
        self.tema("quebrado", {"planta": [0, 0, 8, 8]}, png_bytes=b"GIF89a" + b"\x00" * 40)
        st, corpo, _ = self.pedir("/api/temas")
        self.assertEqual([t["nome"] for t in json.loads(corpo)["temas"]], ["padrao"])
        self.assertEqual(self.pedir("/api/tema", {"tema": "quebrado"})[0], 400)
        self.assertFalse(os.path.exists(os.path.join(self.pasta, "tema.json")))

    def test_pedido_condicional_e_origem(self):
        st, _, cab = self.pedir("/tema/atlas.png", token="")
        self.assertEqual(st, 200)
        st, corpo, _ = self.pedir("/tema/atlas.png", token="", cabecalhos={"If-None-Match": cab["ETag"]})
        self.assertEqual((st, corpo), (304, b""))
        self.tema("verde", {"planta": [0, 0, 8, 8]})
        self.assertEqual(self.pedir("/api/tema", {"tema": "verde"})[0], 200)
        st, corpo, _ = self.pedir("/tema/atlas.png", token="", cabecalhos={"If-None-Match": cab["ETag"]})
        self.assertEqual(st, 200)   # a arte mudou: o validador antigo não vale
        self.assertNotEqual(corpo, b"")
        # de outro site, ou sem JSON, a escolha não vale
        self.assertEqual(self.pedir("/api/tema", {"tema": "padrao"}, cabecalhos={"Origin": "https://outro.exemplo"})[0], 403)
        st, corpo, _ = self.pedir("/api/tema", b"tema=padrao", tipo="text/plain")
        self.assertEqual((st, json.loads(corpo)["erro"]), (415, "formato"))

    def test_atlas_do_andar_exige_sessao_e_acesso(self):
        """O atlas de um andar extra, como o logo dele: sem sessão ou sem acesso ao andar, o 404 de andar que não existe."""
        self.tema("verde", {"planta": [0, 0, 8, 8]}, versao="111111111111")
        self.assertEqual(self.pedir("/api/tema", {"tema": "verde"})[0], 200)   # o prédio escolheu; o andar ainda herda
        self.assertEqual(self.pedir("/tema/atlas.json?andar=" + ANDAR, token="")[0], 404)
        self.assertEqual(self.pedir("/tema/atlas.json?andar=" + ANDAR, token="bia")[0], 404)
        st, corpo, _ = self.pedir("/tema/atlas.json?andar=" + ANDAR, token="ana")   # membro do andar
        self.assertEqual((st, json.loads(corpo)["versao"]), (200, "111111111111"))
        st, _, cab = self.pedir("/tema/atlas.png?andar=" + ANDAR, token="dani")
        self.assertEqual((st, cab["Cache-Control"]), (200, "private, max-age=3600"))
        st, _, cab = self.pedir("/tema/atlas.json?andar=" + ANDAR, token="dani")
        self.assertEqual((st, cab["Cache-Control"]), (200, "private, no-cache"))   # o JSON do andar também não vai para cache compartilhado
        st, _, cab = self.pedir("/tema/atlas.json", token="")   # sem ?andar=: o do prédio, público, como sempre
        self.assertEqual((st, cab["Cache-Control"]), (200, "no-cache"))

    def test_admin_do_andar_escolhe_o_tema_do_andar(self):
        self.tema("verde", {"planta": [0, 0, 8, 8]}, versao="111111111111")
        self.tema("azul", {"flor": [0, 0, 8, 8]}, versao="222222222222")
        st, corpo, _ = self.pedir("/api/tema?andar=" + ANDAR, {"tema": "azul"}, token="dani")
        self.assertEqual((st, json.loads(corpo)["estado"]), (200, "aplicado"))
        self.assertTrue(os.path.isfile(os.path.join(self.andar.pasta, "tema.json")))
        self.assertFalse(os.path.exists(os.path.join(self.pasta, "tema.json")))   # o prédio não foi mexido
        st, corpo, _ = self.pedir("/tema/atlas.json?andar=" + ANDAR, token="dani")
        self.assertEqual(json.loads(corpo)["versao"], "222222222222")
        st, corpo, _ = self.pedir("/tema/atlas.json", token="")
        self.assertEqual(json.loads(corpo)["versao"], self.padrao["versao"])   # a visita segue no tema do prédio
        st, corpo, _ = self.pedir("/api/temas?andar=" + ANDAR, token="dani")
        self.assertEqual([(t["nome"], t["ativo"]) for t in json.loads(corpo)["temas"]],
                         [("padrao", False), ("azul", True), ("verde", False)])

    def test_quem_nao_administra_o_andar_nao_escolhe(self):
        self.tema("verde", {"planta": [0, 0, 8, 8]})
        self.assertEqual(self.pedir("/api/temas?andar=" + ANDAR, token="ana")[0], 403)   # membro do andar
        self.assertEqual(self.pedir("/api/temas?andar=" + ANDAR, token="bia")[0], 404)   # sem acesso ao andar
        self.assertEqual(self.pedir("/api/tema?andar=" + ANDAR, {"tema": "verde"}, token="ana")[0], 403)
        self.assertEqual(self.pedir("/api/tema?andar=" + ANDAR, {"tema": "verde"}, token="bia")[0], 404)
        self.assertEqual(self.pedir("/api/tema?andar=" + ANDAR, {"tema": "verde"}, token="")[0], 401)
        self.assertFalse(os.path.exists(os.path.join(self.andar.pasta, "tema.json")))
        self.assertEqual(self.pedir("/api/tema?andar=" + ANDAR, {"tema": "verde"}, token="caio")[0], 200)   # o admin do prédio, em qualquer andar
        self.assertEqual(self.pedir("/api/tema", {"tema": "verde"}, token="dani")[0], 200)   # sem ?andar=, o andar de dani
        self.assertTrue(os.path.isfile(os.path.join(self.andar.pasta, "tema.json")))
        self.assertEqual(self.pedir("/api/tema?andar=principal", {"tema": "padrao"}, token="dani")[0], 404)   # o prédio é do admin do prédio

    def test_seguir_o_predio(self):
        self.tema("verde", {"planta": [0, 0, 8, 8]}, versao="111111111111")
        self.tema("azul", {"flor": [0, 0, 8, 8]}, versao="222222222222")
        self.assertEqual(self.pedir("/api/tema", {"tema": "verde"})[0], 200)
        self.assertEqual(self.pedir("/api/tema?andar=" + ANDAR, {"tema": "azul"}, token="dani")[0], 200)
        st, corpo, _ = self.pedir("/api/tema?andar=" + ANDAR, {"tema": None}, token="dani")
        self.assertEqual((st, json.loads(corpo)["estado"]), (200, "herdado"))
        self.assertFalse(os.path.exists(os.path.join(self.andar.pasta, "tema.json")))
        st, corpo, _ = self.pedir("/tema/atlas.json?andar=" + ANDAR, token="dani")
        self.assertEqual(json.loads(corpo)["versao"], "111111111111")   # o do prédio
        st, corpo, _ = self.pedir("/api/tema", {"tema": None})   # o prédio sempre tem escolha
        self.assertEqual((st, json.loads(corpo)["erro"]), (400, "tema"))

    def test_png_truncado_nao_derruba_as_rotas_publicas(self):
        """Um atlas.png truncado na biblioteca é um tema inválido, não uma exceção: as rotas públicas seguem no padrão."""
        self.tema("curto", {"planta": [0, 0, 8, 8]}, png_bytes=PNG + b"\x00\x00\x00\x0d" + b"IHDR" + b"\x00\x00\x00\x01")
        st, corpo, _ = self.pedir("/tema/atlas.json", token="")
        self.assertEqual((st, json.loads(corpo)["versao"]), (200, self.padrao["versao"]))
        st, corpo, _ = self.pedir("/tema/atlas.png", token="")
        self.assertEqual((st, corpo[:8]), (200, PNG))
        st, corpo, _ = self.pedir("/api/temas")
        self.assertEqual([t["nome"] for t in json.loads(corpo)["temas"]], ["padrao"])
        st, corpo, _ = self.pedir("/api/tema", {"tema": "curto"})
        self.assertEqual((st, json.loads(corpo)["erro"]), (400, "tema"))


if __name__ == "__main__":
    unittest.main()
