"use strict";
// Voz por proximidade (static/voz.js): quem entra na malha, a histerese, o ganho por distância, quem abre a oferta, a
// tradução de estado, o 409 da outra aba e o espaçamento no 429 — com um RTCPeerConnection falso.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// um navegador falso: relógio, timers, fetch, microfone e WebRTC sob controle do teste
function ambiente(opcoes = {}) {
  const ouvintes = {}, timers = [], intervalos = [], pedidos = [], pcs = [], audios = [], trilhas = [], presenca = [];
  let relogio = 1000, idTimer = 0, resposta = { status: 200, json: { seq: 0, sinais: [] } }, pessoas = [], nivel = 0;
  let fichas = opcoes.balde ? opcoes.balde[1] : 0, antes = relogio / 1000;   // o balde do servidor, quando opcoes.balde = [taxa, rajada]
  class PC {
    constructor(cfg) { this.cfg = cfg; this.trilhas = []; this.candidatos = []; this.localDescription = null; this.remoteDescription = null;
      this.signalingState = "stable"; this.connectionState = "new"; this.fechada = false; pcs.push(this); }
    addTrack(t) { this.trilhas.push(t); }
    createOffer() { return Promise.resolve({ type: "offer", sdp: "oferta" }); }
    createAnswer() { return Promise.resolve({ type: "answer", sdp: "resposta" }); }
    setLocalDescription(d) { this.localDescription = d; this.signalingState = d.type === "offer" ? "have-local-offer" : "stable"; return Promise.resolve(); }
    setRemoteDescription(d) { this.remoteDescription = d; this.signalingState = "stable"; return Promise.resolve(); }
    addIceCandidate(c) { this.candidatos.push(c); return Promise.resolve(); }
    close() { this.fechada = true; this.connectionState = "closed"; }
    conectar() { this.connectionState = "connected"; if (this.onconnectionstatechange) this.onconnectionstatechange(); }
    receber() { if (this.ontrack) this.ontrack({ track: { id: "remoto" }, streams: [] }); }
  }
  const window = {
    RTCPeerConnection: PC,
    RTCIceCandidate: class { constructor(c) { Object.assign(this, c); } },
    MediaStream: class { constructor(t) { this.trilhas = t; } },
    Audio: class { constructor() { this.volume = 1; this.paused = true; audios.push(this); } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } },
    AudioContext: class {
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, connect() {}, getByteTimeDomainData: d => d.fill(nivel > 0 ? Math.round(128 + nivel * 127) : 128) }; }
    },
    isSecureContext: opcoes.seguro !== false,
    crypto: { getRandomValues: b => { for (let i = 0; i < b.length; i++) b[i] = (i * 37 + 11) % 256; return b; } },
    performance: { now: () => relogio },
    setTimeout: (fn, ms) => { const t = { fn, ms, id: ++idTimer }; timers.push(t); return t.id; },
    clearTimeout: id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval: (fn, ms) => { const t = { fn, ms, id: ++idTimer }; intervalos.push(t); return t.id; },
    clearInterval: id => { const i = intervalos.findIndex(t => t.id === id); if (i >= 0) intervalos.splice(i, 1); },
    addEventListener: (ev, fn) => { (ouvintes[ev] ||= []).push(fn); },
    dispatchEvent: ev => { for (const fn of ouvintes[ev.type] || []) fn(ev); },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    navigator: { mediaDevices: { getUserMedia: () => {
      if (opcoes.negaMicrofone) return Promise.reject(new Error("NotAllowedError"));
      const t = { enabled: true, stopped: false, stop() { this.stopped = true; } };
      trilhas.push(t);
      return Promise.resolve({ getTracks: () => [t], getAudioTracks: () => [t] });
    } } },
    fetch: (u, op) => {
      const metodo = (op && op.method) || "GET";
      let r = resposta;
      if (opcoes.balde && metodo === "POST") {   // o único POST é o de sinalização: gasta uma ficha do balde
        const t = relogio / 1000;
        fichas = Math.min(opcoes.balde[1], fichas + (t - antes) * opcoes.balde[0]);
        antes = t;
        if (fichas < 1) r = { status: 429, json: {} };
        else fichas -= 1;
      }
      pedidos.push({ url: u, metodo, corpo: op && op.body ? JSON.parse(op.body) : null, em: relogio, status: r.status });
      return Promise.resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, json: () => Promise.resolve(r.json) });
    },
    Vida: { pessoas: () => pessoas, voz: (ligada, aba, aoFechar) => presenca.push({ ligada, aba, aoFechar }) },
    Som: { config: { voz: true, vozVolume: 0.8 } },
    Andar: { com: u => u },
  };
  vm.runInNewContext(fs.readFileSync("static/voz.js", "utf8"), { window });
  return {
    Voz: window.Voz, window, pcs, audios, trilhas, pedidos, presenca, timers, intervalos,
    get relogio() { return relogio; }, set relogio(v) { relogio = v; },
    get resposta() { return resposta; }, set resposta(v) { resposta = v; },
    get pessoas() { return pessoas; }, set pessoas(v) { pessoas = v; },
    get nivel() { return nivel; }, set nivel(v) { nivel = v; },
    evento: (type, detail) => window.dispatchEvent(new window.CustomEvent(type, { detail })),
    avancar: () => { const t = timers.shift(); if (t) t.fn(); },   // roda o próximo timer; o relógio avança por fora
    assentar: () => new Promise(r => setImmediate(r)),              // deixa as promessas já resolvidas assentarem
  };
}
const eu = (x, y) => ({ eu: true, x, y });
const em = (x, y, usuario = "bia", voz = true, nome = "Bia") => ({ usuario, nome, x, y, voz });
const LIGADA = { disponivel: true, stun: "stun:stun.l.google.com:19302", turn: null };
const nomes = a => JSON.parse(JSON.stringify(a.Voz.pares().map(p => p.usuario)));   // vem de outro realm (vm)
const posts = (a, tipo) => a.pedidos.filter(p => p.metodo === "POST" && p.corpo.tipo === tipo);
const todosPosts = a => a.pedidos.filter(p => p.metodo === "POST");
// avança o relógio em passos de 50 ms e roda os timers pendentes: a fila de saída só solta um sinal quando o espaçamento venceu
const passar = async (a, ms) => {
  for (let t = 0; t < ms; t += 50) {
    a.relogio += 50;
    for (const tm of [...a.timers]) { const i = a.timers.indexOf(tm); if (i >= 0) { a.timers.splice(i, 1); tm.fn(); } }
    await a.assentar();
  }
};

(async () => {
  // ---- ganho por distância: 1 até 96 px, 0 a partir de 320 px
  {
    const a = ambiente();
    assert.equal(a.Voz.ganho(0), 1);
    assert.equal(a.Voz.ganho(96), 1);
    assert.equal(a.Voz.ganho(208), 0.5);
    assert.equal(a.Voz.ganho(320), 0);
    assert.equal(a.Voz.ganho(900), 0);
  }

  // ---- quando não há voz: sem config (servidor antigo, demonstração, prévia), sem HTTPS, sem navegador com WebRTC
  {
    const a = ambiente();
    assert.equal(a.Voz.estado(), "desligado");
    assert.equal(a.Voz.disponivel(), false);
    assert.match(a.Voz.motivo(), /não está disponível/);
    assert.equal(await a.Voz.ligar(), false, "sem config, ligar não faz nada");
    const b = ambiente({ seguro: false });
    b.Voz.configurar(LIGADA);
    assert.equal(b.Voz.disponivel(), false);
    assert.match(b.Voz.motivo(), /HTTPS/);
    const c = ambiente();
    c.Voz.configurar(LIGADA);
    delete c.window.RTCPeerConnection;
    assert.match(c.Voz.motivo(), /ponto a ponto/);
  }

  // ---- ligar, mudo e desligar: os quatro estados; a presença leva voz e aba; o microfone é solto
  {
    const a = ambiente();
    a.Voz.configurar({ ...LIGADA, turn: { urls: ["turn:turn.exemplo.com:3478"], usuario: "u", senha: "s" } });
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100)];
    const p = a.Voz.ligar();
    assert.equal(a.Voz.estado(), "conectando");
    assert.equal(await p, true);
    assert.equal(a.Voz.estado(), "falando");
    assert.match(a.presenca[0].aba, /^[0-9a-f]{16}$/);
    assert.deepEqual(a.presenca[0], { ligada: true, aba: a.presenca[0].aba, aoFechar: undefined });
    a.Voz.mudo(true);
    assert.equal(a.Voz.estado(), "mudo");
    assert.equal(a.trilhas[0].enabled, false);
    a.Voz.mudo(false);
    assert.equal(a.Voz.estado(), "falando");
    assert.equal(a.trilhas[0].enabled, true);
    a.Voz.desligar();
    assert.equal(a.Voz.estado(), "desligado");
    assert.equal(a.trilhas[0].stopped, true, "o microfone é solto");
    assert.deepEqual(a.presenca[1], { ligada: false, aba: a.presenca[0].aba, aoFechar: undefined }, "a dona desliga com a mesma aba");
  }

  // ---- microfone negado: volta a desligado com um aviso curto
  {
    const a = ambiente({ negaMicrofone: true });
    a.Voz.configurar(LIGADA);
    assert.equal(await a.Voz.ligar(), false);
    assert.equal(a.Voz.estado(), "desligado");
    assert.match(a.Voz.aviso(), /microfone/);
  }

  // ---- só quem tem a voz ligada entra na malha; quem tem o id menor abre a oferta; o maior espera a oferta
  {
    const a = ambiente();
    a.Voz.configurar({ ...LIGADA, turn: { urls: ["turn:turn.exemplo.com:3478"], usuario: "u", senha: "s" } });
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100, "bia", true), em(120, 100, "caio", false)];
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    assert.deepEqual(nomes(a), ["bia"], "caio está perto, mas sem voz");
    const oferta = posts(a, "oferta")[0];
    assert.equal(oferta.corpo.para, "bia");
    assert.equal(oferta.corpo.dados.sdp, "oferta");
    assert.equal(a.pcs[0].cfg.iceServers[0].urls, LIGADA.stun);
    const turn = a.pcs[0].cfg.iceServers[1];   // objeto de outro realm (vm): campo a campo
    assert.equal(turn.username, "u");
    assert.equal(turn.credential, "s");
    assert.deepEqual([...turn.urls], ["turn:turn.exemplo.com:3478"], "com TURN, ele entra nos servidores de rede");
    assert.equal(a.Voz.noAlcance(), 1);
  }
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "carol" });   // "carol" > "bia": quem abre é bia; eu espero a oferta e leio /api/voz/sinais
    a.pessoas = [eu(100, 100), em(150, 100, "bia", true)];
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    assert.equal(posts(a, "oferta").length, 0, "não abro oferta para quem tem id menor");
    assert.equal(a.timers.length, 1);
    assert.equal(a.timers[0].ms, 400);
    a.resposta = { status: 200, json: { seq: 1, sinais: [{ seq: 1, de: "bia", tipo: "oferta", dados: { sdp: "oferta-de-bia" } }] } };
    a.avancar();
    await a.assentar();
    assert.equal(a.pcs[0].remoteDescription.sdp, "oferta-de-bia");
    assert.equal(posts(a, "resposta")[0].corpo.para, "bia");
    assert.equal(posts(a, "resposta")[0].corpo.dados.sdp, "resposta");
    a.resposta = { status: 200, json: { seq: 2, sinais: [{ seq: 2, de: "zeca", tipo: "oferta", dados: { sdp: "x" } }] } };
    a.avancar();
    await a.assentar();
    assert.deepEqual(nomes(a), ["bia"], "a oferta de quem tem id maior não é para mim");
  }

  // ---- as 8 mais próximas: 10 pessoas com voz dentro do raio, 8 pares
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), ...Array.from({ length: 10 }, (_, i) => em(120 + i * 20, 100, "p" + i, true, "P" + i))];
    await a.Voz.ligar();
    a.Voz.passo();
    assert.deepEqual(nomes(a).sort(), ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
    assert.equal(a.Voz.noAlcance(), 10);
  }

  // ---- histerese: entre o raio e o raio + 64 fica; além disso, só sai depois de 5 s
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    const bia = em(150, 100);
    a.pessoas = [eu(100, 100), bia];
    await a.Voz.ligar();
    a.Voz.passo();
    a.pcs[0].conectar();
    bia.x = 450;                         // 350 px: além do raio, dentro da histerese
    a.Voz.passo();
    assert.deepEqual(nomes(a), ["bia"]);
    bia.x = 490;                         // 390 px: além do raio + histerese
    a.Voz.passo();                       // o primeiro quadro além do limite começa a contar
    a.relogio += 4000; a.Voz.passo();
    assert.deepEqual(nomes(a), ["bia"], "4 s além ainda não basta");
    a.relogio += 1500; a.Voz.passo();
    assert.deepEqual(nomes(a), [], "5 s além: desconecta");
    assert.equal(a.pcs[0].fechada, true);
  }

  // ---- aba escondida: sem requestAnimationFrame, um intervalo de 1 s mantém a malha (quem entra no raio, a histerese e o volume)
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100, "bia")];
    await a.Voz.ligar();
    assert.equal(a.intervalos.length, 1, "com a voz ligada, a batida de 1 s está armada");
    a.Voz.passo();
    await a.assentar();
    assert.deepEqual(nomes(a), ["bia"]);
    a.pessoas = [eu(100, 100), em(150, 100, "bia"), em(200, 100, "caio")];   // Caio chegou perto e nenhum quadro vem
    a.intervalos[0].fn();
    assert.deepEqual(nomes(a), ["bia"], "com quadros vindo, a batida não faz nada");
    a.relogio += 1000;
    a.intervalos[0].fn();
    await a.assentar();
    assert.deepEqual(nomes(a), ["bia", "caio"], "sem quadro, a batida abre o par novo");
    a.Voz.desligar();
    assert.equal(a.intervalos.length, 0, "desligar cancela a batida");
  }

  // ---- a posse da voz: com a aba escondida, a batida reenvia a presença com voz a cada 20 s (o servidor solta a posse em 60 s)
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100)];
    await a.Voz.ligar();
    const antes = a.presenca.length;
    a.relogio += 5000; a.intervalos[0].fn();
    assert.equal(a.presenca.length, antes, "5 s depois ainda não confirma");
    a.relogio += 16000; a.intervalos[0].fn();
    assert.equal(a.presenca.length, antes + 1, "21 s depois confirma a posse");
    assert.deepEqual(a.presenca.at(-1), { ligada: true, aba: a.presenca[0].aba, aoFechar: undefined });
  }

  // ---- quem desliga a voz sai na hora; uma negociação que não fecha em 45 s desiste e avisa; 30 s depois, tenta de novo
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "carol" });
    const bia = em(150, 100);
    a.pessoas = [eu(100, 100), bia];
    await a.Voz.ligar();
    a.Voz.passo();
    bia.voz = false;
    a.Voz.passo();
    assert.deepEqual(nomes(a), [], "desligou a voz: sai na hora");
    bia.voz = true;
    a.Voz.passo();
    assert.deepEqual(nomes(a), ["bia"], "ligou de novo: nova tentativa");
    a.relogio += 46000; a.Voz.passo();
    assert.deepEqual(nomes(a), []);
    assert.match(a.Voz.aviso(), /Não deu para conectar com Bia/);
    a.relogio += 31000; a.Voz.passo();
    assert.deepEqual(nomes(a), ["bia"], "30 s depois, tenta de novo");
  }

  // ---- o volume por distância, a categoria do som e quem está falando
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    const bia = em(196, 100);            // 96 px: volume cheio
    a.pessoas = [eu(100, 100), bia];
    await a.Voz.ligar();
    a.Voz.passo();
    a.pcs[0].conectar();
    a.pcs[0].receber();                  // o áudio remoto chegou
    a.Voz.passo();
    assert.equal(a.audios[0].volume, 0.8);
    bia.x = 308;                         // 208 px: metade
    a.Voz.passo();
    assert.equal(a.audios[0].volume, 0.4);
    assert.equal(a.Voz.pares()[0].volume, 0.4);
    bia.x = 420;                         // 320 px: silêncio
    a.Voz.passo();
    assert.equal(a.audios[0].volume, 0);
    a.window.Som.config.voz = false;     // a categoria "voz" do painel de som desligada
    bia.x = 196; a.Voz.passo();
    assert.equal(a.audios[0].volume, 0);
    a.window.Som.config.voz = true;
    // quem fala: 150 ms acima do limiar marca; 400 ms abaixo desmarca
    assert.equal(a.Voz.falando("bia"), false);
    a.nivel = 0.5;
    a.relogio += 100; a.Voz.passo();
    assert.equal(a.Voz.falando("bia"), false, "100 ms ainda não");
    a.relogio += 100; a.Voz.passo();
    assert.equal(a.Voz.falando("bia"), true);
    a.nivel = 0;
    a.relogio += 100; a.Voz.passo();
    assert.equal(a.Voz.falando("bia"), true, "100 ms de silêncio ainda não");
    a.relogio += 100; a.Voz.passo();
    a.relogio += 100; a.Voz.passo();
    assert.equal(a.Voz.falando("bia"), true, "300 ms de silêncio ainda não");
    a.relogio += 101; a.Voz.passo();     // 401 ms: um ms além da fronteira, longe da soma em ponto flutuante
    assert.equal(a.Voz.falando("bia"), false);
  }

  // ---- 429: a leitura espaça (400 → 800 → 1.600 → 3.200 ms, teto de 4 s) e volta ao normal quando dá certo
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "carol" });
    a.pessoas = [eu(100, 100), em(150, 100)];
    await a.Voz.ligar();
    a.Voz.passo();
    a.resposta = { status: 429, json: {} };
    const espacos = [];
    for (let i = 0; i < 5; i++) { a.avancar(); await a.assentar(); espacos.push(a.timers[0].ms); }
    assert.deepEqual(espacos, [800, 1600, 3200, 4000, 4000]);
    a.resposta = { status: 200, json: { seq: 0, sinais: [] } };
    a.avancar(); await a.assentar();
    assert.equal(a.timers[0].ms, 400);
  }

  // ---- o 429 do balde no POST: o sinal volta para o fim da fila e sai de novo depois do espaçamento
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100)];
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    assert.equal(posts(a, "oferta").length, 1);
    a.resposta = { status: 429, json: {} };          // o balde do servidor recusou o POST
    a.pcs[0].onicecandidate({ candidate: { candidate: "c1" } });
    await passar(a, 400);
    const tentados = posts(a, "candidato").length;   // com o passo de 90 ms, 400 ms cabem mais de uma tentativa
    assert.ok(tentados >= 1, "o candidato foi tentado depois do espaçamento");
    a.resposta = { status: 200, json: { seq: 0, sinais: [] } };
    await passar(a, 400);
    assert.ok(posts(a, "candidato").length > tentados, "o 429 devolveu o sinal para a fila e ele saiu de novo");
  }

  // ---- a fila de saída única: com os 8 pares da malha, dois POSTs seguidos nunca saem com menos de PASSO_ENVIO ms
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), ...Array.from({ length: 8 }, (_, i) => em(120 + i * 20, 100, "p" + i, true, "P" + i))];
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    await passar(a, 4000);
    const tempos = todosPosts(a).map(p => p.em);
    assert.equal(tempos.length, 8, "as 8 ofertas saíram");
    for (let i = 1; i < tempos.length; i++)
      assert.ok(tempos[i] - tempos[i - 1] >= 90, `o POST ${i} saiu ${tempos[i] - tempos[i - 1]} ms depois do anterior`);
  }

  // ---- a malha de 8 pares com 27 candidatos cada sai inteira, sem 429, dentro do prazo de 45 s
  {
    const a = ambiente({ balde: [12, 24] });
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), ...Array.from({ length: 8 }, (_, i) => em(120 + i * 20, 100, "p" + i, true, "P" + i))];
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    const t0 = a.relogio;
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 27; j++) a.pcs[i].onicecandidate({ candidate: { candidate: "c" + i + "_" + j } });
    await passar(a, 50000);
    const aceitos = todosPosts(a).filter(p => p.status === 200);
    assert.equal(aceitos.length, 224, `saíram ${aceitos.length} de 224: as 8 ofertas e os 216 candidatos`);
    assert.equal(todosPosts(a).filter(p => p.status === 429).length, 0, "nenhum sinal levou 429 do balde");
    assert.ok(aceitos.at(-1).em - t0 < 45000, `o último sinal saiu ${aceitos.at(-1).em - t0} ms depois do começo`);
  }

  // ---- o orçamento se esgota: com o servidor sempre respondendo 429, depois de PRAZO_REENVIO s nenhum POST novo sai
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100)];
    a.resposta = { status: 429, json: {} };
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    await passar(a, 46000);
    const total = posts(a, "oferta").length;
    assert.ok(total > 1, "enquanto o prazo não vencia, o sinal é reenviado");
    await passar(a, 2000);
    assert.equal(posts(a, "oferta").length, total, "vencido o prazo, nenhum POST novo sai");
    assert.ok(total < 45 * 1000 / 90 + 2, `${total} POSTs em 45 s`);
  }

  // ---- depois de desligar(), nenhum POST de sinalização sai; o aviso ao par sai uma vez só, sem reenvio
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100)];
    a.resposta = { status: 429, json: {} };
    await a.Voz.ligar();
    a.Voz.passo();
    await a.assentar();
    a.pcs[0].onicecandidate({ candidate: { candidate: "c1" } });   // um candidato na fila, recusado pelo balde
    await passar(a, 1000);
    assert.ok(todosPosts(a).length >= 2, "o candidato estava sendo reenviado");
    a.Voz.desligar();
    const depois = todosPosts(a).length;
    await passar(a, 5000);
    assert.equal(todosPosts(a).length, depois, "nenhum POST sai depois de desligar");
    assert.equal(posts(a, "desligar").length, 1, "o aviso ao par saiu uma vez só, mesmo com 429");
  }

  // ---- os gatilhos de encerrar: 409 de outra aba, "minha-sala" nula (andar, "Aparecer", TV), pagehide e config sem voz
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100)];
    await a.Voz.ligar();
    a.Voz.passo();
    a.evento("voz-mudou", { ligada: false, motivo: "outra-aba" });
    assert.equal(a.Voz.estado(), "desligado");
    assert.match(a.Voz.aviso(), /outra aba/);
    assert.equal(a.trilhas[0].stopped, true);
    assert.deepEqual(a.presenca[1], { ligada: false, aba: a.presenca[0].aba, aoFechar: undefined }, "a perdedora sai com a aba dela, sem apagar a voz da dona");
    assert.equal(posts(a, "desligar")[0].corpo.para, "bia", "avisa o par que saiu");
    assert.equal(a.pcs[0].fechada, true);
  }
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    await a.Voz.ligar();
    a.evento("minha-sala", { sala: null, nome: null, andar: "principal", seq: 3 });
    assert.equal(a.Voz.estado(), "desligado");
    const b = ambiente();
    b.Voz.configurar(LIGADA);
    await b.Voz.ligar();
    b.evento("pagehide", {});
    assert.equal(b.Voz.estado(), "desligado");
    assert.equal(b.presenca.at(-1).aoFechar, true, "no pagehide a presença sai com keepalive");
    const c = ambiente();
    c.Voz.configurar(LIGADA);
    await c.Voz.ligar();
    c.Voz.configurar({ disponivel: false, stun: "", turn: null });   // demonstração, prévia ou servidor antigo
    assert.equal(c.Voz.estado(), "desligado");
  }

  // ---- quem recebe "desligar" fecha o par; o candidato que chega junto da oferta entra depois dela
  {
    const a = ambiente();
    a.Voz.configurar(LIGADA);
    a.evento("aovivo", { eu: "carol" });
    a.pessoas = [eu(100, 100), em(150, 100)];
    await a.Voz.ligar();
    a.Voz.passo();
    a.resposta = { status: 200, json: { seq: 2, sinais: [
      { seq: 1, de: "bia", tipo: "oferta", dados: { sdp: "oferta-de-bia" } },
      { seq: 2, de: "bia", tipo: "candidato", dados: { candidato: JSON.stringify({ candidate: "c1", sdpMid: "0" }) } }] } };
    a.avancar();
    await a.assentar();
    assert.equal(a.pcs[0].candidatos.length, 1, "o candidato que chegou junto da oferta entra depois dela");
    a.resposta = { status: 200, json: { seq: 3, sinais: [{ seq: 3, de: "bia", tipo: "desligar", dados: {} }] } };
    a.avancar();
    await a.assentar();
    assert.deepEqual(nomes(a), [], "o desligar fecha o par");
  }

  // ---- aoMudar: avisa a cada mudança e devolve a função de sair
  {
    const a = ambiente();
    let n = 0;
    const sair = a.Voz.aoMudar(() => n++);
    a.Voz.configurar(LIGADA);
    await a.Voz.ligar();
    assert.equal(n, 3, "config, conectando e falando");
    const antes = n;
    sair();
    a.Voz.desligar();
    assert.equal(n, antes, "depois de sair, não avisa mais");
  }

  // ---- o painel de som: o rótulo e o aria-pressed do Falar e do mudo, o estado por texto e o contador
  {
    const a = ambiente();
    const doc = { createElement: tag => ({ tag, type: "", className: "", textContent: "", hidden: false, attrs: {}, filhos: [], fn: {},
      setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(ev, f) { this.fn[ev] = f; }, append(...f) { this.filhos.push(...f); } }) };
    const el = doc.createElement("div");
    a.Voz.painel(el, doc);   // ainda sem config (servidor antigo, demonstração, prévia): o botão não aparece e o painel diz por quê
    const [falar, mudo, txt] = el.filhos;
    assert.equal(falar.hidden, true);
    assert.match(txt.textContent, /não está disponível/);
    a.Voz.configurar(LIGADA);   // mudou() pinta o painel: o botão aparece
    assert.equal(falar.hidden, false);
    assert.equal(falar.textContent, "Falar");
    assert.equal(falar.attrs["aria-pressed"], "false");
    assert.equal(mudo.hidden, true, "sem a voz ligada, não há mudo");
    assert.equal(txt.attrs.role, "status");
    assert.match(txt.textContent, /desligada/);
    a.evento("aovivo", { eu: "ana" });
    a.pessoas = [eu(100, 100), em(150, 100), em(200, 100, "caio")];
    falar.fn.click();
    await a.assentar();
    assert.equal(a.Voz.estado(), "falando");
    assert.equal(falar.textContent, "Desligar a voz");
    assert.equal(falar.attrs["aria-pressed"], "true");
    assert.equal(mudo.hidden, false);
    a.Voz.passo();
    assert.equal(txt.textContent, "2 pessoas por perto.");
    mudo.fn.click();
    assert.equal(a.Voz.estado(), "mudo");
    assert.equal(mudo.textContent, "Tirar o mudo");
    assert.equal(mudo.attrs["aria-pressed"], "true");
    assert.equal(falar.textContent, "Desligar a voz");
    mudo.fn.click();
    assert.equal(a.Voz.estado(), "falando");
    assert.equal(mudo.textContent, "Mudo");
    falar.fn.click();
    assert.equal(a.Voz.estado(), "desligado");
    assert.equal(falar.textContent, "Falar");
    assert.equal(falar.attrs["aria-pressed"], "false");
    assert.equal(txt.textContent, "A voz está desligada.");
    a.window.isSecureContext = false;   // sem HTTPS: o botão some e o painel explica
    a.Voz.configurar(LIGADA);
    assert.equal(falar.hidden, true);
    assert.match(txt.textContent, /HTTPS/);
    a.window.isSecureContext = true;
    delete a.window.RTCPeerConnection;   // navegador sem áudio ponto a ponto: idem
    a.Voz.configurar(LIGADA);
    assert.equal(falar.hidden, true);
    assert.match(txt.textContent, /ponto a ponto/);
    a.Voz.fecharPainel();
    a.Voz.configurar(LIGADA);   // mudou() sem painel: nada quebra
  }

  // ---- a voz no som.js: a categoria e o volume próprios, lembrados neste navegador; quem já tinha ajuste salvo ganha o padrão
  {
    const carregarSom = guardado => {
      const localStorage = { getItem: k => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); } };
      const contexto = { localStorage, addEventListener() {}, window: {} };
      vm.runInNewContext(fs.readFileSync("static/som.js", "utf8"), contexto);
      return contexto.window.Som;
    };
    const guarda = {};
    const Som = carregarSom(guarda);
    assert.equal(Som.config.voz, true);
    assert.equal(Som.config.vozVolume, 0.8);
    Som.ajustar({ voz: false, vozVolume: 0.3 });
    assert.equal(Som.config.voz, false);
    assert.equal(Som.config.vozVolume, 0.3);
    const salvo = JSON.parse(guarda["escritorio.som2"]);
    assert.equal(salvo.voz, false);
    assert.equal(salvo.vozVolume, 0.3, "o ajuste da voz fica lembrado neste navegador");
    const antigo = carregarSom({ "escritorio.som2": '{"ligado":true,"volume":0.4}' });
    assert.equal(antigo.config.voz, true);
    assert.equal(antigo.config.vozVolume, 0.8);
    assert.equal(antigo.config.volume, 0.4, "o que já estava salvo continua");
  }
  // ---- os encaixes da voz no app.js: a categoria do painel de som, o painel da voz e a configuração (asserções de fonte)
  {
    const app = fs.readFileSync("static/app.js", "utf8");
    for (const trecho of ['["voz", "Voz das pessoas"]', "Voz.painel(p, document)", "Voz.fecharPainel()", "Voz.configurar(config.voz)", "Voz.configurar(c.voz)"]) assert.ok(app.includes(trecho), trecho);
  }
  // ---- a tela (app.js): o balão de quem fala, o texto "falando" na lista e o passo da voz no laço. O app.js não roda solto
  // num vm; estas asserções prendem cada chamada ao corpo da sua função (um literal solto ou comentado não passa). A prova
  // de ponta a ponta é a ferramentas/checar_voz.py (Task 8).
  {
    const app = fs.readFileSync("static/app.js", "utf8");
    const semComentario = s => s.replace(/\/\/[^\n]*/g, "");
    const corpo = nome => {   // da declaração até a chave que fecha a função de topo
      const i = app.indexOf("function " + nome + "("), fim = app.indexOf("\n}\n", i);
      assert.ok(i >= 0 && fim > i, "corpo de " + nome);
      return semComentario(app.slice(i, fim + 2));
    };
    const gente = corpo("desenharGente"), balao = corpo("balaoVoz"), quemFala = corpo("falandoDe"), equipe = corpo("desenharEquipe"), laco = corpo("quadro");
    assert.ok(gente.includes("balaoVoz(p, t);"), "o balão é desenhado dentro de desenharGente");
    assert.ok(balao.includes("p.eu ? Voz.estado() !== \"falando\" : !Voz.falando(p.usuario)"), "o balão só aparece para quem está transmitindo");
    assert.ok(balao.includes("menosMovimento.matches ? 0 : Math.floor(t / 170) % 3"), "com reduzir movimento o balão fica parado");
    assert.ok(quemFala.includes("x.ref === p.chave") && quemFala.includes("Voz.estado() === \"falando\"") && quemFala.includes("Voz.falando(q.usuario)"),
      "falandoDe cruza a lista do andar com quem está transmitindo");
    assert.ok(equipe.includes("lista.map(falandoDe)"), "quem fala entra na assinatura da lista");
    assert.ok(equipe.includes("falandoDe(p) && \"falando\""), "o texto falando entra no item da lista");
    const entre = semComentario(app.slice(app.indexOf("function falandoDe("), app.indexOf("function desenharEquipe(")));
    assert.ok(entre.includes("Voz.aoMudar(() => { equipeAssinatura = \"\"; desenharEquipe(); })"), "a lista se redesenha quando alguém começa ou para de falar");
    const passo = laco.indexOf("if (window.Voz) Voz.passo();"), poupado = laco.indexOf("return");
    assert.ok(passo >= 0, "o passo da voz roda em todo quadro");
    assert.ok(poupado < 0 || passo < poupado, "o passo da voz roda antes de o quadro ser poupado pelo modo econômico");
  }

  console.log("voz.js: todos os testes passaram.");
})().catch(e => { console.error(e); process.exit(1); });
