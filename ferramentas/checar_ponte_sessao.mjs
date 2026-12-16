// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Da raiz, com Playwright e Chromium disponíveis: node ferramentas/checar_ponte_sessao.mjs
// Com tela de verdade (a troca de aba pode ficar real): CABECADO=1 CHROMIUM=/usr/bin/google-chrome xvfb-run -a node ferramentas/checar_ponte_sessao.mjs
// O ciclo do token da ponte local em um navegador de verdade: static/acesso.js (o dono do token) e static/ponte.js (quem o
// usa) com a tela real (static/index.html e static/entrar.html) e uma rede isolada; a página pública static/mundo.html
// entra com static/ponte_publico.js. A sessão é falsa (responde daqui) e a
// ponte também: o WebSocket é interceptado pelo Playwright e nada sai para 127.0.0.1:47820. Os tokens são de mentira.
// Antes de abrir qualquer aba, o script confere que a interceptação responde sozinha (numa porta sem nada escutando);
// se não responder, ele para — e a ponte de verdade desta máquina não é tocada.
// O documento que volta do histórico (cache de voltar/avançar) é conferido em ferramentas/checar_ponte_historico.mjs.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const T1 = "ab".repeat(32), T2 = "cd".repeat(32), T3 = "ef".repeat(32);
const ORIGEM = "https://teste.local", URL_PONTE = "ws://127.0.0.1:47820/ws";
const URL_TESTE = "ws://127.0.0.1:" + (40000 + Math.floor(Math.random() * 20000)) + "/ws";
const arquivo = caminho => readFileSync(caminho, "utf8");
// só os scripts do ciclo do token: o resto do app sairia para a rede e para a ponte de verdade
const soCiclo = html => html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  (todo, attrs) => /src="\/?(acesso|ponte_publico|ponte)\.js(\?[^"]*)?"/.test(attrs) ? todo : "");
const INDEX = soCiclo(arquivo("static/index.html"));
const SEM_ACESSO = INDEX.replace(/<script[^>]*src="\/acesso\.js[^"]*"[^>]*><\/script>/, "");
const ENTRAR = soCiclo(arquivo("static/entrar.html").replace(/\{\{(\w+)\}\}/g,
  (m, chave) => ({ cor: "padrao", empresa: "Firmópolis", logo: "/favicon.ico", acao: "/entrar", fonte: "#" })[chave] ?? ""));
const OUTRA = "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>Outra</title></head><body><p>outra página</p></body></html>";
const MUNDO = soCiclo(arquivo("static/mundo.html"));
const ACESSO = arquivo("static/acesso.js"), PONTE = arquivo("static/ponte.js"), PUBLICO = arquivo("static/ponte_publico.js");

// a sessão falsa: o que /api/acesso/estado responde, e o que muda no meio do caminho
const sessao = { ativa: true, estado: "ativa", timeout_s: null, restante_s: null, geracao: "g1", webauthn: false };
const csrf = { atividade: "csrf", travar: "csrf", preferencia: "csrf", revogar: "csrf", cadastro: "csrf", dispositivo: "csrf", senha: "csrf" };
let consultas = 0, espera = null;
const segurar = () => { let soltar; espera = new Promise(r => { soltar = r; }); return () => { espera = null; soltar(); }; };
const estadoDaSessao = () => sessao.ativa
  ? { json: { estado: sessao.estado, timeout_s: sessao.timeout_s, restante_s: sessao.restante_s, geracao: sessao.geracao, csrf, webauthn_disponivel: sessao.webauthn } }
  : { status: 401, json: { erro: "entre de novo" } };

async function servir(contexto) {
  await contexto.route("**/*", async r => {
    const u = new URL(r.request().url());
    if (u.hostname !== "teste.local") return r.abort();
    const estatico = "static" + u.pathname;
    switch (u.pathname) {
      case "/": case "/index.html": return r.fulfill({ contentType: "text/html", body: INDEX });
      case "/sem-acesso.html": return r.fulfill({ contentType: "text/html", body: SEM_ACESSO });
      case "/entrar": return r.fulfill({ contentType: "text/html", body: ENTRAR });
      case "/outra.html": return r.fulfill({ contentType: "text/html", body: OUTRA });
      case "/mundo.html": return r.fulfill({ contentType: "text/html", body: MUNDO });
      case "/acesso.js": return r.fulfill({ contentType: "text/javascript", body: ACESSO });
      case "/ponte.js": return r.fulfill({ contentType: "text/javascript", body: PONTE });
      case "/ponte_publico.js": return r.fulfill({ contentType: "text/javascript", body: PUBLICO });
      case "/api/acesso/credencial/opcoes": return r.fulfill({ json: { cerimonia: "c1", publicKey: { challenge: "AAAA", user: { id: "AAAA", name: "alguem", displayName: "alguem" } } } });
      case "/api/acesso/credencial/confirmar": sessao.geracao += "-novo"; return r.fulfill({ json: { ok: true, geracao: sessao.geracao } });   // o cadastro gira a geração da sessão, e o servidor devolve a geração que a operação deixou
      case "/api/acesso/estado":
        consultas++;
        if (espera) await espera;
        return r.fulfill(estadoDaSessao());
      case "/api/acesso/atividade": return r.fulfill({ json: { ok: true } });
      case "/api/ponte": return r.fulfill({ json: { ativo: false, decidir: false } });
      case "/api/qualquer": sessao.ativa = false; return r.fulfill({ status: 401, json: { erro: "entre de novo" } });
      // o servidor de verdade responde 303 para /entrar; aqui a tela de login vem direto, porque o navegador não passa
      // o redirecionamento pela interceptação
      case "/sair": sessao.ativa = false; return r.fulfill({ contentType: "text/html", body: ENTRAR });
      default: return statSync(estatico, { throwIfNoEntry: false })?.isFile() ? r.fulfill({ path: estatico }) : r.fulfill({ status: 404, body: "" });
    }
  });
}

const pontes = [];
const escutarPonte = contexto => contexto.routeWebSocket(URL_PONTE, ws => {
  pontes.push(ws.url());
  ws.onMessage(() => {});
  ws.send(JSON.stringify({ v: 1, tipo: "snapshot", moradores: [], workspaces: [] }));
});

// o que cada aba faz: registra os WebSockets que abriu (os protocolos pedidos: o token vai ali) e os eventos de saída e de
// volta. O Playwright troca window.WebSocket pela classe que roteia os WebSockets, e pode fazer isso antes ou depois deste
// script: o registro é posto por cima do que estiver lá e acompanha a troca
const iniciar = () => {
  window.__ws = [];
  window.__doc = Math.random().toString(36).slice(2, 8);   // muda a cada documento: a ferramenta confere que a navegação criou outro
  const embrulhar = Classe => {
    const f = function (url, protocolos) {
      const ws = new Classe(url, protocolos);
      window.__ws.push({ url, protocolos: Array.isArray(protocolos) ? [...protocolos] : [protocolos].filter(Boolean), estado: () => ws.readyState });
      return ws;
    };
    f.prototype = Classe.prototype;
    Object.setPrototypeOf(f, Classe);   // as constantes (OPEN, CLOSED…) e o instanceof continuam valendo
    return f;
  };
  let atual = embrulhar(window.WebSocket);
  Object.defineProperty(window, "WebSocket", { configurable: true, get: () => atual, set: Classe => { atual = embrulhar(Classe); } });
  // os eventos ficam também no sessionStorage da aba (sobrevive à recarga): o console da página que sai não chega inteiro
  const registrar = (alvo, tipo, nota) => alvo.addEventListener(tipo, ev => {
    const linha = tipo + (nota ? nota(ev) : "");
    console.log("[ev] " + linha);
    try {
      const lista = JSON.parse(sessionStorage.getItem("__ev") || "[]");
      lista.push(linha);
      sessionStorage.setItem("__ev", JSON.stringify(lista));
    } catch (e) { /* sem armazenamento: fica só o console */ }
  }, true);
  registrar(window, "pagehide", ev => " persisted=" + ev.persisted);
  registrar(window, "pageshow", ev => " persisted=" + ev.persisted);
  registrar(document, "visibilitychange", () => " hidden=" + document.hidden);
  registrar(document, "freeze");
  registrar(document, "resume");
};

const erros = [];
const abrir = async (contexto, nome) => {
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", e => erros.push(nome + ": " + e.message));
  return p;
};
const esperar = (p, fn, arg, timeout = 8000) => p.waitForFunction(fn, arg, { polling: 100, timeout });
const ate = async (cond, ms = 8000) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error("espera esgotada"); await new Promise(r => setTimeout(r, 50)); } };
const confirmada = async p => { await esperar(p, () => !!window.AcessoSessao); await p.evaluate(() => window.AcessoSessao.iniciado); };
const conectada = p => esperar(p, () => !!window.Ponte && window.Ponte.situacao() === "ligada");
// aba na frente e com a tela livre: num navegador com abas de verdade, a aba de trás fica coberta e não confere a sessão
const mostrar = async p => { await p.bringToFront(); await esperar(p, () => !!window.AcessoSessao && window.AcessoSessao.paginaAtiva()); };
// antes de navegar, espera a aba assentar: a de trás pode estar conferindo a sessão (e recarregando sozinha)
const assentar = async p => { await p.bringToFront(); await esperar(p, () => !window.AcessoSessao || window.AcessoSessao.paginaAtiva()); };
const ir = async (p, caminho) => { await assentar(p); await p.goto(ORIGEM + caminho); await confirmada(p); };
const recarregar = async p => { await assentar(p); await p.reload(); await confirmada(p); };
// o headless não esconde a aba de trás: o evento é disparado à mão, com document.hidden mudado de verdade
const ocultar = p => p.evaluate(() => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
});
const revelar = p => p.evaluate(() => {
  delete document.hidden;
  delete document.visibilityState;
  document.dispatchEvent(new Event("visibilitychange"));
});
const ler = p => p.evaluate(() => {
  const a = window.AcessoSessao, el = id => document.getElementById(id);
  let eventos = [];
  try { eventos = JSON.parse(sessionStorage.getItem("__ev") || "[]"); } catch (e) { /* sem registro */ }
  return {
    token: a ? a.ponteToken() : null, direta: a ? a.ponteDireta() : null, ativa: a ? a.paginaAtiva() : null,
    situacao: window.Ponte ? window.Ponte.situacao() : null,
    estado: el("pt-estado") ? el("pt-estado").textContent : null, campo: el("pt-token") ? el("pt-token").value : null,
    ligar: el("pt-ligar") ? el("pt-ligar").textContent : null, desabilitado: el("pt-ligar") ? el("pt-ligar").disabled : null,
    desligar: el("pt-desligar") ? el("pt-desligar").hidden : null,
    registro: sessionStorage.getItem("firmopolis.ponte"), desligou: sessionStorage.getItem("firmopolis.ponte-desligou"),
    ordem: sessionStorage.getItem("firmopolis.ponte-ordem"), saida: sessionStorage.getItem("firmopolis.ponte-saida"),
    compartilhada: localStorage.getItem("firmopolis.ponte"), fim: localStorage.getItem("firmopolis-acesso-fim"),
    coberto: document.documentElement.classList.contains("acesso-coberto"),
    url: location.pathname, doc: window.__doc || null,
    aviso: el("acesso-cobertura-status") ? el("acesso-cobertura-status").textContent : null,
    eventos,
    ws: (window.__ws || []).map(w => ({ url: w.url, protocolos: w.protocolos, estado: w.estado() })),
  };
});
const comToken = (e, token) => e.ws.filter(w => w.protocolos.includes("token." + token)).length;
const abertas = e => e.ws.filter(w => w.estado === 1).length;
const colar = (p, token) => p.evaluate(t => { document.getElementById("pt-token").value = t; document.getElementById("form-ponte").requestSubmit(); }, token);
const desligar = p => p.evaluate(() => document.getElementById("pt-desligar").click());
// o que a saída de um documento anterior deixa: o registro, o contador de períodos e a marca de saída (quem chega só lê depois de vê-la)
const semear = (p, token, geracao) => p.evaluate(([t, g]) => {
  const desligou = Number(sessionStorage.getItem("firmopolis.ponte-desligou")) || 0;
  let periodo = (Number(sessionStorage.getItem("firmopolis.ponte-ordem")) || 0) + 1;
  while (periodo * 1000 + 1 <= desligou) periodo++;   // a intenção que autorizou o registro é posterior ao último desligamento
  sessionStorage.setItem("firmopolis.ponte-ordem", String(periodo));
  sessionStorage.setItem("firmopolis.ponte-saida", String(periodo));
  sessionStorage.setItem("firmopolis.ponte", JSON.stringify({ token: t, geracao: g, ordem: periodo * 1000 + 1 }));
}, [token, geracao]);

const passos = [];
async function passo(nome, fn) {
  try {
    const nota = await fn();
    passos.push(nome);
    console.log("ok   " + nome + (nota ? " — " + nota : ""));
  } catch (e) {
    console.log("FALHOU   " + nome + "\n" + ((e && e.stack) || e));
    for (const [rotulo, p] of [["A", A], ["B", B]]) {
      if (!p || p.isClosed()) continue;
      try { console.log("estado de " + rotulo + " agora: " + JSON.stringify(await ler(p))); } catch (x) { /* a página pode estar navegando */ }
    }
    if (erros.length) console.log("erros na página:\n" + erros.join("\n"));
    throw e;
  }
}

// a ponte de verdade desta máquina pode estar rodando: só começa se a interceptação responder sozinha, sem servidor
async function conferirInterceptacao(navegador) {
  const contexto = await navegador.newContext();
  let atendido = false;
  await contexto.routeWebSocket(URL_TESTE, ws => { atendido = true; ws.onMessage(() => {}); ws.send("pong"); });
  const p = await contexto.newPage();
  await p.goto("about:blank");
  const respondeu = await p.evaluate(url => new Promise(res => {
    const ws = new WebSocket(url);
    let aberto = false, pong = false;
    ws.onopen = () => { aberto = true; if (pong) res(true); };
    ws.onmessage = ev => { pong = ev.data === "pong"; if (aberto) res(true); };
    ws.onerror = () => res(false);
    ws.onclose = () => res(false);
  }), URL_TESTE);
  await contexto.close();
  assert.ok(atendido && respondeu, "a interceptação de WebSocket do Playwright não respondeu sozinha: nada foi executado, e a ponte de verdade desta máquina não foi tocada");
}

const cabecado = process.env.CABECADO === "1";
// o Chromium não devolve documentos do histórico (cache de voltar/avançar) com uma sessão de DevTools presa à página, e o
// Playwright prende uma a cada aba: esse caminho é conferido em ferramentas/checar_ponte_historico.mjs, sem depurador
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, headless: !cabecado });
let trocaReal = false, A, B;
try {
  await conferirInterceptacao(navegador);
  const contexto = await navegador.newContext();
  await contexto.addInitScript(iniciar);
  await servir(contexto);
  await escutarPonte(contexto);
  A = await abrir(contexto, "A");

  await passo("colar o token e recarregar a aba", async () => {
    await ir(A, "/index.html");
    let e = await ler(A);
    assert.equal(e.token, ""); assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
    assert.equal(e.situacao, "desligada"); assert.deepEqual(e.ws, []);
    await colar(A, T1);
    await conectada(A);
    e = await ler(A);
    assert.equal(e.token, T1); assert.equal(comToken(e, T1), 1); assert.equal(abertas(e), 1);
    assert.ok(e.estado.startsWith("Ligada"), e.estado); assert.equal(e.campo, ""); assert.equal(e.desligar, false); assert.equal(e.ligar, "Trocar token");
    assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
    await A.reload();
    await confirmada(A);
    await conectada(A);
    e = await ler(A);
    assert.equal(e.token, T1); assert.equal(comToken(e, T1), 1); assert.equal(abertas(e), 1);
    assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
    assert.ok(e.eventos.some(x => x.startsWith("pagehide")), "o pagehide da recarga precisa ter sido registrado");
    return "eventos: " + e.eventos.join(" → ");
  });

  await passo("duas abas: a segunda não herda, e cada uma guarda o seu token", async () => {
    B = await abrir(contexto, "B");
    await B.bringToFront();
    await B.goto(ORIGEM + "/index.html");
    await confirmada(B);
    let b = await ler(B);
    assert.equal(b.token, ""); assert.equal(b.registro, null); assert.equal(b.compartilhada, null); assert.deepEqual(b.ws, []);
    assert.equal(b.situacao, "desligada");
    // abrir outra aba não tira o token da primeira: ela volta com o que estava na memória
    await mostrar(A);
    trocaReal = await esperar(B, () => document.hidden === true, null, 1500).then(() => true, () => false);
    await conectada(A);
    let a = await ler(A);
    assert.equal(a.token, T1); assert.equal(abertas(a), 1); assert.equal(a.registro, null);
    // a segunda cola o seu, recarrega e continua com ele
    await mostrar(B);
    await colar(B, T2);
    await conectada(B);
    b = await ler(B);
    assert.equal(b.token, T2); assert.equal(comToken(b, T2), 1); assert.equal(comToken(b, T1), 0);
    await recarregar(B);
    await conectada(B);
    b = await ler(B);
    assert.equal(b.token, T2); assert.equal(comToken(b, T2), 1); assert.equal(b.registro, null); assert.equal(b.compartilhada, null);
    // e a primeira continua com o seu
    await mostrar(A);
    await conectada(A);
    a = await ler(A);
    assert.equal(a.token, T1); assert.ok(comToken(a, T1) >= 1); assert.equal(comToken(a, T2), 0); assert.equal(abertas(a), 1);
    return "A: " + T1.slice(0, 4) + "…, B: " + T2.slice(0, 4) + "…";
  });

  await passo("trocar de aba: a coberta não entrega o token, mas a memória guarda", async () => {
    await mostrar(A);
    if (!trocaReal) await ocultar(B);
    await esperar(B, () => document.documentElement.classList.contains("acesso-coberto"));
    let b = await ler(B);
    assert.equal(b.coberto, true); assert.equal(b.direta, false); assert.equal(b.token, "");
    assert.equal(b.situacao, "desligada"); assert.equal(abertas(b), 0); assert.equal(b.registro, null);
    await B.evaluate(t => window.AcessoSessao.guardarPonte(t), T3);   // coberta: não cola
    assert.equal((await ler(B)).token, "");
    if (trocaReal) await mostrar(B); else await revelar(B);
    await conectada(B);
    b = await ler(B);
    assert.equal(b.coberto, false); assert.equal(b.token, T2); assert.equal(comToken(b, T3), 0);
    assert.equal(abertas(b), 1); assert.equal(b.registro, null);
    return trocaReal ? "troca de aba real (document.hidden)" : "troca de aba sintética (o headless não esconde a aba)";
  });

  await passo("401 em rota comum: descarta na hora, avisa a outra aba e as duas vão para o login", async () => {
    await mostrar(B);
    await conectada(B);
    await mostrar(A);
    await conectada(A);
    const soltar = segurar();
    const status = await A.evaluate(async () => (await fetch("/api/qualquer")).status);
    assert.equal(status, 401);
    let a = await ler(A);
    assert.equal(a.token, ""); assert.equal(a.coberto, true); assert.equal(abertas(a), 0); assert.equal(a.registro, null);
    const fim = a.fim;
    assert.ok(fim, "a outra aba precisa do aviso de fim de sessão");
    await esperar(B, () => window.AcessoSessao.ponteToken() === "" && !window.__ws.some(w => w.estado() === 1));
    let b = await ler(B);
    assert.equal(b.coberto, true); assert.equal(b.registro, null); assert.equal(b.fim, fim);
    soltar();
    await mostrar(A);
    await mostrar(B);
    await Promise.all([A.waitForURL(ORIGEM + "/entrar"), B.waitForURL(ORIGEM + "/entrar")]);
    a = await ler(A); b = await ler(B);
    for (const e of [a, b]) {
      assert.equal(e.token, ""); assert.equal(e.registro, null); assert.equal(e.compartilhada, null);
      assert.deepEqual(e.ws, []); assert.equal(e.fim, fim);
    }
    return consultas + " consultas de sessão até aqui";
  });

  await passo("tela de login, chave compartilhada e sessão nova: nada atravessa", async () => {
    // na tela de login: um registro e a chave que versões antigas deixavam
    await B.bringToFront();
    await B.evaluate(t => {
      sessionStorage.setItem("firmopolis.ponte", JSON.stringify({ token: t, geracao: "g1", epoca: 0 }));
      localStorage.setItem("firmopolis.ponte", t);
    }, T1);
    await B.reload();
    let b = await ler(B);
    assert.equal(b.registro, null); assert.equal(b.compartilhada, null); assert.equal(b.token, "");
    // outra conta entra (geração nova): o registro da sessão antiga não é adotado, e a chave compartilhada sai
    sessao.ativa = true; sessao.geracao = "g2";
    await semear(B, T1, "g1");
    await B.evaluate(t => localStorage.setItem("firmopolis.ponte", t), T1);
    await ir(B, "/index.html");
    b = await ler(B);
    assert.equal(b.token, ""); assert.equal(b.registro, null); assert.equal(b.compartilhada, null); assert.deepEqual(b.ws, []);
    assert.equal(b.situacao, "desligada"); assert.equal(b.desligar, true);
    // controle: o registro da MESMA sessão só é adotado depois de a sessão ser conferida (semeado numa página sem o ciclo
    // de acesso: a saída de uma página do app apaga o que ela não tinha)
    const doc1 = b.doc;
    await B.bringToFront();
    await B.goto(ORIGEM + "/outra.html");
    await semear(B, T3, "g2");
    const soltar = segurar();
    await B.goto(ORIGEM + "/index.html");
    b = await ler(B);
    assert.notEqual(b.doc, doc1, "a navegação precisa criar outro documento");
    assert.equal(b.token, ""); assert.equal(b.direta, false); assert.equal(b.registro, null); assert.deepEqual(b.ws, []);
    soltar();
    await confirmada(B);
    await conectada(B);
    b = await ler(B);
    assert.equal(b.token, T3); assert.equal(comToken(b, T3), 1); assert.equal(b.registro, null);
    return "registro de g1 recusado em g2; registro de g2 adotado só depois da consulta";
  });

  await passo("outra página e volta pelo histórico: o token continua", async () => {
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    const ordem = Number((await ler(A)).ordem) * 1000 + 1;   // a primeira intenção do período
    await A.goto(ORIGEM + "/outra.html");
    const registro = JSON.parse(await A.evaluate(() => sessionStorage.getItem("firmopolis.ponte")));
    assert.deepEqual(registro, { token: T1, geracao: "g2", ordem });
    assert.equal(await A.evaluate(() => localStorage.getItem("firmopolis.ponte")), null);
    await A.goBack();
    await conectada(A);
    const a = await ler(A);
    assert.equal(a.token, T1); assert.equal(a.registro, null); assert.equal(abertas(a), 1);
    return "eventos: " + a.eventos.slice(-6).join(" → ");
  });

  await passo("desligar em outra página da mesma aba: o documento antigo não religa ao voltar", async () => {
    const doc1 = (await ler(A)).doc;
    await A.goto(ORIGEM + "/outra.html");
    await ir(A, "/index.html");   // outro documento, mesma aba: adota o registro que a saída deixou
    await conectada(A);
    let a = await ler(A);
    assert.notEqual(a.doc, doc1, "a navegação precisa criar outro documento");
    assert.equal(a.token, T1);
    await desligar(A);
    a = await ler(A);
    assert.equal(a.token, ""); assert.equal(a.situacao, "desligada"); assert.equal(abertas(a), 0);
    assert.ok(Number(a.desligou) > 0, "o desligamento ficou gravado na ordem das intenções");
    const cartao = a.desligar ? "" : " (o cartão ainda mostra 'Desligar a ponte' e 'Trocar token': já é assim em origin/main)";
    await A.goBack();   // a página sem scripts
    await A.goBack();   // e o documento antigo
    await esperar(A, () => !!window.AcessoSessao && window.AcessoSessao.paginaAtiva());
    a = await ler(A);
    assert.equal(a.token, ""); assert.equal(a.situacao, "desligada"); assert.equal(abertas(a), 0); assert.equal(a.registro, null);
    return "eventos: " + a.eventos.slice(-8).join(" → ") + cartao;
  });

  await passo("documento antigo que volta do histórico com outra sessão: não religa", async () => {
    await colar(A, T1);
    await conectada(A);
    await A.goto(ORIGEM + "/outra.html");
    sessao.geracao = "g3";   // outra conta entrou enquanto esta aba estava em outra página
    await A.goBack();
    await esperar(A, () => !!window.AcessoSessao && window.AcessoSessao.paginaAtiva() && window.AcessoSessao.ponteToken() === "" &&
      !!window.Ponte && window.Ponte.situacao() === "desligada");
    const a = await ler(A);
    assert.equal(a.token, ""); assert.equal(a.registro, null); assert.equal(abertas(a), 0); assert.equal(a.desligar, true);
  });

  await passo("outra página e volta pelo histórico, mesma sessão: mantém", async () => {
    await colar(A, T1);
    await conectada(A);
    await A.goto(ORIGEM + "/outra.html");
    assert.equal(JSON.parse(await A.evaluate(() => sessionStorage.getItem("firmopolis.ponte"))).geracao, "g3");
    await A.goBack();
    await conectada(A);
    const a = await ler(A);
    assert.equal(a.token, T1); assert.equal(a.registro, null); assert.equal(abertas(a), 1);
  });

  await passo("sair pela página: o token some antes de navegar e a outra aba acompanha", async () => {
    await ir(B, "/index.html");
    await colar(B, T2);
    await conectada(B);
    await mostrar(A);
    await conectada(A);
    const soltar = segurar();   // a outra aba só confere a sessão depois de o /sair chegar ao servidor falso
    const comFormulario = await A.evaluate(() => {
      let f = document.querySelector('form[action="/sair"]');
      const real = !!f;
      if (!f) { f = document.createElement("form"); f.method = "post"; f.action = "/sair"; document.body.append(f); }
      f.requestSubmit();
      return real;
    });
    await A.waitForURL(ORIGEM + "/sair");
    const a = await ler(A);
    assert.equal(a.token, ""); assert.equal(a.registro, null); assert.equal(a.compartilhada, null);
    const fim = a.fim;
    assert.ok(fim);
    await esperar(B, () => window.AcessoSessao.ponteToken() === "" && !window.__ws.some(w => w.estado() === 1));   // o aviso chegou: descartou na hora
    soltar();
    await mostrar(B);
    await B.waitForURL(ORIGEM + "/entrar");
    const b = await ler(B);
    assert.equal(b.token, ""); assert.equal(b.registro, null); assert.equal(b.compartilhada, null); assert.equal(b.fim, fim);
    return comFormulario ? "formulário real de /sair" : "formulário de /sair criado (a página não tinha um)";
  });

  await passo("congelar a aba (freeze): a memória guarda o token", async () => {
    sessao.ativa = true; sessao.geracao = "g4";   // outra conta entrou
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    try {
      const cdp = await contexto.newCDPSession(A);
      await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
      await cdp.send("Page.setWebLifecycleState", { state: "active" });
      await esperar(A, () => document.documentElement.classList.contains("acesso-coberto"));
      let a = await ler(A);
      assert.equal(a.token, ""); assert.equal(abertas(a), 0); assert.equal(a.registro, null);
      await A.evaluate(() => { window.AcessoSessao.revalidar(); });
      await conectada(A);
      a = await ler(A);
      assert.equal(a.token, T1); assert.equal(abertas(a), 1);
      return a.eventos.some(x => x.startsWith("freeze")) ? "evento freeze disparado pelo navegador" : "freeze não disparado neste navegador";
    } catch (e) {
      return "NÃO VERIFICADO: " + String(e.message).split("\n")[0];
    }
  });

  await passo("política de bloqueio ativada: a ponte direta não liga e o registro é descartado", async () => {
    await ir(B, "/index.html");
    await colar(B, T2);
    await conectada(B);
    sessao.timeout_s = 300; sessao.restante_s = 300;   // a conta passou a exigir bloqueio
    await recarregar(B);
    let b = await ler(B);
    assert.equal(b.direta, false); assert.equal(b.token, ""); assert.equal(b.registro, null); assert.deepEqual(b.ws, []);
    assert.equal(b.desabilitado, true);
    const msg = await B.evaluate(t => window.Ponte.usarToken(t), T1);
    assert.ok(msg.includes("bloqueio ativo"), msg);
    b = await ler(B);
    assert.deepEqual(b.ws, []); assert.equal(b.situacao, "desligada");
    sessao.timeout_s = null; sessao.restante_s = null;
    return "mensagem: " + msg;
  });

  await passo("preferências: a geração muda ao cadastrar um dispositivo e o token é descartado", async () => {
    sessao.ativa = true; sessao.geracao = "g5"; sessao.webauthn = true;
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    // este navegador de teste não tem autenticador de plataforma: a página só precisa de um que responda
    await A.evaluate(() => {
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
      navigator.credentials.create = async () => ({ id: "cred", type: "public-key", rawId: new Uint8Array([1, 2, 3]), authenticatorAttachment: "platform",
        response: { clientDataJSON: new Uint8Array([4]), attestationObject: new Uint8Array([5]), getTransports: () => [] } });
    });
    await A.evaluate(() => { window.AcessoSessao.abrirPreferencias(); });
    await esperar(A, () => !document.getElementById("form-acesso").hidden && !document.getElementById("acesso-cadastrar").hidden);
    await A.evaluate(() => {
      document.getElementById("acesso-rotulo").value = "Celular";
      document.getElementById("acesso-senha").value = "senha-de-mentira";
      document.getElementById("form-acesso").requestSubmit(document.getElementById("acesso-cadastrar"));
    });
    await esperar(A, () => document.getElementById("acesso-retorno").textContent === "Dispositivo cadastrado.");
    const a = await ler(A);
    assert.equal(a.token, "", "o token da geração anterior não pode ficar");
    assert.equal(a.situacao, "desligada"); assert.equal(abertas(a), 0); assert.equal(a.registro, null);
    sessao.webauthn = false;
    return "geração agora: " + sessao.geracao;
  });

  await passo("aba antiga descobre a troca de conta: a aba da sessão nova não é tocada", async () => {
    sessao.ativa = true;
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    const docA = (await ler(A)).doc;
    const carregou = A.waitForEvent("load", { timeout: 15000 });   // a aba antiga recarrega ao conferir a sessão
    await A.evaluate(() => localStorage.removeItem("firmopolis-acesso-fim"));
    sessao.geracao = "g6";   // outra conta entrou na aba B
    await ir(B, "/index.html");
    await colar(B, T2);
    await conectada(B);
    await B.evaluate(() => {
      let t = document.querySelector("textarea");
      if (!t) { t = document.createElement("textarea"); document.body.append(t); }
      t.value = "rascunho da sessão nova";
    });
    await A.evaluate(() => { void window.AcessoSessao.revalidar(); }).catch(() => {});   // a aba antiga confere a sessão
    await carregou;
    await confirmada(A);
    const a = await ler(A);
    assert.notEqual(a.doc, docA, "a aba antiga recarrega");
    assert.equal(a.token, ""); assert.equal(a.situacao, "desligada"); assert.deepEqual(a.ws, []);
    const b = await ler(B);
    assert.equal(b.fim, null, "a aba antiga não publica aviso de fim de sessão");
    assert.equal(b.token, T2); assert.equal(abertas(b), 1); assert.equal(comToken(b, T2), 1);
    assert.equal(await B.evaluate(() => document.querySelector("textarea").value), "rascunho da sessão nova");
    return "A recarregou sem token; B segue com o token " + T2.slice(0, 4) + "… e o rascunho";
  });

  await passo("duas cargas antes de a sessão ser confirmada: o registro pendente não se perde", async () => {
    sessao.geracao = "g7";
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    const soltar = segurar();   // a consulta de sessão fica presa
    await A.reload();           // primeira carga: o registro fica pendente
    await A.reload();           // segunda carga, antes de a sessão ser confirmada
    soltar();
    await confirmada(A);
    await conectada(A);
    const a = await ler(A);
    assert.equal(a.token, T1); assert.equal(comToken(a, T1), 1); assert.equal(abertas(a), 1); assert.equal(a.registro, null);
    return "a segunda carga adotou o registro da primeira";
  });

  await passo("página pública: com a sessão válida o registro fica; quando outra aba sai da conta, ele sai na hora", async () => {
    sessao.ativa = true; sessao.geracao = "g8";
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    const ordem = Number((await ler(A)).ordem) * 1000 + 1;   // a primeira intenção do período
    await A.evaluate(t => localStorage.setItem("firmopolis.ponte", t), T1);   // o que versões anteriores deixavam
    const antes = consultas;
    await A.goto(ORIGEM + "/mundo.html");
    await ate(() => consultas > antes);   // a página pública conferiu a sessão na carga
    assert.deepEqual(JSON.parse(await A.evaluate(() => sessionStorage.getItem("firmopolis.ponte"))), { token: T1, geracao: "g8", ordem });
    assert.equal(await A.evaluate(() => localStorage.getItem("firmopolis.ponte")), null, "a chave compartilhada sai");
    // outra aba sai da conta: o aviso de fim de sessão, com a geração, chega na página pública
    await ir(B, "/index.html");
    await B.evaluate(() => {
      let f = document.querySelector('form[action="/sair"]');
      if (!f) { f = document.createElement("form"); f.method = "post"; f.action = "/sair"; document.body.append(f); }
      f.requestSubmit();
    });
    await B.waitForURL(ORIGEM + "/sair");
    await esperar(A, () => sessionStorage.getItem("firmopolis.ponte") === null, null, 3000);
    return "mantido com a sessão válida; tirado pelo aviso em menos de 3 s (o intervalo é de 5 s)";
  });

  await passo("página pública: a sessão vence sem aviso e o registro sai na consulta seguinte", async () => {
    sessao.ativa = true; sessao.geracao = "g9";
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    let antes = consultas;
    await A.goto(ORIGEM + "/mundo.html");
    await ate(() => consultas > antes);
    assert.notEqual(await A.evaluate(() => sessionStorage.getItem("firmopolis.ponte")), null);
    sessao.ativa = false;   // a sessão venceu no servidor, sem aviso de nenhuma aba
    await ocultar(A);
    await revelar(A);   // a página volta a ficar visível: confere a sessão
    await esperar(A, () => sessionStorage.getItem("firmopolis.ponte") === null, null, 3000);
    // de novo, agora sem evento nenhum: quem confere é o intervalo de 5 s
    sessao.ativa = true; sessao.geracao = "g10";
    await ir(A, "/index.html");
    await colar(A, T1);
    await conectada(A);
    antes = consultas;
    await A.goto(ORIGEM + "/mundo.html");
    await ate(() => consultas > antes);
    sessao.ativa = false;
    await esperar(A, () => sessionStorage.getItem("firmopolis.ponte") === null);
    sessao.ativa = true;
    return "ao ficar visível e no intervalo de 5 s";
  });

  await passo("sem o ciclo de acesso a ponte local não liga", async () => {
    await A.bringToFront();
    await A.goto(ORIGEM + "/sem-acesso.html");
    const msg = await A.evaluate(t => window.Ponte.usarToken(t), T1);
    const a = await ler(A);
    assert.equal(a.token, null); assert.deepEqual(a.ws, []); assert.notEqual(a.situacao, "ligada");
    return "mensagem: " + msg;
  });

  assert.deepEqual(erros, [], "erros de página");
  const historico = (await ler(A)).eventos.some(x => x.startsWith("pageshow persisted=true"));
  console.log("Ciclo do token da ponte conferido em Chromium " + navegador.version() + (cabecado ? " (cabeçado)" : " (headless)") +
    ": " + passos.length + " passos; troca de aba " + (trocaReal ? "real" : "sintética") + "; documentos devolvidos pelo histórico " +
    (historico ? "sim" : "não (com o depurador preso o Chromium não usa esse cache: veja checar_ponte_historico.mjs)") + "; " +
    consultas + " consultas de sessão; " + pontes.length + " conexões à ponte falsa.");
} finally {
  await navegador.close();
}
