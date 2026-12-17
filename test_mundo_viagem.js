"use strict";
const assert = require("node:assert/strict");
const { abrir, espera, CLIMA, MUNDO } = require("./test_mundo_navegacao");

async function testar() {
  const m = await abrir("#globo", { passo: 100 });
  m.M.viajar();
  const etapas = new Set();
  for (let i = 0; i < 110; i++) { etapas.add(m.M.nivel); m.rodar(); }
  assert.deepEqual([...etapas], ["globo", "brasil", "cidade", "bairro"]);
  assert.equal(m.contexto.location.hash, "#bairro");
  const convite = "a".repeat(43);
  const r = await abrir("#" + convite, { reduzido: true });
  r.M.viajar();
  assert.equal(r.M.nivel, "bairro");
  r.elementos.entrar.disparar("click");
  assert.equal(r.contexto.location.href, "/visita.html#" + convite);
  const s = await abrir("#brasil", { clima: { ...CLIMA, casa: null } });
  s.M.viajar(); s.rodar(4);
  assert.equal(s.M.nivel, "brasil");
  const c = await abrir("#brasil", { passo: 100 });
  c.M.viajar(); c.rodar(10); c.tecla("Escape"); c.rodar(50);
  assert.equal(c.M.nivel, "brasil");
  c.M.viajar(); c.M.viajar();
  assert.equal(c.M.nivel, "bairro");
  const fora = await abrir("#globo", { clima: { ...CLIMA, casa: MUNDO.exterior[0].id }, passo: 150 });
  fora.M.viajar();
  for (let i = 0; i < 100; i++) { fora.rodar(); assert.notEqual(fora.M.nivel, "brasil"); }
  assert.equal(fora.M.nivel, "bairro");
  const cidade = await abrir("#cidade=mateus-leme", { busca: "?data=2026-03-09", reduzido: true,
    imagemRecife: () => ({ ok: true, blob: async () => "blob:mateus-leme" }) });
  await espera();
  const img = cidade.contexto.imagens.find(i => i.src === "blob:mateus-leme");
  img.naturalWidth = 576; img.naturalHeight = 400; img.carregar();
  await espera(); cidade.rodar(2);
  const cena = cidade.M.niveis.cidade;
  assert.equal(cena.feira.produto, "queijos");
  assert.match(cidade.canvas["aria-label"], /micro-ônibus.*Feira de queijos/);
  assert.ok(cena.pedestres.length > cena.planta.pedestres.length);
  const antes = JSON.stringify([cena.pedestres, cena.carros]);
  cidade.rodar(10);
  assert.equal(JSON.stringify([cena.pedestres, cena.carros]), antes);
  console.log("test_mundo_viagem.js: ok");
}
testar().catch(e => { console.error(e); process.exitCode = 1; });
