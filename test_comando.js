// Ciclo da conta fora da tela do escritório. O teste não cria sessão nem abre a cidade.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const eventos = new Map(), elementos = new Map();
function elemento() {
  return {
    hidden: true, open: false, style: {}, append() {}, replaceChildren() {}, setAttribute() {}, reset() {},
    getContext: () => ({ clearRect() {} }), querySelector: () => null,
    addEventListener(nome, fn) { this[nome] = fn; },
  };
}
const document = {
  createElement: elemento,
  getElementById(id) {
    if (!elementos.has(id)) elementos.set(id, elemento());
    return elementos.get(id);
  },
};
const mundo = {}, config = { previa: false, base: "/instalacao" }, estado = { usuario: "ana" };
const localStorage = { removeItem(k) { delete this[k]; } };
const contexto = {
  window: {}, document, $: document.getElementById, mundo, config, estado, localStorage, trocando: false, estadoAndar: "principal",
  Missoes: require("./static/missoes.js"), addEventListener: (k, fn) => eventos.set(k, fn),
  ResizeObserver: class { observe() {} }, cancelAnimationFrame() {},
  Andar: { atual: "principal", geracao: 0, perfil: () => ({ noSaguao: false }) },
  chaveContaFavoritos: () => config.base + "/" + estado.usuario, podeExibirRecepcao: () => true,
};
vm.runInNewContext(fs.readFileSync("static/comando.js", "utf8"), contexto);
const chave = (conta, andar, base = "/instalacao") => "firmopolis:cidade:1:" + JSON.stringify(base + "/" + conta) + ":" + andar;
for (const andar of ["principal", "aabbccdd"]) localStorage[chave("ana", andar)] = "plano";
localStorage[chave("bia", "principal")] = "novo";
localStorage[chave("ana", "principal", "/outra")] = "outra";
contexto.window.Comando.atualizar();
assert.equal(document.getElementById("abrir-cidade").hidden, true);
eventos.get("acesso:suspender")();
estado.usuario = "bia";
contexto.window.Comando.atualizar();
eventos.get("acesso:descartar")();
assert.equal(localStorage[chave("ana", "principal")], undefined);
assert.equal(localStorage[chave("ana", "aabbccdd")], undefined);
assert.equal(localStorage[chave("bia", "principal")], "novo");
assert.equal(localStorage[chave("ana", "principal", "/outra")], "outra");
let parou = false;
document.getElementById("cidade").keydown({ altKey: true, shiftKey: true, code: "KeyP", stopPropagation() { parou = true; } });
assert.equal(parou, false);
console.log("Cidade OK — descarte da sessão fora do escritório, troca de conta, instalação e atalho.");
