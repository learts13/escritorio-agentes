# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""voz.py: a fila de sinalização por andar, os tetos, o destino fora do andar e nada fora da memória."""
import ast
import os
import re
import unittest

import voz
from voz import Fora, Limite, Voz

CANDIDATOS_ICE = 27   # candidatos de rede por par, medidos no Chrome 158 desta máquina


class Relogio:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


class Unidade(unittest.TestCase):
    def setUp(self):
        self.r = Relogio()
        self.presentes = {"principal": {"ana", "bia"}}
        self.v = Voz(lambda andar: self.presentes.get(andar, set()), self.r)

    def test_mensagem_chega_so_a_quem_e_para_quem(self):
        self.assertEqual(self.v.enviar("principal", "ana", "bia", "oferta", {"sdp": "v=0"}), 1)
        self.r.t += 1
        self.assertEqual(self.v.receber("principal", "bia", 0), {"seq": 1, "sinais": [
            {"seq": 1, "de": "ana", "tipo": "oferta", "dados": {"sdp": "v=0"}}]})
        self.assertEqual(self.v.receber("principal", "ana", 0)["sinais"], [])   # não é para mim
        self.assertEqual(self.v.receber("outro", "bia", 0)["sinais"], [])      # outro andar
        self.assertEqual(self.v.receber("principal", "bia", 1)["sinais"], [])   # já vi esse seq

    def test_destino_fora_do_andar_e_pedido_invalido(self):
        with self.assertRaises(Fora):
            self.v.enviar("principal", "ana", "caio", "oferta", {"sdp": "v=0"})   # não está no andar
        with self.assertRaises(Fora):
            self.v.enviar("principal", "ana", "ana", "oferta", {"sdp": "v=0"})    # para mim mesmo
        with self.assertRaises(ValueError):
            self.v.enviar("principal", "ana", "bia", "grito", {"sdp": "v=0"})
        with self.assertRaises(ValueError):
            self.v.enviar("principal", "ana", "bia", "oferta", {"sdp": "v=0", "x": 1})
        with self.assertRaises(ValueError):
            self.v.enviar("principal", "ana", "bia", "oferta", {"sdp": "x" * (voz.TEXTO_MAX + 1)})
        with self.assertRaises(ValueError):
            self.v.enviar("principal", "ana", "bia", "desligar", {"sdp": "v=0"})
        self.assertEqual(self.v.receber("principal", "bia", 0)["sinais"], [])   # nada entrou na fila

    def test_dados_que_nao_sao_objeto_e_texto_vazio(self):
        for dados in (None, "v=0", ["v=0"], 7, {"sdp": ""}, {"sdp": None}):
            with self.assertRaises(ValueError):
                self.v.enviar("principal", "ana", "bia", "oferta", dados)
        self.assertEqual(self.v.receber("principal", "bia", 0)["sinais"], [])   # nada entrou na fila

    def test_desligar_nao_leva_dados(self):
        self.assertEqual(self.v.enviar("principal", "ana", "bia", "desligar", {}), 1)
        self.assertEqual(self.v.receber("principal", "bia", 0)["sinais"],
                         [{"seq": 1, "de": "ana", "tipo": "desligar", "dados": {}}])

    def test_desde_invalido_le_desde_o_comeco(self):
        self.v.enviar("principal", "ana", "bia", "oferta", {"sdp": "v=0"})
        for desde in (True, False, "0", -1, 1.5, None):   # o que não é um contador inteiro vale 0
            self.assertEqual(self.v.receber("principal", "bia", desde)["sinais"],
                             [{"seq": 1, "de": "ana", "tipo": "oferta", "dados": {"sdp": "v=0"}}])

    def test_fila_tem_teto_e_mensagem_vence(self):
        for i in range(voz.FILA_MAX + 5):
            self.r.t += 0.1   # 0,1 s por sinal: o balde repõe 12 por segundo e a rajada inteira fica dentro dos 60 s de VIDA
            self.v.enviar("principal", "ana", "bia", "candidato", {"candidato": f"c{i}"})
        sinais = self.v.receber("principal", "bia", 0)["sinais"]
        self.assertEqual(len(sinais), voz.FILA_MAX)
        self.assertEqual(sinais[0]["dados"]["candidato"], "c5")
        self.r.t += voz.VIDA
        self.assertEqual(self.v.receber("principal", "bia", 0)["sinais"], [])

    def test_limite_por_pessoa(self):
        enviados = 0
        with self.assertRaises(Limite):
            for _ in range(voz.LIMITES[1] + 5):
                self.v.enviar("principal", "ana", "bia", "candidato", {"candidato": "c"})
                enviados += 1
        self.assertEqual(enviados, voz.LIMITES[1])   # a rajada
        self.r.t += 1
        self.v.enviar("principal", "ana", "bia", "candidato", {"candidato": "c"})   # repõe 12 por segundo

    def test_leitura_nao_gasta_o_balde_do_envio(self):
        """A leitura (um GET a cada 400 ms) e o envio não dividem o mesmo balde: 8 pares não travam a negociação."""
        for _ in range(voz.LIMITES_LEITURA[1]):
            self.v.receber("principal", "ana", 0)   # a rajada inteira da leitura, no mesmo instante
        self.v.enviar("principal", "ana", "bia", "oferta", {"sdp": "v=0"})   # o envio segue com a rajada dele
        with self.assertRaises(Limite):
            self.v.receber("principal", "ana", 0)   # só a leitura estoura

    def test_leitura_barrada_pelo_balde(self):
        for _ in range(voz.LIMITES_LEITURA[1]):   # a rajada inteira da leitura, no mesmo instante
            self.v.receber("principal", "bia", 0)
        with self.assertRaises(Limite):
            self.v.receber("principal", "bia", 0)
        self.r.t += 1
        self.v.receber("principal", "bia", 0)   # repõe 4 por segundo

    def test_malha_de_8_pares_cabe_na_fila_e_passa_no_balde(self):
        """A malha inteira de uma vez (8 remetentes × 1 oferta e 27 candidatos) passa no balde e cabe na fila de quem recebe."""
        self.presentes["principal"] = {"ana"} | {"p%d" % i for i in range(8)}
        for rodada in range(1 + CANDIDATOS_ICE):
            for i in range(8):
                de = "p%d" % i
                if rodada == 0:
                    self.v.enviar("principal", de, "ana", "oferta", {"sdp": "v=0"})
                else:
                    self.v.enviar("principal", de, "ana", "candidato", {"candidato": "c%d" % rodada})
            self.r.t += 0.09   # o passo do cliente, sem jitter
        sinais = self.v.receber("principal", "ana", 0)["sinais"]
        self.assertEqual(len(sinais), 224)   # se o balde recusar ou a fila evictar, isto falha

    def test_invariante_da_malha(self):
        """O passo do cliente, o balde e o teto da fila têm de caber a malha de 8 pares com os candidatos medidos."""
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "voz.js"), encoding="utf-8") as f:
            texto = f.read()

        def numero(nome):
            achado = re.search(r"\b%s\s*=\s*(\d+)" % nome, texto)
            self.assertIsNotNone(achado, "não achei %s em static/voz.js" % nome)
            return int(achado.group(1))

        passo, jitter, prazo, pares = numero("PASSO_ENVIO"), numero("JITTER"), numero("PRAZO_REENVIO"), numero("MAX_PARES")
        leitura = numero("LEITURA")
        malha = pares * (1 + CANDIDATOS_ICE)
        self.assertLessEqual(1000 / passo, voz.LIMITES[0], "o pico do cliente passa da taxa do balde")
        self.assertLessEqual(1000 / leitura, voz.LIMITES_LEITURA[0], "a leitura do cliente passa da taxa do balde de leitura")
        self.assertLessEqual(malha, voz.FILA_MAX, "a malha não cabe na fila de quem recebe")
        self.assertLessEqual(malha, prazo * 1000 / (passo + jitter / 2), "a malha não sai dentro do prazo")

    def test_poda_dos_baldes_acima_de_2048(self):
        for i in range(2049):   # um balde por pessoa, mesmo de quem não consegue enviar
            with self.assertRaises(Fora):
                self.v.enviar("principal", f"velho{i}", "caio", "oferta", {"sdp": "v=0"})
        self.assertGreater(len(self.v.baldes), 2048)
        self.r.t += 61
        self.v.receber("principal", "bia", 0)   # o próximo pedido do andar poda os baldes parados há 60 s ou mais
        self.assertEqual(set(self.v.baldes), {("leitura", "bia")})

    def test_sair_limpa_a_fila(self):
        self.v.enviar("principal", "ana", "bia", "oferta", {"sdp": "v=0"})
        self.v.sair("bia")
        self.assertEqual(self.v.receber("principal", "bia", 0)["sinais"], [])

    def test_so_memoria(self):
        """Nada de disco, rede, log ou print no módulo: a sinalização nunca sai da memória."""
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "voz.py"), encoding="utf-8") as f:
            arvore = ast.parse(f.read())
        nomes = {n.id for n in ast.walk(arvore) if isinstance(n, ast.Name)} | \
                {n.attr for n in ast.walk(arvore) if isinstance(n, ast.Attribute)}
        importados = {a.name for n in ast.walk(arvore) if isinstance(n, (ast.Import, ast.ImportFrom)) for a in n.names}
        self.assertFalse({"open", "print", "log", "write"} & nomes)
        self.assertEqual(importados, {"collections", "threading", "time"})


if __name__ == "__main__":
    unittest.main()
