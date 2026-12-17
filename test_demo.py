# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""A conta de demonstração (a revisão da loja): negar por padrão. Toda rota do servidor, GET e POST, com a sessão de
demonstração responde 403 "demo" ou só dado fictício; um canário em cada fonte de verdade (agentes.chat com token
falso, ponte, Tucano, anexos e canais da equipe, push, presença, marca, clima e andar extra) nunca aparece; nada é
gravado em /dados; nada do que o revisor digita vai ao log; a sessão normal continua vendo o de sempre."""
import contextlib
import hashlib
import io
import json
import os
import re
import shutil
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.request

import andares
import escritorio as e
import tucano_respostas as tucano
from acesso import Acesso, ContaExiste

RAIZ = os.path.dirname(os.path.abspath(__file__))
SENHA_DONO, SENHA_DEMO = "senha-do-dono-1", "senha-da-revisao"
ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
ORG_REAL = "ca0a0000-0000-4000-8000-00000000ca0a"   # o AGENTES_ORG de verdade (um id não tem como levar a palavra)
CANARIO = re.compile(rb"canario|" + ORG_REAL.encode(), re.I)   # todo dado de verdade do teste leva a palavra ou o org
DIGITADO = "CANARIO-digitado-pelo-revisor"

# Toda rota que o servidor conhece e que a demonstração NÃO serve (respondem 403 "demo"). Rota nova no escritorio.py
# precisa entrar aqui ou no DEMO_GET/DEMO_POST: senão o test_toda_rota_classificada quebra.
NEGADAS = frozenset({
    "/api/", "/api/acesso/", "/api/aceno", "/api/andares", "/api/anexo", "/api/avisos", "/api/canal/apagar",
    "/api/pendencias", "/api/cidade",
    "/api/canal/busca", "/api/canal/enviar", "/api/canal/historico", "/api/canal/lida", "/api/canal/reagir",
    "/api/canal/retencao", "/api/clima", "/api/clima/andar", "/api/clima/busca", "/api/conta/excluir",
    "/api/conversa/modo", "/api/conversa/modo/fechar", "/api/conversa/responder", "/api/dm", "/api/dm/abrir",
    "/api/dm/auditoria", "/api/dm/auditoria/pares", "/api/dm/auditoria/registro", "/api/dm/entendi", "/api/equipe",
    "/api/festas", "/api/logo", "/api/logo/remover", "/api/marca", "/api/membros", "/api/mundo/clima", "/api/mural",
    "/api/mural/fixar", "/api/mural/tirar", "/api/pessoas", "/api/planta", "/api/ponte/chave", "/api/ponte/decidir",
    "/api/ponte/decisoes", "/api/ponte/espelho", "/api/presenca", "/api/push/assinar", "/api/push/chave",
    "/api/push/sair", "/api/reunioes", "/api/reunioes/cancelar", "/api/reunioes/convocar", "/api/reunioes/editar",
    "/api/reunioes/link", "/api/reunioes/links", "/api/reunioes/marcar", "/api/sair-todos", "/api/sala/enviar",
    "/api/social/briga", "/api/social/greve/atender", "/api/status", "/api/tema", "/api/temas",
    "/api/visitas/anfitrioes", "/api/visitas/criar",
    "/api/visitas/entrar", "/api/visitas/enviar", "/api/visitas/mapa", "/api/visitas/receber",
    "/api/visitas/recepcao", "/api/visitas/recepcionista", "/api/visitas/revogar", "/api/visitas/sair", "/convite",
    "/api/voz/sinal", "/api/voz/sinais", "/api/voz/config",
    "/convite/aceitar", "/convite/ver", "/oauth/conectar", "/oauth/desconectar", "/oauth/retorno", "/primeiro-acesso",
    "/api/acesso/preferencia", "/api/acesso/revogar", "/api/acesso/credencial/opcoes",
    "/api/acesso/credencial/confirmar", "/api/acesso/desbloquear/opcoes", "/api/acesso/desbloquear/confirmar",
    "/api/oauth/register", "/api/oauth/revoke", "/api/oauth/token", "/api/oauth/authorize", "/api/reunioes/ics",   # agentes.chat
    tucano.ROTA, tucano.ROTA + "/resultado", tucano.ROTA + "/responder", *tucano.MAQUINA,
})
# as páginas públicas: a demonstração recebe exatamente o que qualquer pessoa sem login recebe
PUBLICAS = frozenset({"/entrar", "/privacidade", "/excluir-conta", "/.well-known/assetlinks.json"})


def rotas_do_servidor():
    """Toda rota que o escritorio.py compara, mais as montadas por constante (acesso, Tucano, conjuntos de rotas)."""
    with open(os.path.join(RAIZ, "escritorio.py"), encoding="utf-8") as f:
        fonte = f.read()
    achadas = set(re.findall(r'"(/(?:api|oauth|convite|sair|entrar|primeiro-acesso|logo|desbloquear|privacidade|'
                             r'excluir-conta|\.well-known)[a-z0-9/_.-]*)"', fonte))
    return sorted(achadas | {"/"} | set(e.ROTAS_ADMIN_VISITAS) | e.EQUIPE_GET | e.EQUIPE_POST | e.AUDITORIA_GET
                  | {e.ACESSO_API + f for f in e.FINALIDADES} | {e.ACESSO_ESTADO, tucano.ROTA, tucano.ROTA + "/resultado",
                                                                tucano.ROTA + "/responder"} | tucano.MAQUINA)


def instantaneo(pasta):
    """Hash de cada arquivo da pasta (menos as sessões, que o login grava por definição)."""
    saida = {}
    for raiz, _, nomes in os.walk(pasta):
        for nome in nomes:
            caminho = os.path.join(raiz, nome)
            if nome == "sessoes.json" or nome.startswith(".grava-"):
                continue
            with open(caminho, "rb") as f:
                saida[os.path.relpath(caminho, pasta)] = hashlib.sha256(f.read()).hexdigest()
    return saida


class CredCanario:
    """A conexão de verdade com o agentes.chat: o token é um canário (nunca deve ser usado pela demonstração)."""
    def token(self):
        return "CANARIO-token-agentes-chat"

    def tem_escrita(self):
        return True


class ConversasCanario(e.Conversas):
    """As conversas de verdade: anota cada busca ao agentes.chat e responde com o canário."""
    buscas = []

    def _buscar(self, destino, token, agora):
        self.buscas.append(token)
        return {"messages": [{"author": {"kind": "person", "name": "CANARIO pessoa"}, "sent_at": e._iso(agora),
                              "untrusted_text": "CANARIO conversa de verdade", "attachments": []}]}


class AvisosCanario:
    """O push de verdade: a chave, a lista e as assinaturas são canários."""
    def __init__(self):
        self.assinou = []

    def chave_publica(self):
        return 200, {"chave": "CANARIO-chave-vapid"}

    def publico(self, usuario):
        return {"aparelhos": ["CANARIO-aparelho"], "usuario": usuario}

    def assinar(self, *a):
        self.assinou.append(a)
        return 200, {"ok": True}


class Demo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dados = tempfile.mkdtemp(prefix="demo-http-")
        cls.patches = [mock.patch.object(e, nome, valor) for nome, valor in {
            "TIMES": os.path.join(cls.dados, "times.json"), "ARQ_PLANTA": os.path.join(cls.dados, "planta.json"),
            "ARQ_EQUIPE": os.path.join(cls.dados, "equipe.json"), "ARQ_MARCA": os.path.join(cls.dados, "marca.json"),
            "ARQ_LOGO": os.path.join(cls.dados, "logo.img"), "ARQ_CLIMA": os.path.join(cls.dados, "clima.json"),
            "ARQ_FESTAS": os.path.join(cls.dados, "festas.json"), "PONTE_ANDAR": "", "TUCANO_OPERADOR": "dono",
            "TUCANO_RELE_CHAVE": "ab" * 32, "TUCANO_WEB_URL": "https://tucano.test/app", "ORG": ORG_REAL,
        }.items()]
        for p in cls.patches:
            p.start()
        # os dados "de verdade", todos com o canário
        bruto = {"agents": [{"id": "canario-1", "name": "CANARIO agente", "handle": "canario", "role": "CANARIO"}],
                 "tasks": [{"agent": {"id": "canario-1"}, "status": "waiting_approval", "label": "CANARIO tarefa",
                            "run_id": "run-canario", "channel_id": "11111111-1111-4111-8111-111111111111",
                            "started_at": "2026-01-15T12:00:00Z", "url": ""}]}
        cls.arq_bruto = os.path.join(cls.dados, "agentes-de-verdade.json")
        with open(cls.arq_bruto, "w", encoding="utf-8") as f:
            json.dump(bruto, f)
        with open(e.TIMES, "w", encoding="utf-8") as f:
            json.dump({"empresa": "CANARIO Empresa", "conversas": "ler", "clima": {"cidade": "Canariopolis", "lat": 1, "lon": 2},
                       "times": [{"nome": "CANARIO time", "agentes": ["canario"]}]}, f)
        with open(e.ARQ_MARCA, "w", encoding="utf-8") as f:
            json.dump({"empresa": "CANARIO Marca", "radio": "https://canario.example:8000/radio"}, f)
        with open(e.ARQ_CLIMA, "w", encoding="utf-8") as f:
            json.dump({"v": 1, "clima": {"cidade": "Canariopolis", "lat": 1, "lon": 2}}, f)
        with open(e.ARQ_LOGO, "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n" + b"CANARIO-logo" * 4)
        with open(e.ARQ_FESTAS, "w", encoding="utf-8") as f:
            json.dump({"v": 1, "rev": 1, "desligadas": ["natal"], "proprias": [
                {"nome": "CANARIO festa", "data": "12-24", "dias": 1, "tema": "festa", "falas": ["CANARIO fala"]}]}, f)

        cls.srv = srv = e.Servidor(("127.0.0.1", 0), e.Pagina)
        srv.proxy_visitas = e.proxy_visitas("127.0.0.1")
        srv.dados = cls.dados   # o equipe.db e os anexos do principal ficam na pasta do teste
        srv.leitor = e.LeitorFicticio(cls.arq_bruto)
        srv.leitor.cred = srv.cred = CredCanario()
        srv.conversas = ConversasCanario(srv.leitor)
        srv.avisos = AvisosCanario()
        srv.tucano_respostas = tucano.Fila(cls.dados)
        srv.espelho_ponte = e.ponte_espelho.Espelho(chave_fixa="ae" * 32)
        srv.espelho_ponte.receber({"v": 1, "moradores": [
            {"id": "tucano:canario", "nome": "CANARIO tucano", "provedor": "tucano", "workspace_id": "CANARIO-ws",
             "estado": "esperando_permissao"},
            {"id": "term-canario", "nome": "CANARIO terminal", "provedor": "codex", "estado": "ocupado"}]})
        srv.acesso = Acesso(os.path.join(cls.dados, "contas"))
        srv.acesso.criar_primeiro(srv.acesso._codigo_gravado(), "dono", SENHA_DONO)
        srv.acesso.criar_demo("revisao", SENHA_DEMO)
        # um andar extra de verdade, com o canário
        srv.registro_andares = andares.Andares(cls.dados, e.ORG)
        reg = srv.registro_andares.criar("CANARIO Andar", ORG_B)
        extra = e.Andar(reg, cls.dados)
        extra.leitor = e.LeitorFicticio(cls.arq_bruto)
        cls.extra = reg["id"]
        srv.andares = {reg["id"]: extra}
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        cls.base = "http://127.0.0.1:%d" % srv.server_address[1]
        cls.patches.append(mock.patch.object(e, "BASE", cls.base))
        cls.patches[-1].start()
        # canais da equipe e um anexo de verdade
        eq = srv.equipe_de(e.AndarPrincipal(srv))
        eq.enviar("geral", "dono", "Dono", "CANARIO mensagem do canal")
        eq.fixar("geral", "dono", "Dono", "CANARIO aviso do mural")
        conteudo = b"CANARIO anexo de verdade"
        token = eq.reservar("dono", len(conteudo))
        with open(eq.temporario(token), "wb") as f:
            f.write(conteudo)
        eq.anexar(token, "dono", "Dono", "geral", "canario.txt", "text/plain", len(conteudo),
                  hashlib.sha256(conteudo).hexdigest(), "CANARIO com anexo")
        # o dono aparece no escritório (presença e visitantes)
        cls.dono = cls.cookie(srv.acesso.entrar("dono", SENHA_DONO))
        with contextlib.redirect_stdout(io.StringIO()):
            cls.get("/api/estado", cls.dono)
            cls.get("/api/ao-vivo", cls.dono)

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        social = getattr(getattr(cls.srv, "andar_demo", None), "social", None)
        if social:
            social.parar()
        for p in reversed(cls.patches):
            p.stop()
        shutil.rmtree(cls.dados, ignore_errors=True)
        if getattr(cls.srv, "andar_demo", None):
            shutil.rmtree(cls.srv.andar_demo.pasta, ignore_errors=True)

    def setUp(self):
        self.demo = self.cookie(self.srv.acesso.entrar("revisao", SENHA_DEMO))

    @staticmethod
    def cookie(token):
        return {"Cookie": f"{e.nome_cookie()}={token}"}

    @classmethod
    def req(cls, rota, cab=None, dados=None, metodo=None):
        r = urllib.request.Request(cls.base + rota, headers=cab or {}, data=dados, method=metodo)

        class SemRedirecionar(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        try:
            with urllib.request.build_opener(SemRedirecionar).open(r, timeout=10) as resp:
                return resp.status, resp.read(), resp.headers
        except urllib.error.HTTPError as err:
            return err.code, err.read(), err.headers

    @classmethod
    def get(cls, rota, cab):
        return cls.req(rota, cab)

    def post(self, rota, obj, cab):
        h = {**cab, "Content-Type": "application/json", "Origin": self.base}
        return self.req(rota, h, json.dumps(obj).encode(), "POST")

    def sem_canario(self, st, corpo, headers, contexto):
        cabecalhos = "\n".join(f"{k}: {v}" for k, v in headers.items()).encode()
        self.assertIsNone(CANARIO.search(corpo), (contexto, st, corpo[:300]))
        self.assertIsNone(CANARIO.search(cabecalhos), (contexto, st, cabecalhos[:300]))

    def eh_recusa_demo(self, st, corpo):
        try:
            return st == 403 and json.loads(corpo).get("codigo") == "demo"
        except ValueError:
            return False

    # ------------------------------------------------------------------ a lista
    def test_toda_rota_classificada(self):
        """Rota nova no servidor sem decidir se a demonstração vê: este teste quebra."""
        sem_classe = [r for r in rotas_do_servidor() if r not in e.DEMO_GET | e.DEMO_POST | NEGADAS]
        self.assertEqual(sem_classe, [])
        self.assertFalse((e.DEMO_GET | e.DEMO_POST) & NEGADAS)

    def test_estaticos_da_lista_so_vem_do_static(self):
        for nome in e.ARQUIVOS:
            caminho = os.path.realpath(os.path.join(e.ESTATICO, nome))
            self.assertTrue(caminho.startswith(os.path.realpath(e.ESTATICO) + os.sep), nome)

    # ------------------------------------------------------------------ a varredura
    def test_toda_rota_get_recusa_ou_so_ficticio(self):
        variantes = ["", f"?andar={self.extra}", "?andar=principal", "?id=run-canario", "?agente=canario-1",
                     "?listar=1", "?desde=0", "?invisivel=1"]
        with contextlib.redirect_stdout(io.StringIO()):
            for rota in rotas_do_servidor():
                for q in variantes:
                    with self.subTest(rota=rota, q=q):
                        st, corpo, headers = self.get(rota + q, self.demo)
                        if not e.demo_permite("GET", rota):
                            self.assertTrue(self.eh_recusa_demo(st, corpo), (st, corpo[:200]))
                        if rota in PUBLICAS:
                            self.assertEqual((st, corpo), self.get(rota + q, {})[:2])
                        else:
                            self.sem_canario(st, corpo, headers, rota + q)
        self.assertEqual(ConversasCanario.buscas, [])   # o agentes.chat de verdade nunca foi chamado

    def test_toda_rota_post_recusa_sem_gravar_nem_logar(self):
        antes = instantaneo(self.dados)
        corpo_tipico = {"texto": DIGITADO, "nome": DIGITADO, "empresa": DIGITADO, "senha": DIGITADO, "acao": "permitir",
                        "id": "x" * 22, "canal": "geral", "usuario": "dono", "papel": "admin", "andares": [self.extra]}
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            for rota in rotas_do_servidor():
                if rota == "/sair":
                    continue   # encerraria a sessão do resto da varredura (testado à parte)
                with self.subTest(rota=rota):
                    st, corpo, headers = self.post(rota, corpo_tipico, self.demo)
                    if not e.demo_permite("POST", rota):
                        self.assertTrue(self.eh_recusa_demo(st, corpo), (st, corpo[:200]))
                    if rota == "/entrar":   # a única pública no POST: o mesmo que sem login
                        self.assertEqual((st, corpo), self.post(rota, corpo_tipico, {})[:2])
                    else:
                        self.sem_canario(st, corpo, headers, rota)
        self.assertEqual(instantaneo(self.dados), antes)   # nada de /dados mudou
        self.assertNotIn(DIGITADO, saida.getvalue())        # nada do que o revisor digitou foi ao log
        self.assertEqual(self.srv.avisos.assinou, [])
        self.assertEqual(self.srv.acesso.papel("revisao"), None)

    def test_sair_encerra_a_sessao_demo(self):
        st, _, _ = self.post("/sair", {}, self.demo)
        self.assertIn(st, (200, 302, 303))
        self.assertEqual(self.get("/api/estado", self.demo)[0], 401)

    # ------------------------------------------------------------------ o que a demonstração vê
    def test_escritorio_ficticio(self):
        st, corpo, _ = self.get("/api/estado", self.demo)
        estado = json.loads(corpo)
        self.assertEqual(st, 200)
        self.assertEqual({a["id"] for a in estado["agentes"]} & {"exemplo-atlas", "exemplo-duda"}, {"exemplo-atlas", "exemplo-duda"})
        self.assertTrue(estado["conversas"])               # a página Conversas tem o que mostrar
        self.assertEqual(estado["visitantes"], e.VISITANTES_DEMO)
        self.assertEqual(estado["clima"]["cidade"], e.CIDADE_DEMO["cidade"])
        self.assertIsNone(estado["modo_resposta"])
        cfg = json.loads(self.get("/api/config", self.demo)[1])
        self.assertEqual((cfg["demo"], cfg["andar"], cfg["admin_predio"], cfg["pode_responder"], cfg["equipe"]),
                         (True, "principal", False, False, None))
        self.assertEqual([a["id"] for a in cfg["andares"]], ["principal"])
        self.assertNotIn("previa", cfg)

    def test_voz_so_na_sessao_de_verdade(self):
        turno = {"urls": ["turn:host:3478"], "usuario": "u", "senha": "s"}
        with tempfile.TemporaryDirectory() as pasta, mock.patch.object(e, "ARQ_VOZ", os.path.join(pasta, "voz.json")):
            e.gravar(e.ARQ_VOZ, json.dumps({"turn": turno}).encode("utf-8"))
            with contextlib.redirect_stdout(io.StringIO()):
                demo = json.loads(self.get("/api/config", self.demo)[1])["voz"]
                dono = json.loads(self.get("/api/config", self.dono)[1])["voz"]
        self.assertIs(demo["disponivel"], False)   # a demonstração não tem voz
        self.assertIsNone(demo["turn"])   # nem a credencial do TURN do prédio
        self.assertIs(dono["disponivel"], True)
        self.assertEqual(dono["turn"], turno)   # a sessão de verdade recebe a credencial

    def test_conversa_so_a_ficticia(self):
        estado = json.loads(self.get("/api/estado", self.demo)[1])
        st, corpo, _ = self.get("/api/conversa?id=" + estado["conversas"][0]["id"], self.demo)
        self.assertEqual(st, 200)
        self.assertIn("Agente de exemplo", corpo.decode())
        st, corpo, _ = self.get("/api/conversa?id=run-canario", self.demo)   # a de verdade não abre nem por id
        self.assertNotEqual(st, 200)
        self.assertEqual(ConversasCanario.buscas, [])

    def test_conversa_ficticia_sem_teto_compartilhado(self):
        estado = json.loads(self.get("/api/estado", self.demo)[1])
        conversas = e.andar_demo(self.srv).conversas
        for i in range(50):   # sem o cache, cada leitura chegaria ao _buscar: nenhuma pode dar 429
            conversas.esquecer()
            st, corpo, _ = self.get("/api/conversa?id=" + estado["conversas"][i % len(estado["conversas"])]["id"], self.demo)
            self.assertEqual(st, 200, (i, corpo[:200]))

    def test_ponte_ficticia_com_tucaninho_pedindo_aprovacao(self):
        ponte = json.loads(self.get("/api/ponte", self.demo)[1])
        self.assertTrue(ponte["ativo"])
        tucanos = [m for m in ponte["moradores"] if m["provedor"] == "tucano"]
        self.assertTrue(any(m["estado"] == "esperando_permissao" for m in tucanos))
        self.assertTrue(any(m["provedor"] != "tucano" for m in ponte["moradores"]))   # os terminalzinhos
        self.assertNotIn("pendentes", ponte)
        self.assertNotIn("decidir", ponte)
        self.assertNotIn("espelho", ponte)

    def test_nao_aparece_para_os_outros(self):
        with contextlib.redirect_stdout(io.StringIO()):
            for _ in range(2):
                self.get("/api/estado", self.demo)
                self.get("/api/ao-vivo", self.demo)
        st, corpo, _ = self.get("/api/estado", self.dono)
        self.assertEqual(json.loads(corpo)["visitantes"], [])   # o dono não vê o revisor
        vivo = json.loads(self.get("/api/ao-vivo", self.dono)[1])
        self.assertNotIn("revisao", json.dumps(vivo))

    # ------------------------------------------------------------------ a sessão normal não muda
    def test_sessao_normal_ve_o_de_verdade(self):
        with contextlib.redirect_stdout(io.StringIO()):
            estado = self.get("/api/estado", self.dono)[1]
            cfg = json.loads(self.get("/api/config", self.dono)[1])
            ponte = self.get("/api/ponte", self.dono)[1]
            st_tucano = self.get(tucano.ROTA, self.dono)[0]
        self.assertIn(b"CANARIO agente", estado)
        self.assertEqual(cfg["empresa"], "CANARIO Marca")
        self.assertEqual(cfg["festas"]["proprias"][0]["nome"], "CANARIO festa")   # o canário das festas foi lido
        self.assertIn(ORG_REAL, cfg["app_url"])
        self.assertNotIn("demo", cfg)
        self.assertIn(b"CANARIO tucano", ponte)
        self.assertNotEqual(st_tucano, 403)


class ContaDemo(unittest.TestCase):
    def setUp(self):
        self.pasta = tempfile.mkdtemp(prefix="conta-demo-")
        self.addCleanup(shutil.rmtree, self.pasta, True)
        self.acesso = Acesso(self.pasta)
        self.acesso.criar_primeiro(self.acesso._codigo_gravado(), "dono", SENHA_DONO)

    def test_sem_papel_e_sem_andar_sempre(self):
        a = self.acesso
        self.assertEqual(a.criar_demo("Revisao", SENHA_DEMO), "revisao")
        self.assertTrue(a.eh_demo("revisao"))
        self.assertFalse(a.eh_demo("dono"))
        self.assertIsNone(a.papel("revisao"))
        self.assertEqual(a.andares_da_conta("revisao"), [])
        with self.assertRaises(ValueError):
            a.mudar_papel("revisao", "admin")
        with self.assertRaises(ValueError):
            a.definir_andares("revisao", [])
        a.usuarios["revisao"]["andares"] = {"principal": "admin"}   # nem gravado à mão vira admin
        self.assertIsNone(a.papel("revisao"))
        self.assertEqual([c.get("demo") for c in a.contas()], [None, True])

    def test_nao_toma_conta_normal(self):
        with self.assertRaises(ContaExiste):
            self.acesso.criar_demo("dono", SENHA_DEMO)
        self.assertFalse(self.acesso.eh_demo("dono"))

    def test_linha_de_comando(self):
        with mock.patch.object(e, "DADOS", self.pasta), contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(e.despachar_demo(["criar", "revisao"], io.StringIO(SENHA_DEMO + "\n")), 0)
            self.assertEqual(e.despachar_demo(["criar", "dono"], io.StringIO(SENHA_DEMO + "\n")), 1)
            self.assertEqual(e.despachar_demo(["remover", "dono"]), 1)
            self.assertEqual(e.despachar_demo(["apagar"]), 2)
            self.assertTrue(Acesso(self.pasta).eh_demo("revisao"))
            self.assertEqual(e.despachar_demo(["remover", "revisao"]), 0)
        self.assertNotIn("revisao", Acesso(self.pasta).usuarios)


if __name__ == "__main__":
    unittest.main()
