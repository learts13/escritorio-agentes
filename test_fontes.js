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
  const abertos = [], eventos = [], guardado = new Map(tokenSalvo ? [["firmopolis.ponte", tokenSalvo]] : []);
  class FalsoWS { constructor(url, p) { this.url = url; this.p = p; abertos.push(this); } close() {} send() {} }
  const ctx = {
    WebSocket: FalsoWS, JSON, Object, Math, Map, Array, CustomEvent: class { constructor(t) { this.type = t; } },
    localStorage: { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: k => guardado.delete(k) },
    setTimeout: () => 0, clearTimeout() {},
    document: { readyState: "complete", hidden: false, getElementById: () => null, addEventListener() {} },
    location: { origin: "https://escritorio.exemplo.com" },
    fetch: async () => ({ ok: respostaSrv.status === 200, status: respostaSrv.status, text: async () => respostaSrv.corpo }),
  };
  ctx.window = { dispatchEvent: e => eventos.push(e.type), addEventListener() {} };
  vm.runInNewContext(fs.readFileSync("static/ponte.js", "utf8"), ctx);
  return { Ponte: ctx.window.Ponte, abertos, eventos, guardado };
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
    const { Ponte, abertos, guardado } = criarPonte({ status: 404, corpo: "" });
    assert.match(Ponte.usarToken("nao-e-token"), /64 letras/);
    assert.equal(abertos.length, 0);
    assert.equal(Ponte.usarToken("  " + TOKEN.toUpperCase() + " "), "", "espaços e maiúsculas não atrapalham");
    assert.equal(guardado.get("firmopolis.ponte"), TOKEN);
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
    const guias = ["agenteschat", "ponte", "tucano"].map(g => { const d = el({ dataset: { guiaDe: g } }); d.querySelector = () => el(); return d; });
    const botoesGuia = Object.fromEntries(["agenteschat", "ponte", "tucano"].map(f => { const li = el(); return [f, el({ dataset: { guia: f }, closest: () => li, li })]; }));
    dialogo.querySelectorAll = sel => (sel === "[data-guia]" ? Object.values(botoesGuia) : []);
    const ctx = {
      document: {
        getElementById: $,
        querySelector: sel => {
          let m = sel.match(/data-passo="(\w+)"/); if (m) return passos.find(p => p.dataset.passo === m[1]);
          m = sel.match(/data-guia="(\w+)"/); if (m) return botoesGuia[m[1]];
          return el();
        },
        querySelectorAll: sel => (sel.includes(".as-passo") ? passos : sel.includes(".as-guia") ? guias : []),
        createRange: () => ({ selectNodeContents() {} }),
      },
      sessionStorage: { getItem: k => sessao.get(k) ?? null, setItem: (k, v) => sessao.set(k, v), removeItem: k => sessao.delete(k) },
      location: { origin: "https://escritorio.exemplo.com", hash: "" }, navigator: {}, setInterval: () => 1, clearInterval() {}, setTimeout() {},
      Andar: { perfil: () => ({ admin, noSaguao: false }), atual: "principal", PRINCIPAL: "principal" },
      Ajustes: { ligarBusca: () => () => {}, andarExtra: () => false }, Personalizar: { montarPaleta() {}, PALETA: [["#f5b83d"]] },
      Brincar: { demo: false }, aplicarCor() {}, linkConectar: () => "https://escritorio.exemplo.com/oauth/conectar", enderecoTrocado: () => "",
    };
    ctx.window = { Ponte: ponte, Brincar: { demo: false } };
    vm.runInNewContext(fs.readFileSync("static/assistente.js", "utf8"), ctx);
    const A = ctx.window.Assistente;
    A.talvez(() => ({ cfg: true }), () => estado);
    return { A, $, dialogo, botoesGuia, guias, sessao, passos };
  }
  const ponteFalsa = (o = {}) => ({ ativa: () => !!o.ativa, conferida: () => o.conferida !== false, situacao: () => o.situacao || "desligada",
    terminais: () => o.terminais || [], usarToken: t => { ponteFalsa.ultimo = t; return t === TOKEN ? "" : "O token tem 64 letras"; } });

  {   // nenhuma fonte: abre sozinho no passo das fontes, uma vez por sessão, com o estado de cada fonte por extenso
    const { $, dialogo, sessao } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: ponteFalsa() });
    assert.equal(dialogo.aberturas, 1);
    assert.equal($("as-titulo").textContent, "De onde vêm os seus agentes?");
    assert.equal($("as-progresso").textContent, "Passo 1 de 4");
    assert.equal($("as-e-agenteschat").textContent, "Não conectado");
    assert.equal($("as-e-ponte").textContent, "Não conectada");
    assert.equal($("as-e-tucano").textContent, "Precisa da ponte ligada");
    assert.equal(sessao.get("escritorio:assistente-visto"), "1");
    assert.equal($("pf-agenteschat").textContent, "Não conectado", "o cartão do Personalizar também");
    assert.equal($("pf-conectar").hidden, false);
    assert.equal($("pf-conectar").textContent, "Conectar ao agentes.chat");
  }
  {   // já visto nesta sessão: não abre de novo
    const { dialogo } = criarAssistente({ estado: { conexao: "sem_conexao" }, ponte: ponteFalsa(), visto: true });
    assert.equal(dialogo.aberturas, undefined);
  }
  {   // a ponte ativa é fonte: sem agentes.chat, o assistente não abre sozinho, e os cartões contam terminais e tucaninhos
    const terminais = [{ provedor: "Codex" }, { provedor: "Claude Code" }, { provedor: "Tucano" }];
    const { A, $, dialogo, passos } = criarAssistente({ estado: { conexao: "recusada" }, ponte: ponteFalsa({ ativa: true, situacao: "ligada", terminais }) });
    assert.equal(dialogo.aberturas, undefined, "com uma fonte ativa, nada de modal por cima do mapa");
    assert.equal($("pf-ponte").textContent, "Ligada · 2 terminais");
    assert.equal($("pf-tucano").textContent, "Conectado · 1 tucaninho");
    assert.equal($("pf-agenteschat").textContent, "Recusou a leitura");
    assert.equal($("pf-conectar").textContent, "Reconectar o agentes.chat", "o reconectar fica discreto no Personalizar");
    A.abrir("fontes");
    assert.equal(dialogo.aberturas, 1);
    const seguir = passos.find(x => x.dataset.passo === "fontes").querySelector("[data-seguir]");
    assert.equal(seguir.textContent, "Seguir", "com alguma fonte ativa, o passo segue em vez de pular");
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
    assert.deepEqual(guias.map(g => g.hidden), [true, false, true]);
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
