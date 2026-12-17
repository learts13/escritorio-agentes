"use strict";
// A planta deve levar à mesma sala com mouse e toque. As setas não dependem
// da resolução da miniatura nem do nome (dois projetos podem ter o mesmo nome).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const fonte = fs.readFileSync("static/guia_salas.js", "utf8");
const { projetar, vizinha } = vm.runInNewContext(fonte + "\nGuiaSalas");

for (const r of [{ x: 32, y: 16, w: 1168, h: 432 }, { x: 48, y: 32, w: 576, h: 1920 }]) {
  const p = projetar(r, 112, 48);
  assert.ok(p.x(r.x) >= 2 && p.x(r.x + r.w) <= 110);
  assert.ok(p.y(r.y) >= 2 && p.y(r.y + r.h) <= 46);
  const pixel = Math.max(r.w / 108, r.h / 44);
  for (const f of [0.1, 0.5, 0.8]) {
    const x = r.x + f * r.w, y = r.y + f * r.h;
    const alvo = p.mundo(p.x(x), p.y(y));
    assert.ok(Math.abs(alvo.x - x) <= pixel / 2 && Math.abs(alvo.y - y) <= pixel / 2);
  }
}
const a = { nome: "Dev" }, b = { nome: "Dev" }, salas = [a, b];
assert.equal(vizinha(salas, null, 1), a);
assert.equal(vizinha(salas, null, -1), b);
assert.equal(vizinha(salas, a, -1), b);
assert.equal(vizinha(salas, b, 1), a);
assert.equal(vizinha([a], a, 1), a);

const app = fs.readFileSync("static/app.js", "utf8");
// Ao abrir #novidades com pedidos pendentes, o palco oculto não pode zerar o zoom
// nem consumir o primeiro enquadramento. O mesmo vale ao redimensionar fora do mapa.
const medir = app.slice(app.indexOf("function ajustarEscala()"), app.indexOf("function encaixe()"));
for (const largura of [0, 358]) {
  const c = { predio: { W: 1232, H: 548 }, vw: largura, vh: largura, cam: { ajustada: !!largura },
    window: { devicePixelRatio: 1 }, $: () => ({ clientWidth: 0, classList: { contains: () => false } }) };
  vm.runInNewContext(medir + "\najustarEscala()", c);
  assert.equal(c.vw, largura);
  assert.equal(c.cam.ajustada, !!largura);
}
const camera = app.slice(app.indexOf("function encaixe()"), app.indexOf("// Somente o botão explícito muda a câmera"));
for (const [vw, vh, dpr] of [[358, 523, 1], [288, 460, 2], [1072, 477, 1], [1800, 680, 2]]) {
  const predio = { W: 1232, H: 548 }, cam = {};
  const c = { cam, predio, vw, vh, dpr, tela: { width: vw * dpr, height: vh * dpr },
    menosMovimento: { matches: true }, marcarSala() {}, seguir: null };
  vm.runInNewContext(camera, c);
  c.verTudo();
  assert.ok(predio.W * cam.k <= c.tela.width + 0.001);
  assert.ok(predio.H * cam.k <= c.tela.height + 0.001);
  assert.equal(cam.alvo, null, "movimento reduzido chega de imediato");
  c.enquadrar({ px: 224, py: 32, pw: 960, ph: 176, mesas: [{ x: 280 }, { x: 424 }] });
  if (vw < 960) assert.equal(cam.x, 352, "sala larga abre nas mesas");
  assert.ok(cam.k >= dpr && Number.isInteger(cam.k));
}
console.log("test_guia_salas.js ok");
