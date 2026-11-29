"use strict";
// Capricho F3 (interações e juice): a tarefa concluída na mesa solta o evento "pronto" com o ponto em cima da mesa
// (vida.js), o confete de 3 cores sai dali e some com menos movimento (efeitos.js), e os fios do anel de seleção, do
// cartão em degraus, do bipe, da sala piscando em âmbar e da cortina de 6 degraus do Mundo estão ligados.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// ---------- vida.js: "pronto" com x,y em cima da mesa
let agora = 1000;
const ctxVida = {
  URLSearchParams: class { get() { return null; } }, location: { search: "" },
  window: { matchMedia: () => ({ matches: false }) }, performance: { now: () => agora * 1000 },
  document: { hidden: false, addEventListener() {} }, Ceu: { agora: () => ({ h: 10, escuro: 0 }) },
  Andar: { com: rota => rota }, fetch: () => Promise.reject(new Error("sem rede no teste")), console,
};
ctxVida.window.Ceu = ctxVida.Ceu; ctxVida.window.document = ctxVida.document; ctxVida.window.performance = ctxVida.performance;
vm.runInNewContext(fs.readFileSync("static/vida.js", "utf8"), ctxVida);
const Vida = ctxVida.window.Vida;

const sala = { tipo: "mesas", chave: "dev", nome: "Dev", px: 20, py: 20, pw: 160, ph: 80, chao: 40, portas: [100] };
const mesa = { sala, x: 60, topo: 40, saida: 60, pe: 70, handle: "ana" };
const predio = { salas: [sala], baixo: [], vagas: [], objetos: [], entrada: { x: 10, calcadaY: 200 }, corredorY: 12, corredorTopo: 0, corredorAlt: 20,
  corredores: [{ topo: 0, alt: 20, y: 12, lig: [] }], livre: () => true, ringue: null };
const mundo = Vida.criarMundo(predio);
const agentes = [{ id: "a1", handle: "ana", nome: "Ana", funcao: "Dev" }];
const mesas = new Map([["ana", mesa]]);
Vida.sincronizar(mundo, agentes, [{ agente_id: "a1", status: "running" }], mesas, () => ({}), true);
mundo.eventos.splice(0);
Vida.sincronizar(mundo, agentes, [], mesas, () => ({}), false);
const pronto = mundo.eventos.find(e => e.nome === "pronto");
assert.ok(pronto, "a tarefa concluída solta o evento pronto");
assert.equal(pronto.x, mesa.x, "o confete sai do meio da mesa");
assert.equal(pronto.y, mesa.topo - 4, "e de cima do tampo");

// ---------- efeitos.js: 24 papéis de 3 cores; com menos movimento, nenhum
function efeitos(calmo) {
  const c = { console, matchMedia: () => ({ matches: calmo }), performance: { now: () => 0 } };
  c.window = c;
  vm.runInNewContext(fs.readFileSync("static/efeitos.js", "utf8"), c);
  return c.window.Efeitos;
}
assert.equal(efeitos(false).confete(60, 36), 24, "o estouro tem 24 papéis");
assert.equal(efeitos(true).confete(60, 36), 0, "com menos movimento, sem confete");
const ef = fs.readFileSync("static/efeitos.js", "utf8");
assert.match(ef, /CONFETE_MESA = \["#facc15", "#22d3ee", "#f43f5e"\]/, "3 cores no confete da mesa");

// ---------- fios no app.js, no CSS, no som e no Mundo
const app = fs.readFileSync("static/app.js", "utf8"), css = fs.readFileSync("static/estilo.css", "utf8");
const som = fs.readFileSync("static/som.js", "utf8"), mun = fs.readFileSync("static/mundo.js", "utf8");
assert.match(app, /e\.nome === "pronto" && e\.x != null\) Efeitos\.confete\(e\.x, e\.y\)/, "o app solta o confete no evento pronto");
assert.match(app, /anelDeSelecao\(b, menosMovimento\.matches \? 0 : t, espera\)/, "o anel de seleção para com menos movimento");
assert.match(app, /desenharAlertaDasSalas\(menosMovimento\.matches \? 0 : t\)/, "a sala em âmbar não pisca com menos movimento");
assert.match(app, /Som\.evento\("selecionar"\)/, "o toque no agente toca o bipe");
assert.match(som, /selecionar: \["ambiente"/, "o bipe fica na categoria ambiente (só com som ligado)");
assert.match(css, /animation: subir-pixel 160ms steps\(4, end\)/, "o cartão sobe em 4 degraus");
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation: none !important/, "com menos movimento, o cartão não anima");
assert.match(mun, /Math\.ceil\(Math\.min\(1, trans\.k\) \* 6\) \/ 6/, "a cortina anda em 6 degraus");
assert.match(mun, /trans\.k \+= Math\.min\(dt, 0\.05\) \/ 0\.3/, "6 quadros de 50 ms por metade");
assert.match(mun, /if \(!nivel \|\| reduzido \|\| opcoes\.instantaneo\) return trocar/, "com menos movimento, troca sem cortina");

console.log("test_capricho_juice.js: ok");
