# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
import hashlib
import http.client
import json
import secrets
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import acesso_webauthn as wa
from acesso import Acesso, NaoGravou, SessaoAusente, SessaoTravada

SENHA = "senha de teste"


class RelogioDeSessao(unittest.TestCase):
    def test_prazos_e_limite_exato(self):
        for prazo in (0, 60, 300, 900, 1800):
            with self.subTest(prazo=prazo), tempfile.TemporaryDirectory() as pasta:
                tempo = [100.]
                acesso = Acesso(pasta, relogio=lambda: tempo[0])
                acesso.criar_primeiro(acesso._codigo_gravado(), "alguem", "senha de teste")
                acesso.usuarios["alguem"]["trava"] = {"timeout_s": prazo}
                token = acesso.entrar("alguem", "senha de teste")
                limite = prazo or 15
                tempo[0] += limite - 1
                self.assertEqual(acesso.estado(token)["estado"], "ativa")
                tempo[0] += 1
                self.assertEqual(acesso.estado(token)["estado"], "travada")


class EstadoDaConta(unittest.TestCase):
    def setUp(self):
        pasta = self.enterContext(tempfile.TemporaryDirectory())
        self.tempo = 500.
        self.a = Acesso(pasta, relogio=lambda: self.tempo)
        self.a.criar_primeiro(self.a._codigo_gravado(), "alguem", SENHA)
        self.a._atualizar_trava("alguem", "inicial", {"timeout_s": 0})
        self.token = self.a.entrar("alguem", SENHA)
        self.geracao = self.a.estado(self.token)["geracao"]

    def test_licenca_renovacao_perdida_atividade_atrasada_e_reinicio(self):
        self.tempo += 5
        self.a.sinal(self.token, self.geracao, "atividade")
        self.tempo += 14
        self.assertEqual(self.a.estado(self.token)["restante_s"], 1)
        self.assertEqual(Acesso(self.a.pasta).estado(self.token)["estado"], "travada")
        self.tempo += 1
        with self.assertRaises(SessaoTravada):
            self.a.sinal(self.token, self.geracao, "atividade")

    def test_trava_fecha_modo_e_rota_senha_gira_token(self):
        modo = self.a.abrir_modo(self.token, SENHA, geracao=self.geracao)
        self.a.sinal(self.token, self.geracao, "travar")
        self.a.sinal(self.token, self.geracao, "travar")
        self.assertIsNone(self.a.modo(self.token, modo))
        novo = self.a.desbloquear_senha(self.token, self.geracao, SENHA)
        self.assertIsNone(self.a.sessao(self.token))
        with self.assertRaises(SessaoTravada):
            self.a.sinal(novo, self.geracao, "travar")
        self.assertEqual(self.a.estado(novo)["estado"], "ativa")

    def test_mudar_prazo_e_invalidar_outra_sessao(self):
        outra = self.a.entrar("alguem", SENHA)
        antes = self.a.estado(outra)["geracao"]
        self.a.mudar_trava(self.token, self.geracao, SENHA, timeout=60)
        self.assertEqual(self.a.estado(self.token)["restante_s"], 60)
        self.assertEqual(self.a.estado(outra)["estado"], "travada")
        self.assertNotEqual(antes, self.a.estado(outra)["geracao"])
        with self.assertRaises(SessaoTravada):
            self.a.sinal(outra, antes, "atividade")

    def test_falha_de_persistencia_preserva_estado(self):
        with patch("acesso._gravar", side_effect=OSError):
            with self.assertRaises(NaoGravou):
                self.a.mudar_trava(self.token, self.geracao, SENHA, timeout=60)
            self.assertEqual(self.a.estado(self.token)["timeout_s"], 0)
            self.a.sinal(self.token, self.geracao, "travar")
            with self.assertRaises(NaoGravou):
                self.a.desbloquear_senha(self.token, self.geracao, SENHA)
        self.assertEqual(self.a.estado(self.token)["estado"], "travada")
        self.assertIsNotNone(self.a.desbloquear_senha(self.token, self.geracao, SENHA))

    def test_desbloqueio_concorrente_rotaciona_uma_vez(self):
        self.a.sinal(self.token, self.geracao, "travar")
        resultados = []

        def desbloquear():
            try:
                resultados.append(self.a.desbloquear_senha(self.token, self.geracao, SENHA))
            except SessaoAusente:
                resultados.append(None)

        fios = [threading.Thread(target=desbloquear) for _ in range(2)]
        for fio in fios:
            fio.start()
        for fio in fios:
            fio.join()
        self.assertEqual(len(resultados), 2)
        self.assertEqual(sum(r is not None for r in resultados), 1)


class GuardaHTTP(unittest.TestCase):
    def setUp(self):
        import escritorio
        self.e = escritorio
        pasta = self.enterContext(tempfile.TemporaryDirectory())
        self.agora = 100.
        self.srv = self.e.Servidor(("127.0.0.1", 0), self.e.Pagina)
        self.addCleanup(self.srv.server_close)
        self.porta = self.srv.server_port
        self.base = f"http://127.0.0.1:{self.porta}"
        self.enterContext(patch.object(self.e, "BASE", self.base))
        self.srv.acesso = self.a = Acesso(pasta, relogio=lambda: self.agora)
        self.a.criar_primeiro(self.a._codigo_gravado(), "alguem", SENHA)
        self.a._atualizar_trava("alguem", "inicial", {"timeout_s": 0})
        self.token = self.a.entrar("alguem", SENHA)
        self.srv.espelho_ponte = self.e.ponte_espelho.Espelho(chave_fixa="a" * 64)
        self.a.sinal(self.token, self.a.estado(self.token)["geracao"], "travar")
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.shutdown)

    def req(self, rota, metodo="GET", dados=None, **extras):
        cab = {"Cookie": f"{self.e.nome_cookie()}={self.token}", **extras}
        if dados is not None:
            cab.setdefault("Origin", self.base)
            cab.setdefault("Content-Type", "application/json")
            dados = json.dumps(dados)
        conexao = http.client.HTTPConnection("127.0.0.1", self.porta, timeout=4)
        try:
            conexao.request(metodo, rota, body=dados, headers=cab)
            r = conexao.getresponse()
            return r.status, r.read(), r.headers
        finally:
            conexao.close()

    def test_navegacao_e_apis_privadas_antes_dos_handlers(self):
        for rota in ("/api/estado", "/api/avisos", "/api/ponte", "/api/anexo?id=1", "/api/conversa",
                     "/api/equipe", "/api/conversas/anexo?id=2"):
            for metodo in ("GET", "HEAD", "POST"):
                with self.subTest(rota=rota, metodo=metodo):
                    st, corpo, h = self.req(rota, metodo)
                    self.assertEqual((st, h["Cache-Control"]), (423, "no-store"))
                    self.assertEqual(corpo, b"" if metodo == "HEAD" else b'{"erro": "sessao_travada"}')
        for rota in ("/", "/construir.html", "/oauth/conectar", "/oauth/retorno", "/logo?andar=12345678"):
            for metodo in ("GET", "HEAD"):
                st, _, h = self.req(rota, metodo)
                self.assertEqual(st, 302)
                self.assertTrue(h["Location"].startswith("/desbloquear"))

    def test_resposta_privada_que_esperou_revalida_antes_de_enviar(self):
        geracao = self.a.estado(self.token)["geracao"]
        self.token = self.a.desbloquear_senha(self.token, geracao, SENHA)
        geracao = self.a.estado(self.token)["geracao"]
        preparada, liberar = threading.Event(), threading.Event()
        respostas = []

        def get_lento(pagina, caminho):
            preparada.set()
            liberar.wait(4)
            return pagina._json(200, {"privado": "conteúdo de teste"})

        with patch.object(self.e.Pagina, "_get", get_lento):
            fio = threading.Thread(target=lambda: respostas.append(self.req("/api/conversa")))
            fio.start()
            try:
                self.assertTrue(preparada.wait(2))
                self.a.sinal(self.token, geracao, "travar")
            finally:
                liberar.set()
                fio.join()
        self.assertEqual(respostas[0][:2], (423, b'{"erro": "sessao_travada"}'))

    def test_publicos_e_maquina_com_guarda_propria(self):
        for rota in ("/entrar", "/privacidade", "/convite", "/mundo.html", "/acesso.js", "/desbloquear"):
            self.assertEqual(self.req(rota)[0], 200, rota)
        self.assertEqual(self.req("/api/ponte/decisoes")[0], 401)
        self.assertEqual(self.req("/api/ponte/espelho", "POST", {})[0], 401)
        self.assertEqual(self.req("/api/ponte/decisoes?espera=0", Authorization="Bearer " + "a" * 64)[0], 204)
        estado = json.loads(self.req("/api/acesso/estado?listar=1")[1])
        self.assertEqual(estado["estado"], "travada")
        self.assertNotIn("credenciais", estado)
        self.assertEqual(self.req("/sair", "POST", Origin=self.base)[0], 303)
        self.assertIsNone(self.a.sessao(self.token))

    def test_previa_trata_cookie_travado_como_sessao_ativa(self):
        self.srv.previa_sem_login = True
        estado = json.loads(self.req("/api/acesso/estado")[1])
        self.assertEqual((estado["estado"], estado["previa"]), ("ativa", True))
        st, _, h = self.req("/desbloquear?voltar=/construir.html")
        self.assertEqual((st, h["Location"]), (302, "/construir.html"))

    def test_mundo_publico_nao_e_destino_do_desbloqueio(self):
        geracao = self.a.estado(self.token)["geracao"]
        self.token = self.a.desbloquear_senha(self.token, geracao, SENHA)
        st, _, h = self.req("/desbloquear?voltar=/mundo.html")
        self.assertEqual((st, h["Location"]), (302, "/"))

    def test_trava_durante_conferencia_de_senha_impede_mutacoes(self):
        id_andar = "a1b2c3d4"
        self.srv.andares = {id_andar: SimpleNamespace(id=id_andar)}
        conferir = self.a.conferir
        casos = (
            ("/api/andares", {"acao": "criar", "nome": "Novo", "org": "nova-org"}),
            ("/api/andares", {"acao": "remover", "id": id_andar}),
            ("/api/membros", {"acao": "convidar", "nome": "Novo", "andares": []}),
            (f"/api/membros?andar={id_andar}", {"acao": "convidar", "nome": "Novo"}),
        )
        for rota, dados in casos:
            with self.subTest(rota=rota, acao=dados["acao"]):
                geracao = self.a.estado(self.token)["geracao"]
                self.token = self.a.desbloquear_senha(self.token, geracao, SENHA)
                geracao = self.a.estado(self.token)["geracao"]
                convites = self.a.convites_pendentes()

                def conferir_e_travar(usuario, senha):
                    conferir(usuario, senha)
                    self.a.sinal(self.token, geracao, "travar")

                with patch.object(self.a, "conferir", side_effect=conferir_e_travar) as senha, \
                        patch.object(self.srv, "registro_andares", create=True) as registro:
                    registro.criar.side_effect = registro.remover.side_effect = ValueError("Registro de teste")
                    resposta = self.req(rota, "POST", {**dados, "senha": SENHA})
                senha.assert_called_once_with("alguem", SENHA)
                self.assertEqual(resposta[:2], (423, b'{"erro": "sessao_travada"}'))
                self.assertEqual(registro.mock_calls, [])
                self.assertEqual(self.a.convites_pendentes(), convites)

    def test_falha_de_sessao_na_conferencia_nao_registra_senha_recusada(self):
        id_andar = "a1b2c3d4"
        self.srv.andares = {id_andar: SimpleNamespace(id=id_andar)}
        geracao = self.a.estado(self.token)["geracao"]
        self.token = self.a.desbloquear_senha(self.token, geracao, SENHA)
        casos = (
            ("/api/conversa/modo", {"senha": SENHA}, "abrir_modo"),
            (f"/api/membros?andar={id_andar}", {"acao": "convidar", "nome": "Novo", "senha": SENHA}, "conferir"),
            ("/api/conta/excluir", {"senha": SENHA, "confirmar": "EXCLUIR"}, "conferir"),
        )
        for rota, dados, metodo in casos:
            for excecao, status, erro in (
                (SessaoTravada, 423, "sessao_travada"), (SessaoAusente, 401, "entre de novo"),
            ):
                with self.subTest(rota=rota, excecao=excecao.__name__), \
                        patch.object(self.a, metodo, side_effect=excecao) as conferir, \
                        patch.object(self.e.Pagina, "_pode_responder", return_value=True), \
                        patch.object(self.e, "log") as log:
                    resposta = self.req(rota, "POST", dados)
                    conferir.assert_called_once()
                    self.assertFalse(any(c.kwargs.get("resultado") in ("recusado", "senha_recusada", "excluir_recusado")
                                         for c in log.call_args_list))
                    self.assertEqual((resposta[0], json.loads(resposta[1])), (status, {"erro": erro}))

    def test_revogacao_oauth_do_andar_revalida_na_thread(self):
        geracao = self.a.estado(self.token)["geracao"]
        self.token = self.a.desbloquear_senha(self.token, geracao, SENHA)
        geracao = self.a.estado(self.token)["geracao"]
        pasta = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cred = self.e.Credenciais(pasta / "oauth.json")
        cred.dados = {"access_token": "token de teste"}
        id_andar = "a1b2c3d4"
        def parar():
            self.a.sinal(self.token, geracao, "travar")

        self.srv.andares = {id_andar: SimpleNamespace(id=id_andar, cred=cred, parar=parar)}
        iniciou, liberar, terminou = threading.Event(), threading.Event(), threading.Event()
        desconectar = cred.desconectar

        def desconectar_depois(**kwargs):
            iniciou.set()
            try:
                if liberar.wait(4):
                    desconectar(**kwargs)
            finally:
                terminou.set()

        with patch.object(self.srv, "registro_andares", create=True) as registro, \
                patch.object(cred, "desconectar", side_effect=desconectar_depois), patch.object(cred, "_revogar") as revogar:
            try:
                dados = {"acao": "remover", "id": id_andar, "senha": SENHA}
                self.assertEqual(self.req("/api/andares", "POST", dados)[0], 423)
                self.assertTrue(iniciou.wait(2))
            finally:
                liberar.set()
                self.assertTrue(terminou.wait(4))
            registro.remover.assert_called_once_with(id_andar)
            revogar.assert_not_called()
            self.assertIn("access_token", cred.dados)

    def test_senha_origem_csrf_finalidade_e_rotacao(self):
        rota = "/api/acesso/desbloquear/senha"
        dados = {"senha": SENHA}
        estado = json.loads(self.req("/api/acesso/estado")[1])
        csrf = {"X-Acesso-CSRF": estado["csrf"]["senha"]}
        self.assertEqual(self.req(rota, "POST", dados, **csrf, Origin="https://outro.example")[0], 403)
        self.assertEqual(self.req(rota, "POST", dados)[0], 403)
        self.assertEqual(self.req(rota, "POST", dados, **{"X-Acesso-CSRF": estado["csrf"]["dispositivo"]})[0], 403)
        self.assertEqual(self.req(rota, "POST", {**dados, "usuario": "alguem"}, **csrf)[0], 400)
        st, _, h = self.req(rota, "POST", dados, **csrf)
        self.assertEqual(st, 200)
        self.assertIn("HttpOnly", h["Set-Cookie"])
        self.assertEqual(self.req("/api/acesso/estado")[0], 401)
        self.assertEqual(self.req("/", Cookie=h["Set-Cookie"].split(";")[0])[2]["Cache-Control"], "no-store")

    def test_resposta_do_post_traz_a_geracao_resultante(self):
        estado = json.loads(self.req("/api/acesso/estado")[1])
        st, corpo, h = self.req("/api/acesso/desbloquear/senha", "POST", {"senha": SENHA}, **{"X-Acesso-CSRF": estado["csrf"]["senha"]})
        self.assertEqual(st, 200)
        self.token = h["Set-Cookie"].split(";")[0].split("=", 1)[1]
        # a geração que a operação deixou na sessão (a que a consulta seguinte da página vai encontrar)
        self.assertEqual(json.loads(corpo), {"ok": True, "geracao": self.a.estado(self.token)["geracao"]})
        # uma operação que não gira a geração devolve a mesma que a página já tinha
        estado = json.loads(self.req("/api/acesso/estado")[1])
        st, corpo, _ = self.req("/api/acesso/travar", "POST", {"geracao": estado["geracao"]}, **{"X-Acesso-CSRF": estado["csrf"]["travar"]})
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(corpo), {"ok": True, "geracao": estado["geracao"]})

    def test_resposta_do_post_de_credencial_traz_a_geracao_resultante(self):
        estado = json.loads(self.req("/api/acesso/estado")[1])
        st, _, h = self.req("/api/acesso/desbloquear/senha", "POST", {"senha": SENHA}, **{"X-Acesso-CSRF": estado["csrf"]["senha"]})
        self.assertEqual(st, 200)
        self.token = h["Set-Cookie"].split(";")[0].split("=", 1)[1]
        estado = json.loads(self.req("/api/acesso/estado")[1])
        geracao = estado["geracao"]
        csrf = {"X-Acesso-CSRF": estado["csrf"]["cadastro"]}

        def falso_confirmar(acesso, token, geracao_atual, origem, finalidade, dados, formato_valido):   # a cerimônia WebAuthn não é o assunto deste teste
            with acesso.trava:
                _, chave, atual, _, _ = acesso._estado(token)
                self.assertEqual(atual.geracao, geracao_atual)
                acesso._novo_estado(chave, acesso.relogio())   # o cadastro gira a geração da sessão
            return None

        with patch.object(wa, "confirmar", falso_confirmar):
            st, corpo, _ = self.req("/api/acesso/credencial/confirmar", "POST",
                                    {"cerimonia": "c1", "credencial": {"id": "eA", "rawId": "eA", "type": "public-key", "response": {}}}, **csrf)
        self.assertEqual(st, 200)
        self.assertNotEqual(self.a.estado(self.token)["geracao"], geracao, "o cadastro girou a geração da sessão")
        # a geração devolvida é a que a operação deixou: a consulta seguinte da página vai encontrar essa
        self.assertEqual(json.loads(corpo), {"ok": True, "geracao": self.a.estado(self.token)["geracao"]})
    def test_limite_de_webauthn_por_conta_e_retry_after(self):
        estado = json.loads(self.req("/api/acesso/estado")[1])
        csrf = {"X-Acesso-CSRF": estado["csrf"]["dispositivo"]}
        rota = "/api/acesso/desbloquear/opcoes"
        for _ in range(5):
            self.assertEqual(self.req(rota, "POST", {}, **csrf)[0], 400)
        st, _, h = self.req(rota, "POST", {}, **csrf)
        self.assertEqual((st, h["Retry-After"]), (429, "60"))

    def test_estado_incompativel_nao_consume_limite_de_webauthn(self):
        for finalidade, prefixo, esperado in (("cadastro", "credencial", 423),
                                               ("dispositivo", "desbloquear", 403)):
            with self.a.trava:
                _, chave, estado, _, _ = self.a._estado(self.token)
                csrf = self.a._csrf(chave, estado, finalidade)
            with patch.object(self.a, "limitar_webauthn", wraps=self.a.limitar_webauthn) as limitar:
                for acao in ("opcoes", "confirmar"):
                    with self.subTest(prefixo=prefixo, acao=acao):
                        rota = f"/api/acesso/{prefixo}/{acao}"
                        self.assertEqual(self.req(rota, "POST", {}, **{"X-Acesso-CSRF": csrf})[0], esperado)
                limitar.assert_not_called()
            if finalidade == "cadastro":
                self.token = self.a.desbloquear_senha(self.token, estado.geracao, SENHA)


@unittest.skipUnless(wa.webauthn, "instale requirements-webauthn.txt para verificar provas reais")
class ProvasWebAuthn(unittest.TestCase):
    """Autenticador virtual ES256 com dados binários WebAuthn e assinatura real."""
    def setUp(self):
        import cbor2
        from cryptography.hazmat.primitives.asymmetric import ec
        self.cbor, self.ec = cbor2, ec
        self.chave = ec.generate_private_key(ec.SECP256R1())
        self.id = secrets.token_bytes(32)
        self.origem = "https://qa.firmopolis.example"
        self.agora = 1.
        self.a = Acesso(self.enterContext(tempfile.TemporaryDirectory()), relogio=lambda: self.agora)
        self.a.criar_primeiro(self.a._codigo_gravado(), "alguem", SENHA)
        self.token = self.a.entrar("alguem", SENHA)
        self.geracao = self.a.estado(self.token)["geracao"]

    def iniciar(self, finalidade="cadastro"):
        dados = {"senha": SENHA, "rotulo": "Aparelho", "timeout_s": 0} if finalidade == "cadastro" else {}
        return wa.opcoes(self.a, self.token, self.geracao, self.origem, finalidade, dados)

    def confirmar(self, inicio, credencial, finalidade="cadastro", valido=True):
        return wa.confirmar(self.a, self.token, self.geracao, self.origem, finalidade,
                            {"cerimonia": inicio["cerimonia"], "credencial": credencial}, valido)

    def prova(self, inicio, cadastro=True, contador=0, uv=True, origem=None, rp=None, cross=False, assinatura_ruim=False):
        from cryptography.hazmat.primitives import hashes
        pk = inicio["publicKey"]
        dados = json.dumps({"type": "webauthn.create" if cadastro else "webauthn.get",
                            "challenge": pk["challenge"], "origin": origem or self.origem, "crossOrigin": cross}).encode()
        rp_hash = hashlib.sha256((rp or wa.rp(self.origem)).encode()).digest()
        flags = 0x01 | (0x04 if uv else 0) | (0x40 if cadastro else 0)
        auth = rp_hash + bytes([flags]) + contador.to_bytes(4, "big")
        codificar = wa.codificar
        resposta = {"clientDataJSON": codificar(dados)}
        if cadastro:
            pub = self.chave.public_key().public_numbers()
            cose = self.cbor.dumps({1: 2, 3: -7, -1: 1, -2: pub.x.to_bytes(32, "big"), -3: pub.y.to_bytes(32, "big")})
            auth += bytes(16) + len(self.id).to_bytes(2, "big") + self.id + cose
            resposta["attestationObject"] = codificar(self.cbor.dumps({"fmt": "none", "authData": auth, "attStmt": {}}))
            resposta["transports"] = ["internal"]
        else:
            sig = self.chave.sign(auth + hashlib.sha256(dados).digest(), self.ec.ECDSA(hashes.SHA256()))
            resposta.update(authenticatorData=codificar(auth), signature=codificar(b"invalida" if assinatura_ruim else sig),
                            userHandle=self.a.usuarios["alguem"]["trava"]["user_handle"])
        return {"id": codificar(self.id), "rawId": codificar(self.id), "type": "public-key", "response": resposta,
                "authenticatorAttachment": "platform"}

    def registrar_e_travar(self, contador=0):
        inicio = self.iniciar()
        outra = self.a.entrar("alguem", SENHA)
        self.confirmar(inicio, self.prova(inicio, contador=contador))
        self.assertEqual(self.a.estado(outra)["estado"], "travada")
        self.geracao = self.a.estado(self.token)["geracao"]
        self.a.sinal(self.token, self.geracao, "travar")

    def test_cadastro_e_assercao_zero_para_zero(self):
        self.registrar_e_travar()
        inicio = self.iniciar("dispositivo")
        self.assertEqual(inicio["publicKey"]["userVerification"], "required")
        novo = self.confirmar(inicio, self.prova(inicio, cadastro=False), "dispositivo")
        self.assertEqual(self.a.estado(novo)["estado"], "ativa")
        with self.assertRaises(SessaoAusente):
            self.a.estado(self.token)

    def conferir_cadastro_vinculado_a_sessao(self, outro_token):
        dados = {"senha": SENHA, "rotulo": "Outro aparelho", "timeout_s": 60}
        outra_geracao = self.a.estado(outro_token)["geracao"]
        wa.opcoes(self.a, outro_token, outra_geracao, self.origem, "cadastro", dados)
        inicio = self.iniciar()
        prova = self.prova(inicio)
        with self.assertRaisesRegex(ValueError, "venceu"):
            wa.confirmar(self.a, outro_token, outra_geracao, self.origem, "cadastro",
                         {"cerimonia": inicio["cerimonia"], "credencial": prova}, True)
        self.assertIsNone(self.a.estado(outro_token)["timeout_s"])
        self.confirmar(inicio, prova)
        self.assertEqual(self.a.estado(self.token)["timeout_s"], 0)

    def test_cerimonia_recusada_em_outra_sessao_da_mesma_conta(self):
        self.conferir_cadastro_vinculado_a_sessao(self.a.entrar("alguem", SENHA))

    def test_cerimonia_recusada_em_outra_conta(self):
        convite, _ = self.a.convidar("Outra pessoa", [])
        avatar = {"color": "teal", "eyes": "happy", "accessory": ""}
        outro_token = self.a.aceitar_convite(convite, "outra", SENHA, "Outra pessoa", avatar)
        self.conferir_cadastro_vinculado_a_sessao(outro_token)
        self.assertIsNone(self.a.usuarios["outra"].get("trava"))

    def test_prova_errada_gasta_desafio(self):
        self.registrar_e_travar(contador=2)
        casos = ({"uv": False}, {"rp": "outro.example"}, {"origem": "https://outro.example"},
                 {"cross": True}, {"assinatura_ruim": True}, {"contador": 1})
        for caso in casos:
            with self.subTest(caso=caso):
                op = self.iniciar("dispositivo")
                prova = self.prova(op, cadastro=False, **({"contador": 3} | caso))
                with self.assertRaises(ValueError):
                    self.confirmar(op, prova, "dispositivo")
                with self.assertRaisesRegex(ValueError, "venceu"):
                    self.confirmar(op, self.prova(op, cadastro=False, contador=3), "dispositivo")
        self.assertEqual(self.a.estado(self.token)["estado"], "travada")

    def test_cadastro_uv_ausente_desafio_vencido_corpo_invalido(self):
        op = self.iniciar()
        with self.assertRaises(ValueError):
            self.confirmar(op, self.prova(op, uv=False))
        op = self.iniciar()
        self.agora += 120
        with self.assertRaisesRegex(ValueError, "venceu"):
            self.confirmar(op, self.prova(op))
        op = self.iniciar()
        with self.assertRaises(ValueError):
            self.confirmar(op, {}, valido=False)
        with self.assertRaisesRegex(ValueError, "venceu"):
            self.confirmar(op, self.prova(op))
        self.assertIsNone(self.a.estado(self.token)["timeout_s"])

    def test_revogar_ultima_credencial_invalida_desafios_sem_desligar_trava(self):
        self.registrar_e_travar()
        op = self.iniciar("dispositivo")
        outra = self.a.entrar("alguem", SENHA)
        self.a.mudar_trava(outra, self.a.estado(outra)["geracao"], SENHA, revogar=wa.codificar(self.id))
        with self.assertRaises(SessaoTravada):
            self.confirmar(op, self.prova(op, cadastro=False), "dispositivo")
        estado = wa.estado_publico(self.a, self.token, self.origem, listar=True)
        self.assertFalse(estado["webauthn_disponivel"])
        self.assertEqual(estado["timeout_s"], 0)
        self.assertEqual(self.a.estado(self.a.desbloquear_senha(self.token, estado["geracao"], SENHA))["estado"], "ativa")
