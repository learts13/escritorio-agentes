"use strict";
// Capricho F5.3: o cartão-postal do modo foto (static/brincar.js). A foto entra 1:1, sem suavizar, e todo o desenho
// do cartão cai em pixel inteiro, numa unidade par que acompanha o tamanho da foto.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function canvasFalso() {
  const registro = { rects: [], textos: [], imagens: [], suavizar: [] };
  const ctx = new Proxy({}, {
    get: (o, k) => {
      if (k === "fillRect") return (x, y, w, h) => registro.rects.push([x, y, w, h]);
      if (k === "fillText") return (t, x, y) => registro.textos.push([t, x, y, o.font]);
      if (k === "drawImage") return (...a) => registro.imagens.push(a);
      // a Silkscreen medida no Chrome dá ~0,61 em por caractere em texto longo; aqui, 0,62 (um pouco folgado)
      if (k === "measureText") return t => ({ width: String(t).length * Number(/^(\d+)px/.exec(o.font)[1]) * 0.62 });
      return k in o ? o[k] : () => {};
    },
    set: (o, k, v) => { if (k === "imageSmoothingEnabled") registro.suavizar.push(v); o[k] = v; return true; },
  });
  return { width: 0, height: 0, getContext: () => ctx, registro };
}
const c = {
  console, URLSearchParams, matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: "" }, performance: { now: () => 0 },
  document: { createElement: () => canvasFalso(), getElementById: () => null, querySelector: () => null, addEventListener() {} },
  addEventListener() {},
};
c.window = c;
vm.runInNewContext(fs.readFileSync("static/brincar.js", "utf8"), c);
const postal = c.Brincar.cartaoPostal;
assert.equal(typeof postal, "function");

const data = new Date(2026, 10, 28);
for (const [fw, fh, dpr, u] of [[1072, 515, 1, 4], [716, 1126, 2, 4], [300, 200, 1, 2], [1600, 900, 3, 6]]) {
  const foto = { width: fw, height: fh };
  for (const regiao of ["litoral", "sertao", "serra", null, "outra"]) {
    const out = postal(foto, { empresa: "Minha Empresa", cidade: "Recife", regiao, data, dpr });
    const m = 10 * u, r = out.registro;
    assert.equal(out.width, fw + 2 * m, "largura: a foto e as duas margens");
    assert.equal(out.height, fh + m + 30 * u, "altura: a margem de cima e o rodapé");
    assert.deepEqual(r.suavizar, [false], "sem suavizar");
    assert.deepEqual(r.imagens, [[foto, m, m]], "a foto entra 1:1, na margem");
    for (const q of r.rects) assert.ok(q.every(Number.isInteger), `retângulo em pixel inteiro: ${q}`);
    for (const [t, x, y, fonte] of r.textos) {
      const px = Number(/^(\d+)px Silkscreen/.exec(fonte)[1]);
      assert.equal(px % (u * 2), 0, `${t}: Silkscreen em múltiplo de 8 px por u/2`);
    }
    const textos = r.textos.map(t => t[0]);
    assert.ok(textos.includes("SAUDAÇÕES DE") && textos.includes("RECIFE") && textos.includes("MINHA EMPRESA · 28/11/2026"), textos.join("|"));
    assert.ok(textos.includes("28 NOV") && textos.includes("2026"), "o carimbo com o dia");
  }
}
const sem = postal({ width: 400, height: 300 }, { empresa: "Firma", data }).registro.textos.map(t => t[0]);
assert.ok(sem.includes("LEMBRANÇA DE") && sem.includes("FIRMA") && sem.includes("28/11/2026"), "sem cidade: lembrança da empresa");

// nome longo (auditoria F5): o nome da cidade e a linha da empresa não passam por baixo do carimbo (as ondas vão até
// sx - 38u): a cidade cai de 8u para 4u e, se ainda passar, é cortada com "…"; o mesmo na linha da empresa
const largura = (t, fonte) => String(t).length * Number(/^(\d+)px/.exec(fonte)[1]) * 0.62;
const EMP40 = "COOPERATIVA AGROINDUSTRIAL DO VALE VERDE";   // 40 caracteres
assert.equal(EMP40.length, 40);
for (const [fw, fh, dpr, u] of [[1072, 515, 1, 4], [716, 1126, 2, 4], [300, 200, 1, 2], [1600, 900, 3, 6]]) {
  for (const cidade of ["Santo Antônio do Descoberto", "Vila Bela da Santíssima Trindade", "Recife"]) {
    const out = postal({ width: fw, height: fh }, { empresa: EMP40, cidade, regiao: "serra", data, dpr });
    const m = 10 * u, limite = out.width - m - 18 * u - 38 * u - m;
    const [, nome, empresa] = out.registro.textos;
    for (const [t, x, , fonte] of [nome, empresa]) assert.ok(x + largura(t, fonte) <= out.width - m - 18 * u - 38 * u, `${t} (${fonte}) passa do carimbo em ${fw}px`);
    const tam = Number(/^(\d+)px/.exec(nome[3])[1]), cheio = cidade.toUpperCase();
    if (largura(cheio, `${8 * u}px`) <= limite) assert.deepEqual([nome[0], tam], [cheio, 8 * u], `${cidade} cabe em 8u em ${fw}px`);
    else if (largura(cheio, `${4 * u}px`) <= limite) assert.deepEqual([nome[0], tam], [cheio, 4 * u], `${cidade} cai para 4u em ${fw}px`);
    else assert.ok(nome[0].endsWith("…") && cheio.startsWith(nome[0].slice(0, -1).trimEnd()) && tam === 4 * u, `${cidade} cortado com … em ${fw}px`);
    const linha = `${EMP40} · 28/11/2026`;
    assert.ok(empresa[0] === linha || (empresa[0].endsWith("… · 28/11/2026") && EMP40.startsWith(empresa[0].slice(0, -14).trimEnd())), empresa[0]);
  }
}
// num cartão estreito, a cidade longa é de fato reduzida e cortada (e a curta, não)
assert.equal(postal({ width: 300, height: 200 }, { empresa: EMP40, cidade: "Vila Bela da Santíssima Trindade", data }).registro.textos[1][0], "VILA BELA DA SANTÍSSIMA TRINDADE");   // 4u, inteira
const estreito = postal({ width: 200, height: 150 }, { empresa: EMP40, cidade: "Vila Bela da Santíssima Trindade", data }).registro.textos;
assert.ok(estreito[1][0].endsWith("…") && estreito[1][3].startsWith("8px"), `cortada: ${estreito[1]}`);
assert.ok(/^CO[A-Z ]*… · 28\/11\/2026$/.test(estreito[2][0]), `no estreito, sai o fim da empresa e a data fica: ${estreito[2][0]}`);
assert.equal(postal({ width: 716, height: 1126 }, { empresa: "Firma", cidade: "Vila Bela da Santíssima Trindade", data, dpr: 2 }).registro.textos[1][3].slice(0, 4), "16px");   // 4u, inteira

// o botão do modo foto chama o cartão
const fonte = fs.readFileSync("static/brincar.js", "utf8");
assert.match(fonte, /el\("button", null, "Cartão-postal"\)/);
assert.match(fonte, /saida = cartaoPostal\(tela, \{/);
console.log("test_cartao_postal: ok");
