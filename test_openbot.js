"use strict";
// OpenBot (provedor "OpenBot" da ponte.js): os donos das tarefas da fila chegam pela ponte, na sala OpenBot, cada um na
// banda do projeto liberado. A ponte só lê (dono, projeto, estado e hora): o widget manda "Veja no OpenBot", a ficha diz
// que resolver é lá e não mostra "Ajudantes", e a pose do erro continua só do tucaninho.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const ler = f => fs.readFileSync(f, "utf8");

// ---------- ponte.js: o provedor, a sala e a banda do projeto -----------------------------------------------
{
  const abertos = [];
  class FalsoWS { constructor() { abertos.push(this); } close() {} send() {} }
  const contexto = { WebSocket: FalsoWS, JSON, Object, Math, Map, Array, CustomEvent: class {},
    setTimeout: () => 0, clearTimeout() {},
    document: { readyState: "complete", hidden: false, getElementById: () => null, addEventListener() {} },
    location: { origin: "https://x" }, fetch: () => new Promise(() => {}) };
  contexto.window = { dispatchEvent() {}, addEventListener() {},
    AcessoSessao: { ponteDireta: () => true, paginaAtiva: () => true, ponteToken: () => "ab".repeat(32), guardarPonte() { return true; } } };
  vm.runInNewContext(ler("static/ponte.js"), contexto);
  const Ponte = contexto.window.Ponte, ws = abertos[0], msg = d => ws.onmessage({ data: JSON.stringify(d) });
  ws.onopen();
  const sala = { id: "openbot", nome: "OpenBot", bands: [{ id: "openbot:banda:Loja", nome: "Loja" }] };
  const dono = (nome, estado, extra = {}) => ({ id: "openbot:" + nome, nome, provedor: "openbot", estado, papel: "bot", workspace_id: "openbot", ...extra });
  msg({ v: 1, tipo: "snapshot", workspaces: [sala], moradores: [
    dono("Ana", "ocupado", { band_id: "openbot:banda:Loja", projeto: "Loja" }), dono("Bruno", "erro"),
    { id: "t1", provedor: "codex", estado: "ocioso", workspace_id: "w" }, { id: "x", provedor: "openbot2", estado: "ocupado" }] });
  const [ana, bruno, codex, x] = Ponte.terminais();
  assert.equal(ana.provedor, "OpenBot");
  assert.equal(ana.nome, "Ana");
  assert.equal(ana.papel, "bot");
  assert.equal(ana.projeto, "Loja", "o projeto só sai quando a banda dele existe");
  assert.deepEqual([ana.gerente, ana.ajudantes], [false, 0], "o dono não é gerente e não tem ajudantes");
  assert.ok(!("setor" in ana), "o setor é só do tucaninho");
  assert.equal(bruno.provedor, "OpenBot");
  assert.equal(bruno.band, "", "sem projeto liberado, sem banda");
  assert.equal(codex.provedor, "Codex");
  assert.equal(x.provedor, "Terminal", "provedor desconhecido segue Terminal");
  assert.deepEqual([...Ponte.bands()], ["OpenBot"], "a sala é a do workspace");
  assert.equal(Ponte.workspace("openbot"), "OpenBot");
  assert.equal(Ponte.band("openbot", "openbot:banda:Loja"), "Loja");
}

// ---------- app.js: a pose, o widget e a ficha ---------------------------------------------------------------
{
  const app = ler("static/app.js");
  const trecho = (de, ate) => { const i = app.indexOf(de), f = app.indexOf(ate, i); assert.ok(i >= 0 && f > i, de); return app.slice(i, f); };
  const funcao = nome => { const r = new RegExp("\\nfunction " + nome + "\\([\\s\\S]*?\\n\\}\\n").exec(app); assert.ok(r, nome); return r[0]; };
  const elem = (tag, classe, texto) => ({ tag, classe, textContent: texto || "", filhos: [], dataset: {}, style: {}, childNodes: [], attrs: {},
    classList: { contains: () => false }, contains: () => false, append(...f) { this.filhos.push(...f); }, replaceChildren(...f) { this.filhos = f; },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, getContext: () => ({ scale() {} }), focus() {} });
  const textos = n => (typeof n === "string" ? [n] : [n.textContent, ...(n.filhos || []).flatMap(textos)].filter(Boolean));
  const desenhos = [], ficha = elem("div");
  let lista = [];
  const contexto = { elem, document: { createElement: elem, createTextNode: s => s }, Sprites: { terminal: (...a) => desenhos.push([a[7], a[8], a[2]]), balao() {} },
    Avatar: { semente: () => 1 }, window: {}, Ponte: { terminais: () => lista, workspace: () => "OpenBot", band: () => "Loja", dia: () => [{ ts: "2026-11-04T13:05:00Z", estado: "erro", ferramenta: "" }] },
    Vida: { terminais: () => [], necessidades: () => null, afinidades: () => [] }, ctx: { save() {}, restore() {}, scale() {} }, escala: 1, combina: () => true,
    performance: { now: () => 0 }, Math, Date, $: () => ficha, fecharFicha() {}, blocoDecisao: () => null, requestAnimationFrame() {}, marcarRolavel() {},
    fichaTucano: () => elem("section", null, "Abra o Tucano para aprovar."), fecharFichaTucano() {},
    iconeSvg: () => elem("svg"), fecharFichaDoAtalho() {}, focoNoMapa() {}, renderFicha() {}, seguir: null, fichaTerm: "t", assinaturaFicha: "" };
  contexto.window = contexto;
  vm.runInNewContext([trecho("const ESPERA_TERM", "// ---------- responder pelo escritório"),
    trecho("const CLASSE_TERM", "function abrirFichaTerminal"), funcao("renderFichaTerminal")].join("\n") +
    "\nglobalThis.t = { miniTerminal, linhaTerminal, renderFichaTerminal };", contexto);

  const d = (estado, provedor = "OpenBot", extra = {}) => ({ id: "t", nome: "Ana", provedor, papel: "bot", estado, projeto: "Loja", atividade: "",
    gerente: false, workspace: "openbot", band: "b", ajudantes: 0, desde: "", ...extra });
  const mini = (dado, espera) => { desenhos.length = 0; contexto.t.miniTerminal(dado, espera); return desenhos[0][0]; };
  assert.equal(mini(d("livre"), false), "ficar", "o retrato livre não aparece trabalhando");
  assert.equal(desenhos[0][2], 20, "o contorno e a sombra cabem na miniatura");
  assert.deepEqual([mini(d("erro"), true), mini(d("ocupado"), false)], ["esperar", "parar"], "a pose do erro é só do tucaninho");
  assert.deepEqual([mini(d("erro", "Tucano"), true), mini(d("erro", "Codex"), true)], ["erro", "esperar"], "o tucaninho e os terminais seguem como antes");

  const widget = (dado, espera) => textos(contexto.t.linhaTerminal(dado, espera)).join(" | ");
  const bloqueada = widget(d("erro"), true);
  assert.match(bloqueada, /tem uma tarefa bloqueada/, "a ponte não sabe o motivo do erro: diz o que o quadro mostra");
  assert.match(bloqueada, /Veja no OpenBot · Loja/);
  assert.match(widget(d("erro", "OpenBot", { projeto: "" }), true), /Veja no OpenBot$/);
  assert.match(widget(d("ocupado", "OpenBot", { projeto: "", atividade: "" }), false), /Trabalhando no OpenBot/);
  assert.match(widget(d("erro", "Codex"), true), /parou com um erro/);
  assert.match(widget(d("erro", "Codex"), true), /Responda no terminal/, "os terminais seguem como antes");
  const linha = contexto.t.linhaTerminal(d("erro"), true);
  assert.match(linha.filhos[0].attrs["aria-label"], /tem uma tarefa bloqueada: Veja no OpenBot · Loja\. Ver no mapa/);

  const cartao = dado => { lista = [dado]; contexto.assinaturaFicha = ""; contexto.t.renderFichaTerminal(); return textos(ficha).join(" | "); };
  const dono = cartao(d("erro"));
  assert.match(dono, /OpenBot · bot/);
  assert.match(dono, /OpenBot · Loja/, "a sala e a banda");
  assert.match(dono, /Tarefa bloqueada/, "a ficha não diz que o dono parou com um erro");
  assert.match(dono, /tarefa bloqueada/, "a linha do dia fala do quadro, não do terminal");
  assert.match(dono, /A ponte só lê o quadro de tarefas da fila: o dono, o projeto liberado, o estado e a hora\./);
  assert.match(dono, /Não é presença ao vivo, e resolver é no OpenBot\./);
  assert.doesNotMatch(dono, /Ajudantes|Responder é no próprio terminal|Maestro|Chefe de setor|parou com um erro/);
  const terminal = cartao(d("erro", "Codex", { gerente: true }));
  assert.match(terminal, /Ajudantes/);
  assert.match(terminal, /Maestro/);
  assert.match(terminal, /Responder é no próprio terminal\./);
}

// ---------- index.html: o guia das fontes diz quem emite o token e os limites -------------------------------
{
  const html = ler("static/index.html");
  const trecho = (de, ate) => { const i = html.indexOf(de), f = html.indexOf(ate, i); assert.ok(i >= 0 && f > i, de); return html.slice(i, f); };
  const openbot = trecho('data-guia-de="openbot"', 'class="acoes"');
  assert.match(openbot, /dm-fila/, "o emissor do token é nomeado");
  assert.match(openbot, /não tem papel só de leitura/);
  assert.match(openbot, /qualquer token lê o quadro/);
  assert.match(openbot, /o que o papel/);
  const mausbot = trecho('data-guia-de="mausbot"', 'data-guia-de="openbot"');
  assert.match(mausbot, /sessão pareada de conversa/);
  assert.match(mausbot, /acesso total/);
  assert.match(mausbot, /admin/);
}

console.log("test_openbot.js: ok");
