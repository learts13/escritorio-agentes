# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Plano privado por conta e andar. O servidor arbitra as edições e a retirada única.
A ponte do computador é a única que conhece chaves e destinos dos provedores.
"""
import hashlib
import json
import os
import re
import secrets
import time

from acesso import ANDAR_OK, ANDAR_PRINCIPAL, gravar

CORES = ("#eb7957", "#648be1", "#48b993", "#e6ad48", "#ac80df", "#e26b97")
ACOES = ("criar", "bloquear", "liberar", "transferir", "entregar", "equipe", "reunir")
EXECUCAO = ("programar", "reservar", "resultado")
FALHAS = ("desligado", "invalido", "ocupado", "recusado", "ausente", "cota")
LIMITE = 1024 * 1024
JANELA = 90_000


class Conflito(ValueError):
    """A ação deixou de ser válida para a revisão atual."""


def exigir(condicao):
    if not condicao:
        raise ValueError("operação inválida")


def texto(v, n=512):
    return isinstance(v, str) and bool(v.strip()) and len(v.encode("utf-16-le")) <= 2 * n and v.isprintable()


def grupo(ids):
    return isinstance(ids, list) and len(ids) <= 24 and all(texto(i) for i in ids) and len(set(ids)) == len(ids)


def fachada(p):
    exigir(isinstance(p, dict) and p.keys() == {"id", "nome", "cor", "estilo"} and texto(p["id"]) and
           texto(p["nome"], 240) and p["cor"] in CORES and p["estilo"] in ("oficina", "torre", "jardim"))


def conferir(plano):
    """Mesmas restrições do cliente. Importação não carrega autorizações nem resultados."""
    exigir(isinstance(plano, dict) and plano.keys() == {"projetos", "tarefas"})
    projetos, tarefas = plano["projetos"], plano["tarefas"]
    exigir(isinstance(projetos, list) and len(projetos) <= 200 and isinstance(tarefas, list) and len(tarefas) <= 500)
    predios, anteriores = set(), set()
    for p in projetos:
        fachada(p)
        exigir(p["id"] not in predios)
        predios.add(p["id"])
    for m in tarefas:
        exigir(isinstance(m, dict) and m.keys() == {"id", "titulo", "depende", "eventos"} and
               texto(m["id"], 64) and m["id"] not in anteriores and texto(m["titulo"], 120) and
               isinstance(m["depende"], str) and (not m["depende"] or m["depende"] in anteriores) and
               isinstance(m["eventos"], list) and 0 < len(m["eventos"]) <= 250)
        anteriores.add(m["id"])
        for i, e in enumerate(m["eventos"]):
            exigir(isinstance(e, dict) and e.get("acao") in ACOES)
            campos = {"em", "acao", "equipe", "projeto", "bloqueada"}
            if e["acao"] == "reunir" and "presentes" in e:
                campos.add("presentes")
                exigir(grupo(e["presentes"]))
            exigir(e.keys() == campos and (e["acao"] == "criar") == (i == 0) and
                   isinstance(e["projeto"], str) and e["projeto"] in predios and grupo(e["equipe"]) and
                   type(e["em"]) is int and 0 <= e["em"] <= 8640000000000000 and type(e["bloqueada"]) is bool)


def bloqueada(m, tarefas):
    return m["eventos"][-1]["bloqueada"] or bool(m["depende"] and tarefas[m["depende"]]["eventos"][-1]["acao"] != "entregar")


def editar(plano, op, agora, tarefas):
    acao = op["acao"]
    exigir(acao in ACOES or acao == "fachada")
    campos = {"acao"}
    if acao in ("fachada", "criar", "transferir"):
        campos.add("projeto")
        p = op.get("projeto")
        fachada(p)
        predios = {q["id"]: q for q in plano["projetos"]}
        predios[p["id"]] = p
        plano["projetos"] = list(predios.values())
    if acao != "fachada":
        campos.add("id")
        mid = op.get("id")
        exigir(texto(mid, 64))
        if acao == "criar":
            exigir(mid not in tarefas)
            campos.update(("titulo", "depende"))
            m = {"id": mid, "titulo": op.get("titulo"), "depende": op.get("depende"), "eventos": []}
            plano["tarefas"].append(m)
            anterior = {"bloqueada": False}
        else:
            exigir(mid in tarefas)
            m = tarefas[mid]
            anterior = m["eventos"][-1]
            exigir(anterior["acao"] != "entregar")
            if acao == "entregar" and bloqueada(m, tarefas):
                raise Conflito()
        e = {**anterior, "acao": acao, "em": agora}
        e.pop("presentes", None)
        if acao in ("criar", "transferir"):
            e["projeto"] = op["projeto"]["id"]
        if acao in ("criar", "equipe", "reunir"):
            campos.add("equipe")
            e["presentes" if acao == "reunir" else "equipe"] = op.get("equipe")
        if acao in ("bloquear", "liberar"):
            e["bloqueada"] = acao == "bloquear"
        m["eventos"].append(e)
    exigir(op.keys() == campos)
    conferir(plano)


def executar(fila, op, tarefas, agora):
    mid, acao = op.get("id"), op["acao"]
    exigir(texto(mid, 64) and mid in tarefas)
    m, x = tarefas[mid], fila.get(mid)
    if acao == "resultado":
        exigir(op.keys() == {"acao", "id", "ticket", "estado", "resposta"} and texto(op["ticket"], 64))
        if not x or x["estado"] != "enviando" or x["ticket"] != op["ticket"]:
            raise Conflito()
        estado, resposta = op["estado"], op["resposta"]
        finais = ("resposta", "working", "needs_approval") if x["provedor"] == "MausBot" else ("recebido", "duplicado")
        exigir(estado in (*finais, *FALHAS, "incerto") and isinstance(resposta, str) and len(resposta) <= 4000 and
               (not resposta or estado == "resposta"))
        x.update(estado=estado, resposta=resposta, em=agora)
        del x["ticket"]
        return None
    if m["eventos"][-1]["acao"] == "entregar":
        raise Conflito()
    if acao == "cancelar":
        exigir(op.keys() == {"acao", "id"})
        if not x or x["estado"] != "agendada":
            raise Conflito()
        del fila[mid]
        return None
    exigir(texto(op.get("vinculo"), 64) and re.fullmatch("[a-f0-9]{64}", op["vinculo"]))
    # Uma sessão sincronizada sem ponte não recebe o valor necessário para autorizar outro envio.
    resumo = hashlib.sha256(op["vinculo"].encode()).hexdigest()
    if acao == "programar":
        exigir(op.keys() == {"acao", "id", "vinculo", "nome", "provedor"} and
               texto(op["nome"], 48) and op["provedor"] in ("MausBot", "OpenBot"))
        if x and x["estado"] not in FALHAS:
            raise Conflito()
        fila[mid] = {"vinculo": resumo, "nome": op["nome"], "provedor": op["provedor"],
                     "estado": "agendada", "em": agora}
        return None
    exigir(acao == "reservar" and op.keys() == {"acao", "id", "vinculo"})
    if not x or x["estado"] != "agendada" or x["vinculo"] != resumo or bloqueada(m, tarefas):
        raise Conflito()
    # Depois do fsync, uma falha de rede é ambígua. Nunca devolver o ticket por GET nem reenfileirar.
    x.update(estado="enviando", em=agora, ticket=secrets.token_hex(16))
    return x["ticket"]


def caminho(pasta, usuario, andar):
    exigir(andar == ANDAR_PRINCIPAL or ANDAR_OK.fullmatch(andar))
    nome = hashlib.sha256(usuario.encode()).hexdigest() + ".json"
    return os.path.join(pasta, "cidade", andar, nome)


def esquecer_conta(pasta, usuario):
    """Inclui andares que saíram do cadastro antes da exclusão da conta."""
    try:
        with os.scandir(os.path.join(pasta, "cidade")) as entradas:
            for d in entradas:
                if (d.name == ANDAR_PRINCIPAL or ANDAR_OK.fullmatch(d.name)) and d.is_dir(follow_symlinks=False):
                    esquecer(pasta, usuario, d.name)
    except FileNotFoundError:
        pass


def esquecer(pasta, usuario, andar):
    try:
        os.unlink(caminho(pasta, usuario, andar))
    except FileNotFoundError:
        pass


def consultar(pasta, usuario, andar, identidade, pedido=None, agora=None):
    """Sob a trava do acesso, uma leitura e no máximo uma substituição atômica."""
    arquivo = caminho(pasta, usuario, andar)
    agora = int(time.time() * 1000) if agora is None else agora
    try:
        with open(arquivo, "rb") as f:
            bruto = f.read(LIMITE + 1)
            exigir(len(bruto) <= LIMITE)
            dados = json.loads(bruto)
        exigir(type(dados["rev"]) is int and isinstance(dados["fila"], dict) and isinstance(dados["plano"], dict))
        for x in dados["fila"].values():
            exigir(isinstance(x, dict) and isinstance(x.get("estado"), str) and type(x.get("em")) is int)
            if x["estado"] == "enviando":
                exigir(texto(x.get("ticket"), 32))
        if dados["dono"] != identidade:
            dados = None
    except FileNotFoundError:
        dados = None
    except (ValueError, TypeError, KeyError, RecursionError) as exc:
        raise OSError("plano ilegível") from exc
    if dados is None:
        dados = {"dono": identidade, "rev": 0, "plano": {"projetos": [], "tarefas": []}, "fila": {}}
    fila, plano = dados["fila"], dados["plano"]
    ticket = None
    for x in fila.values():
        if x["estado"] == "enviando" and agora - x["em"] >= JANELA:
            x["estado"] = "incerto"
            del x["ticket"]
    if pedido is not None:
        op = pedido.get("op")
        exigir(pedido.keys() == {"usuario", "andar", "rev", "op"} and isinstance(op, dict) and
               texto(op.get("acao"), 20) and type(pedido["rev"]) is int)
        acao = op["acao"]
        if pedido["usuario"] != usuario or pedido["andar"] != andar or (acao != "resultado" and pedido["rev"] != dados["rev"]):
            raise Conflito()
        tarefas = {m["id"]: m for m in plano["tarefas"]}
        if acao == "importar":
            exigir(op.keys() == {"acao", "plano"} and not dados["rev"])
            conferir(op["plano"])
            dados["plano"] = op["plano"]
        elif acao in (*EXECUCAO, "cancelar"):
            ticket = executar(fila, op, tarefas, agora)
        else:
            mid = op.get("id")
            exigir(mid is None or texto(mid, 64))
            x = fila.get(mid)
            if x and x["estado"] == "enviando":
                raise Conflito()
            if x and x["estado"] == "agendada" and acao in ("transferir", "equipe", "entregar"):
                del fila[mid]
            editar(plano, op, agora, tarefas)
        dados["rev"] += 1
        corpo = json.dumps(dados, ensure_ascii=False, separators=(",", ":")).encode()
        # Uma edição paralela não pode ocupar o espaço de uma resposta já reservada.
        pendentes = sum(x["estado"] == "enviando" for x in fila.values())
        exigir(len(corpo) + pendentes * 24576 <= LIMITE)
        gravar(arquivo, corpo)
    for x in fila.values():
        x.pop("ticket", None)
    return {"usuario": usuario, "andar": andar, "plano": dados["plano"], "fila": fila, "rev": dados["rev"],
            **({"ticket": ticket} if ticket else {})}
