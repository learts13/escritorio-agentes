"use strict";
// O token da ponte local com os arquivos reais: static/acesso.js (o dono do token) e static/ponte.js (quem o usa), na
// ordem do index.html. Ele mora na memória da aba e só é confiado a ela depois que a sessão é conferida; entre o pagehide e
// a próxima carga, o sessionStorage (que é da aba) guarda um registro com o token e a geração da sessão que o autorizou.
// Some de vez quando a sessão é bloqueada, encerrada, invalidada ou o bloqueio é ativado.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const TOKEN = "ab".repeat(32), OUTRO = "cd".repeat(32);
const REGISTRO = JSON.stringify({ token: TOKEN, geracao: "g1", ordem: 1001 });   // o que a saída de um período 1 deixa: a ordem da intenção que autorizou o token
// o que a aba tem quando um documento anterior já saiu: o registro dele, o contador de períodos e a marca de saída do período 1
const SEMENTE = { "firmopolis.ponte": REGISTRO, "firmopolis.ponte-ordem": "1", "firmopolis.ponte-saida": "1" };
const SEMENTE_DESLIGADA = { ...SEMENTE, "firmopolis.ponte-desligou": "1001" };   // a ponte foi desligada depois do registro
const solta = () => new Promise(r => setImmediate(r));

// Um navegador: o localStorage, a sessão (o servidor) e a rede são dele. Cada aba tem o seu sessionStorage e os seus documentos,
// um por carga; o que sai pelo histórico fica congelado no bfcache (não recebe eventos) até voltar.
// Cada bloco é independente: uma falha não esconde as outras.
const blocos = [];
const bloco = (nome, fn) => blocos.push([nome, fn]);

function navegador({ aoConfirmar = s => { s.geracao = "g1-renovada"; }, antesDoEstado = null } = {}) {
  const armazenamento = new Map(), documentos = [], fila = [], rede = { ligada: true, segura: false, sobrevive: false, presos: [] };
  const sessao = { ativa: true, estado: "ativa", timeout_s: null, restante_s: null, geracao: "g1", csrf: { atividade: "csrf", travar: "csrf" } };
  // o evento de storage chega em outra tarefa, e só a quem está na tela
  const avisar = (chave, quem, valor) => { for (const d of documentos) if (d !== quem && d.vivo()) fila.push({ d, chave, valor }); };
  const assentar = async () => {
    for (let i = 0; i < 20; i++) {
      const lote = fila.splice(0);
      await solta();
      for (const { d, chave, valor } of lote) if (d.vivo()) await d.outraAbaGravou(chave, valor);
      await solta();
    }
  };

  function documento({ sessaoAba, pagina = "/", coberta = true, semUUID = false, semPonte = false, falhar = {} }) {
    const abertos = [], navegacoes = [], recargas = [], chamadas = [], relogios = new Map(), intervalos = [], campos = new Map();
    const falhas = { getItem: false, setItem: false, removeItem: false, ...falhar };   // as operações do sessionStorage que falham (todas, ou só nestas chaves)
    const classes = new Set(coberta ? ["acesso-coberto"] : []);
    const ouvintes = { window: new Map(), document: new Map() };
    const registrar = alvo => (tipo, f) => { if (!ouvintes[alvo].has(tipo)) ouvintes[alvo].set(tipo, []); ouvintes[alvo].get(tipo).push(f); };
    const disparar = (alvo, ev) => Promise.all((ouvintes[alvo].get(ev.type) || []).map(f => f(ev)));
    // os elementos do cartão da ponte (Personalizar > Ponte local)
    const elemento = () => {
      const eventos = new Map(), atributos = new Map();
      return { value: "", textContent: "", className: "", disabled: false, hidden: false, focus() {}, reportValidity: () => true,
        addEventListener: (t, f) => eventos.set(t, f), click: () => eventos.get("click")?.(), disparar: (t, ev) => eventos.get(t)?.(ev),
        replaceChildren() {}, setAttribute: (k, v) => atributos.set(k, v), getAttribute: k => atributos.get(k) ?? null, removeAttribute: k => atributos.delete(k) };
    };
    for (const id of ["form-ponte", "pt-comando", "pt-token", "pt-ligar", "pt-desligar", "pt-reconectar", "pt-estado"]) campos.set(id, elemento());
    // o formulário das preferências de acesso (Personalizar > Acesso)
    for (const id of ["form-acesso", "acesso-retorno", "acesso-situacao", "acesso-prazo", "acesso-senha", "acesso-salvar", "acesso-desativar", "acesso-rotulo-grupo",
      "acesso-cadastrar", "acesso-incompativel", "acesso-campos", "acesso-acoes", "acesso-credenciais", "acesso-rotulo"]) campos.set(id, elemento());
    class FalsoWS {
      constructor(url, protocolos) { this.url = url; this.protocolos = protocolos; abertos.push(this); }
      close() { this.fechado = true; }
      send(m) { (this.enviados ||= []).push(m); }
    }
    let id = 0, eu, congelado = false, fechado = false;
    const responder = url => {
      if (url === "/api/acesso/estado" || url === "/api/acesso/estado?listar=1") {
        if (antesDoEstado) antesDoEstado(sessao);
        const corpo = { ...sessao, credenciais: [], webauthn_disponivel: true };   // a resposta é a do momento do pedido
        return sessao.ativa ? { ok: true, status: 200, json: async () => corpo } : { ok: false, status: 401, json: async () => ({}) };
      }
      if (url === "/api/acesso/travar") { sessao.estado = "travada"; sessao.restante_s = 0; }
      // cadastrar um dispositivo: o servidor gira a geração da sessão (e, numa corrida, quem entra pode ser outra conta)
      if (url === "/api/acesso/credencial/opcoes") {
        return { ok: true, status: 200, json: async () => ({ cerimonia: "c1", publicKey: { challenge: "AAAA", user: { id: "AAAA", name: "alguem", displayName: "alguem" } } }) };
      }
      if (url === "/api/acesso/credencial/confirmar") {
        aoConfirmar(sessao);
        return { ok: true, status: 200, json: async () => ({ ok: true, geracao: sessao.geracao }) };   // o servidor devolve a geração que a operação deixou
      }
      if (!sessao.ativa && url.startsWith("/api/")) return { ok: false, status: 401, text: async () => "", json: async () => ({}) };
      return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
    };
    const fetch = async (url, init) => {
      chamadas.push({ url, init });
      if (!rede.ligada) throw new Error("sem rede");
      const resposta = responder(url);
      if (!rede.segura || !url.startsWith("/api/acesso/estado")) return resposta;
      return new Promise((res, rej) => {   // rede segurada: a resposta só chega quando o teste solta, e um pedido abortado falha
        const tirar = () => { const i = rede.presos.indexOf(preso); if (i >= 0) rede.presos.splice(i, 1); };
        const preso = { soltar: () => { tirar(); res(resposta); } };
        rede.presos.push(preso);
        init?.signal?.addEventListener("abort", () => { if (rede.sobrevive) return; tirar(); rej(new DOMException("Aborted", "AbortError")); });   // sobrevive: a resposta já estava a caminho e chega mesmo assim
      });
    };
    const document = {
      readyState: "complete", hidden: false,
      documentElement: { classList: { contains: x => classes.has(x), add: x => classes.add(x), remove: x => classes.delete(x) } },
      getElementById: id => campos.get(id) || null, querySelectorAll: () => [], addEventListener: registrar("document"),
    };
    const location = {
      href: "https://local.test" + pagina, origin: "https://local.test", pathname: pagina, search: "", hash: "",
      replace: url => navegacoes.push(String(url)), reload: () => recargas.push(1),
    };
    const contexto = {
      WebSocket: FalsoWS, fetch, document, location,
      isSecureContext: true, PublicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => true },
      navigator: { credentials: { create: async () => ({ id: "cred", type: "public-key", rawId: new Uint8Array([1, 2, 3]), authenticatorAttachment: "platform",
        response: { clientDataJSON: new Uint8Array([4]), attestationObject: new Uint8Array([5]), getTransports: () => [] } }) } },
      localStorage: {
        getItem: k => armazenamento.has(k) ? armazenamento.get(k) : null,
        setItem: (k, v) => { armazenamento.set(k, String(v)); avisar(k, eu, String(v)); },
        removeItem: k => { if (armazenamento.delete(k)) avisar(k, eu, null); },
      },
      // o sessionStorage é da aba: outra aba não lê, não escreve e não é avisada; cada operação pode falhar (toda, ou só nestas chaves)
      sessionStorage: {
        getItem: k => { if (falhas.getItem === true || falhas.getItem?.includes?.(k)) throw new DOMException("Sem armazenamento.", "InvalidAccessError"); return sessaoAba.has(k) ? sessaoAba.get(k) : null; },
        setItem: (k, v) => { if (falhas.setItem === true || falhas.setItem?.includes?.(k)) throw new DOMException("Sem espaço.", "QuotaExceededError"); sessaoAba.set(k, String(v)); },
        removeItem: k => { if (falhas.removeItem === true || falhas.removeItem?.includes?.(k)) throw new DOMException("Sem armazenamento.", "InvalidAccessError"); sessaoAba.delete(k); },
      },
      addEventListener: registrar("window"),
      dispatchEvent: ev => { for (const f of ouvintes.window.get(ev.type) || []) f(ev); return true; },
      JSON, Object, Math, Map, Array, Date, URL, URLSearchParams, AbortController, AbortSignal, DOMException, Event,
      CustomEvent: class { constructor(tipo) { this.type = tipo; } },
      setTimeout: (fn, ms) => { relogios.set(++id, { fn, ms }); return id; }, clearTimeout: t => relogios.delete(t),
      setInterval: fn => { intervalos.push(fn); return intervalos.length; }, clearInterval() {},
      performance: { now: () => 0 }, crypto: semUUID ? {} : { randomUUID: () => "evento-" + ++id }, atob, btoa, confirm: () => true,
    };
    contexto.window = contexto;   // como no navegador: window é o próprio global, e o acesso.js troca o fetch
    contexto.top = contexto;
    vm.createContext(contexto);
    vm.runInContext(fs.readFileSync("static/acesso.js", "utf8"), contexto);
    if (!semPonte) vm.runInContext(fs.readFileSync("static/ponte.js", "utf8"), contexto);
    eu = {
      pagina, coberta, abertos, navegacoes, recargas, chamadas, campos, classes,
      AcessoSessao: contexto.AcessoSessao, Ponte: contexto.Ponte,
      vivo: () => !fechado && !congelado, congelar: () => { congelado = true; }, fechar: () => { fechado = true; },
      pronta: () => contexto.AcessoSessao.iniciado,
      token: () => contexto.AcessoSessao.ponteToken(),
      guardado: () => sessaoAba.get("firmopolis.ponte") ?? null,
      buscar: (url, init) => contexto.fetch(url, init),   // o fetch da página (o acesso.js o envolve)
      semRede: v => { rede.ligada = !v; },
      ocultar: () => { document.hidden = true; return disparar("document", { type: "visibilitychange" }); },
      // o ouvinte de visibilitychange não devolve a promessa da revalidação: espera a tela descobrir (ou a página ir para o entrar)
      mostrar: async () => {
        document.hidden = false;
        await disparar("document", { type: "visibilitychange" });
        for (let i = 0; i < 100 && classes.has("acesso-coberto") && !navegacoes.length; i++) await solta();
      },
      revalidar: () => contexto.AcessoSessao.revalidar(),
      tique: () => { const lote = [...relogios.values()]; relogios.clear(); for (const { fn } of lote) fn(); },   // os setTimeout da página
      temporizadores: () => relogios.size,
      intervalo: () => { for (const fn of intervalos) fn(); },   // os setInterval da página (a cada 5 s)
      // depois de voltar pelo histórico: executa a leitura adiada e espera a sessão ser confirmada de novo (a tela descoberta)
      concluir: async () => { eu.tique(); for (let i = 0; i < 100 && classes.has("acesso-coberto"); i++) await solta(); assert.ok(!classes.has("acesso-coberto"), "a sessão foi confirmada de novo"); },
      falhar: (operacao, valor = true) => { falhas[operacao] = valor; },   // o sessionStorage da aba passa a falhar nessa operação
      ouvir: (tipo, f) => contexto.addEventListener(tipo, f),
      status: () => campos.get("acesso-retorno").textContent,
      // as preferências de acesso: abre o formulário e cadastra um dispositivo (a geração da sessão gira no servidor)
      preferencias: () => contexto.AcessoSessao.abrirPreferencias(),
      cadastrar: async nome => {
        campos.get("acesso-rotulo").value = nome;
        campos.get("form-acesso").disparar("submit", { preventDefault() {}, submitter: { id: "acesso-cadastrar" } });
        for (let i = 0; i < 200 && campos.get("acesso-retorno").textContent !== "Dispositivo cadastrado."; i++) await solta();
      },
      pagehide: persistido => disparar("window", { type: "pagehide", persisted: !!persistido }),
      freeze: () => disparar("document", { type: "freeze" }),
      // a saída de um documento: pagehide e, logo depois, a visibilidade indo a hidden (a ordem do HTML Standard); alguns
      // navegadores fazem o contrário, e o bfcache ainda dispara freeze
      sair: async (ordem = "padrao", persistido = false) => {
        if (ordem === "invertida") { document.hidden = true; await disparar("document", { type: "visibilitychange" }); await eu.pagehide(persistido); }
        else {
          await eu.pagehide(persistido);
          if (ordem === "freeze") await eu.freeze();
          else { document.hidden = true; await disparar("document", { type: "visibilitychange" }); }
        }
      },
      // a volta do bfcache: o ouvinte de pageshow não devolve a promessa da revalidação: espera a tela descobrir
      voltar: async () => {
        congelado = false; document.hidden = false;
        await disparar("window", { type: "pageshow", persisted: true });
        for (let i = 0; i < 100 && classes.has("acesso-coberto"); i++) await solta();
      },
      // o formulário de /sair: o servidor encerra a sessão quando ele chega
      submeter: action => { if (action === location.origin + "/sair") sessao.ativa = false; return disparar("document", { type: "submit", target: { action } }); },
      outraAbaGravou: (chave, valor) => disparar("window", { type: "storage", key: chave, newValue: valor }),
    };
    documentos.push(eu);
    return eu;
  }

  function aba({ registrar = {}, pagina = "/", coberta = true, semUUID = false, semPonte = false, falhar = {} } = {}) {
    const sessaoAba = new Map(Object.entries(registrar).map(([k, v]) => [k, String(v)]));
    const docs = [];
    const tab = {
      sessao: sessaoAba, docs, get atual() { return docs[docs.length - 1]; },
      abrir: o => { const d = documento({ sessaoAba, semUUID, semPonte, falhar, ...o }); docs.push(d); return d; },
      // descarrega o documento atual sem trocar de página (para olhar o que ficou no armazenamento); ele fica congelado
      descarregar: async (ordem, persistido) => { const d = tab.atual; await d.sair(ordem, persistido); d.congelar(); return d; },
      // recarregar: o documento atual é descartado de vez
      recarregar: async ordem => { const antigo = docs.pop(); await antigo.sair(ordem, false); antigo.fechar(); return tab.abrir({ pagina: antigo.pagina, coberta: antigo.coberta }); },
      // outra página na mesma aba: a atual sai e fica no bfcache
      navegar: async (destino, o = {}) => { const antigo = tab.atual; await antigo.sair("padrao", true); antigo.congelar(); return tab.abrir({ pagina: destino, ...o }); },
      // voltar pelo histórico: a atual sai e a anterior volta do bfcache
      voltar: async () => { const atual = docs.pop(); await atual.sair("padrao", true); atual.congelar(); const anterior = tab.atual; await anterior.voltar(); return anterior; },
      // como o Chrome faz (medido sem depurador, no checar_ponte_historico.mjs): a anterior recebe o pageshow antes de a
      // atual receber o pagehide, e é no pagehide da atual que o registro é gravado
      voltarReal: async () => { const atual = docs.pop(); const anterior = tab.atual; await anterior.voltar(); await atual.sair("padrao", true); atual.congelar(); return anterior; },
      // fechar a aba
      fechar: async () => { const d = docs.pop(); await d.sair("padrao", false); d.fechar(); },
    };
    tab.abrir({ pagina, coberta });
    return tab;
  }
  return { aba, sessao, armazenamento, assentar, rede, soltar: (n = rede.presos.length) => { for (const p of rede.presos.splice(0, n)) p.soltar(); } };
}

// uma espera presa não pode virar um "ok" silencioso: se o teste não terminar, ele falha
const vigia = setTimeout(() => { console.error("test_ponte_sessao.js: não terminou (espera presa)"); process.exit(1); }, 20000);

(async () => {
  // ---------- uma aba: carga, troca de aba, rede, recarga ----------
  bloco("uma aba: carga, troca de aba, rede, recarga", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual;
    assert.equal(a.guardado(), null, "ao abrir, o registro sai do armazenamento");
    assert.equal(a.token(), "", "antes de conferir a sessão, a API não entrega o token");
    assert.equal(a.abertos.length, 0, "nem a ponte liga");
    await a.pronta();
    assert.equal(a.abertos.length, 1, "com a sessão ativa, o bloqueio desativado e a mesma geração, a ponte liga");
    assert.deepEqual([...a.abertos[0].protocolos], ["firmopolis.v1", "token." + TOKEN]);
    assert.equal(a.guardado(), null, "com a página aberta, o armazenamento não guarda o token");
    assert.equal(a.token(), TOKEN, "o token está na memória da aba");

    a.campos.get("pt-token").value = "colado";
    a.campos.set("as-pt-token", { value: "colado no assistente" });
    await a.ocultar();
    assert.ok(a.classes.has("acesso-coberto"), "aba oculta: a tela cobre");
    assert.ok(a.abertos[0].fechado, "coberta: o canal fecha");
    assert.equal(a.Ponte.situacao(), "desligada");
    assert.equal(a.campos.get("pt-token").value, "", "o campo do token não fica com o valor colado");
    assert.equal(a.campos.get("as-pt-token").value, "", "nem o do assistente");
    assert.equal(a.guardado(), null, "coberta: nada no armazenamento");
    assert.equal(a.token(), "", "coberta: a API global não entrega o token");
    a.AcessoSessao.guardarPonte(OUTRO);   // com a tela coberta, gravar não cola
    await a.mostrar();
    assert.equal(a.abertos.length, 2, "ao voltar, a ponte religa sozinha com o token que ficou na memória");
    assert.deepEqual([...a.abertos[1].protocolos], ["firmopolis.v1", "token." + TOKEN]);
    assert.equal(a.token(), TOKEN);

    a.semRede(true);
    await a.revalidar();
    assert.ok(a.classes.has("acesso-coberto"), "sem rede: a tela cobre");
    assert.equal(a.abertos.length, 2, "e a ponte fecha");
    assert.equal(a.token(), "", "sem rede: a API global não entrega o token");
    a.semRede(false);
    await a.revalidar();
    assert.equal(a.abertos.length, 3, "a rede voltou: religa sozinha");

    await t.descarregar("padrao", false);   // recarregar: pagehide e, logo depois, a visibilidade indo a hidden
    assert.equal(a.guardado(), REGISTRO, "ao sair da página, o registro fica para a próxima carga desta aba");
    const b = t.abrir({ pagina: "/" });
    assert.equal(b.guardado(), null, "a nova carga o tira do armazenamento");
    assert.equal(b.token(), "", "e não o entrega antes de conferir a sessão");
    await b.pronta();
    assert.deepEqual([...b.abertos[0].protocolos], ["firmopolis.v1", "token." + TOKEN], "com a mesma sessão, a ponte liga com ele");
  });

  // a recarga em qualquer ordem de eventos: o registro não é apagado pelo que vem depois do pagehide
  bloco("a recarga em qualquer ordem de eventos: o registro não é apagado pelo que vem depois do pagehide", async () => { for (const ordem of ["padrao", "invertida", "freeze"]) {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    await t.atual.pronta();
    const b = await t.recarregar(ordem);
    await b.pronta();
    assert.equal(b.abertos.length, 1, "recarga (" + ordem + "): a ponte liga com o token da carga anterior");
    assert.deepEqual([...b.abertos[0].protocolos], ["firmopolis.v1", "token." + TOKEN]);
    assert.equal(b.guardado(), null);
  } });

  // ---------- outra página na mesma aba e volta pelo histórico ----------
  bloco("outra página na mesma aba e volta pelo histórico", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/construir.html");
    assert.equal(a.guardado(), null, "indo para o bfcache, o registro é consumido pela página que entra");
    await b.pronta();
    assert.equal(b.abertos.length, 1, "a página nova da mesma aba herda o token da mesma sessão");
    const d = await t.voltar();
    assert.equal(d, a, "voltou o documento que estava no bfcache");
    assert.equal(a.guardado(), null, "do bfcache, o armazenamento continua vazio");
    assert.equal(a.abertos.length, 2, "e a ponte religa com o registro, depois de conferir a sessão de novo");
    assert.deepEqual([...a.abertos[1].protocolos], ["firmopolis.v1", "token." + TOKEN]);
  });

  // ---------- a sessão termina: o token some de vez, e o pagehide não o ressuscita ----------
  bloco("a sessão termina: o token some de vez, e o pagehide não o ressuscita", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    await a.submeter("https://local.test/api/push/sair");
    assert.equal(a.token(), TOKEN, "um formulário que não é o de sair não mexe no token");
    assert.equal(a.abertos[0].fechado, undefined);
    await a.submeter("https://local.test/sair");
    assert.equal(a.token(), "", "saiu da conta: o token some da memória");
    assert.equal(a.guardado(), null, "e do armazenamento");
    assert.ok(a.abertos[0].fechado, "a ponte fecha na hora");
    await a.pagehide();
    assert.equal(a.guardado(), null, "o pagehide não ressuscita o token descartado");
  });
  bloco("bloco 5: const { aba, sessao } = navegador();", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    sessao.ativa = false;   // a sessão venceu no servidor
    await a.revalidar();
    assert.deepEqual(a.navegacoes, ["/entrar"]);
    assert.equal(a.token(), ""); assert.equal(a.guardado(), null); assert.ok(a.abertos[0].fechado);
    await a.pagehide();
    assert.equal(a.guardado(), null);
  });
  bloco("um 401 numa rota comum: o token sai na hora, antes de a página ir para o entrar", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    sessao.ativa = false;
    const r = await a.buscar("/api/avisos");
    assert.equal(r.status, 401);
    assert.equal(a.token(), "", "401: o token sai da memória na hora");
    assert.equal(a.guardado(), null, "e do armazenamento");
    await a.pagehide();   // quem pediu já navega para o entrar: a consulta nem chegou a terminar
    assert.equal(a.guardado(), null, "o pagehide da navegação não o ressuscita");
  });
  bloco("e, sem nada interromper, a própria página vai para o entrar", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    sessao.ativa = false;
    await a.buscar("/api/avisos");
    await solta(); await solta();
    assert.deepEqual(a.navegacoes, ["/entrar"]);
    assert.equal(a.token(), ""); assert.equal(a.guardado(), null);
  });
  bloco("bloco 8: const { aba, sessao } = navegador();", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    sessao.estado = "travada";   // o bloqueio entrou (por outro aparelho, por exemplo)
    await a.revalidar();
    assert.deepEqual(a.navegacoes, ["https://local.test/desbloquear?voltar=%2F"]);
    assert.equal(a.token(), ""); assert.equal(a.guardado(), null); assert.ok(a.abertos[0].fechado);
    await a.pagehide();
    assert.equal(a.guardado(), null);
  });
  bloco("bloco 9: const { aba, sessao } = navegador();", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    sessao.geracao = "outra";   // a sessão foi renovada em outro lugar
    await a.revalidar();
    assert.deepEqual(a.recargas, [1]);
    assert.equal(a.token(), ""); assert.equal(a.guardado(), null); assert.ok(a.abertos[0].fechado);
    await a.pagehide();
    assert.equal(a.guardado(), null);
  });
  bloco("bloco 10: const { aba, sessao } = navegador();", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    Object.assign(sessao, { timeout_s: 300, restante_s: 300 });   // a política de bloqueio foi ativada
    await a.revalidar();
    assert.equal(a.token(), "", "com o bloqueio ativo a ponte direta não liga: o token não sobra");
    assert.equal(a.Ponte.situacao(), "desligada");
    assert.match(a.Ponte.usarToken(TOKEN), /bloqueio ativo/);
    assert.equal(a.abertos.length, 1, "nem colando de novo");
    await a.pagehide();
    assert.equal(a.guardado(), null);
  });

  // ---------- o registro não atravessa sessões, contas nem desligamentos ----------
  bloco("a sessão venceu com a aba fechada; quem entra depois (outra sessão, outra conta) não herda o token", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    await t.fechar();
    assert.equal(t.sessao.has("firmopolis.ponte"), true, "a aba fechou: o registro ficou para a próxima carga");
    sessao.ativa = false;   // a sessão venceu no servidor
    sessao.geracao = "g2";  // e outra pessoa entrou
    const l = t.abrir({ pagina: "/entrar", coberta: false, semPonte: true });
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "a tela de login não deixa o registro para trás");
    assert.equal(l.token(), "");
    sessao.ativa = true;   // a pessoa entrou: sessão nova, outra geração
    const b = t.abrir({ pagina: "/" });
    await b.pronta();
    assert.equal(b.abertos.length, 0, "sessão nova: a ponte não liga com o token da sessão antiga");
    assert.equal(b.token(), "");
  });
  bloco("sem passar pelo login: uma sessão nova (outra geração) não adota o registro da antiga", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    await t.atual.pronta();
    await t.fechar();
    sessao.geracao = "g2";
    const b = t.abrir({ pagina: "/" });
    assert.equal(b.token(), "", "antes de conferir a sessão, nada é entregue");
    await b.pronta();
    assert.equal(b.abertos.length, 0, "outra geração: o registro não vale");
    assert.equal(b.token(), "");
    assert.equal(b.guardado(), null);
  });
  bloco("o que versões anteriores deixavam (token cru, sem vínculo) não vale, e sai do armazenamento", async () => {
    const { aba, armazenamento } = navegador();
    armazenamento.set("firmopolis.ponte", TOKEN);
    const t = aba({ registrar: { "firmopolis.ponte": TOKEN } });
    const a = t.atual; await a.pronta();
    assert.equal(a.abertos.length, 0, "registro sem geração: a ponte não liga");
    assert.equal(a.token(), "");
    assert.equal(armazenamento.has("firmopolis.ponte"), false, "a chave compartilhada é limpa");
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "e o token cru não fica na aba");
  });
  bloco("registro anterior ao último desligamento (a ponte foi desligada depois): não vale", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE_DESLIGADA });
    const a = t.atual; await a.pronta();
    assert.equal(a.abertos.length, 0, "desligada depois: o registro não vale");
    assert.equal(t.sessao.has("firmopolis.ponte"), false);
  });

  // ---------- duas abas: cada uma guarda o seu ----------
  bloco("duas abas: cada uma guarda o seu", async () => {
    const { aba, armazenamento, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    const t2 = aba();
    const b = t2.atual; await b.pronta();
    assert.equal(b.abertos.length, 0, "uma aba nova não herda o token da aba aberta");
    assert.equal(b.Ponte.usarToken(TOKEN), "", "cola o token nesta aba");
    assert.equal(b.abertos.length, 1);
    await b.ocultar();
    await t1.fechar();   // a aba a fecha: o registro fica no sessionStorage dela
    await assentar();
    assert.equal(t1.sessao.has("firmopolis.ponte"), true, "o registro fica na aba que fechou");
    assert.equal(t2.sessao.has("firmopolis.ponte"), false, "e não aparece na outra, coberta ou não");
    assert.equal(armazenamento.has("firmopolis.ponte"), false, "nada na chave compartilhada");
    await b.mostrar();
    assert.equal(b.abertos.length, 2, "a aba b religa com o token dela");
    const c = await t2.recarregar();
    await c.pronta();
    assert.equal(c.abertos.length, 1, "e a recarga da aba b usa o token dela");
    assert.deepEqual([...c.abertos[0].protocolos], ["firmopolis.v1", "token." + TOKEN]);
  });
  bloco("sair da conta em uma aba: a outra fecha a ponte e descarta o token na hora", async () => {
    const { aba, armazenamento, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    const t2 = aba();
    const b = t2.atual; await b.pronta(); b.Ponte.usarToken(TOKEN);
    b.campos.set("as-pt-token", { value: "colado no assistente" });
    await a.submeter("https://local.test/sair");
    await assentar();
    assert.ok(b.abertos[0].fechado, "a outra aba fecha a ponte na hora");
    assert.deepEqual(b.navegacoes, ["/entrar"], "e, ao conferir a sessão, vai para o entrar");
    assert.equal(b.token(), "", "sem token");
    assert.equal(b.campos.get("as-pt-token").value, "");
    assert.equal(armazenamento.has("firmopolis.ponte"), false);
    await b.pagehide();
    assert.equal(t2.sessao.has("firmopolis.ponte"), false, "nem depois do pagehide");
  });
  bloco("a sessão vence no servidor e uma aba descobre: a outra, visível, fecha a ponte e descarta o token na hora", async () => {
    const { aba, sessao, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    const t2 = aba();
    const b = t2.atual; await b.pronta(); b.Ponte.usarToken(TOKEN);
    sessao.ativa = false;
    await a.revalidar();
    await assentar();
    assert.ok(b.abertos[0].fechado, "a outra aba fecha a ponte na hora");
    assert.equal(b.token(), "", "e descarta o token, sem esperar a consulta dela");
    assert.deepEqual(b.navegacoes, ["/entrar"]);
    const consultas = b.chamadas.filter(c => c.url === "/api/acesso/estado").length;
    await solta(); await solta();
    assert.equal(b.chamadas.filter(c => c.url === "/api/acesso/estado").length, consultas, "as abas não se avisam para sempre");
  });
  bloco("a mesma coisa com a outra aba oculta: o token sai na hora; a consulta fica para quando ela voltar", async () => {
    const { aba, sessao, armazenamento, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    const t2 = aba();
    const b = t2.atual; await b.pronta(); b.Ponte.usarToken(TOKEN);
    await b.ocultar();
    sessao.ativa = false;
    await a.revalidar();
    await assentar();
    assert.ok(b.abertos[0].fechado, "aba oculta: a ponte fecha");
    assert.equal(b.navegacoes.length, 0, "sem conferir a sessão enquanto está oculta");
    assert.equal(b.token(), "", "e o token já foi descartado");
    assert.equal(armazenamento.has("firmopolis.ponte"), false);
    await b.mostrar();
    assert.deepEqual(b.navegacoes, ["/entrar"]);
    assert.equal(b.token(), "");
  });

  // ---------- desligar a ponte: nem esta página, nem um documento antigo que volta do histórico religam ----------
  bloco("desligar a ponte: nem esta página, nem um documento antigo que volta do histórico religam", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.abertos.length, 1);
    a.campos.get("pt-desligar").click();
    assert.ok(a.abertos[0].fechado, "desligou: o canal fecha");
    assert.equal(a.token(), "", "e o token sai da memória");
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.abertos.length, 0, "outra página da mesma aba não religa a ponte desligada");
    const c = await t.navegar("/"); await c.pronta();
    c.Ponte.usarToken(TOKEN);   // colado de novo em outro documento da mesma aba
    assert.equal(c.abertos.length, 1);
    c.campos.get("pt-desligar").click();
    const d = await t.voltar();
    assert.equal(d, b, "voltou o documento do meio");
    await d.concluir();   // sem isso, a tela coberta esconderia o erro: a espera pela saída e a sessão confirmada de novo
    assert.equal(b.abertos.length, 0, "o documento do meio não religa a ponte desligada depois dele");
    const e = await t.voltar();
    assert.equal(e, a, "voltou o documento mais antigo");
    await e.concluir();
    assert.equal(a.abertos.length, 1, "nem o documento antigo religa");
    assert.equal(a.token(), "");
  });
  bloco("e recarregar depois de desligar também não religa", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    a.campos.get("pt-desligar").click();
    const b = await t.recarregar(); await b.pronta();
    assert.equal(b.abertos.length, 0, "recarregar depois de desligar não religa");
    assert.equal(b.token(), "");
  });

  // ---------- telas sem a cobertura (desbloquear e entrar): não sobra registro da ponte ----------
  bloco("telas sem a cobertura (desbloquear e entrar): não sobra registro da ponte", async () => { for (const pagina of ["/desbloquear", "/entrar"]) {
    const { aba, armazenamento } = navegador();
    armazenamento.set("firmopolis.ponte", TOKEN);
    const t = aba({ pagina, coberta: false, semPonte: true, registrar: SEMENTE });
    const d = t.atual;
    assert.equal(d.token(), "", "em " + pagina + " não sobra token");
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "nem o registro no armazenamento da aba");
    assert.equal(armazenamento.has("firmopolis.ponte"), false, "nem a chave compartilhada");
    await d.submeter("https://local.test/sair");
    assert.equal(d.token(), "");
    assert.equal(t.sessao.has("firmopolis.ponte"), false);
  } });

  // ---------- a geração muda: o token não atravessa, nem quando a própria aba mudou a preferência ----------
  bloco("a geração muda: o token não atravessa, nem quando a própria aba mudou a preferência", async () => { for (const [nome, girar] of [
    ["a própria aba cadastrou um dispositivo", s => { s.geracao = "g1-renovada"; }],
  ]) {
    const { aba } = navegador({ aoConfirmar: girar });
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    await a.preferencias();
    await a.cadastrar("Celular");
    assert.equal(a.status(), "Dispositivo cadastrado.", nome);
    assert.deepEqual(a.recargas, [], nome + ": a página não recarrega: a geração nova é a da operação");
    assert.equal(a.token(), "", nome + ": o token da geração anterior não fica");
    assert.equal(a.Ponte.situacao(), "desligada");
    assert.equal(a.guardado(), null);
    await a.pagehide();
    assert.equal(a.guardado(), null, "nem para a próxima carga");
  } });

  // ---------- uma aba antiga não mexe na aba da sessão nova ----------
  bloco("a aba antiga descobre a troca de conta: descarta o que era dela, sem avisar que a sessão terminou", async () => {
    const { aba, sessao, armazenamento, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    sessao.geracao = "g2";   // outra conta entrou em outra aba
    const t2 = aba();
    const b = t2.atual; await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "");
    let descartes = 0; b.ouvir("acesso:descartar", () => { descartes++; });
    await a.revalidar();
    await assentar();
    assert.deepEqual(a.recargas, [1], "a aba antiga recarrega");
    assert.equal(a.token(), ""); assert.ok(a.abertos[0].fechado);
    assert.equal(armazenamento.has("firmopolis-acesso-fim"), false, "ela não avisa: quem está na sessão nova não tem nada a descartar");
    assert.equal(b.token(), OUTRO, "a aba da sessão nova fica com o token dela");
    assert.equal(b.abertos.at(-1).fechado, undefined, "e com a ponte ligada");
    assert.equal(descartes, 0, "nem limpa os rascunhos dela");
  });
  bloco("e o aviso de fim de sessão diz de qual geração é: o de uma sessão antiga não descarta o token da nova", async () => {
    const { aba, sessao, armazenamento, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    sessao.geracao = "g2";
    const t2 = aba();
    const b = t2.atual; await b.pronta();
    b.Ponte.usarToken(OUTRO);
    a.AcessoSessao.descartarPonte();   // a aba antiga encerra a sessão dela
    await assentar();
    assert.ok(String(armazenamento.get("firmopolis-acesso-fim")).startsWith("g1:"), "o aviso traz a geração encerrada");
    assert.equal(b.token(), OUTRO, "a aba da sessão nova não descarta o token por um aviso da sessão antiga");
    assert.equal(b.navegacoes.length, 0);
    assert.equal(b.abertos.at(-1).fechado, undefined);
  });

  // ---------- desligar e religar antes de voltar pelo histórico ----------
  bloco("outro documento da mesma aba desligou e religou com outro token: o antigo que volta adota o token novo", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    b.campos.get("pt-desligar").click();
    assert.equal(b.Ponte.usarToken(OUTRO), "");
    const d = await t.voltar();
    assert.equal(d, a, "voltou o documento antigo");
    assert.equal(a.token(), OUTRO, "com o token que a aba tem agora, e o registro dele não foi apagado");
    assert.deepEqual([...a.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + OUTRO]);
    assert.equal(a.guardado(), null);
  });
  bloco("sem armazenamento: o documento antigo não tem como confirmar a continuidade, e a ponte fica desligada", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { setItem: true } });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    b.campos.get("pt-desligar").click();
    const d = await t.voltar();
    assert.equal(d, a);
    await d.concluir();
    assert.equal(a.token(), "", "sem registro para conferir, o token antigo não volta");
    assert.equal(a.abertos.length, 1, "nenhuma conexão nova");
  });

  // ---------- a ordem do navegador de verdade: quem volta recebe o pageshow antes de quem sai receber o pagehide ----------
  bloco("outro documento da mesma aba, mesma sessão: o registro que ele grava ao sair chega logo depois", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.abertos.length, 1, "o segundo documento adotou o registro");
    const d = await t.voltarReal();
    assert.equal(d, a, "voltou o documento antigo");
    assert.equal(a.token(), "", "sem registro na hora do pageshow, a ponte não liga com a memória antiga");
    a.tique();   // a espera pela saída: o registro que o documento que saiu gravou no pagehide
    for (let i = 0; i < 100 && (a.classes.has("acesso-coberto") || a.abertos.at(-1)?.fechado !== undefined); i++) await solta();
    assert.equal(a.token(), TOKEN, "e adota o registro que o documento que saiu gravou");
    assert.deepEqual([...a.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + TOKEN]);
    assert.equal(a.guardado(), null);
  });
  bloco("e desligar e religar com outro token: o antigo que volta adota o token novo, não o que ficou na memória dele", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    b.campos.get("pt-desligar").click();
    assert.equal(b.Ponte.usarToken(OUTRO), "");
    const d = await t.voltarReal();
    assert.equal(d, a);
    assert.equal(a.token(), "");
    a.tique();
    for (let i = 0; i < 100 && (a.classes.has("acesso-coberto") || a.abertos.at(-1)?.fechado !== undefined); i++) await solta();
    assert.equal(a.token(), OUTRO);
    assert.deepEqual([...a.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + OUTRO]);
    assert.equal(a.guardado(), null);
  });

  // ---------- duas cargas antes de a sessão ser confirmada: o registro pendente não se perde ----------
  bloco("duas cargas antes de a sessão ser confirmada: o registro pendente não se perde", async () => {
    const { aba, rede } = navegador();
    rede.ligada = false;   // sem rede: a primeira consulta falha e o registro fica pendente
    const t = aba({ registrar: SEMENTE });
    const a = t.atual;
    await solta(); await solta();
    assert.equal(a.guardado(), null, "a carga consumiu o registro");
    assert.equal(a.token(), "");
    const b = await t.recarregar();   // a segunda carga, antes de a sessão ser confirmada
    await solta(); await solta();
    assert.equal(b.guardado(), null, "a segunda carga também o consumiu");
    assert.equal(b.token(), "");
    rede.ligada = true;
    await b.revalidar();
    assert.equal(b.token(), TOKEN, "a segunda carga ainda encontra o registro da primeira");
    assert.equal(b.abertos.length, 1);
  });

  // ---------- sem token: a ponte não é procurada; colado, fica na memória ----------
  bloco("sem token: a ponte não é procurada; colado, fica na memória", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.abertos.length, 0, "sem token, a ponte nem é procurada");
    assert.match(a.Ponte.usarToken("nao-e-token"), /64 letras/);
    assert.equal(a.token(), "", "o que não é token não é guardado");
    assert.equal(a.Ponte.usarToken(" " + TOKEN.toUpperCase() + " "), "");
    assert.equal(a.abertos.length, 1);
    assert.equal(a.token(), TOKEN);
    assert.equal(a.guardado(), null, "colado: o token não vai para o armazenamento");
  });

  // ---------- sem crypto.randomUUID: o descarte não quebra e a página ainda vai para o entrar ----------
  bloco("sem crypto.randomUUID: o descarte não quebra e a página ainda vai para o entrar", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE, semUUID: true });
    const a = t.atual; await a.pronta();
    sessao.ativa = false;
    await a.revalidar();
    assert.deepEqual(a.navegacoes, ["/entrar"]);
    assert.equal(a.token(), ""); assert.equal(a.guardado(), null);
  });

  bloco("o aviso de fim de sessão chega durante a primeira consulta: o registro da sessão encerrada não é adotado", async () => {
    const { aba, sessao, rede, assentar, soltar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    rede.segura = true;   // a primeira consulta da segunda aba fica em andamento
    rede.sobrevive = true;   // a resposta já estava a caminho: chega mesmo depois do cancelamento
    const t2 = aba({ registrar: SEMENTE });
    const b = t2.atual;
    await solta(); await solta();
    assert.equal(rede.presos.length, 1, "a primeira consulta da segunda aba está em andamento");
    await a.submeter("https://local.test/sair");   // a primeira aba encerra a sessão
    await assentar();
    assert.equal(b.token(), "", "o registro da sessão encerrada não é adotado");
    assert.equal(b.abertos.length, 0, "a ponte não liga");
    assert.equal(rede.presos.length, 2, "a consulta foi invalidada e uma nova foi pedida");
    soltar(1);   // a resposta da primeira consulta (a sessão ainda estava ativa quando ela saiu) chega
    for (let i = 0; i < 20; i++) await solta();
    assert.ok(b.classes.has("acesso-coberto"), "a resposta antiga não decide: a tela continua coberta");
    assert.deepEqual(b.navegacoes, []);
    soltar();   // a resposta da consulta nova: a sessão terminou
    for (let i = 0; i < 50 && !b.navegacoes.length; i++) await solta();
    assert.deepEqual(b.navegacoes, ["/entrar"], "a página confirma de novo: a sessão terminou");
    assert.equal(b.token(), ""); assert.equal(b.abertos.length, 0);
    assert.equal(sessao.ativa, false);
  });
  bloco("sem rede na primeira consulta: o aviso de fim ainda descarta o registro pendente, e o pagehide não o grava de novo", async () => {
    const { aba, assentar } = navegador();
    const t1 = aba({ registrar: SEMENTE });
    const a = t1.atual; await a.pronta();
    const t2 = aba({ registrar: SEMENTE });
    const b = t2.atual;
    b.semRede(true);   // a primeira consulta da segunda aba falha
    await b.revalidar();
    assert.equal(b.token(), "");
    await a.submeter("https://local.test/sair");
    await assentar();
    await b.pagehide();
    assert.equal(t2.sessao.has("firmopolis.ponte"), false, "o pagehide não regrava o registro da sessão encerrada");
  });

  bloco("o registro gravado depois da espera (o pagehide de quem sai atrasou) é examinado pela vigia local", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    // a volta: o pageshow de a vem antes do pagehide de b; desta vez o pagehide de b demora mais que a espera
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow: a saída de quem sai ainda não chegou
    for (let i = 0; i < 45; i++) anterior.tique();   // a espera termina sem notícia: a ponte fica desligada
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(anterior.token(), "", "sem notícia de quem saiu, nada é adotado");
    anterior.intervalo();   // a vigia local de 5 s: a saída ainda não chegou
    assert.equal(anterior.guardado(), null, "e o armazenamento continua sem registro");
    await atual.sair("padrao", true); atual.congelar();   // o pagehide tardio: o registro é gravado agora
    assert.equal(anterior.guardado(), REGISTRO, "o registro está no armazenamento");
    anterior.intervalo();   // a vigia local de 5 s: a saída atrasada chegou
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(anterior.token(), TOKEN, "a ponte religa com o registro da saída atrasada");
    assert.equal(anterior.guardado(), null, "e o registro sai do armazenamento");
    assert.deepEqual([...anterior.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + TOKEN]);
  });
  bloco("outra navegação durante a espera: o registro que a página que saiu gravou não é apagado por quem ainda não o examinou", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow de a: sem registro; a leitura fica adiada
    await atual.sair("padrao", true); atual.congelar();   // o pagehide de b grava o registro
    assert.equal(anterior.guardado(), REGISTRO);
    await anterior.pagehide();   // a sai antes de examinar o registro
    anterior.congelar();
    anterior.tique();   // a espera que ficou pendente dispara depois da saída
    assert.equal(t.sessao.get("firmopolis.ponte"), REGISTRO, "quem já saiu não examina o registro: ele fica para a próxima carga");
    const c = t.abrir({ pagina: "/" });
    assert.equal(c.guardado(), null, "a próxima carga o tira do armazenamento");
    await c.pronta();
    assert.equal(c.token(), TOKEN, "e adota o registro depois de conferir a sessão");
    assert.equal(c.abertos.length, 1);
  });
  bloco("quem sai antes de a saída de quem sai chegar: a espera que ficou pendente não examina o registro", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair: a espera pela saída de b começa
    await anterior.voltar();
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    await anterior.pagehide(); anterior.congelar();   // a sai sem armazenamento: não marca a própria saída
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    await atual.sair("padrao", true); atual.congelar();   // b sai depois: grava o registro e marca a saída
    assert.equal(t.sessao.get("firmopolis.ponte"), REGISTRO, "o registro de b está no armazenamento");
    anterior.tique();   // a espera que ficou pendente em a dispara
    assert.equal(t.sessao.get("firmopolis.ponte"), REGISTRO, "quem já saiu não examina o registro");
    const c = t.abrir({ pagina: "/" }); await c.pronta();
    for (let i = 0; i < 45; i++) c.tique();   // a espera de c termina sem notícia da saída de a
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(c.token(), "", "sem a marca de saída de quem saiu antes, a próxima carga não adota o registro");
    assert.equal(t.sessao.get("firmopolis.ponte"), REGISTRO, "e o registro continua no armazenamento, sem ser examinado");
  });
  bloco("um pageshow repetido (sem pagehide entre eles) cobre a tela e confere a sessão, sem começar outro período: a espera que já estava em andamento continua", async () => {
    const { aba, rede, soltar } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow: a espera pela saída de quem sai começa
    rede.segura = true;
    await anterior.voltar();   // outro pageshow, sem pagehide: não é uma volta e não recomeça o período, mas a tela não fica à mostra sem conferir a sessão
    assert.equal(rede.presos.length, 1, "o pageshow repetido confere a sessão de novo");
    assert.ok(anterior.classes.has("acesso-coberto"), "e a tela continua coberta enquanto a resposta não chega");
    rede.segura = false; soltar();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.classes.has("acesso-coberto"), false, "a tela descobre quando a sessão é confirmada");
    await atual.sair("padrao", true); atual.congelar();   // o pagehide de b grava o registro e marca a saída
    anterior.tique();
    for (let i = 0; i < 100 && (anterior.classes.has("acesso-coberto") || anterior.token() !== TOKEN); i++) await solta();
    assert.equal(anterior.token(), TOKEN, "o registro é adotado");
    assert.equal(anterior.guardado(), null);
    assert.equal(t.sessao.get("firmopolis.ponte-ordem"), "4", "o período que voltou não foi numerado de novo");
  });

  bloco("a leitura da ordem falha: o período não começa, o registro não é adotado, e é examinado quando o armazenamento volta", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { getItem: ["firmopolis.ponte-ordem"] } });
    const a = t.atual;
    await a.pronta();
    assert.equal(a.token(), "", "sem o contador de períodos, o registro não é adotado: a ponte fica desligada");
    assert.equal(a.abertos.length, 0);
    assert.equal(a.guardado(), REGISTRO, "e o que não pôde ser conferido fica no armazenamento");
    a.falhar("getItem", false);
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.guardado(), null, "quando o armazenamento volta, o registro é lido");
    assert.equal(a.token(), TOKEN, "e adotado depois de conferir a sessão");
    assert.equal(a.abertos.length, 1);
  });
  bloco("a leitura do registro falha: a ponte fica desligada, e o registro é examinado quando o armazenamento volta", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { getItem: ["firmopolis.ponte"] } });   // só a leitura do registro falha: o contador de períodos é lido
    const a = t.atual;
    await a.pronta();
    assert.equal(a.token(), "", "com a leitura do registro indisponível, a ponte não liga");
    assert.equal(a.abertos.length, 0);
    a.falhar("getItem", false);
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), TOKEN, "quando o armazenamento volta, o registro é examinado");
    assert.equal(a.abertos.length, 1);
    assert.equal(a.guardado(), null);
  });
  bloco("um token colado antes de a passagem terminar não é substituído pelo registro do período anterior", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { getItem: true } });   // a carga não consegue ler o armazenamento: o período não começa
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), "", "sem armazenamento na carga, a ponte fica desligada");
    a.falhar("getItem", false);
    assert.equal(a.Ponte.usarToken(OUTRO), "", "cola outro token");
    assert.equal(a.token(), OUTRO);
    a.intervalo();   // a vigia de 5 s começa a passagem e lê o registro do período anterior
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), OUTRO, "o token colado neste período fica: o registro lido é mais antigo");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 1, "uma conexão só, com o token colado");
    assert.equal(a.guardado(), null, "e o registro lido sai do armazenamento");
    await a.pagehide();
    assert.deepEqual(JSON.parse(t.sessao.get("firmopolis.ponte")), { token: OUTRO, geracao: "g1", ordem: 2001 }, "a saída grava o token colado, com a ordem deste período");
  });
  bloco("um token colado sem ordem (com outro período ativo) não é substituído pelo registro que a passagem lê depois", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "", "b liga outro token");
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    await anterior.voltar();   // pageshow sem armazenamento: o período de a não começa
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "sem armazenamento na volta, a ponte fica desligada");
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token dela, com b ainda ativo: a intenção fica sem ordem");
    await atual.sair("padrao", true); atual.congelar();   // b sai: grava o registro do token dele e marca a saída
    a.intervalo();   // a vigia de 5 s de a começa a passagem e lê o registro de b
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), TOKEN, "o token colado em a fica: o registro de b é mais antigo");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 1, "uma conexão só, com o token colado");
    assert.equal(a.guardado(), null, "e o registro lido sai do armazenamento");
    await a.pagehide();
    assert.deepEqual(JSON.parse(t.sessao.get("firmopolis.ponte")), { token: TOKEN, geracao: "g1", ordem: 3001 }, "a saída grava o token colado, com a ordem que a vigia completou");
  });
  bloco("a remoção falha ao ler o registro: ele ainda é adotado, e a cópia que ficou é limpa depois", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });
    const a = t.atual;
    await a.pronta();
    assert.equal(a.token(), TOKEN, "a leitura funcionou: o registro é adotado depois de conferir a sessão");
    assert.equal(a.abertos.length, 1);
    assert.equal(a.guardado(), REGISTRO, "a remoção falhou: a cópia continua no armazenamento");
    a.falhar("removeItem", false);
    a.intervalo();
    await solta(); await solta();
    assert.equal(a.guardado(), null, "a vigia local limpa a cópia");
    assert.equal(a.token(), TOKEN, "sem trocar o token da tela");
    assert.equal(a.abertos.length, 1);
  });
  bloco("a remoção falha ao descartar: o descarte não está concluído, e a limpeza é repetida quando o armazenamento volta", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    t.sessao.set("firmopolis.ponte", REGISTRO);   // um registro que chegou depois da última leitura
    sessao.ativa = false;
    a.falhar("removeItem");
    await a.revalidar();
    assert.deepEqual(a.navegacoes, ["/entrar"]);
    assert.equal(a.guardado(), REGISTRO, "a remoção falhou: o registro continua no armazenamento");
    a.falhar("removeItem", false);
    a.intervalo();
    for (let i = 0; i < 50 && a.guardado() !== null; i++) await solta();
    assert.equal(a.guardado(), null, "a vigia local repete a limpeza");
    assert.equal(a.token(), "");
  });
  bloco("desligar com o armazenamento indisponível: o registro que a remoção não apagou não religa a ponte", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    t.sessao.set("firmopolis.ponte", REGISTRO);   // um registro que chegou depois da última leitura
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "", "desligou: o token sai da memória");
    assert.equal(a.guardado(), REGISTRO, "a remoção falhou: o registro continua no armazenamento");
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    a.intervalo();
    for (let i = 0; i < 100 && a.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(a.token(), "", "o registro que ficou não religa a ponte");
    assert.equal(a.guardado(), null, "e sai do armazenamento");
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2001", "o desligamento é gravado quando o armazenamento volta");
  });

  bloco("outra conta entra entre a confirmação e a consulta: a interface da conta anterior é descartada, e a página recarrega", async () => {
    const { aba } = navegador({ aoConfirmar: s => { s.geracao = "g1-renovada"; }, antesDoEstado: s => { if (s.geracao === "g1-renovada") s.geracao = "outra-conta"; } });
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    let descartes = 0; a.ouvir("acesso:descartar", () => { descartes++; });
    await a.preferencias();
    await a.cadastrar("Celular");
    assert.deepEqual(a.recargas, [1], "a página recarrega para a sessão nova");
    assert.equal(descartes, 1, "os dados da interface da conta anterior são descartados");
    assert.equal(a.token(), "");
    assert.equal(a.guardado(), null);
    assert.notEqual(a.status(), "Dispositivo cadastrado.", "não confirma o cadastro na conta nova");
  });

  bloco("desligar com o armazenamento indisponível e sair com ele de volta: o próximo documento não adota o registro anterior ao desligamento", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    t.sessao.set("firmopolis.ponte", REGISTRO);   // um registro que chegou depois da última leitura
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "", "desligou: o token sai da memória");
    assert.equal(a.guardado(), REGISTRO, "a remoção falhou: o registro continua no armazenamento");
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);   // o armazenamento volta antes de a página sair
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.token(), "", "o próximo documento não adota o registro anterior ao desligamento");
    assert.equal(b.abertos.length, 0);
    assert.equal(b.guardado(), null, "e o registro sai do armazenamento");
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2001", "o desligamento foi gravado na saída");
  });
  bloco("desligar com o armazenamento indisponível, religar e sair com ele de volta: o próximo documento adota o token novo", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "");
    assert.equal(a.Ponte.usarToken(OUTRO), "", "colado de novo com o armazenamento indisponível");
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.token(), OUTRO, "o documento seguinte adota o token colado depois do desligamento");
    assert.equal(b.abertos.length, 1);
    assert.equal(b.guardado(), null);
    assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "e o desligamento superado pelo token novo não é gravado");
  });
  // ---------- o desligamento de outro documento, sem ordem conhecida, não é desfeito por um token retido mais antigo ----------
  const desligarSemArmazenamento = async (b, esperado = REGISTRO) => {   // b tem o registro no armazenamento (a remoção falhou) e desliga sem armazenamento
    b.falhar("getItem"); b.falhar("setItem"); b.falhar("removeItem");
    b.campos.get("pt-desligar").click();
    assert.equal(b.token(), "", "desligou: o token sai da memória");
    assert.equal(b.guardado(), esperado, "a remoção falhou: o registro continua no armazenamento");
    b.falhar("getItem", false); b.falhar("setItem", false); b.falhar("removeItem", false);   // o armazenamento volta antes de a página sair
  };
  bloco("quem sai com o token retido depois de um desligamento de outro documento não grava o registro (o desligamento não é desfeito)", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token em a");
    const d = await t.navegar("/", { falhar: { getItem: true, setItem: true, removeItem: true } }); await d.pronta();   // d chega sem armazenamento: não lê o registro de a
    assert.equal(d.token(), "", "d não tem o que adotar");
    d.campos.get("pt-desligar").click();   // d desliga sem armazenamento: a ordem do desligamento fica desconhecida
    const atual = t.docs.pop(), anterior = t.atual;   // d sai sem armazenamento e fica congelado com o desligamento pendente
    await atual.sair("padrao", true); atual.congelar();
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);   // o armazenamento volta para a
    await anterior.voltar();   // a volta: adota o próprio registro, que ficou no armazenamento
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(a.token(), TOKEN, "a adotou o registro");
    atual.falhar("getItem", false); atual.falhar("setItem", false); atual.falhar("removeItem", false);
    await atual.voltar();   // d volta do histórico antes de a sair: o desligamento dele é gravado agora
    await anterior.pagehide();   // a sai com o token retido
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "o token retido antes do desligamento de outro documento não sai");
    assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "sem ordem determinável, o desligamento não é gravado");
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "3", "e a passagem fica marcada como interrompida (sem retroceder a quebra do período 3)");
    await atual.pagehide(); atual.congelar();   // d sai: a saída dele é marcada
    const c = t.abrir({ pagina: "/" }); await c.pronta();
    assert.equal(c.token(), "", "e o próximo documento não religa");
    assert.equal(c.abertos.length, 0);
  });
  bloco("período desconhecido na carga: desligar com o armazenamento indisponível não deixa o registro anterior voltar", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { getItem: true } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), "", "sem conseguir ler o contador, o registro não é adotado");
    assert.equal(a.Ponte.usarToken(OUTRO), "", "cola outro token");
    a.falhar("setItem"); a.falhar("removeItem");
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "");
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o registro anterior ao desligamento não é adotado");
    assert.equal(a.guardado(), null, "e sai do armazenamento");
    assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "sem ordem determinável, o desligamento não é gravado: a passagem fica bloqueada");
  });
  bloco("desligar sem conseguir gravar o desligamento e sair assim: a cópia que sobreviveu não volta a ser elegível quando a página volta", async () => {
    for (const ordem of ["voltar", "voltarReal"]) {
      const { aba } = navegador();
      const t = aba({ registrar: SEMENTE });
      const a = t.atual; await a.pronta();
      t.sessao.set("firmopolis.ponte", REGISTRO);   // um registro que chegou depois da última leitura
      a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
      a.campos.get("pt-desligar").click();
      assert.equal(a.token(), "");
      const b = await t.navegar("/"); await b.pronta();   // a sai com o armazenamento indisponível; b já lê o armazenamento
      a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);   // o armazenamento volta enquanto a está congelada
      const d = await t[ordem]();
      assert.equal(d, a, ordem);
      await d.concluir();
      assert.equal(a.token(), "", ordem + ": o documento que desligou não adota a cópia anterior ao desligamento");
      assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2001", ordem + ": e o desligamento é gravado quando o armazenamento volta");
    }
  });
  bloco("telas sem a cobertura: a limpeza é repetida quando o armazenamento volta, e o registro que chega depois sai", async () => {
    for (const pagina of ["/desbloquear", "/entrar"]) {
      const { aba } = navegador();
      const t = aba({ pagina, coberta: false, registrar: SEMENTE, falhar: { removeItem: true } });
      const a = t.atual;
      assert.equal(a.guardado(), REGISTRO, pagina + ": a remoção falhou na carga: o registro continua lá");
      a.falhar("removeItem", false);
      a.intervalo();
      assert.equal(a.guardado(), null, pagina + ": a vigia local repete a limpeza");
      t.sessao.set("firmopolis.ponte", REGISTRO);   // o pagehide do escritório, depois do pageshow desta tela
      await a.voltar();
      assert.equal(a.guardado(), null, pagina + ": ao voltar pelo histórico, o registro que chegou sai");
      t.sessao.set("firmopolis.ponte", REGISTRO);
      a.intervalo();
      assert.equal(a.guardado(), null, pagina + ": e a vigia local o tira");
    }
  });
  bloco("desligar com o armazenamento indisponível e sair com ele de volta, com a ordem da aba em 3000: o próximo documento não adota o registro anterior ao desligamento", async () => {
    const { aba } = navegador();
    const registro = JSON.stringify({ token: TOKEN, geracao: "g1", ordem: 3001 });
    const t = aba({ registrar: { "firmopolis.ponte": registro, "firmopolis.ponte-ordem": "3", "firmopolis.ponte-saida": "3" } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    t.sessao.set("firmopolis.ponte", registro);   // um registro que chegou depois da última leitura
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "");
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);   // o armazenamento volta antes de a página sair
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.token(), "", "o próximo documento não adota o registro anterior ao desligamento");
    assert.equal(b.abertos.length, 0);
    assert.equal(b.guardado(), null, "e o registro sai do armazenamento");
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "4001", "o desligamento foi gravado na saída");
  });
  // ---------- rodada 7: a ordem das intenções e a espera pela saída do período anterior ----------
  bloco("R6-1: quem volta não adota o registro nem abre conexão com o token desligado, mesmo que a confirmação termine antes de a saída de quem sai", async () => {
    const { aba, rede, soltar } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token em a");
    const b = await t.navegar("/", { falhar: { removeItem: true } }); await b.pronta();   // b adota o registro de a, e a remoção falha
    assert.equal(b.token(), TOKEN);
    await desligarSemArmazenamento(b, REGISTRO);   // b desliga sem armazenamento, e o armazenamento volta antes de b sair
    rede.segura = true;   // a consulta de quem volta fica em andamento
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow de a, antes do pagehide de b (a ordem do Chrome)
    soltar();   // a confirmação que estiver em andamento termina agora, antes de b gravar o desligamento
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.token(), "", "o token desligado não é adotado");
    assert.ok(anterior.abertos.every(x => x.fechado), "nenhuma conexão aberta com o token desligado");
    await atual.sair("padrao", true); atual.congelar();   // pagehide de b: o desligamento é gravado
    anterior.tique();
    soltar();   // a consulta que começou depois da saída termina: a decisão final é conferida
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(anterior.classes.has("acesso-coberto"), false, "a sessão foi confirmada de novo");
    assert.equal(anterior.token(), "", "e a ponte continua desligada depois da saída");
    assert.ok(anterior.abertos.every(x => x.fechado), "nenhuma conexão aberta, em momento algum");
  });
  bloco("R6-2: o desligamento antigo que ficou pendente em um documento congelado não invalida o token ligado depois em outro documento", async () => {
    for (const ordem of ["saiuAntes", "saiuDepois"]) {
      const { aba } = navegador();
      const t = aba();
      const a = t.atual; await a.pronta();
      assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token em a");
      a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
      a.campos.get("pt-desligar").click();   // a desliga sem armazenamento
      assert.equal(a.token(), "");
      const b = await t.navegar("/"); await b.pronta();   // a sai com o armazenamento indisponível: o desligamento fica pendente em a
      assert.equal(b.token(), "", "b não tem o que adotar");
      assert.equal(b.Ponte.usarToken(OUTRO), "", "o usuário liga outro token em b");
      a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);   // o armazenamento volta enquanto a está congelada
      let d;
      if (ordem === "saiuAntes") d = await t.voltar();   // o pagehide de b e depois o pageshow de a
      else { const atual = t.docs.pop(), anterior = t.atual; await anterior.voltar(); await atual.sair("padrao", true); atual.congelar(); anterior.tique(); d = anterior; }
      for (let i = 0; i < 100 && d.classes.has("acesso-coberto"); i++) await solta();
      assert.equal(d, a, ordem);
      assert.equal(a.token(), OUTRO, ordem + ": o token ligado depois do desligamento antigo vale");
      assert.deepEqual([...a.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + OUTRO]);
    }
  });
  bloco("R6-3: trocar o token direto: quem volta adota o token novo, não a cópia do anterior", async () => {
    const { aba, rede, soltar } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    const b = await t.navegar("/", { falhar: { removeItem: true } }); await b.pronta();   // b adota o registro de a, e a remoção falha
    assert.equal(b.token(), TOKEN);
    assert.equal(b.Ponte.usarToken(OUTRO), "", "troca o token direto em b");
    rede.segura = true;
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow de a, antes do pagehide de b
    soltar();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.token(), "", "a cópia do token anterior não é adotada");
    assert.ok(anterior.abertos.every(x => x.fechado), "nenhuma conexão aberta com o token anterior");
    await atual.sair("padrao", true); atual.congelar();
    anterior.tique();
    soltar();   // a consulta que só começou depois da saída é liberada
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(anterior.token(), OUTRO, "depois da saída, quem volta adota o token novo");
    assert.deepEqual([...anterior.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + OUTRO]);
  });
  bloco("R6-4: a adoção que ficou adiada (sem armazenamento na reconfirmação) avisa a ponte quando a tela já está descoberta", async () => {
    const { aba, rede, soltar } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    rede.segura = true;   // a consulta de b fica em andamento: o registro já foi lido, e a adoção espera a sessão
    const b = await t.navegar("/");
    await solta(); await solta();
    assert.equal(rede.presos.length, 1, "a consulta de b está em andamento");
    b.falhar("getItem");   // o armazenamento falha na hora de adotar
    soltar();
    for (let i = 0; i < 100 && b.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(b.token(), "", "sem armazenamento na reconfirmação, a adoção fica adiada");
    assert.ok(!b.classes.has("acesso-coberto"), "e a tela é descoberta sem token");
    rede.segura = false;
    b.falhar("getItem", false);
    b.intervalo();   // a vigia de 5 s: a consulta seguinte adota
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(b.token(), TOKEN, "a adoção acontece com a tela já descoberta");
    assert.equal(b.abertos.filter(x => !x.fechado).length, 1, "e a ponte é avisada: ela conecta");
  });
  bloco("quem volta espera a saída de quem sai: o registro só é lido depois, e a tela fica coberta até lá", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    const b = await t.navegar("/"); await b.pronta();
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow de a, antes do pagehide de b
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.token(), "", "sem ler o registro antes da saída de quem sai");
    assert.ok(anterior.classes.has("acesso-coberto"), "a tela continua coberta enquanto a saída não chega");
    await atual.sair("padrao", true); atual.congelar();   // pagehide de b: o registro é gravado e a saída é marcada
    assert.notEqual(anterior.guardado(), null, "o registro de b está no armazenamento");
    anterior.tique();
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(anterior.token(), TOKEN, "depois da saída, o registro é lido e adotado");
    assert.deepEqual([...anterior.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + TOKEN]);
  });
  bloco("sem notícia de quem saiu (a saída não é marcada): a espera termina, e a ponte fica desligada", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    const b = await t.navegar("/"); await b.pronta();
    const atual = t.docs.pop(), anterior = t.atual;
    await anterior.voltar();   // pageshow de a; o pagehide de b não acontece
    for (let i = 0; i < 60; i++) anterior.tique();
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.ok(!anterior.classes.has("acesso-coberto"), "a espera termina");
    assert.equal(anterior.token(), "", "e a ponte fica desligada");
  });
  bloco("a saída atrasada de um período sem número não grava registro nem marca de saída; o desligamento pendente vale a partir do período seguinte", async () => {
    for (const desliga of [false, true]) for (const outroNumerado of [true, false]) for (const colaDepois of outroNumerado ? [false, true] : [false]) {   // colar depois só faz diferença com outro período ativo
      const { aba } = navegador();
      const t = aba({ falhar: { getItem: true } });
      const a = t.atual; await a.pronta();
      if (!colaDepois) {   // as intenções acontecem com o armazenamento indisponível
        assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token com o armazenamento indisponível");
        if (desliga) { a.campos.get("pt-desligar").click(); assert.equal(a.token(), ""); }
      }
      a.falhar("getItem", false);
      const atual = t.docs.pop();
      const b = t.abrir(outroNumerado ? { pagina: "/", falhar: {} } : { pagina: "/" }); await b.pronta();   // outro documento começa antes de a sair (a ordem do Chrome); com o armazenamento de volta, ele ganha o número do período
      if (colaDepois) {   // as intenções acontecem com o armazenamento de volta e o outro documento ativo
        assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token com o armazenamento de volta, com o outro documento ativo");
        if (desliga) { a.campos.get("pt-desligar").click(); assert.equal(a.token(), ""); }
      }
      await atual.pagehide(); atual.congelar();
      assert.equal(t.sessao.has("firmopolis.ponte"), false, "sem número de período, o registro não sai");
      assert.equal(t.sessao.has("firmopolis.ponte-saida"), false, "nem a marca de saída");
      assert.equal(b.token(), "", "e quem entrou não adota nada");
      if (desliga && outroNumerado && colaDepois) assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2000", "com o contador legível na hora da intenção, o desligamento vale a partir do período seguinte");
      else if (desliga) {
        assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "sem o contador na hora da intenção, o desligamento não é gravado");
        assert.equal(t.sessao.get("firmopolis.ponte-quebra"), outroNumerado ? "1" : "?", outroNumerado ? "o período numerado substituiu '?' por '1' e a saída atrasada de a não regrava '?'" : "e a passagem fica marcada como interrompida");
      }
      else assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "sem desligamento, nada é gravado");
    }
  });
  bloco("desligar e ligar de novo no mesmo período: o registro posterior ao desligamento vale", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    a.campos.get("pt-desligar").click();
    assert.equal(a.Ponte.usarToken(OUTRO), "");
    await a.pagehide();
    const b = t.abrir({ pagina: "/" }); await b.pronta();
    assert.equal(b.token(), OUTRO, "o token ligado depois do desligamento vale");
    assert.equal(b.abertos.filter(x => !x.fechado).length, 1);
  });
  bloco("a vigia local: o registro mais recente que chega tarde troca o token da tela; um desligamento posterior descarta o token retido", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    t.sessao.set("firmopolis.ponte", JSON.stringify({ token: TOKEN, geracao: "g1", ordem: 1001 }));   // a mesma intenção, de novo
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), TOKEN, "o mesmo token não troca a tela");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 1, "nem abre outra conexão");
    t.sessao.set("firmopolis.ponte", JSON.stringify({ token: OUTRO, geracao: "g1", ordem: 3001 }));   // uma intenção mais recente
    a.intervalo();
    for (let i = 0; i < 100 && a.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(a.token(), OUTRO, "a vigia troca para o token mais recente");
    assert.deepEqual([...a.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + OUTRO]);
    t.sessao.set("firmopolis.ponte-desligou", "4000");   // desligaram depois do token retido
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "a vigia descarta o token desligado depois");
    assert.ok(a.abertos.every(x => x.fechado), "e a conexão fecha");
  });
  // ---------- rodada 8: os achados da revisão da rodada 7 ----------
  bloco("R7-1: com o armazenamento indisponível desde a carga, a vigia de 5 s continua conferindo a sessão", async () => {
    const { aba, sessao } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { getItem: true } });
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token com o armazenamento indisponível");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 1, "a ponte liga com a sessão ativa");
    const consultas = a.chamadas.filter(c => c.url === "/api/acesso/estado").length;
    for (let i = 0; i < 4; i++) { a.intervalo(); for (let j = 0; j < 20; j++) await solta(); }
    assert.ok(a.chamadas.filter(c => c.url === "/api/acesso/estado").length > consultas, "a vigia consulta a sessão mesmo sem armazenamento");
    sessao.ativa = false;   // a sessão termina (outra aba saiu da conta)
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.navegacoes.at(-1), "/entrar", "a sessão que terminou leva a página ao login");
    assert.ok(a.abertos.every(x => x.fechado), "e a ponte fecha");
    assert.equal(a.token(), "");
  });
  bloco("R7-2: a consulta que começou antes de o registro ser lido não autoriza o token quando a sessão termina nesse meio-tempo", async () => {
    const { aba, sessao, rede, soltar } = navegador();
    rede.segura = true;   // a consulta inicial fica em andamento
    const t = aba({ registrar: SEMENTE, falhar: { getItem: true } });   // a carga não lê o armazenamento: o registro fica para depois
    const a = t.atual;
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(rede.presos.length, 1, "a consulta inicial está em andamento");
    sessao.ativa = false;   // outra aba encerra a sessão
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");   // e avisa
    for (let i = 0; i < 20; i++) await solta();
    a.falhar("getItem", false);   // o armazenamento volta
    a.intervalo();   // a vigia lê o registro
    for (let i = 0; i < 20; i++) await solta();
    soltar();   // as respostas chegam agora: a da consulta inicial (que não decide mais) e a da confirmação nova
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o token não é adotado com uma resposta anterior ao fim da sessão");
    assert.equal(a.abertos.length, 0, "nenhuma conexão é aberta");
    assert.equal(a.navegacoes.at(-1), "/entrar", "e a página vai para o login");
  });
  bloco("R7-2: o aviso de fim de sessão que chega antes de a geração ser conhecida vale quando a consulta responde", async () => {
    const { aba, sessao, rede, soltar } = navegador();
    rede.segura = true;
    const t = aba({ registrar: SEMENTE, falhar: { getItem: true } });
    const a = t.atual;
    for (let i = 0; i < 20; i++) await solta();
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");   // outra aba encerra a sessão; este documento ainda não conhece a geração
    for (let i = 0; i < 20; i++) await solta();
    a.falhar("getItem", false);
    a.intervalo();   // a vigia lê o registro e pede uma confirmação nova
    for (let i = 0; i < 20; i++) await solta();
    soltar();   // a confirmação chega: o servidor ainda responde que a sessão está ativa (o pedido de saída não foi processado)
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o aviso de fim vale: o token não é adotado");
    assert.equal(a.abertos.length, 0, "nenhuma conexão é aberta");
    assert.equal(rede.presos.length, 1, "a sessão é confirmada de novo depois do aviso");
    sessao.ativa = false;   // o servidor processa a saída
    soltar();   // a consulta que já estava em andamento responde com o estado antigo
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "a resposta antiga não religa a ponte");
    assert.equal(a.abertos.length, 0, "nenhuma conexão é aberta");
    a.intervalo();   // a vigia confere de novo, agora com a sessão encerrada
    for (let i = 0; i < 20; i++) await solta();
    soltar();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.navegacoes.at(-1), "/entrar", "e a página vai para o login");
  });
  bloco("R7-3: desligar com a gravação do desligamento falhando e a leitura voltando: a vigia não adota o registro antigo", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });   // a remoção da carga falha: a cópia do registro fica no armazenamento
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN, "a carga adotou o registro");
    a.falhar("removeItem"); a.falhar("setItem", ["firmopolis.ponte-desligou"]);   // a remoção do registro falha e o desligamento não pode ser gravado
    a.campos.get("pt-desligar").click();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "desligou");
    assert.ok(a.abertos.every(x => x.fechado), "a ponte fechou");
    a.falhar("removeItem", false);   // a leitura e a remoção voltam; a gravação do desligamento continua falhando
    a.intervalo();   // a vigia lê o registro que ficou no armazenamento
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o registro antigo não é adotado: o desligamento deste documento ainda vale");
    assert.ok(a.abertos.every(x => x.fechado), "nenhuma conexão abre");
    assert.equal(a.guardado(), null, "o registro lido sai do armazenamento");
  });
  bloco("R7-3: quem volta sem armazenamento, cola um token, desliga e recupera o armazenamento: a espera pela saída não adota o registro antigo", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token");
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.token(), TOKEN, "b herda o token de a");
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    anterior.falhar("getItem"); anterior.falhar("setItem"); anterior.falhar("removeItem");
    await anterior.voltar();   // pageshow sem armazenamento: o período de a não começa
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.Ponte.usarToken(OUTRO), "", "a cola outro token, sem ordem");
    anterior.campos.get("pt-desligar").click();   // e desliga: o desligamento fica pendente
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.token(), "", "desligou");
    anterior.falhar("getItem", false); anterior.falhar("removeItem", false); anterior.falhar("setItem", ["firmopolis.ponte-desligou"]);   // o armazenamento volta, menos a gravação do desligamento
    anterior.intervalo();   // a vigia de a começa a espera pela saída de b
    await atual.sair("padrao", true); atual.congelar();   // b sai: grava o registro do token dele e marca a saída
    anterior.tique();   // a espera de a vê a saída
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(anterior.token(), "", "o registro de b não é adotado: o desligamento de a ainda vale");
    assert.ok(anterior.abertos.every(x => x.fechado), "nenhuma conexão abre com o token desligado");
  });
  bloco("R7-4: a gravação do contador falha: o período fica sem número, e o documento seguinte não herda a ordem do desligamento", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { setItem: ["firmopolis.ponte-ordem"], removeItem: true } });   // sem período nem remoção: a cópia fica e a não adota automaticamente
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), "", "sem número de período nem consumo do registro, a não adota automaticamente");
    assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token manualmente");
    a.campos.get("pt-desligar").click();   // desliga: sem número de período, o desligamento vale a partir do próximo período
    for (let i = 0; i < 20; i++) await solta();
    await a.pagehide();   // a saída: o desligamento vale a partir do próximo período; sem número, não há registro nem marca de saída
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2000", "o desligamento sem número de período vale a partir do próximo");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    assert.equal(b.token(), "", "o documento seguinte não adota o registro anterior ao desligamento");
    assert.equal(b.Ponte.usarToken(OUTRO), "", "e liga outro token, com a ordem do período seguinte");
    b.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(b.token(), OUTRO, "que não é cancelado pela ordem do desligamento anterior");
    assert.equal(b.abertos.filter(x => !x.fechado).length, 1);
  });
  bloco("R7-4: mil intenções no mesmo período: a ordem não invade o período seguinte, e desligar ainda vence", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    for (let i = 0; i < 999; i++) a.AcessoSessao.guardarPonte(i % 2 ? TOKEN : OUTRO);   // 999 trocas de token
    a.AcessoSessao.guardarPonte(TOKEN);   // a milésima troca
    assert.equal(a.token(), OUTRO, "o período não comporta mais intenções: a troca não é aceita");
    a.campos.get("pt-desligar").click();   // desligar ainda vale
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "desligou");
    await a.pagehide();
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2999", "o desligamento vale a partir da última intenção do período, sem invadir o seguinte");
    const b = t.abrir({ pagina: "/" }); await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "", "o documento seguinte liga com a ordem do período seguinte");
    b.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(b.token(), OUTRO, "sem ser cancelado pela ordem do período anterior");
  });
  bloco("R7-5: quem sai sem ter lido o armazenamento e com o desligamento sem gravar marca a passagem como interrompida: a página seguinte não adota o registro antigo", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });   // a adota o registro e a remoção falha: a cópia fica
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    const b = t.abrir({ pagina: "/", falhar: { removeItem: true, setItem: ["firmopolis.ponte-desligou"] } });   // b chega antes de a sair: não há marca de saída
    for (let i = 0; i < 45; i++) b.tique();   // a espera de b termina sem notícia da saída de a
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(b.token(), "", "sem a marca de saída, b não lê o registro");
    b.campos.get("pt-desligar").click();   // b desliga, e o desligamento não pode ser gravado
    for (let i = 0; i < 20; i++) await solta();
    await b.pagehide();
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "3", "a saída de b marca a passagem como interrompida");
    const c = t.abrir({ pagina: "/", falhar: {} }); await c.pronta();
    assert.equal(c.token(), "", "a página seguinte não adota o registro antigo");
    assert.equal(c.abertos.length, 0, "nem abre conexão");
  });
  bloco("a tela de login que sai antes da limpeza de 5 s leva junto o registro que chegou tarde", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    const login = t.abrir({ pagina: "/entrar", coberta: false, semPonte: true });   // a tela de login abre antes de o escritório sair
    await a.pagehide(true);   // o pagehide do escritório chega depois: grava o registro e a marca de saída
    assert.equal(t.sessao.get("firmopolis.ponte"), REGISTRO, "o registro chegou tarde à tela de login");
    await login.pagehide();   // a tela de login sai antes da próxima limpeza
    const b = t.abrir({ pagina: "/" }); await b.pronta();
    assert.equal(b.token(), "", "o registro que chegou tarde não é adotado pela página seguinte");
    assert.equal(b.abertos.length, 0);
  });
  bloco("um token colado sem ordem, com a vigia de 5 s antes da saída do documento anterior, não é substituído pelo registro que a espera lê", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "", "b liga outro token");
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    await anterior.voltar();   // pageshow sem armazenamento: o período de a não começa
    for (let i = 0; i < 20; i++) await solta();
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token dela, com b ainda ativo: a intenção fica sem ordem");
    a.intervalo();   // a vigia de a começa a espera pela saída de b, antes do pagehide de b
    await atual.sair("padrao", true); atual.congelar();   // b sai: grava o registro do token dele e marca a saída
    a.tique();   // a espera de a vê a saída
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), TOKEN, "o token colado em a fica: o registro de b é mais antigo");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 1, "uma conexão só, com o token colado");
  });
  bloco("R7-5: a gravação do registro falha na saída: a passagem fica marcada como interrompida e a página seguinte não adota a cópia antiga", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });   // a carga adota o registro e a remoção falha: a cópia fica
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN, "a carga adotou o registro");
    assert.equal(a.Ponte.usarToken(OUTRO), "", "cola outro token");
    for (let i = 0; i < 20; i++) await solta();
    a.falhar("setItem", ["firmopolis.ponte"]);   // a gravação do registro na saída falha
    await a.pagehide();
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "2", "a saída marca a passagem como interrompida");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    assert.equal(b.token(), "", "a cópia antiga não é adotada pela página seguinte");
    assert.equal(b.abertos.length, 0, "nem abre conexão");
  });
  // ---------- rodada 9: os achados da revisão da rodada 8 ----------
  bloco("R8-1: desligar com a leitura do contador falhando: o desligamento não ganha ordem inventada, e a vigia não adota o registro que o outro documento transmitiu", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token");
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "", "b troca por outro token");
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    a.falhar("getItem", ["firmopolis.ponte-ordem"]);   // só a leitura do contador falha em a
    await anterior.voltar();   // pageshow: sem o contador, o período de a não começa
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token dela");
    a.campos.get("pt-desligar").click();   // e desliga: sem o contador, a ordem do desligamento não pode ser determinada
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "desligou");
    await atual.sair("padrao", true); atual.congelar();   // b sai: grava o registro (2001) e marca a saída
    a.falhar("getItem", false);   // o armazenamento volta
    a.intervalo();   // a vigia de a lê o registro
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o registro de b não é adotado: a desligou explicitamente");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 0, "nenhuma conexão aberta");
    assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "o desligamento não foi gravado com uma ordem inventada");
  });
  bloco("R8-2: o documento intermediário que sai sem ler, sem a saída do anterior e sem token próprio, propaga a interrupção", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });   // a adota o registro e a remoção falha: a cópia fica
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    a.falhar("setItem");   // a desliga e sai sem conseguir gravar nada
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "");
    await a.pagehide();
    a.falhar("setItem", false);
    assert.equal(t.sessao.get("firmopolis.ponte-saida"), "1", "a não marcou a saída: a marca continua a do período 1");
    assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "nem o desligamento");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();   // b entra sem a saída de a
    for (let i = 0; i < 45; i++) b.tique();   // a espera de b termina sem notícia
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(b.token(), "", "sem a saída de a, b não adota o registro");
    await b.pagehide();   // b sai sem token próprio: a saída dele não pode legitimar o registro antigo
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "3", "b propaga a interrupção");
    const c = t.abrir({ pagina: "/", falhar: {} }); await c.pronta();
    assert.equal(c.token(), "", "a página seguinte não adota o registro anterior ao desligamento");
    assert.equal(c.abertos.length, 0, "nem abre conexão");
  });
  bloco("R8-3: a leitura da chave de quebra falha: o registro anterior à passagem interrompida não é adotado", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });   // a adota o registro e a remoção falha: a cópia fica
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    a.falhar("setItem", ["firmopolis.ponte-desligou"]);   // o desligamento não pode ser gravado
    a.campos.get("pt-desligar").click();
    await a.pagehide();   // a saída marca a quebra (2) e a saída
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "2");
    const b = t.abrir({ pagina: "/", falhar: { getItem: ["firmopolis.ponte-quebra"] } }); await b.pronta();   // b não consegue ler a quebra
    assert.equal(b.token(), "", "sem conseguir ler a quebra, b não adota o registro anterior a ela");
    assert.equal(b.abertos.length, 0, "nem abre conexão");
  });
  bloco("R8-3: sem conseguir gravar a quebra, a saída não é publicada: a página seguinte não adota o registro antigo", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    a.falhar("setItem", ["firmopolis.ponte-desligou", "firmopolis.ponte-quebra"]);   // nem o desligamento nem a quebra podem ser gravados
    a.campos.get("pt-desligar").click();
    await a.pagehide();
    assert.equal(t.sessao.get("firmopolis.ponte-saida"), "1", "sem a marca da interrupção, a saída não é publicada: a marca continua a do período 1");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    for (let i = 0; i < 45; i++) b.tique();   // b não vê a saída de a: a espera termina e a ponte fica desligada
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(b.token(), "", "a página seguinte não adota o registro anterior ao desligamento");
    assert.equal(b.abertos.length, 0);
  });
  bloco("R8-4: o aviso de fim de sessão de uma geração impede a adoção do registro dessa geração que chega depois", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token");
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.token(), TOKEN, "b herda o token de a");
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    await anterior.voltar();
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(a.token(), "", "a volta sem o registro: a ponte fica desligada");
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");   // outra aba encerra a sessão e avisa
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "a descarta o que era dela");
    await atual.sair("padrao", true); atual.congelar();   // b sai e grava o registro da sessão encerrada
    assert.notEqual(t.sessao.get("firmopolis.ponte"), null, "o registro de b está no armazenamento");
    const conexoes = a.abertos.length;
    a.tique();   // a espera de a vê a saída de b: a passagem é lida
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o registro da geração encerrada não é adotado");
    assert.equal(a.abertos.length, conexoes, "nenhuma conexão nova é aberta com o token da sessão encerrada");
  });
  bloco("R8-4: a remoção do registro falha durante o aviso de fim: a vigia seguinte não religa com a cópia", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });   // a carga adota o registro e a remoção falha: a cópia fica
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");   // outra aba encerra a sessão: o descarte não consegue remover a cópia
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "a descarta o token");
    assert.equal(a.guardado(), REGISTRO, "a cópia continua no armazenamento");
    a.falhar("removeItem", false);
    a.intervalo();   // a vigia seguinte lê a cópia
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "a cópia da sessão encerrada não é adotada");
    assert.equal(a.abertos.length, 1, "nenhuma conexão nova");
  });
  bloco("R8-5: no teto de intenções, usarToken recusa: a ponte não troca de token nem abre outra conexão", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    for (let i = 0; i < 999; i++) assert.equal(a.Ponte.usarToken(i % 2 ? TOKEN : OUTRO), "", "troca " + (i + 1));
    assert.equal(a.token(), OUTRO, "a última troca aceita");
    const conexoes = a.abertos.length;
    assert.match(a.Ponte.usarToken(TOKEN), /não pôde registrar/, "a milésima troca é recusada");
    assert.equal(a.token(), OUTRO, "o token da sessão continua o anterior");
    assert.equal(a.abertos.length, conexoes, "nenhuma conexão nova");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 1, "a conexão anterior permanece aberta após a recusa");
    assert.ok(!a.abertos.at(-1).fechado, "o WebSocket anterior não foi fechado");
    assert.deepEqual([...a.abertos.at(-1).protocolos], ["firmopolis.v1", "token." + OUTRO], "a conexão que ficou é a do token anterior");
    a.campos.get("pt-desligar").click();   // desligar ainda vale
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "desligou");
    assert.match(a.Ponte.usarToken(TOKEN), /não pôde registrar/, "e ligar de novo no teto também é recusado");
    assert.equal(a.abertos.filter(x => !x.fechado).length, 0, "a ponte não religa com o token recusado");
  });
  bloco("R8-6: sem número de período, o documento não retransmite na saída o registro que adotou", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { setItem: ["firmopolis.ponte-ordem"] } });   // a carga lê o registro, mas não consegue numerar o período
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN, "o registro que o período anterior deixou ainda é lido");
    await a.pagehide();
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "sem número de período, o registro não é retransmitido");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    assert.equal(b.token(), "", "a página seguinte não adota o registro");
    assert.equal(b.abertos.length, 0);
  });
  bloco("R8-6: o desligamento sem número de período não é recalculado com o contador que outro documento avançou", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token");
    const b = await t.navegar("/", { falhar: { setItem: ["firmopolis.ponte-ordem"] } }); await b.pronta();   // b não consegue numerar o período, mas adota o registro de a
    assert.equal(b.token(), TOKEN, "b adota o registro de a");
    b.falhar("setItem");   // b desliga sem conseguir gravar o desligamento
    b.campos.get("pt-desligar").click();
    assert.equal(b.token(), "");
    b.falhar("setItem", false);
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    await anterior.voltar();
    for (let i = 0; i < 100 && anterior.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(a.Ponte.usarToken(OUTRO), "", "a liga outro token: uma intenção posterior à de b");
    await atual.pagehide(); atual.congelar();   // b sai com a escrita de volta: o desligamento é gravado agora
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "2000", "vale o contador do momento da intenção, não o que a avançou");
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), OUTRO, "a intenção posterior de a não é cancelada pelo desligamento anterior");
  });
  bloco("R8-7: com o piso indisponível na hora da leitura, o registro fica pendente e é adotado quando o armazenamento volta", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { getItem: ["firmopolis.ponte"] } });   // a carga não consegue ler o registro
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), "");
    a.falhar("getItem", ["firmopolis.ponte-desligou"]);   // a vigia lê o registro, mas não o último desligamento
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.guardado(), null, "o registro foi lido");
    assert.equal(a.token(), "", "sem o piso, ele não é adotado");
    a.falhar("getItem", false);   // o armazenamento volta por inteiro
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), TOKEN, "e é adotado quando o piso pode ser determinado");
    assert.equal(a.abertos.length, 1);
  });
  bloco("R8-7: o token colado sem ordem, sem outra vigia antes da saída, sai com a ordem do período e a página seguinte o adota", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    const b = await t.navegar("/"); await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "", "b liga outro token");
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    a.falhar("getItem"); a.falhar("setItem"); a.falhar("removeItem");
    await anterior.voltar();   // pageshow sem armazenamento: o período de a não começa
    for (let i = 0; i < 20; i++) await solta();
    a.falhar("getItem", false); a.falhar("setItem", false); a.falhar("removeItem", false);
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token dela, com b ainda ativo: a intenção fica sem ordem");
    a.intervalo();   // a vigia de a começa a espera pela saída de b, antes do pagehide de b
    await atual.sair("padrao", true); atual.congelar();   // b sai: grava o registro do token dele e marca a saída
    a.tique();   // a espera de a vê a saída
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), TOKEN, "o token colado em a fica");
    await a.pagehide();   // a sai sem outra vigia: a ordem é completada na saída
    assert.equal(t.sessao.has("firmopolis.ponte-quebra"), false, "a passagem não se interrompeu");
    assert.deepEqual(JSON.parse(t.sessao.get("firmopolis.ponte")), { token: TOKEN, geracao: "g1", ordem: 3001 }, "o token colado sai com a ordem do período");
    const c = t.abrir({ pagina: "/" }); await c.pronta();
    assert.equal(c.token(), TOKEN, "e a página seguinte o adota");
    assert.equal(c.abertos.length, 1);
  });
  bloco("R9: a passagem interrompida sem número de período fica marcada: a página seguinte não adota o registro antigo e a substitui por uma quebra numerada", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { setItem: ["firmopolis.ponte-ordem"], removeItem: true } });   // sem período nem remoção: a cópia fica
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), "", "sem número de período nem remoção, a não adota automaticamente");
    assert.equal(a.Ponte.usarToken(TOKEN), "", "cola o token manualmente");
    a.falhar("setItem", ["firmopolis.ponte-desligou", "firmopolis.ponte-ordem"]);   // a desliga: nem o desligamento nem o contador podem ser gravados
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "");
    await a.pagehide();
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "?", "sem número de período, a interrupção fica marcada assim mesmo");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    assert.equal(b.token(), "", "a página seguinte não adota o registro antigo");
    assert.equal(b.abertos.length, 0);
    await b.pagehide();   // b, com número, substitui a marca por uma quebra numerada
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "2");
    const c = t.abrir({ pagina: "/", falhar: {} }); await c.pronta();
    assert.equal(c.token(), "", "e a seguinte continua sem adotar nada");
  });
  bloco("R7-1: com o bloqueio sem prazo (timeout_s 0), a vigia de 5 s sinaliza atividade em vez de consultar a sessão", async () => {
    const { aba, sessao } = navegador();
    sessao.timeout_s = 0;
    const t = aba();
    const a = t.atual; await a.pronta();
    for (let i = 0; i < 20; i++) await solta();
    const sinais = a.chamadas.filter(c => c.url === "/api/acesso/atividade").length;
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.ok(a.chamadas.filter(c => c.url === "/api/acesso/atividade").length > sinais, "a vigia sinaliza atividade");
  });
  bloco("o desligamento pendente entra no armazenamento assim que a passagem é lida, antes de qualquer adoção", async () => {
    const { aba } = navegador();
    const t = aba();
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "", "a cola o token");
    const b = await t.navegar("/"); await b.pronta();
    const atual = t.docs.pop(), anterior = t.atual;   // a volta antes de b sair
    await anterior.voltar();   // pageshow de a: a espera pela saída de b começa
    for (let i = 0; i < 20; i++) await solta();
    a.falhar("setItem", ["firmopolis.ponte-desligou"]);   // a desliga sem conseguir gravar o desligamento
    a.campos.get("pt-desligar").click();
    assert.equal(a.token(), "");
    assert.equal(t.sessao.has("firmopolis.ponte-desligou"), false, "o desligamento ficou pendente");
    a.falhar("setItem", false);   // a escrita volta
    await atual.sair("padrao", true); atual.congelar();   // b sai: grava o registro e marca a saída
    a.tique();   // a espera de a vê a saída: a passagem é lida
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(t.sessao.get("firmopolis.ponte-desligou"), "3001", "o desligamento pendente entrou no armazenamento antes da leitura");
    assert.equal(a.token(), "", "e o registro de b não é adotado");
  });
  // ---------- rodada 10: os achados da revisão da rodada 9 e lacunas de mutação ----------
  bloco("R9-1: registro que entra em pendente com piso indeterminado invalida consultas anteriores ao encerramento ou troca de geração", async () => {
    for (const [nome, mudar, verificar] of [
      ["encerramento da sessão", s => { s.ativa = false; }, a => assert.equal(a.navegacoes.at(-1), "/entrar", "vai para o login")],
      ["troca de geração", s => { s.geracao = "g2"; }, a => assert.equal(a.classes.has("acesso-coberto"), false, "abre direto na sessão nova sem adotar o token da antiga")],
    ]) {
      const { aba, sessao, rede, soltar } = navegador();
      rede.segura = true;
      const t = aba({ registrar: SEMENTE, falhar: { getItem: ["firmopolis.ponte"] } });
      const a = t.atual;
      for (let i = 0; i < 20; i++) await solta();
      assert.equal(rede.presos.length, 1, nome + ": consulta inicial retida antes da leitura");
      mudar(sessao);
      a.falhar("getItem", ["firmopolis.ponte-quebra"]);
      a.intervalo();
      for (let i = 0; i < 20; i++) await solta();
      a.falhar("getItem", false);
      rede.segura = false;
      soltar();
      for (let i = 0; i < 20; i++) await solta();
      assert.equal(a.token(), "", nome + ": a resposta anterior à leitura não autoriza o token");
      assert.equal(a.abertos.length, 0, nome + ": nenhum WebSocket é aberto");
      verificar(a);
    }
  });
  bloco("R9-2: registro de geração encerrada que chega após o aviso não é retransmitido na saída antes da resposta", async () => {
    const { aba, rede, soltar } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    const b = t.abrir({ pagina: "/" });
    for (let i = 0; i < 20; i++) await solta();
    b.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");
    for (let i = 0; i < 20; i++) await solta();
    await a.pagehide();
    rede.segura = true;
    b.tique();
    for (let i = 0; i < 20; i++) await solta();
    await b.pagehide();
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "b não retransmite registro de geração já encerrada");
    rede.segura = false; soltar();
    const c = t.abrir({ pagina: "/" }); await c.pronta();
    assert.equal(c.token(), "", "c não adota registro de geração encerrada");
    assert.equal(c.abertos.length, 0);
  });
  bloco("R9-2: remoção que falha durante o aviso de fim e página sai antes da vigia não deixa a próxima carga adotar a cópia", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.guardado(), REGISTRO, "a cópia sobreviveu à remoção falha");
    await a.pagehide();
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    assert.equal(b.token(), "", "a carga seguinte não adota a cópia da geração encerrada");
    assert.equal(b.abertos.length, 0);
  });
  bloco("R9-2: após aviso de fim da geração, usarToken é recusado mesmo enquanto o servidor ainda responder a geração ativa", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    const conexoes = a.abertos.length;
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");
    for (let i = 0; i < 20; i++) await solta();
    assert.notEqual(a.Ponte.usarToken(OUTRO), "", "nova intenção manual na geração encerrada é recusada");
    assert.equal(a.token(), "", "token não entra na memória");
    assert.equal(a.abertos.length, conexoes, "nenhuma nova conexão é aberta");
    await a.pagehide();
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "nada é transmitido na saída");
  });
  bloco("R9-3: sem conseguir numerar o período nem remover o registro do armazenamento, a página não adota automaticamente", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { setItem: true, removeItem: true } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), "", "sem reserva de período nem consumo da passagem, a ponte não adota o registro");
    assert.equal(a.abertos.length, 0, "nenhuma conexão automática é aberta");
  });
  bloco("R9-4: quebra sem número gravada por outro documento derruba conexão já aberta com registro anterior", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    const b = t.abrir({ pagina: "/", falhar: { getItem: ["firmopolis.ponte-ordem"], setItem: true, removeItem: true } });
    await b.pronta();
    assert.equal(b.Ponte.usarToken(OUTRO), "", "b liga manualmente sem conseguir ler o contador");
    b.campos.get("pt-desligar").click();   // desligamento sem ordem, escrita falhando
    b.falhar("setItem", false);
    await b.pagehide();   // b publica a quebra "?"
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "?", "b marcou a quebra sem número");
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "a descarta o token anterior à quebra sem número");
    assert.ok(a.abertos.every(x => x.fechado), "a conexão anterior é fechada");
  });
  bloco("R9-5: quebra sem número é substituída por quebra numerada pelo próximo período mesmo sem registro remanescente", async () => {
    const { aba } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { setItem: ["firmopolis.ponte-ordem"] } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN, "com remoção funcionando, a consome e adota o registro");
    await a.pagehide();   // a sai sem período e sem registro restante -> marca "?"
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "?");
    assert.equal(t.sessao.has("firmopolis.ponte"), false);
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    await b.pagehide();
    const c = t.abrir({ pagina: "/", falhar: {} }); await c.pronta();
    await c.pagehide();
    assert.notEqual(t.sessao.get("firmopolis.ponte-quebra"), "?", "a quebra sem número foi substituída por quebra numerada");
    const d = t.abrir({ pagina: "/", falhar: {} }); await d.pronta();
    assert.equal(d.Ponte.usarToken(OUTRO), "", "d liga outro token");
    await d.pagehide();
    const e = t.abrir({ pagina: "/", falhar: {} }); await e.pronta();
    assert.equal(e.token(), OUTRO, "a intenção posterior sobrevive à saída e é adotada");
    assert.equal(e.abertos.filter(x => !x.fechado).length, 1);
  });
  bloco("R9-5: documento antigo que já publicou quebra sem número não a regrava ao voltar pelo histórico sobre intenção posterior", async () => {
    const { aba } = navegador();
    const t = aba({ falhar: { getItem: ["firmopolis.ponte-ordem"] } });
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(TOKEN), "");
    a.campos.get("pt-desligar").click();   // desligamento sem ordem: publica "?"
    await a.pagehide(); a.congelar();
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "?");
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    await b.pagehide();   // b substitui "?" por quebra numerada
    const c = t.abrir({ pagina: "/", falhar: {} }); await c.pronta();
    assert.equal(c.Ponte.usarToken(OUTRO), "", "c liga outro token");
    await c.pagehide();
    const quebraAntes = t.sessao.get("firmopolis.ponte-quebra");
    assert.notEqual(quebraAntes, "?");
    a.falhar("getItem", false);
    await a.voltar();
    for (let i = 0; i < 100 && a.classes.has("acesso-coberto"); i++) await solta();
    assert.equal(t.sessao.get("firmopolis.ponte-quebra"), quebraAntes, "a volta de a não regrava '?'");
    assert.equal(a.token(), OUTRO, "o registro legítimo posterior de c é preservado e adotado");
  });
  bloco("R9-6: saída atrasada não faz marcas de saída e quebra retrocederem nem sobrescreve registro mais novo", async () => {
    {   // caso A: saída atrasada de A não rebaixa saída/quebra de B
      const { aba } = navegador();
      const t = aba({ registrar: SEMENTE });
      const a = t.atual; await a.pronta();
      assert.equal(a.token(), TOKEN);
      const b = t.abrir({ pagina: "/" });
      for (let i = 0; i < 45; i++) b.tique();
      for (let i = 0; i < 20; i++) await solta();
      assert.equal(b.Ponte.usarToken(OUTRO), "", "b cola outro token no período 3");
      await b.pagehide();
      assert.equal(t.sessao.get("firmopolis.ponte-saida"), "3");
      assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "3");
      await a.pagehide();   // saída atrasada de A (período 2)
      assert.equal(t.sessao.get("firmopolis.ponte-saida"), "3", "a marca de saída não retrocede para 2");
      assert.equal(t.sessao.get("firmopolis.ponte-quebra"), "3", "a marca de quebra não retrocede para 2");
      assert.equal(JSON.parse(t.sessao.get("firmopolis.ponte")).token, OUTRO, "o registro mais novo de b permanece");
      const c = t.abrir({ pagina: "/" });
      for (let i = 0; i < 45; i++) c.tique();
      for (let i = 0; i < 20; i++) await solta();
      assert.equal(c.token(), OUTRO, "c adota o registro legítimo de b");
    }
    {   // caso B: saída atrasada de A não sobrescreve registro de intenção posterior sem quebra
      const { aba } = navegador();
      const t = aba({ registrar: SEMENTE });
      const a = t.atual; await a.pronta();
      assert.equal(a.Ponte.usarToken(TOKEN), "");
      t.sessao.set("firmopolis.ponte-ordem", "3");
      t.sessao.set("firmopolis.ponte-saida", "3");
      const maisNovo = JSON.stringify({ token: OUTRO, geracao: "g1", ordem: 3001 });
      t.sessao.set("firmopolis.ponte", maisNovo);
      await a.pagehide();
      assert.equal(t.sessao.get("firmopolis.ponte"), maisNovo, "o registro de intenção anterior não substitui o mais novo");
      assert.equal(t.sessao.get("firmopolis.ponte-saida"), "3", "a saída posterior não retrocede");
    }
  });
  bloco("M-R8-4b: remoção falha no aviso, recupera na vigia e página sai antes da resposta: cópia encerrada não é retransmitida", async () => {
    const { aba, rede, soltar } = navegador();
    const t = aba({ registrar: SEMENTE, falhar: { removeItem: true } });
    const a = t.atual; await a.pronta();
    assert.equal(a.token(), TOKEN);
    a.outraAbaGravou("firmopolis-acesso-fim", "g1:evento");
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.guardado(), REGISTRO);
    a.falhar("removeItem", false);
    rede.segura = true;
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.classes.has("acesso-coberto"), false, "ler cópia de geração encerrada não dispara revalidação de adoção");
    await a.pagehide();
    assert.equal(t.sessao.has("firmopolis.ponte"), false, "a cópia de geração encerrada não é retransmitida na saída");
    rede.segura = false; soltar();
    const b = t.abrir({ pagina: "/", falhar: {} }); await b.pronta();
    assert.equal(b.token(), "", "b não adota o registro encerrado");
    assert.equal(b.abertos.length, 0);
  });
  bloco("mutação: desligamento sem ordem com quebra preexistente e escrita da quebra falhando ainda bloqueia adoção na vigia", async () => {
    const { aba } = navegador();
    const t = aba({
      registrar: { ...SEMENTE, "firmopolis.ponte-quebra": "1" },
      falhar: { getItem: ["firmopolis.ponte-ordem"], setItem: ["firmopolis.ponte-quebra"], removeItem: true },
    });
    const a = t.atual; await a.pronta();
    assert.equal(a.Ponte.usarToken(OUTRO), "", "cola token sem conseguir ler o contador");
    const conexoes = a.abertos.length;
    a.campos.get("pt-desligar").click();   // desligamento sem ordem; gravar "?" falha
    assert.equal(a.token(), "");
    a.falhar("getItem", false);   // leitura volta, escrita da quebra e remoção seguem falhando
    a.intervalo();
    for (let i = 0; i < 20; i++) await solta();
    assert.equal(a.token(), "", "o bloqueio local por desligamento sem ordem impede adoção do registro 1001");
    assert.equal(a.abertos.length, conexoes, "nenhuma nova conexão é aberta");
  });
  const falhas = [];
  for (const [nome, fn] of blocos) {
    try { await fn(); } catch (e) { falhas.push(nome); console.error("FALHOU: " + nome + "\n" + ((e && e.stack) || e)); }
  }
  clearTimeout(vigia);
  if (falhas.length) { console.error("test_ponte_sessao.js: " + falhas.length + " bloco(s) com falha"); process.exit(1); }
  console.log("test_ponte_sessao.js: ok (" + blocos.length + " blocos)");
})().catch(e => { console.error(e); process.exit(1); });
