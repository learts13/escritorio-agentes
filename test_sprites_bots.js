"use strict";
// Verifica os pixels da família pela entrada usada pelo mapa, incluindo contorno e espelho.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const document = { createElement() {
  const pixels = [];
  return { pixels, getContext: () => ({
    fillRect(x, y, w, h) {
      for (let i = y; i < y + h; i++) for (let j = x; j < x + w; j++) (pixels[i] ||= [])[j] = this.fillStyle;
    }
  }) };
} };
const window = {};
vm.runInNewContext(fs.readFileSync("static/sprites.js", "utf8"), { window, document });
const S = window.Sprites;

function quadro(provedor, acao, { estado = "pergunta", esquerda = false, f = 0, t = 0 } = {}) {
  let sprite;
  const c = { fillRect() {}, drawImage(img, x, y) {
    assert.equal(sprite, undefined, "o mapa já desenha o selo de espera");
    assert.deepEqual([img.width, img.height], [16, 20], "14×18 mais contorno");
    assert.ok(x >= 0 && x + img.width <= 22 && y >= 0 && y + img.height <= 22, "cabe na miniatura");
    sprite = img;
  } };
  S.terminal(c, 5, 20, f, esquerda, 0, t, acao, { provedor, estado });
  return Array.from({ length: 20 }, (_, y) => Array.from({ length: 16 }, (_, x) => sprite.pixels[y]?.[x]));
}

const acoes = ["ficar", "parar", "esperar", "erro", "acenar", "dormir", "andar"];
for (const provedor of ["MausBot", "OpenBot"]) {
  assert.notEqual(S.familia({ provedor }), S.tucano);
  assert.equal(S.familia({ provedor: provedor.toLowerCase() }), null);
  const poses = new Set();
  for (const acao of acoes) {
    const pixels = quadro(provedor, acao);
    poses.add(JSON.stringify(pixels));
    assert.deepEqual(quadro(provedor, acao, { esquerda: true }), pixels.map(linha => linha.reverse()));
  }
  assert.equal(poses.size, acoes.length, "cada ação tem uma pose");
  assert.equal(new Set([0, 1, 2, 3].map(f => JSON.stringify(quadro(provedor, "andar", { f })))).size, 4);
  assert.notDeepEqual(quadro(provedor, "acenar"), quadro(provedor, "acenar", { t: 180 }));
  assert.notDeepEqual(quadro(provedor, "parar"), quadro(provedor, "parar", { t: 300 }));
  assert.deepEqual(quadro(provedor, "esperar", { estado: "erro" }), quadro(provedor, "erro"));
}
const silhueta = p => quadro(p, "ficar").map(linha => linha.map(Boolean));
assert.notDeepEqual(silhueta("MausBot"), silhueta("OpenBot"), "distinguíveis mesmo sem cor");
console.log("test_sprites_bots: ok");
