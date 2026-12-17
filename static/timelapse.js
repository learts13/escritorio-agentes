// Time-lapse do dia: um quadro do prédio inteiro a cada 2 minutos do expediente, guardado no IndexedDB SÓ deste
// navegador, e um vídeo de uns 30 s montado aqui mesmo (canvas fora da tela + MediaRecorder). Nada vai ao servidor
// nem ao agentes.chat. Uma aba grava por navegador (Web Locks); a TV toma a vez. Fica só o dia de hoje: a virada
// do dia limpa tudo. "Apagar" limpa apenas a conta e o andar ativos. O canvas não desenha rótulo de tarefa nem texto de conversa (só nomes, placas
// e as falas fixas do FRASES, das festas e dos placares), e o diálogo avisa disso antes de baixar.
"use strict";

const Timelapse = (() => {
  const INTERVALO = 120000, LARGURA = 960, TETO_QUADROS = 400, TETO_BYTES = 30 * 1024 * 1024;
  const FPS = 14, MINIMO_MS = 8000;   // ~30 s com o dia cheio (uns 390 quadros); dia curto: pelo menos 8 s de vídeo
  const BANCO = "escritorio-timelapse", LOJA = "quadros", TRAVA = "escritorio-timelapse";
  const $ = id => document.getElementById(id);
  const hojeEm = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());   // AAAA-MM-DD em Brasília
  const suporta = "indexedDB" in window && "locks" in navigator && typeof MediaRecorder === "function" && !!HTMLCanvasElement.prototype.captureStream;

  let api = null, banco = null, gravando = false, proximo = 0, pedido = false, montando = false, origem = null;

  let cenas = [], tocando = false, timer = 0, desenho = 0, sessao = 0, leitura = 0;
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const aberto = () => $("dlg-timelapse").open;
  const valido = q => q && q.escopo && q.escopo === api.escopo() && q.dia === hojeEm();

  function pausar() {
    clearTimeout(timer);
    tocando = false;
    $("tl-tocar").textContent = "Reproduzir";
  }
  function zerar() {
    pausar();
    desenho++; leitura++;
    cenas = [];
    $("tl-player").hidden = true;
    $("tl-tela").width = 1;
    $("tl-posicao").value = 0;
    $("tl-hora").textContent = $("tl-estado").textContent = $("tl-progresso").textContent = "";
    $("tl-baixar").disabled = $("tl-apagar").disabled = true;
  }
  function suspender() {
    sessao++; pedido = false;
    zerar();
    origem = null;
    if (aberto()) $("dlg-timelapse").close();
  }
  async function ver(i) {
    const q = cenas[i], vez = ++desenho;
    clearTimeout(timer);
    if (!aberto() || !valido(q)) return zerar();
    let img;
    try {
      img = await createImageBitmap(q.blob);
      if (vez !== desenho || !aberto()) return;
      if (!valido(q)) return zerar();
      const cv = $("tl-tela"), pos = $("tl-posicao"), tempo = hora.format(q.em);
      cv.width = img.width; cv.height = img.height;
      cv.getContext("2d").drawImage(img, 0, 0);
      pos.value = i;
      pos.setAttribute("aria-valuetext", tempo);
      $("tl-hora").textContent = tempo;
      if (tocando && i + 1 < cenas.length) timer = setTimeout(() => ver(i + 1), Math.max(100, 2500 / cenas.length));
      else pausar();
    } catch {
      if (vez === desenho) { pausar(); $("tl-progresso").textContent = "Não deu para abrir este quadro."; }
    } finally { img?.close(); }
  }

  function iniciar(a) {
    api = a;
    addEventListener("acesso:suspender", suspender);
    addEventListener("acesso:descartar", suspender);
    addEventListener("pagehide", suspender);
    addEventListener("apresentacao", ev => { if (ev.detail.ligado) suspender(); });
    $("dlg-timelapse").addEventListener("close", zerar);
    $("tl-posicao").addEventListener("input", e => { pausar(); ver(Number(e.target.value)); });
    $("tl-tocar").addEventListener("click", () => {
      if (tocando) return pausar();
      const atual = Number($("tl-posicao").value);
      tocando = true;
      $("tl-tocar").textContent = "Pausar";
      ver(atual >= cenas.length - 1 ? 0 : atual);
    });
    $("abrir-timelapse").addEventListener("click", abrir);
    $("tl-fechar").addEventListener("click", () => $("dlg-timelapse").close());
    $("dlg-timelapse").addEventListener("close", () => { const o = origem; origem = null; if (o && o.isConnected) { if (window.focarOuMenu) focarOuMenu(o); else o.focus(); } });
    $("tl-baixar").addEventListener("click", baixar);
    $("tl-apagar").addEventListener("click", async () => {
      const escopo = api.escopo();
      if (!escopo || montando) return;
      sessao++; pedido = false;
      zerar();
      try {
        await limpar(q => q.escopo === escopo);
        proximo = 0;
        if (aberto() && api.escopo() === escopo) mostrar("Quadros apagados.");
      } catch { $("tl-estado").textContent = "Não deu para apagar os quadros."; }
    });
    if (!suporta || api.demo()) return;   // navegador sem as peças, ou demonstração: só o diálogo explica
    limparVelhos();   // quem abre no dia seguinte fora do expediente também não fica com os quadros de ontem
    pegarVez(false);
    let dia = hojeEm();
    setInterval(() => {
      const hoje = hojeEm();
      if (dia !== hoje) {
        dia = hoje; sessao++; pedido = false;
        zerar(); limparVelhos();
        if (aberto()) mostrar();
      }
      if (gravando && Date.now() >= proximo && api.podeGravar()) pedido = true;
    }, 15000);
  }

  // ---------- quem grava ----------------------------------------------------------------
  // a trava fica presa enquanto a aba vive; roubada (a TV ligou noutra aba), volta para a fila. Só um pedido por aba
  // na fila: o da TV cancela o que esperava aqui antes de roubar
  let naFila = null;
  function pegarVez(roubar) {
    if (naFila) { naFila.abort(); naFila = null; }
    const ctl = roubar ? null : new AbortController();
    naFila = ctl;
    let segurou = false;
    navigator.locks.request(TRAVA, roubar ? { steal: true } : { signal: ctl.signal }, () => {
      if (naFila === ctl) naFila = null;
      segurou = gravando = true;
      return new Promise(() => {});   // só solta quando a aba fecha (ou quando outra rouba)
    }).catch(() => {}).finally(() => {
      if (segurou) gravando = false;
      if (!(ctl && ctl.signal.aborted)) setTimeout(() => pegarVez(false), 1000);   // cancelado aqui mesmo: já há outro pedido
    });
  }
  function preferir() { if (suporta && !api.demo() && !gravando) pegarVez(true); }   // a TV: grava aqui, de preferência

  // ---------- banco -----------------------------------------------------------------------
  function abrirBanco() {
    if (banco) return banco;
    banco = new Promise((ok, erro) => {
      const r = indexedDB.open(BANCO, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(LOJA, { keyPath: "id", autoIncrement: true });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => { banco = null; erro(r.error); };
    });
    return banco;
  }
  async function loja(modo) { return (await abrirBanco()).transaction(LOJA, modo).objectStore(LOJA); }
  const pronto = req => new Promise((ok, erro) => { req.onsuccess = () => ok(req.result); req.onerror = () => erro(req.error); });
  // percorre os quadros em ordem; apaga os que "sai(q)" disser (sem carregar as imagens na memória de uma vez)
  async function limpar(sai) {
    const st = await loja("readwrite"), fica = [];
    await new Promise((ok, erro) => {
      const c = st.openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return ok(); if (sai(cur.value)) cur.delete(); else fica.push({ id: cur.value.id, tam: cur.value.tam }); cur.continue(); };
      c.onerror = () => erro(c.error);
    });
    return fica;
  }
  async function quadros() {
    const lista = await pronto((await loja("readonly")).getAll());
    return lista.filter(valido);
  }
  const limparVelhos = () => limpar(q => q.dia !== hojeEm()).catch(() => []);   // a virada do dia, mesmo sem gravar

  // ---------- captura (chamada pelo laço do app.js, logo depois de desenhar) --------------
  function quadro() {
    if (!pedido) return;
    pedido = false;
    const escopo = api.escopo(), inicio = sessao;
    if (!escopo || !api.podeGravar()) return;
    proximo = Date.now() + INTERVALO;
    const out = document.createElement("canvas");
    if (!api.fotografar(out, LARGURA)) return;
    const salvar = blob => { if (blob && sessao === inicio && api.escopo() === escopo) guardar(blob, escopo, inicio).catch(() => {}); };
    out.toBlob(b => (b && b.type === "image/webp" ? salvar(b) : out.toBlob(salvar, "image/jpeg", 0.75)), "image/webp", 0.6);   // ~90 KB; sem WebP (Safari antigo): JPEG
  }
  async function guardar(blob, escopo, inicio) {
    const dia = hojeEm();
    let fica = await limpar(q => q.dia !== dia);   // virou o dia: começa do zero
    const st = await loja("readwrite");
    if (sessao !== inicio || dia !== hojeEm() || api.escopo() !== escopo) return;
    await pronto(st.add({ escopo, dia, em: Date.now(), tam: blob.size, blob }));
    fica.push({ tam: blob.size });
    let bytes = fica.reduce((t, q) => t + q.tam, 0), sobra = fica.length - TETO_QUADROS;
    if (sobra > 0 || bytes > TETO_BYTES) { // no teto: saem os mais antigos
      const saem = new Set();
      for (const q of fica) { if (sobra <= 0 && bytes <= TETO_BYTES) break; if (q.id === undefined) break; saem.add(q.id); sobra--; bytes -= q.tam; }
      await limpar(q => saem.has(q.id));
    }
    if ($("dlg-timelapse").open) mostrar();
  }

  // ---------- diálogo -----------------------------------------------------------------------
  function abrir() {
    if (window.Apresentacao?.ligado()) return;
    const d = $("dlg-timelapse"); if (!d.showModal || d.open) return;
    origem = document.activeElement;
    d.showModal(); $("tl-fechar").focus();
    mostrar();
  }
  async function mostrar(nota) {
    if (!aberto()) return;
    const est = $("tl-estado"), vez = ++leitura, escopo = api.escopo();
    if (!suporta) { est.textContent = "Este navegador não grava o time-lapse (falta IndexedDB, Web Locks ou MediaRecorder)."; $("tl-baixar").disabled = $("tl-apagar").disabled = true; return; }
    if (api.demo()) { est.textContent = "Na demonstração o time-lapse não grava: abra o escritório de verdade."; $("tl-baixar").disabled = $("tl-apagar").disabled = true; return; }
    if (!escopo) { zerar(); est.textContent = "Aguarde a identificação da sua conta e do andar."; return; }
    let lista = [];
    try { await limparVelhos(); lista = await quadros(); } catch (e) { est.textContent = "Não deu para ler os quadros deste navegador."; return; }
    if (vez !== leitura || !aberto() || escopo !== api.escopo()) return;
    const n = lista.length, desde = n ? new Date(lista[0].em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "";
    const quem = gravando ? "Esta aba grava o time-lapse" : "Outra aba deste navegador grava o time-lapse";
    const quando = api.podeGravar() ? "um quadro a cada 2 minutos do expediente" : "em pausa agora (fora do expediente ou numa simulação)";
    est.textContent = `${nota ? `${nota} ` : ""}${quem}: ${quando}. ${n ? `${n} ${n === 1 ? "quadro" : "quadros"} hoje, desde as ${desde}.` : "Nenhum quadro hoje ainda."}`;
    const atual = cenas[Number($("tl-posicao").value)];
    const pos = atual ? lista.findIndex(q => q.id === atual.id) : -1;
    cenas = lista;
    $("tl-player").hidden = !n;
    $("tl-tocar").disabled = n < 2;
    $("tl-posicao").max = Math.max(0, n - 1);
    if (n && pos < 0) { pausar(); ver(0); }
    else if (n) $("tl-posicao").value = pos;
    else { pausar(); desenho++; $("tl-tela").width = 1; }
    $("tl-baixar").disabled = n < 2 || montando; $("tl-apagar").disabled = !n || montando;
  }

  // ---------- vídeo -------------------------------------------------------------------------
  function formato() {
    for (const [tipo, ext] of [["video/mp4", "mp4"], ["video/webm;codecs=vp9", "webm"], ["video/webm", "webm"]]) if (MediaRecorder.isTypeSupported(tipo)) return { tipo, ext };
    return null;
  }
  async function baixar() {
    const f = formato();
    if (!f) { $("tl-progresso").textContent = "Este navegador não grava vídeo (nem MP4 nem WebM)."; return; }
    if (montando) return;
    const inicio = sessao;
    let lista;
    try { lista = await quadros(); } catch { $("tl-progresso").textContent = "Não deu para ler os quadros."; return; }
    if (montando || inicio !== sessao || !aberto() || lista.length < 2) return mostrar();
    const vigente = () => inicio === sessao && valido(lista[0]);
    montando = true; $("tl-baixar").disabled = $("tl-apagar").disabled = true;
    const prog = $("tl-progresso");
    let fluxo, rec;
    try {
      const primeiro = await createImageBitmap(lista[0].blob), cv = document.createElement("canvas");
      cv.width = primeiro.width; cv.height = primeiro.height; primeiro.close();
      const c = cv.getContext("2d"), partes = [];
      fluxo = cv.captureStream(FPS);
      rec = new MediaRecorder(fluxo, { mimeType: f.tipo, videoBitsPerSecond: 4e6 });
      rec.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
      const fim = new Promise(ok => { rec.onstop = ok; });
      rec.start(1000);
      const passo = Math.max(1000 / FPS, MINIMO_MS / lista.length);
      for (const [i, q] of lista.entries()) {
        const img = await createImageBitmap(q.blob);
        if (!vigente()) { img.close(); return; }
        c.drawImage(img, 0, 0, cv.width, cv.height); img.close();
        prog.textContent = `Montando o vídeo… ${Math.round(((i + 1) / lista.length) * 100)}%`;
        await new Promise(ok => setTimeout(ok, passo));
      }
      rec.stop(); await fim;
      if (!vigente()) return;
      const video = new Blob(partes, { type: f.tipo.split(";")[0] }), a = document.createElement("a");
      a.href = URL.createObjectURL(video); a.download = `escritorio-${hojeEm()}.${f.ext}`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      prog.textContent = "Vídeo pronto: o download começou.";
    } catch (e) {
      prog.textContent = "Não deu para montar o vídeo neste navegador.";
    } finally {
      if (rec?.state === "recording") rec.stop();
      for (const t of fluxo?.getTracks() || []) t.stop();
      montando = false; mostrar();
    }
  }

  return { iniciar, quadro, preferir, suspender };
})();

window.Timelapse = Timelapse;
