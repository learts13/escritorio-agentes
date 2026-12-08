// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Duas contas fictícias em dois Chromes com microfone falso: a voz conecta, o áudio chega, o volume cai ao afastar e
// desligar solta o microfone. Iniciado por checar_voz.py; sozinho: node ferramentas/checar_voz.mjs <base> <senha> [captura.png]
import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {tmpdir} from 'node:os';
const [base, senha, captura] = process.argv.slice(2);
const aguarde = ms => new Promise(r => setTimeout(r, ms));
const perfis = [], conexoes = [], processos = [];
const erro = m => { throw new Error(m); };

// o microfone falso do Chrome apita ~50 ms a cada 200 ms, e "falando" só marca com 150 ms contínuos acima do limiar:
// a checagem gera um tom contínuo de 440 Hz e o entrega ao Chrome no lugar do apito
function tomFalso() {
  const taxa = 44100, n = taxa * 20, dados = Buffer.alloc(44 + n * 2);
  dados.write('RIFF', 0); dados.writeUInt32LE(36 + n * 2, 4); dados.write('WAVEfmt ', 8);
  dados.writeUInt32LE(16, 16); dados.writeUInt16LE(1, 20); dados.writeUInt16LE(1, 22);
  dados.writeUInt32LE(taxa, 24); dados.writeUInt32LE(taxa * 2, 28); dados.writeUInt16LE(2, 32); dados.writeUInt16LE(16, 34);
  dados.write('data', 36); dados.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) dados.writeInt16LE(Math.round(20000 * Math.sin(2 * Math.PI * 440 * i / taxa)), 44 + i * 2);
  const pasta = mkdtempSync(join(tmpdir(), 'escritorio-voz-tom-'));
  writeFileSync(join(pasta, 'tom.wav'), dados);
  return pasta;
}
const pastaTom = tomFalso();

// no navegador: o escritório carregado, o meu boneco parado e o outro no andar
const PRONTO = '!!document.getElementById("som") && !!window.Voz && Voz.disponivel() && !!window.Vida && Vida.pessoas().some(p => p.eu) && Vida.pessoas().some(p => !p.eu)';
const PARADO = '(() => { const eu = Vida.pessoas().find(p => p.eu); return !!eu && eu.rota.length === 0; })()';
const ESTADO = '(() => { const l = Vida.pessoas(), eu = l.find(p => p.eu), o = l.find(p => !p.eu), par = Voz.pares()[0] || null, au = (window.__audios || [])[0]; return {d: o ? Math.hypot(o.x - eu.x, o.y - eu.y) : -1, pares: Voz.pares().length, volume: par ? par.volume : -1, audio: au ? au.volume : -1, estado: Voz.estado()}; })()';
const MEIO = [[208, 0], [-208, 0], [0, 208], [0, -208], [150, 150], [-150, 150], [150, -150], [-150, -150]];
const LONGE = [[420, 0], [-420, 0], [0, 420], [0, -420], [300, 300], [-300, 300], [300, -300], [-300, -300], [440, 120], [-440, 120], [440, -120], [-440, -120], [120, 440], [-120, 440], [120, -440], [-120, -440]];

async function abrirChrome() {
  const perfil = mkdtempSync(join(tmpdir(), 'escritorio-voz-'));
  perfis.push(perfil);
  const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0',
    '--user-data-dir=' + perfil, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + join(pastaTom, 'tom.wav'), '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,800', 'about:blank'], {stdio: 'ignore'});
  processos.push(chrome);
  let porta;
  for (let i = 0; i < 100 && !porta; i++) {
    await aguarde(100);
    try { porta = readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {}
  }
  if (!porta) erro('Navegador não iniciou');
  return porta;
}
async function novaAba(porta, caminho, pronta) {
  const alvo = await (await fetch('http://127.0.0.1:' + porta + '/json/new?about:blank', {method: 'PUT'})).json();
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((ok, ruim) => { ws.addEventListener('open', ok, {once: true}); ws.addEventListener('error', ruim, {once: true}); });
  conexoes.push(ws);
  let id = 0; const pendentes = new Map();
  ws.addEventListener('message', ev => { const msg = JSON.parse(ev.data); const p = pendentes.get(msg.id); if (!p) return; pendentes.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pendentes.set(n, {resolve, reject}); ws.send(JSON.stringify({id: n, method, params})); });
  async function avaliar(expression) { const r = await cdp('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}); if (r.exceptionDetails) erro('Falha em JavaScript da página: ' + JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; }
  await cdp('Page.enable'); await cdp('Runtime.enable');
  // antes de qualquer script da página: o que a CSP bloquear e o microfone que a página pegar
  await cdp('Page.addScriptToEvaluateOnNewDocument', {source: [
    'window.__csp = []; window.__mic = null;',
    'addEventListener("securitypolicyviolation", ev => window.__csp.push(ev.violatedDirective + " " + ev.blockedURI));',
    'if (navigator.mediaDevices) { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);',
    '  navigator.mediaDevices.getUserMedia = async c => { window.__mic = await g(c); return window.__mic; }; }',
    'if (window.Audio) { const A = window.Audio; window.Audio = function () { const a = new A(); (window.__audios = window.__audios || []).push(a); return a; }; }'].join('\n')});
  await cdp('Page.navigate', {url: base + caminho});
  for (let i = 0; i < 150; i++) { await aguarde(100); try { if (await avaliar(pronta)) return {avaliar, cdp}; } catch {} }
  erro('A página não ficou pronta: ' + caminho);
}
// clique de verdade (o microfone só é pedido depois de um gesto)
async function clicar(aba, seletor) {
  const p = await aba.avaliar('(() => { const e = document.querySelector(' + JSON.stringify(seletor) + '); if (!e) return null; e.scrollIntoView({block: "center"}); const r = e.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()');
  if (!p) erro('Não achei ' + seletor);
  for (const type of ['mousePressed', 'mouseReleased']) await aba.cdp('Input.dispatchMouseEvent', {type, x: p.x, y: p.y, button: 'left', clickCount: 1});
}
async function ate(aba, condicao, ms = 30000) {
  for (let i = 0; i < ms / 100; i++) { try { if (await aba.avaliar(condicao)) return true; } catch {} await aguarde(100); }
  return false;
}
async function salvar(aba, arquivo) { const {data} = await aba.cdp('Page.captureScreenshot', {format: 'png'}); writeFileSync(arquivo, Buffer.from(data, 'base64')); }
// anda até um ponto a (dx, dy) do outro boneco, medindo a distância e o volume da voz a cada 100 ms; null: sem caminho ou não chegou
async function andar(aba, dx, dy) {
  if (!await aba.avaliar('(() => { const o = Vida.pessoas().find(p => !p.eu); return Vida.irAte(mundo, {x: o.x + ' + dx + ', y: o.y + ' + dy + '}); })()')) return null;
  const amostras = [];
  let fechou = 0;   // quando o par fechou, se fechou durante a caminhada (ms desde a época)
  for (let i = 0; i < 900; i++) {
    await aguarde(100);
    const e = await aba.avaliar(ESTADO);
    if (e.pares) amostras.push([e.d, e.volume, e.audio, Date.now()]);
    else if (!fechou) fechou = Date.now();
    if (await aba.avaliar(PARADO)) return {d: e.d, amostras, fechou};
  }
  return null;
}
async function conferirCsp(abas) {
  for (const aba of abas) { const csp = await aba.avaliar('window.__csp'); if (csp.length) erro('A CSP bloqueou algo: ' + csp.join('; ')); }
}

let codigo = 0;
try {
  const [p1, p2] = [await abrirChrome(), await abrirChrome()];
  const a = await novaAba(p1, '/entrar', '!!document.getElementById("enviar")');
  const b = await novaAba(p2, '/entrar', '!!document.getElementById("enviar")');
  for (const [aba, u] of [[a, 'ana'], [b, 'bia']]) {
    await aba.avaliar('document.getElementById("usuario").value = ' + JSON.stringify(u) + '; document.getElementById("senha").value = ' + JSON.stringify(senha) + ';');
    await clicar(aba, '#enviar');
  }
  for (const aba of [a, b]) if (!await ate(aba, PRONTO, 60000)) erro('O escritório não carregou');
  for (const aba of [a, b]) if (!await ate(aba, PARADO, 60000)) erro('O boneco não chegou à recepção');
  console.log('As duas contas entraram e os bonecos chegaram à recepção.');

  // Bia vai até Ana: lado a lado (os dois nascem em pontos sorteados da recepção, às vezes a mais de 320 px um do outro)
  if (!await b.avaliar('(() => { const ana = Vida.pessoas().find(p => p.usuario === "ana"); return !!ana && Vida.irAtePessoa(mundo, ana.ref); })()')) erro('Bia não achou caminho até Ana');
  await aguarde(300);
  if (!await ate(b, PARADO, 60000)) erro('Bia não chegou perto de Ana');
  let perto = (await b.avaliar(ESTADO)).d;
  for (const [dx, dy] of [[40, 0], [-40, 0], [0, 40], [0, -40], [28, 28], [-28, 28], [28, -28], [-28, -28]]) {   // o ponto livre ao lado dela pode ficar longe
    if (perto <= 96) break;
    const r = await andar(b, dx, dy);
    if (r) perto = r.d;
  }
  if (perto > 96) erro('Bia não ficou perto de Ana: ' + Math.round(perto) + ' px');

  // Falar: o microfone só é pedido depois do clique
  for (const aba of [a, b]) {
    if (await aba.avaliar('document.getElementById("painel-som").hidden')) await clicar(aba, '#som');
    await clicar(aba, '#painel-som .voz-falar');
  }
  for (const aba of [a, b]) if (!await ate(aba, 'Voz.estado() === "falando"', 15000)) erro('A voz não ligou: ' + JSON.stringify(await aba.avaliar('({estado: Voz.estado(), aviso: Voz.aviso()})')));
  for (const aba of [a, b]) if (!await ate(aba, 'Voz.pares().some(p => p.conectado)', 30000)) erro('A voz não conectou: ' + JSON.stringify(await aba.avaliar('({aviso: Voz.aviso(), pares: Voz.pares(), alcance: Voz.noAlcance()})')));
  await conferirCsp([a, b]);
  console.log('As duas vozes ligaram e o áudio ponto a ponto conectou.');

  // o áudio chega: o microfone falso apita, o medidor marca e a lista de Bia mostra "falando" para Ana (texto, não só cor)
  const falandoNaLista = nome => '(() => { const li = [...document.querySelectorAll("#equipe-lista li")].find(l => { const n = l.querySelector(".equipe-nome"); return !!n && n.textContent === ' + JSON.stringify(nome) + '; }); return !!li && li.querySelector(".equipe-onde").textContent.includes("falando"); })()';
  if (await b.avaliar('document.getElementById("equipe").hidden')) await clicar(b, '#olhando-txt');
  // sob carga (a suíte inteira na mesma máquina) o áudio do microfone falso pode demorar a entrar: uma janela de espera, e
  // depois outra, com o estado do par no diagnóstico. A asserção não afrouxa: se o áudio não chegar, a checagem falha.
  if (!await ate(b, falandoNaLista('Ana'), 20000)) {
    const par = await b.avaliar('Voz.pares()[0] || null');
    if (!par || !par.conectado) erro('O áudio de Ana não chegou em Bia: o par não está conectado');
    if (!await ate(b, falandoNaLista('Ana'), 20000)) erro('O áudio de Ana não chegou em Bia: a lista não mostra "falando"');
  }
  console.log('O áudio chega: a lista de Bia mostra "falando" para Ana.');

  // afastar: o volume acompanha a distância em todas as amostras
  const vozVolume = await b.avaliar('Som.config.vozVolume');
  let meio = null;
  for (const [dx, dy] of MEIO) { meio = await andar(b, dx, dy); if (meio && meio.d >= 130 && meio.d <= 300) break; meio = null; }
  if (!meio) erro('Não achei um ponto a meia distância');
  for (const [d, v, au] of meio.amostras) {
    const esperado = Math.max(0, Math.min(1, (320 - d) / (320 - 96))) * vozVolume;
    if (Math.abs(v - esperado) > 0.02) erro('Volume fora do esperado a ' + Math.round(d) + ' px: ' + v + ' (esperado ' + esperado + ')');
    if (Math.abs(au - esperado) > 0.02) erro('Volume aplicado fora do esperado a ' + Math.round(d) + ' px: ' + au + ' (esperado ' + esperado + ')');
  }
  if (!meio.amostras.some(([, v]) => v > 0 && v < vozVolume)) erro('O volume não caiu ao afastar');
  if (!meio.amostras.some(([, , au]) => au > 0 && au < vozVolume)) erro('O volume aplicado não caiu ao afastar');
  console.log('Ao afastar, o volume caiu com a distância (' + meio.amostras.length + ' amostras; a ' + Math.round(meio.d) + ' px, ' + meio.amostras.at(-1)[2].toFixed(2) + ').');

  // além do raio: 5 s depois o par fecha, e a voz segue ligada
  let longe = null;
  for (const [dx, dy] of LONGE) { longe = await andar(b, dx, dy); if (longe && longe.d >= 385) break; longe = null; }
  if (!longe) erro('Não achei um ponto além do raio');
  const faixa = longe.amostras.filter(([d]) => d > 300 && d < 384), cruzou = longe.amostras.find(([d]) => d > 384);
  if (!faixa.length) erro('O par fechou antes da faixa de histerese (entre 300 e 384 px)');
  if (!cruzou) erro('O par fechou antes de a distância passar de 384 px');
  if (!longe.fechou) {   // a Bia parou antes de o par fechar: espera o fechamento nesta aba, que é quem mede a histerese
    if (!await ate(b, 'Voz.pares().length === 0', 15000)) erro('O par não fechou além do raio: ' + JSON.stringify(await b.avaliar(ESTADO)));
    longe.fechou = Date.now();
  }
  const espera = longe.fechou - cruzou[3];
  if (espera < 4500 || espera > 7000) erro('O par não fechou cerca de 5 s depois de sair do raio: ' + (espera / 1000).toFixed(1) + ' s');
  for (const aba of [a, b]) if (!await ate(aba, 'Voz.pares().length === 0 && Voz.estado() === "falando"', 15000)) erro('O par não fechou além do raio: ' + JSON.stringify(await aba.avaliar(ESTADO)));
  console.log('Além do raio, o par fechou depois de ' + (espera / 1000).toFixed(1) + ' s e a voz segue ligada.');

  // Desligar a voz: solta o microfone
  for (const aba of [a, b]) {
    if (await aba.avaliar('document.getElementById("painel-som").hidden')) await clicar(aba, '#som');
    await clicar(aba, '#painel-som .voz-falar');
  }
  for (const aba of [a, b]) if (!await ate(aba, 'Voz.estado() === "desligado" && !!window.__mic && window.__mic.getTracks().every(t => t.readyState === "ended")', 10000)) erro('O microfone não foi solto');
  await conferirCsp([a, b]);
  console.log('Desligar soltou o microfone nas duas contas e a CSP não bloqueou nada.');
  if (captura) { await salvar(a, captura.replace(/\.png$/, '-ana.png')); await salvar(b, captura.replace(/\.png$/, '-bia.png')); }
} catch (e) { console.error('FALHA:', e.message); codigo = 1; }
finally {
  for (const ws of conexoes) ws.close();
  for (const chrome of processos) { chrome.kill('SIGTERM'); await Promise.race([new Promise(r => chrome.once('exit', r)), aguarde(3000)]); }
  for (const perfil of perfis) rmSync(perfil, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  rmSync(pastaTom, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
}
process.exit(codigo);
