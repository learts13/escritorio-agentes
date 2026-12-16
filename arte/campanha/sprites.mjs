// Prancha de teste com os mesmos desenhos usados no mapa.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage();
  for (const name of ["avatar", "sprites"]) await page.addScriptTag({ path: "static/" + name + ".js" });
  const png = await page.evaluate(() => {
    const cv = document.createElement("canvas");
    cv.width = 32 * 12;
    cv.height = 32 * 7;
    const c = cv.getContext("2d");
    for (const [i, provedor] of [
      "agentes.chat",
      "Maestri",
      "Tucano",
      "MausBot",
      "OpenBot",
      "Firmópolis",
      "Firmópolis",
    ].entries()) {
      for (let j = 0; j < 12; j++) {
        const x = j * 32 + 10,
          y = i * 32 + 28,
          f = j % 4,
          acao = j < 4 ? "andar" : j < 8 ? "acenar" : i === 6 ? "revisar" : "parar";
        if (!i) Sprites.bichinho(c, x - 4, y, f, false, 7, 170 * j, acao);
        else
          Sprites.terminal(c, x, y, f, false, i + 1, 170 * j, acao, { provedor, nome: i === 5 ? "Lia" : "Bento" });
        if (!c.getImageData(j * 32, i * 32, 32, 32).data.some((x) => x)) throw Error(provedor);
      }
    }
    return cv.toDataURL();
  });
  assert.ok(png.startsWith("data:image/png"));
  writeFileSync(".previa/campanha/elenco.png", Buffer.from(png.split(",")[1], "base64"));
} finally {
  await browser.close();
}
