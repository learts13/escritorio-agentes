// Bloqueio imposto pelo servidor. A cobertura entra antes da revalidação e permanece sem rede.
"use strict";

window.AcessoSessao = (() => {
  const raiz = document.documentElement;
  const privado = raiz.classList.contains("acesso-coberto");
  const caminho = "/api/acesso/";
  const rede = window.fetch.bind(window);
  const $ = id => document.getElementById(id);
  const hashDeVolta = /^#[a-z-]+(?:=(?:[0-9a-f]{8}|principal))?$/;
  const voltas = new Set(["/", "/index.html", "/construir.html", "/recepcionista.html", "/visitas-admin.html"]);
  const formas = {
    atividade: "atividade", travar: "travar", preferencia: "preferencia", revogar: "revogar",
    "credencial/opcoes": "cadastro", "credencial/confirmar": "cadastro",
    "desbloquear/opcoes": "dispositivo", "desbloquear/confirmar": "dispositivo", "desbloquear/senha": "senha",
  };
  const canal = "firmopolis-acesso";
  let estado, pedido, bloqueioPendente, prazo, atividade = null, revisao = 0, consultas = 0, ultimoSinal = -Infinity;
  let controle = new AbortController(), pronto;
  const iniciado = new Promise(resolver => { pronto = resolver; });

  function publicar() {
    try { localStorage.setItem(canal, crypto.randomUUID()); } catch (e) { /* a consulta periódica cobre abas sem storage */ }
  }

  function cobrir() {
    if (!privado) return;
    revisao++;
    pedido = null;
    raiz.classList.add("acesso-coberto");
    clearTimeout(prazo);
    clearTimeout(atividade);
    atividade = null;
    controle.abort();
    controle = new AbortController();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    const senha = $("acesso-senha");
    if (senha) senha.value = "";
    window.dispatchEvent(new Event("acesso:suspender"));
  }

  function descartar() {
    window.dispatchEvent(new Event("acesso:descartar"));
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    document.querySelectorAll("textarea, input[type=password], input[type=file], [contenteditable=true]").forEach(campo => {
      if (campo.isContentEditable) campo.textContent = "";
      else campo.value = "";
    });
  }

  function telaTravada() {
    cobrir();
    descartar();
    const destino = new URL("/desbloquear", location.origin);
    if (voltas.has(location.pathname)) destino.searchParams.set("voltar", location.pathname);
    if (location.hash && hashDeVolta.test(location.hash)) destino.hash = location.hash;
    location.replace(destino);
  }

  function voltar() {
    const destino = new URLSearchParams(location.search).get("voltar");
    const hash = hashDeVolta.test(location.hash) ? location.hash : "";
    location.replace((voltas.has(destino) ? destino : "/") + hash);
  }

  async function post(acao, dados, anterior = estado, keepalive = false) {
    const r = await rede(caminho + acao, {
      method: "POST", credentials: "same-origin", cache: "no-store", keepalive,
      headers: { "Content-Type": "application/json", "X-Acesso-CSRF": anterior?.csrf?.[formas[acao]] || "" },
      body: JSON.stringify(dados),
      signal: keepalive ? AbortSignal.timeout?.(15000) : privado ? controle.signal : undefined,
    });
    const resposta = await r.json();
    if (!r.ok) {
      if (privado && !keepalive && (r.status === 423 || r.status === 401)) revalidar();
      throw new Error(resposta.mensagem || "A sessão mudou. Tente novamente.");
    }
    return resposta;
  }

  function atualizar(dados) {
    estado = dados;
    clearTimeout(prazo);
    if (privado && dados.restante_s !== null && !document.hidden) {
      prazo = setTimeout(revalidar, Math.max(0, dados.restante_s * 1000));
    }
  }

  function consultar({ listar = false, atualizarGeracao = false } = {}) {
    if (pedido && !listar && !atualizarGeracao) return pedido;
    const versao = revisao, consulta = ++consultas;
    const atual = () => versao === revisao && consulta === consultas;
    const sinal = controle.signal;
    const operacao = (async () => {
      try {
        if (bloqueioPendente) await bloqueioPendente;
        if (!atual() || (privado && document.hidden)) return null;
        const r = await rede(caminho + "estado" + (listar ? "?listar=1" : ""), { cache: "no-store", signal: sinal });
        const dados = r.ok ? await r.json() : null;
        if (!atual() || (privado && document.hidden)) return null;
        if (r.status === 401) { cobrir(); descartar(); location.replace("/entrar"); return null; }
        if (!dados) throw new Error("Não foi possível conferir a sessão.");
        if (privado && dados.estado === "travada") { telaTravada(); return null; }
        if (!privado && dados.estado === "ativa") { voltar(); return null; }
        if (privado && estado && dados.geracao !== estado.geracao && !atualizarGeracao) {
          cobrir();
          descartar();
          location.reload();
          return null;
        }
        const coberta = raiz.classList.contains("acesso-coberto");
        const politicaMudou = estado && estado.timeout_s !== dados.timeout_s;
        atualizar(dados);
        if (privado && politicaMudou && !coberta) {
          raiz.classList.add("acesso-coberto");
          window.dispatchEvent(new Event("acesso:suspender"));
        }
        if (privado && (coberta || politicaMudou)) {
          raiz.classList.remove("acesso-coberto");
          window.dispatchEvent(new Event("acesso:retomar"));
        }
        pronto();
        return dados;
      } catch (e) {
        if (atual()) {
          cobrir();
          const aviso = $("acesso-cobertura-status");
          if (aviso) aviso.textContent = "Não foi possível confirmar a sessão. Verifique a conexão.";
        }
        return null;
      }
    })();
    pedido = operacao;
    operacao.finally(() => { if (pedido === operacao) pedido = null; });
    return operacao;
  }

  function revalidar() {
    if (privado) cobrir();
    return consultar();
  }

  function pausar() {
    const anterior = estado;
    cobrir();
    if (anterior?.timeout_s === 0 && anterior.estado === "ativa") {
      descartar();
      if (!bloqueioPendente) {
        bloqueioPendente = post("travar", { geracao: anterior.geracao }, anterior, true).then(publicar)
          .catch(() => {}).finally(() => { bloqueioPendente = null; });
      }
    }
  }

  async function sinal() {
    if (!estado?.geracao || document.hidden || raiz.classList.contains("acesso-coberto")) return;
    const anterior = estado;
    ultimoSinal = performance.now();
    try {
      await post("atividade", { geracao: anterior.geracao }, anterior);
      if (estado === anterior && !document.hidden) await consultar();
    } catch (e) {
      if (estado === anterior && !document.hidden && !raiz.classList.contains("acesso-coberto")) revalidar();
    }
  }

  function interagir(ev) {
    if (!ev.isTrusted || document.hidden || !estado?.timeout_s || atividade !== null ||
        raiz.classList.contains("acesso-coberto")) return;
    atividade = setTimeout(() => {
      atividade = null;
      sinal();
    }, Math.max(0, 2000 - (performance.now() - ultimoSinal)));
  }

  if (privado) {
    // Só requisições locais do app. O estado e os sinais usam a função original.
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === "object" && "url" in input ? input.url : input, location.href);
      if (url.origin !== location.origin) return rede(input, init);
      await iniciado;
      if (raiz.classList.contains("acesso-coberto")) throw new DOMException("Sessão em verificação.", "AbortError");
      const signal = init?.signal || (typeof input === "object" ? input.signal : null);
      const sinais = signal && AbortSignal.any ? AbortSignal.any([signal, controle.signal]) : controle.signal;
      const r = await rede(input, { ...init, signal: sinais });
      if (r.status === 423 || (r.status === 401 && url.pathname.startsWith("/api/"))) revalidar();
      return r;
    };
    document.addEventListener("visibilitychange", () => document.hidden ? pausar() : revalidar());
    document.addEventListener("freeze", pausar);
    window.addEventListener("pagehide", pausar);
    window.addEventListener("pageshow", ev => { if (ev.persisted) revalidar(); });
    // popstate não: no Chromium ele dispara a cada troca de # (antes do hashchange) e revalidar ali cobriria a tela e abortaria
    // os pedidos em andamento a cada navegação interna — abrir o Personalizar pelo menu ficaria sem os blocos. O documento é o
    // mesmo, então a sessão também é: ela é conferida na volta do bfcache (pageshow), na visibilidade, no storage, no online e a cada 5 s.
    window.addEventListener("online", revalidar);
    window.addEventListener("storage", ev => { if (ev.key === canal) revalidar(); });
    for (const evento of ["keydown", "pointerdown", "touchstart", "touchmove", "wheel"]) {
      document.addEventListener(evento, interagir, { passive: true, capture: true });
    }
    setInterval(() => {
      if (document.hidden) return;
      if (estado?.timeout_s === 0 && !raiz.classList.contains("acesso-coberto")) sinal();
      else consultar();
    }, 5000);
    consultar();
  }

  async function temAutenticador() {
    try {
      return window.isSecureContext && window.top === window && !!window.PublicKeyCredential &&
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch (e) { return false; }
  }

  const bytes = valor => Uint8Array.from(atob(valor.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const textoBytes = valor => btoa(String.fromCharCode(...new Uint8Array(valor)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  function opcoes(dados, cadastro) {
    const pk = { ...dados, challenge: bytes(dados.challenge) };
    for (const campo of ["allowCredentials", "excludeCredentials"]) {
      if (pk[campo]) pk[campo] = pk[campo].map(c => ({ ...c, id: bytes(c.id) }));
    }
    if (cadastro) pk.user = { ...pk.user, id: bytes(pk.user.id) };
    return pk;
  }

  function prova(c, cadastro) {
    const resposta = { clientDataJSON: textoBytes(c.response.clientDataJSON) };
    if (cadastro) {
      resposta.attestationObject = textoBytes(c.response.attestationObject);
      resposta.transports = c.response.getTransports?.() || [];
    } else {
      resposta.authenticatorData = textoBytes(c.response.authenticatorData);
      resposta.signature = textoBytes(c.response.signature);
      if (c.response.userHandle?.byteLength) resposta.userHandle = textoBytes(c.response.userHandle);
    }
    return { id: c.id, type: c.type, rawId: textoBytes(c.rawId), response: resposta,
      authenticatorAttachment: c.authenticatorAttachment };
  }

  async function cerimonia(prefixo, dados, cadastro) {
    const atual = estado;
    const inicio = await post(prefixo + "/opcoes", dados, atual);
    const publicKey = opcoes(inicio.publicKey, cadastro);
    const sinal = privado ? { signal: controle.signal } : {};
    let c;
    try {
      c = cadastro ? await navigator.credentials.create({ publicKey, ...sinal }) :
        await navigator.credentials.get({ publicKey, ...sinal });
    } catch (e) {
      throw new Error(cadastro ? "Cadastro cancelado ou indisponível. Tente novamente." :
        "Verificação cancelada ou indisponível. Você pode usar sua senha.");
    }
    if (!c) throw new Error("O dispositivo não confirmou a operação.");
    return post(prefixo + "/confirmar", { cerimonia: inicio.cerimonia, credencial: prova(c, cadastro) }, atual);
  }

  function tarefa(form, mensagem, cb) {
    if (form.getAttribute("aria-busy") === "true") return;
    form.setAttribute("aria-busy", "true");
    mensagem.textContent = "Aguarde…";
    return cb().catch(e => { mensagem.textContent = e.message || "Tente novamente."; })
      .finally(() => form.removeAttribute("aria-busy"));
  }

  function montarDesbloqueio() {
    const form = $("acesso-desbloquear"), aparelho = $("acesso-dispositivo");
    if (!form) return;
    const status = $("acesso-retorno");
    const senha = $("acesso-senha");
    $("acesso-titulo").focus();
    async function conferir() {
      const dados = await consultar();
      aparelho.hidden = !(dados?.webauthn_disponivel && await temAutenticador());
      if (!dados) status.textContent = "Sem confirmação da sessão. Verifique a conexão e tente de novo.";
    }
    conferir();
    window.addEventListener("online", conferir);
    window.addEventListener("storage", ev => { if (ev.key === canal) conferir(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) conferir(); });
    const fim = () => { publicar(); voltar(); };
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      const segredo = senha.value;
      senha.value = "";
      tarefa(form, status, async () => {
        if (!await consultar()) throw new Error("Verifique a conexão e tente novamente.");
        await post("desbloquear/senha", { senha: segredo });
        fim();
      });
    });
    aparelho.addEventListener("click", () => tarefa(form, status, async () => {
      if (!await consultar()) throw new Error("Verifique a conexão e tente novamente.");
      await cerimonia("desbloquear", {}, false);
      fim();
    }));
  }

  let preferenciaMontada = false;
  async function abrirPreferencias() {
    const form = $("form-acesso");
    if (!form) return;
    const status = $("acesso-retorno");
    const dados = await consultar({ listar: true });
    if (!dados) return;
    if (dados.previa || window.Brincar?.demo) { form.hidden = true; return; }
    const aparelho = await temAutenticador();
    if (raiz.classList.contains("acesso-coberto")) return;
    const ativo = dados.timeout_s !== null, prazoCampo = $("acesso-prazo"), lista = $("acesso-credenciais");
    const senha = $("acesso-senha"), cadastrar = $("acesso-cadastrar");
    prazoCampo.value = String(dados.timeout_s ?? 300);
    $("acesso-situacao").textContent = ativo ? "Bloqueio ativo nesta conta." : "Bloqueio desativado.";
    $("acesso-salvar").hidden = $("acesso-desativar").hidden = !ativo;
    $("acesso-rotulo-grupo").hidden = cadastrar.hidden = !(aparelho && dados.webauthn_disponivel);
    $("acesso-incompativel").hidden = !cadastrar.hidden;
    $("acesso-campos").hidden = $("acesso-acoes").hidden = !ativo && cadastrar.hidden;
    lista.replaceChildren();
    for (const c of dados.credenciais || []) {
      const linha = document.createElement("li"), rotulo = document.createElement("span");
      const botao = document.createElement("button");
      const data = segundos => new Date(segundos * 1000).toLocaleDateString("pt-BR");
      rotulo.textContent = c.rotulo + " · " + (c.ultimo_uso ? "Usado em " + data(c.ultimo_uso) : "Cadastrado em " + data(c.criada));
      botao.type = "button";
      botao.className = "botao secundario";
      botao.textContent = "Revogar";
      botao.setAttribute("aria-label", "Revogar dispositivo " + c.rotulo);
      botao.addEventListener("click", () => alterar("revogar", { credencial_id: c.id }, "Dispositivo revogado."));
      linha.append(rotulo, botao);
      lista.append(linha);
    }
    form.hidden = false;

    function alterar(acao, campos, sucesso) {
      if (!senha.reportValidity()) return;
      const segredo = senha.value;
      senha.value = "";
      tarefa(form, status, async () => {
        await post(acao, { ...campos, senha: segredo });
        await renovou(sucesso);
        $("acesso-prazo").focus();
      });
    }
    async function renovou(mensagem) {
      cobrir();
      publicar();
      await consultar({ atualizarGeracao: true });
      await abrirPreferencias();
      status.textContent = mensagem;
    }
    if (preferenciaMontada) return;
    preferenciaMontada = true;
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      if (ev.submitter?.id !== "acesso-cadastrar" && estado?.timeout_s !== null) {
        alterar("preferencia", { timeout_s: Number(prazoCampo.value) }, "Tempo salvo.");
        return;
      }
      if (cadastrar.hidden) return;
      const rotulo = $("acesso-rotulo");
      if (!rotulo.value.trim()) {
        status.textContent = "Informe um nome para o dispositivo.";
        rotulo.focus();
        return;
      }
      const dados = { senha: senha.value, rotulo: $("acesso-rotulo").value, timeout_s: Number(prazoCampo.value) };
      senha.value = "";
      tarefa(form, status, async () => {
        await cerimonia("credencial", dados, true);
        $("acesso-rotulo").value = "";
        await renovou("Dispositivo cadastrado.");
        prazoCampo.focus();
      });
    });
    $("acesso-desativar").addEventListener("click", () => {
      if (confirm("Desativar o bloqueio e remover os dispositivos cadastrados no Firmópolis?")) {
        alterar("preferencia", { timeout_s: null }, "Bloqueio desativado.");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    montarDesbloqueio();
    $("acesso-cobertura-tentar")?.addEventListener("click", revalidar);
  });
  const paginaAtiva = () => !raiz.classList.contains("acesso-coberto");
  return { iniciado, abrirPreferencias, revalidar, paginaAtiva,
    ponteDireta: () => estado?.timeout_s === null && paginaAtiva() };
})();
