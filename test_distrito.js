"use strict";
// node test_distrito.js — um contexto mínimo registra as mesmas operações do canvas.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

const janela = {};
runInNewContext(readFileSync(join(__dirname, "static/distrito.js"), "utf8"), { window: janela });
const { desenhar } = janela.Distrito;

const predios = ["oficina", "torre", "jardim", "oficina"].map((estilo, i) => ({
  id: "p" + i, nome: ["Oficina", "Torre", "Jardim de Ipês", "Estação"][i],
  cor: ["#d64326", "#4ab", "#04b372", "#f79229"][i], estilo,
  entregas: [0, 5, 15, 40][i], ativas: i, bloqueios: i === 2 ? 1 : 0,
}));
const dados = { predios, atual: "p1", rotas: [], ceu: { h: 12, escuro: 0 }, clima: "limpo" };

function cena(d = dados, t = 0, largura = 464, altura = 158) {
  const pinturas = [], textos = [];
  let pilha = 0;
  const ctx = {
    save() { pilha++; },
    restore() { pilha--; },
    measureText(texto) { return { width: texto.length * 6 }; },
    fillText(texto, x, y) {
      assert.ok(Number.isInteger(x) && Number.isInteger(y));
      textos.push([texto, x, y, this.fillStyle]);
    },
    fillRect(x, y, w, h) {
      assert.ok(Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(w) && Number.isInteger(h));
      assert.ok(w > 0 && h > 0, "retângulo não vazio");
      assert.match(this.fillStyle, /^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
      pinturas.push([x, y, w, h, this.fillStyle]);
    },
  };
  const areas = Array.from(desenhar(ctx, largura, altura, d, t), a => ({ ...a }));
  assert.equal(pilha, 0);
  assert.deepEqual(areas.map(a => a.id), d.predios.map(p => p.id));
  let fim = 0;
  for (const { x, y, w, h } of areas) {
    assert.ok([x, y, w, h].every(Number.isInteger));
    assert.ok(x >= fim && x + w <= largura && y >= 0 && y + h <= altura);
    assert.ok(w >= 44 && h >= 44);
    assert.ok(textos.some(([, u, v]) => u >= x && u < x + w && v >= y && v < y + h));
    fim = x + w;
  }
  return { areas, pinturas, textos };
}

const parada = cena();
cena(dados, 12800);
assert.deepEqual(cena(), parada, "o quadro parado não depende do histórico");
assert.deepEqual(cena(dados, 79), parada, "o movimento é em degraus");
assert.notDeepEqual(cena(dados, 800).pinturas, parada.pinturas);
assert.notDeepEqual(cena({ ...dados, atual: "p3" }).pinturas, parada.pinturas);
assert.notDeepEqual(cena({ ...dados, ceu: { h: 23, escuro: 1 } }).pinturas, parada.pinturas);
for (const clima of ["chuva", "neve", "tempestade", "garoa", "neblina", "nublado"]) {
  const outra = cena({ ...dados, clima });
  assert.deepEqual(outra.areas, parada.areas);
  assert.notDeepEqual(outra.pinturas, parada.pinturas);
}
for (const largura of [144, 156, 199, 240, 464, 507, 620]) {
  const celular = largura <= 240;
  for (let n = 0; n <= (celular ? 2 : 4); n++) {
    const pagina = { ...dados, predios: predios.slice(0, n) };
    const outra = cena(pagina, 23451, largura, celular ? 144 : 158);
    assert.deepEqual(outra.areas, cena(pagina, 0, largura, celular ? 144 : 158).areas);
  }
}
for (const p of predios) {
  const tamanho = entregas => cena({ ...dados, predios: [{ ...p, entregas }] }, 0, 144, 144).areas[0].h;
  assert.ok(tamanho(1) > tamanho(0));
  assert.ok(tamanho(5000) > tamanho(1));
}

// A caixa na lateral identifica a van. Acompanha a viagem e troca de sentido a cada rota.
const ida = { de: "p0", para: "p3" }, volta = { de: "p3", para: "p0" };
const carga = (rotas, quadro) => cena({ ...dados, rotas }, quadro * 80).pinturas
  .find(([, , w, h, cor]) => w === 6 && h === 6 && cor === "#713d35")?.[0];
assert.equal(carga([], 0), undefined);
assert.equal(carga([{ de: "p0", para: "p0" }], 0), undefined);
assert.equal(carga([{ de: "fora", para: "longe" }], 0), undefined);
assert.ok(carga([ida], 0) < carga([ida], 35) && carga([ida], 35) < carga([ida], 69));
assert.ok(carga([ida, volta], 72) > carga([ida, volta], 72 + 35));
assert.ok(carga([{ de: "p0", para: "fora" }], 69) >= 464);
assert.ok(carga([{ de: "fora", para: "p3" }], 0) < 0);
for (const [quadro, i] of [[0, 0], [69, 3]]) {
  const { x, w } = parada.areas[i];
  assert.ok(Math.abs(carga([ida], quadro) - (x + w / 2)) < 14, "van parada na portaria correta");
}
console.log("Distrito OK — quadros, clima, fachadas, áreas de clique e transferências.");
