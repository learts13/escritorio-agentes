"use strict";
// Capricho F5: a região da cidade (static/regiao.js), o material da fachada por andar e o vaso da região (static/mapa.js).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// ---------- regiao.js: a heurística da costa dá o mesmo "litoral" do mundo.json nas capitais
const r = {}; vm.runInNewContext(fs.readFileSync("static/regiao.js", "utf8") + "\nthis.Regiao = Regiao;", r);
const { cidades } = JSON.parse(fs.readFileSync("static/mundo/mundo.json", "utf8"));
assert.ok(cidades.length >= 28);
for (const c of cidades) {
  assert.equal(r.Regiao.de(c.lat, c.lon) === "litoral", c.litoral, `${c.id}: litoral pela costa = mundo.json`);
  assert.equal(r.Regiao.de(c.lat, c.lon, c.litoral), r.Regiao.de(c.lat, c.lon), `${c.id}: com ou sem a marca do mundo.json`);
}
// e nas 50 médias (niveis.brasil.medias: sem lat/lon, só o x,y da grade de 0,1° do mapa: lon = -74 + x/10, lat = 6 - y/10)
const { medias } = JSON.parse(fs.readFileSync("static/mundo/mundo.json", "utf8")).niveis.brasil;
assert.equal(medias.length, 50);
for (const m of medias) {
  const lat = 6 - m.y / 10, lon = -74 + m.x / 10;
  assert.equal(typeof m.litoral, "boolean", m.id);
  assert.equal(r.Regiao.de(lat, lon) === "litoral", m.litoral, `${m.id}: litoral pela costa = mundo.json`);
}
assert.equal(r.Regiao.de(-26.3, -48.9), "litoral", "Joinville");
assert.equal(r.Regiao.de(-21.7, -41.4), "serra", "Campos, no interior");
const casos = { "Petrolina": [-9.39, -40.5, "sertao"], "Teresina": [-5.09, -42.8, "sertao"], "Campina Grande": [-7.23, -35.88, "sertao"],
  "Gramado": [-29.38, -50.87, "serra"], "São Paulo": [-23.55, -46.63, "serra"], "Belo Horizonte": [-19.92, -43.94, "serra"],
  "Recife": [-8.05, -34.88, "litoral"], "Santos": [-23.96, -46.33, "litoral"], "Manaus": [-3.12, -60.02, null],
  "Goiânia": [-16.69, -49.26, null], "Lisboa": [38.72, -9.14, null] };
for (const [nome, [lat, lon, esperado]] of Object.entries(casos)) assert.equal(r.Regiao.de(lat, lon), esperado, nome);
for (const ruim of [[undefined, 1], [NaN, -40], ["-8", "-34"], [null, null]]) assert.equal(r.Regiao.de(...ruim), null, "coordenada inválida: sem região");

// ---------- mapa.js: o material sai fixo por empresa, os quatro aparecem e a geometria das janelas não muda
const ATLAS = JSON.parse(fs.readFileSync("static/tema/atlas.json", "utf8"));
const ctxFalso = new Proxy({}, { get: (o, k) => (k === "measureText" ? t => ({ width: String(t).length * 4 }) : k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const c = { console, getComputedStyle: () => ({ getPropertyValue: () => "" }), matchMedia: () => ({ matches: false }), document: { documentElement: {}, createElement: () => ({ getContext: () => ctxFalso }) } };
c.window = c;
vm.runInNewContext(fs.readFileSync("static/regiao.js", "utf8") + "\n" + fs.readFileSync("static/mapa.js", "utf8"), c);
const M = c.Mapa;
assert.deepEqual([...M.MATERIAIS], ["reboco", "tijolo", "concreto", "vidro"]);
const porMaterial = {};
for (let i = 0; i < 200; i++) { const n = `Firma ${i}`, m = M.materialDaFachada(n); assert.equal(M.materialDaFachada(n), m, "fixo por nome"); porMaterial[m] = porMaterial[m] || n; }
assert.deepEqual(Object.keys(porMaterial).sort(), ["concreto", "reboco", "tijolo", "vidro"], "os quatro materiais aparecem");
assert.ok(M.MATERIAIS.includes(M.materialDaFachada(undefined)), "sem nome: o material do padrão");

const grupos = [{ nome: "Dev", tipo: "mesas", handles: ["a", "b", "c"], cor: "#3b82f6" }];
const montar = (empresa, clima) => M.montarPredio({ json: ATLAS, img: {} }, { empresa, clima }, grupos, null);
const base = montar(porMaterial.reboco).fachada;
for (const [mat, nome] of Object.entries(porMaterial)) {
  const f = montar(nome).fachada;
  assert.equal(f.material, mat);
  assert.deepEqual(f.janelas.map(j => [j.x, j.y, j.w, j.h]), base.janelas.map(j => [j.x, j.y, j.w, j.h]), `${mat}: as mesmas janelas (o app.js as acende)`);
  assert.deepEqual(f.porta, base.porta); assert.equal(f.arandelas.length, 2);
}
assert.equal(montar("X", { cidade: "Petrolina", lat: -9.39, lon: -40.5 }).fachada.regiao, "sertao", "o vaso vem da cidade do andar");
assert.equal(montar("X", { cidade: "Recife", lat: -8.05, lon: -34.88 }).fachada.regiao, "litoral");
assert.equal(montar("X", null).fachada.regiao, null, "sem clima: sem vaso");
assert.equal(montar("X", { cidade: "Lisboa", lat: 38.72, lon: -9.14 }).fachada.regiao, null, "fora do Brasil: sem vaso");

// sem o regiao.js (a visita carrega só o mapa.js), o prédio sai igual, sem vaso
const v = { ...c }; delete v.Mapa; delete v.Regiao; v.window = v;
vm.runInNewContext(fs.readFileSync("static/mapa.js", "utf8"), v);
assert.equal(v.Mapa.montarPredio({ json: ATLAS, img: {} }, { empresa: "X", clima: { lat: -9.39, lon: -40.5 } }, grupos, null).fachada.regiao, null);

// as páginas que desenham o prédio ou o bairro com região carregam o regiao.js antes, e o servidor o libera
for (const [pagina, antes] of [["static/index.html", "mapa.js"], ["static/construir.html", "mapa.js"], ["static/mundo.html", "/mundo_bairro.js"]]) {
  const h = fs.readFileSync(pagina, "utf8"), i = h.indexOf("regiao.js?v="), j = h.indexOf(`"${antes}?v=`);
  assert.ok(i > 0 && j > i, `${pagina}: regiao.js antes de ${antes}`);
}
const servidor = fs.readFileSync("escritorio.py", "utf8");
assert.match(servidor, /"regiao\.js": "text\/javascript; charset=utf-8"/);
// ---------- mundo_bairro.js: a região aceita só as três conhecidas; o mundo.js a passa pela casa
const mb = { console }; mb.window = mb;
vm.runInNewContext(fs.readFileSync("static/mundo_bairro.js", "utf8"), mb);
const cena = mb.MundoBairro.cena(() => {});
assert.equal(cena.regiao(), null, "começa sem região");
for (const r of ["litoral", "sertao", "serra"]) { cena.definirRegiao(r); assert.equal(cena.regiao(), r); }
for (const r of ["norte", "", null, "__proto__", "constructor"]) { cena.definirRegiao(r); assert.equal(cena.regiao(), null, `região ${r}`); }
const mundoJs = fs.readFileSync("static/mundo.js", "utf8");
assert.match(mundoJs, /cena\.definirRegiao\(regiaoDa\(casa\)\)/, "o bairro recebe a região da casa");
assert.match(fs.readFileSync("static/mundo_bairro.js", "utf8"), /bairro\.png\?v=2"/, "a folha nova fura o cache");
console.log("test_regiao: ok");
