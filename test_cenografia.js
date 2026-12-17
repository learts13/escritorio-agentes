"use strict";
// node test_cenografia.js — planta e medidas do atlas reais, canvas em memória.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const fundo = new Proxy({}, { get: (_, k) => k === "measureText" ? () => ({ width: 36 }) : () => {} });
const ambiente = {
  console, matchMedia: () => ({ matches: false }),
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  document: { documentElement: {}, createElement: () => ({ getContext: () => fundo }) },
};
ambiente.window = ambiente;
vm.createContext(ambiente);
for (const nome of ["mapa", "cenografia"]) {
  vm.runInContext(fs.readFileSync("static/" + nome + ".js", "utf8"), ambiente);
}
const { Mapa, Cenografia } = ambiente;
const atlas = { img: {}, json: JSON.parse(fs.readFileSync("static/tema/atlas.json", "utf8")) };
const grupos = ["Dev", "Produto", "Vendas", "Marketing"].map(nome => ({
  nome, handles: Array.from({ length: 8 }, (_, i) => nome + i),
}));
const P = Mapa.montarPredio(atlas, { empresa: "DM", equipe: { mural: true } }, grupos);
const dia = { h: 9, escuro: 0 }, noite = { h: 21, escuro: 0.9 };

function desenhar(pintar) {
  const feitos = [], pilha = [];
  const c = {
    fillStyle: "original",
    save() { pilha.push(this.fillStyle); },
    restore() { this.fillStyle = pilha.pop(); },
    fillRect(x, y, w, h) {
      assert.ok([x, y, w, h].every(Number.isInteger) && w > 0 && h > 0, "pixel inteiro");
      feitos.push({ x, y, w, h, cor: this.fillStyle });
    },
  };
  pintar(c);
  assert.equal(pilha.length, 0);
  assert.equal(c.fillStyle, "original");
  return feitos;
}
function camada(ceu, tipo, t = 0, predio = P) {
  return desenhar(c => Cenografia.chao(c, predio, {}, ceu, t, { tipo: () => tipo }));
}
const sobre = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const dentro = (a, b) => a.x >= b.x && a.x + a.w <= b.x + b.w && a.y >= b.y && a.y + a.h <= b.y + b.h;
const reservas = [...P.quadros];
for (const s of [...P.salas, ...P.baixo]) {
  for (const r of [s.placaLogo, s.logo, s.mural]) if (r) reservas.push(r);
  if (s.placa) reservas.push({ ...s.placa, w: s.placa.total, h: Mapa.PLACA_H });
}
const claro = camada(dia, "limpo");
assert.ok(claro.length > 0);
assert.deepEqual(camada(dia, "limpo"), claro);
assert.notDeepEqual(camada(noite, "limpo"), claro);
assert.notDeepEqual(camada({ ...dia, h: 15 }, "limpo"), claro);
assert.notDeepEqual(camada(dia, "chuva", 0.4), camada(dia, "chuva"));
for (const tipo of ["limpo", "nublado", "garoa", "chuva", "tempestade", "neve", "neblina"]) {
  const feitos = camada(noite, tipo);
  for (const r of reservas) assert.ok(!feitos.some(f => sobre(f, r)), "área protegida " + JSON.stringify(r));
  for (const j of P.janelas) assert.ok(feitos.some(f => dentro(f, j)), "cidade visível em cada janela");
}
for (let estilo = 0; estilo < 5; estilo++) {
  const j = { x: 10, y: 12, w: 22, h: 22, estilo };
  const janela = { salas: [], baixo: [], janelas: [j] };
  for (const ceu of [dia, noite]) {
    const feitos = camada(ceu, "chuva", 0.7, janela);
    assert.ok(feitos.length && feitos.every(f => dentro(f, j)));
    assert.ok(feitos.every(f => !sobre(f, { x: 21, y: 12, w: 1, h: 22 })), "caixilho vertical");
    assert.ok(feitos.every(f => !sobre(f, { x: 10, y: 23, w: 22, h: 1 })), "travessa");
  }
}

const objeto = P.objetos.find(o => o.tipo === "mesa");
for (const monitores of [1, 2, 3]) {
  const m = { ...objeto.mesa, monitores }, o = { ...objeto, mesa: m };
  const b = { lugar: { tipo: "mesa", mesa: m }, trabalho: { status: "running" } };
  const pintar = (agente, t = 0) => desenhar(c => Cenografia.mesa(c, o, agente, t, dia));
  for (const outro of [null, {}, { ...b, lugar: null }, { ...b, destino: { tipo: "fora" } },
    { ...b, situacao: "fora" }, { ...b, situacao: "esp" },
    { ...b, lugar: { tipo: "mesa", mesa: {} } }, { ...b, trabalho: { status: "waiting_input" } },
    { ...b, trabalho: { status: "waiting_approval" } }]) assert.deepEqual(pintar(outro), []);
  const telas = (monitores === 1 ? [-13] : [-14, 8]).map(dx => ({ x: m.x + dx, y: m.topo - 5, w: 6, h: 5 }));
  const estilos = new Set();
  for (const rotulo of ["Implementando", "Pesquisando", "Revisando", "Tarefa"]) {
    b.trabalho.rotulo = rotulo + " conteúdo privado";
    const fixo = pintar(b);
    assert.ok(telas.every(r => fixo.some(f => dentro(f, r))), "todos os monitores");
    for (let i = 0; i < 6; i++) {
      assert.ok(pintar(b, i / 5).every(f => telas.some(r => dentro(f, r))), "só dentro das telas");
    }
    assert.deepEqual(fixo, pintar(b));
    assert.notDeepEqual(fixo, pintar(b, 0.25));
    b.trabalho.rotulo = rotulo + " outro conteúdo";
    b.trabalho.status = "still_running";
    assert.deepEqual(fixo, pintar(b), "arte independente do conteúdo privado");
    estilos.add(JSON.stringify(fixo));
  }
  assert.equal(estilos.size, 4);
}
const simples = { x: 64, y: 48, w: 32, h: 18, monitores: 1 };
const ativo = { situacao: "trab", trabalho: { status: "running", rotulo: "Revisão" } };
const compacto = desenhar(c => Cenografia.mesa(c, simples, ativo, 0, noite));
assert.ok(compacto.length && compacto.every(r => dentro(r, { x: 51, y: 43, w: 6, h: 5 })));
console.log("test_cenografia.js: ok");
