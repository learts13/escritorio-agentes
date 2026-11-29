"use strict";
// Festa por cidade (Festas.naCidade): a data local de cada fuso, a precedência local > nacional > universal, a base com as
// festas desligadas, as datas móveis e a neve do Natal no norte. Relógio fixo: o instante é sempre passado à função.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const MUNDO = JSON.parse(fs.readFileSync("static/mundo/mundo.json", "utf8"));
const CODIGO = new vm.Script(fs.readFileSync("static/festas.js", "utf8"), { filename: "static/festas.js" });

function festas(busca = "", desligadas = []) {
  const contexto = vm.createContext({ window: {}, location: { search: busca }, URLSearchParams, Intl });
  CODIGO.runInContext(contexto);
  const F = contexto.window.Festas;
  F.configurar({ desligadas });
  return F;
}
const em = iso => new Date(iso);
const RECIFE = { id: "recife", uf: "PE" }, BELEM = { id: "belem", uf: "PA" };
const LISBOA = { id: "lisboa", uf: "", pais: "Portugal" }, TOQUIO = { id: "toquio", uf: "", pais: "Japão" };
const chaveDe = r => (r ? r.chave : null);
const DIAS = (de, ate) => {
  const r = [];
  for (let t = Date.UTC(de, 0, 1); t < Date.UTC(ate + 1, 0, 1); t += 86400000) r.push(new Date(t).toISOString().slice(0, 10));
  return r;
};

// regressão: nos 5 anos, uma cidade brasileira sem festa regional dá o mesmo que o ativa() do dia, com e sem desligadas
function regressao() {
  for (const desligadas of [[], ["natal", "junina", "programador"]]) {
    let comFesta = 0;
    for (const dia of DIAS(2026, 2030)) {
      const F = festas("?data=" + dia, desligadas), a = F.ativa(), n = F.naCidade(RECIFE);
      assert.equal(chaveDe(n), chaveDe(a), `${dia} desligadas=${desligadas.join()}`);
      if (a) { comFesta++; assert.equal(n.nome, a.nome, dia); assert.deepEqual([...n.enfeites], [...a.enfeites], dia); }
    }
    assert.ok(comFesta > 100, "a regressão passou por dias de festa");
  }
}

function fusos() {
  const F = festas();
  // 01/12 02:30 UTC: em Lisboa já é dezembro; no Recife ainda é 30/11
  assert.equal(chaveDe(F.naCidade(LISBOA, em("2026-12-01T02:30Z"))), "natal");
  assert.equal(F.naCidade(RECIFE, em("2026-12-01T02:30Z")), null);
  // 01/12 04:30 UTC: o -3 já virou, o -4 (AM, MT, MS, RR, RO) já virou e o Acre (-5) ainda não
  const t = em("2026-12-01T04:30Z");
  assert.equal(chaveDe(F.naCidade(RECIFE, t)), "natal");
  for (const uf of ["AM", "MT", "MS", "RR", "RO"]) assert.equal(chaveDe(F.naCidade({ id: "x", uf }, t)), "natal", uf);
  assert.equal(F.naCidade({ id: "rio-branco", uf: "AC" }, t), null, "Acre ainda em 30/11");
  assert.equal(F.naCidade({ id: "manaus", uf: "AM" }, em("2026-12-01T03:30Z")), null, "Manaus ainda em 30/11");
  // 31/12 local no Acre e 01/01 em Tóquio: Réveillon nos dois
  const virada = em("2027-01-01T03:30Z");
  assert.equal(chaveDe(F.naCidade({ id: "rio-branco", uf: "AC" }, virada)), "anonovo");
  assert.equal(chaveDe(F.naCidade(TOQUIO, virada)), "anonovo");
  // UF desconhecida ou ausente: Brasília
  assert.equal(chaveDe(F.naCidade({ id: "x", uf: "ZZ" }, t)), "natal");
  assert.equal(chaveDe(F.naCidade({ id: "x" }, em("2026-12-01T02:30Z"))), null);
  // sem o instante, vale agora
  assert.doesNotThrow(() => F.naCidade(RECIFE));
  // a tabela dos fusos, e cada um deles existe no Intl
  assert.deepEqual({ ...F.FUSO_UF }, { AC: "America/Rio_Branco", AM: "America/Manaus", RR: "America/Boa_Vista",
    RO: "America/Porto_Velho", MT: "America/Cuiaba", MS: "America/Campo_Grande" });
  const esperados = { lisboa: "Europe/Lisbon", luanda: "Africa/Luanda", maputo: "Africa/Maputo",
    "buenos-aires": "America/Argentina/Buenos_Aires", montevideu: "America/Montevideo", santiago: "America/Santiago",
    "cidade-do-mexico": "America/Mexico_City", "nova-york": "America/New_York", londres: "Europe/London", paris: "Europe/Paris",
    madri: "Europe/Madrid", toquio: "Asia/Tokyo" };
  assert.deepEqual(Object.keys(F.EXTERIOR).sort(), MUNDO.exterior.map(c => c.id).sort(), "as 12 cidades de fora do mundo.json");
  for (const [id, fuso] of Object.entries(esperados)) assert.equal(F.EXTERIOR[id].fuso, fuso, id);
  for (const fuso of [...Object.values(F.FUSO_UF), "America/Sao_Paulo", ...Object.values(esperados)]) {
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en-CA", { timeZone: fuso }), fuso);
  }
}

// a cidade pelo id do mundo.json (as do Brasil com a UF; as de fora sem)
const TODAS = [...MUNDO.cidades, ...MUNDO.niveis.brasil.medias];
const cid = id => { const c = TODAS.find(x => x.id === id); return c ? { id, uf: c.uf } : { id, uf: "" }; };
const ATLAS = JSON.parse(fs.readFileSync("static/mundo/atlas.json", "utf8"));
const FESTAS_1X = JSON.parse(/FESTAS_1X = (\[[^\]]*\])/.exec(fs.readFileSync("ferramentas/montar_mundo.py", "utf8"))[1]);
const na = (id, dia, desligadas = []) => chaveDe(festas("?data=" + dia, desligadas).naCidade(cid(id)));

// fase 3: as tabelas regionais (a.1) e do exterior (a.2), dia a dia, pela data local (?data=)
function calendario() {
  const casos = [
    ["salvador", "2027-02-01", "iemanja"], ["salvador", "2027-02-03", null], ["salvador", "2035-02-02", "iemanja"],
    ["recife", "2035-02-02", "carnaval"],
    ...["caruaru", "campina-grande", "mossoro"].flatMap(id => [[id, "2027-06-01", "saojoao"], [id, "2027-06-30", "saojoao"], [id, "2027-07-01", "junina"]]),
    ["sao-luis", "2027-06-22", "junina"], ["sao-luis", "2027-06-23", "bumba-meu-boi"], ["sao-luis", "2027-06-30", "bumba-meu-boi"],
    ["manaus", "2027-06-24", "junina"], ["manaus", "2027-06-25", "parintins"], ["manaus", "2027-06-27", "parintins"], ["manaus", "2028-07-01", "parintins"],
    ...["porto-alegre", "pelotas", "caxias-do-sul", "santa-maria"].flatMap(id => [[id, "2027-09-14", "farroupilha"], [id, "2027-09-20", "farroupilha"],
      [id, "2027-09-07", "independencia"]]),
    ["belem", "2027-10-07", null], ["belem", "2027-10-08", "cirio"], ["belem", "2027-10-10", "cirio"], ["belem", "2026-10-11", "cirio"],
    ["blumenau", "2027-10-05", null], ["blumenau", "2027-10-06", "oktoberfest"], ["blumenau", "2027-10-24", "oktoberfest"],
    ["blumenau", "2027-10-25", "halloween"], ["blumenau", "2026-10-10", null], ["blumenau", "2028-10-10", null],
    ["caxias-do-sul", "2028-02-23", null], ["caxias-do-sul", "2028-02-24", "festa-da-uva"], ["caxias-do-sul", "2028-02-27", "festa-da-uva"],
    ["recife", "2028-02-27", "carnaval"], ["caxias-do-sul", "2028-03-12", "festa-da-uva"], ["caxias-do-sul", "2028-03-13", null],
    ["caxias-do-sul", "2027-02-25", null],
    ["toquio", "2026-02-16", null], ["lisboa", "2026-02-16", null], ["montevideu", "2027-02-07", "carnaval"],
    ["toquio", "2026-09-13", "programador"], ["madri", "2027-01-04", null],
  ];
  // exterior em 2027 (Páscoa em 28/03): o primeiro e o último dia de cada janela, e nada no dia seguinte
  const PASCOA = ["03-25", "03-29"], fora = [
    ["madri", "reyes", "01-05", "01-06"], ["madri", "pascoa", ...PASCOA], ["madri", "san-isidro", "05-14", "05-15"],
    ["lisboa", "pascoa", ...PASCOA], ["lisboa", "santos-populares", "06-01", "06-30"],
    ["montevideu", "carnaval", "02-05", "02-10"], ["montevideu", "pascoa", ...PASCOA], ["montevideu", "independencia-uy", "08-24", "08-25"],
    ["luanda", "carnaval", "02-05", "02-10"], ["luanda", "pascoa", ...PASCOA], ["luanda", "independencia-ao", "11-10", "11-11"],
    ["toquio", "hanami", "03-25", "04-07"], ["toquio", "tanabata", "07-06", "07-07"],
    ["nova-york", "pascoa", ...PASCOA], ["nova-york", "independencia-eua", "07-03", "07-04"], ["nova-york", "halloween", "10-25", "11-01"],
    ["londres", "pascoa", ...PASCOA], ["londres", "halloween", "10-25", "11-01"], ["londres", "bonfire", "11-04", "11-05"],
    ["paris", "pascoa", ...PASCOA], ["paris", "14-juillet", "07-13", "07-14"],
    ["cidade-do-mexico", "pascoa", ...PASCOA], ["cidade-do-mexico", "independencia-mx", "09-15", "09-16"], ["cidade-do-mexico", "muertos", "10-31", "11-02"],
    ["buenos-aires", "pascoa", ...PASCOA], ["buenos-aires", "25-de-mayo", "05-24", "05-25"], ["buenos-aires", "9-de-julio", "07-08", "07-09"],
    ["santiago", "pascoa", ...PASCOA], ["santiago", "fiestas-patrias", "09-17", "09-19"],
    ["maputo", "pascoa", ...PASCOA], ["maputo", "independencia-mz", "06-24", "06-25"],
  ];
  const seguinte = md => new Date(Date.parse(`2027-${md}T00:00Z`) + 86400000).toISOString().slice(0, 10);
  for (const [id, k, ini, fim] of fora) casos.push([id, "2027-" + ini, k], [id, "2027-" + fim, k], [id, seguinte(fim), null]);
  for (const [id, dia, k] of casos) assert.equal(na(id, dia), k, `${id} ${dia}`);
  // a tabela de a.2 inteira: cada cidade de fora tem só as janelas acima
  for (const [id, e] of Object.entries(festas().EXTERIOR)) {
    assert.deepEqual([...e.festas.map(f => f.chave)], fora.filter(l => l[0] === id).map(l => l[1]), id);
  }
}

// base desligada leva a festa junto; base null fica sempre ligada
function desligar() {
  for (const [id, dia] of [["caruaru", "2027-06-15"], ["sao-luis", "2027-06-28"], ["manaus", "2027-06-26"], ["lisboa", "2027-06-15"]]) {
    assert.equal(na(id, dia, ["junina"]), null, `${id} sem junina`);
  }
  for (const [id, dia] of [["porto-alegre", "2027-09-15"], ["montevideu", "2027-08-25"], ["luanda", "2027-11-11"], ["nova-york", "2027-07-04"],
    ["paris", "2027-07-14"], ["cidade-do-mexico", "2027-09-16"], ["buenos-aires", "2027-05-25"], ["buenos-aires", "2027-07-09"],
    ["santiago", "2027-09-18"], ["maputo", "2027-06-25"]]) {
    assert.notEqual(na(id, dia), null, `${id} ${dia}`);
    assert.equal(na(id, dia, ["independencia"]), null, `${id} sem independencia`);
  }
  const tudo = festas().temas().map(t => t.chave);
  for (const [id, dia, k] of [["salvador", "2027-02-01", "iemanja"], ["belem", "2027-10-10", "cirio"], ["blumenau", "2027-10-10", "oktoberfest"],
    ["caxias-do-sul", "2028-03-01", "festa-da-uva"], ["madri", "2027-01-06", "reyes"], ["madri", "2027-05-15", "san-isidro"],
    ["toquio", "2027-04-01", "hanami"], ["toquio", "2027-07-07", "tanabata"], ["londres", "2027-11-05", "bonfire"],
    ["cidade-do-mexico", "2027-11-01", "muertos"]]) {
    assert.equal(na(id, dia, tudo), k, `${id} com o catálogo desligado`);
  }
}

// as tabelas só usam o que já existe: cidades do mapa, peças do atlas (ou do FESTAS_1X), chapéus do avatar.js e o catálogo
function integridade() {
  const F = festas(), catalogo = Object.fromEntries(F.temas().map(t => [t.chave, t]));
  const ids = new Set(TODAS.map(c => c.id)), fora = new Set(MUNDO.exterior.map(c => c.id));
  const todas = [...F.LOCAIS, ...Object.values(F.EXTERIOR).flatMap(c => c.festas)];
  for (const f of F.LOCAIS) for (const id of f.cidades) assert.ok(ids.has(id) && !fora.has(id), `${f.chave}: ${id}`);
  for (const f of todas) {
    for (const n of f.pecas || []) assert.ok(FESTAS_1X.includes(n) || Object.hasOwn(ATLAS.quadros, n), `${f.chave}: peça ${n}`);
    assert.ok(f.chapeu === null || ["noel", "bruxa", "coelho", "festa", "palha"].includes(f.chapeu), `${f.chave}: chapéu ${f.chapeu}`);
    assert.ok(Array.isArray(f.falas) && typeof f.janela === "function" && f.nome && f.cores.length && f.enfeites.length, f.chave);
    if (Object.hasOwn(catalogo, f.chave)) {   // do catálogo: a mesma festa (doCatalogo), noutra janela
      assert.equal(f.base, f.chave, f.chave);
      assert.equal(f.nome, catalogo[f.chave].nome, f.chave);
    }
  }
  assert.equal(new Set(F.LOCAIS.map(f => f.chave)).size, F.LOCAIS.length, "chaves regionais únicas");
  for (const k of ["cirio", "iemanja", "muertos"]) {   // R-d: sem chapéu e sem fala
    const f = todas.find(x => x.chave === k);
    assert.ok(f && f.chapeu === null && f.falas.length === 0, k);
  }
  // os enfeites já existem no mundo_festa.js
  const vocab = ["bandeirinhas", "fitas", "velas", "flores", "fogueira", "fogos", "pisca", "lanternas", "presentes"];
  for (const f of todas) if (!Object.hasOwn(catalogo, f.chave)) for (const e of f.enfeites) assert.ok(vocab.includes(e), `${f.chave}: ${e}`);
}

// ?data= fixa a mesma data local em todas as cidades, qualquer que seja o instante
function simulada() {
  const F = festas("?data=2026-12-25");
  for (const c of [RECIFE, { id: "rio-branco", uf: "AC" }, LISBOA, TOQUIO]) {
    for (const t of ["2026-01-01T00:00Z", "2026-07-01T23:59Z"]) assert.equal(chaveDe(F.naCidade(c, em(t))), "natal", c.id);
  }
}

function neve() {
  const F = festas("?data=2026-12-25");
  for (const c of [...MUNDO.cidades, ...MUNDO.exterior]) {
    const f = F.naCidade({ id: c.id, uf: c.uf, pais: c.pais }), norte = ["nova-york", "londres", "paris"].includes(c.id);
    assert.equal(f.chave, "natal", c.id);
    assert.equal(!!f.neve, norte, c.id);
    assert.equal(f.enfeites.includes("neve"), norte, c.id);
  }
  assert.ok(!F.naCidade(RECIFE).enfeites.includes("neve"));
  // só no Natal
  for (const dia of ["2026-12-31", "2026-10-31", "2026-04-05"]) {
    assert.ok(!festas("?data=" + dia).naCidade({ id: "londres" }).neve, dia);
  }
  // o catálogo não é alterado pela cidade com neve
  assert.ok(!F.ativa().enfeites.includes("neve"));
}

function datasMoveis() {
  const F = festas(), iso = ms => new Date(ms).toISOString().slice(0, 10);
  assert.equal(iso(F.nDomingo(2027, 10, 2)), "2027-10-10", "Círio");
  assert.deepEqual([...F.fimDeSemana(2027, 6)].map(iso), ["2027-06-25", "2027-06-27"], "Parintins");
  assert.deepEqual([...F.fimDeSemana(2026, 6)].map(iso), ["2026-06-26", "2026-06-28"]);
  assert.deepEqual([...F.fimDeSemana(2023, 6)].map(iso), ["2023-06-30", "2023-07-02"], "junho de 2023 termina numa sexta");
  assert.deepEqual([...F.fimDeSemana(2028, 6)].map(iso), ["2028-06-30", "2028-07-02"]);
  assert.equal(iso(F.pascoa(2027).getTime()), "2027-03-28");
  const carnaval = DIAS(2027, 2027).filter(d => d < "2027-03" && chaveDe(festas("?data=" + d).naCidade(RECIFE)) === "carnaval");
  assert.deepEqual([carnaval[0], carnaval.at(-1)], ["2027-02-05", "2027-02-10"]);
}

// a precedência e a base, com entradas de teste (as tabelas reais esvaziadas antes)
function precedencia() {
  const parintins = F => ({ chave: "parintins", cidades: ["manaus"], janela: y => F.fimDeSemana(y, 6), base: "junina",
    nome: "Festival de Parintins", cores: ["#e11d48", "#1d4ed8"], enfeites: ["bandeirinhas"], chapeu: null, falas: ["Boi!"] });
  const semBase = F => ({ chave: "teste-livre", cidades: ["manaus"], janela: y => F.fimDeSemana(y, 6), base: null,
    nome: "Sem base", cores: ["#e11d48"], enfeites: [], chapeu: null, falas: [] });
  const MANAUS = { id: "manaus", uf: "AM" };
  const com = (busca, desligadas, ...entradas) => {
    const F = festas(busca, desligadas);
    F.LOCAIS.length = 0;
    for (const e of entradas) F.LOCAIS.push(e(F));
    return F;
  };
  // local > nacional
  let F = com("?data=2027-06-26", [], parintins);
  assert.equal(F.naCidade(MANAUS).chave, "parintins");
  assert.equal(F.naCidade(MANAUS).nome, "Festival de Parintins");
  assert.ok(!("cidades" in F.naCidade(MANAUS)) && !("janela" in F.naCidade(MANAUS)) && !("base" in F.naCidade(MANAUS)));
  assert.equal(F.naCidade(RECIFE).chave, "junina", "a regional é só da cidade dela");
  assert.equal(F.ativa().chave, "junina", "o escritório não muda");
  assert.equal(com("?data=2027-06-24", [], parintins).naCidade(MANAUS).chave, "junina", "fora da janela vale a nacional");
  // a base desligada leva a regional (e a nacional com a chave dela também some); sem base, fica sempre ligada
  assert.equal(com("?data=2027-06-26", ["junina"], parintins).naCidade(MANAUS), null);
  assert.equal(com("?data=2027-06-26", ["junina", "teste-livre"], semBase).naCidade(MANAUS).chave, "teste-livre");
  // a janela vale pela data local
  F = com("", [], parintins);
  assert.equal(F.naCidade(MANAUS, em("2027-06-25T05:00Z")).chave, "parintins");
  assert.equal(F.naCidade(MANAUS, em("2027-06-25T03:00Z")).chave, "junina", "em Manaus ainda é 24/06");
  // sem janela no ano (tabela anual sem o ano): vale a nacional
  F = com("?data=2027-06-26", [], G => ({ ...parintins(G), janela: () => null }));
  assert.equal(F.naCidade(MANAUS).chave, "junina");

  // exterior com tabela própria: a do país vence a universal; fora dela, só as universais
  const comPais = (busca, desligadas = []) => {
    const G = festas(busca, desligadas);
    G.EXTERIOR.lisboa.festas.length = 0;
    G.EXTERIOR.lisboa.festas.push({ chave: "santos-populares", base: "junina", nome: "Santos Populares", cores: ["#16a34a"],
      enfeites: ["bandeirinhas"], chapeu: null, falas: [], janela: y => [Date.UTC(y, 5, 1), Date.UTC(y, 11, 31)] });
    return G;
  };
  assert.equal(comPais("?data=2026-12-25").naCidade(LISBOA).chave, "santos-populares");
  assert.equal(comPais("?data=2026-12-25", ["junina"]).naCidade(LISBOA).chave, "natal", "desligada: sobra a universal");
  assert.equal(comPais("?data=2026-12-25", ["junina", "natal"]).naCidade(LISBOA), null);
  assert.equal(comPais("?data=2026-02-16").naCidade(LISBOA), null, "com tabela própria, o calendário do Brasil sai");
  assert.equal(comPais("?data=2026-01-01").naCidade(LISBOA).chave, "anonovo");
  const dia256 = festas("?data=2026-09-13");
  dia256.EXTERIOR.lisboa.festas.length = 0;
  dia256.EXTERIOR.lisboa.festas.push({ chave: "nada", base: null, janela: () => null });
  assert.equal(dia256.naCidade(LISBOA).chave, "programador", "o dia 256 continua universal");
}

// toda base está no catálogo ou é null; as festas novas não entram no catálogo (Personalizar e escritório iguais)
function bases() {
  const F = festas(), catalogo = F.temas().map(t => t.chave);
  for (const e of [...F.LOCAIS, ...Object.values(F.EXTERIOR).flatMap(c => c.festas)]) {
    assert.ok(e.base === null || catalogo.includes(e.base), `${e.chave}: base ${e.base}`);
  }
  assert.equal(catalogo.length, 14);
}

for (const caso of [regressao, fusos, calendario, desligar, integridade, simulada, neve, datasMoveis, precedencia, bases]) caso();
console.log("test_festas_cidade: ok");
