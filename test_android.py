# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""O app Android (TWA): o /.well-known/assetlinks.json, o manifesto completo com as capturas e as páginas públicas que a
Play exige (política de privacidade e exclusão de conta). Servidor de verdade, sem sessão."""
import json
import os
import shutil
import struct
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

import escritorio as e
from acesso import Acesso

RAIZ = os.path.dirname(os.path.abspath(__file__))
UPLOAD = ":".join(["AB"] * 32)
PLAY = ":".join(["0f"] * 32)


def tamanho_png(caminho):
    with open(caminho, "rb") as f:
        cabeca = f.read(24)
    assert cabeca[:8] == b"\x89PNG\r\n\x1a\n", caminho
    return struct.unpack(">II", cabeca[16:24])


class Impressoes(unittest.TestCase):
    def test_aceita_as_duas_e_ignora_o_resto(self):
        bruto = f" {UPLOAD} , {PLAY},{UPLOAD}, AB:CD, ;rm -rf, {'AB' * 32}"
        self.assertEqual(e.impressoes_android(bruto), [UPLOAD, PLAY.upper()])
        self.assertEqual(e.impressoes_android(""), [])
        self.assertEqual(e.impressoes_android(None), [])

    def test_corpo_do_assetlinks(self):
        corpo = json.loads(e.assetlinks("br.com.devmaniacs.firmopolis", [UPLOAD, PLAY.upper()]))
        self.assertEqual(corpo, [{"relation": ["delegate_permission/common.handle_all_urls"],
                                  "target": {"namespace": "android_app", "package_name": "br.com.devmaniacs.firmopolis",
                                             "sha256_cert_fingerprints": [UPLOAD, PLAY.upper()]}}])
        self.assertIsNone(e.assetlinks("br.com.devmaniacs.firmopolis", []))
        self.assertIsNone(e.assetlinks("Pacote Ruim", [UPLOAD]))
        self.assertEqual(e.ANDROID_PACOTE, "br.com.devmaniacs.firmopolis")


class Rotas(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dados = tempfile.mkdtemp(prefix="android-http-")
        cls.srv = e.Servidor(("127.0.0.1", 0), e.Pagina)
        cls.srv.leitor = cls.srv.cred = None
        cls.srv.acesso = Acesso(os.path.join(cls.dados, "contas"))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = "http://127.0.0.1:%d" % cls.srv.server_address[1]
        cls.antes = e.ASSETLINKS

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        e.ASSETLINKS = cls.antes
        shutil.rmtree(cls.dados, ignore_errors=True)

    def req(self, rota):
        class SemRedirecionar(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        try:
            with urllib.request.build_opener(SemRedirecionar).open(self.base + rota) as r:
                return r.status, r.read(), r.headers
        except urllib.error.HTTPError as x:
            return x.code, x.read(), x.headers

    def test_assetlinks_sem_login(self):
        e.ASSETLINKS = None
        self.assertEqual(self.req("/.well-known/assetlinks.json")[0], 404)   # sem impressão configurada
        e.ASSETLINKS = e.assetlinks(e.ANDROID_PACOTE, [UPLOAD, PLAY.upper()])
        st, corpo, h = self.req("/.well-known/assetlinks.json")
        self.assertEqual((st, h["Content-Type"]), (200, "application/json"))
        self.assertEqual(json.loads(corpo)[0]["target"]["sha256_cert_fingerprints"], [UPLOAD, PLAY.upper()])
        self.assertEqual(self.req("/.well-known/outro.json")[0], 302)   # fora da rota, o de sempre: vai para o login

    def test_paginas_legais_publicas(self):
        for rota, trecho in (("/privacidade", b"Privacy policy"), ("/excluir-conta", b"Delete your account")):
            st, corpo, h = self.req(rota)
            self.assertEqual((st, h["Content-Type"]), (200, "text/html; charset=utf-8"), rota)
            self.assertIn(trecho, corpo)
            self.assertIn(b"contato@devmaniacs.com.br", corpo)
            self.assertIn("script-src 'self'", h["Content-Security-Policy"])
            self.assertIn(b'<script src="/ponte_publico.js"></script>', corpo)
            self.assertNotIn(b"<script", corpo.replace(b'<script src="/ponte_publico.js"></script>', b""))   # sem nenhum outro script além da limpeza da ponte
        for nome in ("legal.css", "captura-estreita.png", "captura-larga.png"):
            self.assertEqual(self.req("/" + nome)[0], 200, nome)

    def test_twa_conserva_rotas_publicas_com_a_tela_de_bloqueio(self):
        st, _, h = self.req("/desbloquear")
        self.assertEqual((st, h["Location"], h["Cache-Control"]), (302, "/entrar", "no-store"))
        st, script, _ = self.req("/acesso.js")
        self.assertEqual(st, 200)
        self.assertIn(b"isUserVerifyingPlatformAuthenticatorAvailable", script)
        self.assertEqual(self.req("/manifest.webmanifest")[0], 200)

    def test_manifesto_completo(self):
        with open(os.path.join(RAIZ, "static", "manifest.webmanifest"), encoding="utf-8") as f:
            m = json.load(f)
        for campo in ("id", "name", "short_name", "start_url", "scope", "background_color", "theme_color"):
            self.assertTrue(m.get(campo), campo)
        self.assertEqual(m["display"], "standalone")
        tamanhos = {(i["sizes"], i["purpose"]) for i in m["icons"]}
        self.assertLessEqual({("192x192", "any"), ("512x512", "any"), ("512x512", "maskable")}, tamanhos)
        formatos = {c["form_factor"] for c in m["screenshots"]}
        self.assertEqual(formatos, {"narrow", "wide"})
        for item in m["icons"] + m["screenshots"]:   # cada arquivo existe, é público e tem o tamanho declarado
            self.assertIn(item["src"], e.PUBLICOS)
            w, h = tamanho_png(os.path.join(RAIZ, "static", item["src"]))
            self.assertEqual(f"{w}x{h}", item["sizes"], item["src"])


if __name__ == "__main__":
    unittest.main()
