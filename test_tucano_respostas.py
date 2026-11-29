import tempfile
import unittest
import uuid

import tucano_respostas as tr


class RespostasTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.agora = 1000
        self.fila = tr.Fila(self.dir.name, lambda: self.agora)
        self.fila.retirar(True)
        self.id = str(uuid.uuid4())

    def pedir(self, id_=None, texto="SENTINELA_TEXTO"):
        return self.fila.pedir(id_ or self.id, "operador", "principal", "tucano:a", texto, lambda: None)

    def test_texto(self):
        self.assertEqual(tr.texto_valido("  cafe\u0301  "), "café")
        self.assertEqual(tr.texto_valido("😀" * 1000), "😀" * 1000)
        for texto in ("", " /comando", "a\nb", "\ta", "a\u200bb", "a\u2028b", "\ud800", "a" * 1001):
            with self.subTest(texto=ascii(texto)), self.assertRaises(ValueError):
                tr.texto_valido(texto)

    def test_despacho_unico_e_reinicio(self):
        self.assertEqual(self.pedir()["estado"], "fila")
        self.assertEqual(self.pedir(texto="outro")["estado"], "fila")
        self.assertEqual(self.fila.retirar(True)["texto"], "SENTINELA_TEXTO")
        self.assertIsNone(self.fila.retirar(True))
        self.fila.autorizar(self.id)
        with self.assertRaises(tr.Recusa):
            self.fila.autorizar(self.id)
        with open(self.fila.arquivo, "rb") as arquivo:
            self.assertNotIn(b"SENTINELA", arquivo.read())
        nova = tr.Fila(self.dir.name, lambda: self.agora)
        self.assertEqual(nova.consultar(self.id, "operador", "principal")["estado"], "indeterminado")
        self.assertIsNone(nova.retirar(True))

    def test_idempotencia_concorrente_e_revogacao(self):
        from concurrent.futures import ThreadPoolExecutor

        def revogada():
            if self.agora > 1000:
                raise PermissionError()

        def pedir(_):
            return self.fila.pedir(self.id, "operador", "principal", "tucano:a", "texto", revogada)
        with ThreadPoolExecutor(8) as executor:
            respostas = list(executor.map(pedir, range(20)))
        self.assertEqual(todos := {r["estado"] for r in respostas}, {"fila"}, todos)
        self.assertEqual(len(self.fila.pendentes), 1)
        self.assertEqual(len(self.fila.operador), 1)
        self.fila.retirar(True)
        self.agora += 1
        with self.assertRaises(tr.Recusa) as exc:
            self.fila.autorizar(self.id)
        self.assertEqual(exc.exception.status, 409)
        self.assertEqual(self.fila.consultar(self.id, "operador", "principal")["motivo"], "revogado")

    def test_limites_e_expiracao(self):
        for _ in range(5):
            self.pedir(str(uuid.uuid4()))
        with self.assertRaises(tr.Recusa) as exc:
            self.pedir()
        self.assertEqual((exc.exception.status, exc.exception.espera), (429, 60))
        self.assertEqual(len(self.fila.pendentes), 5)
        id_ = self.fila.retirar(True)["pedido_id"]
        self.agora += 45
        self.assertIsNone(self.fila.retirar(True))
        self.assertEqual(self.fila.consultar(id_, "operador", "principal")["estado"], "expirado")
        self.agora += 15
        self.fila.retirar(True)
        self.pedir()
        self.fila.escritor.extend([self.agora] * 10)
        with self.assertRaises(tr.Recusa) as exc:
            self.fila.retirar(True)
        self.assertEqual((exc.exception.status, exc.exception.espera), (429, 60))
        self.fila.retirar(False)
        self.assertFalse(self.fila.pendentes)

    def test_auditoria_indisponivel_impede_despacho(self):
        import sqlite3

        self.pedir()
        self.fila.retirar(True)
        with sqlite3.connect(self.fila.arquivo) as db:
            db.execute("BEGIN EXCLUSIVE")
            with self.assertRaises(tr.Recusa) as exc:
                self.fila.autorizar(self.id)
            self.assertEqual(exc.exception.status, 503)
        self.assertEqual(self.fila.consultar(self.id, "operador", "principal")["estado"], "preparando")
        self.fila.autorizar(self.id)
        for _ in range(2):
            self.fila.resultado(self.id, "enviado", "")
        self.assertEqual(self.fila.consultar(self.id, "operador", "principal")["estado"], "enviado")
        with self.assertRaises(tr.Recusa):
            self.fila.resultado(self.id, "indeterminado", "sem_confirmacao")

    def test_recusa_sem_envio_depois_de_autorizar(self):
        self.pedir()
        self.fila.retirar(True)
        self.fila.autorizar(self.id)
        for motivo in ("chave", "limite", "indisponivel"):
            with self.assertRaises(tr.Recusa):
                self.fila.resultado(self.id, "recusado", motivo)
        for _ in range(2):
            self.fila.resultado(self.id, "recusado", "conversa")
        self.assertEqual(self.fila.consultar(self.id, "operador", "principal"),
                         {"pedido_id": self.id, "estado": "recusado", "motivo": "conversa"})
        self.assertIsNone(self.fila.em_curso)

    def test_retencao_e_modo_privado(self):
        import os
        import stat

        self.pedir()
        self.assertEqual(stat.S_IMODE(os.stat(self.fila.arquivo).st_mode), 0o600)
        self.agora += 45
        self.fila.manutencao()
        self.agora += tr.RETENCAO + 1
        self.fila.manutencao()
        with self.assertRaises(tr.Recusa) as exc:
            self.fila.consultar(self.id, "operador", "principal")
        self.assertEqual(exc.exception.status, 404)


class HTTPTest(unittest.TestCase):
    def setUp(self):
        import threading
        from unittest.mock import patch
        import escritorio as e

        self.e = e
        self.base = "https://escritorio.test"
        self.chave = "ab" * 32
        self.espelho = "ae" * 32
        self.pasta = self.enterContext(tempfile.TemporaryDirectory())
        self.srv = e.Servidor(("127.0.0.1", 0), e.Pagina)
        self.addCleanup(self.srv.server_close)
        for nome, valor in {
            "BASE": self.base, "PONTE_ANDAR": "", "TUCANO_OPERADOR": "operador", "TUCANO_RELE_CHAVE": self.chave,
            "TUCANO_WEB_URL": "https://tucano.test/app", "PONTE_DECISORES": {"outro"},
        }.items():
            self.enterContext(patch.object(e, nome, valor))
        self.srv.proxy_visitas = e.proxy_visitas("127.0.0.1")
        self.srv.acesso = a = e.Acesso(self.pasta)
        a.criar_primeiro(a._codigo_gravado(), "operador", "senha-de-ensaio")
        a._criar("outro", "senha-de-ensaio")
        self.tokens = {u: a.entrar(u, "senha-de-ensaio") for u in ("operador", "outro")}
        self.srv.tucano_respostas = tr.Fila(self.pasta)
        self.srv.espelho_ponte = e.ponte_espelho.Espelho(chave_fixa=self.espelho)
        self.srv.espelho_ponte.receber({"v": 1, "moradores": [
            {"id": "tucano:a", "nome": "Um", "provedor": "tucano", "workspace_id": "tucano", "estado": "esperando_resposta"},
            {"id": "tucano:b", "nome": "Dois", "provedor": "tucano", "workspace_id": "tucano", "estado": "esperando_permissao"},
        ]})
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.shutdown)
        self.id = str(uuid.uuid4())

    def req(self, sufixo="", dados=None, conta="operador", extras=(), raw=None):
        import http.client
        import json

        conn = http.client.HTTPConnection("127.0.0.1", self.srv.server_port, timeout=4)
        try:
            post = dados is not None or raw is not None
            conn.putrequest("POST" if post else "GET", tr.ROTA + sufixo, skip_host=True)
            conn.putheader("Host", "escritorio.test")
            conn.putheader("X-Forwarded-Proto", "https")
            if conta:
                conn.putheader("Cookie", f"{self.e.nome_cookie()}={self.tokens[conta]}")
            if post:
                corpo = raw if raw is not None else json.dumps(dados).encode()
                conn.putheader("Content-Length", str(len(corpo)))
                if not any(k.lower() == "content-type" for k, _ in extras):
                    conn.putheader("Content-Type", "application/json")
            for k, v in extras:
                conn.putheader(k, v)
            conn.endheaders(corpo if post else None)
            r = conn.getresponse()
            corpo = r.read()
            return r.status, json.loads(corpo) if corpo else None, r.headers
        finally:
            conn.close()

    def maquina(self, rota, dados, chave=None, extras=()):
        return self.req(rota, dados, None, (("Authorization", "Bearer " + (chave or self.chave)), *extras))

    def pronto(self):
        return self.maquina("/retirar", {"pronto": True}, extras=(("X-Tucano-DM", "tucano:a"),))

    def resposta(self, texto="SENTINELA_OPERADOR", agente="tucano:a", id_=None):
        return {"pedido_id": id_ or self.id, "agente_id": agente, "texto": texto}

    def navegador(self, csrf, dados=None, extras=(), origem=None):
        return self.req("/responder", dados or self.resposta(),
                        extras=(("Origin", origem or self.base), ("X-CSRF-Token", csrf), *extras))

    def test_permissoes_e_tls(self):
        from unittest.mock import patch

        self.assertEqual(self.req(conta=None)[0], 401)
        self.assertEqual(self.req(conta="outro")[0], 403)  # admin real e decisor de terminal também precisam ser operador
        self.assertEqual(self.req("?andar=deadbeef")[0], 404)
        with patch.object(self.e, "TUCANO_OPERADOR", "outro"):
            self.srv.acesso.mudar_papel("outro", "membro")
            self.assertEqual(self.req(conta="outro")[0], 403)
            self.srv.acesso.definir_andares("outro", ["deadbeef"])
            self.srv.acesso.mudar_papel("outro", "admin", "deadbeef")
            with patch.object(self.e, "PONTE_ANDAR", "deadbeef"):
                self.assertEqual(self.req("?andar=deadbeef", conta="outro")[0], 403)
        with patch.object(self.srv, "previa_sem_login", True, create=True):
            self.assertEqual(self.req()[0], 403)
        self.assertEqual(self.maquina("/retirar", {"pronto": True}, chave=self.espelho)[0], 401)
        self.assertEqual(self.maquina("/retirar", {"pronto": True}, extras=(("Origin", self.base),))[0], 403)
        self.assertEqual(self.req("/retirar", {"pronto": True}, extras=(("Authorization", "Bearer " + self.chave),))[0], 403)
        with patch.object(self.srv, "proxy_visitas", None):
            self.assertEqual(self.pronto()[0], 403)  # X-Forwarded-Proto por peer sem confiança
        with patch.object(self.e, "TUCANO_RELE_CHAVE", self.espelho):
            self.assertEqual(self.pronto()[0], 503)

    def test_fluxo_csrf_origem_e_auditoria(self):
        self.assertEqual(self.pronto()[0], 204)
        st, opt, headers = self.req("?agente_id=tucano%3Aa")
        self.assertEqual((st, headers["Cache-Control"]), (200, "no-store"))
        self.assertEqual(opt["url_tucano"], "https://tucano.test/app")
        self.assertTrue(opt["pode_responder"])
        self.assertFalse(self.req("?agente_id=tucano%3Ab")[1]["pode_responder"])
        csrf = opt["csrf"]
        self.assertEqual(self.navegador("0" * 96)[0], 403)
        self.assertEqual(self.navegador(csrf, origem="https://outro.test")[0], 403)
        self.assertEqual(self.navegador(csrf, extras=(("Origin", self.base),))[0], 403)
        self.assertEqual(self.navegador(csrf, extras=(("X-CSRF-Token", csrf),))[0], 403)
        self.assertEqual(self.req("/responder", self.resposta(), extras=(("X-CSRF-Token", csrf), ("Referer", self.base)))[0], 403)
        self.assertEqual(self.navegador(csrf, extras=(("Content-Type", "text/plain"),))[0], 415)
        self.assertEqual(self.navegador(csrf, self.resposta(texto="a" * 9000))[0], 413)
        self.assertEqual(self.navegador(csrf, self.resposta(texto="\u2028a"))[0], 400)
        self.assertEqual(self.navegador(csrf, self.resposta(agente="tucano:b"))[0], 409)
        self.assertEqual(self.navegador(csrf, self.resposta(agente="tucano:invisivel"))[0], 404)
        self.assertEqual(self.navegador(csrf)[:2], (202, {"pedido_id": self.id, "estado": "fila"}))
        _, pedido, cab = self.pronto()
        self.assertEqual(pedido["texto"], "SENTINELA_OPERADOR")
        self.assertNotIn("Access-Control-Allow-Origin", cab)
        arg = {"pedido_id": self.id}
        self.assertEqual(self.maquina("/autorizar", arg)[0], 204)
        self.assertEqual(self.maquina("/autorizar", arg)[0], 409)
        self.assertEqual(self.maquina("/resultado", {**arg, "estado": "enviado", "motivo": "SENTINELA_TUCANO"})[0], 400)
        for _ in range(2):
            self.assertEqual(self.maquina("/resultado", {**arg, "estado": "enviado"})[0], 204)
        self.assertEqual(self.req("/resultado?pedido_id=" + self.id)[:2], (200, {**arg, "estado": "enviado"}))
        self.assertEqual(self.navegador(csrf)[:2], (202, {**arg, "estado": "enviado"}))
        fontes = str(self.srv.espelho_ponte.ler(decide=True)).encode()
        with open(self.srv.tucano_respostas.arquivo, "rb") as arquivo:
            fontes += arquivo.read()
        for proibido in ("SENTINELA_TUCANO", "SENTINELA_OPERADOR", self.chave, self.espelho, csrf, self.tokens["operador"]):
            self.assertNotIn(proibido.encode(), fontes)

    def test_guarda_central_423_e_revogacao_no_ultimo_passo(self):
        self.pronto()
        csrf = self.req()[1]["csrf"]
        self.assertEqual(self.navegador(csrf)[0], 202)
        self.assertEqual(self.pronto()[0], 200)
        a = self.srv.acesso
        a._atualizar_trava("operador", "teste", {"timeout_s": 0})
        token = self.tokens["operador"]
        a.sinal(token, a.estado(token)["geracao"], "travar")
        for rota in ("", "/resultado?pedido_id=" + self.id):
            self.assertEqual(self.req(rota)[0], 423)
        self.assertEqual(self.navegador(csrf)[0], 423)
        self.assertEqual(self.maquina("/autorizar", {"pedido_id": self.id})[0], 409)
        self.assertEqual(self.srv.tucano_respostas.consultar(self.id, "operador", "principal")["motivo"], "revogado")


class LinkTest(unittest.TestCase):
    def test_link_privado_sem_credencial(self):
        self.assertEqual(tr.url_web("https://tucano.test/app"), "https://tucano.test/app")
        for url in ("http://tucano.test", "https://a@tucano.test", "https://tucano.test/?cred=1",
                    "https://tucano.test/#token", "https://tucano.test/rpc/chave", "https://tucano.test/app/../rpc",
                    "https://tucano.test/%2Frpc", "https://tucano.test\\@outro.test"):
            self.assertEqual(tr.url_web(url), "", url)
