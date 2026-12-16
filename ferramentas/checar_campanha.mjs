// Teste isolado do site estático com assets do checkout e sem rede.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const entries = JSON.parse(
  execFileSync("python3", [
    "-B",
    "-c",
    "import json, novidades, pathlib; print(json.dumps(novidades.analisar(pathlib.Path('CHANGELOG.pt-BR.md').read_text())))",
  ]),
);
const release = entries[0];
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const dir = ".previa/campanha";
mkdirSync(dir, { recursive: true });
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== "https://campanha.test") return r.abort();
      const path = "site" + (u.pathname === "/" ? "/index.html" : u.pathname);
      if (!existsSync(path)) {
        errors.push(path);
        return r.abort();
      }
      return r.fulfill({ path });
    });
    await p.goto("https://campanha.test/");
    await p.evaluate(() => document.fonts.ready);
    const fit = async () =>
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await fit();
    await p.screenshot({ path: dir + "/home-" + width + ".png" });
    if (width === 390) {
      await p.click(".menu-botao");
      await p.click(".menu-painel-fechar");
    }
    for (const id of ["escritorio", "terminais", "tucano", "mausbot", "openbot"]) {
      await p.click('.conexoes a[href="#' + id + '"]');
      await p.locator("#" + id + ":visible").waitFor();
      await p.locator("#" + id + " img").evaluate((im) => im.decode());
      await fit();
      await p.click("#" + id + " .ampliar");
      await p.locator(".ampliacao[open]").waitFor();
      await p.keyboard.press("Escape");
    }
    await p.locator(".conexoes").screenshot({ path: dir + "/cinco-" + width + ".png" });
    await p.locator("#mesa").scrollIntoViewIfNeeded();
    await p.locator("#mesa img").evaluate((im) => im.decode());
    await p.locator("#mesa").screenshot({ path: dir + "/mesa-" + width + ".png" });
    await p.click("#mesa .atalho");
    assert.ok(await p.locator("#motores").evaluate((d) => d.open));
    await fit();
    assert.ok(await p.locator("#instalar").isVisible());
    assert.ok(await p.locator("#tv track").count());
    const trailer = "midia/cinco-fontes.mp4";
    assert.ok((await p.locator(".tv-video source").getAttribute("src")).endsWith(trailer));
    await p.goto("https://campanha.test/novidades.html");
    assert.ok((await p.locator("#video-novidades source").getAttribute("src")).endsWith(trailer));
    assert.equal(await p.locator(".versao h2").first().textContent(), release.titulo);
    await fit();
    await p.screenshot({ path: dir + "/novidades-" + width + ".png" });
    // A mesma entrada, com a marca de versão instalada e o selo do menu no escritório.
    await p.route("https://campanha.test/api/novidades", (r) =>
      r.fulfill({ json: { versao: release.versao, entradas: entries } }),
    );
    await p.route("https://campanha.test/escritorio", (r) =>
      r.fulfill({
        contentType: "text/html",
        body:
          '<meta charset="utf-8"><span id="nav-novidades" hidden></span>' +
          readFileSync("static/index.html", "utf8")
            .match(/<section id="v-novidades".*?<\/section>/s)[0]
            .replace(" hidden", ""),
      }),
    );
    await p.goto("https://campanha.test/escritorio");
    await p.addScriptTag({ path: "static/novidades.js" });
    await p.evaluate(() => Novidades.iniciar());
    await p.waitForFunction(() => !document.getElementById("nav-novidades").hidden);
    await p.evaluate(() => Novidades.abrir());
    assert.equal(await p.locator(".nv-titulo").first().textContent(), release.titulo);
    assert.equal(await p.locator(".nv-instalada").count(), 1);
    assert.equal(await p.locator("#nav-novidades").evaluate((x) => x.hidden), true);
    assert.deepEqual(errors, []);
    console.log("Site OK", width);
    await p.close();
  }
} finally {
  await browser.close();
}
