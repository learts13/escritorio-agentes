"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");

const app = readFileSync("static/app.js", "utf8");
const inicio = "// ---------- busca por nome";
const fim = "// ---------- acontecendo agora";
const script = app.slice(app.indexOf(inicio), app.indexOf(fim));
const principal = { id: "principal", nome: "Térreo" };
const outro = { id: "abcd1234", nome: "Anexo" };
const sala = { chave: "cozinha", nome: "Cozinha" };
const alvo = { andar: principal.id, sala: sala.chave };

function abrir(mem = new Map()) {
  const avisos = [], focos = [];
  const c = {
    console, config: { base: "https://predio.exemplo", andar: principal.id },
    estado: { usuario: "ana" }, estadoAndar: principal.id, andares: [principal, outro],
    predio: { salas: [], baixo: [sala] }, trocando: false, Brincar: { demo: false },
    Andar: { atual: principal.id, valido: id => id === "principal" || /^[0-9a-f]{8}$/.test(id) },
    localStorage: {
      getItem: k => mem.get(k), setItem: (k, v) => mem.set(k, v),
    },
    document: { addEventListener() {} },
    $: id => id === "favoritos-anuncio" ? { set textContent(t) { avisos.push(t); } } : { addEventListener() {}, hidden: true },
    trocarAndar: async () => false, anunciarAndar: t => avisos.push(t),
    voltarDaBusca: () => focos.push("mapa"), focarSala: s => focos.push(s),
  };
  vm.createContext(c);
  vm.runInContext(script, c);
  c.js = codigo => JSON.parse(JSON.stringify(vm.runInContext(codigo, c)));
  c.exec = codigo => vm.runInContext(codigo, c);
  c.avisos = avisos;
  c.focos = focos;
  return c;
}

test("recarrega apenas as chaves da conta e da instalação confirmadas", () => {
  const mem = new Map(), a = abrir(mem);
  a.exec('alternarFavorito({ andar: "principal", sala: "cozinha" })');
  assert.deepEqual(JSON.parse([...mem.values()][0]), [alvo]);
  const b = abrir(mem);
  assert.deepEqual(b.js("favoritosDaConta()"), [alvo]);
  b.estado = {};
  assert.deepEqual(b.js("favoritosDaConta()"), []);
  b.estado = { usuario: "bia" };
  assert.deepEqual(b.js("favoritosDaConta()"), []);
  b.estado = { usuario: "ana" };
  b.config.base = "https://outro-predio.exemplo";
  assert.deepEqual(b.js("favoritosDaConta()"), []);
});

test("resolve apenas chaves vigentes, com nomes atuais, sem expor salas remotas ou pisos revogados", () => {
  const c = abrir();
  c.exec('alternarFavorito({ andar: "principal", sala: "cozinha" }); alternarFavorito({ andar: "abcd1234" })');
  c.predio.baixo = [{ ...sala, nome: "Copa" }];
  c.andares = [principal, { ...outro, nome: "Bloco B" }];
  assert.deepEqual(c.js("opcoesFavoritos().filter(a => a.salvo).map(a => a.nome)"), ["Bloco B", "Copa"]);
  c.predio.baixo = [];
  c.andares = [principal];
  assert.deepEqual(c.js("opcoesFavoritos().filter(a => a.salvo)"), []);
  c.andares = [principal, outro];
  c.Andar.atual = c.config.andar = c.estadoAndar = outro.id;
  c.predio.baixo = [sala];
  assert.deepEqual(c.js("opcoesFavoritos().filter(a => a.salvo).map(a => a.nome)"), ["Anexo"]);
});

test("continua em memória com o storage bloqueado e não persiste em demo", () => {
  const c = abrir();
  Object.defineProperty(c, "localStorage", { get() { throw Error("bloqueado"); } });
  c.exec('alternarFavorito({ andar: "principal", sala: "cozinha" })');
  assert.deepEqual(c.js("favoritosDaConta()"), [alvo]);
  const mem = new Map(), d = abrir(mem);
  d.config.demo = true;
  d.exec('alternarFavorito({ andar: "principal", sala: "cozinha" })');
  assert.equal(mem.size, 0);
});

test("uma troca falha mantém o foco e uma sala removida jamais é aberta", async () => {
  const c = abrir();
  await c.exec('abrirFavorito({ andar: "abcd1234" })');
  assert.deepEqual(c.focos, []);
  assert.match(c.avisos.at(-1), /andar/);
  c.predio.baixo = [];
  await c.exec('abrirFavorito({ andar: "principal", sala: "cozinha" })');
  assert.deepEqual(c.focos, []);
  assert.match(c.avisos.at(-1), /sala/);
  c.predio.baixo = [sala];
  await c.exec('abrirFavorito({ andar: "principal", sala: "cozinha" })');
  assert.deepEqual(c.focos, ["mapa", sala]);
});

test("revalida o piso e a identidade depois de uma troca assíncrona", async () => {
  for (const muda of [
    c => { c.andares = [principal]; },
    c => { c.estado = { usuario: "bia" }; },
  ]) {
    const c = abrir();
    c.trocarAndar = async () => {
      c.Andar.atual = c.config.andar = c.estadoAndar = outro.id;
      muda(c);
      return true;
    };
    await c.exec('abrirFavorito({ andar: "abcd1234" })');
    assert.deepEqual(c.focos, []);
    assert.match(c.avisos.at(-1), /disponível/);
  }
});

test("Escape em um favorito salvo fecha o painel desktop e volta ao campo", () => {
  const foco = [], ouvintes = new Map(), elementos = new Map();
  const contexto = {
    menuLargo: { matches: true }, document: { addEventListener() {} },
    $(id) {
      if (!elementos.has(id)) elementos.set(id, {
        hidden: false, addEventListener: (e, fn) => ouvintes.set(`${id}:${e}`, fn),
        focus: () => foco.push(id), setAttribute() {}, removeAttribute() {},
      });
      return elementos.get(id);
    },
  };
  vm.runInNewContext(script, contexto);
  let parou = false;
  ouvintes.get("busca-painel:keydown")({ key: "Escape", stopPropagation: () => { parou = true; } });
  assert.equal(parou, true);
  assert.deepEqual(foco, ["busca"]);
  assert.equal(elementos.get("busca-painel").hidden, true);
});
