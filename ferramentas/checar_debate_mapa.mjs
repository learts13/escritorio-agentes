// Prévia local do projeto e WebSocket controlado pelo teste, sem usar credenciais.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const [url, dir] = process.argv.slice(2);
assert.equal(new URL(url).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    const erros = [];
    p.on("pageerror", (e) => {
      erros.push(e.message);
      console.error(e.message);
    });
    p.setDefaultTimeout(7000);
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== url) return r.abort();
      if (u.pathname === "/api/ponte") return r.fulfill({ json: { decidir: true, ativo: false } });
      return r.continue();
    });
    let responder;
    await p.routeWebSocket("ws://127.0.0.1:47820/ws", (ws) =>
      ws.onMessage((d) => {
        const cmd = JSON.parse(d);
        if (cmd.tipo === "bots_debater")
          responder = (estado, texto) =>
            ws.send(JSON.stringify({ tipo: "bots_resultado", v: 1, id: cmd.id, estado, texto }));
      }),
    );
    await p.addInitScript(() => {
      sessionStorage.setItem("firmopolis.abertura", "1");
      localStorage.setItem("firmopolis.ponte", "a".repeat(64));
    });
    await p.goto(url + "/");
    await p.waitForFunction(
      () =>
        window.Mesa && window.Ponte && Ponte.situacao() === "ligada" && typeof predio !== "undefined" && predio,
    );
    await p.evaluate(() => Mesa.abrir("Lia"));
    await p.click("#mesa-debater");
    await p.fill("#debate-pauta", "Como testar a agenda?");
    await p.click("#debate-iniciar");
    await p.click("#debate-mapa");
    await p.waitForFunction(
      () =>
        Debate.noMapa() &&
        Vida.terminais().filter((k) => k.dado.nativo && k.salaT?.chave === "reuniao").length === 2,
    );
    const hud = p.locator("#debate-ao-vivo");
    assert.equal(await hud.getAttribute("data-vez"), "Lia");
    responder("proposta", "Testar o agendamento com a equipe e anotar quem precisou de ajuda.");
    await p.locator("#debate-turno").filter({ hasText: "2 de 5" }).waitFor();
    assert.equal(await hud.getAttribute("data-vez"), "Bento");
    await p.waitForFunction(() => !cam.alvo);
    if (dir) await p.screenshot({ path: dir + "/mapa-debate-" + width + ".png" });
    await p.click("#debate-retomar");
    await p.click("#debate-mapa");
    responder("contraponto", "E se o grupo já conhecer a agenda?");
    responder("replica", "Vamos incluir quem nunca usou a agenda.");
    responder("revisao", "Registrem o primeiro uso.");
    responder("sintese", "Verificar — Contar agendamentos sem ajuda.");
    await p.locator("#debate-retomar").filter({ hasText: "Ver síntese" }).waitFor();
    await p.click("#debate-retomar");
    assert.equal(await p.locator("#debate-falas article").count(), 5);
    await p.click("#debate-salvar");
    assert.match(await p.textContent("#mesa-lista"), /Testar o agendamento.*Contar agendamentos/s);
    assert.equal(await hud.isVisible(), false);
    assert.deepEqual(erros, []);
    console.log(width, "OK");
    await p.close();
  }
} finally {
  await browser.close();
}
