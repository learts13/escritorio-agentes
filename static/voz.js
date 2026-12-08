// Voz por proximidade (WebRTC): o áudio vai ponto a ponto entre navegadores; o servidor só apresenta um ao outro
// (/api/voz/sinal e /api/voz/sinais, em memória e só no mesmo andar). Aqui fica tudo que é do navegador: microfone,
// pares, volume por distância e quem está falando. Nenhum áudio sai daqui e nenhuma leitura de presença é feita aqui:
// as pessoas vêm do vida.js, o mesmo que o mapa desenha. Tudo que é do navegador passa por window, para o teste
// conseguir um RTCPeerConnection falso.
"use strict";

const Voz = (() => {
  const RAIO = 320, CHEIO = 96, HISTERESE = 64, TEMPO_HISTERESE = 5, MAX_PARES = 8;
  const LEITURA = 400, LEITURA_MAX = 4000;            // ms entre leituras de /api/voz/sinais enquanto há negociação; dobra no 429
  const NEGOCIACAO = 45, ESPERA_FALHA = 30;           // s: uma negociação que não fecha desiste; depois, espera antes de tentar de novo
  const PASSO_ENVIO = 90, JITTER = 100, PRAZO_REENVIO = 45;   // ms entre dois sinais que saem desta aba; ms de jitter; s que um sinal espera na fila
  const CONFIRMAR = 20;                               // s: de quanto em quanto a aba confirma ao servidor que a voz segue ligada
  const FALAR_ACIMA = 150, FALAR_ABAIXO = 400, LIMIAR = 0.02;   // ms acima do limiar para marcar falando; ms abaixo para desmarcar

  let cfg = null;                                     // { disponivel, stun, turn } do /api/config (app.js chama Voz.configurar)
  let estado = "desligado", aviso = "", aba = null, eu = null, mic = null, silencio = false;
  let seq = 0, timer = 0, intervalo = LEITURA, lendo = false, alcance = 0, ultimoPasso = 0, ctx = null, batidaTimer = 0;
  let envioTimer = 0, ultimoEnvio = -1e9;               // a fila de saída: o timer do próximo sinal e o instante (s) em que o último saiu
  let painelAtual = null;   // { falar, mudo, texto }: os elementos do painel de som (app.js) enquanto está aberto
  let ultimaConfirmacao = 0;                          // s: o último instante em que esta aba confirmou a posse da voz ao servidor
  const pares = new Map();     // usuario -> { pc, audio, fonte, analisador, dados, candidatos, negociando, desde, foraDesde, falando, acima, abaixo, volume }
  const espera = new Map();    // usuario -> instante (s) até quando não se tenta de novo
  const fila = [];             // os sinais desta aba a sair: { para, tipo, dados, desde }
  const ouvintes = new Set();

  const agora = () => window.performance.now() / 1000;
  const url = r => (window.Andar && typeof window.Andar.com === "function" ? window.Andar.com(r) : r);
  const ganho = d => Math.max(0, Math.min(1, (RAIO - d) / (RAIO - CHEIO)));
  const lista = () => (window.Vida && typeof window.Vida.pessoas === "function" ? window.Vida.pessoas() : []);
  const pessoaDe = u => lista().find(p => p.usuario === u) || null;
  const precisaLer = () => estado !== "desligado" && [...pares.values()].some(p => p.negociando);
  const despejar = par => { for (const c of par.candidatos.splice(0)) par.pc.addIceCandidate(c).catch(() => {}); };

  // o nonce desta aba: o servidor só deixa desligar a voz quem a ligou
  function novaAba() {
    const b = new Uint8Array(8), c = window.crypto;
    if (c && typeof c.getRandomValues === "function") c.getRandomValues(b);
    else for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
    return [...b].map(v => v.toString(16).padStart(2, "0")).join("");
  }

  // por que não há voz nesta tela (vazio: há)
  function motivo() {
    if (!cfg || cfg.disponivel !== true) return "A voz não está disponível nesta tela.";
    if (!window.isSecureContext) return "A voz precisa de HTTPS (ou localhost).";
    if (!window.RTCPeerConnection) return "Este navegador não tem áudio ponto a ponto.";
    const m = window.navigator && window.navigator.mediaDevices;
    if (!m || typeof m.getUserMedia !== "function") return "Este navegador não tem microfone.";
    return "";
  }
  const disponivel = () => motivo() === "";

  function mudou() {
    pintarPainel();
    for (const fn of [...ouvintes]) { try { fn(); } catch (e) { /* um ouvinte quebrado não derruba a voz */ } }
  }

  // o volume do que chega: o ganho por distância vezes o volume da categoria "voz" do painel de som
  function volume(d) {
    const c = window.Som && window.Som.config;
    if (!c || !c.voz) return 0;
    return ganho(d) * (Number.isFinite(c.vozVolume) ? Math.max(0, Math.min(1, c.vozVolume)) : 0.8);
  }

  // o POST de sinalização, sem fila nem reenvio: resolve true quando o balde do servidor (12 pedidos por segundo, rajada
  // de 24) recusa com 429. É o que desligar() manda aos pares (uma vez só) e o que a fila de saída bombeia
  function postar(para, tipo, dados) {
    return window.fetch(url("api/voz/sinal"), { method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ para, tipo, dados }) })
      .then(r => r.status === 429)
      .catch(() => false);
  }

  // a fila de saída única: os sinais desta aba saem um a cada PASSO_ENVIO ms (mais um jitter de 0 a JITTER ms); o que recebe
  // 429 volta para o fim da fila e o que venceu o prazo de PRAZO_REENVIO s sai em silêncio, em vez de se perder
  function enviar(para, tipo, dados) {
    fila.push({ para, tipo, dados, desde: agora() });
    bombear();
  }

  function bombear() {
    if (envioTimer) return;
    if (estado === "desligado") { fila.length = 0; return; }   // a voz desligou: nada mais sai desta aba
    const t = agora();
    while (fila.length && (t - fila[0].desde >= PRAZO_REENVIO || !pares.has(fila[0].para))) fila.shift();   // venceu o prazo, ou o par já não existe
    if (!fila.length) return;
    const falta = (ultimoEnvio + (PASSO_ENVIO + Math.random() * JITTER) / 1000 - t) * 1000;
    if (falta > 0) { envioTimer = window.setTimeout(() => { envioTimer = 0; bombear(); }, falta); return; }
    const s = fila.shift();
    ultimoEnvio = t;
    postar(s.para, s.tipo, s.dados).then(recusado => { if (recusado && estado !== "desligado") { fila.push(s); bombear(); } });
    bombear();
  }

  function sorvidores() {
    const s = [];
    if (cfg && typeof cfg.stun === "string" && cfg.stun) s.push({ urls: cfg.stun });
    const t = cfg && cfg.turn;
    if (t && Array.isArray(t.urls) && t.urls.length && typeof t.usuario === "string" && typeof t.senha === "string")
      s.push({ urls: t.urls.slice(0, 4), username: t.usuario, credential: t.senha });
    return s;
  }

  // o áudio que chega: um elemento de áudio (volume por distância) e um medidor de nível (quem está falando)
  function ligarAudio(par, fluxo) {
    if (window.Audio) {
      try {
        const a = new window.Audio();
        a.autoplay = true; a.srcObject = fluxo; a.volume = 0; par.audio = a;
        const p = a.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (e) { par.audio = null; }
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      if (!ctx) ctx = new AC();
      const fonte = ctx.createMediaStreamSource(fluxo), an = ctx.createAnalyser();
      an.fftSize = 512; fonte.connect(an);
      par.fonte = fonte; par.analisador = an; par.dados = new Uint8Array(an.fftSize);
    } catch (e) { par.analisador = null; par.dados = null; }   // sem medidor: o áudio segue, sem o balão de quem fala
  }

  function medir(par, dt) {
    if (!par.analisador || !par.dados) return;
    par.analisador.getByteTimeDomainData(par.dados);
    let soma = 0;
    for (const v of par.dados) { const x = (v - 128) / 128; soma += x * x; }
    const ms = dt * 1000;
    if (Math.sqrt(soma / par.dados.length) > LIMIAR) {
      par.acima += ms; par.abaixo = 0;
      if (!par.falando && par.acima >= FALAR_ACIMA) { par.falando = true; mudou(); }
    } else {
      par.abaixo += ms; par.acima = 0;
      if (par.falando && par.abaixo >= FALAR_ABAIXO) { par.falando = false; mudou(); }
    }
  }

  function fecharPar(u) {
    const par = pares.get(u);
    if (!par) return;
    pares.delete(u);
    try { par.pc.onicecandidate = par.pc.ontrack = par.pc.onconnectionstatechange = null; par.pc.close(); } catch (e) { /* já fechada */ }
    if (par.audio) { try { par.audio.pause(); par.audio.srcObject = null; } catch (e) { /* ok */ } }
    if (par.fonte) { try { par.fonte.disconnect(); } catch (e) { /* ok */ } }
  }

  function falhou(u) {
    const p = pessoaDe(u);
    fecharPar(u);
    espera.set(u, agora() + ESPERA_FALHA);
    aviso = "Não deu para conectar com " + (p && p.nome ? p.nome : "essa pessoa") + ".";
    mudou();
  }

  // um par novo: eu abro a oferta (o meu id é o menor) ou espero a oferta do outro
  function abrirPar(u, euAbro) {
    if (!mic || !window.RTCPeerConnection) return null;
    let pc;
    try { pc = new window.RTCPeerConnection({ iceServers: sorvidores() }); } catch (e) { return null; }
    const par = { pc, audio: null, fonte: null, analisador: null, dados: null, candidatos: [], negociando: true, desde: agora(),
      foraDesde: 0, falando: false, acima: 0, abaixo: 0, volume: 0 };
    pares.set(u, par);
    pc.onicecandidate = ev => { if (ev && ev.candidate) enviar(u, "candidato", { candidato: JSON.stringify(ev.candidate) }); };
    pc.ontrack = ev => { if (ev && ev.track) ligarAudio(par, ev.streams && ev.streams[0] ? ev.streams[0] : new window.MediaStream([ev.track])); };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === "connected") { par.negociando = false; aviso = ""; mudou(); }
      else if (st === "failed" || st === "closed") falhou(u);
    };
    for (const t of mic.getAudioTracks()) pc.addTrack(t, mic);
    if (euAbro) {
      pc.createOffer().then(o => pc.setLocalDescription(o))
        .then(() => { if (pares.get(u) === par && pc.localDescription) enviar(u, "oferta", { sdp: pc.localDescription.sdp }); })
        .catch(() => { if (pares.get(u) === par) falhou(u); });
    }
    return par;
  }

  function receberSinal(s) {
    if (!s || typeof s.de !== "string" || !s.de || s.de === eu || !s.dados || typeof s.dados !== "object") return;
    if (s.tipo === "oferta" && eu && s.de > eu) return;   // quem tem o id menor é que abre a oferta: esta não é para mim
    if (s.tipo === "desligar") { if (pares.has(s.de)) { fecharPar(s.de); mudou(); } return; }
    let par = pares.get(s.de);
    if (!par) {
      if (s.tipo !== "oferta" || estado === "desligado" || !mic) return;
      const p = pessoaDe(s.de), euP = lista().find(q => q.eu);
      if (!p || !p.voz || !euP || Math.hypot(p.x - euP.x, p.y - euP.y) > RAIO + HISTERESE) return;   // a oferta só vale de quem está na malha
      if (pares.size >= MAX_PARES) return;   // o teto das 8 mais próximas vale para quem recebe a oferta também
      par = abrirPar(s.de, false);
      if (!par) return;
    }
    const pc = par.pc;
    if (s.tipo === "oferta") {
      if (typeof s.dados.sdp !== "string" || pc.signalingState !== "stable") return;
      pc.setRemoteDescription({ type: "offer", sdp: s.dados.sdp }).then(() => { despejar(par); return pc.createAnswer(); })
        .then(a => pc.setLocalDescription(a))
        .then(() => { if (pares.get(s.de) === par && pc.localDescription) enviar(s.de, "resposta", { sdp: pc.localDescription.sdp }); })
        .catch(() => { if (pares.get(s.de) === par) falhou(s.de); });
    } else if (s.tipo === "resposta") {
      if (typeof s.dados.sdp !== "string" || pc.signalingState !== "have-local-offer") return;
      pc.setRemoteDescription({ type: "answer", sdp: s.dados.sdp }).then(() => despejar(par)).catch(() => { if (pares.get(s.de) === par) falhou(s.de); });
    } else if (s.tipo === "candidato" && typeof s.dados.candidato === "string") {
      let c = null;
      try { c = JSON.parse(s.dados.candidato); } catch (e) { c = null; }
      if (!c || typeof c.candidate !== "string") return;
      const ice = window.RTCIceCandidate ? new window.RTCIceCandidate(c) : c;
      if (pc.remoteDescription) pc.addIceCandidate(ice).catch(() => {}); else par.candidatos.push(ice);
    }
  }

  function agendar() {
    if (!timer && !lendo && precisaLer()) timer = window.setTimeout(ler, intervalo);
  }

  // lê /api/voz/sinais só enquanto há negociação pendente; 429 ou falha: dobra o intervalo até 4 s
  function ler() {
    timer = 0;
    if (estado === "desligado" || lendo) return;
    lendo = true;
    window.fetch(url("api/voz/sinais?desde=" + seq), { cache: "no-store", credentials: "same-origin" })
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(d => {
        if (d && Number.isInteger(d.seq) && Array.isArray(d.sinais)) { seq = d.seq; for (const s of d.sinais) receberSinal(s); }
        intervalo = LEITURA;
      })
      .catch(() => { intervalo = Math.min(LEITURA_MAX, intervalo * 2); })
      .finally(() => { lendo = false; agendar(); });
  }

  // quantas pessoas com a voz ligada estão dentro do raio (o contador do painel)
  function noAlcance() {
    const l = lista(), euP = l.find(p => p.eu);
    if (!euP) return 0;
    let n = 0;
    for (const p of l) if (!p.eu && p.voz && Math.hypot(p.x - euP.x, p.y - euP.y) <= RAIO) n++;
    return n;
  }

  // quem entra na malha e quem sai. Entra quem está dentro do RAIO com a voz ligada, entre os MAX_PARES mais próximos.
  // Quem já está conectado fica enquanto estiver a até RAIO + HISTERESE; além disso, por TEMPO_HISTERESE segundos, sai.
  function gerir(euP, t) {
    const perto = [], todos = new Map();
    for (const p of lista()) {
      if (p.eu || typeof p.usuario !== "string") continue;
      const d = Math.hypot(p.x - euP.x, p.y - euP.y);
      todos.set(p.usuario, { p, d });
      if (p.voz && d <= RAIO) perto.push([d, p.usuario]);
    }
    perto.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));   // desempate pelo id: a mesma ordem nos dois lados
    if (espera.size > 64) for (const [u, ate] of espera) if (ate <= t) espera.delete(u);
    for (const [u, par] of [...pares]) {
      const q = todos.get(u);
      if (!q || !q.p.voz) { fecharPar(u); continue; }                       // sumiu do andar ou desligou a voz
      if (q.d > RAIO + HISTERESE) {
        if (par.foraDesde === 0) par.foraDesde = t;
        else if (t - par.foraDesde >= TEMPO_HISTERESE) { fecharPar(u); continue; }
      } else par.foraDesde = 0;
      if (par.negociando && t - par.desde > NEGOCIACAO) falhou(u);          // a oferta ou a resposta nunca veio
    }
    if (pares.size > MAX_PARES) {                                           // o teto da malha: sai o mais longe
      const longe = [...pares.keys()].sort((a, b) => todos.get(b).d - todos.get(a).d || (a < b ? -1 : 1));
      for (const u of longe.slice(0, pares.size - MAX_PARES)) fecharPar(u);
    }
    for (const [, u] of perto) {
      if (pares.size >= MAX_PARES) break;
      if (pares.has(u) || (espera.get(u) || 0) > t || !eu) continue;
      if (abrirPar(u, eu < u)) agendar();
    }
  }

  // a posse da voz vence no servidor se a aba ficar 60 s sem confirmar (presenca.VOZ_VIDA): com a aba escondida, quem
  // confirma é a batida, reenviando a presença com voz a cada CONFIRMAR segundos
  function confirmar() {
    if (estado !== "falando" && estado !== "mudo") return;
    if (agora() - ultimaConfirmacao < CONFIRMAR) return;
    ultimaConfirmacao = agora();
    if (window.Vida && typeof window.Vida.voz === "function") window.Vida.voz(true, aba);
  }

  // a aba escondida não tem requestAnimationFrame: um intervalo de 1 s mantém a malha viva (quem entra no raio, a histerese e o
  // volume) e confirma a posse da voz; com quadros vindo, não faz nada
  function batida() {
    if (estado !== "falando" && estado !== "mudo") return;
    if (agora() - ultimoPasso < 1) return;
    passo();
    confirmar();
  }

  // a cada quadro (app.js): o volume por distância, quem está falando e quem entra ou sai da malha
  function passo() {
    if (estado !== "falando" && estado !== "mudo") return;
    const t = agora(), dt = Math.min(0.25, Math.max(0, t - ultimoPasso)), l = lista(), euP = l.find(p => p.eu);
    ultimoPasso = t;
    if (!euP) return;
    for (const [u, par] of pares) {
      const p = l.find(q => q.usuario === u);
      if (!p) continue;
      par.volume = volume(Math.hypot(p.x - euP.x, p.y - euP.y));
      if (par.audio) par.audio.volume = par.volume;
      medir(par, dt);
    }
    const n = noAlcance();
    if (n !== alcance) { alcance = n; mudou(); }
    gerir(euP, t);
  }

  async function ligar() {
    if (estado !== "desligado") return false;
    const m = motivo();
    if (m) { aviso = m; mudou(); return false; }
    estado = "conectando"; aviso = ""; ultimoPasso = agora(); mudou();
    let fluxo = null;
    try { fluxo = await window.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { fluxo = null; }
    if (estado !== "conectando") { if (fluxo) for (const t of fluxo.getTracks()) t.stop(); return false; }   // desligou enquanto o navegador perguntava
    if (!fluxo) { estado = "desligado"; aviso = "Não liberou o microfone."; mudou(); return false; }
    mic = fluxo; aba = novaAba(); silencio = false; seq = 0; intervalo = LEITURA; lendo = false; pares.clear(); espera.clear();
    estado = "falando";
    ultimaConfirmacao = agora();
    if (window.Vida && typeof window.Vida.voz === "function") window.Vida.voz(true, aba);   // a presença avisa o andar; 409: outra aba
    mudou();
    batidaTimer = window.setInterval(batida, 1000);
    return true;
  }

  function desligar(por, aoFechar) {
    if (estado === "desligado") return;
    estado = "desligado";
    if (timer) { window.clearTimeout(timer); timer = 0; }
    if (batidaTimer) { window.clearInterval(batidaTimer); batidaTimer = 0; }
    if (envioTimer) { window.clearTimeout(envioTimer); envioTimer = 0; }
    fila.length = 0;                                                                   // o que estava na fila não sai mais
    for (const u of [...pares.keys()]) { postar(u, "desligar", {}); fecharPar(u); }   // avisa cada par uma vez só, sem reenvio
    pares.clear(); espera.clear();
    if (mic) { for (const t of mic.getTracks()) { try { t.stop(); } catch (e) { /* já parada */ } } mic = null; }
    const dona = aba;
    aba = null; silencio = false; alcance = 0;
    if (window.Vida && typeof window.Vida.voz === "function") window.Vida.voz(false, dona, aoFechar);   // só a aba que ligou desliga
    aviso = typeof por === "string" ? por : "";
    mudou();
  }

  function mudo(ativo) {
    if (estado !== "falando" && estado !== "mudo") return;
    silencio = !!ativo;
    if (mic) for (const t of mic.getAudioTracks()) t.enabled = !silencio;
    estado = silencio ? "mudo" : "falando";
    mudou();
  }

  function configurar(c) {
    cfg = c && typeof c === "object" ? c : null;
    if (!disponivel() && estado !== "desligado") desligar(motivo());
    else mudou();
  }

  function aoMudar(fn) {
    if (typeof fn !== "function") return () => {};
    ouvintes.add(fn);
    return () => ouvintes.delete(fn);
  }

  // para a tela e para a checagem (ferramentas/checar_voz.mjs): quem está conectado, o volume e se está falando
  const listaPares = () => [...pares].map(([usuario, par]) => ({ usuario, conectado: par.pc.connectionState === "connected",
    negociando: par.negociando, volume: par.volume, falando: par.falando }));
  const falando = u => { const par = pares.get(u); return !!(par && par.falando); };

  // ---------- o painel de som (app.js chama Voz.painel): o botão Falar, o mudo e o estado por texto ----------
  function textoPainel() {
    if (aviso) return aviso;
    if (estado === "conectando") return "Conectando…";
    if (estado === "desligado") return disponivel() ? "A voz está desligada." : motivo();
    return alcance === 1 ? "1 pessoa por perto." : alcance ? alcance + " pessoas por perto." : "Ninguém por perto com a voz ligada.";
  }
  function pintarPainel() {
    if (!painelAtual) return;
    const ligado = estado !== "desligado", noMudo = estado === "mudo";
    painelAtual.falar.hidden = !disponivel();   // sem HTTPS, sem servidor novo ou sem WebRTC: sem botão, e o texto diz por quê
    painelAtual.falar.textContent = ligado ? "Desligar a voz" : "Falar";
    painelAtual.falar.setAttribute("aria-pressed", ligado ? "true" : "false");
    painelAtual.mudo.textContent = noMudo ? "Tirar o mudo" : "Mudo";
    painelAtual.mudo.setAttribute("aria-pressed", noMudo ? "true" : "false");
    painelAtual.mudo.hidden = !(estado === "falando" || noMudo);
    painelAtual.texto.textContent = textoPainel();
  }
  function painel(el, doc) {
    const botao = (classe, rotulo) => { const b = doc.createElement("button"); b.type = "button"; b.className = classe; b.textContent = rotulo; return b; };
    const btnFalar = botao("botao voz-falar", "Falar"), btnMudo = botao("botao secundario voz-mudo", "Mudo");
    const txt = doc.createElement("p"); txt.className = "voz-estado"; txt.setAttribute("role", "status");
    btnFalar.addEventListener("click", () => { if (estado === "desligado") ligar(); else desligar(); });
    btnMudo.addEventListener("click", () => mudo(estado !== "mudo"));
    el.append(btnFalar, btnMudo, txt);
    painelAtual = { falar: btnFalar, mudo: btnMudo, texto: txt };
    pintarPainel();
  }
  function fecharPainel() { painelAtual = null; }

  window.addEventListener("aovivo", ev => { const d = ev && ev.detail; if (d && typeof d.eu === "string" && d.eu) eu = d.eu; });
  window.addEventListener("minha-sala", ev => { if (ev && ev.detail && ev.detail.sala === null) desligar(); });   // andar, "Aparecer", TV
  window.addEventListener("voz-mudou", ev => { if (ev && ev.detail && ev.detail.ligada === false) desligar("A voz está ligada em outra aba ou aparelho."); });
  window.addEventListener("pagehide", () => desligar(undefined, true));   // a aba fecha: a presença precisa sair com keepalive

  return { configurar, ligar, desligar, mudo, estado: () => estado, aviso: () => aviso, disponivel, motivo, noAlcance, falando,
    aoMudar, passo, pares: listaPares, painel, fecharPainel, ganho, RAIO, CHEIO, HISTERESE, TEMPO_HISTERESE, MAX_PARES };
})();

window.Voz = Voz;
