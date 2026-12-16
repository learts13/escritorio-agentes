"use strict";
// Ponte local (static/ponte.js, Firmópolis onda 2): liga só com token, pede o subprotocolo certo, confere cada morador do
// contrato v1, tira o terminal no "saiu", limpa tudo quando a ponte cai e tenta de novo sozinha; o token é do ciclo de
// acesso (acesso.js), e a ponte só fecha os canais e limpa os campos quando a sessão é coberta ou encerrada.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const TimesAuto = require("./static/times_auto.js");
const app = fs.readFileSync("static/app.js", "utf8");
const salasDaPonte = app.slice(app.indexOf("// salas automáticas das bands"), app.indexOf("// Reconstrói o prédio"));

const TOKEN = "ab".repeat(32);
const abertos = [], timers = [], pedidos = [];
let respostaSrv = { status: 404, corpo: "" };   // o GET /api/ponte (o espelho no servidor)
class FalsoWS {
  constructor(url, protocolos) { this.url = url; this.protocolos = protocolos; abertos.push(this); }
  close() { this.fechado = true; }
  send(m) { (this.enviados ||= []).push(m); }
}
function criar(tokenSalvo, acesso) {
  abertos.length = 0; timers.length = 0; pedidos.length = 0;
  // o ciclo de acesso (acesso.js) guarda o token da ponte na memória da aba; a ponte só lê e grava por ele
  const memoria = { token: tokenSalvo || "" }, campos = new Map(), guardado = new Map(), eventos = [];
  // o contrato do ciclo de acesso: o token só é entregue e gravado com a ponte direta autorizada
  const padrao = { ponteDireta: () => true, paginaAtiva: () => true,
    ponteToken() { return this.ponteDireta() ? memoria.token : ""; },
    guardarPonte(t) { if (t && !this.ponteDireta()) return false; memoria.token = t || ""; return true; } };
  const ouvintes = { window: new Map(), document: new Map() };
  const registrar = alvo => (tipo, f) => { if (!ouvintes[alvo].has(tipo)) ouvintes[alvo].set(tipo, []); ouvintes[alvo].get(tipo).push(f); };
  const contexto = {
    WebSocket: FalsoWS, JSON, Object, Math, Map, Array, CustomEvent: class { constructor(t) { this.type = t; } },
    localStorage: { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: k => guardado.delete(k) },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    document: { readyState: "complete", hidden: false, getElementById: id => campos.get(id) || null, addEventListener: registrar("document") },
    location: { origin: "https://escritorio.exemplo.com" },
    fetch: async (url, op) => { pedidos.push({ url, op }); const r = await respostaSrv; return { ok: r.status === 200, status: r.status, text: async () => typeof r.corpo === "function" ? r.corpo() : r.corpo, json: async () => JSON.parse(r.corpo || "{}") }; },
  };
  contexto.window = { dispatchEvent: e => { eventos.push(e.type); for (const f of ouvintes.window.get(e.type) || []) f(e); return true; },
    addEventListener: registrar("window") };
  if (acesso !== null) contexto.window.AcessoSessao = acesso || padrao;   // null: sem o ciclo de acesso
  vm.createContext(contexto);
  vm.runInContext(fs.readFileSync("static/expediente.js", "utf8"), contexto);
  vm.runInContext(fs.readFileSync("static/ponte.js", "utf8"), contexto);
  contexto.TimesAuto = contexto.window.TimesAuto = TimesAuto;
  contexto.Brincar = { demo: false };
  contexto.config = { times: [] };
  vm.runInContext(salasDaPonte, contexto);
  return { Ponte: contexto.window.Ponte, Andar: contexto.window.Andar, salas: contexto.salasDasBands, eventos, guardado, campos, memoria,
    // o que a página ouviria: os eventos do window (acesso:suspender, acesso:retomar) e o submit de um formulário
    disparar: (tipo, ev = {}) => contexto.window.dispatchEvent({ type: tipo, ...ev }),
    submeter: alvo => { for (const f of ouvintes.document.get("submit") || []) f({ type: "submit", target: alvo }); } };
}
const mensagem = (ws, d) => ws.onmessage({ data: JSON.stringify(d) });
const morador = (id, estado, extra = {}) => ({ id, nome: "Ada", provedor: "codex", estado, projeto: "loja", atividade: { ferramenta: "Edit" }, ...extra });

// sem token salvo: nenhuma conexão
let { Ponte } = criar(null);
assert.equal(abertos.length, 0, "sem token, a ponte nem é procurada");
assert.equal(Ponte.situacao(), "desligada");

// token inválido devolvido pelo ciclo de acesso é ignorado
criar("nao-e-hex");
assert.equal(abertos.length, 0);

// com token: um WebSocket para 127.0.0.1, com o token como subprotocolo
const p = criar(TOKEN);
Ponte = p.Ponte;
assert.equal(abertos.length, 1, "com o token do ciclo de acesso, a ponte liga");
const ws = abertos[0];
assert.equal(ws.url, "ws://127.0.0.1:47820/ws");
assert.deepEqual([...ws.protocolos], ["firmopolis.v1", "token." + TOKEN]);
ws.onopen();
assert.equal(Ponte.situacao(), "ligada");
assert.equal(Ponte.leituraDireta(), "carregando");

// snapshot: só moradores válidos, com o estado traduzido e o programa pelo nome
mensagem(ws, { v: 1, tipo: "snapshot", moradores: [
  morador("a", "ocupado"), morador("b", "esperando_permissao"), morador("c", "esperando_resposta"), morador("d", "ocioso"), morador("e", "erro"),
  morador("f", "dormindo"), { id: "", estado: "ocupado" }, null, morador("g\u0000", "ocupado", { nome: "x".repeat(300), provedor: "outro" })] });
const lista = Ponte.terminais();
assert.deepEqual([...lista.map(t => t.estado)], ["ocupado", "aprovacao", "pergunta", "livre", "erro", "ocupado"]);
assert.equal(lista[0].provedor, "Codex");
assert.equal(lista[5].id, "g", "caractere de controle sai");
assert.equal(lista[5].nome.length, 40, "nome cortado");
assert.equal(lista[5].provedor, "Terminal", "programa desconhecido");
assert.ok(p.eventos.includes("ponte"));

// versão do contrato diferente: ignorada
const v0 = Ponte.versao();
mensagem(ws, { v: 2, tipo: "saiu", id: "a" });
assert.equal(Ponte.versao(), v0);

// mudança e saída
mensagem(ws, { v: 1, tipo: "morador", morador: morador("a", "esperando_resposta") });
assert.equal(Ponte.terminais().find(t => t.id === "a").estado, "pergunta");
mensagem(ws, { v: 1, tipo: "saiu", id: " a " });
assert.ok(!Ponte.terminais().some(t => t.id === "a"), "o id do saiu passa pela mesma limpeza");

// os campos novos (onda 6): papel, workspace, band, ajudantes, desde e solto, conferidos e cortados
mensagem(ws, { v: 1, tipo: "snapshot", workspaces: [
  { id: "w1", nome: "Loja", bands: [{ id: "b1", nome: "Front" }, { id: "", nome: "sem id" }, ...Array.from({ length: 40 }, (_, i) => ({ id: "x" + i, nome: "B" }))] },
  ...Array.from({ length: 40 }, (_, i) => ({ id: "w" + (i + 2), nome: "W\u0007" + i, bands: null })), null],
  moradores: [
    morador("m", "ocupado", { gerente: true, papel: "Maestro", workspace_id: "w1", band_id: "b1", ajudantes: 2, desde: "2026-11-20T10:00:00Z", solto: false }),
    morador("n", "ocioso", { papel: "p".repeat(80), workspace_id: 5, band_id: null, ajudantes: 500, desde: "ontem", solto: true }),
    morador("o", "ocioso", { ajudantes: -3 }), morador("q", "ocioso", { ajudantes: 1.5 })] });
const [tm, tn, to, tq] = Ponte.terminais();
assert.deepEqual([tm.papel, tm.workspace, tm.band, tm.ajudantes, tm.desde, tm.solto, tm.gerente], ["Maestro", "w1", "b1", 2, "2026-11-20T10:00:00Z", false, true]);
assert.deepEqual([tn.papel.length, tn.workspace, tn.band, tn.ajudantes, tn.desde, tn.solto], [40, "", "", 99, "", true], "corta, confere e limita");
assert.equal(to.ajudantes, 0); assert.equal(tq.ajudantes, 0);
assert.equal(Ponte.workspace("w1"), "Loja");
assert.equal(Ponte.band("w1", "b1"), "Front");
assert.equal(Ponte.band("w1", "x29"), "B");
assert.equal(Ponte.band("w1", "x30"), "", "32 bands por workspace (o sem id conta)");
assert.equal(Ponte.workspace("w32"), "W30", "controle sai");
assert.equal(Ponte.workspace("w33"), "", "32 workspaces");
assert.equal(Ponte.workspace("nada"), ""); assert.equal(Ponte.band("nada", "b1"), "");
// só as bands em uso (com terminal vivo) viram sugestão de sala; a band "B" das 30 vazias não entra
assert.deepEqual([...Ponte.bands()], ["Loja"], "a sala é o workspace, não a band");
mensagem(ws, { v: 1, tipo: "morador", morador: morador("r", "ocupado", { workspace_id: "w2", band_id: null }) });
assert.deepEqual([...Ponte.bands()], ["Loja", "W0"], "um por workspace em uso");

// o dia: por morador, com a hora em ms, o estado traduzido (desconhecido sai), a ferramenta cortada e os 200 mais novos
const evs = [{ ts: "2026-11-20T10:05:00Z", morador_id: "m", estado: "ocioso", ferramenta: "" },
  { ts: "2026-11-20T10:00:00Z", morador_id: "m", estado: "ocupado", ferramenta: "Edit".repeat(20), alvo: "segredo" },
  { ts: "2026-11-20T10:06:00Z", morador_id: "m", estado: "dormindo", ferramenta: "x" }, { ts: "quando?", morador_id: "m", estado: "ocupado" },
  ...Array.from({ length: 250 }, (_, i) => ({ ts: new Date(Date.UTC(2026, 10, 20, 11, 0, i)).toISOString(), morador_id: "n", estado: "ocupado", ferramenta: "Bash" + i }))];
mensagem(ws, { v: 1, tipo: "dia", eventos: evs });
const dm = Ponte.dia("m");
assert.deepEqual([...dm.map(e => e.estado)], ["ocupado", "livre"], "em ordem, sem o desconhecido nem a hora quebrada");
assert.equal(dm[0].ts, Date.parse("2026-11-20T10:00:00Z"));
assert.equal(dm[0].ferramenta.length, 40);
assert.ok(!("alvo" in dm[0]), "o alvo nunca fica");
const dn = Ponte.dia("n");
assert.equal(dn.length, 200, "teto de 200");
assert.equal(dn.at(-1).ferramenta, "Bash249", "ficam os mais novos");
dm.push({}); assert.equal(Ponte.dia("m").length, 2, "o dia sai em cópia");

// mudou o estado ou a ferramenta: um evento a mais, com a hora de agora; igual, nada
mensagem(ws, { v: 1, tipo: "morador", morador: morador("m", "ocupado", { atividade: { ferramenta: "Bash" } }) });
assert.equal(Ponte.dia("m").length, 3);
assert.equal(Ponte.dia("m").at(-1).ferramenta, "Bash");
assert.ok(Date.now() - Ponte.dia("m").at(-1).ts < 5000);
mensagem(ws, { v: 1, tipo: "morador", morador: morador("m", "ocupado", { atividade: { ferramenta: "Bash" }, projeto: "outro" }) });
assert.equal(Ponte.dia("m").length, 3, "sem duplicar");
mensagem(ws, { v: 1, tipo: "morador", morador: morador("m", "esperando_permissao", { atividade: { ferramenta: "Bash" } }) });
assert.equal(Ponte.dia("m").at(-1).estado, "aprovacao");

// um dia novo substitui o inteiro
mensagem(ws, { v: 1, tipo: "dia", eventos: [] });
assert.equal(Ponte.dia("m").length, 0); assert.equal(Ponte.dia("n").length, 0);
mensagem(ws, { v: 1, tipo: "dia", eventos: [{ ts: "2026-11-20T10:00:00Z", morador_id: "m", estado: "ocupado", ferramenta: "Edit" }] });

// JSON quebrado não derruba nada
ws.onmessage({ data: "{nao" });

const religar = () => timers.filter(t => t.fn.name === "conectar").at(-1);
// a ponte caiu: os terminais saem do mapa e a reconexão é agendada, com espera crescente
ws.onclose();
assert.equal(Ponte.terminais().length, 0);
assert.equal(Ponte.dia("m").length, 0, "o dia sai junto");
assert.equal(Ponte.workspace("w1"), "", "e os workspaces");
assert.equal(Ponte.situacao(), "sem-ponte");
assert.equal(religar().ms, 3000);
religar().fn();
assert.equal(abertos.length, 2, "tentou de novo");
abertos[1].onclose();
assert.equal(religar().ms, 6000, "a espera dobra");

// ---------- espelho: sem a ponte local, lê do servidor, com a mesma conferência; a local tem prioridade ----------
(async () => {
  const solta = () => new Promise(r => setImmediate(r));
  const lerSrv = () => timers.filter(t => t.fn.name === "lerServidor").at(-1);
  const espelho = (moradores, extra = {}) => ({ status: 200, corpo: JSON.stringify({ ativo: true, idade_s: 3, moradores,
    workspaces: [{ id: "w1", nome: "Loja\u0007", bands: [] }], dia: [{ ts: "2026-11-20T10:00:00Z", morador_id: "s1", estado: "ocupado", ferramenta: "Edit", alvo: "x" }], ...extra }) });

  respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false }) };
  let q = criar(null); await solta();
  assert.equal(pedidos[0].url, "api/ponte", "sem token, pergunta ao servidor");
  assert.equal(pedidos[0].op.cache, "no-store");
  assert.equal(q.Ponte.situacao(), "desligada");
  assert.equal(lerSrv().ms, 30000, "sem espelho, pergunta devagar");

  respostaSrv = espelho([morador("s1", "ocupado", { nome: "x".repeat(90) }), morador("s2", "dormindo"), null]);
  lerSrv().fn(); await solta();
  assert.equal(q.Ponte.situacao(), "servidor");
  assert.deepEqual([...q.Ponte.terminais().map(t => t.id)], ["s1"], "a mesma conferência");
  assert.equal(q.Ponte.terminais()[0].nome.length, 40);
  assert.equal(q.Ponte.workspace("w1"), "Loja");
  assert.equal(q.Ponte.dia("s1").length, 1); assert.ok(!("alvo" in q.Ponte.dia("s1")[0]));
  assert.equal(lerSrv().ms, 3000, "ativo: a cada 3 s");
  const v1 = q.Ponte.versao();
  respostaSrv = espelho([morador("s1", "ocupado", { nome: "x".repeat(90) }), morador("s2", "dormindo"), null], { idade_s: 6 });
  lerSrv().fn(); await solta();
  assert.equal(q.Ponte.versao(), v1, "igual (só a idade mudou): a tela não redesenha");

  respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false }) };
  lerSrv().fn(); await solta();
  assert.equal(q.Ponte.terminais().length, 0, "o espelho parou: os terminais saem");
  assert.equal(q.Ponte.situacao(), "desligada");

  respostaSrv = { status: 403, corpo: "" };
  lerSrv().fn(); await solta();
  assert.equal(lerSrv().ms, 60000, "sem permissão (saguão): espaça");

  // com a ponte local: o espelho só enquanto ela não liga; ligada, ela manda e o servidor nem é lido
  respostaSrv = espelho([morador("s1", "ocupado")]);
  q = criar(TOKEN); await solta();
  assert.equal(q.Ponte.situacao(), "servidor");
  const local = abertos[0];
  local.onopen();
  assert.equal(q.Ponte.situacao(), "ligada");
  assert.equal(q.Ponte.leituraDireta(), "carregando");
  mensagem(local, { v: 1, tipo: "snapshot", moradores: [morador("l1", "ocioso")] });
  assert.equal(q.Ponte.leituraDireta(), "pronto");
  const n = pedidos.length;
  lerSrv().fn(); await solta();
  assert.equal(pedidos.length, n, "ligada, o servidor não é lido");
  assert.deepEqual([...q.Ponte.terminais().map(t => t.id)], ["l1"]);
  local.onclose(); await solta();
  assert.equal(q.Ponte.situacao(), "servidor", "a local caiu: volta ao espelho na hora");
  assert.deepEqual([...q.Ponte.terminais().map(t => t.id)], ["s1"]);
  abertos.at(-1).onclose(); await solta();
  assert.deepEqual([...q.Ponte.terminais().map(t => t.id)], ["s1"], "tentar a local de novo não apaga o espelho");

  // ---------- responder pelo escritório: os pedidos só para quem decide, conferidos; Permitir/Negar pelo caminho certo ----------
  const ID = "A".repeat(22);
  const pedidoSrv = { id: ID, morador_id: "s1", tipo: "permissao", ferramenta: "Bash", resumo: "git push", completo: true, resta_s: 60 };
  respostaSrv = espelho([morador("s1", "esperando_permissao")], { pendentes: [pedidoSrv, { ...pedidoSrv, id: "curto" }] });
  q = criar(null); await solta();
  assert.equal(q.Ponte.podeDecidir(), false);
  assert.equal(q.Ponte.pendentes("s1").length, 0, "sem o decidir do servidor, nenhum pedido");
  respostaSrv = espelho([morador("s1", "esperando_permissao")], { decidir: true, pendentes: [pedidoSrv, { ...pedidoSrv, id: "curto" }, { ...pedidoSrv, id: "B".repeat(22), resta_s: 9999 }] });
  lerSrv().fn(); await solta();
  assert.equal(q.Ponte.podeDecidir(), true);
  const ps = q.Ponte.pendentes("s1");
  assert.deepEqual([...ps.map(x => x.id)], [ID, "B".repeat(22)], "id inválido sai");
  assert.equal(ps[0].resumo, "git push");
  assert.equal(ps[0].completo, true);
  assert.ok(ps[1].ate - Date.now() <= 600000, "prazo no máximo 10 min");
  respostaSrv = { status: 410, corpo: "" };
  await q.Ponte.decidir(ID, "permitir");
  const ult = pedidos.at(-1);
  assert.equal(ult.url, "api/ponte/decidir");
  assert.equal(ult.op.method, "POST");
  assert.deepEqual(JSON.parse(ult.op.body), { id: ID, acao: "permitir" });
  assert.equal(q.Ponte.pendentes("s1").length, 1, "410: já respondido ou vencido, sai da tela");
  await q.Ponte.decidir("B".repeat(22), "talvez");
  assert.equal(pedidos.at(-1), ult, "ação fora de permitir/negar não sai");
  // caracteres enganosos ficam visíveis e o pedido vira incompleto: permitir não sai daqui
  respostaSrv = espelho([morador("s1", "esperando_permissao")], { decidir: true, pendentes: [
    { ...pedidoSrv, id: "D".repeat(22), resumo: "ls \u202egpj.exe\u200b\u0085" }, { ...pedidoSrv, id: "E".repeat(22), completo: false }] });
  lerSrv().fn(); await solta();
  const enganoso = q.Ponte.pendentes("s1").find(x => x.id === "D".repeat(22));
  assert.equal(enganoso.resumo, "ls ‹U+202E›gpj.exe‹U+200B›‹U+0085›");
  assert.equal(enganoso.completo, false, "o texto mudou aqui: incompleto");
  assert.equal(q.Ponte.pendentes("s1").find(x => x.id === "E".repeat(22)).completo, false);
  await q.Ponte.decidir("E".repeat(22), "permitir");
  assert.ok(!pedidos.some(x => x.url === "api/ponte/decidir" && x.op.body.includes("E".repeat(22))), "incompleto: permitir não sai daqui");

  // ponte local: "atender" só para quem decide, o pedido pelo /ws e a decisão de volta por ele
  respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false, decidir: true }) };
  q = criar(TOKEN); await solta();
  const lw = abertos[0];
  lw.readyState = 1; lw.onopen();
  assert.deepEqual(lw.enviados, ['{"v":1,"tipo":"atender"}']);
  const expira = new Date(Date.now() + 60000).toISOString();
  mensagem(lw, { v: 1, tipo: "pendente", pendente: { id: ID, morador_id: "l1", tipo: "permissao", ferramenta: "Bash", resumo: "ls", expira_em: expira } });
  mensagem(lw, { v: 1, tipo: "pendente", pendente: { id: "C".repeat(22), morador_id: "l1", ferramenta: "Bash", expira_em: new Date(Date.now() - 1).toISOString() } });
  mensagem(lw, { v: 1, tipo: "pendente", pendente: { id: "<script>", morador_id: "l1", expira_em: expira } });
  assert.deepEqual([...q.Ponte.pendentes("l1").map(x => x.id)], [ID], "vencido e id estranho ficam de fora");
  await q.Ponte.decidir(ID, "negar");
  assert.deepEqual(JSON.parse(lw.enviados.at(-1)), { v: 1, tipo: "decidir", id: ID, acao: "negar" });
  mensagem(lw, { v: 1, tipo: "resolvido", id: ID, por: "local" });
  assert.equal(q.Ponte.pendentes("l1").length, 0, "resolvido sai");
  respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false }) };
  q = criar(TOKEN); await solta();
  abertos[0].readyState = 1; abertos[0].onopen();
  assert.equal(abertos[0].enviados, undefined, "quem não decide não atende");

  // ---------- perguntas: o texto conferido aqui (recusa, nunca troca), pelo /ws ou pelo servidor ----------
  const tr = q.Ponte.textoResposta;
  for (const ruim of ["", "   ", "a\nb", "a\rb", "a\tb", "\u001b[A", "a\u0000b", "a\u007fb", "a\u0085b", "a\u009bb", "a\\nb",
    "a\u202eb", "a\u2066b", "a\u200bb", "a\u200db", "\ufeffa", "a\u2028b", "a\u2029b", "a\ue000b", "a\u{E0041}b", "a\ud800b", "é".repeat(1001), null, 5, "-x", "  --raw x"]) {
    assert.equal(tr(ruim), null, JSON.stringify(ruim));
  }
  assert.equal(tr("  sim, pode  "), "sim, pode");
  assert.equal(tr("é".repeat(1000)), "é".repeat(1000));
  assert.equal(tr("👍🏽 日本語 ✓ \"x\" $(y) -z"), "👍🏽 日本語 ✓ \"x\" $(y) -z");

  respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false, decidir: true }) };
  q = criar(TOKEN); await solta();
  const pw = abertos[0];
  pw.readyState = 1; pw.onopen();
  const PID = "P".repeat(22);
  mensagem(pw, { v: 1, tipo: "pendente", pendente: { id: PID, morador_id: "l1", tipo: "pergunta", via: "maestri", ferramenta: "", resumo: "", completo: true, expira_em: expira } });
  const pp = q.Ponte.pendentes("l1")[0];
  assert.equal(pp.tipo, "pergunta");
  assert.equal(pp.via, "maestri");
  assert.equal(pp.completo, false, "pergunta nunca é completa");
  await q.Ponte.decidir(PID, "permitir");
  assert.equal(pw.enviados.length, 1, "pergunta não recebe permitir");
  assert.equal(await q.Ponte.responder(PID, "linha\noutra"), false);
  assert.equal(pw.enviados.length, 1, "texto recusado não sai");
  assert.match(q.Ponte.pendentes("l1")[0].erro, /linha só/);
  assert.equal(await q.Ponte.responder(PID, " sim "), true);
  assert.deepEqual(JSON.parse(pw.enviados.at(-1)), { v: 1, tipo: "responder", id: PID, texto: "sim" });
  mensagem(pw, { v: 1, tipo: "recusado", id: PID, motivo: "estado" });
  assert.equal(q.Ponte.pendentes("l1")[0].erro, "O terminal não está mais esperando uma resposta.");
  assert.equal(q.Ponte.pendentes("l1")[0].enviando, false, "recusado: dá para tentar de novo");

  // pela ponte de outra máquina: o mesmo POST, com a ação responder e o texto
  const perguntaSrv = { id: PID, morador_id: "s1", tipo: "pergunta", via: "opencode", ferramenta: "", resumo: "Qual banco?", completo: false, resta_s: 120 };
  respostaSrv = espelho([morador("s1", "esperando_resposta")], { decidir: true, pendentes: [perguntaSrv] });
  q = criar(null); await solta();
  assert.equal(q.Ponte.pendentes("s1")[0].via, "opencode");
  respostaSrv = { status: 409, corpo: JSON.stringify({ erro: "estado" }) };
  assert.equal(await q.Ponte.responder(PID, "Postgres"), false);
  assert.deepEqual(JSON.parse(pedidos.at(-1).op.body), { id: PID, acao: "responder", texto: "Postgres" });
  assert.equal(q.Ponte.pendentes("s1")[0].erro, "O terminal não está mais esperando uma resposta.");
  respostaSrv = { status: 200, corpo: "{}" };
  assert.equal(await q.Ponte.responder(PID, "Postgres"), true);
  assert.equal(q.Ponte.pendentes("s1").length, 0, "respondida, sai");

  // Uma resposta de A só vale durante a visita em que foi requisitada, mesmo ao voltar rápido para A.
  const principal = "principal", outro = "bbbbbbbb";
  const nomes = (nome, setor) => [{ id: "w1", nome, bands: [{ id: "b1", nome: setor }] }];
  const dia = (id, ferramenta) => [{ ts: "2026-11-20T10:00:00Z", morador_id: id, estado: "esperando_permissao", ferramenta }];
  const terminal = id => morador(id, "esperando_permissao", { workspace_id: "w1", band_id: "b1" });
  const leituraDoAndar = (id, workspace, setor, ferramenta, pendentes) => espelho([terminal(id)], {
    workspaces: nomes(workspace, setor), dia: dia(id, ferramenta), decidir: true, pendentes,
  });
  const filaSaturada = Array.from({ length: 16 }, (_, i) => ({ ...pedidoSrv, id: String(i).padStart(22, "A") }));
  const novoA = { ...pedidoSrv, id: "Z".repeat(22) };
  const novoB = { ...pedidoSrv, id: "Y".repeat(22), morador_id: "s2" };
  const pendA = leituraDoAndar("s1", "Projeto A", "Setor A", "Revisão A", filaSaturada);
  const retornoA = leituraDoAndar("s1", "Projeto A atualizado", "Setor A atualizado", "Revisão nova", [novoA]);
  const pendB = leituraDoAndar("s2", "Projeto B", "Setor B", "Revisão B", [novoB]);
  const ids = () => Array.from(q.Ponte.terminais(), t => t.id);
  const salas = () => Array.from(q.salas(), s => s.nome);
  const conferirLeituras = (workspace, setor, id, historico) => {
    assert.deepEqual([...q.Ponte.bands()], workspace ? [workspace] : []);
    assert.equal(q.Ponte.workspace("w1"), workspace);
    assert.equal(q.Ponte.band("w1", "b1"), setor);
    assert.deepEqual(Array.from(q.Ponte.dia(id), e => e.ferramenta), historico ? [historico] : []);
    assert.deepEqual(salas(), workspace ? [workspace] : [], "o mapa só usa salas da fonte válida");
  };
  function atrasar(resposta) {
    let entregar;
    respostaSrv = { ...resposta, corpo: () => new Promise(r => { entregar = () => r(resposta.corpo); }) };
    const leitura = lerSrv().fn();
    return async () => { entregar(); await leitura; };
  }
  for (const volta of [false, true]) {
    respostaSrv = pendA;
    q = criar(null); await solta();
    const geracao = q.Andar.geracao;
    assert.equal(q.Ponte.pendentes("s1").length, 16, "A ocupa todo o limite do espelho");
    conferirLeituras("Projeto A", "Setor A", "s1", "Revisão A");
    q.Andar.definir(principal);
    assert.equal(q.Andar.geracao, geracao, "o mesmo andar conserva a geração");
    const entregar = atrasar(pendA);
    await solta();   // o GET já respondeu os headers, o navegador ainda lê o corpo
    q.Andar.definir(outro);
    assert.deepEqual(ids(), [], "o snapshot espelhado de A sai ao trocar");
    conferirLeituras("", "", "s1", "");
    assert.equal(q.Ponte.pendentes("s1").length, 0);
    const totalChamadas = pedidos.length;
    await q.Ponte.decidir(filaSaturada[0].id, "negar");
    assert.equal(pedidos.length, totalChamadas, "um controle antigo não envia pedido pelo andar novo");
    if (volta) q.Andar.definir(principal);
    assert.equal(q.Andar.geracao, geracao + (volta ? 2 : 1));
    await entregar();
    assert.deepEqual(ids(), [], "o corpo da visita encerrada não repovoa a fila");
    conferirLeituras("", "", "s1", "");
    assert.equal(q.Ponte.pendentes("s1").length, 0);
    respostaSrv = volta ? retornoA : pendB;
    await lerSrv().fn();
    assert.equal(pedidos.at(-1).url, volta ? "api/ponte" : `api/ponte?andar=${outro}`);
    assert.deepEqual(ids(), [volta ? "s1" : "s2"], "o polling continua lendo o andar ativo");
    const atual = volta ? novoA : novoB;
    assert.deepEqual(Array.from(q.Ponte.pendentes(atual.morador_id), p => p.id), [atual.id],
      "a primeira leitura válida entra mesmo se a fila anterior ocupava as 16 vagas");
    if (volta) conferirLeituras("Projeto A atualizado", "Setor A atualizado", "s1", "Revisão nova");
    else {
      conferirLeituras("Projeto B", "Setor B", "s2", "Revisão B");
      assert.equal(q.Ponte.dia("s1").length, 0);
    }
  }

  // A abertura do WebSocket local dá precedência à fonte local, inclusive se o GET já estiver em andamento.
  respostaSrv = pendA;
  q = criar(TOKEN); await solta();
  const entregar = atrasar(pendA);
  await solta();
  const wsLocal = abertos[0];
  wsLocal.onopen();
  assert.deepEqual(ids(), [], "entre abrir o socket e receber seu snapshot não reaproveita o espelho");
  conferirLeituras("", "", "s1", "");
  mensagem(wsLocal, { v: 1, tipo: "snapshot", moradores: [terminal("l1")], workspaces: nomes("Projeto local", "Setor local") });
  mensagem(wsLocal, { v: 1, tipo: "dia", eventos: dia("l1", "Revisão local") });
  conferirLeituras("Projeto local", "Setor local", "l1", "Revisão local");
  q.Andar.definir(outro);
  mensagem(wsLocal, { v: 1, tipo: "pendente", pendente: { ...pedidoSrv, morador_id: "l1", expira_em: expira } });
  await entregar();
  assert.deepEqual(ids(), ["l1"], "a troca e o GET remoto atrasado preservam o morador local");
  assert.equal(q.Ponte.pendentes("l1").length, 1, "a geração limita a leitura espelhada");
  conferirLeituras("Projeto local", "Setor local", "l1", "Revisão local");
  q.Andar.definir(principal);
  conferirLeituras("Projeto local", "Setor local", "l1", "Revisão local");
  assert.equal(q.Ponte.pendentes("s1").length, 0);

  // Um POST em andamento mantém o estado na mesma visita. Ao voltar, ele não pode apagar a nova leitura do mesmo ID.
  respostaSrv = retornoA; q = criar(null); await solta();
  let concluir;
  respostaSrv = new Promise(r => { concluir = r; });
  const envio = q.Ponte.decidir(novoA.id, "negar");
  respostaSrv = retornoA;
  await lerSrv().fn();
  assert.equal(q.Ponte.pendentes("s1")[0].enviando, true, "a releitura conserva o envio em andamento");
  q.Andar.definir(outro); q.Andar.definir(principal);
  await lerSrv().fn();
  assert.equal(q.Ponte.pendentes("s1")[0].enviando, false, "a nova geração recebe o pedido com estado próprio");
  concluir({ status: 410, corpo: "{}" });
  await envio;
  assert.equal(q.Ponte.pendentes("s1")[0].id, novoA.id, "a confirmação tardia não apaga o pedido da visita atual");

  respostaSrv = new Promise(r => { concluir = r; });
  const recusado = q.Ponte.decidir(novoA.id, "negar");
  respostaSrv = retornoA;
  await lerSrv().fn();
  concluir({ status: 409, corpo: "{}" });
  await recusado;
  const atual = q.Ponte.pendentes("s1")[0];
  assert.equal(atual.enviando, false, "a recusa encerra o envio mesmo depois de outro GET");
  assert.equal(atual.erro, "Só dá para negar daqui; para permitir, responda no terminal.");

  // ---------- sessão coberta ou encerrada: a ponte fecha os canais e limpa os campos; o token é do ciclo de acesso ----------
  {
    respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false }) };
    let suspensa = false, token = TOKEN, gravacoes = 0;
    const acesso = { ponteDireta: () => !suspensa, paginaAtiva: () => !suspensa,
      ponteToken: () => suspensa ? "" : token, guardarPonte: t => { if (t && suspensa) return false; gravacoes++; token = t || ""; return true; } };
    const q = criar(TOKEN, acesso); await solta();
    q.guardado.set("firmopolis.ponte", "do-acesso");
    assert.equal(abertos.length, 1, "com a sessão ativa, a ponte liga");
    q.campos.set("pt-token", { value: "colado" });
    q.campos.set("as-pt-token", { value: "colado no assistente" });
    suspensa = true;
    q.disparar("acesso:suspender");
    assert.equal(q.Ponte.situacao(), "desligada", "suspendeu: a ponte fecha");
    assert.ok(abertos[0].fechado, "o canal fecha");
    assert.equal(q.campos.get("pt-token").value, "", "o campo do token não fica com o valor colado");
    assert.equal(q.campos.get("as-pt-token").value, "", "nem o do assistente");
    assert.equal(gravacoes, 0, "a ponte não mexe no token: quem guarda é o ciclo de acesso");
    assert.equal(q.guardado.get("firmopolis.ponte"), "do-acesso", "nem no armazenamento");
    suspensa = false;
    q.disparar("acesso:retomar"); await solta();
    assert.equal(abertos.length, 2, "retomou: religa com o token que o ciclo de acesso devolveu");
    q.submeter({ action: "https://escritorio.exemplo.com/sair" });
    assert.equal(gravacoes, 0, "o formulário de sair também é do ciclo de acesso");
    suspensa = true;
    q.disparar("acesso:descartar");
    assert.equal(q.Ponte.situacao(), "desligada", "descartou (a sessão terminou): fecha na hora");
    assert.ok(abertos[1].fechado);
    suspensa = false;
    assert.equal(q.Ponte.usarToken(TOKEN), "", "colado de novo, liga");
    assert.equal(abertos.length, 3);
    assert.equal(token, TOKEN, "e o ciclo de acesso guarda o novo");
  }
  {   // sem o ciclo de acesso (acesso.js não carregou): a ponte local não liga nem guarda token
    respostaSrv = { status: 200, corpo: JSON.stringify({ ativo: false }) };
    const q = criar(TOKEN, null); await solta();
    assert.equal(abertos.length, 0);
    assert.equal(q.Ponte.situacao(), "desligada");
    assert.match(q.Ponte.usarToken(TOKEN), /bloqueio ativo/);
    assert.equal(abertos.length, 0);
    assert.equal(q.Ponte.ativa(), false);
  }

  {   // o ciclo de acesso recusa o token (teto de intenções, sessão coberta): a ponte não liga, preserva conexão anterior e diz o motivo
    let aceita = false, atual = "";
    const recusa = {
      ponteDireta: () => true, paginaAtiva: () => true,
      ponteToken: () => atual,
      guardarPonte: t => { if (!aceita) return false; atual = t; return true; },
    };
    const r = criar(null, recusa);
    assert.equal(r.Ponte.situacao(), "desligada");
    assert.match(r.Ponte.usarToken(TOKEN), /não pôde registrar/, "a recusa do ciclo de acesso chega à interface");
    assert.equal(abertos.length, 0, "e nenhuma conexão é aberta");
    assert.equal(r.memoria.token, "", "o token não entra na memória do ciclo de acesso");
    aceita = true;
    assert.equal(r.Ponte.usarToken(TOKEN), "", "quando aceito, liga normalmente");
    assert.equal(abertos.length, 1);
    assert.ok(!abertos[0].fechado, "conexão aberta");
    aceita = false;
    assert.match(r.Ponte.usarToken("cd".repeat(32)), /não pôde registrar/, "recusa posterior ao tentar trocar");
    assert.equal(abertos.length, 1, "nenhuma nova conexão é aberta");
    assert.ok(!abertos[0].fechado, "a conexão existente permanece aberta após a recusa");
    assert.equal(atual, TOKEN, "o token anterior permanece ativo");
  }

  console.log("test_ponte.js: ok");
})().catch(e => { console.error(e); process.exit(1); });
