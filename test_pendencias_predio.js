"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");

const app = readFileSync("static/app.js", "utf8");
const script = app.slice(app.indexOf("async function navegarPendenciaPredio"), app.indexOf('addEventListener("acesso:suspender"', app.indexOf("async function navegarPendenciaPredio")));
const agora = "2026-12-10T13:00:00Z";
const agente = { origem: "agentes", id: "run:r", tipo: "pergunta", desde: agora };
const terminal = { origem: "ponte", id: "term:t", tipo: "erro", desde: agora };
const id = "abcd1234";

function abrir() {
  const avisos = [], abertos = [];
  const c = {
    document: { hidden: false, addEventListener() {} }, window: {},
    Andar: { atual: "principal", geracao: 0 }, estado: { usuario: "ana", conexao: "conectado" },
    andares: [{ id: "principal" }, { id }], trocando: false, navegacaoPredio: 0, filaRecepcao: [],
    temResumoPredio: () => true, podeExibirRecepcao: () => true, recepcaoDoAndarAtual: () => true,
    recepcaoUI: { fechar() {}, abrir: () => abertos.push("fila") }, $: () => ({ focus() {} }),
    avisarNavegacaoPredio: msg => avisos.push(msg),
    marcarAndarNaUrl() {},
    abrirItemRecepcao: item => { if (item) abertos.push(item.id); return !!item; },
    ponteDiretaNoAndar: () => false, ponteDiretaLigada: () => false,
    recarregarAndares: async () => ({ andar: c.Andar.atual }),
    buscar: async () => true,
    trocarAndar: async andar => { c.Andar.atual = andar; c.Andar.geracao++; return true; },
  };
  vm.createContext(c);
  vm.runInContext(readFileSync("static/recepcao.js", "utf8"), c);
  c.Recepcao = c.window.Recepcao;
  vm.runInContext(script, c);
  return { c, avisos, abertos, navegar: (...args) => c.navegarPendenciaPredio(...args) };
}

test("uma resposta tardia não abre uma ficha de outra visita ao mesmo andar", async () => {
  const { c, navegar, avisos, abertos } = abrir();
  let terminar;
  c.trocarAndar = andar => {
    c.Andar.atual = andar; c.Andar.geracao++;
    return new Promise(resolve => { terminar = resolve; });
  };
  c.filaRecepcao = c.Recepcao.normalizarFila(
    [{ run_id: "r", status: "waiting_input", desde: agora }], [], () => []);
  const p = navegar(id, agente);
  c.Andar.geracao += 2; // saiu desse andar e voltou com outra visita
  terminar(true);
  await p;
  assert.deepEqual(abertos, []);
  assert.match(avisos.at(-1), /conferir/);
});

test("uma pendência resolvida não é substituída por outro run ou pelo mesmo run com tipo novo", async () => {
  const { c, navegar, avisos, abertos } = abrir();
  c.filaRecepcao = c.Recepcao.normalizarFila([
    { run_id: "outro", status: "waiting_input", desde: agora },
    { run_id: "r", status: "waiting_approval", desde: agora },
  ], [], () => []);
  await navegar(id, agente);
  assert.deepEqual(abertos, []);
  assert.match(avisos.at(-1), /mudou ou foi resolvida/);
  await navegar(id, null);
  assert.deepEqual(abertos, ["fila"]);
});

test("terminal aguarda o espelho da visita e respeita cobertura de sessão durante a leitura", async () => {
  const { c, navegar, abertos } = abrir();
  let recebeu, terminar;
  const esperando = new Promise(resolve => { recebeu = resolve; });
  c.window.Ponte = { situacao: () => "servidor",
    atualizarEspelho: () => new Promise(resolve => { terminar = resolve; recebeu(); }) };
  const p = navegar(id, terminal);
  await esperando;
  assert.deepEqual(abertos, []);
  c.filaRecepcao = c.Recepcao.normalizarFila([], [{ id: "t", estado: "erro", desde: agora }], () => []);
  c.podeExibirRecepcao = () => false;
  terminar(true);
  await p;
  assert.deepEqual(abertos, []);
  c.podeExibirRecepcao = () => true;
  c.window.Ponte.atualizarEspelho = async () => true;
  await navegar(id, terminal);
  assert.deepEqual(abertos, ["term:t"]);
});

test("a ficha exige acesso ao destino depois da última leitura do espelho", async () => {
  const { c, navegar, abertos, avisos } = abrir();
  c.filaRecepcao = c.Recepcao.normalizarFila([], [{ id: "t", estado: "erro", desde: agora }], () => []);
  const passos = [];
  c.window.Ponte = { situacao: () => "servidor", atualizarEspelho: async () => { passos.push("espelho"); return true; } };
  c.recarregarAndares = async () => { passos.push("config"); return { andar: "principal" }; };
  await navegar(id, terminal);
  assert.deepEqual(passos, ["espelho", "config"]);
  assert.deepEqual(abertos, []);
  assert.match(avisos.at(-1), /conferir/);
});

function trecho(inicio, fim) {
  const pos = app.indexOf(inicio);
  return app.slice(pos, app.indexOf(fim, pos));
}

const fezNada = () => {};
function prepararLeituras(c) {
  const pedidos = [];
  Object.assign(c, {
    Brincar: {}, TV: { atualizar: fezNada }, aparecer: true, config: {}, predio: { salas: [], baixo: [] },
    performance, clearTimeout, setTimeout, andares: [],
    json: url => new Promise(resolve => pedidos.push({ url, resolve })),
    $: () => ({ hidden: true, focus: fezNada, setAttribute: fezNada, removeAttribute: fezNada, addEventListener: fezNada }), aparencia: {},
    Clima: { definir: fezNada }, mundo: {}, falhou: false, localStorage: { setItem: fezNada },
    Vida: { sincronizar: fezNada, social: fezNada }, naSimulacao: () => false,
    modoDoServidor: fezNada, montar: fezNada, desenharFavoritos: fezNada, mostrarOlhando: fezNada,
    desenharPainel: fezNada, desenharEventos: fezNada, mostrarConexao: fezNada,
    paginaConversas: fezNada, enquadrarInicial: fezNada, vigiarSocial: fezNada, vigiarGreve: fezNada,
    mostrarElevador: fezNada,
  });
  if (!vm.isContext(c)) vm.createContext(c);
  vm.runInContext(trecho("// o servidor ainda sem a 1ª leitura", "// ---------- desenho"), c);
  vm.runInContext(trecho("let leituraElevador", "setInterval("), c);
  return pedidos;
}

test("estado e acesso que chegaram fora de ordem não sobrescrevem a visita atual", async () => {
  const c = { Andar: { atual: id, geracao: 3 }, trocando: false, estado: null, estadoAndar: "" };
  const pedidos = prepararLeituras(c);
  const velha = c.buscar(), nova = c.buscar();
  pedidos.pop().resolve({ usuario: "ana", tarefa: "nova" });
  await nova;
  pedidos.pop().resolve({ usuario: "ana", tarefa: "velha" });
  await velha;
  assert.equal(c.estado.tarefa, "nova");
  const configVelha = c.recarregarAndares(), configNova = c.recarregarAndares();
  pedidos.pop().resolve({ andar: id, andares: [{ id }] });
  await configNova;
  pedidos.pop().resolve({ andar: id, andares: [{ id }, { id: "revogado" }] });
  await configVelha;
  assert.deepEqual(c.config.andares, [{ id }]);
});

test("clique em Pendências termina com os polls de estado e acesso sobrepostos", async () => {
  const { c, navegar, abertos } = abrir();
  const pedidos = prepararLeituras(c);
  c.Andar.atual = id;
  c.andares = [{ id }];
  c.filaRecepcao = c.Recepcao.normalizarFila([{ run_id: "r", status: "waiting_input", desde: agora }], [], () => []);
  const clique = navegar(id, agente), pollEstado = c.buscar();
  assert.deepEqual(pedidos.map(p => p.url), ["api/estado"]);
  pedidos.shift().resolve({ usuario: "ana", conexao: "conectado" });
  await pollEstado;
  await new Promise(setImmediate);
  const pollAcesso = c.recarregarAndares();
  assert.deepEqual(pedidos.map(p => p.url), ["api/config"]);
  pedidos.shift().resolve({ andar: id, andares: [{ id }] });
  await Promise.all([clique, pollAcesso]);
  assert.deepEqual(abertos, ["run:r"]);
});

test("troca de favorito conclui com poll de estado sobreposto", async () => {
  const { c, abertos } = abrir();
  const pedidos = prepararLeituras(c);
  const config = { andar: id, andares: [{ id }] };
  c.andares = config.andares;
  const limpezas = [];
  Object.assign(c, {
    Timelapse: { suspender: () => limpezas.push("replay") },
    LinhaTempo: { limpar: () => limpezas.push("histórico") },
    fichaPendencia: null, limparFilaRecepcao: fezNada, fecharResumoSala: fezNada, reiniciarAndar: fezNada,
    enquadradoInicial: false, cam: {}, imagem: async () => ({}), atlas: null, Expediente: { definir: fezNada },
    aplicarConfig: fezNada, trocarLogo: fezNada, ligarAoVivo: fezNada, anunciarAndar: fezNada, nomeDoAndar: () => "Anexo",
    voltarDaBusca: () => abertos.push("mapa"),
  });
  Object.assign(c.Andar, {
    valido: () => true, com: url => url, seguir: fezNada,
    definir: andar => { c.Andar.atual = andar; c.Andar.geracao++; },
  });
  const json = c.json;
  c.json = url => url === "api/config" ? Promise.resolve(config) : url === "tema/atlas.json" ? Promise.resolve({}) : json(url);
  vm.runInContext(trecho("async function trocarAndar", "// ---------- telas"), c);
  vm.runInContext(trecho("// ---------- busca por nome", "// ---------- acontecendo agora"), c);
  const clique = c.abrirFavorito({ andar: id });
  await new Promise(setImmediate);
  const poll = c.buscar();
  assert.deepEqual(pedidos.map(p => p.url), ["api/estado"]);
  pedidos.shift().resolve({ usuario: "ana", conexao: "conectado" });
  await Promise.all([clique, poll]);
  assert.deepEqual(limpezas, ["replay", "histórico"]);
  assert.deepEqual(abertos, ["mapa"]);
  assert.equal(c.Andar.atual, id);
});

test("ficha aberta fecha quando chega uma nova espera com o mesmo terminal e tipo", () => {
  const { c } = abrir();
  const antiga = c.Recepcao.normalizarFila([], [{ id: "t", estado: "erro", desde: agora }], () => [])[0];
  c.fichaPendencia = c.Recepcao.identidadePendencia(antiga);
  c.filaRecepcao = [antiga];
  c.$ = () => ({ contains: () => true });
  let fechou = 0;
  c.fecharFichaDoAtalho = () => fechou++;
  vm.runInContext(trecho("function conferirFichaPendencia", "function desenharFilaRecepcao"), c);
  assert.equal(c.conferirFichaPendencia(), antiga);
  c.filaRecepcao = c.Recepcao.normalizarFila([], [{ id: "t", estado: "erro", desde: "2026-12-10T13:02:00Z" }], () => []);
  assert.equal(c.conferirFichaPendencia(), null);
  assert.equal(fechou, 1);
});
