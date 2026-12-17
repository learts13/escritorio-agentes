"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ambiente = vm.createContext({ window: {}, TextEncoder, structuredClone });
vm.runInContext(fs.readFileSync("static/planta.js", "utf8"), ambiente);
const Planta = vm.runInContext("Planta", ambiente);
const atual = Planta.vazia();
atual.salas.lounge = { piso: 2 };
atual.novos.push({ sala: "lounge", sprite: "sofa", x: 12, y: 10 });
const r = Planta.rascunho(atual);
const estilo = { piso: 4, parede: 3, luz: 2 };
assert.equal(r.ambientar("lounge", estilo), true);
assert.deepEqual({ ...r.planta.salas.lounge }, estilo);
assert.equal(r.ambientar("lounge", { piso: 1, luz: 5 }), false);
assert.equal(r.ambientar("lounge", { luz: true }), false);
assert.equal(r.desfazer(), true);
assert.equal(JSON.stringify(r.planta), JSON.stringify(atual));
assert.equal(r.refazer(), true);
assert.equal(r.pintar("lounge", "luz", null), true);
assert.equal(r.planta.salas.lounge.luz, undefined);
assert.equal(r.planta.salas.lounge.piso, 4);
assert.equal(r.planta.novos.length, 1);
console.log("Estúdio de salas: composição, limites, móveis e histórico OK");

// O alvo da entrada acompanha a posição gerada pela planta, inclusive em andares grandes.
const app = fs.readFileSync("static/app.js", "utf8");
const inicio = app.indexOf("function salaDaPortaEm(");
const porta = app.slice(inicio, app.indexOf("\n}", inicio) + 2);
const recepcao = { tipo: "recepcao" };
const sala = vm.runInNewContext(porta + "\nsalaDaPortaEm", {
  predio: { fachada: { porta: { x: 612, y: 475 } }, salas: [recepcao], portas: [] }
});
assert.equal(sala({ x: 612, y: 463 }), recepcao);
assert.equal(sala({ x: 615, y: 483 }), recepcao);
assert.equal(sala({ x: 613, y: 500 }), null);
assert.equal(sala({ x: 590, y: 463 }), null);
