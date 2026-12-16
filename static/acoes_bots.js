// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Ações privadas pela ponte deste computador. A sessão só dura enquanto o diálogo
// está aberto. Nenhuma URL, chave do provedor ou id de conversa vem para a página.
"use strict";
window.AcoesBots = (() => {
  const $ = nome => document.getElementById("bots-" + nome);
  const dlg = document.getElementById("dlg-bots"), alvo = $("alvo"), campo = $("texto"), log = $("historico");
  const falhas = {
    desligado: "Nenhum destino liberado para este escritório. Confira a configuração e reconecte.",
    recusado: "O provedor recusou a chave ou o acesso. Confira as permissões no aplicativo.",
    ausente: "Destino ou conversa indisponível. Confira o endereço configurado.",
    ocupado: "O provedor ou a ponte está ocupado. Aguarde um pouco antes de tentar de novo.",
    cota: "Cota de envios ou consultas da ponte atingida neste período. Aguarde a janela virar ou ajuste as cotas.",
    invalido: "O pedido foi recusado. Confira o texto e o destino.",
    incerto: "Não foi possível confirmar a entrega. Confira no aplicativo antes de repetir."
  };
  let canal, pedido, timer, geracao, filtro, atual, mesa;
  const destinos = new Map();
  const aviso = (texto, classe = "") => {
    $("estado").className = "aviso-form " + classe;
    $("estado").textContent = texto;
  };
  function mostrarCotas(c) {
    const box = $("cotas"), txt = $("cotas-txt"), fill = $("cotas-fill");
    if (!box || !txt || !fill) return;
    if (!c || typeof c.envios_dia_max !== "number") { box.hidden = true; return; }
    txt.textContent = "Cotas da ponte · Envios: " + c.envios_min + "/" + c.envios_min_max + " no min · " + c.envios_dia + "/" + c.envios_dia_max + " hoje";
    const pct = Math.min(100, Math.round(Math.max(
      c.envios_min_max ? (c.envios_min / c.envios_min_max) * 100 : 0,
      c.envios_dia_max ? (c.envios_dia / c.envios_dia_max) * 100 : 0
    )));
    fill.style.width = pct + "%";
    fill.className = pct >= 100 ? "cheio" : pct >= 80 ? "alerta" : "";
    box.hidden = false;
  }
  function atualizar() {
    const ocupado = !!pedido, maus = atual?.provedor === "MausBot";
    $("escolha").hidden = !destinos.size;
    alvo.disabled = ocupado;
    $("levar").hidden = !mesa || !atual?.contribuicao || ocupado;
    $("compor").hidden = !atual || atual.pendente;
    $("enviar").hidden = $("compor").hidden;
    $("consultar").hidden = !atual?.pendente;
    $("nova").hidden = !maus || !atual.historico.length || atual.pendente;
    $("enviar").textContent = maus ? "Enviar mensagem" : "Enviar à rotina";
    $("rotulo").textContent = maus ? "Mensagem" : "Tarefa para a rotina";
    $("enviar").disabled = ocupado || !campo.value.trim();
    $("consultar").disabled = $("nova").disabled = campo.disabled = ocupado;
    $("avatar").hidden = !atual;
    $("aviso").textContent = !atual ? "" : maus
      ? "Esta conversa é separada da conversa no app. Ao fechar, o histórico sai desta tela. Aprove pedidos no MausBot."
      : "O OpenBot recebe um evento. A execução depende dos filtros e do estado da rotina.";
  }
  function mostrar() {
    log.replaceChildren();
    log.hidden = !atual?.historico.length;
    for (const [nome, texto] of atual?.historico || []) {
      const p = document.createElement("p"), autor = document.createElement("strong");
      autor.textContent = nome;
      p.append(autor, document.createTextNode("\n" + texto)); log.append(p);
    }
    log.scrollTop = log.scrollHeight;
    atualizar();
  }
  function limpar() {
    clearTimeout(timer);
    const ws = canal; canal = null;
    if (ws) ws.close();
    destinos.clear(); atual = pedido = null;
    if ($("cotas")) $("cotas").hidden = true;
    campo.value = ""; alvo.replaceChildren(); mostrar();
  }
  function interromper(texto) {
    const enviando = pedido?.enviado && pedido.tipo === "bots_enviar";
    limpar();
    $("reler").hidden = false;
    aviso(enviando ? falhas.incerto : texto, "ruim");
  }
  function fechar() {
    mesa = null; limpar();
    if (dlg.open) dlg.close();
  }
  function escolher() {
    if (atual) atual.rascunho = campo.value;
    atual = destinos.get(alvo.value);
    campo.value = atual?.rascunho || "";
    aviso(atual?.estado || "");
    if (atual) {
      const c = $("avatar").getContext("2d"), quem = { provedor: atual.provedor };
      c.setTransform(2, 0, 0, 2, 0, 0); c.imageSmoothingEnabled = false; c.clearRect(0, 0, 22, 22);
      Sprites.terminal(c, 5, 20, 0, false, 3, 0, "acenar", quem);
    }
    mostrar();
  }
  function receber(d) {
    if (!pedido || d?.v !== 1 || d.tipo !== "bots_resultado" || d.id !== pedido.id) return;
    if (d.cotas) mostrarCotas(d.cotas);
    const { tipo, texto, destino } = pedido;
    clearTimeout(timer); pedido = null;
    if (d.estado === "desligado") return interromper(falhas.desligado);
    if (tipo === "bots_listar") {
      if (d.estado === "cota") { interromper(falhas.cota); if (d.cotas) mostrarCotas(d.cotas); return; }
      if (d.estado !== "pronto" || !Array.isArray(d.destinos)) return interromper(falhas.desligado);
      alvo.add(new Option("Escolha o destino", ""));
      for (const a of d.destinos.slice(0, 24)) {
        if (!a || !["MausBot", "OpenBot"].includes(a.provedor) || (filtro && a.provedor !== filtro) ||
            typeof a.nome !== "string" || !/^[A-Za-z0-9]{16,64}$/.test(a.id)) continue;
        destinos.set(a.id, { nome: a.nome, provedor: a.provedor, historico: [], pendente: false, rascunho: mesa?.texto || "" });
        alvo.add(new Option(a.provedor + " · " + a.nome, a.id));
      }
      if (!destinos.size) return interromper("Nenhum destino configurado para " + (filtro || "esta origem") + ".");
      escolher(); alvo.focus(); return;
    }
    if (atual !== destino) return interromper(falhas.incerto);
    if (Object.hasOwn(falhas, d.estado)) {
      if (d.estado === "incerto" && tipo === "bots_enviar") campo.value = "";
      atual.estado = falhas[d.estado];
      aviso(falhas[d.estado], "ruim"); atualizar(); return;
    }
    if (tipo === "bots_nova") {
      if (d.estado !== "nova") return interromper(falhas.incerto);
      atual.historico = []; atual.contribuicao = ""; atual.pendente = false; atual.estado = "";
      campo.value = ""; aviso("A próxima mensagem abre outra conversa."); mostrar(); return;
    }
    const valido = atual.provedor === "MausBot"
      ? (d.estado === "resposta" && typeof d.texto === "string") || ["working", "needs_approval"].includes(d.estado)
      : ["recebido", "duplicado"].includes(d.estado);
    if (!valido) return interromper(falhas.incerto);
    if (tipo === "bots_enviar") {
      atual.pergunta = texto;
      atual.historico.push(["Você", texto]); campo.value = "";
    }
    atual.pendente = d.estado === "working" || d.estado === "needs_approval";
    if (d.estado === "resposta") atual.historico.push([atual.nome, d.texto]);
    atual.estado = ({
      resposta: "Resposta recebida.", working: "O bot ainda está trabalhando. Consulte a resposta em instantes.",
      needs_approval: "Abra a conversa no MausBot para aprovar. Depois, consulte a resposta aqui.",
      recebido: "O OpenBot recebeu o evento. Confira a execução no histórico da rotina.",
      duplicado: "O OpenBot já recebeu este evento. Nenhuma nova execução foi solicitada."
    })[d.estado];
    if (mesa && !atual.pendente) {
      atual.contribuicao = atual.pergunta + "\n\n" + (d.estado === "resposta" ? d.texto : atual.estado);
    }
    atual.historico = atual.historico.slice(-24);
    aviso(atual.estado, atual.pendente ? "" : "ok"); mostrar();
    if (atual.pendente) $("consultar").focus(); else campo.focus();
  }
  // A guarda da página acompanha o papel atual no andar. Na máquina, a autoridade
  // é o pareamento local mais a origem e os destinos liberados em acoes-bots.json.
  async function solicitar(tipo) {
    if (pedido || !canal || canal.readyState !== 1 || (tipo !== "bots_listar" && !atual)) return;
    const ws = canal, id = crypto.randomUUID().replaceAll("-", "");
    const texto = tipo === "bots_enviar" ? campo.value.trim() : "";
    if (tipo === "bots_enviar" && !texto) return;
    if (tipo === "bots_enviar") atual.contribuicao = "";
    pedido = { id, tipo, texto, destino: atual, alvo: alvo.value };
    atualizar(); aviso(tipo === "bots_listar" ? "Consultando a ponte…" : "Aguardando resposta…");
    clearTimeout(timer);
    timer = setTimeout(() => interromper("A ponte não respondeu. Confira se ela aceita ações dos bots."), 20000);
    try {
      const r = await fetch(Andar.com("api/ponte"), { credentials: "same-origin", cache: "no-store" });
      const permitido = r.ok && (await r.json()).decidir === true;
      if (ws !== canal || id !== pedido?.id) return;
      if (!permitido || geracao !== Andar.geracao || document.hidden || window.Brincar?.demo ||
          pedido.destino !== atual || (window.AcessoSessao && !AcessoSessao.ponteDireta())) {
        return interromper("Envios indisponíveis. Confira sua permissão para decidir pela ponte neste andar.");
      }
      ws.send(JSON.stringify({ v: 1, tipo, id, acao: pedido.alvo, texto }));
      pedido.enviado = true;
    } catch {
      if (ws === canal) interromper("Não foi possível conferir a sessão e a ponte local.");
    }
  }
  function abrir(provedor = "", contexto = null) {
    limpar(); mesa = contexto; filtro = provedor; geracao = Andar.geracao;
    if (!dlg.open) dlg.showModal();
    $("reler").hidden = true;
    aviso("Conectando à ponte deste computador…");
    try { canal = Ponte.canalBots(); } catch { canal = null; }
    if (!canal) return interromper("Ligue a ponte local neste computador. Ações indisponíveis no espelho e na demonstração.");
    const ws = canal;
    timer = setTimeout(() => interromper("A ponte não respondeu."), 6000);
    ws.onopen = () => { if (canal === ws) solicitar("bots_listar"); };
    ws.onclose = () => { if (canal === ws) interromper("A conexão com a ponte foi encerrada."); };
    ws.onmessage = e => {
      if (canal !== ws || typeof e.data !== "string" || e.data.length > 512 * 1024) return;
      if (geracao !== Andar.geracao) return fechar();
      let d;
      try { d = JSON.parse(e.data); } catch { return; }
      receber(d);
    };
  }
  $("exemplo").textContent = JSON.stringify({ origem: location.origin, destinos: [
    { nome: "Pesquisa", provedor: "MausBot", url: "https://seu-host/hooks/api/bots/ID/messages", chave: "CHAVE_DA_BOT_API" },
    { nome: "Triagem", provedor: "OpenBot", url: "https://hooks.openbot.run/v1/webhooks/ID", chave: "SEGREDO_DA_ROTINA" }
  ] }, null, 2);
  document.getElementById("abrir-acoes-bots").addEventListener("click", () => abrir());
  $("fechar").addEventListener("click", fechar);
  $("reler").addEventListener("click", () => abrir(filtro, mesa));
  $("levar").addEventListener("click", () => {
    if (!mesa || !atual?.contribuicao || pedido) return;
    mesa.registrar(atual.provedor + " · " + atual.nome, atual.contribuicao);
    fechar();
  });
  $("consultar").addEventListener("click", () => solicitar("bots_consultar"));
  $("nova").addEventListener("click", () => solicitar("bots_nova"));
  $("form").addEventListener("submit", e => { e.preventDefault(); solicitar("bots_enviar"); });
  campo.addEventListener("input", atualizar);
  alvo.addEventListener("change", escolher);
  dlg.addEventListener("close", () => { if (!dlg.open) fechar(); });
  window.addEventListener("acesso:suspender", fechar);
  window.addEventListener("pagehide", fechar);
  window.addEventListener("apresentacao", fechar);
  window.addEventListener("ponte-situacao", () => { if (dlg.open && Ponte.situacao() !== "ligada") fechar(); });
  return { abrir, fechar };
})();
