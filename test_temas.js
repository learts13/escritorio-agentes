"use strict";
// Tema do andar (static/ajustes.js, e as pontas no mapa e no Modo construção): o bloco aparece para quem administra o andar (o do prédio, ou o de um andar extra),
// a lista vem do servidor com o andar na query, a linha de origem diz de onde vem o tema em uso, "Aplicar" manda só
// o nome e "Seguir o prédio" manda null; a página só recarrega depois da confirmação do servidor.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const EXPEDIENTE = fs.readFileSync("static/expediente.js", "utf8");
const AJUSTES = fs.readFileSync("static/ajustes.js", "utf8");
const ID = "a1b2c3d4";

// um elemento falso: guarda o que a tela escreve e aceita o que ela chama
function elemento(id = "") {
  const e = {
    id, hidden: false, textContent: "", value: "", className: "", disabled: false, checked: false, type: "", href: "",
    dataset: {}, style: {}, attrs: {}, filhos: [], ouvintes: {},
    addEventListener(t, f) { (e.ouvintes[t] ||= []).push(f); },
    setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute: k => e.attrs[k] ?? null, removeAttribute(k) { delete e.attrs[k]; },
    replaceChildren(...f) { e.filhos = f; }, append(...f) { e.filhos.push(...f); }, prepend(...f) { e.filhos.unshift(...f); },
    before() {}, replaceWith() {}, focus() {}, select() {}, closest: () => elemento(), querySelector: () => elemento(), querySelectorAll: () => [],
    getContext: () => new Proxy({}, { get: () => () => {} }), classList: { toggle() {}, add() {}, remove() {} },
  };
  return e;
}

// o navegador falso: respostas diz o que cada rota devolve ({status, corpo}, ou uma função que devolve isso, para
// segurar a resposta); pedidos e envios guardam o que saiu
function carregar({ hash = "", respostas = {} } = {}) {
  const ids = new Map(), pedidos = [], envios = [], recargas = [];
  const document = {
    getElementById: id => { if (!ids.has(id)) ids.set(id, elemento(id)); return ids.get(id); },
    createElement: tag => elemento(tag), querySelector: () => null, querySelectorAll: () => [], body: elemento("body"),
    get activeElement() { return null; },
  };
  const fetch = async (url, op = {}) => {
    pedidos.push(url); envios.push({ url, metodo: op.method || "GET", corpo: op.body ? JSON.parse(op.body) : null });
    const rota = url.split("?")[0], bruto = respostas[rota];
    const r = typeof bruto === "function" ? await bruto() : bruto || { status: 404, corpo: {} };
    return { status: r.status, ok: r.status >= 200 && r.status < 300, json: async () => r.corpo };
  };
  const contexto = {
    document, fetch, location: { hash, href: "", reload: () => recargas.push(1) }, localStorage: null, window: {},
    setInterval() {}, setTimeout() {}, clearTimeout() {},
    Avatar: { OPCOES: { cores: [], olhos: [], acessorios: [] }, padrao: () => ({}), desenhar: () => ({}) },
    Festas: { temas: () => [{ chave: "generico", nome: "Festa", cores: [], falas: [] }], embutidas: () => [] }, Intl, JSON, Date, Math,
  };
  vm.runInNewContext(EXPEDIENTE, contexto);
  contexto.Andar = contexto.window.Andar;
  vm.runInNewContext(AJUSTES, contexto);
  return { Ajustes: contexto.window.Ajustes, $: document.getElementById, pedidos, envios, recargas };
}
const espera = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };   // deixa as promessas da tela assentarem
const ADMIN = { papel: "admin", times: [], andares: [{ id: "principal", nome: "Térreo" }] };
const ADMIN_ANDAR = { papel: "admin", admin_predio: false, terreo: "saguao", andar: ID, times: [],
  andares: [{ id: "principal", nome: "Saguão" }, { id: ID, nome: "Empresa B" }] };
const MEMBRO = { papel: "membro", andar: ID, times: [] };
const BASE = {
  "api/andares": { status: 200, corpo: { andares: [] } },
  "api/membros": { status: 200, corpo: { contas: [], convites: [] } },
  "api/perfil": { status: 200, corpo: { usuario: "ana" } },
};
// a lista do servidor: dois temas da biblioteca do prédio, qual está em uso e de onde ele vem
const lista = (estado, ativo) => ({ status: 200, corpo: { estado, temas: [
  { nome: "padrao", licenca: "arte própria (PixelLab) e desenhada em código", pecas: 262, padrao: true, ativo: ativo === "padrao" },
  { nome: "minha-empresa", licenca: "arte da empresa", pecas: 3, padrao: false, ativo: ativo === "minha-empresa" },
] } });
const linhas = $ => $("temas-lista").filhos;
const textos = $ => linhas($).map(l => l.filhos[0].filhos.map(x => x.textContent));
const botoes = $ => linhas($).map(l => [l.filhos[1].textContent, l.filhos[1].disabled]);
const POST = envios => envios.find(x => x.metodo === "POST");

(async () => {
  // admin do prédio: a lista vem sem o andar na query; sem linha de origem e sem "Seguir o prédio"
  {
    const { Ajustes, $, pedidos } = carregar({ respostas: { ...BASE, "api/temas": lista("aplicado", "padrao") } });
    Ajustes.abrir(ADMIN);
    await espera();
    assert.equal($("a-temas").hidden, false);
    assert.ok(pedidos.includes("api/temas"), "a lista vem do servidor, sem o andar na query (o tema é do prédio)");
    assert.equal($("t-temas").textContent, "Tema do escritório");
    assert.deepEqual([$("temas-ajuda-predio").hidden, $("temas-ajuda-andar").hidden], [false, true]);
    assert.equal($("temas-origem").hidden, true);
    assert.equal($("temas-seguir").hidden, true);
    assert.deepEqual(textos($), [["Tema padrão", "262 peças · arte própria (PixelLab) e desenhada em código"], ["minha-empresa", "3 peças · arte da empresa"]]);
    assert.deepEqual(botoes($), [["Em uso", true], ["Aplicar", false]], "o estado não depende só de cor");
    assert.equal($("temas-vazio").hidden, true);
  }

  // admin de um andar extra sem escolha própria: a lista é a do andar e a linha diz que ele segue o prédio
  {
    const { Ajustes, $, pedidos } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("herdado", "minha-empresa") } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    assert.equal($("a-temas").hidden, false, "quem administra o andar escolhe o tema dele");
    assert.ok(pedidos.includes("api/temas?andar=" + ID), "a lista vem com o andar do pedido");
    assert.equal($("t-temas").textContent, "Tema deste andar");
    assert.deepEqual([$("temas-ajuda-andar").hidden, $("temas-ajuda-predio").hidden], [false, true]);
    assert.equal($("temas-origem").hidden, false);
    assert.equal($("temas-origem").textContent, "Este andar segue o tema do prédio.");
    assert.equal($("temas-seguir").hidden, true, "sem escolha própria não há o que desfazer");
    assert.deepEqual(botoes($), [["Aplicar", false], ["Em uso", true]]);
  }

  // andar com escolha própria: a linha diz que o tema é do andar e o caminho de volta aparece
  {
    const { Ajustes, $ } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("aplicado", "padrao") } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    assert.equal($("temas-origem").textContent, "Tema escolhido para este andar.");
    assert.equal($("temas-seguir").hidden, false);
    assert.deepEqual(botoes($), [["Em uso", true], ["Aplicar", false]]);
  }

  // escolha do andar que não vale mais: a tela avisa e oferece o caminho de volta
  {
    const { Ajustes, $ } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("invalido", "minha-empresa") } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    assert.equal($("temas-origem").textContent, "A escolha deste andar não vale mais; está seguindo o prédio.");
    assert.equal($("temas-seguir").hidden, false);
  }

  // membro e servidor que recusa: o bloco fica escondido e o membro não pede nada
  {
    const m = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("herdado", "padrao") } });
    m.Ajustes.abrir(MEMBRO);
    await espera();
    assert.equal(m.$("a-temas").hidden, true, "membro não vê o tema");
    assert.ok(!m.pedidos.some(u => u.startsWith("api/temas")), "quem não administra o andar não pede a lista");
    const r = carregar({ respostas: { ...BASE, "api/temas": { status: 403, corpo: { erro: "papel" } } } });
    r.Ajustes.abrir(ADMIN);
    await espera();
    assert.equal(r.$("a-temas").hidden, true, "servidor que recusa: a seção continua escondida");
  }

  // aplicar no andar: POST com o andar na query e só o nome; ninguém clica de novo enquanto espera; recarga só depois
  {
    const { Ajustes, $, envios, recargas } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("herdado", "padrao"),
      "api/tema": { status: 200, corpo: { estado: "aplicado" } } } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    const feito = linhas($)[1].filhos[1].ouvintes.click[0]();   // sem await: confere o estado enquanto espera
    assert.deepEqual(botoes($), [["Em uso", true], ["Aplicar", true]], "enquanto espera, ninguém clica de novo");
    assert.equal($("temas-aviso").textContent, "Aplicando…");
    assert.equal(recargas.length, 0, "antes da confirmação não recarrega");
    await feito; await espera();
    assert.deepEqual([POST(envios).url, POST(envios).corpo], ["api/tema?andar=" + ID, { tema: "minha-empresa" }]);
    assert.equal(recargas.length, 1, "recarrega depois da confirmação");
    assert.match($("temas-aviso").textContent, /recarregando/);
  }

  // "Seguir o prédio": manda null para o andar e só recarrega depois da confirmação
  {
    const { Ajustes, $, envios, recargas } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("aplicado", "minha-empresa"),
      "api/tema": { status: 200, corpo: { estado: "herdado" } } } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    assert.equal($("temas-seguir").hidden, false);
    const feito = $("temas-seguir").ouvintes.click[0]();
    assert.equal($("temas-seguir").disabled, true, "enquanto espera, ninguém clica de novo");
    assert.equal($("temas-aviso").textContent, "Voltando ao tema do prédio…");
    assert.equal(recargas.length, 0, "antes da confirmação não recarrega");
    await feito; await espera();
    assert.deepEqual([POST(envios).url, POST(envios).corpo], ["api/tema?andar=" + ID, { tema: null }]);
    assert.equal(recargas.length, 1, "recarrega depois da confirmação");
  }

  // falha do servidor: mensagem, nada aplicado e os botões de volta (inclusive o "Seguir o prédio")
  {
    const { Ajustes, $, recargas } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": lista("aplicado", "minha-empresa"),
      "api/tema": { status: 400, corpo: { erro: "tema", mensagem: "Tema desconhecido ou inválido." } } } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    await $("temas-seguir").ouvintes.click[0](); await espera();
    assert.equal(recargas.length, 0, "não recarrega: nada foi aplicado");
    assert.equal($("temas-aviso").textContent, "Não aplicou: Tema desconhecido ou inválido.");
    assert.equal($("temas-aviso").className, "aviso-form ruim");
    assert.deepEqual(botoes($), [["Aplicar", false], ["Em uso", true]]);
    assert.equal($("temas-seguir").disabled, false, "o caminho de volta continua clicável");
  }

  // no prédio, aplicar continua sem o andar na query
  {
    const { Ajustes, $, envios } = carregar({ respostas: { ...BASE, "api/temas": lista("aplicado", "padrao"), "api/tema": { status: 200, corpo: {} } } });
    Ajustes.abrir(ADMIN);
    await espera();
    await linhas($)[1].filhos[1].ouvintes.click[0](); await espera();
    assert.deepEqual([POST(envios).url, POST(envios).corpo], ["api/tema", { tema: "minha-empresa" }]);
  }

  // troca de andar: a lista do andar anterior sai da tela antes de a nova chegar
  {
    let chamada = 0, soltar;
    const pendente = new Promise(r => { soltar = r; });
    const { Ajustes, $ } = carregar({ hash: "#andar=" + ID, respostas: { ...BASE, "api/temas": async () => {
      if (++chamada === 1) return lista("herdado", "padrao");
      await pendente;
      return lista("aplicado", "minha-empresa");
    } } });
    Ajustes.abrir(ADMIN_ANDAR);
    await espera();
    assert.equal(linhas($).length, 2);
    Ajustes.esquecerAndar(); Ajustes.abrir(ADMIN_ANDAR);   // o Personalizar reabre no outro andar
    assert.equal(linhas($).length, 0, "nada do andar anterior fica na tela");
    assert.equal($("temas-vazio").hidden, true);
    soltar(); await espera();
    assert.equal(linhas($).length, 2);
  }

  // o mapa e o Modo construção leem o atlas do andar atual; na troca de andar, a arte nova vem antes de remontar o prédio
  {
    const app = fs.readFileSync("static/app.js", "utf8"), con = fs.readFileSync("static/construir.js", "utf8");
    const troca = app.slice(app.indexOf("async function trocarAndar("));
    const arte = troca.indexOf('json(Andar.com("tema/atlas.json"))'), remontar = troca.indexOf("reiniciarAndar()");
    assert.ok(arte > 0 && arte < remontar, "a arte do andar novo é buscada antes de o prédio ser remontado");
    assert.ok(troca.indexOf("atlas = { img, json: mapaJson }") > troca.indexOf("await trocarLogo(config.logo)"),
      "o atlas só entra depois do logo, para não misturar o prédio antigo com a arte nova");
    assert.match(troca, /catch \(e\) \{\s*trocando = false;[\s\S]*Andar\.definir\(anterior\)/, "falhando o atlas, a troca volta atrás");
    assert.match(app, /const mapaJson = await json\(Andar\.com\("tema\/atlas\.json"\)\);/);
    assert.match(con, /const mapaJson = await json\(Andar\.com\("tema\/atlas\.json"\)\);/);
  }

  console.log("test_temas.js: ok");
})().catch(e => { console.error(e); process.exit(1); });
