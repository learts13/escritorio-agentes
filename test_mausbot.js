"use strict";
// MausBot (provedor "MausBot" da ponte.js): os bots do OpenMausBot chegam pela ponte, na sala MausBot, cada um na banda do
// seu time. A ponte só lê (nome, time e estado): quem espera você vira "pergunta" e o widget manda "Responda no MausBot",
// a ficha diz que a conversa é lá e não mostra "Ajudantes".
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const ler = f => fs.readFileSync(f, "utf8");

// ---------- ponte.js: o provedor, a sala e a banda do time ----------------------------------------------------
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
  const sala = { id: "mausbot", nome: "MausBot", bands: [{ id: "mausbot:banda:Design", nome: "Design" }] };
  const bot = (id, nome, estado, extra = {}) => ({ id: "mausbot:" + id, nome, provedor: "mausbot", estado, papel: "bot", workspace_id: "mausbot", ...extra });
  msg({ v: 1, tipo: "snapshot", workspaces: [sala], moradores: [
    bot("b1", "Pixel", "esperando_resposta", { band_id: "mausbot:banda:Design" }), bot("b2", "Linha", "ocupado"),
    { id: "t1", provedor: "codex", estado: "ocioso", workspace_id: "w" }, { id: "x", provedor: "mausbot2", estado: "ocupado" }] });
  const [pixel, linha, codex, x] = Ponte.terminais();
  assert.equal(pixel.provedor, "MausBot");
  assert.equal(pixel.nome, "Pixel");
  assert.equal(pixel.papel, "bot");
  assert.equal(pixel.estado, "pergunta", "esperando você vira a pergunta");
  assert.equal(pixel.projeto, "", "o time é banda, não projeto");
  assert.deepEqual([pixel.gerente, pixel.ajudantes], [false, 0], "o bot não é gerente e não tem ajudantes");
  assert.ok(!("setor" in pixel), "o setor é só do tucaninho");
  assert.equal(linha.provedor, "MausBot");
  assert.equal(linha.band, "", "sem time, sem banda");
  assert.equal(codex.provedor, "Codex");
  assert.equal(x.provedor, "Terminal", "provedor desconhecido segue Terminal");
  assert.deepEqual([...Ponte.bands()], ["MausBot"], "a sala é a do workspace");
  assert.equal(Ponte.workspace("mausbot"), "MausBot");
  assert.equal(Ponte.band("mausbot", "mausbot:banda:Design"), "Design");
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
    Avatar: { semente: () => 1 }, window: {}, Ponte: { terminais: () => lista, workspace: () => "MausBot", band: () => "Design", dia: () => [] },
    Vida: { terminais: () => [], necessidades: () => null, afinidades: () => [] }, ctx: { save() {}, restore() {}, scale() {} }, escala: 1, combina: () => true,
    performance: { now: () => 0 }, Math, Date, $: () => ficha, fecharFicha() {}, blocoDecisao: () => null, requestAnimationFrame() {}, marcarRolavel() {},
    fichaTucano: () => elem("section", null, "Abra o Tucano para aprovar."), fecharFichaTucano() {},
    iconeSvg: () => elem("svg"), fecharFichaDoAtalho() {}, focoNoMapa() {}, renderFicha() {}, seguir: null, fichaTerm: "t", assinaturaFicha: "" };
  contexto.window = contexto;
  vm.runInNewContext([trecho("const ESPERA_TERM", "// ---------- responder pelo escritório"),
    trecho("const CLASSE_TERM", "function abrirFichaTerminal"), funcao("renderFichaTerminal")].join("\n") +
    "\nglobalThis.t = { miniTerminal, linhaTerminal, renderFichaTerminal };", contexto);

  const d = (estado, provedor = "MausBot", extra = {}) => ({ id: "t", nome: "Pixel", provedor, papel: "bot", estado, projeto: "", atividade: "",
    gerente: false, workspace: "mausbot", band: "b", ajudantes: 0, desde: "", ...extra });
  const mini = (dado, espera) => { desenhos.length = 0; contexto.t.miniTerminal(dado, espera); return desenhos[0][0]; };
  assert.equal(mini(d("livre"), false), "ficar", "o retrato livre não aparece trabalhando");
  assert.equal(desenhos[0][2], 20, "o contorno e a sombra cabem na miniatura");
  assert.deepEqual([mini(d("pergunta"), true), mini(d("ocupado"), false)], ["esperar", "parar"]);
  assert.equal(mini(d("pergunta", "Tucano"), true), "esperar", "o tucaninho com pergunta segue como antes");

  const widget = (dado, espera) => textos(contexto.t.linhaTerminal(dado, espera)).join(" | ");
  const espera = widget(d("pergunta"), true);
  assert.match(espera, /tem uma pergunta/);
  assert.match(espera, /Responda no MausBot/, "a conversa é no MausBot, não aqui");
  assert.match(widget(d("ocupado"), false), /Trabalhando no MausBot/);
  assert.match(widget(d("pergunta", "Codex"), true), /Responda no terminal/, "os terminais seguem como antes");
  const linha = contexto.t.linhaTerminal(d("pergunta"), true);
  assert.match(linha.filhos[0].attrs["aria-label"], /tem uma pergunta: Responda no MausBot\. Ver no mapa/);

  const cartao = dado => { lista = [dado]; contexto.assinaturaFicha = ""; contexto.t.renderFichaTerminal(); return textos(ficha).join(" | "); };
  const bot = cartao(d("pergunta"));
  assert.match(bot, /MausBot · bot/);
  assert.match(bot, /MausBot · Design/, "a sala e o time");
  assert.match(bot, /A ponte só lê o nome, o time e o estado dos bots\. A conversa é no MausBot\./);
  assert.doesNotMatch(bot, /Ajudantes|Responder é no próprio terminal|Maestro|Chefe de setor/);
  const terminal = cartao(d("pergunta", "Codex", { gerente: true }));
  assert.match(terminal, /Ajudantes/);
  assert.match(terminal, /Maestro/);
  assert.match(terminal, /Responder é no próprio terminal\./);
}

console.log("test_mausbot.js: ok");
