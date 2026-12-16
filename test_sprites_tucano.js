"use strict";
// Tucaninhos (static/sprites.js): o agente do Tucano (provedor "Tucano" da ponte.js) sai como tucaninho pelo mesmo
// Sprites.terminal, com o colete na cor do setor (o band), o notebook quando digita e o balão do estado quando espera
// (pergunta, aprovação ou erro). Os terminais dos outros programas continuam iguais.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const FONTE = fs.readFileSync("static/sprites.js", "utf8");

// canvas de mentira: guarda as cores pintadas em cada canvas de sprite e as larguras
function carregar() {
  const telas = [];
  const novoCtx = alvo => ({ fillStyle: "", fillRect() { alvo.cores.add(this.fillStyle); }, drawImage(img) { alvo.desenhos.push(img); } });
  const document = { createElement: () => { const cv = { width: 0, height: 0, cores: new Set(), desenhos: [] }; cv.getContext = () => novoCtx(cv); telas.push(cv); return cv; } };
  const contexto = { window: {}, document };
  vm.runInNewContext(FONTE, contexto);
  return { S: contexto.window.Sprites, telas };
}
// desenha numa tela principal e devolve todas as cores dos sprites desenhados nela e as larguras
function desenhar(S, quem, acao, agora = 0, esquerda = false) {
  const alvo = { cores: new Set(), desenhos: [] }, c = { fillStyle: "", fillRect() { alvo.cores.add(this.fillStyle); }, drawImage(img) { alvo.desenhos.push(img); } };
  S.terminal(c, 50, 100, 0, esquerda, 3, agora, acao, quem);
  const cores = new Set(alvo.cores);
  for (const d of alvo.desenhos) for (const k of d.cores) cores.add(k);
  return { cores, larguras: alvo.desenhos.map(d => d.width) };
}
const TUCA = (extra = {}) => ({ provedor: "Tucano", nome: "Tuca", estado: "livre", band: "setor-dev", ...extra });
const BICO = "#ffc94a";

{ // quem é tucaninho
  const { S } = carregar();
  assert.equal(S.ehTucano(TUCA()), true);
  for (const q of [null, undefined, {}, { provedor: "Claude Code" }, { provedor: "tucano" }, { provedor: "Terminal" }]) assert.equal(S.ehTucano(q), false);
}

{ // o tucaninho sai pelo Sprites.terminal, com o bico e o colete do setor; o terminal do Claude Code não tem bico
  const { S } = carregar(), cor = S.corSetor(TUCA());
  const t = desenhar(S, TUCA(), "ficar");
  assert.ok(t.cores.has(BICO), "bico amarelo");
  assert.ok(t.cores.has(cor), "colete na cor do setor");
  const cc = desenhar(S, { provedor: "Claude Code", nome: "x" }, "parar");
  assert.ok(!cc.cores.has(BICO), "terminal comum sem bico");
}

{ // cor do setor: a mesma para o mesmo band, sempre da paleta, e setores diferentes variam
  const { S } = carregar();
  const paleta = new Set(Array.from({ length: 40 }, (_, i) => S.corSetor({ band: "b" + i })));
  assert.equal(S.corSetor({ band: "ops" }), S.corSetor({ band: "ops" }));
  assert.ok(paleta.size >= 4 && paleta.size <= 6, `paleta de 6 cores (${paleta.size})`);
  assert.equal(S.corSetor({ band: "", setor: "Setor de Ana" }), S.corSetor({ setor: "Setor de Ana" }));   // sem band, vale o setor
  assert.ok(paleta.has(S.corSetor(null, 7)));                                                         // sem quem, pela semente
}

{ // no mapa, a espera é a pose (o app põe o selo); com quem.balao, o balão: ? (pergunta), relógio âmbar (aprovação) e nuvem com raio (erro)
  const { S } = carregar(), B = { balao: true };
  const pergunta = desenhar(S, TUCA({ estado: "pergunta", ...B }), "esperar"), aprov = desenhar(S, TUCA({ estado: "aprovacao", ...B }), "esperar"), erro = desenhar(S, TUCA({ estado: "erro", ...B }), "esperar");
  assert.equal(pergunta.larguras.length, 2, "tucaninho + balão");
  assert.ok(pergunta.cores.has("#3d4f9e") && !pergunta.cores.has("#f5b83d"));
  assert.ok(aprov.cores.has("#f5b83d"));
  assert.ok(erro.cores.has("#b5bccc") && erro.cores.has("#e8574a"));
  assert.equal(desenhar(S, TUCA({ estado: "pergunta" }), "esperar").larguras.length, 1, "sem balão no mapa");
  assert.equal(desenhar(S, TUCA({ estado: "aprovacao" }), "esperar").larguras.length, 1);
  const nuvem = desenhar(S, TUCA({ estado: "erro" }), "esperar");
  assert.equal(nuvem.larguras.length, 2, "erro: a nuvenzinha sobre a cabeça");
  assert.ok(nuvem.cores.has("#e8574a"), "olho vermelho e a chuva da nuvem");
  assert.equal(desenhar(S, TUCA({ estado: "ocupado" }), "parar").larguras.length, 1);
  // acao 'erro' (o que o app manda para o tucaninho com erro) = esperar com erro, mesmo com outro estado no quem
  const porAcao = desenhar(S, TUCA({ estado: "livre" }), "erro");
  assert.equal(porAcao.larguras.length, 2, "acao erro: a nuvenzinha");
  assert.deepEqual([...porAcao.cores].sort(), [...nuvem.cores].sort(), "acao erro = esperar + estado erro");
  assert.doesNotThrow(() => S.tucano({ fillRect() {}, drawImage() {} }, 0, 20, 0, false, 1, 0, "erro"));
  assert.doesNotThrow(() => S.tucano({ fillRect() {}, drawImage() {} }, 0, 20, 0, false, 1, 0, "esperar"));   // sem quem
}

{ // digitando: o notebook com a tela acesa aparece
  const { S } = carregar();
  const d = desenhar(S, TUCA({ estado: "ocupado" }), "parar");
  assert.ok(d.cores.has("#9fd3ff") && d.cores.has("#e8f6ff"), "tela do notebook");
  assert.ok(!desenhar(S, TUCA(), "ficar").cores.has("#9fd3ff"));
}

{ // a mesma largura em todas as ações e quadros (14 + contorno): o corpo não pula ao virar nem ao trocar de ação
  const { S } = carregar(), larg = new Set();
  for (const acao of ["andar", "ficar", "parar", "esperar", "dormir", "acenar"]) for (const esq of [false, true]) for (const agora of [0, 190, 5500]) larg.add(desenhar(S, TUCA(), acao, agora, esq).larguras[0]);
  assert.deepEqual([...larg], [16]);
}

{ // o chefe do setor (gerente) ganha a coroa por cima
  const { S } = carregar();
  assert.ok(desenhar(S, TUCA({ gerente: true }), "ficar").cores.has("#5fa8ff"));
  assert.ok(!desenhar(S, TUCA(), "ficar").cores.has("#5fa8ff"));
}

{ // regra do Helbert: o agente do Tucano é SEMPRE o tucaninho, em toda tela com personagem (mapa no desktop e no
  // celular, ficha, widget, cartão da recepção e miniatura). Todo desenho de terminal da ponte passa pelo
  // Sprites.terminal com o dado (quem), e nenhum outro avatar recebe o dado de um terminal
  const app = fs.readFileSync("static/app.js", "utf8");
  const corpo = nome => { const i = app.indexOf(`function ${nome}(`); assert.ok(i >= 0, nome); return app.slice(i, app.indexOf("\n}\n", i)); };
  assert.match(corpo("desenharTerminal"), /Sprites\.terminal\(ctx, [^;]*, d\);/, "mapa: o dado vai para o Sprites.terminal");
  assert.match(corpo("miniTerminal"), /Sprites\.terminal\(c, [^;]*, d\);/, "miniatura: o dado vai para o Sprites.terminal");
  for (const nome of ["linhaTerminal", "renderFichaTerminal"]) {
    assert.match(corpo(nome), /miniTerminal\(d, /, `${nome}: o retrato é o miniTerminal`);
    assert.doesNotMatch(corpo(nome), /Avatar\.|mini\(|bichinho\(|gente\(/, `${nome}: nenhum outro avatar`);
  }
  // as chamadas do Sprites.terminal no site: com o dado (quem), menos o terminalzinho decorativo da tela de entrar
  for (const arq of fs.readdirSync("static").filter(f => f.endsWith(".js") && f !== "sprites.js")) {
    for (const m of fs.readFileSync("static/" + arq, "utf8").matchAll(/\.terminal\(([^;]*)\);/g)) {
      if (arq === "entrar.js") continue;
      assert.match(m[1], /, (d|quem)\)?$/, `${arq}: Sprites.terminal sem o dado: ${m[0]}`);
    }
  }
  // e o desenho cabe na miniatura (44 px em escala 2 = 22): o tucaninho com a coroa e a nuvem do erro
  const S = carregar().S, chamadas = [];
  const c = { fillStyle: "", fillRect(x, y, w, h) { chamadas.push([x, y, x + w, y + h]); }, drawImage(img, x, y) { chamadas.push([x, y, x + img.width, y + img.height]); } };
  for (const quem of [TUCA({ gerente: true, estado: "ocupado" }), TUCA({ estado: "erro" }), TUCA({ estado: "aprovacao" })])
    for (const acao of ["parar", "esperar", "erro"]) S.terminal(c, 5, 22, 0, false, 1, 0, acao, quem);
  for (const [x0, y0, x1, y1] of chamadas) assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 22 && y1 <= 24, `cabe na miniatura: ${[x0, y0, x1, y1]}`);
}

// o registro de famílias por provedor (FAMILIAS): o nome exato do ponte.js; o resto (e o que vem do protótipo) é terminal
{
  const { S } = carregar();
  assert.equal(S.familia({ provedor: "Tucano" }), S.tucano);
  for (const p of ["tucano", "Codex", "Terminal", "constructor", "__proto__", "toString"]) assert.equal(S.familia({ provedor: p }), null, p);
  assert.equal(S.familia(null), null);
  assert.equal(typeof S.familia({ provedor: "MausBot" }), "function");
  assert.equal(typeof S.familia({ provedor: "OpenBot" }), "function");
  assert.match(FONTE, /var familia = familiaDe\(quem\);[^\n]*\n\s*if \(familia\) return familia\(c, x, pes, f, esquerda, v, agora, acao, quem\);/);
}
console.log("test_sprites_tucano: ok");
