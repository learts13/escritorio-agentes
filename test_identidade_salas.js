"use strict";
// Identidade pixel art das salas de time e de projeto: o emblema sai do nome de forma determinística, usa a mesma
// cor de destaque da sala, cabe na grade 10x10 e a placa troca o ícone do tipo pelo emblema sem perder o nome nem o
// contador do time. Sala comum continua na placa de sempre.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const feitos = [];
const ctxFalso = new Proxy({}, {
  get: (o, k) => (k === "measureText" ? t => ({ width: String(t).length * 4 }) : k === "fillText" ? (t, x, y) => feitos.push({ texto: t, cor: o.fillStyle })
    : k === "fillRect" ? (x, y, w, h) => feitos.push({ rect: [x, y, w, h], cor: o.fillStyle }) : k in o ? o[k] : () => {}),
  set: (o, k, v) => { o[k] = v; return true; },
});
const c = { console, getComputedStyle: () => ({ getPropertyValue: n => (n === "--destaque" ? "#f5b83d" : "") }), matchMedia: () => ({ matches: false }),
  document: { documentElement: {}, createElement: () => ({ getContext: () => ctxFalso }) } };
c.window = c;
vm.runInNewContext(fs.readFileSync("static/mapa.js", "utf8"), c);
const M = c.Mapa;

for (const k of ["identidadeDaSala", "pintarEmblema", "temIdentidade", "corDaIdentidade", "BASES_EMBLEMA", "MOTIVOS_EMBLEMA"])
  assert.equal(typeof M[k], k === "BASES_EMBLEMA" || k === "MOTIVOS_EMBLEMA" ? "object" : "function", `Mapa.${k}`);

const sala = (nome, extra = {}) => ({ nome, chave: "time:" + nome, ...extra });
const loja = sala("Loja Online");
const id = M.identidadeDaSala(loja);
assert.equal(id.variante, "identidade");
assert.ok(/^#[0-9a-f]{6}$/i.test(id.cor), "a cor sai em #rrggbb");
assert.ok(id.base.length === 10 && id.base.every(l => l.length === 10 && /^[.obml]+$/.test(l)), "a forma-base é 10x10");
assert.ok(id.motivo.length === 6 && id.motivo.every(l => l.length === 6 && /^[.#+]+$/.test(l)), "o motivo é 6x6");

// determinístico: a mesma sala (mesmo nome e mesma config) dá o mesmo emblema e a mesma cor
assert.deepEqual(M.identidadeDaSala(sala("Loja Online")), id, "o mesmo nome devolve a mesma identidade");

// nomes diferentes: assinaturas diferentes (forma + motivo + cor) na amostra dos projetos
const assinatura = s => { const i = M.identidadeDaSala(s); return [i.cor, i.base.join(""), i.motivo.join("")].join("|"); };
const nomes = ["Loja Online", "Esquadrão DM", "Braçal", "NOC Maestri", "Infra", "Arte", "Vendas", "Produto"];
assert.ok(new Set(nomes.map(n => assinatura(sala(n)))).size >= 6, "projetos diferentes não repetem o emblema");

// a cor explícita da sala manda; sem ela, a mesma cor de destaque do tapete (corDoTime)
assert.equal(M.identidadeDaSala(sala("Marca", { cor: "#123456" })).cor, "#123456");
assert.equal(M.corDaIdentidade({ nome: "Sem cor", cor: null }), M.corDaIdentidade({ nome: "Sem cor", cor: null }), "fallback estável");

// sala comum não é time/projeto
assert.equal(M.temIdentidade({ chave: "time:Dev" }), true);
assert.equal(M.temIdentidade({ chave: "recepcao" }), false);
assert.equal(M.identidadeDaSala({ nome: "Reunião", chave: "reuniao" }).variante, "tipo");

// o emblema desenha só dentro da caixa 10x10 (escala 2 = 20x20), sem pixel fora
feitos.length = 0;
M.pintarEmblema(ctxFalso, loja, 0, 0, 2);
assert.ok(feitos.length > 60, "o emblema desenha forma e motivo");
for (const f of feitos) {
  const [x, y, w, h] = f.rect;
  assert.ok(x >= 0 && y >= 0 && x + w <= 20 && y + h <= 20, `pixel fora do emblema: ${f.rect}`);
}

// placas: time/projeto usam o latão + emblema e mantêm o nome; sala comum não usa o latão
const tp = M.tamanhoPlaca(loja);
assert.equal(tp.total, tp.w, "sala de projeto não tem contador");
const equipe = M.tamanhoPlaca({ nome: "Dev", chave: "time:Dev", handles: ["a"] });
assert.ok(equipe.total > equipe.w, "o time mantém o contador na mesa");
feitos.length = 0;
M.pintarPlaca(ctxFalso, loja, 0, 0, tp.w);
assert.ok(feitos.some(f => f.cor === "#8a6a2a"), "moldura de latão na placa de time/projeto");
assert.ok(feitos.some(f => f.texto === "LOJA ONLINE"), "o nome continua na placa");
feitos.length = 0;
M.pintarPlaca(ctxFalso, { nome: "Reunião", tipo: "reuniao", chave: "reuniao" }, 0, 0, 60);
assert.ok(!feitos.some(f => f.cor === "#8a6a2a"), "sala comum segue a placa do tipo");
assert.ok(feitos.some(f => f.texto === "REUNIÃO"), "sala comum mantém o nome");

console.log("test_identidade_salas.js: ok");
