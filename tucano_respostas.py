"""Relé de respostas do Tucano. SQLite guarda somente o recibo; o texto circula em RAM."""
import contextlib
import hmac
import math
import os
import re
import secrets
import sqlite3
import threading
import time
import unicodedata
from collections import deque
from datetime import datetime, timezone
from urllib.parse import urlsplit

ROTA = "/api/ponte/tucano"
MAQUINA = frozenset(ROTA + "/" + nome for nome in ("retirar", "autorizar", "resultado"))
PEDIDO = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
AGENTE = re.compile(r"tucano:[a-zA-Z0-9_-]{1,64}")
CHAVE = re.compile(r"[0-9a-fA-F]{64}")
FINAIS = {
    "enviado": {""},
    "recusado": {"conversa", "chave", "limite", "indisponivel", "revogado"},
    "expirado": {"prazo", "reinicio", "desligado"},
    "indeterminado": {"sem_confirmacao", "reinicio", "desligado"},
}
PRAZO = 45
RETENCAO = 30 * 86400


class Recusa(Exception):
    def __init__(self, status, codigo, espera=None):
        self.status, self.codigo, self.espera = status, codigo, espera


def texto_valido(texto):
    if not isinstance(texto, str) or any(unicodedata.category(c) in {"Cc", "Cf", "Zl", "Zp", "Cs"} for c in texto):
        raise ValueError("texto")
    # Mesmos espaços de borda que unicode.IsSpace, sem os controles já rejeitados.
    texto = unicodedata.normalize("NFC", texto).strip()
    if not 1 <= len(texto) <= 1000 or texto.startswith("/") or len(texto.encode("utf-8")) > 4000:
        raise ValueError("texto")
    return texto


def url_web(valor):
    if not valor.isascii() or re.search(r"[\s\\?#%\x00-\x1f\x7f]", valor):
        return ""
    try:
        url = urlsplit(valor)
        if (valor.startswith("https://") and url.scheme == "https" and url.hostname
                and url.port != 0 and url.username is None and url.password is None
                and re.fullmatch(r"[a-zA-Z0-9.\-:\[\]]+", url.netloc)
                and not re.match(r"/(rpc|mcp)(/|$)", url.path, re.I)
                and not any(p in {".", ".."} for p in url.path.split("/"))):
            return valor
    except ValueError:
        pass
    return ""


class Fila:
    def __init__(self, pasta, relogio=time.time):
        self.arquivo = os.path.join(pasta, "tucano-respostas.db")
        self.agora = relogio
        self.trava = threading.Lock()
        self.pendentes = {}  # pedido -> (agente, texto, prazo, revalidar)
        self.em_curso = None  # (pedido, prazo, revalidar), já sem texto
        self.operador = deque()
        self.escritor = deque()
        self.contato = None
        self.elegiveis = frozenset()
        self.iniciada = False
        self.proxima_limpeza = 0
        self.chave_csrf = secrets.token_bytes(32)

    def csrf(self, sessao, geracao, andar, nonce=None):
        nonce = secrets.token_hex(16) if nonce is None else nonce
        mac = hmac.digest(self.chave_csrf, f"tucano:responder:{sessao}:{geracao}:{andar}:{nonce}".encode(), "sha256")
        return nonce + mac.hex()

    def csrf_confere(self, sessao, geracao, andar, valor):
        return bool(re.fullmatch(r"[0-9a-f]{96}", valor) and
                    hmac.compare_digest(valor, self.csrf(sessao, geracao, andar, valor[:32])))

    @contextlib.contextmanager
    def banco(self):
        try:
            fd = os.open(self.arquivo, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
            with os.fdopen(fd, "rb") as arquivo:
                os.fchmod(arquivo.fileno(), 0o600)
            with contextlib.closing(sqlite3.connect(self.arquivo, timeout=0.25)) as db:
                db.row_factory = sqlite3.Row
                if not self.iniciada:
                    with db:
                        db.execute("""CREATE TABLE IF NOT EXISTS pedidos (
                            pedido_id TEXT PRIMARY KEY, conta TEXT NOT NULL, andar TEXT NOT NULL,
                            agente_id TEXT NOT NULL, criado_em REAL NOT NULL, atualizado_em REAL NOT NULL,
                            estado TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '')""")
                        db.execute("""CREATE INDEX IF NOT EXISTS pedidos_abertos ON pedidos(estado)
                            WHERE estado IN ('fila', 'preparando', 'despachando')""")
                        db.execute("CREATE INDEX IF NOT EXISTS pedidos_retencao ON pedidos(atualizado_em)")
                        db.execute("""UPDATE pedidos SET estado = CASE estado WHEN 'despachando'
                            THEN 'indeterminado' ELSE 'expirado' END, motivo='reinicio', atualizado_em=?
                            WHERE estado IN ('fila', 'preparando', 'despachando')""", (self.agora(),))
                    self.iniciada = True
                with db:
                    yield db
        except (OSError, sqlite3.Error):
            raise Recusa(503, "auditoria") from None

    @staticmethod
    def _mudanca(db, id_, antes, depois, motivo, agora):
        return db.execute("""UPDATE pedidos SET estado=?, motivo=?, atualizado_em=?
            WHERE pedido_id=? AND estado=?""", (depois, motivo, agora, id_, antes)).rowcount == 1

    @staticmethod
    def _linha(db, id_):
        return db.execute("SELECT * FROM pedidos WHERE pedido_id=?", (id_,)).fetchone()

    @staticmethod
    def _publico(linha):
        resposta = {c: linha[c] for c in ("pedido_id", "estado")}
        if linha["motivo"]:
            resposta["motivo"] = linha["motivo"]
        return resposta

    def _varrer(self, agora, desligado=False):
        # O texto e a referência à sessão saem da RAM mesmo quando o disco falha.
        motivo = "desligado" if desligado else "prazo"
        vencidos = [id_ for id_, (_, _, prazo, _) in self.pendentes.items() if desligado or agora >= prazo]
        for id_ in vencidos:
            del self.pendentes[id_]
        curso = self.em_curso
        encerra = curso is not None and (desligado or agora >= curso[1])
        if encerra:
            self.em_curso = None
        # Se uma escrita falhar, a próxima varredura recupera pelo conjunto de IDs ainda vivos.
        vivos = {*self.pendentes}
        if self.em_curso:
            vivos.add(self.em_curso[0])
        with self.banco() as db:
            for linha in db.execute("SELECT pedido_id, estado FROM pedidos WHERE estado IN ('fila','preparando','despachando')"):
                id_, estado = linha
                if id_ not in vivos:
                    if estado == "despachando":
                        self._mudanca(db, id_, estado, "indeterminado", "desligado" if desligado else "sem_confirmacao", agora)
                    else:
                        self._mudanca(db, id_, estado, "expirado", motivo, agora)
            if agora >= self.proxima_limpeza:
                db.execute("DELETE FROM pedidos WHERE atualizado_em < ?", (agora - RETENCAO,))
        if agora >= self.proxima_limpeza:
            self.proxima_limpeza = agora + 3600

    def manutencao(self, desligado=False):
        with self.trava:
            if desligado:
                self.contato = None
                self.elegiveis = frozenset()
            self._varrer(self.agora(), desligado)

    def pronto(self, agente=None):
        with self.trava:
            return (self.contato is not None and self.agora() - self.contato <= 10
                    and (agente is None or agente in self.elegiveis))

    @staticmethod
    def _limite(fila, maximo, agora):
        while fila and agora - fila[0] >= 60:
            fila.popleft()
        if len(fila) >= maximo:
            raise Recusa(429, "limite", max(1, math.ceil(60 - (agora - fila[0]))))
        fila.append(agora)

    @staticmethod
    def _do_autor(linha, conta, andar):
        if linha is None or (linha["conta"], linha["andar"]) != (conta, andar):
            raise Recusa(404, "pedido")

    def pedir(self, id_, conta, andar, agente, texto, revalidar, conferir=lambda: None, exigir_dm=False):
        with self.trava:
            agora = self.agora()
            self._varrer(agora)
            with self.banco() as db:
                linha = self._linha(db, id_)
                if linha:
                    self._do_autor(linha, conta, andar)
                    return self._publico(linha)
                self._limite(self.operador, 5, agora)
                texto = texto_valido(texto)
                conferir()
                if self.contato is None or agora - self.contato > 10:
                    raise Recusa(503, "indisponivel")
                if exigir_dm and agente not in self.elegiveis:
                    raise Recusa(409, "conversa")
                if len(self.pendentes) >= 10:
                    raise Recusa(429, "fila_cheia", 2)
                revalidar()
                db.execute("""INSERT INTO pedidos(pedido_id, conta, andar, agente_id, criado_em, atualizado_em, estado)
                    VALUES (?,?,?,?,?,?,'fila')""", (id_, conta, andar, agente, agora, agora))
            self.pendentes[id_] = (agente, texto, agora + PRAZO, revalidar)
            return {"pedido_id": id_, "estado": "fila"}

    def consultar(self, id_, conta, andar):
        with self.trava:
            self._varrer(self.agora())
            with self.banco() as db:
                linha = self._linha(db, id_)
                self._do_autor(linha, conta, andar)
                return self._publico(linha)

    def retirar(self, pronto, elegiveis=()):
        with self.trava:
            agora = self.agora()
            self.contato = None
            self.elegiveis = frozenset()
            self._varrer(agora, desligado=not pronto)
            if pronto:
                self.contato = agora
                self.elegiveis = frozenset(elegiveis)
            if not pronto or self.em_curso or not self.pendentes:
                return None
            self._limite(self.escritor, 10, agora)
            id_, (agente, texto, prazo, revalidar) = next(iter(self.pendentes.items()))
            with self.banco() as db:
                if not self._mudanca(db, id_, "fila", "preparando", "", agora):
                    raise Recusa(409, "estado")
            del self.pendentes[id_]
            self.em_curso = (id_, prazo, revalidar)
            return {"pedido_id": id_, "agente_id": agente, "texto": texto,
                    "vence_em": datetime.fromtimestamp(prazo, timezone.utc).isoformat()}

    def autorizar(self, id_, trava_acesso=None):
        with self.trava:
            self._varrer(self.agora())
            if not self.em_curso or self.em_curso[0] != id_:
                raise Recusa(409, "estado")
            with trava_acesso or contextlib.nullcontext(), self.banco() as db:
                linha = self._linha(db, id_)
                if not linha or linha["estado"] != "preparando":
                    raise Recusa(409, "estado")
                try:
                    # O chamador guarda a sessão original e a geração da guarda central.
                    self.em_curso[2]()
                except PermissionError:
                    self._mudanca(db, id_, "preparando", "recusado", "revogado", self.agora())
                    revogado = True
                else:
                    revogado = False
                    agora = self.agora()
                    if agora >= self.em_curso[1]:
                        raise Recusa(409, "prazo")
                    if not self._mudanca(db, id_, "preparando", "despachando", "", agora):
                        raise Recusa(409, "estado")
            if revogado:
                self.em_curso = None
                raise Recusa(409, "revogado")
            self.contato = self.agora()

    def resultado(self, id_, estado, motivo):
        if not isinstance(estado, str) or not isinstance(motivo, str) or motivo not in FINAIS.get(estado, ()):
            raise ValueError("resultado")
        with self.trava:
            agora = self.agora()
            self._varrer(agora)
            with self.banco() as db:
                linha = self._linha(db, id_)
                if not linha:
                    raise Recusa(409, "estado")
                antes = linha["estado"]
                if (antes, linha["motivo"]) == (estado, motivo):
                    return
                permitido = {"preparando": {"recusado", "expirado"},
                             "despachando": {"enviado", "indeterminado"}}
                # A ponte autorizou, viu o estado mudar e não enviou: não há o que conferir.
                sem_envio = (antes, estado, motivo) == ("despachando", "recusado", "conversa")
                if motivo in {"reinicio", "desligado", "revogado"} or not (sem_envio or estado in permitido.get(antes, ())):
                    raise Recusa(409, "estado")
                if not self.em_curso or self.em_curso[0] != id_:
                    raise Recusa(409, "estado")
                if not self._mudanca(db, id_, antes, estado, motivo, agora):
                    raise Recusa(409, "estado")
            self.em_curso = None
            self.contato = agora
