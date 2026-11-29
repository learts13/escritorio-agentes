"use strict";
// Capricho F4 (consistência de sistema): a placa da sala é uma peça só (Mapa.pintarPlaca), usada no mapa e no Modo
// construção; o palco do construir tem a proporção do prédio; a ajuda do Mundo começa recolhida; os nomes dos países
// no mapa do Brasil ficam opacos (o contorno escuro só funciona sem transparência); e o DESIGN.md registra as peças.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// ---------- mapa.js: pintarPlaca desenha moldura, face, ícone e o nome na tinta de mais contraste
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
for (const k of ["pintarPlaca", "corDaSala", "iconeDaSala", "clarear"]) assert.equal(typeof M[k], "function", `Mapa.${k}`);
assert.ok(M.ICONES && M.ICONES.sino && M.ICONES.codigo, "os ícones das placas moram no mapa.js");
assert.equal(M.iconeDaSala({ tipo: "recepcao", nome: "Recepção" }), "sino");
assert.equal(M.iconeDaSala({ nome: "Dev" }), "codigo");
assert.equal(M.corDaSala({ tipo: "recepcao", nome: "Recepção" }), "#f5b83d", "a recepção na cor da marca");
M.pintarPlaca(ctxFalso, { nome: "Recepção", tipo: "recepcao" }, 10, 20, 60);
assert.deepEqual(feitos[0], { rect: [9, 19, 62, 16], cor: "#1b1a26" }, "a moldura em volta da placa");
const nome = feitos.filter(f => f.texto === "RECEPÇÃO");
assert.equal(nome.length, 2, "o nome com a sombra e a tinta");
assert.equal(nome[1].cor, "#1a1408", "placa clara (âmbar) pede letra escura");
feitos.length = 0;
M.pintarPlaca(ctxFalso, { nome: "Ops", tipo: "ops" }, 0, 0, 40);
assert.equal(feitos.filter(f => f.texto === "OPS")[1].cor, "#1a1408", "a tinta segue o contraste da cor da sala");
feitos.length = 0;
M.pintarPlaca(ctxFalso, { nome: "Banheiro", tipo: "banheiro" }, 0, 0, 60);
assert.equal(feitos.filter(f => f.texto === "BANHEIRO")[1].cor, "#ffffff", "placa escura pede letra clara");

// ---------- app.js e construir.js usam a mesma placa; o construir não tem mais rótulo em Figtree
const app = fs.readFileSync("static/app.js", "utf8"), con = fs.readFileSync("static/construir.js", "utf8"), css = fs.readFileSync("static/construir.css", "utf8");
assert.match(app, /const \{ ICONES, corDaSala, iconeDaSala, clarear \} = Mapa;/, "o app.js usa os ícones e a cor da sala do mapa.js");
assert.match(app, /Mapa\.pintarPlaca\(c, s, x, y, w\)/, "o mapa desenha a placa pela peça única");
assert.match(con, /Mapa\.pintarPlaca\(ctx, s, p\.x, p\.y/, "o construir desenha as mesmas placas");
assert.doesNotMatch(con, /Figtree/, "nenhum rótulo de sala em outro estilo no construir");
assert.match(con, /setProperty\("--ar", `\$\{r\.w \+ 24\} \/ \$\{r\.h \+ 24\}`\)/, "o palco recebe a proporção do prédio");
assert.match(css, /\.palco-ed \{[^}]*aspect-ratio: var\(--ar, auto\)/, "o palco no computador segue a proporção");
assert.match(css, /height: calc\(100vw \* var\(--prop, \.42\) \+ 56px\)/, "no celular, o mapa inteiro na largura e o zoom embaixo");

// ---------- Mundo: ajuda recolhida e nomes de países opacos
const html = fs.readFileSync("static/mundo.html", "utf8"), mjs = fs.readFileSync("static/mundo.js", "utf8"), perto = fs.readFileSync("static/mundo_mapa_perto.js", "utf8");
assert.match(html, /<details id="mundo-ajuda" class="mundo-ajuda">/, "Como explorar começa recolhido");
assert.doesNotMatch(mjs, /sincronizarAjuda/, "nenhum script reabre a ajuda no computador");
const ajudaHtml = html.slice(html.indexOf('<details id="mundo-ajuda"'), html.indexOf("</details>"));
assert.ok(html.includes('<p id="mundo-texto-bairro" hidden>') && !ajudaHtml.includes("mundo-texto-bairro"),
  "a dica do bairro fica fora da ajuda recolhida: aparece no bairro sem abrir Como explorar");
assert.match(perto, /ctx\.globalAlpha = r\.tipo === "estado" \? 0\.85 : 1;/, "o país fica opaco, com o contorno inteiro");
assert.match(perto, /\["#120e16", \[\[-1, 0\], \[1, 0\], \[0, -1\], \[0, 1\], \[1, 1\]\]\]/, "o contorno escuro de 1 px");

// ---------- DESIGN.md: as cinco peças e os tokens
const doc = fs.readFileSync("docs/firmopolis/DESIGN.md", "utf8");
for (const t of ["### Botão", "### Chip", "### Placa", "### Folha de baixo", "### Badge", "Mapa.pintarPlaca", "--destaque", "--relevo", "prefers-reduced-motion"])
  assert.ok(doc.includes(t), `DESIGN.md cita ${t}`);

console.log("test_capricho_sistema.js: ok");
