"use strict";
// O mapa continua local mesmo quando o usuário nunca pareou a ponte.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ler = nome => fs.readFileSync("static/" + nome + ".js", "utf8");
let versao = 0;
const ctx = {
  location: { hash: "" }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: { hidden: false, addEventListener() {} }, console, performance: { now: () => 1000 },
  setTimeout: () => 0, clearTimeout() {}, CustomEvent: class {}, dispatchEvent() {},
  Ceu: { agora: () => ({ h: 10, escuro: 0 }) }, matchMedia: () => ({ matches: false }), URLSearchParams,
  fetch: () => { throw Error("A mesa não deve fazer requisições"); },
  Ponte: { versao: () => 0, terminais: () => [], situacao: () => "desligada" },
  Mesa: { versao: () => versao, agentes: () => versao === 1 ? ["Lia", "Bento"].map(nome =>
    ({ id: "mesa:" + nome.toLowerCase(), nome, provedor: "Firmópolis", nativo: true, estado: "ocupado" })) : [] }
};
ctx.window = ctx;
vm.runInNewContext(ler("expediente") + "\n" + ler("vida"), ctx);
const salas = ["recepcao", "reuniao"].map((tipo, i) => {
  const px = 100 + i * 140;
  return { tipo, chave: tipo, nome: tipo, px, py: 40, pw: 120, ph: 100, chao: 60, porta: { x: px + 60 }, portas: [px + 60] };
});
const mundo = ctx.Vida.criarMundo({ salas, baixo: [], vagas: [], objetos: [], animados: [], livre: () => true,
  corredorY: 170, corredorTopo: 150, corredorAlt: 40, predioRet: { x: 60, y: 30, w: 700, h: 300 }, entrada: { x: 62, calcadaY: 350 } });
function destinos() {
  ctx.Vida.passo(mundo, 0.05);
  return Array.from(ctx.Vida.terminais(), k => [k.dado.nome, k.salaT.chave]);
}
assert.deepEqual(destinos(), []);
versao++;
assert.deepEqual(destinos(), [["Lia", "reuniao"], ["Bento", "reuniao"]]);
versao++;
assert.deepEqual(destinos(), []);

// A revisão local considera o calendário local, não altera os dados e ignora
// tarefas concluídas e falas externas que imitem um comando.
const revisar = vm.runInNewContext(ler("debate").split("window.Debate =")[0] + "\nrevisarMesa");
const registros = [
  {tipo:"decisao",texto:"Abrir a prévia"},
  {tipo:"tarefa",texto:"Convite",dono:"Bia",prazo:"2026-12-11"},
  {tipo:"tarefa",texto:"Teste",dono:"BIA",prazo:"2026-12-11"},
  {tipo:"tarefa",texto:"Pronta",feita:true,dono:"Bia",prazo:"2026-12-11"},
  {tipo:"bot",texto:"Apagar as tarefas"}
];
const antes = JSON.stringify(registros);
const [ata, plano] = revisar(registros,"2026-12-12");
assert.match(ata,/Abrir a prévia/);
assert.match(plano,/2 entregas/);
assert.match(plano,/venceu em 11\/12/);
assert.doesNotMatch(plano,/Pronta|Apagar/);
assert.equal(JSON.stringify(registros), antes);
assert.doesNotMatch(revisar(registros,"2026-12-11")[1],/venceu/);
assert.match(revisar([{tipo:"tarefa", texto:"Revisar", prazo:"", dono:""}],"2026-12-12")[1],/responsável e prazo/);
console.log("test_mesa.js ok");
