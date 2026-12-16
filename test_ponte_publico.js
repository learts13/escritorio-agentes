"use strict";
// As páginas públicas (sem o ciclo de acesso) não usam o registro do token da ponte que a aba pode ter trazido de uma
// página do escritório: static/ponte_publico.js o tira quando a sessão termina, muda de geração, fica travada ou passa a
// ter o bloqueio ativo, e toda página pública o carrega.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const TOKEN = "ab".repeat(32), OUTRO = "cd".repeat(32);
const REGISTRO = JSON.stringify({ token: TOKEN, geracao: "g1", ordem: 1001 });
const solta = () => new Promise(r => setImmediate(r));
const espera = async () => { for (let i = 0; i < 20; i++) await solta(); };
const vigia = setTimeout(() => { console.error("test_ponte_publico.js: não terminou (espera presa)"); process.exit(1); }, 20000);

// Cada bloco é independente: uma falha não esconde as outras.
const blocos = [];
const bloco = (nome, fn) => blocos.push([nome, fn]);
let publicas = [];

function pagina({ registro = REGISTRO, legado = null, desligou = null, quebra = null, sessao = { ativa: true, geracao: "g1" }, semRede = false, segura = false, corpoInvalido = false, falhar = {} } = {}) {
  const aba = new Map(registro === null ? [] : [["firmopolis.ponte", registro]]);
  if (desligou !== null) aba.set("firmopolis.ponte-desligou", String(desligou));
  if (quebra !== null) aba.set("firmopolis.ponte-quebra", String(quebra));
  const local = new Map(legado === null ? [] : [["firmopolis.ponte", legado]]);
  const ouvintes = new Map(), relogios = new Map(), presos = [], chamadas = [], falhas = { getItem: false, setItem: false, removeItem: false, ...falhar };
  let id = 0, redeCaida = semRede;
  const registrar = alvo => (tipo, f) => { const chave = alvo + ":" + tipo; if (!ouvintes.has(chave)) ouvintes.set(chave, []); ouvintes.get(chave).push(f); };
  const armazenamento = m => ({   // cada operação pode falhar (toda, ou só nestas chaves)
    getItem: k => { if (falhas.getItem === true || falhas.getItem?.includes?.(k)) throw new DOMException("Sem armazenamento.", "InvalidAccessError"); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { if (falhas.setItem === true || falhas.setItem?.includes?.(k)) throw new DOMException("Sem espaço.", "QuotaExceededError"); m.set(k, String(v)); },
    removeItem: k => { if (falhas.removeItem === true || falhas.removeItem?.includes?.(k)) throw new DOMException("Sem armazenamento.", "InvalidAccessError"); m.delete(k); },
  });
  const contexto = {
    sessionStorage: armazenamento(aba), localStorage: armazenamento(local),
    fetch: async url => {
      chamadas.push(url);
      if (redeCaida) throw new Error("sem rede");
      const resposta = url !== "/api/acesso/estado" ? { ok: false, status: 404, json: async () => ({}) }
        : !sessao.ativa ? { ok: false, status: 401, json: async () => ({}) }
          : { ok: true, status: 200, json: corpoInvalido ? async () => { throw new SyntaxError("corpo inesperado"); } : async () => ({ estado: sessao.estado || "ativa", timeout_s: sessao.timeout_s ?? null, geracao: sessao.geracao }) };
      if (!segura) return resposta;
      return new Promise(res => presos.push(() => res(resposta)));   // a resposta é a do momento do pedido
    },
    addEventListener: registrar("window"),
    document: { hidden: false, addEventListener: registrar("document") },
    setInterval: fn => { relogios.set(++id, fn); return id; }, clearInterval: t => { relogios.delete(t); },
    DOMException,
  };
  contexto.window = contexto;
  vm.createContext(contexto);
  vm.runInContext(fs.readFileSync("static/ponte_publico.js", "utf8"), contexto);
  return {
    guardado: () => aba.get("firmopolis.ponte") ?? null,
    legado: () => local.get("firmopolis.ponte") ?? null,
    chamadas, presos: () => presos.length,
    soltar: (n = presos.length) => { for (const soltar of presos.splice(0, n)) soltar(); },
    falhar: (operacao, valor = true) => { falhas[operacao] = valor; },
    semRede: v => { redeCaida = v; },
    gravar: v => aba.set("firmopolis.ponte", v),
    avisar: (chave, valor) => { for (const f of ouvintes.get("window:storage") || []) f({ key: chave, newValue: valor }); },
    mostrar: () => { for (const f of ouvintes.get("document:visibilitychange") || []) f({ type: "visibilitychange" }); },
    voltar: () => { for (const f of ouvintes.get("window:pageshow") || []) f({ type: "pageshow", persisted: true }); },
    tique: () => { for (const fn of [...relogios.values()]) fn(); },
  };
}

bloco("sessão da mesma geração: o registro fica para a próxima página do escritório", async () => {
  const p = pagina({ legado: TOKEN });
  await espera();
  assert.equal(p.guardado(), REGISTRO);
  assert.equal(p.legado(), null, "o que versões anteriores deixavam na chave compartilhada sai");
});
bloco("a sessão terminou, outra conta entrou ou o registro não é legível: o registro sai", async () => {
  for (const [nome, o] of [["a sessão terminou", { sessao: { ativa: false } }], ["outra conta entrou", { sessao: { ativa: true, geracao: "g2" } }],
    ["o registro não é legível", { registro: "lixo" }]]) {
    const p = pagina(o);
    await espera();
    assert.equal(p.guardado(), null, nome + ": o registro sai");
  }
});
bloco("sem rede: o registro fica; a próxima página do escritório confere", async () => {
  const p = pagina({ semRede: true });
  await espera();
  assert.equal(p.guardado(), REGISTRO);
});
bloco("sem registro: a página pública não consulta a sessão", async () => {
  const p = pagina({ registro: null });
  await espera();
  assert.deepEqual(p.chamadas, []);
  p.tique(); await espera();
  assert.deepEqual(p.chamadas, [], "nem na vigia periódica");
});
bloco("o aviso de fim de sessão de outra aba: só o da mesma geração tira o registro", async () => {
  const p = pagina();
  await espera();
  p.avisar("firmopolis-acesso-fim", "g2:evento-1");
  assert.equal(p.guardado(), REGISTRO, "aviso de outra sessão: o registro fica");
  p.avisar("firmopolis-acesso-fim", null);
  assert.equal(p.guardado(), REGISTRO);
  p.avisar("firmopolis-acesso-fim", "g1:evento-2");
  assert.equal(p.guardado(), null, "aviso da mesma sessão: o registro sai na hora");
});
bloco("a sessão vence sem aviso: o registro sai ao mostrar a página, ao voltar pelo histórico ou no intervalo", async () => {
  // cada página tem a sua sessão, e a sessão só muda depois de a página ter sido carregada com ela ativa
  for (const [nome, vencer, consultar] of [
    ["ao mostrar a página", s => { s.ativa = false; }, p => p.mostrar()],
    ["ao voltar pelo histórico", s => { s.geracao = "g2"; }, p => p.voltar()],
    ["no intervalo", s => { s.ativa = false; }, p => p.tique()],
  ]) {
    const sessao = { ativa: true, geracao: "g1" };
    const p = pagina({ sessao });
    await espera();
    assert.equal(p.guardado(), REGISTRO, nome + ": com a sessão ativa, o registro fica");
    vencer(sessao);
    consultar(p);
    await espera();
    assert.equal(p.guardado(), null, nome + ": o registro sai");
  }
});
bloco("a página volta do histórico antes de o escritório sair: o registro que ele grava depois é examinado", async () => {
  const sessao = { ativa: true, geracao: "g1" };
  const p = pagina({ registro: null, sessao });   // sem registro na hora do pageshow
  await espera();
  p.voltar(); await espera();
  assert.deepEqual(p.chamadas, [], "sem registro, a página não consulta a sessão");
  p.gravar(REGISTRO);   // o pagehide do escritório, logo depois do pageshow
  sessao.ativa = false;   // a sessão vence sem aviso
  p.tique(); await espera();
  assert.equal(p.guardado(), null, "o registro que apareceu depois sai na vigia seguinte");
});
bloco("a leitura do armazenamento falha: nada é consultado, e o registro é examinado quando o armazenamento volta", async () => {
  const p = pagina({ sessao: { ativa: false }, falhar: { getItem: true } });
  await espera();
  assert.deepEqual(p.chamadas, [], "com o armazenamento indisponível, a página não consulta a sessão");
  assert.equal(p.guardado(), REGISTRO, "e não mexe no que não conseguiu ler");
  p.falhar("getItem", false);
  p.tique(); await espera();
  assert.equal(p.guardado(), null, "quando o armazenamento volta, o registro é examinado");
});
bloco("a remoção falha: o descarte não está concluído, e a limpeza é repetida quando o armazenamento volta", async () => {
  const p = pagina({ sessao: { ativa: false }, falhar: { removeItem: true } });
  await espera();
  assert.equal(p.guardado(), REGISTRO, "a remoção falhou: o registro continua lá");
  p.falhar("removeItem", false);
  p.tique(); await espera();
  assert.equal(p.guardado(), null, "a vigia seguinte repete a limpeza");
});
bloco("registro anterior ao último desligamento, ou sem ordem (de outra versão): não serve, e sai sem consultar a sessão", async () => {
  for (const [nome, o] of [
    ["a ponte foi desligada depois do registro", { desligou: 1001 }],
    ["a ponte foi desligada depois do registro, com outro desligamento no meio", { desligou: 1500 }],
    ["o registro é de outra versão (sem ordem)", { registro: JSON.stringify({ token: TOKEN, geracao: "g1", epoca: 0 }) }],
    ["o registro não tem ordem de intenção", { registro: JSON.stringify({ token: TOKEN, geracao: "g1", ordem: 0 }) }],
  ]) {
    const p = pagina(o);
    await espera();
    assert.equal(p.guardado(), null, nome + ": o registro sai");
    assert.deepEqual(p.chamadas, [], nome + ": sem consultar a sessão");
  }
});
bloco("registro posterior ao último desligamento: serve, e a sessão decide", async () => {
  const p = pagina({ desligou: 1000 });   // o desligamento veio antes da intenção que autorizou o registro
  await espera();
  assert.equal(p.guardado(), REGISTRO, "o registro fica para a próxima página do escritório");
  assert.deepEqual(p.chamadas, ["/api/acesso/estado"], "e a sessão foi consultada");
});
bloco("a consulta que estava em andamento quando o registro foi trocado não apaga o registro novo", async () => {
  const sessao = { ativa: false };
  const p = pagina({ sessao, segura: true });   // a consulta inicial fica em andamento
  await espera();
  assert.equal(p.presos(), 1, "a consulta está em andamento");
  const novo = JSON.stringify({ token: OUTRO, geracao: "g2", ordem: 2001 });
  p.gravar(novo);   // o escritório gravou outro registro (outra sessão, outro token)
  Object.assign(sessao, { ativa: true, geracao: "g2" });
  p.soltar(); await espera();
  assert.equal(p.guardado(), novo, "a resposta antiga não mexe no registro novo");
  sessao.ativa = false;   // a sessão nova termina
  p.tique(); await espera();
  assert.equal(p.presos(), 1, "a vigia seguinte consulta o registro novo");
  p.soltar(); await espera();
  assert.equal(p.guardado(), null, "e a consulta nova decide: o registro novo sai");
});
bloco("a consulta que começou antes de a página voltar do histórico não decide: decide a consulta nova", async () => {
  const p = pagina({ sessao: { ativa: false }, segura: true });
  await espera();
  assert.equal(p.presos(), 1, "a consulta inicial está em andamento");
  p.voltar(); await espera();   // a página voltou do histórico
  assert.equal(p.presos(), 2, "a volta pelo histórico começa uma consulta nova");
  p.soltar(1); await espera();   // só a resposta antiga chega
  assert.equal(p.guardado(), REGISTRO, "a resposta antiga não decide");
  p.soltar(); await espera();
  assert.equal(p.guardado(), null, "a consulta nova decide: a sessão terminou");
});
bloco("a remoção já decidida (401) com a remoção falhando e a rede caída: o registro sai quando o armazenamento volta, sem nova consulta", async () => {
  const p = pagina({ sessao: { ativa: false }, falhar: { removeItem: true } });
  await espera();
  assert.equal(p.guardado(), REGISTRO, "a remoção falhou: o registro continua lá");
  const consultas = p.chamadas.length;
  p.semRede(true);   // a rede cai antes de o armazenamento voltar
  p.falhar("removeItem", false);
  p.tique(); await espera();
  assert.equal(p.guardado(), null, "a vigia seguinte repete a remoção já decidida");
  assert.equal(p.chamadas.length, consultas, "sem consultar de novo");
});
bloco("a remoção pendente é a do registro examinado: o registro trocado fica, e é examinado depois", async () => {
  const p = pagina({ sessao: { ativa: false }, falhar: { removeItem: true } });
  await espera();
  assert.equal(p.guardado(), REGISTRO, "a remoção falhou: o registro continua lá");
  const consultas = p.chamadas.length;
  const novo = JSON.stringify({ token: OUTRO, geracao: "g2", ordem: 2001 });
  p.gravar(novo);   // o escritório gravou outro registro (outra sessão, outro token) antes de a remoção pendente ser repetida
  p.semRede(true);   // a rede cai
  p.falhar("removeItem", false);
  p.tique(); await espera();
  assert.equal(p.guardado(), novo, "a remoção pendente não apaga um registro que ela não examinou");
  assert.equal(p.chamadas.length, consultas, "sem consultar de novo");
  p.semRede(false);
  p.tique(); await espera();
  assert.equal(p.guardado(), null, "a vigia seguinte examina o registro novo: a sessão dele terminou");
});
bloco("sessão travada, bloqueio ativo ou corpo que não é o estado da sessão: o registro sai", async () => {
  for (const [nome, o] of [
    ["a sessão está travada", { sessao: { ativa: true, geracao: "g1", estado: "travada" } }],
    ["o bloqueio está ativo", { sessao: { ativa: true, geracao: "g1", timeout_s: 300 } }],
    ["o corpo não é o estado da sessão", { corpoInvalido: true }],
  ]) {
    const p = pagina(o);
    await espera();
    assert.equal(p.guardado(), null, nome + ": o registro sai");
  }
});
bloco("registro anterior à última passagem interrompida: não serve, e sai sem consultar a sessão", async () => {
  const p = pagina({ quebra: 2 });   // a passagem do período 2 se interrompeu: o que é anterior a ela não vale
  await espera();
  assert.equal(p.guardado(), null, "o registro sai");
  assert.deepEqual(p.chamadas, [], "sem consultar a sessão");
});
bloco("registro posterior à última passagem interrompida: serve, e a sessão decide", async () => {
  const p = pagina({ quebra: 1 });   // a intenção que autorizou o registro veio depois da passagem interrompida
  await espera();
  assert.equal(p.guardado(), REGISTRO, "o registro fica para a próxima página do escritório");
  assert.deepEqual(p.chamadas, ["/api/acesso/estado"], "e a sessão foi consultada");
});
bloco("toda página pública carrega o script, e o servidor o serve", async () => {
  publicas = fs.readdirSync("static").filter(f => f.endsWith(".html") && !fs.readFileSync("static/" + f, "utf8").includes("acesso.js"));
  assert.ok(publicas.length >= 6, "páginas públicas: " + publicas.join(", "));
  for (const f of publicas) assert.match(fs.readFileSync("static/" + f, "utf8"), /<script src="\/ponte_publico\.js"><\/script>/, f + " precisa carregar /ponte_publico.js");
  const py = fs.readFileSync("escritorio.py", "utf8");
  assert.match(py, /"ponte_publico\.js":\s*"text\/javascript/, "escritorio.py precisa servir ponte_publico.js");
  const publico = py.match(/^PUBLICOS\s*=\s*\{([^}]*)\}/m);
  assert.ok(publico && /"ponte_publico\.js"/.test(publico[1]), "ponte_publico.js precisa estar em PUBLICOS (sem login)");
});

(async () => {
bloco("R8-8: o aviso de fim de sessão que chega antes do registro vale quando o registro chega, mesmo sem rede", async () => {
  const p = pagina({ registro: null, semRede: true });   // sem registro e sem rede
  await espera();
  p.avisar("firmopolis-acesso-fim", "g1:evento");   // outra aba encerra a sessão antes de o registro chegar
  p.gravar(REGISTRO);   // o pagehide do escritório, depois do pageshow desta página
  p.tique();
  await espera();
  assert.equal(p.guardado(), null, "o registro da geração encerrada sai, sem consultar a rede");
  assert.equal(p.chamadas.length, 0);
  const q = pagina({ semRede: true, falhar: { getItem: ["firmopolis.ponte"] } });   // o registro existe, mas a leitura falha quando o aviso chega
  await espera();
  q.avisar("firmopolis-acesso-fim", "g1:evento");
  q.falhar("getItem", false);
  q.tique();
  await espera();
  assert.equal(q.guardado(), null, "o aviso que chegou com a leitura falhando também vale depois");
});
bloco("R8-8: o aviso de outra geração, guardado, não tira o registro desta sessão", async () => {
  const p = pagina({ semRede: true });
  await espera();
  p.avisar("firmopolis-acesso-fim", "g2:evento");   // outra sessão terminou
  p.tique();
  await espera();
  assert.equal(p.guardado(), REGISTRO, "o registro da sessão atual fica");
});
bloco("passagem interrompida sem número de período: o registro não serve, e sai sem consultar a sessão", async () => {
  const p = pagina({ quebra: "?" });
  await espera();
  assert.equal(p.guardado(), null, "o registro sai");
  assert.equal(p.chamadas.length, 0, "sem consultar a sessão");
});
bloco("R9-7: aviso de fim já aplicado continua protegendo registro da mesma geração que chegue depois, sem rede", async () => {
  const p = pagina({ semRede: true });
  await espera();
  const antes = p.chamadas.length;
  p.avisar("firmopolis-acesso-fim", "g1:evento");
  assert.equal(p.guardado(), null, "o aviso remove o registro na hora");
  p.gravar(REGISTRO);   // saída atrasada reintroduz o registro da geração encerrada
  p.tique();
  await espera();
  assert.equal(p.guardado(), null, "o aviso já aplicado continua valendo e remove o registro tardio");
  assert.equal(p.chamadas.length, antes, "sem consultar a rede");
});
bloco("R9-7: múltiplos avisos de outras gerações são deduplicados e não expulsam aviso anterior até o teto", async () => {
  const p = pagina({ registro: null, semRede: true });
  await espera();
  p.avisar("firmopolis-acesso-fim", "g1:evento");
  for (let i = 0; i < 10; i++) p.avisar("firmopolis-acesso-fim", "g2:evento-" + i);
  for (let i = 3; i <= 12; i++) p.avisar("firmopolis-acesso-fim", "g" + i + ":evento");
  p.gravar(REGISTRO);
  p.tique();
  await espera();
  assert.equal(p.guardado(), null, "o aviso de g1 permanece guardado e remove o registro");
  assert.equal(p.chamadas.length, 0, "sem consultar a rede");
});
  const falhas = [];
  for (const [nome, fn] of blocos) {
    try { await fn(); } catch (e) { falhas.push(nome); console.error("FALHOU: " + nome + "\n" + ((e && e.stack) || e)); }
  }
  clearTimeout(vigia);
  if (falhas.length) { console.error("test_ponte_publico.js: " + falhas.length + " bloco(s) com falha"); process.exit(1); }
  console.log("test_ponte_publico.js: ok (" + blocos.length + " blocos, " + publicas.length + " páginas públicas)");
})().catch(e => { console.error(e); process.exit(1); });
