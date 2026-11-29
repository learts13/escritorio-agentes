# Copyright (C) 2026 Dev Maniac's
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cerimônias WebAuthn vinculadas à sessão. A biblioteca verifica a prova criptográfica."""
import base64
from dataclasses import dataclass
import json
import re
import secrets
import time
from urllib.parse import urlsplit

from acesso import MAX_CREDENCIAIS, _validar_nome

try:
    import webauthn
    from webauthn.helpers.exceptions import WebAuthnException
    from webauthn.helpers.structs import (
        AuthenticatorAttachment, AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
        ResidentKeyRequirement, UserVerificationRequirement,
    )
except ImportError:  # instalações anteriores ao pacote continuam com senha
    webauthn = None


class Indisponivel(ValueError):
    pass


@dataclass
class Desafio:
    id: str
    prova: bytes
    expira: float
    usuario: str
    handle: str
    prazo: int | None
    rotulo: str | None
    usado: bool = False


def codificar(dados):
    return base64.urlsafe_b64encode(dados).rstrip(b"=").decode("ascii")


def decodificar(valor):
    if not isinstance(valor, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", valor):
        raise ValueError("Codificação inválida.")
    dados = base64.urlsafe_b64decode(valor + "=" * (-len(valor) % 4))
    if codificar(dados) != valor:
        raise ValueError("Codificação inválida.")
    return dados


def credenciais(config):
    lista = config.get("credenciais", [])
    if not isinstance(lista, list):
        return []
    validas = []
    for c in lista:
        try:
            if (decodificar(c["id"]) and decodificar(c["chave"]) and type(c["contador"]) is int
                    and 0 <= c["contador"] <= 0xffffffff and isinstance(c["rotulo"], str)
                    and type(c["criada"]) is int and (c["ultimo_uso"] is None or type(c["ultimo_uso"]) is int)):
                validas.append(c)
        except (ValueError, KeyError, TypeError):
            continue
    return validas


def handle_valido(config):
    valor = config.get("user_handle")
    try:
        return valor if len(decodificar(valor)) == 32 else None
    except ValueError:
        return None


def config_de(acesso, usuario):
    c = acesso.usuarios[usuario].get("trava")
    return c if isinstance(c, dict) else {}


def rp(origem):
    url = urlsplit(origem)
    if url.scheme == "https" or (url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1")):
        return url.hostname
    return None


def disponivel(origem):
    return webauthn is not None and rp(origem) is not None


def estado_publico(acesso, token, origem, listar=False):
    with acesso.trava:
        usuario = acesso.sessao(token)
        dados = acesso.estado(token)
        config = config_de(acesso, usuario)
        lista = credenciais(config)
        ativa = dados["estado"] == "ativa"
        dados["webauthn_disponivel"] = disponivel(origem) and (ativa or bool(lista and handle_valido(config)))
        if listar and ativa:
            dados["credenciais"] = [{k: c[k] for k in ("id", "rotulo", "criada", "ultimo_uso")} for c in lista]
        return dados


def opcoes(acesso, token, geracao, origem, finalidade, dados):
    if not disponivel(origem):
        raise Indisponivel("Desbloqueio com dispositivo indisponível neste endereço.")
    cadastro = finalidade == "cadastro"
    if cadastro:
        rotulo = _validar_nome(dados["rotulo"])
        acesso.conferir_senha_sessao(token, geracao, dados["senha"])
    with acesso.trava:
        usuario, _, estado, prazo = acesso._conferir_estado(token, geracao, not cadastro)
        config = config_de(acesso, usuario)
        lista = credenciais(config)
        descritores = [PublicKeyCredentialDescriptor(id=decodificar(c["id"])) for c in lista]
        handle = handle_valido(config)
        if cadastro:
            if len(lista) >= MAX_CREDENCIAIS:
                raise ValueError("Revogue um dispositivo antes de cadastrar outro.")
            prazo_pendente = dados.get("timeout_s") if prazo is None else None
            if prazo is None and prazo_pendente is None:
                raise ValueError("Escolha o tempo de bloqueio.")
            if not handle:
                handle = codificar(secrets.token_bytes(32))
        else:
            if not lista or not handle:
                raise Indisponivel("Nenhum dispositivo disponível. Use a senha.")
            prazo_pendente, rotulo = None, None
        d = Desafio(secrets.token_urlsafe(24), secrets.token_bytes(32), acesso.relogio() + 120,
                    usuario, handle, prazo_pendente, rotulo)
        if cadastro:
            public_key = webauthn.generate_registration_options(
                rp_id=rp(origem), rp_name="Firmópolis", user_name=usuario, user_id=decodificar(handle),
                challenge=d.prova, timeout=120000, exclude_credentials=descritores,
                authenticator_selection=AuthenticatorSelectionCriteria(
                    authenticator_attachment=AuthenticatorAttachment.PLATFORM,
                    resident_key=ResidentKeyRequirement.PREFERRED,
                    user_verification=UserVerificationRequirement.REQUIRED))
        else:
            public_key = webauthn.generate_authentication_options(
                rp_id=rp(origem), challenge=d.prova, timeout=120000, allow_credentials=descritores,
                user_verification=UserVerificationRequirement.REQUIRED)
        estado.desafios[finalidade] = d
        return {"cerimonia": d.id, "publicKey": json.loads(webauthn.options_to_json(public_key))}


def conferir_formato(credencial, cadastro):
    campos = {"id", "rawId", "type", "response"}
    opcionais = {"authenticatorAttachment", "clientExtensionResults"}
    if not isinstance(credencial, dict) or not campos <= credencial.keys() <= campos | opcionais:
        raise ValueError("Credencial inválida.")
    if credencial.get("authenticatorAttachment") not in (None, "platform"):
        raise ValueError("Use o autenticador do dispositivo.")
    if credencial.get("clientExtensionResults", {}) != {}:
        raise ValueError("Extensão inesperada.")
    resposta = credencial["response"]
    obrigatorios = {"clientDataJSON", "attestationObject"} if cadastro else {
        "clientDataJSON", "authenticatorData", "signature"}
    opcionais = {"transports"} if cadastro else {"userHandle"}
    if not isinstance(resposta, dict) or not obrigatorios <= resposta.keys() <= obrigatorios | opcionais:
        raise ValueError("Resposta do dispositivo inválida.")
    dados_cliente = json.loads(decodificar(resposta["clientDataJSON"]))
    if not isinstance(dados_cliente, dict) or dados_cliente.get("crossOrigin", False) is not False or "topOrigin" in dados_cliente:
        raise ValueError("Abra o Firmópolis diretamente para usar o dispositivo.")
    if decodificar(credencial["id"]) != decodificar(credencial["rawId"]):
        raise ValueError("Identificador de credencial inválido.")
    for k in obrigatorios:
        decodificar(resposta[k])
    return resposta


def invalidar_desafio(acesso, token, geracao, finalidade):
    with acesso.trava:
        _, _, estado, _ = acesso._conferir_estado(token, geracao, finalidade == "dispositivo")
        estado.desafios.pop(finalidade, None)


def confirmar(acesso, token, geracao, origem, finalidade, dados, formato_valido):
    cadastro = finalidade == "cadastro"
    with acesso.trava:
        usuario, chave, estado, _ = acesso._conferir_estado(token, geracao, not cadastro)
        d = estado.desafios.get(finalidade)
        if not d or d.usado:
            raise ValueError("O pedido venceu. Tente novamente.")
        d.usado = True
        if not formato_valido or d.id != dados["cerimonia"] or d.expira <= acesso.relogio():
            raise ValueError("O pedido venceu ou é inválido. Tente novamente.")
        config = config_de(acesso, usuario)
        lista = credenciais(config)
    if not disponivel(origem):
        raise Indisponivel("Desbloqueio com dispositivo indisponível.")
    credencial = dados["credencial"]
    try:
        resposta = conferir_formato(credencial, cadastro)
        parametros = dict(credential=credencial, expected_challenge=d.prova, expected_rp_id=rp(origem),
                          expected_origin=origem, require_user_verification=True)
        if cadastro:
            resultado = webauthn.verify_registration_response(**parametros)
            if resultado.fmt != "none":
                raise ValueError("Atestação inesperada.")
            anterior = None
        else:
            anterior = next((c for c in lista if c["id"] == credencial["id"]), None)
            if anterior is None or resposta.get("userHandle") not in (None, d.handle):
                raise ValueError("Dispositivo não cadastrado para esta conta.")
            resultado = webauthn.verify_authentication_response(
                **parametros, credential_public_key=decodificar(anterior["chave"]),
                credential_current_sign_count=anterior["contador"])
    except (WebAuthnException, ValueError, TypeError, KeyError, IndexError, OverflowError, RecursionError) as exc:
        raise ValueError("Não foi possível verificar o dispositivo. Tente novamente ou use a senha.") from exc
    with acesso.trava:
        usuario, chave, estado, prazo = acesso._conferir_estado(token, geracao, not cadastro)
        if estado.desafios.get(finalidade) is not d or usuario != d.usuario or d.expira <= acesso.relogio():
            raise ValueError("O pedido venceu. Tente novamente.")
        config = config_de(acesso, usuario)
        lista = credenciais(config)
        agora = int(time.time())
        if cadastro:
            id_ = codificar(resultado.credential_id)
            if any(c["id"] == id_ for c in lista) or len(lista) >= MAX_CREDENCIAIS:
                raise ValueError("Dispositivo já cadastrado ou limite atingido.")
            transportes = resposta.get("transports", [])
            permitidos = ("internal", "usb", "nfc", "ble", "hybrid", "smart-card")
            if not isinstance(transportes, list) or any(t not in permitidos for t in transportes):
                raise ValueError("Transportes inválidos.")
            nova = {"id": id_, "chave": codificar(resultado.credential_public_key),
                    "contador": resultado.sign_count, "rotulo": d.rotulo, "transportes": list(dict.fromkeys(transportes)),
                    "criada": agora, "ultimo_uso": None}
            nova_config = {**config, "user_handle": d.handle, "credenciais": [*lista, nova],
                           "timeout_s": prazo if prazo is not None else d.prazo}
            if prazo is None:
                acesso._atualizar_trava(usuario, chave, nova_config)
            else:
                acesso._gravar_usuarios({**acesso.usuarios, usuario: {**acesso.usuarios[usuario], "trava": nova_config}})
            return None
        atual = next((c for c in lista if c["id"] == anterior["id"]), None)
        if atual != anterior or config.get("user_handle") != d.handle:
            raise ValueError("O dispositivo mudou. Tente novamente.")
        nova = {**atual, "contador": resultado.new_sign_count, "ultimo_uso": agora}
        nova_config = {**config, "credenciais": [nova if c == atual else c for c in lista]}
        acesso._gravar_usuarios({**acesso.usuarios, usuario: {**acesso.usuarios[usuario], "trava": nova_config}})
        return acesso._nova_sessao(usuario, chave)
