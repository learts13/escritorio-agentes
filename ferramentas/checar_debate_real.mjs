// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Executar via TestDebateTelaReal. Somente o acesso ao andar é uma fixture.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const { TESTE_ORIGEM: origem, TESTE_PONTE: host, TESTE_CHAVE: chave, PONTE_CAPTURAS: pasta } = process.env;
if (pasta) mkdirSync(pasta, { recursive: true });
assert.match(host, /^127\.0\.0\.1:\d+$/);
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const p = await navegador.newPage({ viewport: { width: 1440, height: 900 } });
  await p.context().grantPermissions(["local-network-access"], { origin: origem });
  p.setDefaultTimeout(10000);
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  const mapa = !!process.env.PONTE_PREVIA_MAPA;
  const html = readFileSync("static/index.html", "utf8").replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "");
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== origem) return r.abort();
    if (u.pathname === "/index.html") return r.fulfill({ contentType: "text/html", body: html });
    if (u.pathname === "/api/ponte") return r.fulfill({ json: { decidir: true, ativo: false } });
    if (mapa) {
      if (u.pathname === "/ponte.js")
        return r.fulfill({
          contentType: "text/javascript",
          body: readFileSync("static/ponte.js", "utf8").replace("127.0.0.1:47820/ws", host + "/ws"),
        });
      if (u.pathname === "/")
        return r.fetch().then((response) => {
          const headers = response.headers();
          headers["content-security-policy"] = headers["content-security-policy"].replace("127.0.0.1:47820", host);
          return r.fulfill({ response, headers });
        });
      return r.continue();
    }
    if (
      /^\/[\w.-]+\.css$/.test(u.pathname) ||
      u.pathname === "/logo.png" ||
      /^\/fontes\/[\w.-]+$/.test(u.pathname)
    )
      return r.fulfill({ path: "static" + u.pathname });
    return r.abort();
  });
  if (mapa) {
    await p.addInitScript((token) => {
      sessionStorage.setItem("firmopolis.abertura", "1");
      localStorage.setItem("firmopolis.ponte", token);
    }, chave);
    await p.goto(origem + "/");
    await p.waitForFunction(() => window.Mesa && window.Ponte && typeof predio !== "undefined" && predio);
  } else {
    await p.goto(origem + "/index.html");
    await p.evaluate((token) => {
      document.documentElement.classList.remove("acesso-coberto");
      window.Andar = { geracao: 1, com: (x) => x };
      window.AcessoSessao = { paginaAtiva: () => true, ponteDireta: () => true, ponteToken: () => token, guardarPonte() {} };
    }, chave);
    for (const js of ["avatar", "sprites", "ponte", "acoes_bots", "sala_mesa", "debate", "mesa"]) {
      const fonte = readFileSync("static/" + js + ".js", "utf8");
      await p.addScriptTag({
        content: js === "ponte" ? fonte.replace("127.0.0.1:47820/ws", host + "/ws") : fonte,
      });
    }
  }
  await p.waitForFunction(() => Ponte.situacao() === "ligada");
  await p.evaluate(() => Mesa.abrir("Lia"));
  await p.click("#mesa-minimizar");
  assert.deepEqual(await p.evaluate(() => Mesa.agentes().map((a) => a.nome)), ["Lia", "Bento"]);
  await p.evaluate(() => Mesa.abrir("Bento"));
  await p.click("#mesa-debater");
  const regra = "Só libera se 9 de 10 conseguirem entrar sem ajuda. Não pode ter erro de login.";
  const pergunta = "Temos dois dias. " + regra + " Quem decide é a Bia. Como testar?";
  await p.fill("#debate-pauta", pergunta);
  await p.click("#debate-preparar");
  await p.waitForFunction(() => !document.querySelector("#debate-iniciar").disabled, null, { timeout: 310000 });
  assert.match(await p.textContent("#debate-preparo"), /Modelo carregado/);
  const inicio = Date.now();
  await p.click("#debate-iniciar");
  const falas = p.locator("#debate-falas article");
  const foto = async (nome) => {
    if (pasta) await p.locator("#dlg-debate").screenshot({ path: join(pasta, "gemma-" + nome + ".png") });
  };
  for (const [i, nome] of [
    "Lia · Proposta",
    "Bento · Contraponto",
    "Lia · Réplica",
    "Bento · Revisão",
    "Lia · Síntese",
  ].entries()) {
    await p.waitForFunction(
      (n) =>
        document.querySelectorAll("#debate-falas article").length > n ||
        document.querySelector("#debate-parar").hidden,
      i,
      { timeout: 190000 },
    );
    if ((await falas.count()) <= i) throw Error(await p.textContent("#debate-estado"));
    assert.equal(await falas.nth(i).locator("strong").textContent(), nome);
    console.log(
      nome,
      ((Date.now() - inicio) / 1000).toFixed(1) + "s",
      await falas.nth(i).locator("div").textContent(),
    );
    if (mapa && i === 0) await p.click("#debate-mapa");
    if (mapa && i < 3) {
      await p.waitForFunction(() => Debate.noMapa() && !cam.alvo);
      if (pasta) await p.locator("#palco").screenshot({ path: join(pasta, "gemma-mapa-" + i + ".png") });
      if (i === 2) await p.click("#debate-retomar");
    }
    if (i === 2) await foto("replica");
  }
  const textos = await falas.locator("div").allTextContents();
  assert.equal(textos.length, 5);
  assert.ok(textos[4].includes(regra + "\nDecisão — Bia"));
  await foto("sintese");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("#debate-falas").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await foto("celular");
  await p.click("#debate-salvar");
  const download = p.waitForEvent("download");
  await p.click("#mesa-baixar");
  const ata = readFileSync(await (await download).path(), "utf8").replaceAll("\r\n", "\n");
  let pos = ata.indexOf(pergunta);
  assert.ok(pos >= 0);
  for (const t of textos) {
    pos = ata.indexOf(t, pos);
    assert.ok(pos >= 0);
    pos += t.length;
  }
  await p.click("#mesa-fim");
  await p.click("#mesa-apagar");
  assert.equal(await p.evaluate(() => Mesa.agentes().length), 0);
  assert.deepEqual(erros, []);
  console.log("Cinco falas conferidas na ata.");
} finally {
  await navegador.close();
}
