"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const ler = nome => fs.readFileSync("static/" + nome + ".js", "utf8");

// 1. Exportação Markdown (função pura)
{
  const formatar = vm.runInNewContext(ler("mesa").split("window.Mesa =")[0] + "\nformatarMarkdownMesa");
  const vazio = formatar("", []);
  assert.match(vazio, /^# Mesa de agentes\n/);
  assert.match(vazio, /_Nenhum registro\._/);
  assert.match(vazio, /_Nenhuma tarefa registrada\._/);

  const md = formatar("Alinhamento v3.1", [
    { tipo: "decisao", texto: "Publicar cotas na ponte" },
    { tipo: "tarefa", texto: "Revisar doc", feita: true, dono: "Bia", prazo: "2026-12-10" },
    { tipo: "tarefa", texto: "Subir testes", feita: false, dono: "Caio", prazo: "2026-12-12" },
    { tipo: "tarefa", texto: "Ajustar CSS", feita: false, dono: "", prazo: "" },
    { tipo: "debate", autor: "Debate com IA local", texto: "Síntese final" }
  ]);
  assert.match(md, /^# Alinhamento v3\.1\n/);
  assert.match(md, /### Decisão\n\nPublicar cotas na ponte/);
  assert.match(md, /### Debate com IA local\n\nSíntese final/);
  const posPendente = md.indexOf("- [ ] Subir testes _(Caio · 12/12/2026)_");
  const posSemPrazo = md.indexOf("- [ ] Ajustar CSS _(Sem responsável · Sem prazo)_");
  const posConcluida = md.indexOf("- [x] Revisar doc _(Bia · 10/12/2026)_");
  assert.ok(posPendente > 0 && posSemPrazo > posPendente && posConcluida > posSemPrazo, "tarefas ordenadas por pendente, prazo e concluída");
}

// Mini DOM para testar Mesa, Debate e AcoesBots sem navegador.
function criarDOM() {
  const porId = new Map();
  const ouvintesWin = new Map();
  let focado = null;

  class El {
    constructor(tag, id = "") {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.className = "";
      this.textContent = "";
      this.value = "";
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.open = false;
      this.selectedIndex = 0;
      this.options = [];
      this.children = [];
      this.attrs = {};
      this.style = {};
      this.dataset = {};
      this.scrollTop = 0;
      this.scrollHeight = 100;
      this.clientHeight = 100;
      this.listeners = new Map();
      this.classList = {
        _set: new Set(),
        add(c) { this._set.add(c); },
        contains(c) { return this._set.has(c); }
      };
      if (id) porId.set(id, this);
    }
    addEventListener(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, []);
      this.listeners.get(ev).push(fn);
    }
    dispatch(ev, extra = {}) {
      const e = { preventDefault() {}, ...extra };
      for (const fn of this.listeners.get(ev) || []) fn(e);
    }
    click() { this.dispatch("click"); }
    focus() { focado = this; }
    reset() { this.value = ""; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatch("close"); }
    setAttribute(k, v) { this.attrs[k] = v; }
    scrollIntoView() {}
    reportValidity() { return true; }
    add(opt) { this.options.push(opt); }
    append(...nos) {
      for (const n of nos) {
        if (typeof n === "string") this.textContent += n;
        else this.children.push(n);
      }
    }
    replaceChildren(...nos) {
      this.children = [];
      this.textContent = "";
      this.append(...nos);
    }
    get lastElementChild() { return this.children.at(-1) || null; }
    querySelector(sel) {
      if (sel.includes("canvas")) return new El("canvas");
      if (sel === "strong") return this.children.find(c => c.tagName === "STRONG") || null;
      if (sel === "div") return this.children.find(c => c.tagName === "DIV") || null;
      if (sel === ".sintese") return this.children.find(c => c.classList.contains("sintese")) || null;
      return null;
    }
    getContext() {
      return { scale() {}, setTransform() {}, clearRect() {}, imageSmoothingEnabled: false };
    }
  }

  const document = {
    hidden: false,
    activeElement: null,
    documentElement: new El("html"),
    getElementById(id) {
      if (!porId.has(id)) new El("div", id);
      return porId.get(id);
    },
    createElement(tag) { return new El(tag); },
    createTextNode(txt) { return { tagName: "#TEXT", textContent: txt }; },
    addEventListener() {}
  };

  function criarStorage() {
    const mapa = new Map();
    const proxy = new Proxy({}, {
      get(_, prop) {
        if (prop === "getItem") return k => (mapa.has(k) ? mapa.get(k) : null);
        if (prop === "setItem") return (k, v) => { mapa.set(String(k), String(v)); };
        if (prop === "removeItem") return k => { mapa.delete(String(k)); };
        if (prop === "clear") return () => mapa.clear();
        return mapa.get(prop);
      },
      ownKeys() { return Array.from(mapa.keys()); },
      getOwnPropertyDescriptor(_, prop) {
        if (!mapa.has(prop)) return undefined;
        return { enumerable: true, configurable: true, value: mapa.get(prop) };
      }
    });
    return { storage: proxy, mapa };
  }

  const { storage, mapa } = criarStorage();
  let uuidSeq = 1;
  const downloads = [];
  const confirms = [];
  const win = {
    document,
    localStorage: storage,
    console,
    location: { origin: "https://firmopolis.example" },
    Option: class { constructor(text, value) { this.text = text; this.value = value; } },
    Blob: class { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
    URL: {
      createObjectURL(blob) { downloads.push(blob); return "blob:test-" + downloads.length; },
      revokeObjectURL() {}
    },
    crypto: { randomUUID: () => "00000000-0000-4000-8000-" + String(uuidSeq++).padStart(12, "0") },
    AbortController,
    setTimeout: () => 0,
    clearTimeout() {},
    confirm: msg => { confirms.push(msg); return true; },
    Sprites: { terminal() {} },
    SalaMesa: { montar: () => () => {} },
    Andar: { atual: "principal", geracao: 1, com: p => "/" + p },
    addEventListener(ev, fn) {
      if (!ouvintesWin.has(ev)) ouvintesWin.set(ev, []);
      ouvintesWin.get(ev).push(fn);
    },
    dispatchWin(ev) {
      for (const fn of ouvintesWin.get(ev) || []) fn();
    }
  };
  win.window = win;
  return { win, document, porId, mapa, downloads, confirms, getFocado: () => focado };
}

// 2. Mesa: histórico local por andar, limite 10, reabrir, exportar .md e limpeza em acesso:descartar
{
  const { win, document, mapa, downloads, getFocado } = criarDOM();
  win.Debate = { retomar: () => false, fechar() {}, noMapa: () => false, abrir() {} };
  win.AcoesBots = { fechar() {}, abrir() {} };
  vm.runInNewContext(ler("mesa"), win);

  const $ = id => document.getElementById("mesa-" + id);
  $("tipo").value = "decisao";
  win.Mesa.abrir();
  assert.equal($("guardar").disabled, true);
  assert.equal($("baixar-md").disabled, true);

  // Anota uma decisão e salva no histórico do andar principal
  $("assunto").value = "Sprint 1";
  $("texto").value = "Fechar v3.1";
  $("texto").dispatch("input");
  assert.equal($("anotar").disabled, false);
  $("form").dispatch("submit");
  assert.equal($("guardar").disabled, false);
  assert.equal($("baixar-md").disabled, false);

  $("baixar-md").click();
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].opts.type, "text/markdown;charset=utf-8");
  assert.match(downloads[0].parts[0], /# Sprint 1[\s\S]*Fechar v3\.1/);

  $("guardar").click();
  assert.equal($("hist-qtd").textContent, "1");
  assert.equal(win.Mesa.historico().length, 1);
  assert.equal($("hist-limpar").hidden, false);

  // Troca de andar: histórico é isolado por andar
  win.Andar.atual = "comercial";
  win.Mesa.encerrar();
  win.Mesa.abrir();
  assert.equal($("hist-qtd").textContent, "0");
  assert.equal(win.Mesa.historico().length, 0);

  // Salva 12 atas no andar comercial -> teto de 10, mais recente primeiro
  for (let i = 1; i <= 12; i++) {
    $("assunto").value = "Ata " + i;
    $("texto").value = "Nota " + i;
    $("texto").dispatch("input");
    $("form").dispatch("submit");
    $("guardar").click();
  }
  const histComercial = win.Mesa.historico();
  assert.equal(histComercial.length, 10);
  assert.equal(histComercial[0].assunto, "Ata 12");
  assert.equal(histComercial[9].assunto, "Ata 3");

  // Reabrir item do histórico (também valida foco no elemento lista, sem shadowing)
  const primeiroCard = $("historico-lista").children[0];
  const botoesCard = primeiroCard.children.find(c => c.className === "acoes").children;
  const btReabrir = botoesCard.find(b => b.textContent === "Reabrir");
  const btMdHist = botoesCard.find(b => b.textContent === "Baixar .md");
  const btApagar = botoesCard.find(b => b.textContent === "Apagar");
  assert.ok(btReabrir && btMdHist && btApagar);

  $("assunto").value = "Outro assunto";
  btReabrir.click();
  assert.equal($("assunto").value, "Ata 12");
  assert.equal(getFocado(), $("lista"));

  btMdHist.click();
  assert.equal(downloads.length, 2);
  assert.match(downloads[1].parts[0], /# Ata 12/);

  btApagar.click();
  assert.equal(win.Mesa.historico().length, 9);

  // JSON corrompido não quebra
  mapa.set("firmopolis.mesa.historico.quebrado", "{invalido");
  win.Andar.atual = "quebrado";
  assert.equal(win.Mesa.historico().length, 0);

  // Limpar histórico do andar atual
  win.Andar.atual = "comercial";
  win.Mesa.abrir();
  $("hist-limpar").click();
  assert.equal(win.Mesa.historico().length, 0);

  // acesso:descartar apaga todos os andares, preservando chaves de outros recursos
  mapa.set("firmopolis.tema", "claro");
  assert.ok(mapa.has("firmopolis.mesa.historico.principal"));
  win.dispatchWin("acesso:descartar");
  assert.equal(mapa.has("firmopolis.mesa.historico.principal"), false);
  assert.equal(mapa.has("firmopolis.mesa.historico.comercial"), false);
  assert.equal(mapa.has("firmopolis.mesa.historico.quebrado"), false);
  assert.equal(mapa.get("firmopolis.tema"), "claro");
}

// 3. Debate: painel de cotas, "Liberar sala", cancelamento explícito e estado "cota"
(async () => {
  const { win, document } = criarDOM();
  const sockets = [];
  class FakeWS {
    constructor() {
      this.readyState = 1;
      this.enviados = [];
      this.fechado = false;
      sockets.push(this);
    }
    send(txt) { this.enviados.push(JSON.parse(txt)); }
    close() { this.readyState = 3; this.fechado = true; }
  }
  win.Ponte = {
    situacao: () => "ligada",
    canalBots: () => new FakeWS()
  };
  win.AcessoSessao = { ponteDireta: () => true };
  win.focarDebate = () => {};
  win.fetch = async () => ({ ok: true, json: async () => ({ decidir: true }) });
  vm.runInNewContext(ler("debate"), win);

  const $ = id => document.getElementById("debate-" + id);
  win.Debate.abrir([{ tipo: "decisao", texto: "Decidir cota" }], "Qual o plano?", () => {});

  // Ao abrir, dispara bots_cotas
  assert.equal(sockets.length, 1);
  const wsCotas = sockets[0];
  wsCotas.onopen();
  assert.equal(wsCotas.enviados.length, 1);
  assert.equal(wsCotas.enviados[0].tipo, "bots_cotas");

  // Resposta com 80%+ e sala ocupada em outra aba -> classe "alerta" e botão "Liberar sala" visível
  wsCotas.onmessage({
    data: JSON.stringify({
      v: 1, tipo: "bots_resultado", id: wsCotas.enviados[0].id, estado: "cotas",
      cotas: {
        envios_min: 1, envios_min_max: 6, envios_dia: 5, envios_dia_max: 60,
        debates_hora: 5, debates_hora_max: 6, debates_dia: 5, debates_dia_max: 20,
        debate_ativo: true, debate_proprio: false
      }
    })
  });
  assert.equal($("cotas").hidden, false);
  assert.match($("cotas-txt").textContent, /Debates: 5\/6 na hora · 5\/20 hoje/);
  assert.match($("cotas-txt").textContent, /Sala ocupada em outra aba/);
  assert.equal($("cotas-fill").className, "alerta");
  assert.equal($("liberar").hidden, false);

  // Clicar em "Liberar sala" envia bots_cancelar_debate e atualiza cotas
  $("liberar").click();
  const wsLib = sockets.at(-1);
  wsLib.onopen();
  assert.equal(wsLib.enviados[0].tipo, "bots_cancelar_debate");
  wsLib.onmessage({
    data: JSON.stringify({
      v: 1, tipo: "bots_resultado", id: wsLib.enviados[0].id, estado: "cancelado",
      cotas: {
        envios_min: 1, envios_min_max: 6, envios_dia: 5, envios_dia_max: 60,
        debates_hora: 6, debates_hora_max: 6, debates_dia: 6, debates_dia_max: 20,
        debate_ativo: false, debate_proprio: false
      }
    })
  });
  assert.match($("estado").textContent, /Debate anterior cancelado/);
  assert.equal($("cotas-fill").className, "cheio");
  assert.equal($("liberar").hidden, true);

  // Iniciar debate e cancelar via #debate-parar envia bots_cancelar_debate com acao=id
  $("iniciar").click();
  const wsDeb = sockets.at(-1);
  await wsDeb.onopen();
  assert.equal(wsDeb.enviados[0].tipo, "bots_debater");
  const debId = wsDeb.enviados[0].id;
  $("parar").click();
  assert.equal(wsDeb.enviados.length, 2);
  assert.equal(wsDeb.enviados[1].tipo, "bots_cancelar_debate");
  assert.equal(wsDeb.enviados[1].acao, debId);
  assert.equal(wsDeb.fechado, true);

  // Cancelar pelo mapa (#debate-cancelar-mapa) envia bots_cancelar_debate e fecha o painel flutuante
  $("iniciar").click();
  const wsMapa = sockets.at(-1);
  await wsMapa.onopen();
  $("mapa").click();
  assert.equal($("ao-vivo").hidden, false);
  assert.equal($("cancelar-mapa").hidden, false);
  $("cancelar-mapa").click();
  assert.equal(wsMapa.enviados.at(-1).tipo, "bots_cancelar_debate");
  assert.equal($("ao-vivo").hidden, true);
  assert.equal(win.Debate.noMapa(), false);

  // Receber estado "cota" durante debate mostra aviso de cota e atualiza a barra
  win.Debate.abrir([], "Nova pauta", () => {});
  $("iniciar").click();
  const wsCotaDeb = sockets.at(-1);
  await wsCotaDeb.onopen();
  wsCotaDeb.onmessage({
    data: JSON.stringify({
      v: 1, tipo: "bots_resultado", id: wsCotaDeb.enviados[0].id, estado: "cota",
      cotas: {
        envios_min: 0, envios_min_max: 6, envios_dia: 0, envios_dia_max: 60,
        debates_hora: 6, debates_hora_max: 6, debates_dia: 20, debates_dia_max: 20,
        debate_ativo: false, debate_proprio: false
      }
    })
  });
  assert.match($("estado").textContent, /Cota de debates da ponte atingida/);
  assert.equal($("cotas-fill").className, "cheio");

  // 4. AcoesBots: cotas visíveis em listar e preservadas quando estado === "cota"
  const { win: winB, document: docB } = criarDOM();
  const socketsB = [];
  class FakeWSB {
    constructor() { this.readyState = 1; this.enviados = []; socketsB.push(this); }
    send(txt) { this.enviados.push(JSON.parse(txt)); }
    close() { this.readyState = 3; }
  }
  winB.Ponte = { situacao: () => "ligada", canalBots: () => new FakeWSB() };
  winB.AcessoSessao = { ponteDireta: () => true };
  winB.fetch = async () => ({ ok: true, json: async () => ({ decidir: true }) });
  vm.runInNewContext(ler("acoes_bots"), winB);

  const $b = id => docB.getElementById("bots-" + id);
  winB.AcoesBots.abrir();
  const wsB = socketsB[0];
  wsB.onopen();
  await new Promise(r => setImmediate(r));
  const listId = wsB.enviados[0].id;
  wsB.onmessage({
    data: JSON.stringify({
      v: 1, tipo: "bots_resultado", id: listId, estado: "pronto",
      destinos: [{ id: "DestBot1234567890", nome: "Pesquisa", provedor: "MausBot" }],
      cotas: {
        envios_min: 5, envios_min_max: 6, envios_dia: 12, envios_dia_max: 60,
        debates_hora: 0, debates_hora_max: 6, debates_dia: 0, debates_dia_max: 20,
        debate_ativo: false, debate_proprio: false
      }
    })
  });
  assert.equal($b("cotas").hidden, false);
  assert.match($b("cotas-txt").textContent, /Envios: 5\/6 no min · 12\/60 hoje/);
  assert.equal($b("cotas-fill").className, "alerta");

  // Enviar mensagem e receber estado "cota"
  $b("alvo").value = "DestBot1234567890";
  $b("alvo").dispatch("change");
  $b("texto").value = "Olá bot";
  $b("texto").dispatch("input");
  $b("form").dispatch("submit");
  await new Promise(r => setImmediate(r));
  const envId = wsB.enviados[1].id;
  wsB.onmessage({
    data: JSON.stringify({
      v: 1, tipo: "bots_resultado", id: envId, estado: "cota",
      cotas: {
        envios_min: 6, envios_min_max: 6, envios_dia: 12, envios_dia_max: 60,
        debates_hora: 0, debates_hora_max: 6, debates_dia: 0, debates_dia_max: 20,
        debate_ativo: false, debate_proprio: false
      }
    })
  });
  assert.match($b("estado").textContent, /Cota de envios ou consultas da ponte atingida/);
  assert.equal($b("cotas-fill").className, "cheio");

  // Listar bloqueado por cota mantém a barra de cotas visível
  winB.AcoesBots.abrir();
  const wsB2 = socketsB[1];
  wsB2.onopen();
  await new Promise(r => setImmediate(r));
  wsB2.onmessage({
    data: JSON.stringify({
      v: 1, tipo: "bots_resultado", id: wsB2.enviados[0].id, estado: "cota",
      cotas: {
        envios_min: 6, envios_min_max: 6, envios_dia: 60, envios_dia_max: 60,
        debates_hora: 0, debates_hora_max: 6, debates_dia: 0, debates_dia_max: 20,
        debate_ativo: false, debate_proprio: false
      }
    })
  });
  assert.match($b("estado").textContent, /Cota de envios ou consultas/);
  assert.equal($b("cotas").hidden, false);
  assert.equal($b("cotas-fill").className, "cheio");

  console.log("test_mesa_cotas.js ok");
})().catch(err => {
  console.error(err);
  process.exit(1);
});
