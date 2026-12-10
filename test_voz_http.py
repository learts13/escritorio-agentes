# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""As rotas da voz por HTTP: sem sessão, andar sem acesso, corpo inválido, destino fora do andar, 409, o caminho feliz,
o saguão (o id opaco nos dois sentidos) e o TURN (só o admin do prédio)."""
import json
import os
import shutil
import tempfile
import threading
import unittest
import unittest.mock
import urllib.error
import urllib.request

PASTA = tempfile.mkdtemp(prefix="escritorio-voz-")
os.environ["ESCRITORIO_DADOS"] = PASTA
os.environ["ESCRITORIO_TIMES"] = os.path.join(PASTA, "times.json")
with open(os.environ["ESCRITORIO_TIMES"], "w", encoding="utf-8") as _f:
    json.dump({"conversas": "ler"}, _f)
os.environ["AGENTES_ORG"] = "00000000-0000-4000-8000-000000000000"
import escritorio as e  # noqa: E402
import voz  # noqa: E402


class Acesso:
    """O mínimo que as rotas de andar usam: sessão por token, papel no andar e perfil."""
    def sessao(self, token):
        return {"ana": "ana", "bia": "bia", "caio": "caio"}.get(token)

    def sessao_ativa(self, token, geracao=None):
        return self.sessao(token), 1

    def papel(self, usuario, andar):
        if andar != "principal":
            return None
        return "admin" if usuario == "caio" else "membro"

    def perfil(self, usuario):
        return {"usuario": usuario, "nome": usuario.title(), "avatar": None}

    def precisa_configurar(self):
        return False


class PaginaTeste(e.Pagina):
    def _token(self):   # sem cookie: o token vem do cabeçalho de teste
        return self.headers.get("X-Teste-Token", "")


class Rotas(unittest.TestCase):
    def setUp(self):   # um servidor por teste: o balde da presença (2 por segundo, rajada 4) e a fila da voz não vazam de um teste para o outro
        self.base_anterior = e.BASE
        self.servidor = e.Servidor(("127.0.0.1", 0), PaginaTeste)
        self.servidor.acesso = Acesso()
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

    def pedir(self, rota, corpo=None, token="ana", andar="principal"):
        dados = None if corpo is None else json.dumps(corpo).encode("utf-8")
        sep = "&" if "?" in rota else "?"   # a rota já pode trazer a sua query (o ?desde=)
        req = urllib.request.Request(self.base + rota + (sep + "andar=" + andar if andar else ""), data=dados,
                                     headers={"Content-Type": "application/json", "Origin": self.base, "X-Teste-Token": token})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as x:
            return x.code, json.loads(x.read() or b"{}")

    def marcar(self, usuario, voz=False, aba=None, andar="principal"):
        return self.pedir("/api/presenca", {"x": 10, "y": 20, "destino": None, "sala": "lounge", "olha": "baixo", "voz": voz, "aba": aba},
                          token=usuario, andar=andar)

    def test_sem_sessao_e_andar_sem_acesso(self):
        self.assertEqual(self.pedir("/api/voz/sinais?desde=0", token="")[0], 401)
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "oferta", "dados": {"sdp": "v=0"}}, andar="outro")[0], 404)

    def test_pedido_invalido_e_corpo_grande(self):
        self.assertEqual(self.marcar("ana")[0], 200)
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "grito", "dados": {}})[0], 400)
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "oferta", "dados": {"sdp": "x" * 9000}})[0], 400)
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "oferta", "dados": {"sdp": "x" * 20000}})[0], 413)

    def test_destino_fora_do_andar(self):
        self.assertEqual(self.marcar("ana")[0], 200)   # quem envia precisa estar no andar para o destino ser conferido
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "caio", "tipo": "oferta", "dados": {"sdp": "v=0"}})[0], 404)

    def test_remetente_precisa_estar_no_andar(self):
        self.assertEqual(self.marcar("bia")[0], 200)
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "oferta", "dados": {"sdp": "v=0"}}, token="caio")[0], 403)   # caio tem acesso ao andar, mas não está nele

    def test_caminho_feliz(self):
        self.assertEqual(self.marcar("ana")[0], 200)
        self.assertEqual(self.marcar("bia")[0], 200)
        self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "oferta", "dados": {"sdp": "v=0"}})[0], 200)
        status, corpo = self.pedir("/api/voz/sinais?desde=0", token="bia")
        self.assertEqual(status, 200)
        self.assertEqual([(s["de"], s["tipo"], s["dados"]["sdp"]) for s in corpo["sinais"]], [("ana", "oferta", "v=0")])

    def test_429_do_balde_da_voz(self):
        self.assertEqual(self.marcar("ana")[0], 200)
        self.assertEqual(self.marcar("bia")[0], 200)
        sinal = {"para": "bia", "tipo": "candidato", "dados": {"candidato": "c"}}
        self.servidor.voz.relogio = lambda: 1000.0   # relógio parado: a rajada não se repõe entre os pedidos (12 por segundo)
        for _ in range(voz.LIMITES[1]):   # a rajada inteira, no mesmo instante
            self.assertEqual(self.pedir("/api/voz/sinal", sinal)[0], 200)
        self.assertEqual(self.pedir("/api/voz/sinal", sinal)[0], 429)
        self.assertEqual(self.pedir("/api/voz/sinais?desde=0", token="bia")[0], 200)   # a leitura tem balde próprio

    def test_409_quando_outra_aba_da_mesma_conta_tem_a_voz(self):
        self.assertEqual(self.marcar("ana", voz=True, aba="a1b2c3d4")[0], 200)
        self.assertEqual(self.marcar("ana", voz=True, aba="ffffffff")[0], 409)

    def test_saguao_traduz_o_id_opaco_nos_dois_sentidos(self):
        class Registro:   # no saguão o andar principal é o térreo do prédio
            saguao = True
        self.servidor.registro_andares = Registro()
        try:
            self.assertEqual(self.marcar("ana")[0], 200)
            self.assertEqual(self.marcar("bia")[0], 200)
            _, antes = self.pedir("/api/voz/sinais?desde=0", token="bia")
            self.assertEqual(self.pedir("/api/voz/sinal", {"para": ["bia"], "tipo": "oferta", "dados": {"sdp": "v=0"}})[0], 400)   # destino que não é texto: 400, e não a conexão derrubada
            self.assertEqual(self.pedir("/api/voz/sinal", {"para": "bia", "tipo": "oferta", "dados": {"sdp": "v=0"}})[0], 404)
            self.assertEqual(self.pedir("/api/voz/sinal", {"para": self.servidor.id_pessoa("bia"), "tipo": "oferta",
                                                           "dados": {"sdp": "v=0"}})[0], 200)
            status, corpo = self.pedir("/api/voz/sinais?desde=" + str(antes["seq"]), token="bia")
            self.assertEqual(status, 200)
            self.assertEqual([(s["de"], s["tipo"], s["dados"]["sdp"]) for s in corpo["sinais"]],
                             [(self.servidor.id_pessoa("ana"), "oferta", "v=0")])
        finally:
            self.servidor.registro_andares = None

    def test_config_do_turn_so_para_admin_do_predio(self):
        turno = {"urls": ["turn:host:3478"], "usuario": "u", "senha": "s"}
        self.assertEqual(self.pedir("/api/voz/config", {"turn": turno})[0], 403)   # ana é membro
        self.assertEqual(self.pedir("/api/voz/config", {"turn": turno}, token="caio")[0], 200)
        self.assertTrue(os.path.exists(e.ARQ_VOZ))
        self.assertEqual(e.carregar_voz(), {"turn": turno})
        self.assertEqual(self.pedir("/api/voz/config", {"turn": {"urls": ["http://host"], "usuario": "u", "senha": "s"}},
                                    token="caio")[0], 400)
        self.assertEqual(self.pedir("/api/voz/config", {"turn": None}, token="caio")[0], 200)
        self.assertEqual(e.carregar_voz(), {"turn": None})

    def test_turn_com_disco_cheio(self):
        turno = {"urls": ["turn:host:3478"], "usuario": "u", "senha": "s"}
        with unittest.mock.patch.object(e, "gravar", side_effect=OSError("disco cheio")):
            status, corpo = self.pedir("/api/voz/config", {"turn": turno}, token="caio")
        self.assertEqual(status, 500)
        self.assertIn("erro", corpo)
        self.assertEqual(self.pedir("/api/voz/config", {"turn": turno}, token="caio")[0], 200)


if __name__ == "__main__":
    unittest.main()
