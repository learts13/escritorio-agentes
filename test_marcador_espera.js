"use strict";
// O marcador de quem espera você (static/app.js, desenharEtiqueta): 4 cantoneiras em pixel (L de 3 px) em volta da caixa
// do boneco, pelo Sprites.cantoneiras (fillRect inteiro), contorno escuro de 1 px e a cor âmbar ou azul por dentro,
// pulso de 2 quadros (afastam 1 px e voltam), paradas com movimento reduzido, na camada das etiquetas. Vale para toda
// família que passa pelo desenharEtiqueta (gente, bichinhos, terminalzinhos e tucaninhos).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const contexto = { window: {}, document: { createElement: () => ({ getContext: () => ({}) }) } };
vm.runInNewContext(fs.readFileSync("static/sprites.js", "utf8"), contexto);
const { cantoneiras } = contexto.window.Sprites;

function pintar(x0, y0, x1, y1, e, abre) {
  const px = new Map(), ctx = { fillStyle: "", fillRect(x, y, w, h) {
    for (const v of [x, y, w, h]) assert.ok(Number.isInteger(v), `fora da grade: ${[x, y, w, h]}`);
    assert.ok(w === 1 && h === 1);
    assert.ok(!px.has(`${x},${y}`), `pintado duas vezes: ${x},${y}`); px.set(`${x},${y}`, this.fillStyle);
  } };
  cantoneiras(ctx, x0, y0, x1, y1, "#escuro", "#cor", e, abre);
  return px;
}
const v4 = (x, y) => [[0, -1], [-1, 0], [1, 0], [0, 1]].map(([a, b]) => `${x + a},${y + b}`);
for (const e of [1, 2, 3]) for (const abre of [0, 1]) {
  const [x0, y0, x1, y1] = [-10, -22, 10, 1], d = abre * e, nome = `e=${e} abre=${abre}`, px = pintar(x0, y0, x1, y1, e, abre);
  const cor = [...px].filter(([, c]) => c === "#cor").map(([k]) => k.split(",").map(Number));
  // 4 Ls de braço 3e e espessura e: 4 x (3e x e + e x 2e) pixels de cor, nos cantos (afastados d no pulso)
  assert.equal(cor.length, 4 * (3 * e * e + 2 * e * e), nome);
  for (const [cx, cy] of [[x0 - d, y0 - d], [x1 + d, y0 - d], [x0 - d, y1 + d], [x1 + d, y1 + d]]) assert.equal(px.get(`${cx},${cy}`), "#cor", `${nome}: canto ${cx},${cy}`);
  // o meio da caixa fica livre (não cobre o boneco) e nada sai do contorno de e em volta dos cantos
  for (const [x, y] of cor) {
    assert.ok(Math.min(x - (x0 - d), (x1 + d) - x) < 3 * e && Math.min(y - (y0 - d), (y1 + d) - y) < 3 * e, `${nome}: cor fora dos cantos em ${x},${y}`);
    assert.ok(v4(x, y).every(v => px.has(v)), `${nome}: a cor encosta no fundo em ${x},${y}`);   // contorno escuro em volta
  }
  assert.ok(!px.has(`${Math.round((x0 + x1) / 2)},${Math.round((y0 + y1) / 2)}`), nome);
  for (const k of px.keys()) { const [x, y] = k.split(",").map(Number); assert.ok(x >= x0 - d - e && x <= x1 + d + e && y >= y0 - d - e && y <= y1 + d + e, `${nome}: ${k}`); }
}

// o app.js: cantoneiras no lugar do anel, na caixa de cada família, pulso de 2 quadros e parado com movimento reduzido
const app = fs.readFileSync("static/app.js", "utf8");
const bloco = app.slice(app.indexOf("if (espera) { // o marcador de quem espera"), app.indexOf("desenharSelo(b, est, bx, by, r, t);"));
assert.ok(bloco.length > 0);
assert.doesNotMatch(bloco, /ellipse|stroke\(|Sprites\.anel/, "nada de elipse nem anel no chão");
assert.match(bloco, /Sprites\.cantoneiras\(ctx, /);
assert.match(bloco, /b\.dado \? CAIXA_TERMINAL : CAIXA_BONECO/, "a caixa do terminalzinho/tucaninho e a do avatar");
assert.match(bloco, /abre = menosMovimento\.matches \? 0 : Math\.floor\(t \/ 400\) % 2/);
assert.match(bloco, /"#14121c",\s+Mapa\.cor\(est\.classe === "aprovacao" \? "ambar" : "azul"\), e, abre\)/);
assert.match(app, /const CAIXA_BONECO = \[-10, -22, 10, 1\], CAIXA_TERMINAL = \[-8, -20, 9, 1\];/);
for (const fila of ["visiveis", "visitas", "terminais", "npcs"]) assert.match(app, new RegExp(`${fila}[^\\n]*desenharEtiqueta\\(`), fila);
console.log("test_marcador_espera: ok");
