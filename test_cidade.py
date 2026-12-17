# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Servidor real, duas sessões e um plano privado. Nenhum acesso a provedores."""
import concurrent.futures
import json
import os
import unittest
from unittest import mock

import cidade
import test_membros as tm

ROTA = "/api/cidade"
P = {"nome": "Projeto", "id": "sede", "cor": "#eb7957", "estilo": "torre"}
CRIAR = {"acao": "criar", "id": "a", "titulo": "Revisar", "projeto": P, "equipe": [], "depende": ""}
PROGRAMAR = {"acao": "programar", "id": "a", "nome": "Pesquisa", "provedor": "MausBot", "vinculo": "a" * 64}
RESERVAR = {"acao": "reservar", "id": "a", "vinculo": "a" * 64}


class Cidade(unittest.TestCase):
    setUpClass = classmethod(tm.Membros.setUpClass.__func__)
    tearDownClass = classmethod(tm.Membros.tearDownClass.__func__)
    req = classmethod(tm.Membros.req.__func__)
    cookie = staticmethod(tm.Membros.cookie)
    membro, get, post = tm.Membros.membro, tm.Membros.get, tm.Membros.post

    def setUp(self):
        tm.Membros.setUp(self)
        cidade.esquecer(self.srv.acesso.pasta, "dono", "principal")

    def salvar(self, rev, op, status=200, cab=None, **extras):
        pedido = {"rev": rev, "usuario": "dono", "andar": "principal", "op": op, **extras}
        st, corpo, _ = self.post(ROTA, pedido, cab or self.dono)
        self.assertEqual(st, status, corpo)
        return corpo

    def test_duas_sessoes_uma_reserva(self):
        outra = self.cookie(self.srv.acesso.entrar("dono", tm.SENHA_DONO))
        self.salvar(0, CRIAR)
        self.salvar(0, {**CRIAR, "id": "b"}, 409, outra)
        self.assertEqual(self.get(ROTA, outra)[1]["plano"]["tarefas"][0]["titulo"], "Revisar")
        agendada = self.salvar(1, PROGRAMAR, cab=outra)
        resumo = agendada["fila"]["a"]["vinculo"]
        self.assertNotIn(PROGRAMAR["vinculo"], str(self.get(ROTA, self.dono)))
        self.salvar(2, {**RESERVAR, "vinculo": resumo}, 409)
        pedido = {"rev": 2, "usuario": "dono", "andar": "principal", "op": RESERVAR}
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            respostas = sorted(pool.map(lambda cab: self.post(ROTA, pedido, cab)[:2], [self.dono, outra]), key=lambda r: r[0])
        self.assertEqual([r[0] for r in respostas], [200, 409])
        ticket = respostas[0][1]["ticket"]
        self.assertNotIn("ticket", str(self.get(ROTA, outra)))
        self.salvar(3, {"acao": "entregar", "id": "a"}, 409)
        self.salvar(3, {**CRIAR, "id": "b"})
        fim = {"acao": "resultado", "id": "a", "ticket": ticket, "estado": "resposta", "resposta": "Ok!"}
        self.salvar(3, {**fim, "ticket": "outro"}, 409)
        self.salvar(3, fim)
        self.salvar(3, fim, 409)
        self.salvar(5, PROGRAMAR, 409)
        self.assertEqual(self.get(ROTA, outra)[1]["fila"]["a"]["resposta"], "Ok!")
        self.assertEqual(self.salvar(5, {"acao": "entregar", "id": "a"})["rev"], 6)

    def test_isolamento(self):
        ana = self.membro("cidana")
        self.salvar(0, CRIAR)
        self.assertEqual(self.get(ROTA, ana)[1]["rev"], 0)
        self.assertEqual(self.get(ROTA + "?andar=" + self.extra, self.dono)[1]["rev"], 0)
        self.assertNotEqual(self.get(ROTA + "?andar=" + self.extra, ana)[0], 200)
        self.assertNotEqual(self.get(ROTA, {})[0], 200)
        self.salvar(0, CRIAR, 409, ana)
        self.salvar(0, CRIAR, cab=ana, usuario="cidana")
        self.salvar(1, PROGRAMAR, 403, ana, usuario="cidana")
        self.salvar(1, PROGRAMAR, 409, andar=self.extra)
        self.assertEqual(self.post(ROTA, {}, self.dono, origem="https://outra.invalid")[0], 403)
        self.assertEqual(self.get(ROTA, self.membro("cidana"))[1]["rev"], 0)
        with mock.patch.object(tm.e.Pagina, "_previa", return_value=True):
            self.assertNotEqual(self.get(ROTA, self.dono)[0], 200)

    def test_espera_cancelamento_e_timeout(self):
        self.salvar(0, {**CRIAR, "id": "b"})
        self.salvar(1, {**CRIAR, "depende": "b"})
        self.salvar(2, PROGRAMAR)
        self.salvar(3, RESERVAR, 409)
        self.salvar(3, {"acao": "bloquear", "id": "a"})
        self.salvar(4, {"acao": "entregar", "id": "b"})
        self.salvar(5, RESERVAR, 409)
        self.salvar(5, {"acao": "liberar", "id": "a"})
        self.salvar(6, {**RESERVAR, "vinculo": "b" * 64}, 409)
        self.assertFalse(self.salvar(6, {"acao": "cancelar", "id": "a"})["fila"])
        self.salvar(7, PROGRAMAR)
        self.assertFalse(self.salvar(8, {"acao": "equipe", "id": "a", "equipe": ["um"]})["fila"])
        self.salvar(9, PROGRAMAR)
        reserva = self.salvar(10, RESERVAR)
        pasta = self.srv.acesso.pasta
        arq = cidade.caminho(pasta, "dono", "principal")
        with open(arq) as f:
            dono = json.load(f)["dono"]
        tempo = reserva["fila"]["a"]["em"] + cidade.JANELA
        self.assertEqual(cidade.consultar(pasta, "dono", "principal", dono, agora=tempo)["fila"]["a"]["estado"], "incerto")
        self.salvar(11, RESERVAR, 409)
        self.assertEqual(os.stat(arq).st_mode & 0o077, 0)
        cidade.esquecer(pasta, "dono", "principal")
        self.assertEqual(self.get(ROTA, self.dono)[1]["rev"], 0)

    def test_exclusao_limpa_inclusive_andares_retirados(self):
        cab = self.membro("cidexcluir", [self.extra])
        self.salvar(0, CRIAR, cab=cab, usuario="cidexcluir")
        pasta = self.srv.acesso.pasta
        cidade.consultar(pasta, "cidexcluir", "feecaabb", "teste",
                         {"rev": 0, "usuario": "cidexcluir", "andar": "feecaabb", "op": CRIAR})
        arquivos = [cidade.caminho(pasta, "cidexcluir", andar) for andar in ["principal", "feecaabb"]]
        self.assertTrue(all(os.path.exists(a) for a in arquivos))
        self.salvar(0, CRIAR)
        self.assertEqual(self.post("/api/conta/excluir", {"senha": tm.SENHA, "confirmar": "EXCLUIR"}, cab)[0], 200)
        self.assertFalse(any(os.path.exists(a) for a in arquivos))
        self.assertEqual(self.get(ROTA, self.dono)[1]["rev"], 1)

    def test_importar_plano_acima_de_128_kib(self):
        projetos = [{**P, "id": str(i) + "x" * 500, "nome": "y" * 225} for i in range(190)]
        plano = {"tarefas": [], "projetos": projetos}
        self.assertGreater(len(json.dumps(plano)), tm.e.CORPO_ANTES)
        self.assertEqual(self.salvar(0, {"acao": "importar", "plano": plano})["plano"], plano)

    def test_importar_e_recusar_campos_indevidos(self):
        self.salvar(0, {**CRIAR, "depende": "a"}, 400)
        self.salvar(0, {**CRIAR, "projeto": {**P, "sala": {}}}, 400)
        self.salvar(0, {**CRIAR, "equipe": ["a"] * 2}, 400)
        self.salvar(0, {"acao": "importar", "plano": {"tarefas": [], "projetos": [P], "fila": {}}}, 400)
        importar = {"acao": "importar", "plano": {"tarefas": [], "projetos": [P]}}
        self.salvar(0, importar)
        self.salvar(1, importar, 400)
        self.salvar(1, CRIAR)
        self.salvar(2, {**PROGRAMAR, "url": "destino"}, 400)
        self.salvar(2, {**PROGRAMAR, "provedor": "OpenBot"})
        ticket = self.salvar(3, RESERVAR)["ticket"]
        fim = {"acao": "resultado", "id": "a", "ticket": ticket, "estado": "recebido", "resposta": ""}
        self.salvar(4, {**fim, "estado": "resposta"}, 400)
        self.salvar(4, fim)
        self.salvar(5, PROGRAMAR, 409)
