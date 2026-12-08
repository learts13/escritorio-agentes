# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Teste local da voz por proximidade, com duas contas fictícias e microfone falso:
python3 -B ferramentas/checar_voz.py [captura.png]   (sai com 1 se algo falhar)"""
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
PASTA = tempfile.mkdtemp(prefix="escritorio-voz-")
os.environ["ESCRITORIO_DADOS"] = PASTA
os.environ["ESCRITORIO_TIMES"] = os.path.join(PASTA, "times.json")   # nunca o times.json de verdade
with open(os.environ["ESCRITORIO_TIMES"], "w", encoding="utf-8") as f:
    f.write('{"conversas": "desligado"}')
import escritorio as e  # noqa: E402
from acesso import Acesso  # noqa: E402

SENHA = secrets.token_urlsafe(24)   # senha descartável, só desta execução
AVATAR = {"color": "sky", "eyes": "round", "accessory": ""}


class Leitor:
    def foto(self):
        return {"agentes": [], "trabalhos": [], "atualizado": None, "erro": None}


servidor = e.Servidor(("127.0.0.1", 0), e.Pagina)
servidor.acesso = Acesso(PASTA)
servidor.leitor = Leitor()
servidor.cred = e.Credenciais(os.path.join(PASTA, "oauth.json"))
servidor.conversas = servidor.respostas = servidor.jornal = servidor.social = servidor.linha = None
servidor.planta = e.Planta(e.ARQ_PLANTA, e.log, lambda dados: e.gravar(e.ARQ_PLANTA, dados))
servidor.visitantes = e.Visitantes()
servidor.avisos = e.criar_avisos()
e.BASE = "http://127.0.0.1:%d" % servidor.server_port

codigo = open(os.path.join(PASTA, "codigo-primeiro-acesso.txt"), encoding="utf-8").read().strip()
servidor.acesso.criar_primeiro(codigo, "dono", SENHA)   # o admin do prédio; quem fala no teste são os dois membros
for usuario, nome in (("ana", "Ana"), ("bia", "Bia")):
    token, _ = servidor.acesso.convidar(nome, [])
    servidor.acesso.aceitar_convite(token, usuario, SENHA, nome, AVATAR)

thread = threading.Thread(target=servidor.serve_forever, daemon=True)
thread.start()
try:
    resultado = subprocess.run(["node", os.path.join(RAIZ, "ferramentas", "checar_voz.mjs"), e.BASE, SENHA, *sys.argv[1:2]], timeout=240)
    sys.exit(resultado.returncode)
finally:
    servidor.shutdown()
    servidor.server_close()
    thread.join()
    shutil.rmtree(PASTA, ignore_errors=True)
