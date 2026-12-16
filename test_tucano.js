"use strict";
// Os tucaninhos (agentes do Tucano, provedor 'Tucano' da ponte.js) no mapa: a sala Ninho (o chefe de setor junto), o setor
// no quem.setor, a ação do sprite por estado, o cartão ("Chefe de setor", sem "Ajudantes") e o widget ("Aprove no Tucano").
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const ler = f => fs.readFileSync(f, "utf8");

// ---------- ponte.js: o provedor e o setor -------------------------------------------------------------------------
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
  const m = (id, extra = {}) => ({ id, nome: "Ana", provedor: "tucano", estado: "ocupado", workspace_id: "tucano", ...extra });
  const ninho = { id: "tucano", nome: "Ninho", bands: [{ id: "tucano:setor:a", nome: "Setor de Ana" }] };
  msg({ v: 1, tipo: "snapshot", workspaces: [], moradores: [{ id: "t1", provedor: "codex", estado: "ocioso", workspace_id: "w" }] });
  // o morador pode chegar antes do snapshot com o Ninho: o setor aparece quando o workspace chega
  msg({ v: 1, tipo: "morador", morador: m("tucano:a", { band_id: "tucano:setor:a" }) });
  assert.equal(Ponte.terminais().at(-1).setor, "");
  msg({ v: 1, tipo: "snapshot", workspaces: [ninho], moradores: [
    { id: "t1", provedor: "codex", estado: "ocioso", workspace_id: "w" }, m("tucano:a", { band_id: "tucano:setor:a" }), m("tucano:s"),
    m("x", { provedor: "tucano2" }), m("y", { provedor: "Tucano" })] });
  const [codex, a, s, x, y] = Ponte.terminais();
  assert.equal(a.provedor, "Tucano");
  assert.equal(a.setor, "Setor de Ana");
  assert.equal(s.provedor, "Tucano");
  assert.equal(s.setor, "", "sem setor");
  assert.ok(!("setor" in codex), "só o tucaninho tem setor");
  assert.deepEqual([x.provedor, y.provedor], ["Terminal", "Terminal"], "provedor desconhecido segue Terminal");
  assert.deepEqual([...Ponte.bands()], ["Ninho"], "a sala é a do workspace");
}

// ---------- vida.js: todos na sala Ninho, o chefe de setor também ----------------------------------------------------
{
  const sala = (tipo, chave, nome, px) => ({ tipo, chave, nome, px, py: 40, pw: 120, ph: 100, chao: 60, porta: { x: px + 60 }, portas: [px + 60] });
  const salas = [sala("recepcao", "recepcao", "Recepção", 100), sala("reuniao", "reuniao", "Reunião", 240), sala("time", "time:Ninho", "Ninho", 380), sala("time", "time:Loja", "Loja", 520)];
  const predio = { salas, baixo: [], vagas: [], objetos: [], animados: [], livre: () => true, corredorY: 170, corredorTopo: 150, corredorAlt: 40,
    predioRet: { x: 60, y: 30, w: 700, h: 300 }, entrada: { x: 62, calcadaY: 350 } };
  const t = (id, provedor, estado, workspace, gerente) => ({ id, nome: id, provedor, estado, gerente, ajudantes: 0, workspace, band: "" });
  const lista = [t("chefe", "Tucano", "ocupado", "tucano", true), t("peao", "Tucano", "ocupado", "tucano", false),
    t("maestro", "Codex", "ocupado", "w", true), t("espera", "Tucano", "aprovacao", "tucano", true)];
  let agora = 0;
  const contexto = { location: { hash: "" }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { hidden: false, addEventListener() {} }, console,
    performance: { now: () => agora }, setTimeout: () => 0, clearTimeout() {}, CustomEvent: class {}, Ceu: { agora: () => ({ h: 10, escuro: 0 }) },
    matchMedia: () => ({ matches: false }), URLSearchParams, Date, Math, fetch: () => new Promise(() => {}),
    TimesAuto: require("./static/times_auto.js"),
    Ponte: { versao: () => 1, terminais: () => lista, workspace: id => (id === "tucano" ? "Ninho" : "Loja"), band: () => "" } };
  contexto.window = contexto; contexto.dispatchEvent = () => {};
  vm.runInNewContext(ler("static/expediente.js") + "\n" + ler("static/vida.js"), contexto);
  const m = contexto.Vida.criarMundo(predio);
  contexto.Vida.passo(m, 0.05);
  const em = Object.fromEntries(contexto.Vida.terminais().map(k => [k.dado.id, k.salaT && k.salaT.nome]));
  assert.deepEqual(em, { chefe: "Ninho", peao: "Ninho", maestro: "Reunião", espera: "Recepção" });
}

// ---------- app.js: a ação do sprite, o cartão e o widget ------------------------------------------------------------
{
  const app = ler("static/app.js");
  const trecho = (de, ate) => { const i = app.indexOf(de), f = app.indexOf(ate, i); assert.ok(i >= 0 && f > i, de); return app.slice(i, f); };
  const funcao = nome => { const r = new RegExp(`\\nfunction ${nome}\\([\\s\\S]*?\\n\\}\\n`).exec(app); assert.ok(r, nome); return r[0]; };
  const elem = (tag, classe, texto) => ({ tag, classe, textContent: texto || "", filhos: [], dataset: {}, style: {}, childNodes: [],
    classList: { contains: () => false }, contains: () => false, append(...f) { this.filhos.push(...f); }, replaceChildren(...f) { this.filhos = f; },
    setAttribute() {}, addEventListener() {}, getContext: () => ({ scale() {} }), focus() {} });
  const textos = n => (typeof n === "string" ? [n] : [n.textContent, ...(n.filhos || []).flatMap(textos)].filter(Boolean));
  const desenhos = [], ficha = elem("div");
  let lista = [];
  const contexto = { elem, document: { createElement: elem, createTextNode: s => s }, Sprites: { terminal: (...a) => desenhos.push([a[7], a[8]]), balao() {} },
    Avatar: { semente: () => 1 }, window: {}, Ponte: { terminais: () => lista, workspace: () => "Ninho", band: () => "Setor de Ana", dia: () => [] },
    Vida: { terminais: () => [], necessidades: () => null, afinidades: () => [] }, ctx: { save() {}, restore() {}, scale() {} }, escala: 1, combina: () => true,
    performance: { now: () => 0 }, Math, Date, $: () => ficha, fecharFicha() {}, blocoDecisao: () => null, requestAnimationFrame() {}, marcarRolavel() {},
    fichaTucano: () => elem("section", null, "Abra o Tucano para aprovar."), fecharFichaTucano() {},
    iconeSvg: () => elem("svg"), fecharFichaDoAtalho() {}, focoNoMapa() {}, renderFicha() {}, seguir: null, fichaTerm: "t", assinaturaFicha: "" };
  contexto.window = contexto;
  vm.runInNewContext([trecho("const ESPERA_TERM", "// ---------- responder pelo escritório"), funcao("desenharTerminal"),
    trecho("const CLASSE_TERM", "function abrirFichaTerminal"), funcao("renderFichaTerminal")].join("\n") +
    "\nglobalThis.t = { desenharTerminal, miniTerminal, linhaTerminal, renderFichaTerminal };", contexto);
  const d = (estado, provedor = "Tucano", extra = {}) => ({ id: "t", nome: "Ana", provedor, papel: "Vendas", estado, projeto: "Loja", atividade: "",
    gerente: false, workspace: "tucano", band: "b", ajudantes: 0, desde: "", ...extra });
  const mapa = (dado, k = {}) => { desenhos.length = 0; contexto.t.desenharTerminal({ dado, anda: 0, rota: [], x: 0, y: 0, lado: 1, cor: 0, ...k }, 0); return desenhos[0][0]; };
  assert.deepEqual(["ocupado", "aprovacao", "pergunta", "erro", "livre"].map(e => mapa(d(e))), ["parar", "esperar", "esperar", "erro", "ficar"]);
  assert.equal(mapa(d("erro"), { rota: [[1, 1]] }), "andar");
  assert.equal(mapa(d("erro"), { dorme: true }), "dormir");
  assert.equal(mapa(d("livre"), { feliz: true }), "acenar");
  assert.equal(mapa(d("erro", "Codex")), "esperar", "os terminais seguem como antes");
  const mini = (dado, espera) => { desenhos.length = 0; contexto.t.miniTerminal(dado, espera); return desenhos[0][0]; };
  assert.deepEqual([mini(d("erro"), true), mini(d("aprovacao"), true), mini(d("ocupado"), false), mini(d("erro", "Codex"), true)], ["erro", "esperar", "parar", "esperar"]);

  const widget = (dado, espera) => textos(contexto.t.linhaTerminal(dado, espera)).join(" | ");
  assert.match(widget(d("aprovacao"), true), /Aprove no Tucano · Loja/);
  assert.match(widget(d("pergunta"), true), /Responda no Tucano · Loja/);
  assert.match(widget(d("erro"), true), /Responda no Tucano/);
  assert.match(widget(d("aprovacao", "Codex"), true), /Responda no terminal · Loja/);
  assert.match(widget(d("ocupado", "Tucano", { projeto: "" }), false), /Trabalhando no Tucano/);

  const cartao = dado => { lista = [dado]; contexto.assinaturaFicha = ""; contexto.t.renderFichaTerminal(); return textos(ficha).join(" | "); };
  const chefe = cartao(d("aprovacao", "Tucano", { gerente: true }));
  assert.match(chefe, /Chefe de setor/);
  assert.match(chefe, /Ninho · Setor de Ana/);
  assert.match(chefe, /Abra o Tucano para aprovar\./);
  assert.doesNotMatch(chefe, /Maestro|Ajudantes|no próprio terminal/);
  const maestro = cartao(d("ocupado", "Codex", { gerente: true }));
  assert.match(maestro, /Maestro/);
  assert.match(maestro, /Ajudantes/);
  assert.match(maestro, /Responder é no próprio terminal\./);
}

console.log("test_tucano.js: ok");
