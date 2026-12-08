# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Sinalização da voz por proximidade (WebRTC): a fila de apresentação entre navegadores, por andar.

O áudio nunca passa por aqui: o servidor só guarda, em memória, as mensagens que um navegador manda para outro
(oferta, resposta, candidato de rede e desligar) e as entrega na leitura seguinte. Sem disco, sem log e sem rede.

- Por andar: um contador seq só da voz e uma fila por pessoa (FILA_MAX mensagens), cada uma vive VIDA segundos.
- O destino precisa estar no andar agora (presentes(andar), função injetada): o andar é a fronteira de segurança.
- Balde de limites por pessoa e por operação: LIMITES (pedidos por segundo, rajada) no envio e LIMITES_LEITURA na leitura; as duas operações não dividem o mesmo balde.
- sair(usuario): a conta saiu ou foi removida; as filas dela somem na hora.
"""
import collections
import threading
import time

TIPOS = ("oferta", "resposta", "candidato", "desligar")
FILA_MAX = 256
VIDA = 60
TEXTO_MAX = 8192
LIMITES = (12, 24)
LIMITES_LEITURA = (4, 8)
_CAMPO = {"oferta": "sdp", "resposta": "sdp", "candidato": "candidato"}


class Limite(Exception):
    """Pedidos demais (o balde da pessoa esvaziou)."""


class Fora(Exception):
    """O destino não está neste andar agora."""


class Voz:
    def __init__(self, presentes, relogio=time.monotonic):
        self.presentes, self.relogio = presentes, relogio
        self.trava = threading.Lock()
        self.andares = {}   # id do andar -> {"seq": int, "filas": {usuario: deque[(instante, msg)]}}
        self.baldes = {}    # chave -> [fichas, instante]: a pessoa no envio, ("leitura", pessoa) na leitura

    def _gastar(self, chave, agora, limites):
        taxa, rajada = limites
        fichas, antes = self.baldes.get(chave, (rajada, agora))
        fichas = min(rajada, fichas + (agora - antes) * taxa)
        if fichas < 1:
            raise Limite("Devagar: pedidos demais em pouco tempo.")
        self.baldes[chave] = [fichas - 1, agora]

    def _andar(self, andar, agora):
        a = self.andares.setdefault(andar, {"seq": 0, "filas": {}})
        for u, fila in list(a["filas"].items()):
            while fila and agora - fila[0][0] >= VIDA:
                fila.popleft()
            if not fila:
                del a["filas"][u]
        if len(self.baldes) > 2048:   # baldes cheios de novo são iguais a não ter balde
            self.baldes = {k: v for k, v in self.baldes.items() if agora - v[1] < 60}
        return a

    def enviar(self, andar, de, para, tipo, dados):
        """Guarda uma mensagem de `de` para `para` no andar. Devolve o seq dela."""
        if tipo not in TIPOS:
            raise ValueError("Tipo de sinal inválido.")
        if not isinstance(dados, dict):
            raise ValueError("Dados inválidos.")
        campo = _CAMPO.get(tipo)
        if campo is None:
            if dados:
                raise ValueError("O desligar não leva dados.")
        else:
            texto = dados.get(campo)
            if set(dados) != {campo} or not isinstance(texto, str) or not texto or len(texto) > TEXTO_MAX:
                raise ValueError("Dados inválidos.")
        agora = self.relogio()
        with self.trava:
            self._gastar(de, agora, LIMITES)
            if para == de or para not in self.presentes(andar):
                raise Fora("Essa pessoa não está neste andar agora.")
            a = self._andar(andar, agora)
            a["seq"] += 1
            msg = {"seq": a["seq"], "de": de, "tipo": tipo, "dados": dados}
            a["filas"].setdefault(para, collections.deque(maxlen=FILA_MAX)).append((agora, msg))
            return a["seq"]

    def receber(self, andar, para, desde):
        """As mensagens de `para` no andar com seq maior que `desde`."""
        if isinstance(desde, bool) or not isinstance(desde, int) or desde < 0:
            desde = 0
        agora = self.relogio()
        with self.trava:
            self._gastar(("leitura", para), agora, LIMITES_LEITURA)   # a leitura não gasta o balde de quem envia
            a = self._andar(andar, agora)
            return {"seq": a["seq"], "sinais": [m for _, m in a["filas"].get(para, ()) if m["seq"] > desde]}

    def sair(self, usuario):
        """A conta saiu ou foi removida: some das filas de todos os andares."""
        with self.trava:
            for a in self.andares.values():
                a["filas"].pop(usuario, None)
