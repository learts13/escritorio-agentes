"use strict";
// Fontes de agentes (onboarding sem agentes.chat exclusivo): a ponte diz se está ativa e quando terminou a 1ª conferência
// (static/ponte.js), e o assistente (static/assistente.js) só abre sozinho sem nenhuma fonte, mostra o estado de cada
// fonte por extenso no passo das fontes e em Personalizar > Fontes de agentes, e liga a ponte pelo token colado no guia.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const TOKEN = "cd".repeat(32);
const espera = () => new Promise(r => setImmediate(r));

// ---------- ponte.js: ativa, conferida, usarToken e o evento ponte-situacao ----------
function criarPonte(respostaSrv, tokenSalvo) {
  const abertos = [], eventos = [], memoria = { token: tokenSalvo || "" };
  class FalsoWS { constructor(url, p) { this.url = url; this.p = p; abertos.push(this); } close() {} send() {} }
  const ctx = {
    WebSocket: FalsoWS, JSON, Object, Math, Map, Array, CustomEvent: class { constructor(t) { this.type = t; } },
    setTimeout: () => 0, clearTimeout() {},
    document: { readyState: "complete", hidden: false, getElementById: () => null, addEventListener() {} },
    location: { origin: "https://escritorio.exemplo.com" },
    fetch: async () => ({ ok: respostaSrv.status === 200, status: respostaSrv.status, text: async () => respostaSrv.corpo }),
  };
  ctx.window = { dispatchEvent: e => eventos.push(e.type), addEventListener() {},
    AcessoSessao: { ponteDireta: () => true, paginaAtiva: () => true, ponteToken: () => memoria.token, guardarPonte: t => { memoria.token = t || ""; return true; } } };
  vm.runInNewContext(fs.readFileSync("static/ponte.js", "utf8"), ctx);
  return { Ponte: ctx.window.Ponte, abertos, eventos, memoria };
}

(async () => {
  {
    const { Ponte, eventos } = criarPonte({ status: 200, corpo: JSON.stringify({ ativo: false, espelho: "" }) });
    assert.equal(Ponte.ativa(), false);
    await espera(); await espera();
    assert.equal(Ponte.conferida(), true, "a 1ª leitura do servidor terminou");
    assert.ok(eventos.includes("ponte-situacao"), "a conferência avisa a faixa e o assistente");
    assert.equal(Ponte.ativa(), false, "sem ponte local e sem espelho, nenhuma fonte");
  }
  {   // espelho ativo: a ponte de outra máquina conta como fonte
    const corpo = JSON.stringify({ ativo: true, espelho: "tela", workspaces: [], dia: [], moradores: [{ id: "a", nome: "Ada", provedor: "codex", estado: "ocupado" }] });
    const { Ponte, eventos } = criarPonte({ status: 200, corpo });
    await espera(); await espera();
    assert.equal(Ponte.ativa(), true);
    assert.equal(Ponte.situacao(), "servidor");
    assert.ok(eventos.filter(e => e === "ponte-situacao").length >= 1);
  }
  {   // o token colado no guia: recusa o que não é token, liga o que é, e a ponte local aberta conta como fonte
    const { Ponte, abertos, memoria } = criarPonte({ status: 404, corpo: "" });
    assert.match(Ponte.usarToken("nao-e-token"), /64 letras/);
    assert.equal(abertos.length, 0);
    assert.equal(Ponte.usarToken("  " + TOKEN.toUpperCase() + " "), "", "espaços e maiúsculas não atrapalham");
    assert.equal(memoria.token, TOKEN, "o token colado fica com o ciclo de acesso, não no armazenamento");
    assert.equal(abertos.length, 1);
    abertos[0].onopen();
    assert.equal(Ponte.ativa(), true);
    await espera(); await espera();
    assert.equal(Ponte.conferida(), true, "a leitura do servidor terminou também com a ponte local ligada");
  }

  {   // com token salvo, a 1ª leitura do servidor não basta: a conferência espera o WebSocket local sair do "conectando"
    const { Ponte, abertos, eventos } = criarPonte({ status: 200, corpo: JSON.stringify({ ativo: false, espelho: "" }) }, TOKEN);
    assert.equal(abertos.length, 1);
    assert.equal(Ponte.situacao(), "conectando");
    await espera(); await espera();
    assert.equal(Ponte.conferida(), false, "a ponte local ainda não respondeu: nem faixa nem assistente por cima");
    const antes = eventos.filter(e => e === "ponte-situacao").length;
    abertos[0].onopen();
    assert.equal(Ponte.ativa(), true);
    assert.equal(Ponte.conferida(), true);
    assert.ok(eventos.filter(e => e === "ponte-situacao").length > antes, "a saída do conectando avisa a faixa e o assistente");
    const outra = criarPonte({ status: 200, corpo: JSON.stringify({ ativo: false, espelho: "" }) }, TOKEN);
    await espera(); await espera();
    assert.equal(outra.Ponte.conferida(), false);
    outra.abertos[0].onclose();   // a ponte local não está rodando: conferida, sem fonte
    assert.equal(outra.Ponte.situacao(), "sem-ponte");
    assert.equal(outra.Ponte.conferida(), true);
    assert.equal(outra.Ponte.ativa(), false);
  }

  // ---------- fontes.js: o vocabulário único das três telas ----------
  function criarFontes() {
    const ctx = { window: {}, Date, Object, Math, Number, JSON };
    vm.runInNewContext(fs.readFileSync("static/fontes.js", "utf8"), ctx);
    return ctx.window.Fontes;
  }
  const Fontes = criarFontes();
  const sed = o => [o.estado, o.detalhe];   // os objetos nascem no contexto do vm: compara os campos, não o protótipo
  {
    // o mapa "fontes" do servidor (resumo_pendencias) vira o nome canônico mostrado na recepção
    assert.deepEqual(["pronto", "parcial", "desatualizado", "indisponivel", "carregando", "desligada"].map(v => Fontes.doServidor(v)),
      ["ligada", "parcial", "desatualizado", "indisponivel", "carregando", "desligada"]);
    assert.equal(Fontes.doServidor("desconhecido"), null);
    assert.equal(Fontes.rotulo("desatualizado", true), "última leitura", "a recepção usa o nome em minúsculas");
    // o agentes.chat pelo /api/estado
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "pausa" })), ["reconectando", "aguardando nova tentativa"], "pausa mostra o recuo por extenso");
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "falha" })), ["reconectando", "aguardando nova tentativa"]);
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "recusada" })), ["indisponivel", undefined]);
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "outra_org" })), ["indisponivel", undefined]);
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "sem_conexao" })), ["desligada", undefined]);
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "conectado", leitura_completa: false })), ["parcial", undefined]);
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "conectado", atualizado: "2000-01-01T00:00:00Z", leitura_intervalo: 30 })),
      ["desatualizado", undefined], "leitura velha aparece como última leitura");
    assert.deepEqual(sed(Fontes.doConexao({ conexao: "conectado" })), ["ligada", undefined]);
    assert.deepEqual(sed(Fontes.doConexao({}, true)), ["desligada", "sem config"], "sem AGENTES_ORG é desligada, sem alarme");
    // a ponte e o Tucano, que chega por ela
    assert.deepEqual(sed(Fontes.daPonte({ situacao: () => "sem-ponte" })), ["reconectando", "aguardando nova tentativa"]);
    assert.deepEqual(sed(Fontes.daPonte({ situacao: () => "desligada" })), ["desligada", undefined]);
    assert.deepEqual(sed(Fontes.daPonte({ situacao: () => "servidor" })), ["ligada", undefined]);
    assert.deepEqual(sed(Fontes.doTucano({ situacao: () => "ligada" }, 0)), ["desligada", "sem tucaninhos"]);
    assert.deepEqual(sed(Fontes.doTucano({ situacao: () => "desligada" }, 0)), ["desligada", "precisa da ponte ligada"]);
    assert.deepEqual(sed(Fontes.doTucano(null, 2)), ["ligada", undefined]);
    assert.equal(Fontes.texto(Fontes.DESLIGADA, "Em breve"), "Desligada · Em breve");
    assert.equal(Fontes.tipo("carregando"), "recuo", "carregando aparece como Reconectando e pinta de âmbar");
  }

  // ---------- recepção: cada fonte vira um <span> com a cor do estado (static/app.js) ----------
  function criarRecepcao(linhas) {
    const criar = tag => {
      const e = { tag, className: "", textContent: "", children: [], dataset: {}, type: "",
        append(...itens) { for (const i of itens) e.children.push(typeof i === "string" ? { texto: i } : i); },
        replaceChildren(...itens) { e.children = itens; }, contains: () => false,
        setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, focus() {} };
      return e;
    };
    const lista = criar("ul"), status = criar("p");
    const ctx = {
      window: { Fontes }, document: { createElement: criar, activeElement: null },
      andares: [{ id: "a", nome: "Anexo" }, { id: "b", nome: "Obras" }], linhasPredio: linhas, diretaResumo: false,
      $: id => (id === "recepc-predio-lista" ? lista : status),
      elem: (t, c, x) => { const e = criar(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; },
      tempoDesde: () => "agora", TIPOS_PREDIO: { aprovacao: "Aprovação", pergunta: "Pergunta", erro: "Erro" }, JSON, Date,
    };
    vm.createContext(ctx);
    const app = fs.readFileSync("static/app.js", "utf8");
    const fatia = app.slice(app.indexOf("let vistaPredio = false"), app.indexOf("function atualizarResumoPonte"));
    vm.runInContext(`${fatia}\nlinhasPredio = ${JSON.stringify(linhas)};`, ctx);
    ctx.desenharResumoPredio();
    return lista;
  }
  const fontesDa = li => li.children.find(c => c.className === "recepc-andar-fontes")
    .children.filter(c => c.tag === "span");
  {
    const lista = criarRecepcao([
      { andar: "a", fontes: { agentes: "carregando" }, total: 0, maisAntiga: null },   // reconectando: âmbar
      { andar: "b", fontes: { agentes: "indisponivel" }, total: 0, maisAntiga: null },  // indisponível: vermelho
    ]);
    const [anexo, obras] = lista.children;
    const [reconectando] = fontesDa(anexo);
    assert.equal(reconectando.className, "recepc-fonte recuo", "reconectando pinta de âmbar na recepção");
    assert.equal(reconectando.textContent, "agentes.chat (reconectando)", "o texto do estado vai sempre junto da cor");
    const [indisponivel] = fontesDa(obras);
    assert.equal(indisponivel.className, "recepc-fonte ruim");
    assert.equal(indisponivel.textContent, "agentes.chat (indisponível)");
    assert.ok(fontesDa(anexo).every(s => s.className !== "recepc-fonte"), "as fontes ligadas/desligadas ficam sem cor de alarme");
  }
  {
    const lista = criarRecepcao([{ andar: "a", fontes: { agentes: "pronto" }, total: 0, maisAntiga: null }]);
    assert.equal(fontesDa(lista.children[0])[0].className, "recepc-fonte ok", "ligada mostra o verde");
  }

  // ---------- assistente.js com um DOM falso ----------
  function el(extra = {}) {
    const ouvintes = {};
    const e = { hidden: false, textContent: "", className: "", value: "", dataset: {}, href: "", open: false, focado: 0,
      classList: { _s: new Set(), toggle(c, v) { if (v) this._s.add(c); else this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      addEventListener: (t, f) => { (ouvintes[t] ||= []).push(f); }, disparar: (t, ev = {}) => (ouvintes[t] || []).forEach(f => f({ preventDefault() {}, target: e, ...ev })),
      focus() { e.focado++; }, querySelector: () => el(), querySelectorAll: () => [], closest: () => el(), select() {}, ...extra };
    return e;
  }
  function criarAssistente({ estado, ponte, admin = true, visto = false }) {
    const ids = new Map(), sessao = new Map(visto ? [["escritorio:assistente-visto", "1"]] : []);
    const $ = id => { if (!ids.has(id)) ids.set(id, el()); return ids.get(id); };
    const dialogo = $("assistente");
    dialogo.showModal = () => { dialogo.open = true; dialogo.aberturas = (dialogo.aberturas || 0) + 1; };
    const passos = ["fontes", "cidade", "marca", "times", "pronto"].map(p => { const s = el({ dataset: { passo: p } }); const b = el(); s.querySelector = () => b; return s; });
    const guias = ["agenteschat", "ponte", "tucano", "mausbot", "openbot"].map(g => { const d = el({ dataset: { guiaDe: g } }); d.querySelector = () => el(); return d; });
    const retratos = {};
    const cartoes = ["mausbot", "openbot"].map(fonte => el({ dataset: { fonte },
      querySelector: () => ({ getContext: () => ({ fonte, setTransform() {}, clearRect() {}, scale() {} }) }) }));
    const botoesGuia = Object.fromEntries(["agenteschat", "ponte", "tucano", "mausbot", "openbot"].map(f => { const li = el(); return [f, el({ dataset: { guia: f }, closest: () => li, li })]; }));
    dialogo.querySelectorAll = sel => (sel === "[data-guia]" ? Object.values(botoesGuia) : []);
    const ctx = {
      document: {
        getElementById: $,
        querySelector: sel => {
          let m = sel.match(/data-passo="(\w+)"/); if (m) return passos.find(p => p.dataset.passo === m[1]);
          m = sel.match(/data-guia="(\w+)"/); if (m) return botoesGuia[m[1]];
          return el();
        },
        querySelectorAll: sel => (sel.includes(".as-passo") ? passos : sel.includes(".as-guia") ? guias : sel === "#assistente .as-fonte" ? cartoes : []),
        createRange: () => ({ selectNodeContents() {} }),
      },
      sessionStorage: { getItem: k => sessao.get(k) ?? null, setItem: (k, v) => sessao.set(k, v), removeItem: k => sessao.delete(k) },
      location: { origin: "https://escritorio.exemplo.com", hash: "" }, navigator: {}, setInterval: () => 1, clearInterval() {}, setTimeout() {},
      Andar: { perfil: () => ({ admin, noSaguao: false }), atual: "principal", PRINCIPAL: "principal" },
      Ajustes: { ligarBusca: () => () => {}, andarExtra: () => false }, Personalizar: { montarPaleta() {}, PALETA: [["#f5b83d"]] },
      Brincar: { demo: false }, aplicarCor() {}, linkConectar: () => "https://escritorio.exemplo.com/oauth/conectar", enderecoTrocado: () => "",
    };
    ctx.Sprites = { terminal(c, x, y, f, esq, v, t, acao, quem) { retratos[c.fonte] = quem.provedor; } };
    ctx.window = { Ponte: ponte, Brincar: { demo: false }, Fontes, Sprites: ctx.Sprites };
    vm.runInNewContext(fs.readFileSync("static/assistente.js", "utf8"), ctx);
    const A = ctx.window.Assistente;
    A.talvez(() => ({ cfg: true }), () => estado);
    return { A, $, dialogo, botoesGuia, guias, sessao, passos, retratos };
  }
  const ponteFalsa = (o = {}) => ({ ativa: () => !!o.ativa, conferida: () => o.conferida !== false, situacao: () => o.situacao || "desligada",
    terminais: () => o.terminais || [], usarToken: t => { ponteFalsa.ultimo = t; return t === TOKEN ? "" : "O token tem 64 letras"; } });

  {   // nenhuma fonte: abre sozinho no passo das fontes, uma vez por sessão, com o estado de cada fonte por extenso
    const { $, dialogo, sessao, retratos } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: ponteFalsa() });
    assert.equal(dialogo.aberturas, 1);
    assert.deepEqual(retratos, { mausbot: "MausBot", openbot: "OpenBot" });
    assert.equal($("as-titulo").textContent, "De onde vêm os seus agentes?");
    assert.equal($("as-progresso").textContent, "Passo 1 de 4");
    assert.equal($("as-e-agenteschat").textContent, "Desligada");
    assert.equal($("as-e-ponte").textContent, "Desligada");
    assert.equal($("as-e-tucano").textContent, "Desligada · precisa da ponte ligada");
    assert.equal($("as-e-mausbot").textContent, "Desligada · precisa da ponte ligada", "as fontes que chegam pela ponte aparecem desligadas, sem alarme");
    assert.equal($("as-e-openbot").textContent, "Desligada · precisa da ponte ligada");
    assert.equal(sessao.get("escritorio:assistente-visto"), "1");
    assert.equal($("pf-agenteschat").textContent, "Desligada", "o cartão do Personalizar também");
    assert.equal($("pf-mausbot").textContent, "Desligada · precisa da ponte ligada");
    assert.equal($("pf-openbot").textContent, "Desligada · precisa da ponte ligada");
    assert.equal($("pf-conectar").hidden, false);
    assert.equal($("pf-conectar").textContent, "Conectar ao agentes.chat");
  }
  {   // já visto nesta sessão: não abre de novo
    const { dialogo } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: ponteFalsa(), visto: true });
    assert.equal(dialogo.aberturas, undefined);
  }
  {   // a ponte ativa é fonte: sem agentes.chat, o assistente não abre sozinho, e os cartões contam terminais, tucaninhos, donos e bots
    const terminais = [{ provedor: "Codex" }, { provedor: "Claude Code" }, { provedor: "Tucano" }, { provedor: "OpenBot" }, { provedor: "MausBot" }];
    const { A, $, dialogo, passos } = criarAssistente({ estado: { conexao: "recusada" }, ponte: ponteFalsa({ ativa: true, situacao: "ligada", terminais }) });
    assert.equal(dialogo.aberturas, undefined, "com uma fonte ativa, nada de modal por cima do mapa");
    assert.equal($("pf-ponte").textContent, "Ligada · 2 terminais", "os donos e os bots não contam como terminais");
    assert.equal($("pf-tucano").textContent, "Ligada · 1 tucaninho");
    assert.equal($("pf-openbot").textContent, "Ligada · 1 dono");
    assert.equal($("pf-mausbot").textContent, "Ligada · 1 bot");
    assert.equal($("pf-agenteschat").textContent, "Indisponível");
    assert.equal($("pf-conectar").textContent, "Reconectar o agentes.chat", "o reconectar fica discreto no Personalizar");
    A.abrir("fontes");
    assert.equal(dialogo.aberturas, 1);
    const seguir = passos.find(x => x.dataset.passo === "fontes").querySelector("[data-seguir]");
    assert.equal(seguir.textContent, "Seguir", "com alguma fonte ativa, o passo segue em vez de pular");
  }
  {   // a ponte ligada, sem ninguém das fontes que chegam por ela: desligadas, sem alarme, com o motivo
    const { $ } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: ponteFalsa({ ativa: true, situacao: "ligada", terminais: [{ provedor: "Codex" }] }) });
    assert.equal($("pf-tucano").textContent, "Desligada · sem tucaninhos");
    assert.equal($("pf-openbot").textContent, "Desligada · sem donos");
    assert.equal($("pf-mausbot").textContent, "Desligada · sem bots");
  }
  {   // a abertura sozinha espera a 1ª conferência da ponte, e não abre se ela trouxer uma fonte
    const p = ponteFalsa({ conferida: false });
    const { A, dialogo } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: p });
    assert.equal(dialogo.aberturas, undefined, "antes da conferência, ainda não decide");
    p.conferida = () => true; p.ativa = () => true;
    A.atualizar();
    assert.equal(dialogo.aberturas, undefined, "a conferência achou o espelho: fica fechado");
    const q = ponteFalsa({ conferida: false });
    const b = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: q });
    q.conferida = () => true;
    b.A.atualizar();
    assert.equal(b.dialogo.aberturas, 1, "a conferência não achou nada: abre nas fontes");
  }
  {   // o agentes.chat conectado é fonte; a volta do OAuth retoma no passo das fontes
    const { dialogo } = criarAssistente({ estado: { conexao: "conectado", agentes: [] }, ponte: ponteFalsa() });
    assert.equal(dialogo.aberturas, undefined);
  }
  {   // o guia: abre no lugar da lista, o token colado liga a ponte, e "Voltar às fontes" devolve o foco ao cartão
    const { $, dialogo, botoesGuia, guias } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: ponteFalsa() });
    assert.equal(dialogo.aberturas, 1);
    botoesGuia.ponte.disparar("click");
    assert.equal($("as-fontes").hidden, true);
    assert.deepEqual(guias.map(g => g.hidden), [true, false, true, true, true]);
    assert.equal($("as-voltar").hidden, false);
    assert.equal($("as-cmd-setup").textContent, "ponte setup --aplicar --origem https://escritorio.exemplo.com");
    $("as-pt-token").value = "errado";
    $("as-form-ponte").disparar("submit");
    assert.match($("as-pt-estado").textContent, /64 letras/);
    assert.equal($("as-pt-estado").className, "as-status ruim");
    $("as-pt-token").value = TOKEN;
    $("as-form-ponte").disparar("submit");
    assert.equal(ponteFalsa.ultimo, TOKEN);
    assert.equal($("as-pt-token").value, "", "o campo do token é limpo depois de ligar");
    const focoAntes = botoesGuia.ponte.focado;
    $("as-voltar").disparar("click");
    assert.equal($("as-fontes").hidden, false);
    assert.equal(botoesGuia.ponte.focado, focoAntes + 1);
  }
  console.log("test_fontes.js: ok");
})().catch(e => { console.error(e); process.exit(1); });
