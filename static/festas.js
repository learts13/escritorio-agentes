// Datas comemorativas: decide pela data de hoje (fuso de Brasília) qual festa está valendo e o que muda
// no escritório: enfeites, chapéu dos agentes, falas e fogos. Vale a primeira data própria (Personalizar,
// /api/config "festas") que cobre o dia; sem nenhuma, a festa do calendário que não foi desligada.
// ?data=2026-12-25 simula outra data.
// O mundo público usa naCidade(): a festa pela data local de cada cidade, com as regionais por cima das nacionais.
"use strict";

const Festas = (() => {
  // Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher); Carnaval = Páscoa - 47 dias
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(ano, mes - 1, dia));
  }
  // Ano Novo Chinês e Diwali mudam com o calendário lunar: tabela de datas
  const ANO_NOVO_CHINES = { 2025: "01-29", 2026: "02-17", 2027: "02-06", 2028: "01-26", 2029: "02-13", 2030: "02-03", 2031: "01-23", 2032: "02-11", 2033: "01-31", 2034: "02-19", 2035: "02-08" };
  const DIWALI = { 2025: "10-21", 2026: "11-08", 2027: "10-29", 2028: "10-17", 2029: "11-05", 2030: "10-26", 2031: "11-14", 2032: "11-02" };

  const FESTAS = {
    natal:       { nome: "Natal", cores: ["#e11d48", "#22c55e", "#facc15"], enfeites: ["pisca", "arvore_natal", "presentes", "guirlanda"], chapeu: "noel", falas: ["Feliz Natal! 🎄", "Ho ho ho!", "Quem tirou quem no amigo secreto?", "Panetone com ou sem fruta?"] },
    anonovo:     { nome: "Ano Novo", cores: ["#facc15", "#ffffff", "#a855f7"], enfeites: ["pisca", "champanhe", "confete", "fogos"], chapeu: "festa", falas: ["Feliz Ano Novo! 🎆", "Metas pro ano: deploy sem bug", "5… 4… 3… 2… 1…"] },
    carnaval:    { nome: "Carnaval", cores: ["#f43f5e", "#facc15", "#22d3ee", "#a855f7"], enfeites: ["bandeirinhas", "confete", "mascara", "serpentina"], chapeu: "festa", falas: ["Ô abre alas! 🎭", "Bloco do commit!", "Alalaô!"] },
    pascoa:      { nome: "Páscoa", cores: ["#f9a8d4", "#a7f3d0", "#fde68a", "#c4b5fd"], enfeites: ["ovos", "coelho", "bandeirinhas"], chapeu: "coelho", falas: ["Feliz Páscoa! 🐰", "Achei um ovo escondido!", "Chocolate liberado"] },
    chines:      { nome: "Ano Novo Chinês", cores: ["#dc2626", "#facc15"], enfeites: ["lanternas", "fogos", "pisca"], chapeu: "festa", falas: ["新年快乐! 🧧", "Ano novo lunar, código novo", "Envelope vermelho?"] },
    junina:      { nome: "Festa Junina", cores: ["#f97316", "#facc15", "#22c55e", "#3b82f6", "#e11d48"], enfeites: ["bandeirinhas", "fogueira"], chapeu: "palha", falas: ["Arraiá da firma! 🌽", "Olha a cobra! É mentira!", "Pamonha ou curau?"] },
    halloween:   { nome: "Halloween", cores: ["#f97316", "#7c3aed", "#22c55e"], enfeites: ["abobora", "morcegos", "pisca"], chapeu: "bruxa", falas: ["Gostosuras ou travessuras? 🎃", "Esse bug é assombrado", "Buuu!"] },
    independencia:{ nome: "Independência do Brasil", cores: ["#16a34a", "#facc15", "#1d4ed8"], enfeites: ["bandeirinhas"], chapeu: null, falas: ["Viva o Brasil! 🇧🇷", "Feriadão!"] },
    programador: { nome: "Dia do Programador", cores: ["#22d3ee", "#a3e635"], enfeites: ["pisca", "confete"], chapeu: "festa", falas: ["Feliz dia 256! 💻", "0x100 dias no ano", "Hoje o deploy é por conta da casa"] },
    diwali:      { nome: "Diwali", cores: ["#f59e0b", "#e11d48", "#a855f7"], enfeites: ["diwali", "pisca", "fogos"], chapeu: null, falas: ["Feliz Diwali! 🪔", "Festival das luzes!"] },
    namorados:   { nome: "Dia dos Namorados", cores: ["#f43f5e", "#fda4af"], enfeites: ["coracoes", "pisca"], chapeu: null, falas: ["Amor é código sem bug 💘", "Quem vai jantar fora?"] },
    criancas:    { nome: "Dia das Crianças", cores: ["#38bdf8", "#facc15", "#f472b6"], enfeites: ["baloes", "confete"], chapeu: "festa", falas: ["Bora jogar videogame! 🎈", "Hoje pode doce"] },
    trabalho:    { nome: "Dia do Trabalho", cores: ["#ef4444", "#f8fafc"], enfeites: ["bandeirinhas"], chapeu: null, falas: ["Feriado! Até os agentes descansam", "Dia do trabalho… e a gente trabalhando 😅"] },
  };

  // catálogo fechado de temas das datas próprias: os das 13 festas e um genérico nas cores da marca
  const GENERICO = { nome: "Festa", enfeites: ["confete", "bandeirinhas"], chapeu: "festa", falas: ["Hoje é dia de festa! 🎉", "Tem bolo na cozinha", "Parabéns pra nós!"] };
  const ANUAL = /^(\d{2})-(\d{2})$/, UNICA = /^(\d{4})-(\d{2})-(\d{2})$/;
  let proprias = [], desligadas = new Set(), corMarca = "#f5b83d";

  const temaDe = k => (Object.hasOwn(FESTAS, k) ? k : "generico");   // tema desconhecido vira o genérico
  function tema(k) { return temaDe(k) === "generico" ? { ...GENERICO, cores: [corMarca, "#f8fafc", "#facc15"] } : FESTAS[k]; }
  function temas() { return ["generico", ...Object.keys(FESTAS)].map(k => ({ chave: k, ...tema(k) })); }

  // config.festas do servidor (já validada lá; aqui só não deixa um valor torto quebrar o mapa) e a cor da marca
  function configurar(cfg, cor) {
    if (typeof cor === "string" && /^#[0-9a-f]{6}$/i.test(cor)) corMarca = cor;
    const c = cfg && typeof cfg === "object" ? cfg : {}, texto = t => typeof t === "string" && t.length > 0;
    proprias = (Array.isArray(c.proprias) ? c.proprias : []).filter(p => p && texto(p.nome) && texto(p.data) && (ANUAL.test(p.data) || UNICA.test(p.data)))
      .slice(0, 24).map(p => ({ nome: p.nome, data: p.data, dias: Number.isInteger(p.dias) && p.dias >= 1 && p.dias <= 14 ? p.dias : 1,
        tema: typeof p.tema === "string" ? p.tema : "generico", falas: Array.isArray(p.falas) ? p.falas.filter(texto).slice(0, 3) : [] }));
    desligadas = new Set((Array.isArray(c.desligadas) ? c.desligadas : []).filter(k => typeof k === "string"));
  }

  // início (ms UTC) da data própria no ano y, ou null: a anual vale todo ano (29/02 só nos bissextos), a única só no ano dela
  function inicio(p, y) {
    const u = UNICA.exec(p.data), a = ANUAL.exec(p.data);
    if (u && +u[1] !== y) return null;
    const m = +(u ? u[2] : a[1]), d = +(u ? u[3] : a[2]), ms = utc(y, m, d), t = new Date(ms);
    return t.getUTCMonth() + 1 === m && t.getUTCDate() === d ? ms : null;   // 31/04 ou 29/02 fora do bissexto não existem
  }
  // a primeira data própria que cobre o dia, de data até data + dias - 1 (a do ano anterior também: festa que vira o ano)
  function propria(y, m, d) {
    const dt = utc(y, m, d);
    for (const p of proprias) for (const ano of [y, y - 1]) {
      const ini = inicio(p, ano);
      if (ini != null && entre(dt, ini, ini + (p.dias - 1) * DIA)) return p;
    }
    return null;
  }

  // o dia no fuso dado (o escritório usa Brasília); ?data= vale igual em qualquer fuso
  const BRASILIA = "America/Sao_Paulo";
  function hoje(fuso = BRASILIA, agora = new Date()) {
    const sim = new URLSearchParams(location.search).get("data");
    if (sim && /^\d{4}-\d{2}-\d{2}$/.test(sim)) { const [y, m, d] = sim.split("-").map(Number); return { y, m, d }; }
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora).split("-").map(Number);
    return { y: p[0], m: p[1], d: p[2] };
  }

  function entre(dt, ini, fim) { return dt >= ini && dt <= fim; }
  function utc(y, m, d) { return Date.UTC(y, m - 1, d); }
  const DIA = 86400000;

  function ativa() {
    const { y, m, d } = hoje(), p = propria(y, m, d);
    if (p) { const t = tema(p.tema); return { chave: "propria", tema: temaDe(p.tema), ...t, nome: p.nome, falas: p.falas.length ? p.falas : t.falas }; }
    const k = chave(y, m, d);
    return k && !desligadas.has(k) ? { chave: k, ...FESTAS[k] } : null;
  }

  // qual festa vale no dia (ou null)
  function chave(y, m, d) {
    const dt = utc(y, m, d), md = m * 100 + d;
    const pas = pascoa(y).getTime(), carn = pas - 47 * DIA;
    const anc = ANO_NOVO_CHINES[y] ? utc(y, +ANO_NOVO_CHINES[y].slice(0, 2), +ANO_NOVO_CHINES[y].slice(3)) : null;
    const diw = DIWALI[y] ? utc(y, +DIWALI[y].slice(0, 2), +DIWALI[y].slice(3)) : null;
    const diaDoAno = Math.round((dt - utc(y, 1, 1)) / DIA) + 1;
    let k = null;
    if (md >= 1230 || md <= 102) k = "anonovo";
    else if (md >= 1201) k = "natal";
    else if (entre(dt, carn - 4 * DIA, carn + DIA)) k = "carnaval";
    else if (entre(dt, pas - 3 * DIA, pas + DIA)) k = "pascoa";
    else if (anc && entre(dt, anc - DIA, anc + 3 * DIA)) k = "chines";
    else if (diw && entre(dt, diw - 2 * DIA, diw + 2 * DIA)) k = "diwali";
    else if (md >= 1025 && md <= 1101) k = "halloween";
    else if (m === 6 || (m === 7 && d <= 10)) k = md === 612 ? "namorados" : "junina";
    else if (md >= 905 && md <= 907) k = "independencia";
    else if (diaDoAno === 256) k = "programador";
    else if (md === 1012) k = "criancas";
    else if (md === 501) k = "trabalho";
    return k;
  }

  // Festa por cidade (mundo público). As UFs fora de Brasília (as demais, e as desconhecidas, usam o fuso dela)
  const FUSO_UF = { AC: "America/Rio_Branco", AM: "America/Manaus", RR: "America/Boa_Vista", RO: "America/Porto_Velho",
                    MT: "America/Cuiaba", MS: "America/Campo_Grande" };
  // As festas regionais (LOCAIS) e as de cada cidade de fora (EXTERIOR[id].festas) são objetos como os de FESTAS, com
  // chave, janela(ano) -> [início, fim] em ms UTC (dias inteiros locais) ou null, e base: a chave do catálogo que, desligada
  // na instalação, leva a festa junto, ou null (sempre ligada). As de LOCAIS têm também as cidades (ids do mundo.json).
  // Cidade de fora com a lista vazia segue o calendário daqui; com festas próprias, só elas e as universais.
  // janelas (ano -> [início, fim] em ms UTC, dias inteiros e inclusivos, ou null quando não há no ano)
  const fixa = (de, ate) => ano => [utc(ano, +de.slice(0, 2), +de.slice(3)), utc(ano, +ate.slice(0, 2), +ate.slice(3))];
  const daPascoa = (a, b) => ano => { const p = pascoa(ano).getTime(); return [p + a * DIA, p + b * DIA]; };
  const porAno = tabela => ano => (Object.hasOwn(tabela, ano) ? fixa(...tabela[ano])(ano) : null);
  const cirio = ano => { const d = nDomingo(ano, 10, 2); return [d - 2 * DIA, d]; };   // 2º domingo de outubro e os 2 dias antes
  // a festa do catálogo, com a mesma chave e o mesmo tema (EXTRAS e chapéu seguem valendo), noutra janela
  const doCatalogo = (k, janela) => ({ chave: k, ...FESTAS[k], base: k, janela });
  const festa = (chave, nome, cores, enfeites, janela, base, chapeu = null, pecas) =>
    ({ chave, nome, cores, enfeites, chapeu, falas: [], janela, base, ...(pecas ? { pecas } : {}) });
  const LOCAIS = [
    { cidades: ["salvador"], ...festa("iemanja", "Festa de Iemanjá", ["#f8fafc", "#7dd3fc", "#1e3a8a"], ["fitas", "flores"],
      fixa("02-01", "02-02"), null, null, ["festa-balaio-iemanja"]) },
    { cidades: ["caruaru", "campina-grande", "mossoro"], ...festa("saojoao", "São João", FESTAS.junina.cores, ["bandeirinhas", "fogueira"],
      fixa("06-01", "06-30"), "junina", "palha", ["festa-barraca-junina"]) },
    { cidades: ["sao-luis"], ...festa("bumba-meu-boi", "Bumba-meu-boi", ["#dc2626", "#facc15", "#16a34a", "#1d4ed8"],
      ["bandeirinhas", "fitas", "fogueira"], fixa("06-23", "06-30"), "junina", "palha", ["festa-boi-bumba"]) },
    { cidades: ["manaus"], ...festa("parintins", "Festival de Parintins", ["#dc2626", "#1d4ed8", "#f8fafc"], ["bandeirinhas", "fitas"],
      ano => fimDeSemana(ano, 6), "junina", null, ["festa-boi-garantido", "festa-boi-caprichoso"]) },
    { cidades: ["porto-alegre", "pelotas", "caxias-do-sul", "santa-maria"], ...festa("farroupilha", "Semana Farroupilha",
      ["#15803d", "#dc2626", "#facc15"], ["bandeirinhas", "fogueira"], fixa("09-14", "09-20"), "independencia") },
    { cidades: ["belem"], ...festa("cirio", "Círio de Nazaré", ["#f8fafc", "#1e40af", "#facc15"], ["fitas", "flores", "velas"],
      cirio, null, null, ["festa-berlinda"]) },
    // oficial: Prefeitura de Blumenau (notícia 134811, 25/10/2026) e o cartaz de 2027; sem regra recorrente, um ano por linha
    { cidades: ["blumenau"], ...festa("oktoberfest", "Oktoberfest", ["#1d4ed8", "#f8fafc", "#facc15"], ["bandeirinhas", "pisca"],
      porAno({ 2027: ["10-06", "10-24"] }), null, "festa", ["festa-barril"]) },
    // prevista (festadauva.com.br); reconferir quando a Prefeitura de Caxias confirmar
    { cidades: ["caxias-do-sul"], ...festa("festa-da-uva", "Festa Nacional da Uva", ["#7e22ce", "#16a34a", "#facc15"],
      ["bandeirinhas", "flores"], porAno({ 2028: ["02-24", "03-12"] }), null, null, ["festa-uva"]) },
  ];
  const exterior = (fuso, neve = false, festas = []) => ({ fuso, neve, festas });
  const PASCOA = () => doCatalogo("pascoa", daPascoa(-3, 1)), HALLOWEEN = () => doCatalogo("halloween", fixa("10-25", "11-01"));
  const CARNAVAL = () => doCatalogo("carnaval", daPascoa(-51, -46));
  const ARGENTINA = ["#60a5fa", "#f8fafc", "#facc15"];
  const EXTERIOR = {
    lisboa: exterior("Europe/Lisbon", false, [PASCOA(),
      festa("santos-populares", "Santos Populares", ["#16a34a", "#facc15", "#e11d48", "#3b82f6"], ["bandeirinhas", "flores"], fixa("06-01", "06-30"), "junina")]),
    luanda: exterior("Africa/Luanda", false, [CARNAVAL(), PASCOA(),
      festa("independencia-ao", "Independência de Angola", ["#dc2626", "#111827", "#facc15"], ["bandeirinhas", "fogos"], fixa("11-10", "11-11"), "independencia")]),
    maputo: exterior("Africa/Maputo", false, [PASCOA(),
      festa("independencia-mz", "Independência de Moçambique", ["#16a34a", "#111827", "#facc15", "#dc2626"], ["bandeirinhas", "fogos"], fixa("06-24", "06-25"), "independencia")]),
    "buenos-aires": exterior("America/Argentina/Buenos_Aires", false, [PASCOA(),
      festa("25-de-mayo", "Revolução de Maio", ARGENTINA, ["bandeirinhas"], fixa("05-24", "05-25"), "independencia"),
      festa("9-de-julio", "Independência da Argentina", ARGENTINA, ["bandeirinhas"], fixa("07-08", "07-09"), "independencia")]),
    montevideu: exterior("America/Montevideo", false, [CARNAVAL(), PASCOA(),
      festa("independencia-uy", "Independência do Uruguai", ["#1d4ed8", "#f8fafc", "#facc15"], ["bandeirinhas", "fogos"], fixa("08-24", "08-25"), "independencia")]),
    santiago: exterior("America/Santiago", false, [PASCOA(),
      festa("fiestas-patrias", "Fiestas Patrias", ["#1d4ed8", "#f8fafc", "#dc2626"], ["bandeirinhas", "fogos"], fixa("09-17", "09-19"), "independencia")]),
    "cidade-do-mexico": exterior("America/Mexico_City", false, [PASCOA(),
      festa("independencia-mx", "Independência do México", ["#15803d", "#f8fafc", "#dc2626"], ["bandeirinhas", "fogos"], fixa("09-15", "09-16"), "independencia"),
      festa("muertos", "Día de Muertos", ["#f97316", "#a855f7", "#facc15", "#ec4899"], ["bandeirinhas", "velas", "flores"], fixa("10-31", "11-02"), null, null, ["festa-altar-muertos"])]),
    "nova-york": exterior("America/New_York", true, [PASCOA(),
      festa("independencia-eua", "Dia da Independência dos EUA", ["#b91c1c", "#f8fafc", "#1d4ed8"], ["bandeirinhas", "fogos", "pisca"], fixa("07-03", "07-04"), "independencia"),
      HALLOWEEN()]),
    londres: exterior("Europe/London", true, [PASCOA(), HALLOWEEN(),
      festa("bonfire", "Noite das Fogueiras", ["#f97316", "#facc15", "#7c3aed"], ["fogueira", "fogos"], fixa("11-04", "11-05"), null)]),
    paris: exterior("Europe/Paris", true, [PASCOA(),
      festa("14-juillet", "14 de Julho", ["#1d4ed8", "#f8fafc", "#dc2626"], ["bandeirinhas", "fogos"], fixa("07-13", "07-14"), "independencia")]),
    madri: exterior("Europe/Madrid", false, [
      festa("reyes", "Dia de Reis", ["#facc15", "#7c3aed", "#dc2626"], ["pisca", "presentes"], fixa("01-05", "01-06"), null, "festa"),
      PASCOA(),
      festa("san-isidro", "Festa de San Isidro", ["#dc2626", "#f8fafc", "#16a34a"], ["bandeirinhas", "flores"], fixa("05-14", "05-15"), null)]),
    toquio: exterior("Asia/Tokyo", false, [
      // perto da normal de floração de Tóquio (fim de março); fixa e aproximada, sem tabela anual
      festa("hanami", "Hanami", ["#f9a8d4", "#fce7f3", "#a7f3d0"], ["lanternas", "flores"], fixa("03-25", "04-07"), null, null, ["festa-sakura"]),
      festa("tanabata", "Tanabata", ["#38bdf8", "#facc15", "#f472b6", "#a3e635"], ["bandeirinhas", "lanternas"], fixa("07-06", "07-07"), null)]),
  };
  const UNIVERSAIS = new Set(["natal", "anonovo", "programador"]);
  // o n-ésimo domingo do mês e o último fim de semana dele, em ms UTC
  const diaDaSemana = ms => new Date(ms).getUTCDay();
  function nDomingo(ano, mes, n) {
    const primeiro = utc(ano, mes, 1);
    return primeiro + ((7 - diaDaSemana(primeiro)) % 7 + 7 * (n - 1)) * DIA;
  }
  // a última sexta-feira do mês e o sábado e domingo seguintes (Parintins)
  function fimDeSemana(ano, mes) {
    const ultimo = utc(ano, mes + 1, 0), sexta = ultimo - ((diaDaSemana(ultimo) + 2) % 7) * DIA;
    return [sexta, sexta + 2 * DIA];
  }
  // a festa da cidade { id, uf } no instante `agora`, pela data local: regional > calendário nacional > universal
  function naCidade({ id, uf }, agora = new Date()) {
    const fora = Object.hasOwn(EXTERIOR, id) ? EXTERIOR[id] : null;
    const { y, m, d } = hoje(fora ? fora.fuso : (Object.hasOwn(FUSO_UF, uf) ? FUSO_UF[uf] : BRASILIA), agora);
    const dt = utc(y, m, d);
    const regional = (fora ? fora.festas : LOCAIS.filter(f => f.cidades.includes(id))).find(f => {
      const j = (f.base === null || !desligadas.has(f.base)) && f.janela(y);
      return j && entre(dt, j[0], j[1]);
    });
    if (regional) { const { cidades, janela, base, ...f } = regional; return f; }
    const k = chave(y, m, d);
    if (!k || desligadas.has(k) || (fora && fora.festas.length && !UNIVERSAIS.has(k))) return null;
    const f = { chave: k, ...FESTAS[k] };
    return fora && fora.neve && k === "natal" ? { ...f, neve: true, enfeites: [...f.enfeites, "neve"] } : f;
  }

  // Um dia de cada festa do calendário no ano: [{ chave, nome, data: "AAAA-MM-DD" }] na ordem do FESTAS.
  // Parte do dia típico (25/12, 24/06 de São João, 31/10...) e procura o mais perto que o chave() reconhece:
  // assim uma festa que cai dentro de outra (o Ano Novo Chinês de 2026 no Carnaval) sai num dia em que ela vale.
  // Festa sem dia no ano (Ano Novo Chinês ou Diwali fora das tabelas) fica de fora.
  function embutidas(ano) {
    const y = Math.floor(Number(ano)), r = [];
    if (!(y >= 1583 && y <= 9999)) return r;   // calendário gregoriano
    const ini = utc(y, 1, 1), fim = utc(y, 12, 31), dia = md => utc(y, +md.slice(0, 2), +md.slice(3)), pas = pascoa(y).getTime();
    const tipico = { natal: dia("12-25"), anonovo: dia("12-31"), carnaval: pas - 47 * DIA, pascoa: pas, junina: dia("06-24"),
      halloween: dia("10-31"), independencia: dia("09-07"), programador: ini + 255 * DIA, namorados: dia("06-12"),
      criancas: dia("10-12"), trabalho: dia("05-01"), chines: ANO_NOVO_CHINES[y] ? dia(ANO_NOVO_CHINES[y]) : null,
      diwali: DIWALI[y] ? dia(DIWALI[y]) : null };
    const vale = (ms, k) => { const x = new Date(ms); return ms >= ini && ms <= fim && chave(y, x.getUTCMonth() + 1, x.getUTCDate()) === k; };
    for (const k of Object.keys(FESTAS)) {
      const t = tipico[k];
      if (t == null) continue;
      for (let i = 0; i <= 10; i++) {   // até 10 dias para cada lado do dia típico
        const ms = vale(t + i * DIA, k) ? t + i * DIA : vale(t - i * DIA, k) ? t - i * DIA : null;
        if (ms != null) { r.push({ chave: k, nome: FESTAS[k].nome, data: new Date(ms).toISOString().slice(0, 10) }); break; }
      }
    }
    return r;
  }
  // o menu de simulação: as festas do calendário que estão ligadas e o primeiro dia de cada data própria no ano
  function lista(ano) {
    const y = Math.floor(Number(ano)), r = embutidas(y).filter(f => !desligadas.has(f.chave));
    if (!(y >= 1583 && y <= 9999)) return r;
    proprias.forEach((p, i) => { const ini = inicio(p, y); if (ini != null) r.push({ chave: `propria-${i}`, nome: p.nome, data: new Date(ini).toISOString().slice(0, 10) }); });
    return r;
  }

  return { ativa, naCidade, pascoa, nDomingo, fimDeSemana, lista, embutidas, temas, tema, configurar, FUSO_UF, EXTERIOR, LOCAIS };
})();

window.Festas = Festas;
