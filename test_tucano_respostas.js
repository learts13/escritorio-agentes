"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync("static/app.js", "utf8");
const inicio = app.indexOf("const RETORNO_TUCANO");
const fim = app.indexOf("function renderFichaTerminal");
assert.ok(inicio >= 0 && fim > inicio);
const ctx = { URL, TextEncoder };
vm.runInNewContext(app.slice(inicio, fim) + "\nglobalThis.testes = { textoTucano, linkTucano, RETORNO_TUCANO };", ctx);
const { textoTucano, linkTucano, RETORNO_TUCANO } = ctx.testes;
assert.equal(textoTucano("  cafe\u0301  "), "café");
assert.equal(textoTucano("😀".repeat(1000)), "😀".repeat(1000));
for (const texto of [" /comando", "x\u200by", "\na", "a\u2028b", "\ud800", "x".repeat(1001)]) {
  assert.equal(textoTucano(texto), "");
}
assert.equal(linkTucano("https://tucano.test/app"), "https://tucano.test/app");
for (const url of ["javascript:alert(1)", "http://tucano.test", "https://u:p@tucano.test", "https://tucano.test?token=x"]) {
  assert.equal(linkTucano(url), "");
}
assert.equal(RETORNO_TUCANO.enviado, "Enviada ao Tucano");
assert.match(RETORNO_TUCANO.indeterminado, /Confira a conversa privada/);
console.log("test_tucano_respostas.js: ok");

async function testarFicha() {
  const chamadas = [];
  const id = "21fe23cb-2c29-43ae-9743-72a657409b99";
  let estado = "enviado";
  const elemento = (tag, classe, texto = "") => ({
    tag, classe, textContent: texto, value: "", atributos: {}, eventos: {}, filhos: [],
    setAttribute(k, v) { this.atributos[k] = v; },
    removeAttribute(k) { delete this[k]; },
    append(...f) { this.filhos.push(...f); },
    addEventListener(k, fn) { this.eventos[k] = fn; },
    focus() { this.focado = true; },
  });
  Object.assign(ctx, {
    elem: elemento, AbortController, Andar: { atual: "principal", com: rota => rota },
    crypto: { randomUUID: () => id }, marcarRolavel() {}, setTimeout: () => 1, clearTimeout() {},
    async fetch(rota, op) {
      chamadas.push({ rota, op });
      if (rota.endsWith("/responder")) throw new Error("confirmação HTTP perdida");
      if (rota.includes("/resultado?")) return { ok: true, json: async () => ({ pedido_id: id, estado }) };
      return { ok: true, json: async () => ({ pode_responder: !rota.includes("canal"), url_tucano: "https://tucano.test/app", csrf: "csrf" }) };
    },
  });
  vm.runInNewContext("globalThis.criarFicha = fichaTucano;", ctx);
  const aguardar = () => new Promise(resolve => setImmediate(resolve));
  function ficha(agente, estado) {
    return ctx.criarFicha({ id: "tucano:" + agente, nome: "Ipê", estado }).filhos;
  }
  const [abrirAprov, , , aprovar] = ficha("aprovacao", "aprovacao");
  await aguardar();
  assert.ok(abrirAprov.hidden && !aprovar.hidden);
  assert.equal(aprovar.textContent, "Aprovar no Tucano");
  assert.equal(aprovar.target, "_blank");
  assert.equal(aprovar.rel, "noopener noreferrer");
  const [abrirCanal, , , noCanal] = ficha("canal", "pergunta");
  await aguardar();
  assert.ok(abrirCanal.hidden && !noCanal.hidden);
  assert.equal(noCanal.textContent, "Abrir no Tucano");

  for (const [agente, esperado] of [["dm", "enviado"], ["perda", "indeterminado"]]) {
    estado = esperado;
    const [abrir, form, retorno] = ficha(agente, "pergunta");
    await aguardar();
    assert.equal(abrir.hidden, false);
    abrir.eventos.click();
    const campo = form.filhos[2];
    assert.ok(campo.focado);
    assert.equal(form.hidden, false);
    campo.value = "  cafe\u0301  ";
    const antes = chamadas.length;
    await Promise.all([form.eventos.submit({ preventDefault() {} }), form.eventos.submit({ preventDefault() {} })]);
    await aguardar();
    const pedidas = chamadas.slice(antes);
    assert.equal(pedidas.length, 2);
    assert.equal(pedidas[0].op.headers["X-CSRF-Token"], "csrf");
    assert.equal(JSON.parse(pedidas[0].op.body).texto, "café");
    assert.match(pedidas[1].rota, /resultado\?pedido_id=/);
    assert.equal(campo.value, "");
    assert.equal(retorno.textContent, RETORNO_TUCANO[esperado]);
    assert.equal(retorno.atributos.role, "status");
  }
}

testarFicha().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
