// O transporte é local ao teste. A seleção, reserva, autorização e entrega rodam no cliente real.
"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { createHash, webcrypto } = require("node:crypto");
const vm = require("node:vm");
const Missoes = require("./static/missoes.js");
const fonte = readFileSync("static/cidade_sync.js", "utf8");
const projeto = { id: "sede", nome: "Sede", cor: Missoes.cores[0], estilo: "torre" };
const titulo = "Revisar entrega";
const destino = { provedor: "MausBot", nome: "Revisão", vinculo: "a".repeat(64), id: "z".repeat(24) };
const ticket = "b".repeat(32);
const pausa = ms => new Promise(resolve => setTimeout(resolve, ms));
async function ate(pronto) {
  for (let i = 0; i < 200 && !pronto(); i++) await pausa(5);
  assert.ok(pronto());
}
function ambiente(opcoes = {}) {
  const plano = Missoes.mudar(Missoes.vazio(), { acao: "criar", id: "m", titulo, projeto, equipe: ["privado"] });
  const dados = { plano, usuario: "ana", andar: "principal", executar: true, rev: 1, fila: {
    m: { nome: destino.nome, provedor: destino.provedor, estado: "agendada",
      vinculo: createHash("sha256").update(destino.vinculo).digest("hex") }
  } };
  const envios = [], posts = [], erros = [], mudancas = [];
  const document = { hidden: false };
  const a = { document, dados, envios, posts, erros, mudancas, vigente: true };
  const ok = d => ({ ok: true, json: async () => structuredClone(d) });
  const Ponte = {
    situacao: () => "ligada",
    canalBots() {
      const ws = {
        readyState: 1, close() { this.readyState = 3; this.onclose?.(); },
        send(s) {
          const p = JSON.parse(s);
          const responder = d => ws.onmessage?.({ data: JSON.stringify({ v: 1, tipo: "bots_resultado", id: p.id, ...d }) });
          if (p.tipo === "bots_listar") {
            responder({ estado: "pronto", destinos: [opcoes.alvo || destino] }); return;
          }
          envios.push(p);
          a.responder = () => responder({ estado: "resposta", texto: "Conferido." });
          if (opcoes.perder) ws.close();
          else if (!opcoes.esperar) a.responder();
        }
      };
      queueMicrotask(() => ws.onopen?.());
      return ws;
    }
  };
  const ctx = {
    window: { Ponte, AcessoSessao: { ponteDireta: () => true } }, Ponte, Missoes, document, crypto: webcrypto,
    naSimulacao: () => false, setInterval() {}, clearInterval() {}, setTimeout, clearTimeout, AbortController,
    TextEncoder, Andar: { com: url => url },
    async fetch(url, opt) {
      if (url === "api/ponte") return ok({ decidir: !opcoes.revogar || posts.length === 0 });
      if (!opt.body) return ok(dados);
      const { rev, op } = JSON.parse(opt.body);
      posts.push(op);
      if (rev !== dados.rev || opcoes.conflito) return { ok: false, status: 409 };
      if (op.acao === "fachada") await new Promise(resolve => { a.liberar = resolve; });
      dados.rev++;
      if (op.acao === "reservar") {
        dados.fila.m.estado = "enviando";
        dados.fila.m.em = Date.now();
        if (opcoes.trocar) a.vigente = false;
        return ok({ ...dados, ticket });
      }
      if (op.acao === "resultado") Object.assign(dados.fila.m, { estado: op.estado, resposta: op.resposta });
      return ok(dados);
    }
  };
  vm.runInNewContext(fonte, ctx);
  a.sync = ctx.window.CidadeSync.criar({ usuario: dados.usuario, andar: dados.andar, aberto: () => true,
    vigente: () => a.vigente, receber: d => mudancas.push(d), falha: msg => erros.push(msg) });
  return a;
}

test("aguarda liberação, envia só o título e não reenvia após nova leitura", async () => {
  const a = ambiente();
  a.dados.plano.tarefas[0].eventos[0].bloqueada = true;
  await a.sync.atualizar();
  assert.equal(a.posts.length, 0);
  a.dados.plano.tarefas[0].eventos[0].bloqueada = false; a.dados.rev++;
  await a.sync.atualizar();
  await ate(() => a.posts.length === 2);
  await a.sync.atualizar();
  assert.deepEqual(a.envios, [{ v: 1, tipo: "bots_enviar", id: ticket, acao: destino.id, texto: titulo }]);
  assert.equal(a.posts[0].vinculo, destino.vinculo);
  assert.equal(a.posts[1].resposta, "Conferido.");
  assert.ok(a.mudancas.every(d => !d.ticket));
  a.sync.encerrar();
});

test("uma edição em andamento não descarta a resposta e não serializa a sala", async () => {
  const a = ambiente({ esperar: true });
  await a.sync.atualizar();
  await ate(() => a.responder);
  const sala = { ...projeto };
  sala.sala = sala;
  const escrita = a.sync.salvar({ acao: "fachada", projeto: sala });
  await ate(() => a.liberar);
  a.responder();
  await pausa(10);
  assert.equal(a.posts.length, 2);
  a.liberar();
  await escrita;
  await ate(() => a.posts.length === 3);
  assert.deepEqual(a.posts[1].projeto, projeto);
  assert.deepEqual(a.posts[2], { acao: "resultado", id: "m", ticket, estado: "resposta", resposta: "Conferido." });
  assert.equal(a.envios.length, 1);
  a.sync.encerrar();
});

test("ponte substituída, sessão trocada, conflito e revogação impedem o envio", async () => {
  for (const opcoes of [{ alvo: { ...destino, vinculo: "c".repeat(64) } }, { trocar: true }, { conflito: true }, { revogar: true }]) {
    const a = ambiente(opcoes);
    await a.sync.atualizar();
    await ate(() => a.erros.length || !a.vigente || a.dados.fila.m.estado === "incerto");
    assert.equal(a.envios.length, 0);
    a.sync.encerrar();
  }
});

test("aba oculta não dispara e perda de conexão após envio nunca repete a tarefa", async () => {
  const a = ambiente({ perder: true });
  a.document.hidden = true;
  await a.sync.atualizar();
  assert.equal(a.mudancas.length, 0);
  a.document.hidden = false;
  await a.sync.atualizar();
  await ate(() => a.dados.fila.m.estado === "incerto");
  await a.sync.atualizar();
  assert.equal(a.envios.length, 1);
  a.sync.encerrar();
});
