// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Da raiz: node ferramentas/checar_ponte_historico.mjs        (CHROMIUM=/caminho/do/navegador para escolher o navegador)
//
// O ciclo do token da ponte quando o navegador devolve um documento do histórico (cache de voltar/avançar) de verdade.
// O Playwright prende uma sessão de DevTools a cada página e o Chromium, com ela presa, não usa esse cache; por isso aqui
// quem dirige é a própria página, num navegador aberto sem depurador. Um servidor local (só em 127.0.0.1, porta sorteada)
// serve a tela real com static/acesso.js e static/ponte.js, a sessão é falsa e a ponte também: o WebSocket que a página
// abre é levado para a ponte falsa deste servidor, e o endereço da ponte de verdade (127.0.0.1:47820) nunca é usado.
// Os tokens são de mentira. O perfil do navegador é descartável (ferramentas/.perfil-historico-<pid>) e sai no fim.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ESTATICOS = join(RAIZ, "static");
const CHROME = process.env.CHROMIUM || ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(existsSync);
const T1 = "ab".repeat(32), T2 = "cd".repeat(32), URL_PONTE = "ws://127.0.0.1:47820/ws";
const arquivo = nome => readFileSync(join(ESTATICOS, nome), "utf8");

// o que roda em cada documento, antes de qualquer script da página: registra os WebSockets (levando o endereço para a
// ponte falsa), os eventos de saída e de volta, e dirige o cenário pedido na URL (?r=1..4&p=passo)
function ciclo() {
  const Real = window.__RealWS;   // o script que vem antes deste já trocou window.WebSocket por um que não abre nada:
  // se o registro abaixo falhar, a página fica sem conexão nenhuma, e a ponte de verdade não é tocada
  window.__doc = Math.random().toString(36).slice(2, 8);
  window.__ev = [];
  window.__ws = [];
  window.__erros = [];
  window.addEventListener("error", ev => window.__erros.push(ev.message || "não carregou: " + ((ev.target && (ev.target.src || ev.target.href)) || "?")), true);
  const falsa = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
  const Embrulho = function (url, protocolos) {
    const ws = new Real(falsa, protocolos);
    window.__ws.push({ url: String(url), protocolos: Array.isArray(protocolos) ? protocolos.slice() : [protocolos].filter(Boolean), estado: () => ws.readyState });
    return ws;
  };
  Embrulho.prototype = Real.prototype;
  Object.setPrototypeOf(Embrulho, Real);
  window.WebSocket = Embrulho;
  const registrar = (alvo, tipo, nota) => alvo.addEventListener(tipo, ev => {
    const linha = tipo + (nota ? nota(ev) : "");
    window.__ev.push(linha);
    // a ordem dos eventos entre os documentos da aba (o localStorage é compartilhado e síncrono): o relatório mostra
    try { localStorage.setItem("__ordem", (localStorage.getItem("__ordem") || "") + window.__doc + " " + linha + "; "); } catch (e) { /* sem armazenamento */ }
  }, true);
  registrar(window, "pagehide", ev => " persisted=" + ev.persisted);
  registrar(window, "pageshow", ev => " persisted=" + ev.persisted);
  registrar(document, "visibilitychange", () => " hidden=" + document.hidden);
  registrar(document, "freeze");
  registrar(document, "resume");
  // o servidor confere que o bloqueio e este roteiro estão na página antes de abrir o navegador

  const q = new URLSearchParams(location.search);
  const r = Number(q.get("r")) || 0, p = Number(q.get("p")) || 0;
  const T1 = window.__T1, T2 = window.__T2;
  const nav = performance.getEntriesByType("navigation")[0];
  const estado = () => {
    const a = window.AcessoSessao;
    return {
      token: a ? a.ponteToken() : null, direta: a ? a.ponteDireta() : null, ativa: a ? a.paginaAtiva() : null,
      situacao: window.Ponte ? window.Ponte.situacao() : null,
      registro: sessionStorage.getItem("firmopolis.ponte"), desligou: sessionStorage.getItem("firmopolis.ponte-desligou"),
      ordem: sessionStorage.getItem("firmopolis.ponte-ordem"), saida: sessionStorage.getItem("firmopolis.ponte-saida"),
      compartilhada: localStorage.getItem("firmopolis.ponte"),
      coberto: document.documentElement.classList.contains("acesso-coberto"),
      eventos: window.__ev.slice(), erros: window.__erros.slice(), ordemEventos: localStorage.getItem("__ordem"),
      ws: window.__ws.map(w => ({ url: w.url, protocolos: w.protocolos, estado: w.estado() })),
    };
  };
  const relato = extra => JSON.stringify(Object.assign({
    r, p, doc: window.__doc, url: location.pathname + location.search, nav: nav ? nav.type : null, final: false, restaurado: false,
  }, estado(), extra));
  const relatar = extra => fetch("/__relato", { method: "POST", body: relato(extra) }).catch(() => {});
  const esperar = (cond, ms) => new Promise((ok, falha) => {
    const t0 = Date.now();
    const tique = () => {
      let v = false;
      try { v = !!cond(); } catch (e) { v = false; }
      if (v) ok(); else if (Date.now() - t0 > (ms || 8000)) falha(new Error("espera esgotada")); else setTimeout(tique, 50);
    };
    tique();
  });
  const pausa = ms => new Promise(ok => setTimeout(ok, ms));
  const comecar = async () => { await esperar(() => !!window.AcessoSessao); await window.AcessoSessao.iniciado; };
  const conectada = (token = T1) => esperar(() => !!window.Ponte && window.Ponte.situacao() === "ligada" && window.AcessoSessao.ponteToken() === token);
  const desligada = () => esperar(() => !!window.Ponte && window.Ponte.situacao() === "desligada" && window.AcessoSessao.ponteToken() === "");
  const colar = async (token = T1) => { document.getElementById("pt-token").value = token; document.getElementById("form-ponte").requestSubmit(); await conectada(token); };
  // o documento voltou do histórico: espera a página se assentar sozinha e relata o que ela fez
  const finalizar = async () => {
    await esperar(() => window.AcessoSessao.paginaAtiva());
    if (r === 1 || r === 4) await conectada(r === 4 ? T2 : T1); else await desligada();
    await relatar({ final: true, restaurado: true });
  };
  window.addEventListener("pageshow", ev => {
    if (!ev.persisted || !r) return;
    sessionStorage.setItem("__restaurado", "1");
    if (r !== 3) { finalizar().catch(e => relatar({ final: true, restaurado: true, erro: String(e && e.message || e) })); return; }
    // com outra sessão o documento recarrega ao conferir: o que ele viu sai agora, por farol
    navigator.sendBeacon("/__relato", relato({ restaurado: true }));
  });
  const passos = {
    1: { 0: async () => { await comecar(); await colar(); location.href = "/outra.html?r=1&p=1"; },
      1: async () => { await pausa(400); history.back(); } },
    2: { 0: async () => { await comecar(); await colar(); location.href = "/outra.html?r=2&p=1"; },
      1: async () => { await pausa(400); location.href = "/index.html?r=2&p=2"; },
      2: async () => { await comecar(); await conectada(); document.getElementById("pt-desligar").click(); await desligada(); history.go(-2); } },
    3: { 0: async () => { await comecar(); await colar(); location.href = "/outra.html?r=3&p=1"; },
      1: async () => { await fetch("/__mudar", { method: "POST" }); await pausa(300); history.back(); } },
    4: { 0: async () => { await comecar(); await colar(); location.href = "/outra.html?r=4&p=1"; },
      1: async () => { await pausa(400); location.href = "/index.html?r=4&p=2"; },
      2: async () => { await comecar(); await conectada(); document.getElementById("pt-desligar").click(); await desligada(); await colar(T2); history.go(-2); } },
  };
  const fazer = passos[r] && passos[r][p];
  const motivo = e => String(e && e.message || e);
  if (r === 3 && sessionStorage.getItem("__restaurado") === "1") {   // o documento antigo recarregou ao ver a outra sessão
    comecar().then(() => relatar({ final: true, restaurado: true, recarregou: true })).catch(e => relatar({ final: true, restaurado: true, erro: motivo(e) }));
  } else if (nav && nav.type === "back_forward") {
    relatar({ final: true, erro: "o navegador carregou de novo em vez de devolver o documento do histórico" });
  } else if (fazer) {
    fazer().catch(e => relatar({ final: true, erro: "passo " + p + ": " + motivo(e) }));
  }
}

// só os scripts do ciclo do token: o resto do app sairia para a rede e para a ponte de verdade
const soCiclo = html => html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  (todo, attrs) => /src="\/?(acesso|ponte)\.js(\?[^"]*)?"/.test(attrs) ? todo : "");
// o primeiro script guarda a classe de verdade e põe no lugar uma que não abre nada; o segundo registra e dirige
const BLOQUEIO = "<script>window.__RealWS = window.WebSocket; window.WebSocket = function () { throw new Error(\"ciclo: WebSocket bloqueado\"); };</script>";
const ROTEIRO = BLOQUEIO + "<script>window.__T1 = " + JSON.stringify(T1) + ";window.__T2 = " + JSON.stringify(T2) + ";(" + ciclo.toString() + ")();</script>";
const INDEX = soCiclo(arquivo("index.html")).replace("<head>", "<head>\n" + ROTEIRO);
const OUTRA = "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>Outra</title>" + ROTEIRO +
  "<script src=\"/ponte_publico.js\"></script></head><body><p>outra página (pública, sem o ciclo de acesso)</p></body></html>";
const ACESSO = arquivo("acesso.js"), PONTE = arquivo("ponte.js");
if (!INDEX.includes(ROTEIRO) || !OUTRA.includes(ROTEIRO)) throw new Error("index.html não tem <head>: o roteiro não entrou");
new Function("return " + ciclo.toString());   // o roteiro que vai para a página precisa compilar

// a sessão falsa: o que /api/acesso/estado responde, e o que muda no meio do caminho
const sessao = { ativa: true, estado: "ativa", timeout_s: null, restante_s: null, geracao: "g1" };
const csrf = { atividade: "csrf", travar: "csrf", preferencia: "csrf", revogar: "csrf", cadastro: "csrf", dispositivo: "csrf", senha: "csrf" };
const TIPOS = { ".css": "text/css", ".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".png": "image/png",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
let PORTA = 0, consultas = 0, conexoes = [], relatorios = [], estranhos = [], pedidos = [];
const total = { consultas: 0, conexoes: 0 };

const responder = (res, tipo, corpo) => { res.writeHead(200, { "content-type": tipo }); res.end(corpo); };
function servir(req, res) {
  if (req.headers.host !== "127.0.0.1:" + PORTA) { estranhos.push(req.headers.host + " " + req.url); res.writeHead(421); return res.end(); }
  const u = new URL(req.url, "http://127.0.0.1:" + PORTA);
  if (req.method === "POST") {
    let corpo = "";
    req.on("data", d => { corpo += d; });
    return req.on("end", () => {
      if (u.pathname === "/__relato") {
        try { relatorios.push(JSON.parse(corpo)); } catch (e) { relatorios.push({ final: true, erro: "relato inválido: " + corpo.slice(0, 200) }); }
        res.writeHead(204); return res.end();
      }
      if (u.pathname === "/__mudar") { sessao.geracao = "g2"; res.writeHead(204); return res.end(); }   // outra conta entrou
      if (u.pathname.startsWith("/api/acesso/")) return responder(res, "application/json", JSON.stringify({ ok: true }));
      res.writeHead(404); res.end();
    });
  }
  pedidos.push(u.pathname);
  switch (u.pathname) {
    case "/": case "/index.html": return responder(res, "text/html; charset=utf-8", INDEX);
    case "/outra.html": return responder(res, "text/html; charset=utf-8", OUTRA);
    case "/acesso.js": return responder(res, "text/javascript", ACESSO);
    case "/ponte.js": return responder(res, "text/javascript", PONTE);
    case "/api/acesso/estado":
      consultas++;
      if (!sessao.ativa) { res.writeHead(401, { "content-type": "application/json" }); return res.end(JSON.stringify({ erro: "entre de novo" })); }
      return responder(res, "application/json", JSON.stringify({ estado: sessao.estado, timeout_s: sessao.timeout_s, restante_s: sessao.restante_s, geracao: sessao.geracao, csrf, webauthn_disponivel: false }));
    case "/api/ponte": return responder(res, "application/json", JSON.stringify({ ativo: false, decidir: false }));
    default: {
      const caminho = join(ESTATICOS, u.pathname);
      if (!caminho.startsWith(ESTATICOS + sep) || !statSync(caminho, { throwIfNoEntry: false })?.isFile()) { res.writeHead(404); return res.end(); }
      return responder(res, TIPOS[u.pathname.slice(u.pathname.lastIndexOf("."))] || "application/octet-stream", readFileSync(caminho));
    }
  }
}

// a ponte falsa: o handshake do contrato v1 e um snapshot vazio; o token vai no subprotocolo, como na ponte de verdade
function ponteFalsa(req, socket) {
  const oferta = String(req.headers["sec-websocket-protocol"] || "").split(",").map(s => s.trim()).filter(Boolean);
  const chave = req.headers["sec-websocket-key"];
  if (req.url !== "/ws" || !chave || !oferta.includes("firmopolis.v1")) { socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"); return; }
  const aceite = createHash("sha1").update(chave + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Protocol: firmopolis.v1\r\nSec-WebSocket-Accept: " + aceite + "\r\n\r\n");
  conexoes.push({ protocolos: oferta });
  socket.on("error", () => {});
  socket.on("data", dados => { if ((dados[0] & 0x0f) === 0x8) socket.end(Buffer.from([0x88, 0x00])); });   // o cliente fechou: responde e encerra
  const texto = Buffer.from(JSON.stringify({ v: 1, tipo: "snapshot", moradores: [], workspaces: [] }), "utf8");
  const n = texto.length;
  socket.write(Buffer.concat([n < 126 ? Buffer.from([0x81, n]) : Buffer.from([0x81, 126, n >> 8, n & 255]), texto]));
}

const ABRIR = ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "--mute-audio", "--no-proxy-server"];
const PERFIL = join(RAIZ, "ferramentas", ".perfil-historico-" + process.pid);
const comToken = (lista, token) => lista.filter(w => w.protocolos.includes("token." + token)).length;
const abertas = lista => lista.filter(w => w.estado === 1).length;
const voltou = e => e.restaurado === true && e.eventos.includes("pagehide persisted=true") && e.eventos.includes("pageshow persisted=true");
const eventos = e => e.eventos.join(" → ");

const CENARIOS = [
  { r: 1, n: 1, nome: "mesma sessão: o documento que volta do histórico religa a ponte com o token",
    conferir: (rel, c) => {
      const e = rel[0];
      assert.equal(e.erro, undefined, e.erro);
      assert.ok(voltou(e), "o documento precisa ter voltado do histórico: " + eventos(e));
      assert.equal(e.token, T1); assert.equal(e.situacao, "ligada");
      assert.equal(abertas(e.ws), 1); assert.equal(comToken(e.ws.filter(w => w.estado === 1), T1), 1);
      assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
      assert.deepEqual(e.ws.map(w => w.url), [URL_PONTE, URL_PONTE]);
      assert.equal(comToken(c, T1), 2, "uma conexão antes de sair e outra depois de voltar");
      assert.ok(pedidos.includes("/ponte_publico.js"), "a página pública carrega o ponte_publico.js");
      return "eventos: " + eventos(e);
    } },
  { r: 2, n: 1, nome: "desligar em outro documento da mesma aba: o antigo não religa ao voltar",
    conferir: (rel, c) => {
      const e = rel[0];
      assert.equal(e.erro, undefined, e.erro);
      assert.ok(voltou(e), "o documento precisa ter voltado do histórico: " + eventos(e));
      assert.equal(e.token, ""); assert.equal(e.situacao, "desligada");
      assert.equal(abertas(e.ws), 0); assert.equal(e.ws.length, 1, "o documento antigo não pode tentar abrir conexão de novo");
      assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
      assert.ok(Number(e.desligou) > 0, "desligar precisa ter ficado gravado na ordem das intenções");
      assert.equal(c.length, 2, "uma conexão em cada documento, nenhuma depois de voltar");
      return "eventos: " + eventos(e) + "; desligamento na ordem: " + e.desligou;
    } },
  { r: 3, n: 2, nome: "outra conta entrou enquanto a aba estava em outra página: o documento antigo descarta e não religa",
    conferir: (rel, c) => {
      const farol = rel.find(x => !x.final), e = rel.find(x => x.final);
      assert.ok(farol && voltou(farol), "o documento precisa ter voltado do histórico: " + (farol ? eventos(farol) : "sem farol"));
      assert.equal(abertas(farol.ws), 0);
      assert.equal(e.recarregou, true, "com outra sessão o documento antigo recarrega"); assert.equal(e.erro, undefined, e.erro);
      assert.equal(e.token, ""); assert.equal(e.situacao, "desligada");
      assert.deepEqual(e.ws, []); assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
      assert.equal(c.length, 1, "nenhuma conexão depois de voltar");
      return "no documento antigo: " + eventos(farol) + "; depois do recarregamento: " + eventos(e);
    } },
  { r: 4, n: 1, nome: "desligar e religar com outro token em outro documento: o antigo que volta adota o token novo",
    conferir: (rel, c) => {
      const e = rel[0];
      assert.equal(e.erro, undefined, e.erro);
      assert.ok(voltou(e), "o documento precisa ter voltado do histórico: " + eventos(e));
      assert.equal(e.token, T2, "ordem entre os documentos: " + e.ordemEventos); assert.equal(e.situacao, "ligada");
      const agora = e.ws.filter(w => w.estado === 1);
      assert.equal(agora.length, 1); assert.equal(comToken(agora, T2), 1);
      assert.equal(comToken(agora, T1), 0, "não religa com o token que ficou na memória dele");
      assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
      assert.ok(Number(e.desligou) > 0, "desligar precisa ter ficado gravado na ordem das intenções");
      assert.equal(c.length, 4, "antes de sair, com o token herdado, com o token novo e depois de voltar");
      assert.equal(comToken(c, T1), 2); assert.equal(comToken(c, T2), 2);
      return "eventos: " + eventos(e) + "; desligamento na ordem: " + e.desligou;
    } },
];

async function limpar(caminho) {
  for (let i = 0; i < 10; i++) {
    try { rmSync(caminho, { recursive: true, force: true }); if (!existsSync(caminho)) return; } catch (e) { /* o navegador ainda está fechando */ }
    await new Promise(ok => setTimeout(ok, 200));
  }
  console.log("Não foi possível remover o perfil descartável: " + caminho);
}

async function rodar({ r, n, conferir }) {
  Object.assign(sessao, { ativa: true, estado: "ativa", timeout_s: null, restante_s: null, geracao: "g1" });
  consultas = 0; conexoes = []; relatorios = []; estranhos = []; pedidos = [];
  const perfil = join(PERFIL, "r" + r);
  mkdirSync(perfil, { recursive: true });
  const chrome = spawn(CHROME, [...ABRIR, "--user-data-dir=" + perfil, "http://127.0.0.1:" + PORTA + "/index.html?r=" + r + "&p=0"], { stdio: "ignore" });
  let morto = false, nota, erro;
  const saiu = new Promise(ok => { chrome.once("exit", ok); chrome.once("error", ok); });
  chrome.once("error", () => { morto = true; });
  try {
    const t0 = Date.now();
    while (!morto && (relatorios.length < n || !relatorios.some(x => x.final))) {
      if (Date.now() - t0 > 40000) throw new Error("tempo esgotado; relatos: " + JSON.stringify(relatorios) + "; conexões: " + JSON.stringify(conexoes));
      await new Promise(ok => setTimeout(ok, 100));
    }
    if (morto) throw new Error("o navegador saiu antes de relatar; relatos: " + JSON.stringify(relatorios));
    nota = conferir(relatorios, conexoes);
    assert.deepEqual(estranhos, [], "nenhum pedido pode sair para outro endereço");
  } catch (e) { erro = e; }
  chrome.kill("SIGKILL");
  await saiu;
  await limpar(perfil);
  total.consultas += consultas; total.conexoes += conexoes.length;
  if (erro) throw erro;
  return nota;
}

if (!CHROME) { console.log("Nenhum Chromium encontrado: defina CHROMIUM=/caminho/do/navegador."); process.exit(2); }
const servidor = http.createServer(servir);
servidor.on("upgrade", ponteFalsa);
await new Promise(ok => servidor.listen(0, "127.0.0.1", ok));
PORTA = servidor.address().port;
const versao = (spawnSync(CHROME, ["--version"], { encoding: "utf8" }).stdout || "").trim() || "navegador";
const passos = [];
let falhas = 0;
try {
  for (const c of CENARIOS) {
    try {
      const nota = await rodar(c);
      passos.push(c.nome);
      console.log("ok   " + c.nome + (nota ? " — " + nota : ""));
    } catch (e) {
      falhas++;
      console.log("FALHOU   " + c.nome + "\n" + ((e && e.stack) || e));
      console.log("relatos: " + JSON.stringify(relatorios) + " | conexões: " + JSON.stringify(conexoes) + " | estranhos: " + JSON.stringify(estranhos));
    }
  }
  console.log("Ciclo do token da ponte no histórico conferido em " + versao + " (sem depurador preso à página): " + passos.length + " de " + CENARIOS.length +
    " passos; " + total.consultas + " consultas de sessão; " + total.conexoes + " conexões à ponte falsa.");
} finally {
  servidor.close();
  await limpar(PERFIL);
}
process.exit(falhas ? 1 : 0);
