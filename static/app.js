// Escritório: junta configuração (white-label), tema (atlas), estado do agentes.chat, o prédio
// (mapa.js), a vida dos agentes (vida.js) e os sons (som.js). Desenha tudo num canvas.
"use strict";

const ESTADOS = {
  running:          { texto: "Trabalhando",         classe: "trabalhando", balao: null, filtro: "trab" },
  still_running:    { texto: "Trabalhando",         classe: "trabalhando", balao: null, filtro: "trab" },
  waiting_approval: { texto: "Esperando aprovação", classe: "aprovacao",   balao: "!",  filtro: "esp" },
  waiting_input:    { texto: "Esperando resposta",  classe: "pergunta",    balao: "?",  filtro: "esp" },
};
const estadoDe = s => (Object.hasOwn(ESTADOS, s) ? ESTADOS[s] : { texto: "Trabalhando", classe: "trabalhando", balao: null, filtro: "trab" });

const tela = document.getElementById("tela"), ctx = tela.getContext("2d");
let config = null, atlas = null, predio = null, mundo = null, estado = null, estadoAndar = "", assinatura = "", logoImg = null, festa = null, dtQuadro = 0;
let escala = 1, filtro = "todos", selecionado = null;
const menosMovimento = matchMedia("(prefers-reduced-motion: reduce)");
// câmera: centro (x,y) no mundo e k = pixels de tela por pixel do mundo; "alvo" anima até lá
const cam = { x: 0, y: 0, k: 1, alvo: null, ajustada: false, mexeu: false };   // mexeu: a pessoa já moveu a câmera (o primeiro enquadramento não atrapalha)
let guiaSalas = null;
let chegada = new URLSearchParams(location.search).get("chegada") === "1";
if (chegada) {
  const url = new URL(location.href);
  url.searchParams.delete("chegada");
  history.replaceState(history.state, "", url);
}
let enquadradoInicial = false;   // o primeiro enquadramento do escritório (vai para quem espera você)
let dpr = 1, vw = 0, vh = 0;
const $ = id => document.getElementById(id);

// ---------- carga --------------------------------------------------------------------
// O andar atual (expediente.js: Andar) vai na query de todo pedido a api/; no andar principal nada é acrescentado.
// 404 {"codigo":"andar"}: o andar não existe mais ou perdeu o acesso; quem chamou volta para o principal.
class AndarInvalido extends Error {}
async function json(url, signal) {
  const api = url.startsWith("api/");
  const r = await fetch(api ? Andar.com(url) : url, { cache: "no-store", credentials: "same-origin", signal });
  if (r.status === 401) { estado = null; desenharFavoritos(); location.href = "/entrar"; throw new Error("sessão expirou"); }
  if (r.status === 404 && api && Andar.atual !== Andar.PRINCIPAL) {
    const d = await r.json().catch(() => null);
    if (d && d.codigo === "andar") throw new AndarInvalido("andar");
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json();
}
function imagem(src) { return new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = src; }); }

async function iniciar() {
  config = Brincar.demo ? Brincar.configDemo()   // demonstração: nada vem do servidor
    : await json("api/config").catch(e => { if (!(e instanceof AndarInvalido)) throw e; sairDoAndarInvalido(); return json("api/config"); });
  if (!Brincar.demo && Andar.seguir(config)) marcarAndarNaUrl();
  Expediente.definir(config.expediente);   // sem a chave (demonstração, servidor antigo): 07:00 às 20:00
  if (window.Radio) Radio.configurar(config.radio);   // a rádio da internet do andar (Personalizar), ou nenhuma
  if (window.Voz) Voz.configurar(config.voz);   // a voz por proximidade: sem a chave (servidor antigo, demonstração, prévia), indisponível
  const mapaJson = await json(Andar.com("tema/atlas.json"));   // o atlas do andar atual (o principal não leva ?andar=)
  const img = await imagem(Andar.com(`tema/atlas.png?v=${encodeURIComponent(mapaJson.versao || "")}`));
  atlas = { img, json: mapaJson };
  try { logoImg = await imagem(config.logo || "logo.png"); } catch (e) { logoImg = null; }
  aplicarConfig();
  paginaConversas();
  Brincar.iniciar();
  medirFaixa();
  if (Brincar.demo) Ceu.acelerar(8, 26);   // um dia de expediente em uns 6 minutos
  try { await document.fonts.load(Mapa.PLACA_FONTE); } catch (e) { /* sem a fonte, a placa usa a reserva monoespaçada */ }
  if (!$("v-personalizar").hidden) { Personalizar.abrir(config); Ajustes.abrir(config); }   // abriu direto em #personalizar
  await buscar();
  ligarAoVivo();
  if (!Brincar.demo && !Andar.perfil(config).noSaguao)   // "Enquanto você esteve fora" (linha_tempo.js); antes da ficha
    LinhaTempo.iniciar({ json, nome: nomeAgente, ir: id => { const b = boneco(id); if (b) focarAgente(b, { foco: true }); }, andar: Andar.atual });
  irAoAgentePedido();
  irReuniaoPedida();
  ligarTV();
  Assistente.talvez(() => config, () => estado);   // nome de exemplo ou sem conexão: o assistente (uma vez por sessão, e na volta do OAuth)
  setInterval(buscar, 10000);
  requestAnimationFrame(quadro);
}

// o que sai do config de cada andar: a marca (nome, cor, logo), o expediente e os times são do andar; as datas, do prédio
function aplicarConfig() {
  // o Personalizar grava config.logo assim que o /api/logo responde: o logo do topo e o do mapa trocam na hora
  // (mesmo se o salvar do nome e da cor falhar depois), sem esperar recarregar
  let logoAtual = config.logo;
  Object.defineProperty(config, "logo", { configurable: true, enumerable: true, get: () => logoAtual, set: v => { logoAtual = v; trocarLogo(v); } });
  Ceu.definirFuso(config.clima && config.clima.fuso);   // a hora do mapa é a da cidade do andar (sem fuso: Brasília)
  Festas.configurar(config.festas, config.cor);   // datas próprias e festas desligadas (Personalizar)
  festa = Festas.ativa();
  aplicarMarca();
  mostrarElevador();
  aplicarPapel();
  Reunioes.configurar(config);   // o menu e os links de reunião do andar (reunioes.js)
  if (location.hash === "#reunioes" && telaAtual !== "reunioes") rota();   // abriu direto na agenda: ela só existe depois do config
}

// O papel da conta NO ANDAR ("admin" | "membro" | "pessoa", a pessoa do prédio no saguão) vem no /api/config; sem o campo
// (servidor antigo) vale admin, a tela de sempre (expediente.js: Andar.perfil). A regra mora aqui: o body ganha data-papel e
// o CSS esconde tudo que tem class "so-admin" (estilo.css); quem não é admin do andar fica com a tela do membro. O servidor
// também barra no back (403); isto só evita mostrar botões que não funcionam. Conversas e o assistente dependem daqui.
// No saguão (data-saguao) não há agentes nem conexão: o CSS esconde o que leva ao OAuth, às conversas e ao jornal.
// O que é do prédio (Visitas) leva "so-predio" e só aparece para o admin do prédio (data-predio).
const souMembro = () => !!config && !Andar.perfil(config).admin;
function aplicarPapel() {
  document.body.dataset.papel = souMembro() ? "membro" : "admin";
  document.body.toggleAttribute("data-predio", Andar.perfil(config).predio);
  document.body.toggleAttribute("data-saguao", Andar.perfil(config).noSaguao);
  if (!recepcaoPermitida()) limparFilaRecepcao();   // saguão: o CSS esconde atalho, fila e toggle
  if (location.hash && !Andar.telaLiberada(location.hash.slice(1), config)) rota();   // abriu direto numa tela fechada a este perfil: o rota() manda para o mapa
}

function aplicarMarca() {
  $("empresa").textContent = config.empresa; $("empresa-topo").textContent = config.empresa;
  $("marca-exemplo").hidden = config.marca_exemplo !== true;   // ninguém trocou o nome padrão ainda
  if (config.logo) $("logo").src = $("logo-topo").src = config.logo;
  document.title = `${config.empresa} · Firmópolis`;
  if (config.cor) aplicarCor(config.cor);
  // sem o agentes.chat configurado (AGENTES_ORG vazio no servidor), os atalhos para ele somem em vez de levar a lugar nenhum
  document.body.toggleAttribute("data-sem-agenteschat", config.agentes_chat === false || !config.app_url);
  for (const a of document.querySelectorAll("[data-externo]")) if (config.app_url) a.href = `${config.app_url}/${a.dataset.externo}`;
  // código-fonte (AGPL §13): o servidor já validou o https; a demonstração não lê o servidor e fica sem o link
  const fonte = typeof config.fonte === "string" && /^https:\/\/[^\s"'<>]+$/.test(config.fonte) ? config.fonte : "";
  if (fonte) $("fonte").href = fonte;
  $("fonte-par").hidden = !fonte;
  // só a prévia local manda previa: true; demo: true, só a conta de demonstração (a revisão da loja). O servidor real, nunca
  if ((config.previa || config.demo) && !document.querySelector(".faixa-previa")) {
    const f = document.createElement("div"); f.className = "faixa-demo faixa-previa"; f.setAttribute("role", "status");
    if (config.demo) f.append(Object.assign(document.createElement("strong"), { textContent: "Modo demonstração" }), " · dados fictícios");
    else f.append(Object.assign(document.createElement("strong"), { textContent: "Prévia de desenvolvimento" }), " · dados fixos, não é o agentes.chat ao vivo");
    document.body.prepend(f);
  }
}

async function trocarLogo(src) {
  $("logo").src = $("logo-topo").src = src || "logo.png";
  try { logoImg = await imagem(src || "logo.png"); } catch (e) { return; }   // sem a imagem nova, o mapa fica com a anterior
  if (predio) Efeitos.iniciar(predio, atlas, config, logoImg);
}

// Cor da marca: o texto sobre ela (botões, placas) fica escuro ou claro, o que der mais contraste (WCAG)
function luminancia(hex) {
  const n = parseInt(hex.slice(1), 16), c = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * c(n >> 16) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255);
}
function contraste(a, b) { const x = luminancia(a), y = luminancia(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function textoSobre(cor) { return contraste(cor, "#1a1408") >= contraste(cor, "#ffffff") ? "#1a1408" : "#ffffff"; }
function aplicarCor(cor) {
  document.documentElement.style.setProperty("--destaque", cor);
  document.documentElement.style.setProperty("--destaque-texto", textoSobre(cor));
}

function aparencia(handle) {
  return Object.hasOwn(config.aparencia, handle) ? config.aparencia[handle] : Avatar.padrao(handle);
}

// salas automáticas das bands do Maestri em uso (ponte.js): só nesta tela, nunca no servidor; o vigia segura a remontagem
// (60 s para band nova, 5 min para tirar a sala de quem ficou sem terminal)
let vigiaBands, origemBands;
function salasDasBands() {
  if (!window.TimesAuto || Brincar.demo) return [];
  const origem = window.Ponte?.situacao?.() === "ligada" ? "local" : Andar.geracao;
  if (!vigiaBands || origem !== origemBands) {
    origemBands = origem;
    vigiaBands = TimesAuto.vigia();   // a carência das salas do espelho vale só durante a visita ao andar
  }
  const emUso = window.Ponte && typeof window.Ponte.bands === "function" ? window.Ponte.bands() : [];
  return TimesAuto.salasDasBands(vigiaBands(emUso, Date.now()), config.times);
}

// Reconstrói o prédio quando muda a lista de agentes ou de times (ou o conjunto de salas das bands).
function montar(agentes) {
  const conhecidos = new Set(agentes.map(a => a.handle));
  const usados = new Set();
  const grupos = [...config.times, ...salasDasBands()].map(t => {
    const hs = t.agentes.filter(h => conhecidos.has(h));
    hs.forEach(h => usados.add(h));
    return { ...t, handles: hs };
  });
  const novos = agentes.map(a => a.handle).filter(h => !usados.has(h));
  if (novos.length) grupos.push({ nome: "Novos", tipo: "mesas", parede: 2, piso: 3, handles: novos });
  const chave = JSON.stringify(grupos.map(g => [g.nome, g.handles]));
  if (chave === assinatura && predio) return false;
  assinatura = chave;
  predio = Mapa.montarPredio(atlas, config, grupos);
  mundo = Vida.criarMundo(predio);
  Efeitos.iniciar(predio, atlas, config, logoImg);
  cam.ajustada = false;
  enquadradoInicial = false;
  if (!fichaTucanoAtual || fichaTucanoAtual.id !== fichaTerm || fichaTucanoAtual.andar !== Andar.atual) fecharFicha();
  fecharResumoSala(false);
  ajustarEscala();
  montarSalas();
  Brincar.montar(predio);
  montarCamadaSalas();
  return true;
}

// o servidor ainda sem a 1ª leitura do andar ("carregando": recém-iniciado ou na vez escalonada do andar) responde sem
// agentes; relê a cada 1 s até ela chegar, em vez de deixar o mapa vazio até a leitura de 10 s. Quando ela chega, o elevador
// (a conexão de cada andar vem do config, relido a cada minuto) deixa de mostrar "conectando…" na hora
function coordenarLeitura(ler) {
  let emCurso;
  return interativa => {
    const geracao = Andar.geracao;
    // Um poll da mesma visita reaproveita a leitura iniciada pela navegação.
    if (interativa !== true) return emCurso?.geracao === geracao ? emCurso.resultado : ler();
    const pedido = { geracao };
    emCurso = pedido;
    pedido.resultado = ler().finally(() => { if (emCurso === pedido) emCurso = null; });
    return pedido.resultado;
  };
}

let releCedo = 0, eraCarregando = false, vezesCedo = 0, leituraEstado = 0;   // teto: 60 releituras de 1 s, depois só a de 10 s
const lerEstado = coordenarLeitura(async () => {
  clearTimeout(releCedo);
  if (trocando) return;   // a troca de andar chama de novo quando o config novo chegar
  const pedido = performance.now(), andar = Andar.atual, geracao = Andar.geracao;
  const leitura = ++leituraEstado, vigente = () => leitura === leituraEstado && geracao === Andar.geracao;
  try {
    const lido = Brincar.demo ? Brincar.estadoDemo() : await json(TV.invisivel || !aparecer ? "api/estado?invisivel=1" : "api/estado");   // a TV e quem desligou não contam como visitante
    if (!vigente()) return;   // descarta a visita anterior e respostas fora de ordem no mesmo andar
    if (estado && estado.usuario !== lido.usuario) { recepcaoUI?.fechar(false); Timelapse.suspender(); LinhaTempo.limpar(); }
    estado = lido;
    estadoAndar = andar;   // só depois da leitura confirmada é que a recepção do andar novo pode aparecer
    modoDoServidor(estado.modo_resposta, pedido);
    Clima.definir(estado.clima);
    // "Olá de novo" na tela de entrada: só o nome de quem já entrou com sucesso (o servidor só manda usuario com sessão válida)
    if (!Brincar.demo && typeof estado.usuario === "string" && estado.usuario.length <= 64) try { localStorage.setItem("escritorio:usuario", estado.usuario); } catch (e) { /* aba anônima ou armazenamento bloqueado */ }
    const novo = montar(estado.agentes || []);
    desenharFavoritos();
    const mesas = new Map();
    for (const s of predio.salas) for (const m of s.mesas || []) if (m.handle) mesas.set(m.handle, m);
    Vida.sincronizar(mundo, estado.agentes || [], estado.trabalhos || [], mesas, aparencia, novo);
    Vida.social(mundo, !naSimulacao() && estado.social && typeof estado.social === "object" ? estado.social : null);   // null desliga a camada
    mostrarOlhando();
    falhou = false;
    desenharPainel(); desenharEventos(); mostrarConexao(); paginaConversas();
    enquadrarInicial();   // o escritório abre já em cima de quem espera você (não no desenho do prédio inteiro)
    TV.atualizar(estado);
    if (!$("v-jornal").hidden) Jornal.abrir();   // os nomes vêm desta leitura; o jornal em si é relido a cada minuto
    if (!$("ficha").hidden) renderFicha();
    vigiarSocial(); vigiarGreve();
    const carregando = estado.conexao === "carregando";
    vezesCedo = carregando ? vezesCedo + 1 : 0;
    if (carregando && vezesCedo <= 60) releCedo = setTimeout(buscar, 1000);
    else if (eraCarregando && andares.length >= 2) recarregarAndares();
    eraCarregando = carregando;
    return true;
  } catch (e) {
    if (!vigente()) return;
    if (e instanceof AndarInvalido) { voltarAoPrincipal(); return; }
    falhou = true; mostrarConexao();   // o texto do escritório muda na hora: sem leitura, não é "nenhum agente"
    if (mundo && estado) desenharPainel();   // e os widgets vazios deixam de piscar "Conectando…"
    else atualizarEstados();
  } finally {
    if (vigente() && globalThis.Comando) queueMicrotask(Comando.atualizar);
  }
});
function buscar(interativa) { return lerEstado(interativa); }

// ---------- desenho ------------------------------------------------------------------
function ajustarEscala() {
  if (!predio) return;
  const palco = $("palco"), cheio = $("palco-cartao").classList.contains("cheio");
  // Em links diretos como #novidades, o mapa começa oculto. rota() mede ao voltar ao escritório.
  if (!palco.clientWidth) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);   // acima de 2x o celular só gasta bateria
  vw = palco.clientWidth;
  if (cheio) vh = Math.max(240, window.innerHeight - (parseFloat(getComputedStyle($("palco-cartao")).top) || 0));   // sem a faixa de prévia ou demonstração do topo
  else if (window.innerWidth <= 760) vh = Math.round(Math.max(344, Math.min(window.innerHeight * 0.54, 570)));   // celular: o mapa aparece inteiro logo abaixo do título
  else vh = Math.round(Math.max(380, Math.min(window.innerHeight * 0.72, vw * predio.H / predio.W)));
  tela.width = Math.round(vw * dpr); tela.height = Math.round(vh * dpr);
  tela.style.width = `${vw}px`; tela.style.height = `${vh}px`;
  palco.style.setProperty("--tela-h", `${vh}px`);   // estilo.css: no cartão do celular, o dock fica no pé do canvas
  if (!cam.ajustada) { verTudo(true); cam.ajustada = true; }
  guiaSalas?.ajustar();
}

// Zoom em valores inteiros (pixel de tela por pixel do mundo): a pixel art fica nítida. O mínimo é o maior inteiro que cabe
// no quadro (a borda que sobra é gramado); com o prédio maior que o quadro mesmo a 1x, a vista geral reduzida é o mínimo.
// A câmera não sai do mundo
function encaixe() { return Math.min(vw / predio.W, vh / predio.H) * dpr; }
function kMinimo() { const f = encaixe(); return f < 1 ? f : Math.floor(f); }
function prenderK(k) { return Math.max(kMinimo(), Math.min(10 * dpr, k)); }
function limitarK(k) {
  const min = kMinimo();
  k = prenderK(k);
  if (k < 1) return k < (min + 1) / 2 ? min : 1;   // entre a vista geral reduzida e o 1x não há meio-termo nítido
  return Math.max(min, Math.min(10 * dpr, Math.round(k)));
}
// um degrau de zoom (botões e teclado): o próximo inteiro para cima ou para baixo
function degrau(sobe) { const k = cam.alvo ? cam.alvo.k : cam.k; return sobe ? (k < 1 ? 1 : Math.round(k) + 1) : (k <= 1 ? kMinimo() : Math.round(k) - 1); }
function prenderCamera(c) {
  const meiaW = tela.width / (2 * c.k), meiaH = tela.height / (2 * c.k);
  c.x = predio.W <= meiaW * 2 ? predio.W / 2 : Math.max(meiaW, Math.min(predio.W - meiaW, c.x));
  c.y = predio.H <= meiaH * 2 ? predio.H / 2 : Math.max(meiaH, Math.min(predio.H - meiaH, c.y));
}
function verTudo(ja) {
  marcarSala(null);
  seguir = null;
  moverCamera({ x: predio.W / 2, y: predio.H / 2, k: kMinimo() }, ja);
}
// ---------- o primeiro enquadramento ----------
// Mostrar o prédio inteiro deixa cada morador do tamanho de um pixel: quem abre o escritório quer ver gente,
// não a planta. O primeiro enquadramento vai para quem espera você (o que pede ação) e, sem ninguém esperando,
// para quem está trabalhando; o "Ver tudo" volta ao prédio inteiro a um toque. O zoom continua inteiro (a pixel
// art fica nítida) e a câmera não se mexe se a pessoa já mexeu nela.
function enquadrarInicial() {
  if (enquadradoInicial || cam.mexeu || !mundo || !predio || !vw || !vh) return;
  const todos = [...mundo.bonecos.values()].filter(b => b.x != null && b.y != null && situacao(b) !== "fora");
  if (!todos.length) return;   // ninguém no prédio: fica a vista geral
  const esperando = todos.filter(b => situacao(b) === "esp");
  const grupo = esperando.length ? esperando : todos.filter(b => situacao(b) === "trab");
  const alvo = grupo.length ? grupo : todos;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, cx = 0, cy = 0;
  for (const b of alvo) { const bx = b.x * escala, by = b.y * escala; x0 = Math.min(x0, bx); x1 = Math.max(x1, bx); y0 = Math.min(y0, by); y1 = Math.max(y1, by); cx += bx; cy += by; }
  cx /= alvo.length; cy /= alvo.length;
  const w = Math.max(40, x1 - x0 + 48), h = Math.max(40, y1 - y0 + 64);   // folga ao redor do grupo
  const cabe = Math.min((vw * dpr) / w, (vh * dpr) / h);   // quanto de zoom cabe o grupo
  const k = cabe >= 2 * dpr ? 2 * dpr : dpr;   // 2x quando o grupo cabe (aí o nome se lê), senão 1x
  const cabeNaTela = w <= (vw * dpr) / k && h <= (vh * dpr) / k;
  const centro = cabeNaTela ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : { x: cx, y: cy };
  seguir = null;
  if (chegada && !menosMovimento.matches && !document.body.classList.contains("tv")) {
    verTudo(true);
    const palco = $("palco-cartao");
    palco.classList.add("chegando");
    setTimeout(() => palco.classList.remove("chegando"), 1800);
  }
  chegada = false;
  moverCamera({ x: centro.x, y: centro.y - 6, k });
  marcarSala(salaEm(centro));
  enquadradoInicial = true;
}
function moverCamera(alvo, ja) { alvo.k = limitarK(alvo.k); prenderCamera(alvo); if (ja || menosMovimento.matches) Object.assign(cam, alvo, { alvo: null }); else cam.alvo = alvo; }
function enquadrar(s, ja) {
  // Em uma sala mais larga que a tela, o centro geométrico pode ser só piso vazio.
  // Nesse caso damos prioridade às bancadas, preservando a vista geral em Ver tudo.
  let x = s.px + s.pw / 2, largura = s.pw;
  if (s.mesas?.length && s.pw + 40 > vw) {
    const colunas = s.mesas.map(m => m.x);
    const ini = Math.min(...colunas), fim = Math.max(...colunas);
    x = (ini + fim) / 2;
    largura = fim - ini + 48;
  }
  const k = Math.min((vw * dpr) / (largura + 40), (vh * dpr) / (s.ph + 60));
  seguir = null;
  moverCamera({ x, y: s.py + s.ph / 2 - 6, k: Math.max(Math.ceil(dpr), Math.floor(k)) }, ja);
}
// Somente o botão explícito muda a câmera. O usuário continua livre para arrastar.
window.focarDebate = function () {
  irParaEscritorio();
  fecharFicha();
  requestAnimationFrame(() => {
    if (!predio || !Debate.noMapa()) return;
    const s = [...predio.salas, ...predio.baixo].find(s => s.chave === "reuniao");
    const dupla = Vida.terminais().filter(t => t.dado?.nativo && t.salaT === s);
    if (dupla.length === 2) {
      const [a, b] = dupla;
      const zoom = Math.max(1, Math.floor(Math.min(vw / (Math.abs(a.x-b.x) + 64), (vh-90)/82, 5)));
      seguir = null;
      moverCamera({ x: (a.x+b.x)/2, y: (a.y+b.y)/2 + 5, k: zoom*dpr }, menosMovimento.matches);
    } else if (s) enquadrar(s, menosMovimento.matches);
    $("palco").scrollIntoView({ block: "center", behavior: menosMovimento.matches ? "instant" : "smooth" });
  });
};
function focarSala(s) { enquadrar(s); marcarSala(s); }
function visitarSala(s) {
  fecharFicha(); fecharResumoSala(false);
  if (recepcaoUI?.estaAberto()) recepcaoUI.fechar(false);
  cam.mexeu = true;
  focarSala(s);
}

// ---------- resumo compacto da sala ------------------------------------------------------
// Porta e placa no mapa abrem um resumo da sala. O clique/toque usa o hit-test do canvas; o teclado e o leitor de tela
// usam os botões invisíveis sobre a placa (o mesmo molde da camada dos objetos, brincar.js). Nada de dado novo: a
// ocupação vem do mundo e da agenda que a tela já leu, e a fila é a mesma do atalho da recepção.
let resumoAberto = null, resumoGatilho = null, resumoAssinatura = "", camadaSalas = null, ultimaCamSalas = "";
const botoesSalas = new Map();
const TIPO_DA_SALA = { recepcao: "Recepção", reuniao: "Reunião", cozinha: "Cozinha", lounge: "Sala comunal", banheiro: "Banheiro" };
const FUNCAO_DO_TIME = { dev: "Desenvolvimento", marketing: "Marketing", vendas: "Vendas", produto: "Produto" };

function montarCamadaSalas() {
  const palco = $("palco"); if (!palco || !predio) return;
  if (!camadaSalas) {
    camadaSalas = document.createElement("div");
    camadaSalas.className = "objetos-mapa salas-mapa";
    camadaSalas.setAttribute("role", "group");
    camadaSalas.setAttribute("aria-label", "Salas do escritório");
    palco.append(camadaSalas);
  }
  botoesSalas.clear(); ultimaCamSalas = "";
  const salas = [...predio.salas, ...predio.baixo];
  camadaSalas.replaceChildren(...salas.map(s => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "obj-mapa sala-mapa"; b.hidden = true;
    b.setAttribute("aria-label", `${s.nome}: abrir o resumo da sala`);
    b.addEventListener("click", () => { if (resumoAberto === s) fecharResumoSala(true); else abrirResumoSala(s, b); });
    botoesSalas.set(s, b);
    return b;
  }));
}

function posicionarCamadaSalas() {
  if (!camadaSalas || !predio) return;
  const modo = document.body.classList.contains("tv") || document.body.classList.contains("modo-foto")
    || document.documentElement.classList.contains("apresentacao");
  if (modo && resumoAberto) fecharResumoSala(false);
  if (![...botoesSalas.keys()].every(s => s.placaRet)) {   // as placas ainda não foram desenhadas neste quadro
    for (const b of botoesSalas.values()) if (!b.hidden) b.hidden = true;
    ultimaCamSalas = ""; return;
  }
  const chaveCam = [cam.x, cam.y, cam.k, vw, vh, modo ? 1 : 0].join("|");
  if (chaveCam === ultimaCamSalas) return;   // câmera parada: nenhuma leitura de layout nem escrita de estilo
  ultimaCamSalas = chaveCam;
  for (const [s, b] of botoesSalas) {
    const r = s.placaRet;
    if (modo || !r) { if (!b.hidden) b.hidden = true; continue; }
    const x0 = (r.x - cam.x) * cam.k / dpr + vw / 2, y0 = (r.y - cam.y) * cam.k / dpr + vh / 2;
    const x1 = (r.x + r.w - cam.x) * cam.k / dpr + vw / 2, y1 = (r.y + r.h - cam.y) * cam.k / dpr + vh / 2;
    const w = Math.max(44, x1 - x0), h = Math.max(44, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const fora = cx < 0 || cy < 0 || cx > vw || cy > vh;
    if (b.hidden !== fora) b.hidden = fora;
    if (!fora) { b.style.transform = `translate(${Math.round(cx - w / 2)}px, ${Math.round(cy - h / 2)}px)`; b.style.width = `${Math.round(w)}px`; b.style.height = `${Math.round(h)}px`; }
  }
}

function salaDaPlacaEm(p) {
  return [...predio.salas, ...predio.baixo].find(s => {
    const r = s.placaRet;
    return r && p.x >= r.x && p.x <= r.x + r.w + (s.mesas?.length && !s.projeto ? 20 : 0) && p.y >= r.y && p.y <= r.y + r.h;
  });
}
function salaDaPortaEm(p) {
  if (!predio) return null;
  const entrada = predio.fachada?.porta;
  if (entrada && Math.abs(p.x - entrada.x) <= 13 && p.y >= entrada.y - 30 && p.y <= entrada.y + 12) {
    return predio.salas.find(s => s.tipo === "recepcao") || null;
  }
  for (const q of predio.portas) {
    if (!q.sala) continue;
    const z = q.zona || (q.zona = zonaPorta(q));
    if (p.x >= z.x - 3 && p.x <= z.x + z.w + 3 && p.y >= z.y - 3 && p.y <= z.y + z.h + 3) return q.sala;
  }
  return null;
}

function genteNaSala(s) {
  if (!predio || !mundo || !s) return { equipe: [], terminais: [], visitas: [], total: 0 };
  const dentro = (x, y) => x >= s.px && x <= s.px + s.pw && y >= s.py && y <= s.py + s.ph;
  const vistos = new Set(), equipe = [], terminais = [], visitas = [];
  const juntar = (lista, id, nome) => {
    if (typeof id !== "string" || !id || vistos.has(id)) return;   // a mesma pessoa nunca conta duas vezes
    vistos.add(id); lista.push({ id, nome: typeof nome === "string" && nome ? nome : "Alguém" });
  };
  for (const b of mundo.bonecos.values()) {
    const v = b.lugar && b.lugar.vaga, m = b.lugar && b.lugar.mesa, d = b.destino && b.destino.vaga;
    if ((v && v.sala === s) || (m && m.sala === s) || (d && d.sala === s) || (dentro(b.x, b.y) && !b.rota.length)) juntar(equipe, b.id, b.nome);
  }
  for (const k of (window.Sprites ? Vida.terminais() : [])) {
    if (k.dentro) continue;
    const d = k.destino && k.destino.vaga;
    if ((d && d.sala === s) || dentro(k.x, k.y)) juntar(terminais, k.id, k.nome || "Terminal");
  }
  for (const p of Vida.pessoas()) if (dentro(p.x, p.y)) juntar(visitas, p.id, p.nome);
  return { equipe, terminais, visitas, total: equipe.length + terminais.length + visitas.length };
}

// mesas com dono e alguém sentado de verdade (não quem só está a caminho, nem terminal nem visita)
function mesasOcupadas(s) {
  const mesas = (s.mesas || []).filter(m => m.handle);
  if (!mesas.length || !mundo) return { total: 0, ocupadas: 0 };
  const ocupadas = new Set();
  for (const b of mundo.bonecos.values()) {
    const l = b.lugar;
    if (l && l.tipo === "mesa" && l.mesa && mesas.includes(l.mesa)) ocupadas.add(l.mesa);
  }
  return { total: mesas.length, ocupadas: ocupadas.size };
}

function tipoDaSala(s) {
  if (TIPO_DA_SALA[s.tipo]) return TIPO_DA_SALA[s.tipo];
  if (s.tipo === "mesas") return FUNCAO_DO_TIME[Mapa.funcaoDaSala(s)] || "Time";
  return s.projeto ? "Projeto" : "Sala";
}

// assinatura do que o resumo mostra: dados, gente e agenda. O DOM só é refeito quando ela muda (nunca por quadro),
// e os botões mantêm o foco pelo data-resumo-foco.
function assinaturaResumoSala(s) {
  const g = genteNaSala(s), mesas = s.tipo === "mesas" ? mesasOcupadas(s) : null;
  const reuniao = !!(window.Vida && Vida.emReuniao(s.chave)), partes = [s.chave, tipoDaSala(s), reuniao ? 1 : 0, s.acesa ?? (s.luz >= 0.5)];
  for (const lista of [g.equipe, g.terminais, g.visitas]) partes.push(lista.map(p => p.id + "~" + p.nome).join(","));
  if (mesas) partes.push(mesas.ocupadas + "/" + mesas.total);
  if (s.tipo === "recepcao" && recepcaoPermitida()) {
    const sit = estadoDaLeitura(), lida = recepcaoDoAndarAtual() && sit === "pronto";
    partes.push(recepcaoOculta ? "oculta" : "mostra", lida ? "lida" : sit, lida ? ($("recepc-n").textContent || "0") : "");
  }
  if (window.Reunioes && Reunioes.ligado(config)) {
    const prox = Reunioes.proximaNaSala(s.chave);
    partes.push(prox ? [prox.id, prox.inicio, prox.titulo || ""].join("~") : "sem");
  }
  return partes.join("|");
}

function atualizarResumoSala() {
  const caixa = $("resumo-sala");
  if (!caixa || caixa.hidden || !resumoAberto) return;
  if (assinaturaResumoSala(resumoAberto) === resumoAssinatura) return;
  renderResumoSala(true);
}

function abrirResumoSala(s, gatilho) {
  const caixa = $("resumo-sala");
  if (!caixa || !s || !predio || ![...predio.salas, ...predio.baixo].includes(s)) return;
  if (document.body.classList.contains("tv") || document.body.classList.contains("modo-foto")
    || document.documentElement.classList.contains("apresentacao")) return;
  fecharFicha();
  if (recepcaoUI && recepcaoUI.estaAberto()) recepcaoUI.fechar(false);   // fila e resumo não ficam abertos juntos
  resumoAberto = s; resumoGatilho = gatilho || tela;
  renderResumoSala(false);
  caixa.hidden = false;
  if (innerWidth <= 760) $("palco-cartao").scrollIntoView({ block: "start", behavior: menosMovimento.matches ? "auto" : "smooth" });
  caixa.focus({ preventScroll: true });
  focarSala(s);
}

function fecharResumoSala(foco) {
  const caixa = $("resumo-sala"); if (!caixa) return;
  const aberto = !caixa.hidden;
  caixa.hidden = true; caixa.replaceChildren();
  const alvo = resumoGatilho;
  resumoAberto = null; resumoGatilho = null; resumoAssinatura = "";
  if (!aberto) return;
  if (!foco) return;
  const visivel = el => !!(el && el.isConnected && !el.hidden && el.offsetParent !== null);
  const voltar = () => {
    if (alvo && alvo !== tela && visivel(alvo)) {
      alvo.focus({ preventScroll: true });
      if (document.activeElement === alvo || (document.activeElement && alvo.contains(document.activeElement))) return;
    }
    // a gaveta fechou (ou o gatilho saiu da tela): o foco não pode cair no body. Não reabre a gaveta: mapa ou menu.
    const mapa = $("tela");
    if (visivel(mapa)) { mapa.focus({ preventScroll: true }); if (document.activeElement === mapa) return; }
    const menu = $("abrir-menu"); if (visivel(menu)) menu.focus({ preventScroll: true });
  };
  voltar();
}

function renderResumoSala(preservarFoco) {
  const s = resumoAberto, caixa = $("resumo-sala");
  if (!s || !caixa) return;
  const foco = preservarFoco && caixa.contains(document.activeElement) ? document.activeElement : null;
  const chaveFoco = foco && foco.dataset ? foco.dataset.resumoFoco || "" : "";
  resumoAssinatura = assinaturaResumoSala(s);
  const topo = elem("div", "resumo-topo"), nomes = elem("div", "resumo-nomes"), h = elem("h2", null, s.nome);
  h.id = "resumo-sala-titulo";
  nomes.append(h, elem("p", "resumo-tipo", tipoDaSala(s)));
  const x = elem("button", "fechar", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar o resumo da sala");
  x.dataset.resumoFoco = "fechar";
  x.addEventListener("click", () => fecharResumoSala(true));
  if (temIdentidade(s)) {   // o mesmo emblema da placa e da lista, maior para ler no resumo
    const titulo = elem("div", "resumo-titulo"), marca = elem("canvas", "resumo-marca");
    marca.width = 30; marca.height = 30; marca.setAttribute("aria-hidden", "true");
    pintarEmblema(marca.getContext("2d"), s, 0, 0, 3);
    titulo.append(marca, nomes); topo.append(titulo, x);
  } else topo.append(nomes, x);
  const dl = elem("dl"), acoes = elem("div", "resumo-acoes");
  const linha = (rot, ...conteudo) => { const dd = elem("dd"); dd.append(...conteudo); dl.append(elem("dt", null, rot), dd); };
  const lista = (rot, gente) => { const ul = elem("ul", "resumo-gente"); for (const g of gente) ul.append(elem("li", null, g.nome)); linha(rot, ul); };
  const gente = genteNaSala(s), reuniao = window.Vida && Vida.emReuniao(s.chave);
  const acesa = s.acesa ?? (s.luz >= 0.5);
  linha("Agora", document.createTextNode(reuniao ? "Em reunião" : acesa ? "Acesa" : "Apagada"),
    document.createTextNode(` · ${gente.total} ${gente.total === 1 ? "pessoa" : "pessoas"} na sala`));
  if (gente.equipe.length) lista("Na sala", gente.equipe);
  else if (!gente.total) linha("Na sala", elem("p", "resumo-vazio", "Ninguém agora."));
  if (gente.terminais.length) lista("Terminais", gente.terminais);
  if (gente.visitas.length) lista("Visitas", gente.visitas);
  if (s.tipo === "mesas") {
    const mesas = mesasOcupadas(s);
    if (mesas.total) linha("Mesas", document.createTextNode(`${mesas.ocupadas} de ${mesas.total} com alguém`));
  }
  if (s.tipo === "recepcao" && recepcaoPermitida()) {
    const sit = estadoDaLeitura(), lida = recepcaoDoAndarAtual() && sit === "pronto";
    const n = lida ? Number.parseInt($("recepc-n").textContent, 10) || 0 : null;
    const vazio = TEXTO_LEITURA[sit] ? TEXTO_LEITURA[sit].vazio : "Sem leitura de pendências agora.";
    linha("Fila", document.createTextNode(recepcaoOculta ? "Oculta neste navegador" : !lida ? vazio : n ? `${n} ${n === 1 ? "pendência" : "pendências"}` : "Nada esperando você agora"));
    if (recepcaoOculta) {   // o atalho está oculto: ir a Aprovações não mexe na preferência nem no que o perfil libera
      const abrir = elem("button", "botao", "Ver em Aprovações"); abrir.type = "button"; abrir.dataset.resumoFoco = "aprovacoes";
      abrir.addEventListener("click", () => { fecharResumoSala(false); location.hash = "#aprovacoes"; });
      acoes.append(abrir);
    } else if (lida) {
      const abrir = elem("button", "botao", n ? "Abrir a fila" : "Ver a recepção"); abrir.type = "button"; abrir.dataset.resumoFoco = "abrir";
      abrir.addEventListener("click", () => { fecharResumoSala(false); if (!$("recepc").hidden) $("recepc").click(); });
      acoes.append(abrir);
    }
    const ocultar = elem("button", "secundario", recepcaoOculta ? "Mostrar recepção" : "Esconder do mapa"); ocultar.type = "button";
    ocultar.dataset.resumoFoco = "ocultar";
    ocultar.addEventListener("click", () => { alternarRecepcao(); renderResumoSala(true); });   // o foco fica no próprio toggle
    acoes.append(ocultar);
  }
  if (s.handles && window.Comando && !$("abrir-cidade").hidden) {
    const cidade = elem("button", "botao secundario", "Ver na cidade");
    cidade.type = "button"; cidade.dataset.resumoFoco = "cidade";
    cidade.addEventListener("click", () => Comando.abrir(s.chave));
    acoes.append(cidade);
  }
  if (window.Reunioes && Reunioes.ligado(config)) {
    if (reuniao) linha("Reunião", document.createTextNode("Acontecendo agora"));
    const prox = Reunioes.proximaNaSala(s.chave);
    if (prox) {
      const quando = Reunioes.mesmoDia(new Date(), new Date(prox.inicio * 1000)) ? "hoje" : new Date(prox.inicio * 1000).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
      linha("Próxima", document.createTextNode(`${prox.titulo || "Reunião"} · ${quando}, ${Reunioes.faixa(prox)}`));
    } else linha("Próxima", elem("p", "resumo-vazio", "Nada na agenda de hoje."));
    const entrar = Reunioes.entrar(s.chave, s.nome, "botao secundario"); if (!entrar.hidden) { entrar.dataset.resumoFoco = "entrar"; acoes.append(entrar); }
  }
  caixa.replaceChildren(topo, dl);
  if (acoes.childElementCount) caixa.append(acoes);
  if (chaveFoco) {   // a leitura mudou com o painel aberto: o foco continua no mesmo controle
    const alvo = caixa.querySelector(`[data-resumo-foco="${chaveFoco}"]`);
    if (alvo) alvo.focus({ preventScroll: true }); else caixa.focus({ preventScroll: true });
  }
}
// Esc fecha o resumo e devolve o foco à placa/botão que o abriu (também com o foco no mapa, no gatilho ou no body)
$("resumo-sala").addEventListener("keydown", ev => {
  if (ev.key !== "Escape" || $("resumo-sala").hidden) return;
  ev.preventDefault(); ev.stopPropagation(); fecharResumoSala(true);
});
function paraMundo(cx, cy) {
  const r = tela.getBoundingClientRect();
  const sx = (cx - r.left) * dpr, sy = (cy - r.top) * dpr;
  return { x: cam.x + (sx - tela.width / 2) / cam.k, y: cam.y + (sy - tela.height / 2) / cam.k };
}
function salaEm(p) { return [...predio.salas, ...predio.baixo].find(s => p.x >= s.px && p.x <= s.px + s.pw && p.y >= s.py && p.y <= s.py + s.ph); }

function spr(nome, x, y) {
  const s = atlas.json.sprites[nome]; if (!s) return;
  ctx.drawImage(atlas.img, s[0], s[1], s[2], s[3], Math.round(x), Math.round(y), s[2], s[3]);
}

function quadroAnim(nome, fps, t) {
  const n = (atlas.json.quadros || {})[nome] || 1;
  return `${nome}_${Math.floor((t / 1000) * fps) % n}`;
}

// o agente aparece aceso no mapa e na lista quando bate com o filtro e com a busca
function combina(b) {
  if (buscaIds && !buscaIds.has(b.id)) return false;
  return filtro === "todos" || situacao(b) === filtro;
}

// Modo econômico: a toda taxa só com algo se mexendo (vida.js: Vida.mexendo), a câmera andando ou o usuário mexendo há pouco
// (as reações do Brincar e o Konami duram até 8 s); chuva, neve ou festa com fogos, até 60 quadros/s; parado, menos ainda
// (Vida.intervaloQuadro), e menos sem foco. Com a aba escondida o requestAnimationFrame já para sozinho.
let antes = performance.now(), desenhadoEm = 0, mexeuEm = 0;
for (const ev of ["pointerdown", "pointermove", "wheel", "keydown"]) addEventListener(ev, () => { mexeuEm = performance.now(); }, { capture: true, passive: true });
const climaMexendo = () => !!window.Clima && (Clima.chove() || Clima.tipo() === "neve") && !menosMovimento.matches;
function quadro(t) {
  requestAnimationFrame(quadro);   // no topo: um erro neste quadro não para o laço
  if (window.Voz) Voz.passo();   // a voz por proximidade: volume, quem fala e a malha, a toda taxa (não depende do modo econômico)
  if (predio && mundo) {
    const mexendo = Vida.mexendo(mundo) || !!cam.alvo || !!arrasto || !!pinca || t - mexeuEm < 9000;
    const animando = climaMexendo() || (!!festa && !menosMovimento.matches);
    if (t - desenhadoEm < Vida.intervaloQuadro({ mexendo, animando, foco: document.hasFocus() }) - 4) return;   // 4 ms de folga para o vsync
    desenhadoEm = t;
  }
  const dt = Math.min(0.1, (t - antes) / 1000); antes = t; dtQuadro = dt;
  if (predio && mundo) {
    const mostrarChegada = telaAtual === "escritorio" && !trocando && !luzDeVolta && !menosMovimento.matches
      && !Brincar.demo && !CHEGADA_SIMULADA && !(estado && estado.social && estado.social.serio)
      && !document.body.classList.contains("tv") && !document.body.classList.contains("modo-foto")
      && !document.documentElement.classList.contains("apresentacao");
    Vida.passo(mundo, dt, mostrarChegada);
    for (const e of mundo.eventos.splice(0)) {
      Som.evento(e.nome || e, e);
      if (e.nome === "pronto" && e.x != null) Efeitos.confete(e.x, e.y);   // tarefa concluída: confete em cima da mesa
    }
    const teclados = Vida.digitando(mundo);
    Som.teclado(teclados, t);
    if (Som.trilhaAtiva && !document.hidden && telaAtual === "escritorio") Som.trilha(teclados, Ceu.agora().h);
    Som.ambiente(true);
    if (!vw || !vh) return;
    desenharCena(t);
    guiaSalas?.pintar(vistaMundo());
    Timelapse.quadro();   // na vez do quadro do time-lapse, fotografa logo depois de desenhar
  }
}

let noiteQuadro = 0;   // o escuro do céu neste quadro (a luminária da mesa acende para quem trabalha à noite)
// handle → boneco, refeito a cada quadro: as telas das mesas consultam sem varrer a lista
const bonecoDaMesa = new Map();
function desenharCena(t) {
  bonecoDaMesa.clear(); for (const b of mundo.bonecos.values()) bonecoDaMesa.set(b.handle, b);
  const seguido = seguir && (boneco(seguir) || Vida.terminais().find(k => k.id === seguir));   // um agente ou um terminalzinho
  if (seguido && visivel(seguido)) { const a = { x: seguido.x, y: seguido.y - 10, k: cam.alvo ? cam.alvo.k : cam.k }; prenderCamera(a); cam.alvo = a; }
  if (cam.alvo) { // anima a câmera até o alvo
    const f = menosMovimento.matches ? 1 : !cam.mexeu && $("palco-cartao").classList.contains("chegando") ? 0.055 : 0.14;
    cam.x += (cam.alvo.x - cam.x) * f; cam.y += (cam.alvo.y - cam.y) * f; cam.k += (cam.alvo.k - cam.k) * f;
    if (Math.abs(cam.alvo.k - cam.k) < 0.002 && Math.abs(cam.alvo.x - cam.x) < 0.3 && Math.abs(cam.alvo.y - cam.y) < 0.3) Object.assign(cam, cam.alvo, { alvo: null });
  }
  cam.k = cam.alvo ? prenderK(cam.k) : limitarK(cam.k); prenderCamera(cam);   // parada, a câmera fica num zoom inteiro
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const folga = (tela.height - predio.H * cam.k) / 2;
  const distante = vistaDistante() && folga > 76 * dpr;
  if (distante) Efeitos.papel(ctx, tela.width, tela.height, dpr);
  else { ctx.fillStyle = "#5f9e4a"; ctx.fillRect(0, 0, tela.width, tela.height); }
  ctx.setTransform(cam.k, 0, 0, cam.k, tela.width / 2 - cam.x * cam.k, tela.height / 2 - cam.y * cam.k);
  ctx.imageSmoothingEnabled = cam.k < 1;   // de 1x para cima, pixel inteiro (nítido); abaixo, a vista geral reduzida sem serrilhar
  const ceu = Ceu.agora(), ta = menosMovimento.matches ? 0 : t;   // ta: relógio dos objetos (parado com menos movimento)
  noiteQuadro = ceu.escuro;
  ctx.drawImage(predio.fundo, 0, 0);
  Efeitos.piso(ctx, ceu, vistaMundo(), Clima.tipo() === "limpo");
  const rg = predio.ringue, luta = !!rg && !!mundo.cenaSocial && mundo.cenaSocial.tipo === "briga";   // o ringue só aparece na briga
  if (luta && rg.arte) ctx.drawImage(rg.arte.cv, rg.arte.x, rg.arte.y);
  Efeitos.exterior(ctx, dtQuadro, t, ceu);
  for (const j of predio.janelas) Ceu.janela(ctx, j, ceu, ta);
  Cenografia.chao(ctx, predio, mundo, ceu, ta / 1000, Clima);
  for (const j of predio.janelas) Clima.naJanela(ctx, j, ta);
  Efeitos.painelLogo(ctx, t, ceu);
  Efeitos.festaChao(ctx, festa);
  const Z = window.Zeladoria && window.Sprites ? Zeladoria : null, npcs = Z ? Z.npcs() : [];   // a equipe do prédio (zeladoria.js)
  if (Z) Z.chao(ctx);   // migalhas e copos no chão, e a sujeira do banheiro
  if (predio.banheiro) Mapa.desenharCabines(ctx, predio.banheiro, ta);   // vago ou ocupado em cada cabine (vida.js) e a torneira pingando
  Efeitos.robo(ctx, dtQuadro, t, ceu);
  for (const a of predio.animados) if (a.parede) desenharAnimado(a, ta);
  for (const s of [...predio.salas, ...predio.baixo]) if (s.mural) desenharMural(s.mural);
  if (luta && rg.quadro) { const q = rg.quadro; Mapa.pintarQuadroPlacar(ctx, q.x, q.y, q.w, q.h); Efeitos.placar(ctx, q, placarDaTela(), mundo); }   // top 3 da semana
  for (const r of predio.rotulos || []) desenharRotulo(r);
  const cena = [];
  for (const o of predio.objetos) if ((!o.luta || luta) && !(o.semLuta && luta)) cena.push({ chave: o.chave, desenha: () => desenharObjeto(o, ta) });
  for (const a of predio.animados) if (!a.parede) cena.push({ chave: a.chave, desenha: () => desenharAnimado(a, ta) });
  const ent = mundo.entrega;   // entrega da greve atendida (vida.js): o item no ponto e o entregador, na ordem da cena
  if (ent && ent.fase === "entregue") cena.push({ chave: ent.y, desenha: () => Efeitos.entrega(ctx, ent, t) });
  if (ent && ent.entregador) cena.push({ chave: ent.entregador.chave ?? ent.entregador.y + 0.5, desenha: () => desenharEntregador(ent, t) });
  if (ent && ent.balcaoEm) cena.push({ chave: (ent.parada && ent.parada.y + 0.6) || ent.y, desenha: () => Efeitos.chegadaBalcao(ctx, ent) });
  if (ent && ent.entregador && ent.item === "pizza" && predio.entrada) { // a moto fica na calçada cinza, à direita do caminho da entrada, até o motoboy ir embora
    const mx = predio.entrada.x + 12, my = predio.entrada.calcadaY - 6;
    cena.push({ chave: my, desenha: () => Efeitos.moto(ctx, mx, my) });
  }
  const cs = mundo.cenaSocial, naNuvem = b => !!cs && cs.fase === "luta" && (b.id === cs.a || b.id === cs.b);   // na luta, a nuvem cobre os dois (Efeitos.cena)
  for (const b of mundo.bonecos.values()) if (visivel(b) && !naNuvem(b)) cena.push({ chave: b.chave ?? b.y + 0.5, desenha: () => desenharBoneco(b, t) });
  const visitas = Vida.pessoas();   // as pessoas da equipe neste andar e o meu boneco (vida.js: /api/ao-vivo)
  for (const v of visitas) cena.push({ chave: v.chave ?? v.y + 0.5, desenha: () => (window.Sprites ? desenharGente(v, t) : Avatar.boneco(ctx, v, t, escala)) });
  const terminais = window.Sprites ? Vida.terminais().filter(k => !k.dentro) : [];   // os terminais deste computador, pela ponte local (ponte.js); no banheiro, some com etiqueta e tudo
  for (const k of terminais) cena.push({ chave: k.chave ?? k.y + 0.5, desenha: () => desenharTerminal(k, ta) });
  for (const n of npcs) cena.push({ chave: n.chave ?? n.y + 0.5, desenha: () => naEscala(() => Z.npc(ctx, n, ta)) });
  cena.sort((a, b) => a.chave - b.chave).forEach(c => c.desenha());
  desenharPortas(t);
  for (const s of [...predio.salas, ...predio.baixo]) if (Vida.emReuniao(s.chave)) Mapa.desenharPlacaReuniao(ctx, s);   // a placa "em reunião" na porta (mapa.js)
  if (Z) naEscala(() => Z.ar(ctx, ta));   // moscas, a placa de interditado, a cafeteira quebrada, o brilho e as faíscas
  desenharMarcasDeSala(ceu);   // antes do multiply da noite: a placa pertence à parede e recebe a luz da sala
  desenharLuzes(dt0(t), ceu);
  desenharLuzesDasSalas(ceu);
  desenharAlertaDasSalas(menosMovimento.matches ? 0 : t);
  Clima.desenhar(ctx, predio, dtQuadro, t, Som.ligado ? Som : null);   // depois da noite: a chuva (só lá fora) não some no escuro
  Efeitos.luzesNoite(ctx, ceu);
  // As placas de navegação mantêm a tinta legível sob qualquer iluminação, antes das etiquetas dos personagens.
  for (const s of [...predio.salas, ...predio.baixo]) if (s.placa) desenharPlaca(s);
  Efeitos.festaAr(ctx, festa, t, dtQuadro, ceu);
  Efeitos.particulas(ctx, dtQuadro, mundo, t);
  Efeitos.cena(ctx, mundo, t);   // nuvem da briga e estrelinhas de quem perdeu, embaixo dos nomes e dos balões
  anunciarVencedor(); anunciarEntrega();
  const visiveis = [...mundo.bonecos.values()].filter(visivel);
  const ocupadas = Efeitos.placas(ctx, mundo, t);   // plaquinhas da greve: os nomes e os balões desviam delas
  visiveis.sort((a, b) => b.y - a.y || a.x - b.x).forEach(b => desenharEtiqueta(b, t, ocupadas));
  for (const v of visitas) desenharEtiqueta(v, t, ocupadas);   // depois dos agentes: o nome deles tem a preferência
  for (const k of terminais) desenharEtiqueta(k, t, ocupadas);
  for (const n of npcs) desenharEtiqueta(n, t, ocupadas);
  for (const b of visiveis) Efeitos.emote(ctx, b, t, ceu.escuro);
  const faixa = Efeitos.faixaVencedor(ctx, mundo, t); if (faixa) ocupadas.push(faixa);   // os balões desviam da faixa do vencedor
  const faixaEntrega = Efeitos.entregaAr(ctx, mundo.entrega, t); if (faixaEntrega) ocupadas.push(faixaEntrega);   // e da faixa do pedido atendido
  const baloes = !(window.Apresentacao && Apresentacao.ligado()) && cam.k / dpr >= 2;   // sem balão na apresentação e na vista geral
  if (baloes) for (const b of visiveis.filter(b => b.fala).sort((a, b) => b.y - a.y || a.x - b.x)) desenharBalao(b, ocupadas);
  if (baloes) for (const v of visitas) if (v.fala) desenharBalao(v, ocupadas);   // o aceno e o "Toc, toc!" das pessoas (vida.js)
  if (baloes) for (const v of Z ? [...npcs.filter(n => n.fala), ...Z.falas()] : []) desenharBalao(v, ocupadas);   // a equipe, "Quebrada!" e "Interditado"
  Brincar.desenhar(ctx);   // realce, reações dos objetos e a festa do Konami
  if (distante && folga > 128 * dpr && !cam.alvo && !document.body.matches(".tv, .modo-foto") && !Apresentacao.ligado()) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = "14px Pixeloid, sans-serif";
    ctx.fillStyle = "#fff4dc"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("Escolha uma sala para aproximar", vw / 2, Math.round(folga / dpr) - 28, vw - 24);
    ctx.restore();
  }
  const rotulo = `${String(Math.round((cam.k / dpr) * 10) / 10).replace(".", ",")}x`;
  if (rotulo !== zoomMostrado) { zoomMostrado = rotulo; $("zoom-nivel").textContent = rotulo; }   // o zoom de agora na barra da câmera
  posicionarRecepcao();   // acompanha os modos TV, foto e apresentação
  posicionarCamadaSalas();   // os botões invisíveis das salas (teclado e leitor de tela) acompanham as placas
}
let zoomMostrado = "";

function naEscala(f) { if (escala !== 1) { ctx.save(); ctx.scale(escala, escala); } f(); if (escala !== 1) ctx.restore(); }
function visivel(b) { return !(b.lugar && b.lugar.tipo === "fora" && !b.rota.length) && b.x > -20; }

// Zona de passagem de cada porta (os pés de quem atravessa passam por ela)
function zonaPorta(p) {
  if (p.tipo === "lateral") return { x: p.x - 10, y: p.y - 2, w: 20, h: p.h + 4 };
  if (p.h) return { x: p.x - 2, y: p.y - 6, w: p.w + 4, h: p.h + 12 };   // portas na parede de cima das salas de baixo
  return { x: p.x - 2, y: p.y - 9, w: p.w + 4, h: 18 };                  // portas na fachada das salas de cima
}
// O agente está na zona ou vai entrar nela nos próximos ~34 px da rota (~0,8 s andando)
const naZonaDaPorta = (z, x, y) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
function vaiPassar(z, b) {
  if (b.x < z.x - 40 || b.x > z.x + z.w + 40 || b.y < z.y - 40 || b.y > z.y + z.h + 40) return false;   // longe: nem olha a rota (34 px à frente cabem na folga)
  if (naZonaDaPorta(z, b.x, b.y)) return true;
  if (!b.rota) return false;
  let ax = b.x, ay = b.y, resto = 34;
  for (const [bx, by] of b.rota) {
    const d = Math.hypot(bx - ax, by - ay), anda = Math.min(d, resto), n = Math.max(1, Math.ceil(anda / 3));
    for (let k = 1; k <= n; k++) { const f = d ? (anda * k) / n / d : 1; if (naZonaDaPorta(z, ax + (bx - ax) * f, ay + (by - ay) * f)) return true; }
    resto -= d; if (resto <= 0) return false;
    ax = bx; ay = by;
  }
  return false;
}

// Portas: abrem antes de alguém chegar (agente, terminal, pessoa ou alguém da equipe do prédio), ficam abertas enquanto
// atravessa e fecham logo depois. Terminal, pessoa e equipe só contam andando: o porteiro no posto e a fila do banheiro
// não seguram a porta aberta
function desenharPortas(t) {
  const andando = b => b.rota && b.rota.length > 0;
  const bonecos = [...[...mundo.bonecos.values()].filter(visivel), ...Vida.pessoas().filter(andando),
    ...(window.Sprites ? Vida.terminais().filter(k => !k.dentro && andando(k)) : []), ...(window.Zeladoria && window.Sprites ? Zeladoria.npcs().filter(andando) : [])];
  for (const p of predio.portas) {
    const z = p.zona || (p.zona = zonaPorta(p));
    if (bonecos.some(b => vaiPassar(z, b))) p.ate = t + 250;
    const aberta = t < (p.ate || 0);
    if (aberta && !p.abrindo) Som.evento("porta", p);
    p.abrindo = aberta;
    p.abre = menosMovimento.matches ? +aberta : Math.max(0, Math.min(1, p.abre + (aberta ? dtQuadro * 5 : -dtQuadro * 3)));
    const A = p.abre * p.abre * (3 - 2 * p.abre);   // suaviza o começo e o fim do movimento
    const meia = p.w / 2, des = Math.round(A * (meia - 2));
    ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y - 2, p.w, (p.h || 4) + 4); ctx.clip();   // a folha some dentro da parede
    if (p.tipo === "vidro") { // duas folhas de vidro que correm para os lados
      for (const [x0, dir] of [[p.x, -1], [p.x + meia, 1]]) {
        const x = x0 + dir * des;
        ctx.fillStyle = "rgba(170,215,255,.28)"; ctx.fillRect(x, p.y + 2, meia, p.h - 2);
        ctx.fillStyle = "#c8e4f7"; ctx.fillRect(x + 2, p.y + 4, 1, p.h - 8);
        ctx.fillStyle = "#343b4b"; ctx.fillRect(x, p.y + 2, meia, 1); ctx.fillRect(dir < 0 ? x + meia - 1 : x, p.y + 2, 1, p.h - 2);
        ctx.fillStyle = "#f3f5f8"; ctx.fillRect(dir < 0 ? x + meia - 4 : x + 2, p.y + p.h / 2, 2, 4);   // puxador
      }
      ctx.restore();
      ctx.fillStyle = "#23212f"; ctx.fillRect(p.x - 2, p.y, 2, p.h); ctx.fillRect(p.x + p.w, p.y, 2, p.h); ctx.fillRect(p.x - 2, p.y, p.w + 4, 2);
      continue;
    } else if (p.tipo === "lateral") { // entrada principal: vidro que corre para cima e para baixo
      const meiaH = p.h / 2, d2 = Math.round(A * (meiaH - 2));
      ctx.fillStyle = "rgba(170,215,255,.4)"; ctx.fillRect(p.x, p.y - d2, 3, meiaH); ctx.fillRect(p.x, p.y + meiaH + d2, 3, meiaH);
      ctx.fillStyle = "#343b4b"; ctx.fillRect(p.x, p.y + meiaH - 1 - d2, 3, 1); ctx.fillRect(p.x, p.y + meiaH + d2, 3, 1);
      ctx.fillStyle = "#c8e4f7"; ctx.fillRect(p.x, p.y - d2, 1, meiaH - 1); ctx.fillRect(p.x, p.y + meiaH + d2 + 1, 1, meiaH - 1);
    } else if (p.tipo === "vaivem") { // porta vaivém da cozinha, com janelinhas redondas
      const ab = A * 0.85;
      for (const [x0, dir] of [[p.x, -1], [p.x + meia, 1]]) {
        const w = Math.max(2, meia * (1 - ab)), x = dir < 0 ? x0 : x0 + meia - w;
        ctx.fillStyle = "#8a5a3a"; ctx.fillRect(x, p.y + 8, w, p.h - 8);
        ctx.fillStyle = "#d1a176"; ctx.fillRect(x, p.y + 8, w, 1);
        ctx.fillStyle = "#38251c"; ctx.fillRect(x, p.y + p.h - 6, w, 1);              // chute de metal embaixo
        if (w > 6) { ctx.fillStyle = "rgba(190,225,255,.7)"; ctx.fillRect(x + w / 2 - 2, p.y + 16, 4, 4); ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.fillRect(x + w / 2 - 2, p.y + 16, 1, 1); }
      }
      ctx.restore();
      ctx.fillStyle = "#23212f"; ctx.fillRect(p.x - 2, p.y, 2, p.h); ctx.fillRect(p.x + p.w, p.y, 2, p.h);
      continue;
    } else { // folhas na base da sala: madeira, madeira escura, metal, vidro fosco ou pintada na cor do time
      const cor = p.sala ? corDaSala(p.sala) : "#6e4a2c";
      const cores = { madeira: ["#6e4a2c", "#9a6a40"], madeira_escura: ["#3e2716", "#5a3a22"], metal: ["#7d828c", "#a7acb6"],
        fosca: ["rgba(200,220,240,.75)", "#ffffff"], cor: [clarear(cor, -0.35), clarear(cor, 0.2)] }[p.tipo] || ["#6e4a2c", "#9a6a40"];
      for (const [x0, dir] of [[p.x, -1], [p.x + meia, 1]]) {
        const x = x0 + dir * des;
        ctx.fillStyle = "#23212f"; ctx.fillRect(x, p.y - 2, meia, 6);
        ctx.fillStyle = cores[0]; ctx.fillRect(x, p.y - 1, meia, 4);
        ctx.fillStyle = cores[1]; ctx.fillRect(x, p.y - 1, meia, 1);
        ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(dir < 0 ? x + meia - 1 : x, p.y - 1, 1, 4);   // junta entre as folhas
        ctx.fillStyle = p.tipo === "metal" ? "#3b3f47" : "#e9d9a6"; ctx.fillRect(dir < 0 ? x + meia - 4 : x + 2, p.y + 1, 2, 1); // maçaneta
      }
    }
    ctx.restore();
  }
}

let ultimoLuz = 0;
function dt0(t) { const d = Math.min(0.1, (t - ultimoLuz) / 1000); ultimoLuz = t; return d; }

// móveis soltos ganham sombra de contato; tapete, peças da fachada e da rua e as peças em código que já têm a sua, não
const SEM_SOMBRA = /^(tapete|ringue|bancada|placa_|fachada|parede|piso|carro|poste|arvore|palmeira|arbusto|lixeiras$|poltrona_tecido$|luminaria_arco$|aparador_baixo$|jardineira$|divisoria$|ring_light$|ventilador$|hidrante$|reuniao|sinuca2$|mesa_cozinha|biombo$|floreira$)/;
const temSombra = o => o.sombra ?? (o.sombra = !!o.nome && !o.fora && !SEM_SOMBRA.test(o.nome) && o.w > 5);
function desenharObjeto(o, t) {
  if (o.tipo === "mesa") {
    o.mesa.horaExtra = naHoraExtra(o.mesa);
    Mapa.desenharMesa(ctx, o.mesa.x, o.mesa.topo, telaDaMesa(o.mesa), t, o.mesa);
    Cenografia.mesa(ctx, o, bonecoDaMesa.get(o.mesa.handle), t / 1000, { escuro: noiteQuadro });
  } else if (o.tipo === "cadeira") {
    Mapa.desenharCadeira(ctx, o.x, o.y, o.cor, o.estilo);
  } else {
    if (temSombra(o)) { // sombra de contato: elipse achatada na base do móvel solto (atrás dos pés dele)
      const w = Math.max(6, Math.round(o.w * 0.8)), x = Math.round(o.x + (o.w - w) / 2), y = o.y + o.h;
      ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.fillRect(x + 2, y - 1, w - 4, 1); ctx.fillRect(x, y, w, 1); ctx.fillRect(x + 2, y + 1, w - 4, 1);
    }
    if (o.espelho) { ctx.save(); ctx.translate(2 * o.x + o.w, 0); ctx.scale(-1, 1); }   // árvore ou planta espelhada (mapa.js)
    if (!Efeitos.objeto(ctx, o, t)) spr(o.nome, o.x, o.y);
    if (o.espelho) ctx.restore();
    Efeitos.depoisObjeto(ctx, o, t, mundo);
  }
}

// O que o monitor mostra: código com o dono trabalhando na mesa, alerta quando ele espera você,
// protetor de tela quando ele está no escritório sem tarefa e apagado quando saiu (ou a mesa não tem dono).
function telaDaMesa(mesa) {
  const b = mesa.handle && bonecoDaMesa.get(mesa.handle);
  if (!b || (b.lugar && b.lugar.tipo === "fora") || (b.destino && b.destino.tipo === "fora")) return "apagada";
  if (b.trabalho) {
    const est = estadoDe(b.trabalho.status).classe;
    if (est !== "trabalhando") return est;
    return b.lugar && b.lugar.tipo === "mesa" ? "codigo" : "descanso";
  }
  return "descanso";
}

// a luminária da mesa acende com o dono fazendo hora extra (vida.js: Vida.horaExtra) sentado nela
function naHoraExtra(mesa) {
  const b = mesa.handle && bonecoDaMesa.get(mesa.handle);
  if (!b || b.rota.length || !b.lugar || b.lugar.tipo !== "mesa") return false;
  return Vida.horaExtra(b, mundo.fora) || (noiteQuadro > 0.5 && !!b.trabalho && estadoDe(b.trabalho.status).classe === "trabalhando");   // à noite, quem trabalha acende a dela
}

function desenharAnimado(a, t) {
  if (a.tipo === "gato") spr(quadroAnim("gato", 2, t), a.x, a.y);
  else if (a.tipo === "cafe") spr(quadroAnim("cafe", 5, window.Zeladoria && Zeladoria.quebrado("cafe") ? 0 : t), a.x, a.y);   // quebrada: sem vapor
  else if (a.tipo === "tela") { // TV: videogame quando alguém joga, canais quando alguém assiste (e mais apagada sem ninguém)
    let modo = "fraca";
    for (const b of mundo.bonecos.values()) {
      const v = b.lugar && b.lugar.vaga && !b.rota.length && Math.abs(b.x - (a.x + a.w / 2)) < 70 && b.y > a.y && b.y - a.y < 120 ? b.lugar.vaga.tipo : null;
      if (v && a.para.includes(v)) { modo = v === "videogame" ? "jogo" : "tv"; if (modo === "jogo") break; }
    }
    Efeitos.tela(ctx, a, t, modo);
  } else if (!Efeitos.animado(ctx, a, t)) spr(quadroAnim(a.tipo, 3, t), a.x, a.y);
}

function desenharBoneco(b, t) {
  const est = b.trabalho ? estadoDe(b.trabalho.status) : null;
  ctx.globalAlpha = combina(b) ? 1 : 0.3;
  const { x, y } = Avatar.boneco(ctx, b, t, escala);   // sombra, pose e direção (avatar.js); x,y = canto do quadro 22x22
  Efeitos.chapeu(ctx, b, x, y, festa);
  if (est && est.classe === "aprovacao") maoLevantada(b, x, y, t);
  ctx.globalAlpha = 1;
}
// o anel de seleção em pixel: uma elipse vazada na cor do destaque, com contorno escuro, que pulsa em 2 quadros
// (abre 1 px a cada 400 ms); com menos movimento, fica parada no quadro menor. Vai na camada das etiquetas (por cima
// da mesa: sentado, o pé fica atrás do tampo); em volta do anel de quem espera você, um número maior
function anelDeSelecao(b, t, fora) {
  const abre = t && Math.floor(t / 400) % 2, rx = (fora ? 13 : 9) + abre, ry = (fora ? 5 : 3) + abre, cx = Math.round(b.x), cy = Math.round(b.y), S = escala;
  const meia = dy => Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 0.5) * (ry + 0.5)))));   // meio pixel a mais: o topo não vira um ponto
  const linha = (dy, cor) => {   // em cima e embaixo, a linha inteira; nos lados, o degrau até a linha de fora (sem buraco)
    const m = meia(dy), d = Math.max(1, m - meia(Math.abs(dy) + 1));
    ctx.fillStyle = cor;
    if (Math.abs(dy) === ry) ctx.fillRect((cx - m) * S, (cy + dy) * S, (2 * m + 1) * S, S);
    else { ctx.fillRect((cx - m) * S, (cy + dy) * S, d * S, S); ctx.fillRect((cx + m - d + 1) * S, (cy + dy) * S, d * S, S); }
  };
  ctx.save(); ctx.translate(0, S); for (let dy = -ry; dy <= ry; dy++) linha(dy, "#14121c"); ctx.restore();   // a sombra do anel, 1 px abaixo
  for (let dy = -ry; dy <= ry; dy++) linha(dy, Mapa.cor("destaque"));
}

// terminalzinho da ponte local (sprites.js): andando, dá o passo; parado, a telinha mostra o estado (código subindo
// quando ocupado, "!" âmbar quando espera você, olhos quando livre; no papo e no jogo, a carinha feliz e a mão; no cochilo,
// a tela apagada). A cor é a do programa e o papel ganha um acessório (sprites.js: coroa, óculos ou capacete). t: o relógio dos objetos
function desenharTerminal(k, t) {
  const d = k.dado, f = Math.floor(k.anda / 4) % 4;
  const fala = d.nativo && window.Debate?.falando() === d.nome;
  const acao = fala ? (d.nome === "Lia" ? "acenar" : "revisar") : k.rota.length ? "andar" : k.dorme ? "dormir" : k.balao === "oi" || k.feliz || k.danca > performance.now() / 1000 ? "acenar" : d.estado === "ocupado" ? "parar" : d.estado === "livre" ? "ficar" : acaoEspera(d);
  ctx.globalAlpha = combina(k) ? 1 : 0.3;
  if (escala !== 1) { ctx.save(); ctx.scale(escala, escala); }
  Sprites.terminal(ctx, Math.round(k.x - 6), Math.round(k.y), f, k.lado < 0, k.cor, t, acao, d);   // cor do programa e acessório do papel
  // vida.js, onda 4: o café e o papo, no balãozinho do lado de trás (em cima, a etiqueta do nome o cobriria)
  if (fala) Sprites.balao(ctx, "debate", Math.round(k.x) + (k.lado < 0 ? 8 : -17), Math.round(k.y) - 18);
  else if (k.balao && (!k.rota.length || k.reacao)) Sprites.balao(ctx, k.balao, Math.round(k.x) + (k.lado < 0 ? 7 : -16), Math.round(k.y) - 19);
  if (escala !== 1) ctx.restore();
  ctx.globalAlpha = 1;
}

// gente (sprites.js, Firmópolis onda 3): você e as visitas. A blusa é a cor do perfil, e cabelo e pele, os escolhidos no
// perfil (onda 5); sem escolha, e a calça sempre, vêm da semente da pessoa. O passo segue o caminho andado (vida.js: passos, de 0 a 11)
function desenharGente(p, t) {
  const acao = p.pose === "andando" ? "andar" : p.pose === "acenando" ? "acenar" : "parar";
  if (escala !== 1) { ctx.save(); ctx.scale(escala, escala); }
  Sprites.gente(ctx, Math.round(p.x - 6), Math.round(p.y), Math.floor(p.passos / 3) % 4, p.lado < 0, p.semente, acao, menosMovimento.matches ? 0 : t, Avatar.visualGente(p.ap));
  balaoVoz(p, t);
  if (escala !== 1) ctx.restore();
}

// a voz por proximidade (voz.js): o balão de quem está transmitindo, do lado de trás do boneco; com "reduzir movimento", parado
function balaoVoz(p, t) {
  if (!window.Voz) return;
  if (p.eu ? Voz.estado() !== "falando" : !Voz.falando(p.usuario)) return;
  const x = Math.round(p.x) + (p.lado < 0 ? 6 : -19), y = Math.round(p.y) - 22, q = menosMovimento.matches ? 0 : Math.floor(t / 170) % 3;
  ctx.fillStyle = "#1b1b22"; ctx.fillRect(x - 1, y - 1, 13, 11); ctx.fillRect(x + 3, y + 10, 2, 2);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, 11, 9);
  ctx.fillStyle = "#1b1b22";
  [3, 5, 4].forEach((h, i) => { const a = q === i ? 2 : 0; ctx.fillRect(x + 2 + i * 3, y + 7 - h - a, 2, h + a); });
}

// o entregador da greve atendida é um figurante (não está no mundo.bonecos): o mesmo avatar, com o item nas mãos enquanto traz
function desenharEntregador(e, t) {
  const g = e.entregador, { x, y } = Avatar.boneco(ctx, g, t, escala);
  Efeitos.uniforme(ctx, e.item, x, y, g.olha);   // o capacete e a bag do motoboy da pizza
  if (g.carrega) Efeitos.itemNaMao(ctx, e.item, x, y, t);
}

// o banheiro fica aceso com alguém numa cabine ou a faxina lá dentro
const banheiroEmUso = () => !!(predio.banheiro && (predio.banheiro.cabines.some(k => k.ocupada) || (window.Zeladoria && Zeladoria.estado().limpando)));
// a luz da noite é multiplicada (tinge sem apagar o desenho): azul lá fora e nos corredores, índigo nas salas vazias
// (dá para ler) e uma penumbra leve nas acesas, onde abajures, telas, fliperamas e a cozinha fazem as poças de luz
const NOITE = [78, 88, 150], SALA_APAGADA = [84, 90, 148], SALA_ACESA = [162, 155, 212];   // penumbra índigo leve: a luz vem das peças
const tingir = (cor, n) => `rgb(${cor.map(v => Math.round(255 + (v - 255) * n)).join(",")})`;
// portaria fechada: discreta, mas ainda legível; o expediente.js decide o aberto/fechado pela hora e pelo fuso do andar
const PORTARIA_FECHADA = 0.22, LUZ_MINIMA = 0.5;
// como o ceu.js: ?hora= só vale na faixa 0..24; lido uma vez, fora do laço (a URL não muda sem recarregar)
const HORA_SIMULADA = (() => { try { const v = parseFloat(new URLSearchParams(location.search).get("hora")); return v >= 0 && v < 24; } catch (e) { return false; } })();
let luzDeVolta = false;   // a aba voltou: o primeiro quadro mostra o estado final, sem refazer o fade do tempo parado
function desenharLuzes(dt, ceu) {
  // sala acesa = trabalho de verdade: agente na mesa com tarefa, terminal ocupado parado nela, ou gente nas vagas da sala
  const ocupadas = new Set();
  for (const b of mundo.bonecos.values()) {
    if (b.lugar && b.lugar.tipo === "mesa" && b.trabalho) ocupadas.add(b.lugar.mesa.sala);
    if (b.lugar && b.lugar.tipo === "vaga") ocupadas.add(b.lugar.vaga.sala);
    // Na chegada do turno, a reserva da vaga ainda não é ocupação. O fade começa quando os pés chegam.
    if (!b.entradaEquipe && b.destino && b.destino.vaga) ocupadas.add(b.destino.vaga.sala);
    if (!b.entradaEquipe && b.destino && b.destino.mesa) ocupadas.add(b.destino.mesa.sala);
  }
  for (const k of window.Sprites ? Vida.terminais() : []) if (!k.dentro && !k.rota.length && k.dado && k.dado.estado === "ocupado") { const s = salaEm(k); if (s) ocupadas.add(s); }
  const noite = ceu.escuro; // 0 = dia claro, 1 = noite
  const todas = [...predio.salas, ...predio.baixo];
  // a portaria (a recepção) acende no expediente do andar e fica discreta fora dele; o trabalho real (mesas e banheiro)
  // continua aceso, e o atalho "Esperando você" não depende da luz. Sem fade na carga, na troca de andar, na aba oculta,
  // com movimento reduzido e na hora simulada (?hora): o estado atual aparece já no primeiro quadro.
  const aberto = !Expediente.fora(ceu.h), banheiro = banheiroEmUso();
  const semFade = menosMovimento.matches || document.hidden || luzDeVolta || HORA_SIMULADA;
  const agora = performance.now();
  for (const s of todas) {
    // o banheiro tem sensor de presença: acende de estalo com alguém lá dentro e só apaga 4 s depois de vazio
    const sensor = s.tipo === "banheiro" && (banheiro ? (s.sensorAte = agora + 4000) : agora < (s.sensorAte || 0));
    const funcional = ocupadas.has(s) || sensor;
    const alvo = funcional ? 1 : s.tipo === "recepcao" ? (aberto ? 1 : PORTARIA_FECHADA) : 0;
    if (!s.luzPronta) { s.luz = alvo; s.luzPronta = true; }   // carga inicial e troca de andar: nada de arrastar do 1
    else if (semFade || sensor) s.luz = alvo;   // o sensor acende de estalo, sem fade
    else {
      s.luz += (alvo - s.luz) * Math.min(1, dt * 2.5);   // acende e apaga num fade curto, sem piscar
      if (Math.abs(alvo - s.luz) < 0.01) s.luz = alvo;   // chega no estado final e para de repetir o resto
    }
    s.acesa = s.luz >= LUZ_MINIMA;
  }
  luzDeVolta = false;
  if (noite > 0.02) {
    const v = vistaMundo(), l = Math.min(0, v.l), t = Math.min(0, v.t), r = Math.max(predio.W, v.r), b = Math.max(predio.H, v.b);
    ctx.globalCompositeOperation = "multiply";
    ctx.beginPath(); ctx.rect(l, t, r - l, b - t);
    for (const s of todas) ctx.rect(s.px + s.pw, s.py, -s.pw, s.ph);   // as salas ficam de fora: cada uma leva a sua luz
    ctx.fillStyle = tingir(NOITE, noite); ctx.fill("evenodd");
    for (const s of todas) {
      ctx.fillStyle = tingir(SALA_APAGADA.map((v, i) => v + (SALA_ACESA[i] - v) * s.luz), noite);
      ctx.fillRect(s.px, s.py, s.pw, s.ph);
    }
    ctx.globalCompositeOperation = "lighter";   // o calor da lâmpada no meio das salas acesas
    for (const s of todas) if (s.luz > 0.05) brilho(s.px + s.pw / 2, s.py + s.ph * 0.55, Math.max(s.pw, s.ph) * 0.6, `rgba(60,40,14,${0.38 * noite * s.luz})`);
    ctx.globalCompositeOperation = "source-over";
  }
  for (const s of todas) { // de dia, a sala sem ninguém fica só um pouco na penumbra
    const escuroSala = (1 - s.luz) * 0.3 * (1 - noite);
    if (escuroSala > 0.01) { ctx.fillStyle = `rgba(6,8,26,${escuroSala})`; ctx.fillRect(s.px, s.py, s.pw, s.ph); }
  }
  if (noite > 0.05) { // luminárias, monitores e telas brilham, cada um na própria peça e só com a sala acesa
    ctx.globalCompositeOperation = "lighter";
    for (const o of predio.objetos) {
      if (LUZ_DA_PECA[o.nome]) { // luminária de chão: acende com a sala (ou no toque, o.aceso)
        const sala = o.sala || (o.sala = salaEm({ x: o.x + o.w / 2, y: o.y + o.h }));
        const luz = o.aceso ?? (sala ? sala.luz : 1), [dx, dy] = LUZ_DA_PECA[o.nome];
        if (luz > 0.05) brilho(o.espelho ? o.x + o.w - dx : o.x + dx, o.y + dy, 34, `rgba(255,200,120,${0.35 * noite * luz})`);
      } else if (o.tipo === "mesa") {
        const tela = telaDaMesa(o.mesa), cor = { codigo: "110,170,255", descanso: "150,120,255", aprovacao: Mapa.rgb(Mapa.cor("ambar")), pergunta: Mapa.rgb(Mapa.cor("azul")) }[tela];
        const luz = o.mesa.sala ? o.mesa.sala.luz : 1;   // o protetor de tela e o abajur não ficam acesos numa sala vazia
        if (cor) brilho(o.mesa.x, o.mesa.topo - 3, 20, `rgba(${cor},${(cor === "150,120,255" ? 0.12 * luz : 0.18) * noite})`);
        if (o.mesa.abajur && !o.mesa.horaExtra && luz > 0.05 && (o.mesa.abajurAceso ?? tela !== "apagada")) brilho(Mapa.lampadaX(o.mesa) + 2.5, o.mesa.topo + 1, 16, `rgba(255,210,130,${0.4 * noite * luz})`);
      } else if (/arcade|rack_tv|estacao_gamer|aquario|neon|tv_parede/.test(o.nome || "")) {
        const sala = o.sala || (o.sala = salaEm({ x: o.x + o.w / 2, y: o.y + o.h })), luz = sala ? sala.luz : 1;
        if (luz > 0.05) brilho(o.x + o.w / 2, o.y + o.h / 3, 26, `rgba(140,110,255,${0.22 * noite * luz})`);
      } else if (/geladeira_bebidas|^vendas2?$|cafeteira|microondas/.test(o.nome || "")) {   // máquina e cozinha: luz fria de vitrine
        const sala = o.sala || (o.sala = salaEm({ x: o.x + o.w / 2, y: o.y + o.h })), luz = sala ? Math.max(sala.luz, 0.5) : 1;
        brilho(o.x + o.w / 2, o.y + o.h / 2, 22, `rgba(150,220,255,${0.24 * noite * luz})`);
      }
    }
    for (const l of [...(predio.luzesTeto || []), ...(predio.luzesTeto2 || [])]) { // luminárias de teto dos corredores: a lâmpada, o halo nela e a luz no chão
      if (window.Zeladoria && Zeladoria.lampadaApagada(l, menosMovimento.matches ? 0 : performance.now())) continue;   // a quebrada pisca (zeladoria.js)
      brilho(l.x + 0.5, l.y + 4, 9, `rgba(255,230,170,${0.5 * noite})`);
      brilho(l.x + 0.5, l.y + 16, 30, `rgba(255,214,150,${0.3 * noite})`);
      ctx.fillStyle = `rgba(255,236,180,${0.9 * noite})`; ctx.fillRect(l.x - 2, l.y + 3, 5, 1);
    }
    ctx.globalCompositeOperation = "source-over";
    // a luminária da mesa de quem trabalha à noite (ou na hora extra, já escuro): luz firme, sem pulsar
    ctx.globalCompositeOperation = "lighter";
    for (const o of predio.objetos) if (o.tipo === "mesa" && o.mesa.horaExtra)
      brilho(Mapa.lampadaX(o.mesa) + 2.5, o.mesa.topo + 1, 24, `rgba(255,200,120,${noite * 0.26})`);
    ctx.globalCompositeOperation = "source-over";
  }
}

// aprovação pendente: a sala de quem espera a sua aprovação pisca em âmbar (700 ms acesa, 700 ms apagada), em cima da luz
// do dia ou da noite. Com menos movimento, fica acesa sem piscar
function desenharAlertaDasSalas(t) {
  if (t && Math.floor(t / 700) % 2) return;
  const salas = new Set();
  for (const b of mundo.bonecos.values())
    if (b.trabalho && estadoDe(b.trabalho.status).classe === "aprovacao" && b.lugar && b.lugar.tipo === "mesa" && b.lugar.mesa.sala) salas.add(b.lugar.mesa.sala);
  if (!salas.size) return;
  ctx.fillStyle = `rgba(${Mapa.rgb(Mapa.cor("ambar"))},.1)`;
  for (const s of salas) { ctx.fillRect(s.px, s.py, s.pw, s.ph); ctx.fillRect(s.px, s.py, s.pw, 2); }   // a sala tingida e um filete forte no alto
}

// número de 0 a 1 fixo para (dia, i): o mesmo em toda carga do dia, sem Math.random
function sorteioDoDia(dia, i) {
  let h = Math.imul(dia ^ 0x9e3779b9, 2654435761) ^ Math.imul(i + 1, 40503);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
// O que está aceso dentro vaza para as janelas e para a fachada. Só o agregado de cada sala (s.luz, calculado em
// desenharLuzes pelo trabalho real) atravessa a parede: nome, tarefa ou qualquer dado de gente fica dentro do app.
function desenharLuzesDasSalas(ceu) {
  const noite = ceu.escuro, aberto = !Expediente.fora(ceu.h), todas = [...predio.salas, ...predio.baixo];
  const media = todas.length ? todas.reduce((t, s) => t + (s.luz || 0), 0) / todas.length : 0;
  const f = predio.fachada;
  // mapa.js já pré-calculou a coluna de cada janela (salas de cima, comuns e blocos extras): a média da coluna
  // atravessa a parede sem identificar ninguém; coluna sem sala (entrada/corredor) usa a média geral
  const luzDaFachada = (i) => {
    const naColuna = f && f.colunas && f.colunas[i];
    const lista = naColuna && naColuna.length ? naColuna : todas;
    return lista.length ? lista.reduce((t, s) => t + (s.luz || 0), 0) / lista.length : media;
  };
  if (f) {
    ctx.save();
    const dia = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);   // o dia local: troca à meia-noite, não às 21h
    for (let i = 0; i < f.janelas.length; i++) {
      const j = f.janelas[i];
      const acesa = noite > 0.35 && sorteioDoDia(dia, i) < 0.7;
      const forca = luzDaFachada(i) * (0.12 + 0.24 * noite) * (aberto ? 1 : 0.55);
      if (!acesa && forca < 0.012) continue;
      // Só o vidro recebe a luz. Os montantes da vitrine e os objetos continuam legíveis.
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(255,176,70,${Math.max(forca, acesa ? 0.44 * noite : 0)})`;
      for (const dx of [2, 8, 15]) {
        ctx.fillRect(j.x + dx, j.y + 1, dx === 2 ? 4 : 5, 3);
        ctx.fillRect(j.x + dx, j.y + 6, dx === 2 ? 4 : 5, 15);
      }
      if (acesa) {
        ctx.fillStyle = `rgba(255,220,120,${0.62 * noite})`;
        for (const dx of [2, 15]) ctx.fillRect(j.x + dx, j.y + 9, 4, 1);
        ctx.fillStyle = `rgba(255,186,100,${0.21 * noite})`;
        ctx.fillRect(j.x, f.porta.y + 3, j.w, 2);
        ctx.fillRect(j.x + 3, f.porta.y + 5, j.w - 6, 2);
      }
    }
    const { x, y } = f.porta;
    ctx.globalCompositeOperation = "source-over";
    Mapa.letreiro(ctx, x, y - 28, aberto ? "#fff2bd" : "#e9b478");
    if (noite > 0.1) {
      ctx.globalCompositeOperation = "lighter";
      // Luz de balizamento da marquise mesmo depois do expediente.
      brilho(x, y - 35, 13, `rgba(255,162,65,${0.32 * noite})`);
      ctx.fillStyle = `rgba(255,181,84,${0.8 * noite})`;
      for (const lado of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(x + (lado > 0 ? 9 : -30 + i * 5), y - 32 - i * 3, 21 - i * 5, 1);
        }
        ctx.fillRect(x + 18 * lado, y - 19, 1, 5);
        brilho(x + 18 * lado, y - 16, 10, `rgba(255,170,74,${0.24 * noite})`);
      }
      ctx.fillStyle = `rgba(255,170,82,${noite * (aberto ? 0.38 : 0.19)})`;
      for (const dx of [-10, 1]) ctx.fillRect(x + dx, y - 18, 9, 17);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = `rgba(255,184,94,${noite * (0.24 - k * 0.05)})`;
        ctx.fillRect(x - 12 - k * 2, y + 2 + k * 3, 24 + k * 4, 3);
      }
    }
    if (aberto) { // arandelas do expediente, no mesmo ritmo dos postes
      ctx.globalCompositeOperation = "lighter";
      for (const a of f.arandelas) { brilho(a.x, a.y + 5, 12, `rgba(255,214,140,${0.14 + 0.16 * noite})`); ctx.fillStyle = `rgba(255,240,190,${0.65 + 0.25 * noite})`; ctx.fillRect(a.x - 1, a.y + 3, 3, 5); }
    }
    ctx.restore();
  }
  ctx.save();   // janelas internas: o vidro ganha o calor da sala, de dia quase nada e de noite como as lâmpadas
  for (const j of predio.janelas) {
    const s = salaEm({ x: j.x + j.w / 2, y: j.y + j.h / 2 }); if (!s) continue;
    const forca = Math.max((s.luz || 0) * (0.05 + 0.22 * noite), j.cozinha && aberto ? 0.18 : 0);
    if (j.cozinha && aberto && noite < 0.75) {
      brilho(j.x + j.w / 2, j.y + j.h - 2, 25, `rgba(255,218,150,${0.22 * (1 - noite)})`);
    }
    if (forca >= 0.012) { ctx.fillStyle = `rgba(255,226,170,${forca})`; ctx.fillRect(j.x + 1, j.y + 1, j.w - 2, j.h - 2); }
  }
  ctx.restore();
}

// Marcas funcionais pequenas, desenhadas por cima do prédio: a recepção ganha a placa do elevador no trecho livre da
// parede do alto, entre o logo [110..146] e o relógio [179..194] (x = 156 no tema padrão). A preferência é o vão depois
// do logo; se a config mudar a largura ou os quadros, procura o vão livre mais perto comparando o retângulo inteiro.
// São só composição (sem colisão, sem editor) e reusam as cores do mapa; não inventam tarefa nem dado.
function desenharMarcasDeSala(ceu) {
  const s = predio.salas.find(r => r.tipo === "recepcao"); if (!s) return;
  const w = 14, h = 12, y = s.py + 6, preferido = Math.round(s.px + s.pw - 52);
  const sobre = (r, o) => o && r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y;
  const ocupados = [...(predio.quadros || []), ...(predio.janelas || []), ...(predio.animados || []).filter(a => a.parede), s.placaLogo];
  const livre = x => x >= s.px + 4 && x + w <= s.px + s.pw - 4 && !ocupados.some(o => sobre({ x, y, w, h }, o));
  let x = preferido;
  if (!livre(x)) {   // o tema ou a marca mudou: o vão livre mais próximo do preferido, sem cobrir logo, janela ou relógio
    const achado = [0, -8, 8, -16, 16, -24, 24, -32, 32, -40, 40].map(d => preferido + d).find(livre);
    if (achado !== undefined) x = achado;
  }
  const aberto = !Expediente.fora(ceu.h);
  ctx.fillStyle = "#1b1a26"; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "#3a3f4c"; ctx.fillRect(x, y, w, h); ctx.fillStyle = "#565d6e"; ctx.fillRect(x, y, w, 1);
  ctx.fillStyle = "#cfd6e4"; // setas de subir e descer
  for (const [dy, dir] of [[3, -1], [8, 1]]) for (let k = 0; k < 3; k++) ctx.fillRect(x + 3 + (dir < 0 ? k : 2 - k), y + dy + k, 7 - 2 * k, 1);
  ctx.fillStyle = aberto ? "#6ee7a0" : "#f5c518"; ctx.fillRect(x + w - 4, y + h - 4, 2, 2);   // o andar em serviço
}

// onde fica a lâmpada em cada luminária solta (x, y a partir do canto do sprite; espelhada, o x vira)
const LUZ_DA_PECA = { luminaria: [6, 3], luminaria_chao: [12, 15], ring_light: [8, 7], luminaria_arco: [20, 10] };

// Luz em 3 degraus duros, sem gradiente liso: um disco de pixel com 1/3, 2/3 e a força toda no miolo, feito uma vez por
// raio e cor. O disco soma mais luz que o gradiente antigo (que caía até zero), então a força entra a 70%.
const DISCOS_DE_LUZ = new Map();
function discoDeLuz(R, rgb) {
  const chave = R + "|" + rgb;
  let c = DISCOS_DE_LUZ.get(chave);
  if (c) return c;
  c = document.createElement("canvas"); c.width = c.height = R * 2;
  const g = c.getContext("2d"), img = g.createImageData(R * 2, R * 2), [cr, cg, cb] = rgb.split(",").map(Number);
  for (let y = 0; y < R * 2; y++) for (let x = 0; x < R * 2; x++) {
    const d = Math.hypot(x + 0.5 - R, y + 0.5 - R) / R, nivel = d < 1 / 3 ? 1 : d < 2 / 3 ? 2 / 3 : d < 1 ? 1 / 3 : 0;
    const i = (y * R * 2 + x) * 4; img.data[i] = cr; img.data[i + 1] = cg; img.data[i + 2] = cb; img.data[i + 3] = Math.round(nivel * 255);
  }
  g.putImageData(img, 0, 0);
  DISCOS_DE_LUZ.set(chave, c);
  return c;
}
function brilho(x, y, r, cor) {
  const i = cor.lastIndexOf(","), a = parseFloat(cor.slice(i + 1)) * 0.7, R = Math.max(1, Math.round(r));
  if (!(a > 0.004)) return;
  const antes = ctx.globalAlpha;
  ctx.globalAlpha = Math.min(1, antes * a);
  ctx.drawImage(discoDeLuz(R, cor.slice(cor.indexOf("(") + 1, i).replace(/\s/g, "")), Math.round(x) - R, Math.round(y) - R);
  ctx.globalAlpha = antes;
}

// retângulo do mundo que aparece na tela agora (rótulos e balões ficam dentro dele)
function vistaDistante() { return cam.k / dpr < 0.7; }
function vistaMundo() { const mw = tela.width / (2 * cam.k), mh = tela.height / (2 * cam.k); return { l: cam.x - mw, r: cam.x + mw, t: cam.y - mh, b: cam.y + mh }; }
function tamMundo(mult) { return Math.max((11 * dpr) / cam.k, mult); }
function fonte(peso, mult) { return `${peso} ${tamMundo(mult)}px Figtree, system-ui, sans-serif`; }

// O nome sobre o boneco. Na vista geral (zoom abaixo de 2x) só o boneco e o selo "!"/"?" de quem espera você; de 2x
// para cima, o nome curto ("Maestro · Opus High · Claude Code" → "Maestro"; o completo fica no cartão). Nome nunca
// encavala: sem lugar, some (o selo fica). Corpo fora da tela: nada, e quem espera você vira uma setinha na borda
// a caixa do boneco em volta do pé (x, y), em pixels do mundo, para as cantoneiras de quem espera você: o quadro 22x22
// do avatar (gente e bichinhos) e o 14x18 dos terminalzinhos e tucaninhos (Sprites.terminal), com 1 px de folga
const CAIXA_BONECO = [-10, -22, 10, 1], CAIXA_TERMINAL = [-8, -20, 9, 1];
const nomeCurto = n => String(n || "").split(" · ")[0];
function desenharEtiqueta(b, t, ocupadas) {
  const S = escala, topo = (b.y - Avatar.TAM - 1) * S, v = vistaMundo(), bx0 = b.x * S;
  const est = b.trabalho && estadoDe(b.trabalho.status), espera = !!(est && est.balao);
  b.etq = null; b.selo = null;
  const tam = Math.max(5, 12 * dpr / cam.k);
  ctx.font = `${tam}px Pixeloid, Figtree, sans-serif`;
  if (bx0 < v.l || bx0 > v.r || b.y * S < v.t || topo > v.b) { if (espera) setaNaBorda(b, est, v, tam, t, ocupadas); return; }
  const sel = selecionado === b.id, comNome = sel || cam.k / dpr >= 2;
  const px = comNome && b.status && Mapa.iconeStatus(b.status) ? Math.max(1, Math.round(tam / 6)) : 0, iw = px ? px * 9 + tam * 0.35 : 0;   // status da pessoa (1.6): o ícone à esquerda do nome
  const nome = nomeCurto(b.nome), h = tam + 5;
  const maximo = Math.min(10 * tam, v.r - v.l - 4 - (espera ? tam * 3 : 0));
  const w = Math.min(maximo, Math.ceil(ctx.measureText(nome).width + tam + iw + 2));
  let pilula = null;
  if (comNome) {
    const x = Math.max(v.l + 1, Math.min(Math.round(bx0 - w / 2), v.r - w - 1 - (espera ? tam * 2 + 2 : 0)));
    const bate = y => ocupadas.some(r => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y);
    let y = Math.round(topo - h);
    for (let i = 0, n = tela.clientWidth < 600 ? 0 : 1; i < n && bate(y); i++) y -= h + 3;   // no celular, nada de pilha
    if (sel || !bate(y)) pilula = { x, y, w, h };
  }
  ctx.globalAlpha = combina(b) ? 1 : 0.35;
  if (sel || realce === b.id) anelDeSelecao(b, menosMovimento.matches ? 0 : t, espera);
  if (pilula) {
    const { x, y } = pilula;
    ocupadas.push(pilula); b.etq = pilula;
    const tinta = sel ? "#161422" : "#fff4dc";
    ctx.fillStyle = "#14121c";
    ctx.fillRect(x + 1, y, w - 2, h + 1); ctx.fillRect(x, y + 1, w, h - 1);
    ctx.fillStyle = sel ? "#fff4dc" : "#211f30";
    ctx.fillRect(x + 1, y + 1, w - 2, h - 1);
    ctx.fillStyle = sel ? "#fff" : "#514b63";
    ctx.fillRect(x + 2, y + 1, w - 4, 1);
    ctx.fillStyle = tinta; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(nome, Math.round(x + w / 2 + iw / 2), y + h / 2 + 1, w - iw - tam);
    if (px) Mapa.desenharStatus(ctx, b.status, Math.round(x + tam * 0.4), Math.round(y + (h - 9 * px) / 2), px);
  }
  if (espera) { // o marcador de quem espera você: na vista geral o selo fica pequeno, as cantoneiras dizem na hora quem precisa de você
    // 4 cantoneiras em pixel em volta do boneco, na camada das etiquetas (por cima da mesa, sem pousar em móvel):
    // contorno escuro de 1 px e a cor por dentro, pulso de 2 quadros (400 ms; afastam 1 px e voltam), paradas com
    // movimento reduzido. Na vista geral, o bloco ganha mais pixels do mundo (nunca menos que ~1 px de tela)
    const e = Math.min(6, Math.max(1, Math.ceil((0.9 * dpr) / (S * cam.k)))), abre = menosMovimento.matches ? 0 : Math.floor(t / 400) % 2;
    const [ex0, ey0, ex1, ey1] = b.dado ? CAIXA_TERMINAL : CAIXA_BONECO, cx = Math.round(b.x), cy = Math.round(b.y);
    if (S !== 1) { ctx.save(); ctx.scale(S, S); }
    Sprites.cantoneiras(ctx, cx + ex0 - e + 1, cy + ey0 - e + 1, cx + ex1 + e - 1, cy + ey1 + e - 1, "#14121c",
      Mapa.cor(est.classe === "aprovacao" ? "ambar" : "azul"), e, abre);
    if (S !== 1) ctx.restore();
    // selo "!" (aprovação) ou "?" (pergunta): sempre aparece; pulsa até a pessoa resolver no agentes.chat
    const r = vistaDistante() ? tam * 0.7 : tam;   // o ponto de interrogação tem a mesma área legível que a exclamação
    const bx = pilula ? pilula.x + w + r + 1 : bx0, by = pilula ? pilula.y + h / 2 : topo - r - 1;
    desenharSelo(b, est, bx, by, r, t);
    ocupadas.push({ x: bx - r * 1.3, y: by - r * 1.3, w: r * 2.6, h: r * 2.6 });   // balões não cobrem o selo
  }
  ctx.globalAlpha = 1;
}
function desenharSelo(b, est, bx, by, r, t) {
  const aprov = est.classe === "aprovacao", calmo = menosMovimento.matches;
  by -= calmo ? 0 : Math.floor(t / 400) % 2;
  const cor = Mapa.rgb(Mapa.cor(aprov ? "ambar" : "azul"));
  const e = Math.max(1, dpr / cam.k);
  const selo = (raio, tinta) => {
    ctx.fillStyle = tinta;
    ctx.fillRect(bx - raio + 2 * e, by - raio, 2 * raio - 4 * e, 2 * raio);
    ctx.fillRect(bx - raio, by - raio + 2 * e, 2 * raio, 2 * raio - 4 * e);
    ctx.fillRect(bx - raio + e, by - raio + e, 2 * raio - 2 * e, 2 * raio - 2 * e);
  };
  selo(r + e, "#14121c");
  selo(r, `rgb(${cor})`);
  ctx.fillStyle = "#fff4dc"; ctx.fillRect(bx - r + 2 * e, by - r, 2 * r - 4 * e, e);
  ctx.fillStyle = "#14121c"; ctx.font = `bold ${r * 1.3}px Pixeloid, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(est.balao, bx, by + e);
  if (b.trabalho.url) b.selo = { x: bx, y: by, r: r * 1.6 };
}
// quem espera você e está fora da tela: o selo pequeno na borda, com a ponta virada para onde ele está (tocar abre o pedido)
function setaNaBorda(b, est, v, tam, t, ocupadas) {
  const m = tam * 1.6, r = tam, ax = b.x * escala, ay = (b.y - 10) * escala;
  let x = Math.max(v.l + m, Math.min(v.r - m, ax)), y = Math.max(v.t + m, Math.min(v.b - m, ay));
  const lado = x !== ax, bate = () => ocupadas.some(o => Math.abs(o.x + o.w / 2 - x) < r * 2.4 && Math.abs(o.y + o.h / 2 - y) < r * 2.4);
  for (let i = 0; i < 8 && bate(); i++) { if (lado) y = Math.min(v.b - m, y + r * 2.6); else x = Math.min(v.r - m, x + r * 2.6); }   // uma do lado da outra, ao longo da borda
  if (bate()) return;
  ocupadas.push({ x: x - r * 1.3, y: y - r * 1.3, w: r * 2.6, h: r * 2.6 });
  const ang = Math.atan2(ay - y, ax - x);
  const cor = Mapa.rgb(Mapa.cor(est.classe === "aprovacao" ? "ambar" : "azul"));
  ctx.fillStyle = "#1b1a26"; ctx.beginPath();
  ctx.moveTo(x + Math.cos(ang) * r * 2, y + Math.sin(ang) * r * 2);
  ctx.lineTo(x + Math.cos(ang + 2.2) * r * 1.1, y + Math.sin(ang + 2.2) * r * 1.1); ctx.lineTo(x + Math.cos(ang - 2.2) * r * 1.1, y + Math.sin(ang - 2.2) * r * 1.1);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = `rgb(${cor})`; ctx.beginPath();
  ctx.moveTo(x + Math.cos(ang) * r * 1.7, y + Math.sin(ang) * r * 1.7);
  ctx.lineTo(x + Math.cos(ang + 2.3) * r * 0.9, y + Math.sin(ang + 2.3) * r * 0.9); ctx.lineTo(x + Math.cos(ang - 2.3) * r * 0.9, y + Math.sin(ang - 2.3) * r * 0.9);
  ctx.closePath(); ctx.fill();
  desenharSelo(b, est, x, y, r, t);
}

// Mural da sala (1.6): o quadro de cortiça já está no fundo (mapa.js); com aviso fixado no canal (o mural_v do
// /api/ao-vivo), três papeizinhos presos com tachinha. Parado: não anima
function desenharMural(q) {
  if (Vida.muralV(q.canal) === null) return;
  const S = escala, papel = (x, y, cor) => {
    ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fillRect((x + 1) * S, (y + 1) * S, 6 * S, 6 * S);
    ctx.fillStyle = cor; ctx.fillRect(x * S, y * S, 6 * S, 6 * S);
    ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.fillRect((x + 1) * S, (y + 3) * S, 4 * S, S * 0.6); ctx.fillRect((x + 1) * S, (y + 4.6) * S, 3 * S, S * 0.6);
    ctx.fillStyle = "#c81e1e"; ctx.fillRect((x + 2.5) * S, y * S, S, S);
  };
  papel(q.x + 3, q.y + 3, "#fde68a"); papel(q.x + 10, q.y + 5, "#fbcfe8"); papel(q.x + 16, q.y + 3, "#bfdbfe");
}

// Mão levantada de quem espera aprovação: braço na cor do agente, acenando (parado com menos movimento)
function maoLevantada(b, x, y, t) {
  const pal = Avatar.CORES[b.ap.color] || Avatar.CORES.graphite;
  const aceno = menosMovimento.matches ? 0 : Math.floor(t / 280) % 2;
  const ax = x + 17 + aceno, ay = y + 2;
  ctx.fillStyle = pal.contorno; ctx.fillRect(ax, ay, 5, 5); ctx.fillRect(ax + 1 - aceno, ay + 4, 3, 7);
  ctx.fillStyle = pal.base; ctx.fillRect(ax + 1, ay + 1, 3, 3); ctx.fillRect(ax + 2 - aceno, ay + 4, 1, 6);
  ctx.fillStyle = pal.claro; ctx.fillRect(ax + 1, ay + 1, 1, 1);
}

// Balão de fala acima do nome de quem fala. Nunca cobre nome, selo nem outro balão: tenta à direita,
// à esquerda e no meio; se não couber, sobe uma linha e tenta de novo.
function desenharBalao(b, ocupadas) {
  ctx.font = fonte(600, 4.4);
  const tam = tamMundo(4.4);
  const w = Math.min(ctx.measureText(b.fala).width + tam * 1.2, tam * 22), h = tam * 1.9, rabo = 4;
  const cx = b.x + 4, topoNome = b.etq ? b.etq.y : b.y - Avatar.TAM - 3 - tam - 4;
  const bate = r => ocupadas.some(o => r.x < o.x + o.w + 2 && r.x + r.w + 2 > o.x && r.y < o.y + o.h + 2 && r.y + r.h + 2 > o.y);
  const v = vistaMundo(), prende = x => Math.min(Math.max(v.l + 2, x), v.r - w - 2);
  let pos = null;
  for (let nivel = 0; nivel < 6 && !pos; nivel++) {
    const y = topoNome - rabo - 1 - h - nivel * (h + 3);
    for (const x of [cx - 4, cx - w + 6, cx - w / 2].map(prende)) { const r = { x, y, w, h, nivel }; if (!bate(r)) { pos = r; break; } }
  }
  pos = pos || { x: prende(cx - 4), y: topoNome - rabo - 1 - h, w, h };
  ocupadas.push(pos);
  const { x, y } = pos, ponta = Math.min(Math.max(cx, x + 4), x + w - 6);
  ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#1b1b22"; ctx.lineWidth = Math.max(0.6, (1.5 * dpr) / cam.k);
  arred(x, y, w, h, h / 3); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ponta - 1, y + h - 0.5); ctx.lineTo(ponta + 3, y + h + rabo); ctx.lineTo(ponta + 5, y + h - 0.5); ctx.closePath(); ctx.fill();
  if (pos.nivel) { // subiu para não cobrir ninguém: um fio liga o balão ao nome de quem fala
    ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(ponta + 3, y + h + rabo); ctx.lineTo(cx, topoNome); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = "#18181b"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(b.fala, x + tam * 0.6, y + h / 2 + 1, w - tam * 1.2);
}

// Ícones 8x8 das placas, cor e ícone da sala e a placa em pixel: moram no mapa.js (o Modo construção usa a mesma placa)
const { ICONES, corDaSala, iconeDaSala, clarear } = Mapa;
// O emblema do time/projeto também vem do mapa.js (a mesma peça na placa, na lista e no resumo)
const { pintarEmblema, temIdentidade } = Mapa;

// Placa da sala em pixel art presa na parede, junto da porta (moldura, parafusos, ícone, nome) + quem está na mesa.
// Tamanho fixo no mundo: cresce e diminui com o zoom como o resto do prédio; o mapa.js já reservou o espaço.
function desenharPlaca(s) {
  const p = s.placa, c = ctx; if (!p) return;
  const px = (x, y, w, h, cor) => { c.fillStyle = cor; c.fillRect(x, y, w, h); };
  const h = Mapa.PLACA_H, contador = s.mesas && s.mesas.length && !s.projeto;
  const w = Math.max(30, Math.min(p.w, p.max - (contador ? p.total - p.w : 0))), x = p.x, y = p.y;
  s.placaRet = { x, y, w, h };
  Mapa.pintarPlaca(c, s, x, y, w);
  if (contador && cam.k / dpr >= 1) {                         // quem está na mesa, colado na placa (só quando dá para ler)
    const na = [...mundo.bonecos.values()].filter(b => b.lugar && b.lugar.tipo === "mesa" && b.lugar.mesa.sala === s && b.trabalho).length;
    const etq = `${na}/${s.mesas.filter(m => m.handle).length}`, lw = Math.ceil(c.measureText(etq).width) + 6;
    px(x + w + 2, y + 2, lw + 2, h - 4, "#1b1a26");
    px(x + w + 3, y + 3, lw, h - 6, na ? "#163a24" : "#26262b");
    c.fillStyle = na ? "#6ee7a0" : "#a1a1aa"; c.fillText(etq, x + w + 6, y + h / 2 + 1);
  }
}

// Faixa com o nome de um bloco do prédio (mapa.js: predio.rotulos), na parede grossa acima dele: "PROJETOS"
function desenharRotulo(r) {
  const c = ctx; c.font = Mapa.PLACA_FONTE; c.textBaseline = "middle"; c.textAlign = "left";
  const w = Math.ceil(c.measureText(r.texto).width) + 10, h = 10;
  c.fillStyle = "#1b1a26"; c.fillRect(r.x - 1, r.y - 1, w + 2, h + 2);
  c.fillStyle = "#33303f"; c.fillRect(r.x, r.y, w, h);
  c.fillStyle = "#f2ead8"; c.fillText(r.texto, r.x + 5, r.y + h / 2 + 1);
}

function arred(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- painel e telas -----------------------------------------------------------
function tempoDesde(iso) {
  const desde = Date.parse(iso);
  if (!Number.isFinite(desde)) return "";
  const s = Math.max(0, (Date.now() - desde) / 1000);
  if (s < 60) return "agora"; if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`; return `há ${Math.floor(s / 86400)} d`;
}
const FMT_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const horaDe = iso => (iso ? FMT_HORA.format(new Date(iso)) : "");
// desde quando a tarefa está no estado atual (o servidor manda "desde"; sem ele, vale o início)
const desdeDe = t => t.desde || t.inicio;
function tempoNoEstado(t) {
  const d = tempoDesde(desdeDe(t)), espera = /^waiting_/.test(t.status);
  return d === "agora" ? (espera ? "esperando agora" : "começou agora") : `${espera ? "esperando" : "rodando"} ${d}`;
}

function mini(ap) {
  const cv = document.createElement("canvas"); cv.width = 44; cv.height = 44; cv.className = "mini";
  const c = cv.getContext("2d"); c.imageSmoothingEnabled = false; c.drawImage(Avatar.desenhar(ap), 0, 0, 44, 44);
  cv.setAttribute("aria-hidden", "true");
  return cv;
}

function textoSe(e, txt) { if (e.textContent !== txt) e.textContent = txt; }   // só escreve quando muda
function elem(tag, classe, texto) { const e = document.createElement(tag); if (classe) e.className = classe; if (texto != null) e.textContent = texto; return e; }

// Ícones da interface em pixel art: os mesmos desenhos 8x8 das placas, como SVG nítido
function iconeSvg(nome) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 8 8"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  (ICONES[nome] || ICONES.estrela).forEach((linha, y) => [...linha].forEach((ch, x) => {
    if (ch === ".") return;
    const r = document.createElementNS(ns, "rect");
    r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", 1); r.setAttribute("height", 1); r.setAttribute("fill", "currentColor");
    if (ch === "+") r.setAttribute("fill-opacity", ".5");
    svg.append(r);
  }));
  return svg;
}
function pintarIcones(raiz) { for (const e of raiz.querySelectorAll("[data-icone]")) if (!e.firstChild) e.append(iconeSvg(e.dataset.icone)); }
Object.assign(ICONES, {
  predio:   ["..####..", ".#+##+#.", ".######.", ".#+##+#.", ".######.", ".#+##+#.", ".##..##.", "########"],
  balao:    [".######.", "########", "##+##+##", "########", "########", ".######.", "..##....", ".#......"],
  ajuda:    ["..####..", ".##..##.", ".....##.", "....##..", "...##...", "...##...", "........", "...##..."],
  lupa:     ["..###...", ".#...#..", "#.....#.", "#.....#.", ".#...#..", "..####..", ".....##.", "......##"],
  expandir: ["###..###", "#......#", "#......#", "........", "........", "#......#", "#......#", "###..###"],
  recolher: ["#......#", ".##..##.", ".##..##.", "........", "........", ".##..##.", ".##..##.", "#......#"],
  alvo:     ["...##...", "..####..", ".##..##.", "###..###", "###..###", ".##..##.", "..####..", "...##..."],
  encaixar: ["##....##", "#......#", "..####..", "..#++#..", "..#++#..", "..####..", "#......#", "##....##"],
  copiar:   ["..#####.", "..#...#.", "###...#.", "#.#...#.", "#.#####.", "#...#...", "#####...", "........"],
  tv:       [".#...#..", "..#.#...", "########", "#++++++#", "#++++++#", "#++++++#", "########", ".#....#."],
  filme:    ["########", "#.#..#.#", "########", "#++++++#", "#++++++#", "########", "#.#..#.#", "########"],
});

// Onde está e o que faz cada agente (o mapa e o painel usam a mesma resposta)
function situacao(b) {
  if (b.trabalho) return estadoDe(b.trabalho.status).filtro;
  if ((b.lugar && b.lugar.tipo === "fora") || (b.destino && b.destino.tipo === "fora")) return "fora";
  return "livres";
}
function classeDe(b) { const sit = situacao(b); return sit === "trab" || sit === "esp" ? estadoDe(b.trabalho.status).classe : sit === "fora" ? "fora" : "livre"; }
function textoEstado(b) { return b.trabalho ? estadoDe(b.trabalho.status).texto : situacao(b) === "fora" ? "Fora" : "Livre"; }
function ondeEsta(b) {
  if (situacao(b) === "fora") return b.rota.length ? "Indo para casa" : "Foi para casa";
  if (b.rota.length) return "Andando pelo escritório";
  if (b.lugar && b.lugar.tipo === "mesa") return `Na mesa, sala ${b.lugar.mesa.sala.nome}`;
  if (b.lugar && b.lugar.vaga) return b.lugar.vaga.sala.nome;
  return "No escritório";
}
const boneco = id => (mundo ? mundo.bonecos.get(id) : null);
const porHandle = h => (mundo ? [...mundo.bonecos.values()].find(b => b.handle === h) : null);
function salaDoAgente(handle) { const s = predio && predio.salas.find(q => (q.handles || []).includes(handle)); return s ? s.nome : ""; }

// ---------- o que o escritório está fazendo: carregando, sem leitura ou de pé ----------
// "Nenhum agente nesta organização ainda" é só quando a leitura chegou e o time está vazio: enquanto a leitura não
// vem (carregando) ou quando ela falhou, o texto diz o que está acontecendo — um escritório vazio é outra coisa.
const TEXTO_LEITURA = {
  carregando: { titulo: "Conectando ao escritório…", vazio: "Conectando ao escritório…" },
  sem_conexao: { titulo: "Nenhum agente no mapa ainda.", vazio: "Os agentes aparecem aqui quando uma fonte estiver conectada." },
  recusada: { titulo: "O agentes.chat recusou a leitura.", vazio: "Os agentes aparecem aqui quando uma fonte estiver conectada." },
  conferindo: { titulo: "Conferindo o workspace do agentes.chat…", vazio: "Os agentes aparecem quando a conferência do workspace terminar." },
  outra_org: { titulo: "Este andar está ligado a outro workspace do agentes.chat.", vazio: "Reconecte a conta deste andar para ver os agentes." },
  pausa: { titulo: "O agentes.chat pediu uma pausa. Tentando de novo em instantes.", vazio: "Sem leitura nova do agentes.chat enquanto a pausa durar." },
  falha: { titulo: "O escritório não respondeu agora. Tentando de novo a cada 10 s.", vazio: "Sem leitura nova do escritório por enquanto." },
};
function estadoDaLeitura() {
  if (falhou) return "falha";
  if (!estado) return "carregando";
  const c = typeof estado.conexao === "string" ? estado.conexao : "";
  if (c === "carregando") return "carregando";
  if ((c === "sem_conexao" || c === "recusada") && ponteAtiva()) return "pronto";   // a ponte é a fonte: o escritório está de pé
  if (c === "sem_conexao" || c === "recusada" || c === "conferindo" || c === "outra_org") return c;
  if ((c === "pausa" || c === "falha") && !estado.atualizado) return c;   // sem leitura anterior, não há "nenhum agente"
  return "pronto";   // "pausa" e "falha" com a última leitura: o escritório continua de pé
}

// ---------- chips de estado (contam e filtram) ----------------------------------------
function atualizarEstados() {
  const n = { todos: 0, trab: 0, esp: 0, livres: 0, fora: 0 };
  if (mundo) {
    for (const b of mundo.bonecos.values()) { n.todos++; n[situacao(b)]++; }
    for (const d of terminaisDaPonte()) { n.todos++; n[situacaoTerminal(d)]++; }   // os terminais deste computador também
  }
  for (const b of document.querySelectorAll("#estados [data-filtro]")) {
    const k = b.dataset.filtro, alvo = b.querySelector("[data-n]");
    if (alvo.textContent !== String(n[k])) alvo.textContent = n[k];
    b.classList.toggle("zero", !n[k] && k !== "todos");
  }
  // no celular o resumo não repete "esperando você": o atalho da recepção e o sino do topo já mostram essa pendência.
  const estreita = innerWidth <= 760;
  const partes = [[n.esp, "esperando você", "esperando você"], [n.trab, "trabalhando", "trabalhando"], [n.livres, "livre", "livres"], [n.fora, "fora", "fora"]]
    .filter(([q], i) => (q || i < 3) && !(estreita && i === 0)).map(([q, um, varios]) => `${q} ${q === 1 ? um : varios}`);
  const sit = estadoDaLeitura(), txt = TEXTO_LEITURA[sit];
  const resumo = config && Andar.perfil(config).noSaguao ? "Saguão do prédio" : n.todos ? partes.join(" · ") : txt ? txt.titulo : "Nenhum agente nesta organização ainda";
  const r = $("resumo-esc");
  if (r.textContent !== resumo) r.textContent = resumo;
  if (r.dataset.estado !== sit) r.dataset.estado = sit;
  atualizarFiltroAtual();
}
function filtrar(qual) {
  filtro = qual;
  document.querySelectorAll("[data-filtro]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.filtro === filtro)));
  atualizarFiltroAtual();
  if (estado) desenharPainel();
}
for (const b of document.querySelectorAll("[data-filtro]")) b.addEventListener("click", () => filtrar(filtro === b.dataset.filtro && filtro !== "todos" ? "todos" : b.dataset.filtro));   // clicar de novo desliga o filtro

// No celular os filtros viram um disclosure compacto: a barra mostra o filtro ativo e o painel abre só quando a pessoa
// quer. Os mesmos botões de #estados são usados, sem duplicar nada; no computador o botão some e a barra fica sempre à vista.
const filtrosEstreitos = () => innerWidth <= 760;
let filtrosAbertos = false, filtrosModo = null;
const NOME_FILTRO = { todos: "Todos", trab: "Trabalhando", esp: "Esperando você", livres: "Livres", fora: "Fora" };
function atualizarFiltroAtual() {
  const atual = $("filtros-atual"), b = $("filtros-abrir");
  if (!atual || !b) return null;
  const botao = document.querySelector(`#estados [data-filtro="${filtro}"]`);
  const n = botao && botao.querySelector(".n") ? botao.querySelector(".n").textContent : "";
  const nome = NOME_FILTRO[filtro] || NOME_FILTRO.todos;
  atual.textContent = n ? `${nome} · ${n}` : nome;
  b.setAttribute("aria-label", `${filtrosAbertos ? "Ocultar" : "Mostrar"} filtros. Filtro ativo: ${nome}${n ? ` (${n})` : ""}`);
  return nome;
}
function sincronizarFiltros() {
  const b = $("filtros-abrir"), e = $("estados");
  if (!b || !e) return;
  const estreito = filtrosEstreitos(), cruzou = filtrosModo !== null && filtrosModo !== estreito;
  filtrosModo = estreito;   // a preferência do disclosure sobrevive à rotação; só o breakpoint a redefine
  b.hidden = !estreito;
  e.hidden = estreito && !filtrosAbertos;
  b.setAttribute("aria-expanded", String(estreito ? filtrosAbertos : true));
  atualizarFiltroAtual();
  if (cruzou) atualizarEstados();   // o resumo compacto depende da largura: refaz só ao cruzar o breakpoint
}
$("filtros-abrir").addEventListener("click", () => { filtrosAbertos = !filtrosAbertos; sincronizarFiltros(); });

// ---------- painel: esperando você, agentes e pedidos ---------------------------------
function desenharPainel() {
  if (!mundo) return;
  atualizarSalas();
  const sit = estadoDaLeitura(), txt = TEXTO_LEITURA[sit], carregando = sit === "carregando" ? " carregando" : "";
  const ags = estado.agentes || [], trs = estado.trabalhos || [];
  const nomeDe = id => (ags.find(a => a.id === id) || {}).nome || "Agente";
  const handleDe = id => (ags.find(a => a.id === id) || {}).handle;
  const esperandoFonte = trs.filter(t => /^waiting_/.test(t.status));
  const termPonte = terminaisDaPonte();
  const espTFonte = termPonte.filter(d => situacaoTerminal(d) === "esp"), trabT = termPonte.filter(d => situacaoTerminal(d) === "trab");
  // a deduplicação roda nos arrays já filtrados: o widget, as Aprovações e o atalho contam exatamente a mesma fila
  const pend = window.Recepcao ? Recepcao.pendentes(esperandoFonte, espTFonte)
    : { agentes: esperandoFonte, terminais: espTFonte, total: esperandoFonte.length + espTFonte.length };
  const esperando = [...pend.agentes].sort((a, b) => Date.parse(desdeDe(a)) - Date.parse(desdeDe(b))), espT = pend.terminais;
  const aprov = esperando.filter(t => t.status === "waiting_approval").length, perg = esperando.length - aprov;
  // sino da barra do celular: contador âmbar e o resumo no nome acessível
  const resumo = !esperando.length ? "" : aprov && perg ? `${esperando.length} esperando você` : aprov ? `${aprov} ${aprov === 1 ? "aprovação pendente" : "aprovações pendentes"}` : `${perg} ${perg === 1 ? "pergunta para você" : "perguntas para você"}`;
  $("pendencias-n").hidden = !esperando.length; $("pendencias-n").textContent = esperando.length;
  $("pendencias").setAttribute("aria-label", resumo ? `Aprovações: ${resumo}` : "Aprovações");
  $("nav-aprovacoes").hidden = !esperando.length; $("nav-aprovacoes").textContent = esperando.length;
  $("nav-aprovacoes").setAttribute("aria-label", resumo);
  // "Esperando você" no escritório: cartões de uma linha (2 no máximo a partir do 3º pedido, para o mapa
  // ficar na primeira dobra); a tela Aprovações mostra todos, completos
  // widgets embaixo do mapa: até 3 pedidos (a tela Aprovações mostra todos) e quem está trabalhando agora
  // os terminais da ponte local entram depois dos agentes (responder é no próprio terminal)
  atualizarRecepcao(pend.agentes, espT, sit);
  $("avisos").replaceChildren(...[...esperando.slice(0, 3).map(t => cartaoPedido(t, nomeDe(t.agente_id), handleDe(t.agente_id), true)),
    ...espT.slice(0, 3).map(d => linhaTerminal(d, true))].slice(0, 3));
  if (!esperando.length && !espT.length) $("avisos").append(elem("p", "widget-vazio" + carregando, txt ? txt.vazio : "Nada esperando você agora."));
  $("ver-pedidos").textContent = esperando.length > 3 ? `Ver todos (${esperando.length})` : "Ver todos";
  $("esperando-n").textContent = esperando.length + espT.length || "";
  const rodando = trs.filter(t => !/^waiting_/.test(t.status)).sort((a, b) => Date.parse(desdeDe(a)) - Date.parse(desdeDe(b)));
  const nTrab = rodando.length + trabT.length;
  $("trabalhando-lista").replaceChildren(...[...rodando.slice(0, 4).map(t => linhaTrabalho(t, nomeDe(t.agente_id), handleDe(t.agente_id))),
    ...trabT.slice(0, 4).map(d => linhaTerminal(d, false))].slice(0, 4));
  if (nTrab > 4) { const mais = elem("button", "widget-mais link-bt", `Mais ${nTrab - 4} trabalhando: mostrar no mapa`); mais.type = "button"; mais.addEventListener("click", () => filtrar("trab")); $("trabalhando-lista").append(mais); }
  if (!nTrab) $("trabalhando-lista").append(elem("p", "widget-vazio" + carregando, txt ? txt.vazio : "Ninguém trabalhando agora."));
  $("trabalhando-n").textContent = nTrab || "";
  desenharAprovacoes(esperando, nomeDe, handleDe);
  // agentes na lateral: quem espera primeiro, depois quem trabalha, livres e fora (avatar com a luz do estado)
  const ordem = { esp: 0, trab: 1, livres: 2, fora: 3 };
  const bs = [...mundo.bonecos.values()].sort((a, b) => ordem[situacao(a)] - ordem[situacao(b)] || a.nome.localeCompare(b.nome));
  let visiveis = 0;
  $("lista").replaceChildren(...bs.map(b => {
    const ok = combina(b); if (ok) visiveis++;
    const item = elem("button", "item" + (selecionado === b.id ? " sel" : "") + (ok ? "" : " apagado"));
    item.type = "button";
    if (b.trabalho && b.trabalho.rotulo) item.title = b.trabalho.rotulo;
    item.addEventListener("click", () => { irParaEscritorio(); focarAgente(b, { seguir: true, foco: true }); });
    item.addEventListener("mouseenter", () => { realce = b.id; });
    item.addEventListener("mouseleave", () => { realce = null; });
    const foto = elem("span", "foto"); foto.append(mini(b.ap), elem("i", `led ${classeDe(b)}`));
    const sala = salaDoAgente(b.handle), txt = elem("span", "txt");
    txt.append(elem("strong", "nome", b.nome), elem("span", "sub", b.trabalho ? `${textoEstado(b)}${sala ? " · " + sala : ""}` : ondeEsta(b)));
    item.append(foto, txt);
    return item;
  }));
  if (!bs.length) $("lista").append(elem("p", "vazio" + carregando, txt ? txt.vazio
    : ponteAtiva() ? "Sem agentes do agentes.chat. Os terminalzinhos e os tucaninhos estão no mapa e nos painéis." : "Nenhum agente nesta organização ainda."));
  $("contagem").textContent = filtro === "todos" ? `${bs.length}` : `${visiveis} de ${bs.length}`;
  const nSalas = predio.salas.length + predio.baixo.length;
  const salasTxt = `${nSalas} ${nSalas === 1 ? "sala" : "salas"}`;   // o saguão não tem agentes: só as salas
  $("org-resumo").textContent = Andar.perfil(config).noSaguao ? salasTxt : `${bs.length} ${bs.length === 1 ? "agente" : "agentes"} · ${salasTxt}`;
  atualizarEstados();
  atualizarResumoSala();   // dados ou agenda mudaram: o resumo aberto acompanha sem refazer o DOM à toa
}

function cartaoPedido(t, nome, handle, compacto, navegar) {
  const pergunta = t.status === "waiting_input";
  const c = elem("article", "pedido");
  c.setAttribute("aria-label", pergunta ? `${nome} tem uma pergunta para você` : `${nome} pede a sua aprovação`);
  const verNoMapa = () => { const b = boneco(t.agente_id); if (b) { irParaEscritorio(); focarAgente(b, { seguir: true, foco: true }); } };
  if (compacto) { // uma linha: quem e o quê (leva ao agente no mapa), há quanto tempo e o botão principal
    const linha = elem("div", "linha-widget"), ir = elem("button", "linha-ir"); ir.type = "button";
    const txt = elem("span", "txt"), quem = elem("span", "quem"), sub = elem("span", "sub");
    quem.append(elem("strong", null, nome), pergunta ? " tem uma pergunta" : " pede aprovação");
    const tempo = tempoDesde(desdeDe(t));
    if (tempo) sub.append(elem("span", pergunta ? "quando pergunta" : "quando", tempo), " · ");
    sub.append(t.rotulo || "Pedido sem descrição");
    txt.append(quem, sub); ir.append(mini(aparencia(handle)), txt); ir.title = t.rotulo || "";
    ir.setAttribute("aria-label", `${nome} ${pergunta ? "tem uma pergunta" : "pede aprovação"}${tempo ? " " + tempo : ""}: ${t.rotulo || "pedido sem descrição"}. Ver no mapa`);
    ir.addEventListener("click", navegar || verNoMapa);
    linha.append(ir);
    if (t.url) { const a = elem("a", "botao", pergunta ? "Responder" : "Revisar"); a.href = t.url; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", pergunta ? `Responder ${nome} no agentes.chat` : `Revisar o pedido de ${nome} no agentes.chat`); linha.append(a); }
    return linha;
  }
  // tela Aprovações: quem pede, o selo do tipo, o pedido, há quanto tempo espera e as ações
  const titulo = elem("div", "pedido-titulo"), corpo = elem("div", "pedido-corpo");
  titulo.append(elem("strong", null, pergunta ? `${nome} tem uma pergunta` : `${nome} pede a sua aprovação`), elem("span", `selo-tipo ${pergunta ? "pergunta" : "aprovacao"}`, pergunta ? "Pergunta" : "Aprovação"));
  const meta = elem("p", "meta"); meta.dataset.desde = desdeDe(t) || ""; meta.dataset.sala = salaDoAgente(handle);
  corpo.append(titulo, elem("p", "oque", t.rotulo || "Pedido sem descrição"), meta);
  const acoes = elem("div", "pedido-acoes");
  if (t.url) { const a = elem("a", "botao", pergunta ? "Responder" : "Revisar pedido"); a.href = t.url; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", pergunta ? `Responder ${nome} no agentes.chat` : `Revisar o pedido de ${nome} no agentes.chat`); acoes.append(a); }
  const ver = elem("button", "botao fantasma", "Ver no mapa"); ver.type = "button"; ver.setAttribute("aria-label", `Ver ${nome} no mapa`);
  ver.addEventListener("click", verNoMapa);
  acoes.append(ver);
  c.append(mini(aparencia(handle)), corpo, acoes);
  metaPedido(meta);
  return c;
}

// ---------- pendências na recepção (recepcao.js) -------------------------------------
// A fila local conta o mesmo que o widget. O resumo do prédio só lê quando a vista por andar está aberta.
let recepcaoUI = null, recepcaoOculta = false, recepcaoAssinatura = "";
let filaRecepcao = [], filaFiltrada = [], situacaoRecepcao = "", ultimaPendencia = null;
const CHAVE_RECEPC = "escritorio:recepcao";
try { recepcaoOculta = localStorage.getItem(CHAVE_RECEPC) === "oculta"; } catch (e) { /* só nesta visita */ }

const recepcaoPermitida = () => !!config && !Andar.perfil(config).noSaguao;   // o saguão não tem Aprovações
// entre Andar.definir e a primeira leitura do andar novo, a fila antiga não volta a aparecer (nem por ponte ou quadro)
function recepcaoDoAndarAtual() { return !trocando && estadoAndar === Andar.atual; }
// Some com o atalho e a fila de uma vez: troca de andar, saguão e perfil sem Aprovações não deixam fila antiga para trás.
function limparFilaRecepcao() {
  recepcaoAssinatura = "";
  filaRecepcao = []; filaFiltrada = []; situacaoRecepcao = ""; ultimaPendencia = null;
  $("recepc-origem").value = $("recepc-tipo").value = "";
  if (recepcaoUI) recepcaoUI.fechar(false);
  const b = $("recepc"), lista = $("recepc-lista"), n = $("recepc-n");
  if (b) b.hidden = true;
  if (lista) lista.replaceChildren();
  if (n) { n.hidden = true; n.textContent = ""; }
}

function aplicarRecepcaoToggle() {
  const b = $("recepc"), t = $("recepc-toggle");
  if (!b || !t) return;
  t.setAttribute("aria-pressed", String(!recepcaoOculta));
  const rot = t.querySelector(".rotulo-menu");
  if (rot) rot.textContent = `${recepcaoOculta ? "Mostrar" : "Esconder"} recepção`;
  t.setAttribute("aria-label", recepcaoOculta ? "Mostrar Pendências no mapa" : "Esconder Pendências do mapa");
  if (recepcaoOculta && recepcaoUI && recepcaoUI.estaAberto()) recepcaoUI.fechar(false);
  posicionarRecepcao();
}
function alternarRecepcao() {
  recepcaoOculta = !recepcaoOculta;
  try { localStorage.setItem(CHAVE_RECEPC, recepcaoOculta ? "oculta" : "mostra"); } catch (e) { /* só nesta visita */ }
  aplicarRecepcaoToggle();
}
function navegarPendencia(id) {
  if ($("recepc").hidden || !recepcaoDoAndarAtual() || !recepcaoPermitida()) return;
  abrirItemRecepcao(filaFiltrada.find(p => p.id === id));
}
function abrirItemRecepcao(item) {
  if (!item) return false;
  const b = item.origem === "agentes" ? boneco(item.dado.agente_id) : null;
  if (item.origem === "agentes" && !b) return false;
  ultimaPendencia = item.id;
  fichaPendencia = Recepcao.identidadePendencia(item);
  recepcaoUI.fechar(false);
  Recepcao.marcarFichaDaRecepcao();
  if (b) {
    irParaEscritorio();
    focarAgente(b, { seguir: !menosMovimento.matches, foco: true });
  } else focarTerminal(item.dado);
  return true;
}
function montarRecepcao() {
  if (recepcaoUI || !window.Recepcao) return;
  const b = $("recepc"), p = $("recepc-painel"), origem = $("recepc-origem"), tipo = $("recepc-tipo");
  recepcaoUI = Recepcao.criar({ botao: b, painel: p, botaoFechar: $("recepc-fechar"),
    focoInicial: () => vistaPredio ? $("recepc-fechar") : origem,
    aoAbrir: () => { fecharResumoSala(false); fecharConversa(false); mostrarVistaPredio(!recepcaoPermitida()); },
    aoFechar: cancelarLeituraPredio });
  b.addEventListener("click", recepcaoUI.alternar);
  $("recepc-vista").addEventListener("click", () => mostrarVistaPredio(!vistaPredio));
  for (const filtro of [origem, tipo]) filtro.addEventListener("change", () => {
    ultimaPendencia = null;
    $("recepc-lista").scrollTop = 0;
    desenharFilaRecepcao();
  });
  $("recepc-proxima").addEventListener("click", () => {
    const item = Recepcao.proximaPendencia(filaFiltrada, ultimaPendencia);
    if (item) navegarPendencia(item.id);
  });
  p.addEventListener("click", ev => {
    if (ev.target.closest("a")) recepcaoUI.fechar(true);
  });
  $("recepc-toggle").addEventListener("click", alternarRecepcao);
  aplicarRecepcaoToggle();
}
function atualizarRecepcao(esperando, espT, sit) {
  if (!window.Recepcao) return;
  if (!recepcaoDoAndarAtual()) { limparFilaRecepcao(); return; }
  if (!recepcaoPermitida()) { posicionarRecepcao(); return; }
  const pedidos = d => window.Ponte && typeof Ponte.pendentes === "function" ? Ponte.pendentes(d.id) : [];
  filaRecepcao = Recepcao.normalizarFila(esperando, espT, pedidos);
  if (!filaRecepcao.length && window.Ponte?.leituraDireta?.() === "carregando") sit = "carregando";
  situacaoRecepcao = sit;
  const b = $("recepc"), n = $("recepc-n"), total = filaRecepcao.length;
  const resumo = total ? `${total} ${total === 1 ? "pendência" : "pendências"}`
    : sit === "pronto" ? "nenhuma pendência" : sit === "carregando" ? "carregando" : "leitura indisponível";
  n.hidden = !total && sit !== "pronto";
  if (n.textContent !== String(total)) n.textContent = String(total);
  b.toggleAttribute("data-vazio", !total);
  const etiqueta = `Pendências: ${resumo}`;
  if (b.getAttribute("aria-label") !== etiqueta) b.setAttribute("aria-label", etiqueta);
  posicionarRecepcao();
  desenharFilaRecepcao();
  conferirFichaPendencia();
}
function conferirFichaPendencia() {
  if (!fichaPendencia) return null;
  const item = Recepcao.localizarPendencia(filaRecepcao, fichaPendencia);
  if (item) return item;
  const focada = $("ficha").contains(document.activeElement) || $("conversa").contains(document.activeElement);
  if (focada) fecharFichaDoAtalho();
  else fecharFicha();
  return null;
}
function desenharFilaRecepcao() {
  const lista = $("recepc-lista"), proxima = $("recepc-proxima"), status = $("recepc-status"), foco = document.activeElement;
  const chaveFoco = lista.contains(foco) ? foco.closest("[data-recepc-key]")?.dataset.recepcKey : null;
  const origem = $("recepc-origem"), tipo = $("recepc-tipo");
  filaFiltrada = Recepcao.filtrarFila(filaRecepcao, origem.value, tipo.value);
  if (ultimaPendencia && !filaFiltrada.some(p => p.id === ultimaPendencia)) ultimaPendencia = null;
  const agentes = estado?.agentes || [];
  const entradas = filaFiltrada.map(item => [item, item.origem === "agentes" ? agentes.find(a => a.id === item.dado.agente_id) : null]);
  // A leitura periódica só troca o DOM quando a fila visível muda. O foco e o scroll dos filtros ficam no lugar.
  const assinatura = JSON.stringify([situacaoRecepcao, filaRecepcao.length, origem.value, tipo.value,
    entradas.map(([p, a]) => p.origem === "agentes"
      ? [p.id, a?.nome, a?.handle, p.dado.status, p.dado.rotulo, p.dado.url, p.desde]
      : [p.id, p.dado.nome, p.dado.provedor, p.dado.estado, p.dado.projeto,
        p.pedidos.map(d => [d.id, d.tipo, d.ferramenta, d.resumo, d.completo, d.enviando, d.erro])])]);
  if (assinatura === recepcaoAssinatura) return;
  recepcaoAssinatura = assinatura;
  proxima.disabled = !entradas.length;
  const linhas = entradas.map(([p, a]) => {
    const navegar = () => navegarPendencia(p.id);
    const el = p.origem === "agentes" ? cartaoPedido(p.dado, a?.nome || "Agente", a?.handle, true, navegar)
      : linhaTerminal(p.dado, true, navegar);
    el.dataset.recepcKey = p.id;
    return el;
  });
  lista.replaceChildren(...linhas);
  const vazio = Recepcao.classeVazio(situacaoRecepcao, filaRecepcao.length);
  const msg = vazio === "sem-pendencias" ? "Nada esperando você agora."
    : vazio === "carregando" ? TEXTO_LEITURA.carregando.vazio
    : vazio ? "Sem leitura de pendências agora."
    : linhas.length ? "" : "Nenhuma pendência para estes filtros.";
  status.toggleAttribute("data-vazio", !!msg);
  const anuncio = msg || `${linhas.length} ${linhas.length === 1 ? "pendência" : "pendências"} na lista.`;
  if (status.textContent !== anuncio) status.textContent = anuncio;
  if (chaveFoco || (foco === proxima && proxima.disabled)) {
    const mesma = linhas.find(el => el.dataset.recepcKey === chaveFoco);
    (mesma?.querySelector(".linha-ir") || (proxima.disabled ? origem : proxima)).focus({ preventScroll: true });
  }
}
function posicionarRecepcao() {
  const b = $("recepc");
  if (!b) return;
  const liberado = podeExibirRecepcao(), lobby = !recepcaoPermitida(), porAndar = temResumoPredio();
  const s = predio && predio.salas.some(x => x.tipo === "recepcao");
  const oculto = (!lobby && recepcaoOculta) || !recepcaoDoAndarAtual() || !s || !liberado || (lobby && !porAndar);
  if (lobby && !oculto && b.getAttribute("aria-label") !== "Pendências do prédio") {
    b.setAttribute("aria-label", "Pendências do prédio"); b.setAttribute("data-vazio", ""); $("recepc-n").hidden = true;
  }
  if (oculto && recepcaoUI && recepcaoUI.estaAberto()) recepcaoUI.fechar(false);
  if (!oculto && !porAndar && vistaPredio && recepcaoUI?.estaAberto()) mostrarVistaPredio(false);
  const vista = $("recepc-vista");
  if (vista.hidden !== (lobby || !porAndar)) vista.hidden = lobby || !porAndar;
  if (b.hidden !== oculto) b.hidden = oculto;
}

// ---------- resumo de pendências do prédio ------------------------------------------
let vistaPredio = false, leituraPredio = null, relerPredio = 0, assinaturaPredio = "", linhasPredio = [], diretaResumo = false;
let navegacaoPredio = 0, timerAvisoPredio = 0;
// o estado de cada fonte na faixa da recepção usa o mesmo vocabulário de Personalizar e do assistente (static/fontes.js)
const estadoDaFontePredio = sit => window.Fontes.doServidor(sit);
const TIPOS_PREDIO = { aprovacao: "Aprovação", pergunta: "Pergunta", erro: "Erro" };
const ponteDiretaLigada = () => window.Ponte?.situacao() === "ligada";
const ponteDiretaNoAndar = () => recepcaoPermitida() && ponteDiretaLigada();
function podeExibirRecepcao() {
  return (!window.AcessoSessao || AcessoSessao.paginaAtiva())
    && !document.body.classList.contains("tv") && !document.body.classList.contains("modo-foto")
    && !document.documentElement.classList.contains("apresentacao");
}
function temResumoPredio() {
  if (!estado?.usuario || !config || Brincar.demo || config.demo) return false;
  const saguao = Andar.perfil(config).saguao;
  return andares.some(a => a.id !== Andar.atual && !(saguao && a.id === Andar.PRINCIPAL));
}
function cancelarLeituraPredio() {
  clearTimeout(relerPredio);
  leituraPredio?.abort(); leituraPredio = null;
  assinaturaPredio = ""; linhasPredio = [];
  $("recepc-predio-lista").replaceChildren();
  $("recepc-predio-status").textContent = "";
}
function mostrarVistaPredio(abrir) {
  vistaPredio = abrir;
  $("recepc-local").hidden = abrir; $("recepc-predio").hidden = !abrir;
  $("recepc-titulo").textContent = abrir ? "Pendências do prédio" : "Pendências do andar";
  $("recepc-vista").textContent = abrir ? "Ver fila deste andar" : "Ver por andar";
  cancelarLeituraPredio();
  if (abrir) {
    $("recepc-predio-status").textContent = "Lendo pendências dos andares…";
    lerResumoPredio();
  }
}
async function lerResumoPredio() {
  if (!vistaPredio || !recepcaoUI?.estaAberto() || !temResumoPredio() || !podeExibirRecepcao() || document.hidden) return;
  const leitura = new AbortController(), geracao = Andar.geracao, conta = estado.usuario, direta = ponteDiretaLigada();
  leituraPredio = leitura;
  try {
    const dados = await json("api/pendencias" + (direta ? "?ponte_direta=1" : ""), leitura.signal);
    if (leitura !== leituraPredio || geracao !== Andar.geracao || conta !== estado?.usuario || !podeExibirRecepcao()) return;
    if (direta !== ponteDiretaLigada()) { relerPredio = setTimeout(lerResumoPredio, 0); return; }
    diretaResumo = direta;
    linhasPredio = dados.andares;
    desenharResumoPredio();
  } catch (e) {
    if (leitura !== leituraPredio || !podeExibirRecepcao()) return;
    linhasPredio = [];
    desenharResumoPredio("Não foi possível ler as pendências dos andares agora.");
  }
  if (leitura === leituraPredio) relerPredio = setTimeout(lerResumoPredio, 10000);
}
function desenharResumoPredio(mensagem = "Nenhum andar disponível.") {
  const lista = $("recepc-predio-lista"), status = $("recepc-predio-status");
  const permitidos = linhasPredio.flatMap(l => {
    const andar = andares.find(a => a.id === l.andar);
    if (!andar) return [];
    const linha = diretaResumo && l.andar === Andar.atual && ponteDiretaNoAndar()
      ? Recepcao.juntarPonteDireta(l, terminaisDaPonte(), Ponte.leituraDireta()) : l;
    return [{ ...linha, nome: andar.nome }];
  });
  const assinatura = JSON.stringify([permitidos.map(l => [l, tempoDesde(l.maisAntiga?.desde)]), mensagem]);
  if (assinatura === assinaturaPredio) return;
  assinaturaPredio = assinatura;
  const foco = lista.contains(document.activeElement) ? document.activeElement.dataset.andar : "";
  let devolver;
  lista.replaceChildren(...permitidos.map(l => {
    const linha = elem("li", "recepc-andar"), fontes = Object.entries(l.fontes);
    const parcial = fontes.some(([, sit]) => { const e = estadoDaFontePredio(sit); return !!e && e !== window.Fontes.LIGADA && e !== window.Fontes.DESLIGADA; });
    const antiga = fontes.some(([, sit]) => estadoDaFontePredio(sit) === window.Fontes.DESATUALIZADO);
    const pronta = fontes.some(([, sit]) => estadoDaFontePredio(sit) === window.Fontes.LIGADA);
    const quantidade = l.total ? `${parcial && !antiga ? "Pelo menos " : ""}${l.total} ${l.total === 1 ? "pendência" : "pendências"}${antiga ? " na última leitura" : ""}`
      : !parcial && pronta ? "Sem pendências" : "Sem leitura completa";
    linha.append(elem("strong", null, l.nome), elem("span", "recepc-andar-total", quantidade));
    const faixa = elem("span", "recepc-andar-fontes");   // cada fonte num <span> com a cor do estado; o texto do estado vai sempre junto
    fontes.forEach(([fonte, sit], i) => {
      if (i) faixa.append(" · ");
      const nome = fonte === "agentes" ? "agentes.chat" : l.direta ? "Ponte local" : "Espelho";
      const estado = estadoDaFontePredio(sit), tipo = estado ? window.Fontes.tipo(estado) : "";
      faixa.append(elem("span", "recepc-fonte" + (tipo ? ` ${tipo}` : ""),
        estado ? `${nome} (${window.Fontes.rotulo(estado, true)})` : nome));
    });
    linha.append(faixa);
    if (l.total) {
      const p = l.maisAntiga, sit = l.fontes[p?.origem];
      const alvo = p && (sit === "pronto" || sit === "parcial") ? p : null;
      const rotulo = alvo ? `Mais antiga · ${TIPOS_PREDIO[alvo.tipo]} ${tempoDesde(alvo.desde)}` : "Ver fila do andar";
      const b = elem("button", "recepc-andar-ir", rotulo); b.type = "button"; b.dataset.andar = l.andar;
      b.setAttribute("aria-label", `${rotulo} em ${l.nome}`);
      b.addEventListener("click", () => navegarPendenciaPredio(l.andar, alvo, l.direta && p?.origem === "ponte"));
      if (l.andar === foco) devolver = b;
      linha.append(b);
    }
    return linha;
  }));
  status.textContent = permitidos.length ? "" : mensagem;
  if (foco) (devolver || $("recepc-fechar")).focus({ preventScroll: true });
}
function atualizarResumoPonte() {
  if (!vistaPredio || !recepcaoUI?.estaAberto() || !linhasPredio.length) return;
  if (diretaResumo !== ponteDiretaLigada()) mostrarVistaPredio(true);
  else if (diretaResumo) desenharResumoPredio();
}
addEventListener("ponte", atualizarResumoPonte);
addEventListener("ponte-situacao", atualizarResumoPonte);
function avisarNavegacaoPredio(mensagem, temporario = false) {
  clearTimeout(timerAvisoPredio);
  const aviso = $("recepc-navegacao");
  aviso.textContent = mensagem;
  if (temporario) {
    if (document.activeElement === document.body) ($("recepc").hidden ? tela : $("recepc")).focus({ preventScroll: true });
    timerAvisoPredio = setTimeout(() => { aviso.textContent = ""; }, 8000);
  }
}
async function navegarPendenciaPredio(andar, alvo, direta) {
  if (!temResumoPredio() || !podeExibirRecepcao() || trocando || !andares.some(a => a.id === andar)) {
    avisarNavegacaoPredio("Esse andar não está mais disponível.", true); return;
  }
  const pedido = ++navegacaoPredio, conta = estado.usuario;
  recepcaoUI.fechar(false);
  $("recepc").focus({ preventScroll: true });
  avisarNavegacaoPredio("Conferindo as pendências do andar…");
  const leitura = andar === Andar.atual ? buscar(true) : trocarAndar(andar);
  const geracao = Andar.geracao;
  const vigente = () => pedido === navegacaoPredio && podeExibirRecepcao() && !document.hidden;
  const noDestino = () => geracao === Andar.geracao && estado?.usuario === conta
    && Andar.atual === andar && recepcaoDoAndarAtual() && andares.some(a => a.id === andar);
  const pronto = await leitura;
  if (!vigente()) return;
  const mudou = () => avisarNavegacaoPredio("Não foi possível conferir as pendências desse andar.", true);
  const sumiu = () => avisarNavegacaoPredio("Essa pendência mudou ou foi resolvida. Consulte a fila do andar.", true);
  if (!pronto || !noDestino()) { mudou(); return; }
  const fontePonteVigente = () => direta ? ponteDiretaNoAndar() && window.Ponte?.leituraDireta() !== "carregando"
    : !ponteDiretaLigada() && window.Ponte?.situacao() === "servidor";
  if (alvo?.origem === "ponte") {
    const confirmada = direta ? fontePonteVigente() : !ponteDiretaLigada() && await window.Ponte?.atualizarEspelho();
    if (!confirmada) {
      if (vigente()) avisarNavegacaoPredio("A fonte desse terminal não está disponível neste andar.", true);
      return;
    }
    if (!vigente()) return;
    if (!noDestino()) { mudou(); return; }
  }
  const acesso = await recarregarAndares(true);
  if (!vigente()) return;
  if (!noDestino() || acesso?.andar !== andar) { mudou(); return; }
  if (!alvo) { avisarNavegacaoPredio(""); recepcaoUI.abrir(); return; }
  if (alvo.origem === "ponte" ? !fontePonteVigente() : estado.conexao !== "conectado" || estado.erro) { sumiu(); return; }
  if (!abrirItemRecepcao(Recepcao.localizarPendencia(filaRecepcao, alvo))) { sumiu(); return; }
  marcarAndarNaUrl();
  avisarNavegacaoPredio("");
}
addEventListener("acesso:suspender", () => {
  LinhaTempo.limpar();
  navegacaoPredio++;
  recepcaoUI?.fechar(false);
  avisarNavegacaoPredio("");
});

// ---------- terminais deste computador (ponte.js): contam nos chips e entram nos widgets, de qualquer programa ----------
const ESPERA_TERM = { aprovacao: "pede aprovação", pergunta: "tem uma pergunta", erro: "parou com um erro" };
const terminaisDaPonte = () => (window.Ponte && window.Sprites ? Ponte.terminais() : []);
const situacaoTerminal = d => (d.estado === "ocupado" ? "trab" : Object.hasOwn(ESPERA_TERM, d.estado) ? "esp" : "livres");
// as fontes que a ponte lê de fora (Tucano, OpenBot e MausBot): o widget e a ficha dizem onde resolver, sem prometer resposta por aqui
const FONTES_DA_PONTE = new Set(["Tucano", "OpenBot", "MausBot"]);
const fontePonte = d => (FONTES_DA_PONTE.has(d.provedor) ? d.provedor : "");
const esperaDe = d => (d.provedor === "OpenBot" && d.estado === "erro" ? "tem uma tarefa bloqueada" : ESPERA_TERM[d.estado]);
const ehTucano = d => d.provedor === "Tucano";
const acaoEspera = d => (ehTucano(d) && d.estado === "erro" ? "erro" : "esperar");   // o sprite do tucaninho tem a pose do erro
function miniTerminal(d, espera) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 44; cv.className = "mini"; cv.setAttribute("aria-hidden", "true");
  const c = cv.getContext("2d"); c.imageSmoothingEnabled = false; c.scale(2, 2);
  const bot = d.nativo || d.provedor === "MausBot" || d.provedor === "OpenBot";
  const acao = espera ? acaoEspera(d) : bot && d.estado === "livre" ? "ficar" : "parar";
  // Os bots cabem inteiros com a sombra nos dois últimos pixels, como no assistente.
  Sprites.terminal(c, 5, bot ? 20 : 22, 0, false, Avatar.semente(d.id), 0, acao, d);
  return cv;
}
function focarTerminal(d) {
  seguir = null;
  const k = Vida.terminais().find(t => t.id === "terminal:" + d.id);
  irParaEscritorio(); abrirFichaTerminal(d.id);
  if (k) { marcarSala(salaEm(k)); moverCamera({ x: k.x, y: k.y - 10, k: Math.max(cam.k, 3.2 * dpr) }, menosMovimento.matches); }   // sem k: ainda na rua, entrando
  if (innerWidth <= 760 && !$("palco-cartao").classList.contains("cheio")) $("palco-cartao").scrollIntoView({ block: "start", behavior: menosMovimento.matches ? "auto" : "smooth" });
}
// uma linha do widget: quem (nome · programa), o que pede ou faz, e o clique leva a câmera até ele no mapa
function linhaTerminal(d, espera, navegar) {
  const nome = d.nome === d.provedor ? d.nome : `${d.nome} · ${d.provedor}`;
  const ir = elem("button", "linha-ir" + (espera ? "" : " linha-widget")), txt = elem("span", "txt"), quem = elem("span", "quem"); ir.type = "button";
  quem.append(elem("strong", null, nome), espera ? ` ${esperaDe(d)}` : "");
  const fonte = fontePonte(d), onde = fonte || "terminal";
  const pede = ehTucano(d) && d.estado === "aprovacao" ? "Aprove" : fonte && fonte !== "Tucano" && d.estado !== "pergunta" ? "Veja" : "Responda";
  const sub = espera ? `${pede} no ${onde}${d.projeto ? ` · ${d.projeto}` : ""}` : [d.projeto, d.atividade].filter(Boolean).join(" · ") || `Trabalhando no ${onde}`;
  txt.append(quem, elem("span", "sub", sub)); ir.append(miniTerminal(d, espera), txt);
  ir.setAttribute("aria-label", `${nome} ${espera ? esperaDe(d) : "trabalhando"}: ${sub}. Ver no mapa`);
  ir.addEventListener("click", navegar || (() => focarTerminal(d)));
  if (!espera) return ir;
  const linha = elem("div", "linha-widget"); linha.append(ir);
  const decisao = blocoDecisao(d, true, navegar);   // o "!" do terminal: Permitir/Negar ali mesmo, para quem decide
  if (!decisao) return linha;
  const caixa = elem("div", "linha-decisao"); caixa.append(linha, decisao);
  return caixa;
}

// ---------- responder pelo escritório (ponte.js): Permitir/Negar um pedido de permissão do terminal, com a ferramenta,
// o resumo mascarado e o tempo que falta. Só aparece para quem o servidor diz que decide. Tudo por textContent
const PRIVACIDADE_DECISAO = "Pelo celular (se ligado com --decidir-remoto na máquina dos terminais), só a ferramenta, um resumo mascarado (até 300 caracteres) e a resposta que você escrever passam pelo servidor. Quem responder primeiro, aqui ou no terminal, leva.";
const restaDecisao = ate => `vence em ${Math.max(0, Math.ceil((ate - Date.now()) / 1000))} s`;
function blocoDecisao(d, compacto, navegar) {
  const ps = window.Ponte && typeof Ponte.pendentes === "function" ? Ponte.pendentes(d.id) : [];
  if (!ps.length) return null;
  const caixa = elem("div", "decisao" + (compacto ? " compacta" : ""));
  for (const p of ps) {
    if (p.tipo === "pergunta") { caixa.append(blocoPergunta(d, p, compacto, navegar)); continue; }
    const item = elem("div", "decisao-item"), oque = elem("p", "decisao-oque");
    oque.append(elem("strong", null, p.ferramenta || "Ferramenta"), p.resumo ? ` · ${p.resumo}` : "");
    const resta = elem("span", "decisao-resta", restaDecisao(p.ate)); resta.dataset.ate = String(p.ate);
    const acoes = elem("div", "decisao-acoes");
    // resumo incompleto (cortado, vazio ou arquivo fora do projeto): daqui, só Negar; permitir é no terminal
    const opcoes = [["Permitir", "permitir", "botao decisao-sim"], ["Negar", "negar", "botao fantasma decisao-nao"]].filter(([, a]) => p.completo || a === "negar");
    for (const [rot, acao, classe] of opcoes) {
      const b = elem("button", classe, p.enviando ? "Enviando…" : rot); b.type = "button"; b.disabled = p.enviando;
      b.setAttribute("aria-label", `${rot} ${p.ferramenta}${p.resumo ? `: ${p.resumo}` : ""}`);
      b.addEventListener("click", () => Ponte.decidir(p.id, acao));
      acoes.append(b);
    }
    item.append(oque, resta, acoes);
    if (!p.completo) item.append(elem("p", "decisao-erro", "O resumo não mostra o pedido inteiro: para permitir, responda no terminal."));
    if (p.erro) item.append(elem("p", "decisao-erro", p.erro));
    caixa.append(item);
  }
  if (!compacto) caixa.append(elem("p", "decisao-nota", PRIVACIDADE_DECISAO));
  return caixa;
}
// a pergunta: no cartão do terminal, o campo e "Responder" (o texto é digitado no terminal, com Enter); na linha
// compacta, só o botão que abre o cartão (a lista se redesenha a cada mudança e apagaria o que se digita). O rascunho
// fica por pedido e o foco volta ao campo quando o cartão se redesenha
const rascunhos = new Map();
const NOTA_PERGUNTA = { maestri: "O texto é digitado no terminal, seguido de Enter, como se você o escrevesse lá.",
  opencode: "O texto vai como resposta à pergunta do OpenCode." };
function blocoPergunta(d, p, compacto, navegar) {
  const item = elem("div", "decisao-item"), oque = elem("p", "decisao-oque");
  oque.append(elem("strong", null, "Pergunta"), p.resumo ? ` · ${p.resumo}` : " · o texto dela está no terminal");
  const resta = elem("span", "decisao-resta", restaDecisao(p.ate)); resta.dataset.ate = String(p.ate);
  item.append(oque, resta);
  if (compacto) {
    const acoes = elem("div", "decisao-acoes"), b = elem("button", "botao decisao-sim decisao-responder", "Responder"); b.type = "button";
    b.setAttribute("aria-label", `Responder ${d.nome}`);
    b.addEventListener("click", navegar || (() => { irParaEscritorio(); abrirFichaTerminal(d.id); }));
    acoes.append(b); item.append(acoes);
  } else {
    const foco = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.pergunta === p.id;
    const form = elem("form", "decisao-acoes decisao-resposta"), campo = elem("input"), nota = elem("p", "decisao-nota", NOTA_PERGUNTA[p.via] || NOTA_PERGUNTA.maestri);
    campo.type = "text"; campo.maxLength = Ponte.MAX_TEXTO; campo.autocomplete = "off"; campo.enterKeyHint = "send";
    campo.dataset.pergunta = p.id; campo.value = rascunhos.get(p.id) || ""; campo.disabled = p.enviando;
    nota.id = `nota-${p.id}`; campo.setAttribute("aria-describedby", nota.id); campo.setAttribute("aria-label", `Resposta para ${d.nome}`);
    campo.placeholder = "Sua resposta";
    campo.addEventListener("input", () => rascunhos.set(p.id, campo.value));
    const b = elem("button", "botao decisao-sim", p.enviando ? "Enviando…" : "Responder"); b.type = "submit"; b.disabled = p.enviando;
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (await Ponte.responder(p.id, campo.value)) rascunhos.delete(p.id);
    });
    form.append(campo, b); item.append(form, nota);
    if (foco) setTimeout(() => { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }, 0);
  }
  if (p.erro) item.append(elem("p", "decisao-erro", p.erro));
  return item;
}
setInterval(() => { for (const r of document.querySelectorAll(".decisao-resta[data-ate]")) r.textContent = restaDecisao(Number(r.dataset.ate)); }, 1000);
addEventListener("ponte", () => { if (estado) desenharPainel(); if (fichaTerm && !$("ficha").hidden) renderFicha(); });   // um terminal entrou, mudou ou saiu

// quem está trabalhando: sala, o que faz e há quanto tempo (a linha leva ao agente no mapa)
function linhaTrabalho(t, nome, handle) {
  const ir = elem("button", "linha-ir linha-widget"); ir.type = "button";
  const sala = salaDoAgente(handle), txt = elem("span", "txt"), quem = elem("span", "quem");
  quem.append(elem("strong", null, nome), sala ? elem("span", "suave-in", ` na sala ${sala}`) : "");
  txt.append(quem, elem("span", "sub", t.rotulo || "Tarefa sem descrição"));
  ir.append(mini(aparencia(handle)), txt, elem("span", "ha", tempoDesde(desdeDe(t)).replace("há ", "")));
  ir.title = t.rotulo || "";
  ir.addEventListener("click", () => { const b = boneco(t.agente_id); if (b) focarAgente(b, { seguir: true, foco: true }); });
  return ir;
}

// ---------- salas: contagem ao vivo e câmera até a sala --------------------------------
function iconeSala(s) {
  if (temIdentidade(s)) {
    const ic = elem("canvas", "sala-ic sala-ic-emblema"); ic.width = ic.height = 20;
    ic.setAttribute("aria-hidden", "true");
    pintarEmblema(ic.getContext("2d"), s, 0, 0, 2);
    return ic;
  }
  const ic = elem("span", "sala-ic ic");
  ic.style.color = clarear(corDaSala(s), 0.4);
  ic.append(iconeSvg(iconeDaSala(s)));
  return ic;
}

function montarSalas() {
  guiaSalas = GuiaSalas.montar(predio, {
    icone: iconeSala, localizar: salaEm, resumo: abrirResumoSala,
    geral: () => $("ver-tudo").click(),
    ir: visitarSala,
  });
  $("salas").replaceChildren(...[...predio.salas, ...predio.baixo].map(s => {
    const li = elem("li"), b = elem("button"); b.type = "button"; b.dataset.sala = s.nome;
    const ic = iconeSala(s);
    b.append(ic, elem("span", "sala-nome", s.nome), elem("span", "sala-n"));
    b.addEventListener("click", () => { irParaEscritorio(); visitarSala(s); if (innerWidth <= 760) $("palco-cartao").scrollIntoView({ block: "start", behavior: menosMovimento.matches ? "auto" : "smooth" }); });
    li.append(b, Reunioes.entrar(s.chave, s.nome));   // o "Entrar na reunião" da sala, ao lado (reunioes.js)
    // o resumo também fica aqui: com o teclado ou a lista, a sala fora da janela do mapa não fica sem caminho
    const resumo = elem("button", "sala-resumo", "resumo"); resumo.type = "button";
    resumo.setAttribute("aria-label", `Resumo da sala ${s.nome}`);
    resumo.addEventListener("click", () => { irParaEscritorio(); fecharFicha(); abrirResumoSala(s, resumo); });
    li.append(resumo); return li;
  }));
}
function atualizarSalas() {
  if (!mundo) return;
  const bs = [...mundo.bonecos.values()], gente = Vida.pessoas();   // gente: as pessoas da equipe neste andar e eu (vida.js)
  for (const s of [...predio.salas, ...predio.baixo]) {
    const b = $("salas").querySelector(`[data-sala="${CSS.escape(s.nome)}"]`); if (!b) continue;
    let txt, ativa, espera = false;
    if (s.mesas && s.mesas.length && !s.projeto) { // time: quem está na mesa trabalhando, de quantos; âmbar se alguém espera você
      const donos = bs.filter(x => (s.handles || []).includes(x.handle));
      const na = donos.filter(x => x.lugar && x.lugar.tipo === "mesa" && x.trabalho).length;
      txt = `${na}/${donos.length}`; ativa = na > 0; espera = donos.some(x => situacao(x) === "esp");
    } else if (s.tipo === "banheiro" && predio.banheiro) { // banheiro: interditado, ou quantas cabines estão ocupadas
      const n = predio.banheiro.cabines.filter(k => k.ocupada).length;
      txt = window.Zeladoria && Zeladoria.interditado() ? "interditado" : n ? `${n} ${n === 1 ? "ocupada" : "ocupadas"}` : "livre"; ativa = false;
    } else {
      const aqui = bs.filter(x => visivel(x) && salaEm(x) === s).length + gente.filter(p => salaEm(p) === s).length;   // pela posição de agora (quem está chegando já conta)
      txt = aqui ? `${aqui} aqui` : "vazia"; ativa = false;
    }
    guiaSalas?.ocupacao(s, s.mesas?.length && !s.projeto ? txt + " na mesa" : txt, espera);
    const n = b.querySelector(".sala-n");
    if (n.textContent !== txt) n.textContent = txt;
    n.classList.toggle("ativa", ativa && !espera); n.classList.toggle("espera", espera);
    b.setAttribute("aria-label", `${s.nome}: ${s.mesas && s.mesas.length ? `${txt} na mesa` : txt}`);
  }
}

// ---------- ficha do agente (abre pela busca, pela lista ou tocando no mapa) ----------
let fichaPendencia = null;
let seguir = null, realce = null, assinaturaFicha = "", fichaTerm = null;   // fichaTerm: o id (da ponte) do terminal no cartão
function focarAgente(b, { seguir: seg = false, foco = false } = {}) {
  selecionado = b.id;
  marcarSala(salaEm(b));
  seguir = seg ? b.id : null;
  moverCamera({ x: b.x, y: b.y - 10, k: Math.max(cam.k, 3.2 * dpr) }, menosMovimento.matches);
  Som.evento("selecionar");   // um bipe curto de 2 notas, só com o som ligado
  abrirFicha(b, foco);
  if (innerWidth <= 760 && !$("palco-cartao").classList.contains("cheio")) $("palco-cartao").scrollIntoView({ block: "start", behavior: menosMovimento.matches ? "auto" : "smooth" });
  desenharPainel();
}
function abrirFicha(b, foco) {
  fecharResumoSala(false);
  fecharConversa(false);
  // aberta por um item da recepção: no celular ela vira folha de 40dvh; as outras origens seguem como sempre
  const daRecepcao = !!(window.Recepcao && Recepcao.consumirFichaDaRecepcao());
  if (!daRecepcao) fichaPendencia = null;
  $("ficha").classList.toggle("ficha-recepc", daRecepcao);
  fecharFichaTucano();
  selecionado = b.id; assinaturaFicha = ""; fichaTerm = null;
  if (!amizades || amizades.id !== b.id) amizades = null;
  if (socialLigada() && !Brincar.demo) carregarAmizades(b.id);
  renderFicha();
  $("ficha").hidden = false; $("cartao-agente").hidden = true;
  if (foco) $("ficha").focus({ preventScroll: true });
}
function fecharFicha() {
  fecharFichaTucano();
  fichaPendencia = null;
  const estava = !$("ficha").hidden || !$("conversa").hidden;
  const daRecepcao = $("ficha").classList.contains("ficha-recepc");
  fecharConversa(false);
  $("ficha").hidden = true; $("ficha").classList.remove("rolavel", "ficha-recepc"); selecionado = null; seguir = null; fichaTerm = null;
  if (estava && estado) desenharPainel();
  return daRecepcao;
}
// o × e o Esc da ficha aberta pela recepção devolvem o foco ao atalho; as outras origens não mudam
function fecharFichaDoAtalho() {
  const daRecepcao = fecharFicha(), b = $("recepc");
  if (daRecepcao && b && !b.hidden) {
    const alvo = recepcaoUI.estaAberto() ? $("recepc-origem") : b;
    alvo.focus({ preventScroll: true });
  }
}
function renderFicha() {
  if (fichaTerm) return renderFichaTerminal();
  const f = $("ficha"), b = boneco(selecionado);
  if (!b) { if (!f.hidden) fecharFicha(); return; }
  const item = conferirFichaPendencia();
  if (!selecionado) return;   // a leitura fechou a ficha de uma pendência substituída
  const t = item?.dado || b.trabalho;
  const contexto = t === b.trabalho ? b : { ...b, trabalho: t };
  const resp = itemParaResponder(contexto), social = socialLigada(), motivo = social ? motivoRingue(b) : "";
  const extra = Vida.horaExtra(b, mundo.fora);
  const chave = [b.id, t && t.run_id, t && t.status, t && t.rotulo, t && t.url, ondeEsta(b), extra, seguir === b.id, resp && resp.id,
    social && (amizades && amizades.id === b.id ? amizades.v : 0), motivo].join("|");
  if (chave === assinaturaFicha) { const q = f.querySelector(".ficha-tempo"); if (q && t) q.textContent = tempoNoEstado(t); return; }
  assinaturaFicha = chave;
  f.tabIndex = -1;
  const topo = elem("div", "ficha-topo"), nomes = elem("div");
  const h = elem("h2", null, b.nome); h.id = "ficha-nome";
  nomes.append(h, elem("p", "funcao", b.funcao || salaDoAgente(b.handle)));
  const x = elem("button", "fechar", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar o cartão"); x.addEventListener("click", fecharFichaDoAtalho);
  topo.append(mini(b.ap), nomes, x);
  // aberta pela recepção no celular, a ficha tem 40dvh: o resumo e as ações ficam em cima e os detalhes longos descem.
  const recepc = f.classList.contains("ficha-recepc");
  const dl = elem("dl"), detalhe = recepc ? elem("dl", "ficha-detalhe") : null;
  const acrescentar = (destino, rot, conteudo) => { const dd = elem("dd"); dd.append(...conteudo); destino.append(elem("dt", null, rot), dd); };
  const linha = (rot, ...conteudo) => acrescentar(dl, rot, conteudo);
  const linhaDetalhe = detalhe ? (rot, ...conteudo) => acrescentar(detalhe, rot, conteudo) : linha;
  const chip = elem("span", `chip ${classeDe(contexto)}`, textoEstado(contexto));
  linha("Estado", chip, ...(extra ? [document.createTextNode(" "), elem("span", "chip hora-extra", "Hora extra")] : []),
    ...(t ? [document.createTextNode(" "), elem("span", "ficha-tempo suave", tempoNoEstado(t))] : []));
  if (t) linha("Fazendo", document.createTextNode(t.rotulo || "Tarefa sem descrição"));
  linha("Onde", document.createTextNode(ondeEsta(b)));
  if (!Brincar.demo && !Andar.perfil(config).noSaguao) {
    // Se o histórico opcional estiver desligado, aproveita os eventos já exibidos neste andar.
    const recentes = eventosDe(estado).filter(v => v.agente === b.handle && FRASES_EVENTO[v.tipo] && Number.isFinite(Date.parse(v.em)))
      .slice(0, 3).reverse().map(v => ({ em: Date.parse(v.em), texto: FRASES_EVENTO[v.tipo] }));
    if (!recentes.length && t?.desde && Number.isFinite(Date.parse(t.desde))) {
      recentes.push({ em: Date.parse(t.desde), texto: textoEstado(contexto) });
    }
    linhaDetalhe("Atividade", LinhaTempo.noCard(b.id, recentes));
  }
  if (social && !Brincar.demo) linhaDetalhe("Amizades", secaoAmizades(b));   // a demonstração não tem amizades: nada vai ao servidor
  const acoes = elem("div", "acoes");
  if (resp) { // uma caixa só: a resposta mora na página Conversas, e a ficha leva até ela
    const rb = elem("button", "botao", "Responder"); rb.type = "button"; rb.setAttribute("aria-label", `Responder ${b.nome} na página Conversas`);
    rb.addEventListener("click", () => irParaResposta(resp.id)); acoes.append(rb);
  }
  if (t && t.url) {
    const espera = /^waiting_/.test(t.status) && !resp, a = elem("a", espera ? "botao" : "botao fantasma", t.status === "waiting_approval" ? "Revisar pedido" : t.status === "waiting_input" && !resp ? "Responder no agentes.chat" : "Abrir no agentes.chat");
    a.href = t.url; a.target = "_blank"; a.rel = "noopener"; acoes.append(a);
  }
  const seg = elem("button", "botao fantasma seguir"); seg.type = "button"; seg.setAttribute("aria-pressed", String(seguir === b.id));
  const ic = elem("span", "ic"); ic.append(iconeSvg("alvo")); seg.append(ic, document.createTextNode(seguir === b.id ? "Seguindo" : "Seguir"));
  seg.addEventListener("click", () => { seguir = seguir === b.id ? null : b.id; renderFicha(); $("ficha").querySelector(".seguir").focus(); });   // a ficha é refeita: o foco volta ao botão novo
  acoes.append(seg);
  if (t && t.url && conversaLigada()) {
    const vc = elem("button", "botao fantasma ver-conversa", "Ver conversa"); vc.type = "button"; vc.setAttribute("aria-haspopup", "dialog");
    vc.addEventListener("click", () => abrirConversa(contexto)); acoes.append(vc);
  }
  const fim = [];
  if (social) { // o motivo fica à vista embaixo do botão desabilitado (o servidor confere tudo de novo no envio)
    const rg = elem("button", "botao fantasma ringue so-admin", "Mandar pro ringue"); rg.type = "button"; rg.setAttribute("aria-haspopup", "dialog");
    if (motivo) { rg.disabled = true; rg.setAttribute("aria-describedby", "ficha-motivo"); const p = elem("p", "ficha-motivo", motivo); p.id = "ficha-motivo"; fim.push(p); }
    rg.addEventListener("click", () => abrirRingue(b, rg)); acoes.append(rg);
  }
  f.replaceChildren(topo, dl, acoes, ...fim, ...(detalhe && detalhe.childNodes.length ? [detalhe] : []));   // ações junto do resumo; detalhes depois
  requestAnimationFrame(marcarRolavel);
}
// o fade da base (o "tem mais embaixo") só quando o conteúdo passa da altura do cartão: sem ele, o último botão
// aparece cortado no meio e parece quebrado
function marcarRolavel() {
  const f = $("ficha");
  if (!f || f.hidden) return;
  const mais = f.scrollHeight > f.clientHeight + 4 && f.scrollTop + f.clientHeight < f.scrollHeight - 4;
  f.classList.toggle("rolavel", mais);   // no fim do conteúdo o fade some
}
$("ficha").addEventListener("scroll", marcarRolavel, { passive: true });

// ---------- cartão do terminal (ponte.js e vida.js): no mesmo #ficha, com o estado, o que faz, as necessidades, as amizades
// e o dia. As respostas de tucaninhos usam o relé. Os dados da ponte vão só por textContent.
const CLASSE_TERM = { ocupado: "trabalhando", aprovacao: "aprovacao", erro: "aprovacao", pergunta: "pergunta", livre: "livre" };
const TEXTO_TERM = { ocupado: "Trabalhando", aprovacao: "Pede aprovação", erro: "Parou com um erro", pergunta: "Tem uma pergunta", livre: "Livre" };
const NECS_TERM = [["cafe", "Café"], ["social", "Conversa"], ["diversao", "Diversão"], ["fome", "Fome"], ["bexiga", "Banheiro"]];
const horaMin = ms => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function abrirFichaTerminal(id) {
  fecharResumoSala(false);
  fecharConversa(false);
  const daRecepcao = !!(window.Recepcao && Recepcao.consumirFichaDaRecepcao());
  if (!daRecepcao) fichaPendencia = null;
  $("ficha").classList.toggle("ficha-recepc", daRecepcao);
  selecionado = null; fichaTerm = id; assinaturaFicha = "";
  renderFicha();
  if (!fichaTerm) return;   // saiu do mapa entre o clique e agora
  $("ficha").hidden = false; $("cartao-agente").hidden = true;
  $("ficha").focus({ preventScroll: true });   // o teclado segue no cartão (Esc fecha)
}
const RETORNO_TUCANO = Object.freeze({
  fila: "Na fila para enviar…",
  preparando: "Conferindo a conversa privada…",
  despachando: "Enviando ao Tucano…",
  enviado: "Enviada ao Tucano",
  recusado: "A resposta foi recusada. Abra o Tucano para conferir a pergunta.",
  expirado: "O pedido expirou. Abra o Tucano para conferir a pergunta.",
  indeterminado: "O envio ficou sem confirmação. Confira a conversa privada no Tucano antes de responder de novo."
});
const TUCANO_EM_CURSO = new Set(["fila", "preparando", "despachando"]);
let fichaTucanoAtual = null;

function textoTucano(valor) {
  if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(valor)) return "";
  const texto = valor.normalize("NFC").replace(/^\p{Zs}+|\p{Zs}+$/gu, "");
  return !texto.startsWith("/") && [...texto].length <= 1000 && new TextEncoder().encode(texto).length <= 4000 ? texto : "";
}

function linkTucano(valor) {
  if (typeof valor !== "string" || !valor.startsWith("https://") || /[\\?#%\s]/.test(valor)) return "";
  try {
    const u = new URL(valor);
    if (u.hostname && !u.username && !u.password && !/^\/(mcp|rpc)(\/|$)/i.test(u.pathname)) return u.href;
  } catch {}
  return "";
}

function fecharFichaTucano() {
  if (!fichaTucanoAtual) return;
  fichaTucanoAtual.parar();
  fichaTucanoAtual = null;
}

function fichaTucano(dado) {
  if (fichaTucanoAtual?.id === dado.id && fichaTucanoAtual.andar === Andar.atual) {
    fichaTucanoAtual.atualizar(dado);
    return fichaTucanoAtual.caixa;
  }
  fecharFichaTucano();
  const id = dado.id, andar = Andar.atual, controle = new AbortController();
  let d = dado, csrf = "", url = "", pode = false, ocupado = false, terminou = false, formAberto = false;
  const caixa = elem("section", "tucano-resposta");
  caixa.setAttribute("aria-label", "Conversa no Tucano");
  const acao = elem("a", "botao fantasma"), ajuda = elem("p", "term-ajuda");
  acao.target = "_blank";
  acao.rel = "noopener noreferrer";
  const abrir = elem("button", "botao", "Responder na conversa privada");
  abrir.type = "button";
  abrir.setAttribute("aria-controls", "tucano-responder-form");
  abrir.setAttribute("aria-expanded", "false");
  const form = elem("form", "tucano-form");
  form.id = "tucano-responder-form";
  const legenda = elem("label", null, `Resposta para ${d.nome}`);
  legenda.htmlFor = "tucano-texto";
  const remetente = elem("p", "term-ajuda", "A mensagem sai pela sua conta no Tucano.");
  const limite = elem("p", "term-ajuda", "Uma linha, até 1.000 caracteres.");
  limite.id = "tucano-limite";
  const campo = elem("input");
  campo.id = legenda.htmlFor;
  campo.type = "text";
  campo.required = true;
  campo.autocomplete = "off";
  campo.setAttribute("aria-describedby", limite.id);
  const enviar = elem("button", "botao", "Enviar ao Tucano");
  enviar.type = "submit";
  const retorno = elem("p", "tucano-retorno");
  retorno.tabIndex = -1;
  retorno.setAttribute("role", "status");
  retorno.setAttribute("aria-atomic", "true");
  form.append(legenda, remetente, campo, limite, enviar);
  caixa.append(abrir, form, retorno, acao, ajuda);

  function atualizar(novo) {
    d = novo;
    legenda.textContent = `Resposta para ${d.nome}`;
    const aprovacao = d.estado === "aprovacao";
    const oferta = pode && d.estado === "pergunta" && !terminou;
    const editavel = oferta && !ocupado;
    if (aprovacao || (d.estado !== "pergunta" && !ocupado)) {
      campo.value = "";
      formAberto = false;
    }
    abrir.hidden = !oferta || formAberto || ocupado;
    abrir.setAttribute("aria-expanded", String(formAberto && oferta));
    form.hidden = !formAberto || !oferta || ocupado;
    campo.disabled = enviar.disabled = !editavel;
    acao.hidden = !url || oferta || ocupado;
    if (url) acao.href = url;
    else acao.removeAttribute("href");
    acao.textContent = aprovacao ? "Aprovar no Tucano" : "Abrir no Tucano";
    ajuda.hidden = !!url || oferta || ocupado || terminou;
    ajuda.textContent = aprovacao ? "Abra o Tucano para aprovar." : "Abra o Tucano para acompanhar a conversa.";
  }

  const api = (sufixo = "") => Andar.com("/api/ponte/tucano" + sufixo, andar);
  const opcoes = { cache: "no-store", credentials: "same-origin", signal: controle.signal };
  let timer, consulta;
  async function conferir() {
    try {
      const r = await fetch(api("?agente_id=" + encodeURIComponent(id)), opcoes);
      const info = r.ok ? await r.json() : null;
      pode = !!info?.pode_responder;
      csrf = typeof info?.csrf === "string" ? info.csrf : "";
      url = linkTucano(info?.url_tucano);
    } catch {
      pode = false;
    }
    if (controle.signal.aborted) return;
    atualizar(d);
    timer = setTimeout(conferir, 4000);
  }

  function mostrar(estado) {
    if (retorno.textContent !== RETORNO_TUCANO[estado]) retorno.textContent = RETORNO_TUCANO[estado];
    ocupado = TUCANO_EM_CURSO.has(estado);
    terminou = !ocupado;
    atualizar(d);
  }

  async function acompanhar(pedido, ate) {
    if (controle.signal.aborted) return;
    try {
      const r = await fetch(api("/resultado?pedido_id=" + encodeURIComponent(pedido)), opcoes);
      const info = r.ok ? await r.json() : null;
      if (controle.signal.aborted) return;
      if (info?.pedido_id === pedido && Object.hasOwn(RETORNO_TUCANO, info.estado)) {
        mostrar(info.estado);
        if (!ocupado) return;
      }
      if (r.status === 401 || r.status === 403 || r.status === 423) {
        mostrar("indeterminado");
        return;
      }
    } catch {}
    if (controle.signal.aborted) return;
    if (Date.now() >= ate) mostrar("indeterminado");
    else consulta = setTimeout(() => acompanhar(pedido, ate), 1500);
  }

  abrir.addEventListener("click", () => {
    formAberto = true;
    atualizar(d);
    campo.focus();
    marcarRolavel();
  });
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    if (ocupado || terminou || !pode || d.estado !== "pergunta" || !csrf) return;
    const texto = textoTucano(campo.value);
    if (!texto) {
      retorno.textContent = "Digite uma linha de até 1.000 caracteres, sem comandos ou caracteres invisíveis.";
      campo.focus();
      return;
    }
    const pedido = crypto.randomUUID(), ate = Date.now() + 55000;
    campo.value = "";
    mostrar("fila");
    retorno.focus({ preventScroll: true });
    try {
      const r = await fetch(api("/responder"), { ...opcoes, method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ pedido_id: pedido, agente_id: id, texto }) });
      if (controle.signal.aborted) return;
      if ([400, 401, 403, 404, 409, 413, 415, 423, 429, 503].includes(r.status)) {
        mostrar("recusado");
        if (r.status === 429) retorno.textContent = "Limite de envios atingido. Aguarde ou abra o Tucano.";
        return;
      }
    } catch {} // Em falha de transporte, só consultar o UUID. Nunca repetir o POST.
    acompanhar(pedido, ate);
  });

  fichaTucanoAtual = { id, andar, caixa, atualizar, parar() {
    campo.value = "";
    controle.abort();
    clearTimeout(timer);
    clearTimeout(consulta);
  } };
  atualizar(d);
  conferir();
  return caixa;
}

function renderFichaTerminal() {
  const f = $("ficha"), d = terminaisDaPonte().concat(window.Mesa?.agentes() || []).find(x => x.id === fichaTerm), sid = "terminal:" + fichaTerm;
  if (!d) { fecharFicha(); return; }   // o terminal fechou ou a ponte caiu
  const k = Vida.terminais().find(t => t.id === sid), nec = Vida.necessidades(k), amz = Vida.afinidades(d.id), dia = Ponte.dia(d.id).slice(-8).reverse();
  const pend = typeof Ponte.pendentes === "function" ? Ponte.pendentes(d.id) : [];
  const chave = [sid, d.nome, d.provedor, d.papel, d.estado, d.gerente, d.projeto, d.atividade, d.workspace, d.band, d.ajudantes, d.desde, seguir === sid,
    pend.map(p => p.id + p.enviando + p.erro + p.completo).join(","),
    nec && NECS_TERM.map(([n]) => nec[n]).join(","), amz.map(a => a.nome + a.valor).join(","), dia.length && dia[0].ts + "/" + dia.length].join("|");
  if (chave === assinaturaFicha) return;
  assinaturaFicha = chave;
  f.tabIndex = -1;
  const topo = elem("div", "ficha-topo"), nomes = elem("div");
  const h = elem("h2", null, d.nome); h.id = "ficha-nome";
  nomes.append(h, elem("p", "funcao", [d.provedor, d.papel].filter(Boolean).join(" · ")));
  const x = elem("button", "fechar", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar o cartão"); x.addEventListener("click", fecharFichaDoAtalho);
  topo.append(miniTerminal(d, situacaoTerminal(d) === "esp"), nomes, x);
  const recepc = f.classList.contains("ficha-recepc");
  const dl = elem("dl"), detalhe = recepc ? elem("dl", "ficha-detalhe") : null;
  const acrescentar = (destino, rot, conteudo) => { const dd = elem("dd"); dd.append(...conteudo); destino.append(elem("dt", null, rot), dd); };
  const linha = (rot, ...conteudo) => acrescentar(dl, rot, conteudo);
  const linhaDetalhe = detalhe ? (rot, ...conteudo) => acrescentar(detalhe, rot, conteudo) : linha;
  // no OpenBot o erro é a tarefa bloqueada do dono (a ponte só lê o quadro): a ficha não diz que ele "parou com um erro"
  const textoEstado = d.provedor === "OpenBot" && d.estado === "erro" ? "Tarefa bloqueada" : TEXTO_TERM[d.estado] || "Livre";
  const textoDia = e => (d.provedor === "OpenBot" && e.estado === "erro" ? "tarefa bloqueada" : (TEXTO_TERM[e.estado] || "").toLowerCase());
  linha("Estado", elem("span", `chip ${CLASSE_TERM[d.estado] || "livre"}`, textoEstado), ...(d.gerente ? [document.createTextNode(" "), elem("span", "chip hora-extra", ehTucano(d) ? "Chefe de setor" : "Maestro")] : []));
  if (d.projeto) linha("Projeto", document.createTextNode(d.projeto));
  if (d.atividade) linha("Fazendo", document.createTextNode(d.atividade));
  const onde = [Ponte.workspace(d.workspace), Ponte.band(d.workspace, d.band)].filter(Boolean).join(" · ");
  if (onde) linha("Workspace", document.createTextNode(onde));
  if (!fontePonte(d)) linha("Ajudantes", document.createTextNode(d.ajudantes ? String(d.ajudantes) : "Nenhum"));
  if (d.desde) linha("Desde", document.createTextNode(horaMin(Date.parse(d.desde))));
  if (nec) {
    const barras = elem("div", "term-necs");
    for (const [n, rot] of NECS_TERM) {
      const bar = elem("div", "amz-barra" + (nec[n] < 20 ? " baixa" : "")), enc = elem("span"), l = elem("div", "term-nec");
      bar.setAttribute("role", "meter"); bar.setAttribute("aria-label", rot);
      bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", "100"); bar.setAttribute("aria-valuenow", String(nec[n]));
      enc.style.width = `${nec[n]}%`; bar.append(enc);
      l.append(elem("span", null, rot), bar, elem("span", "amz-valor", String(nec[n]))); barras.append(l);
    }
    linhaDetalhe("Necessidades", barras);
  }
  const lista = (itens, vazio) => { if (!itens.length) return elem("span", "suave", vazio); const ul = elem("ul", "term-lista"); ul.append(...itens.map(t => elem("li", null, t))); return ul; };
  linhaDetalhe("Amizades", lista(amz.map(a => `${a.nome} · ${a.valor}`), "Nenhuma ainda"));
  linhaDetalhe("Hoje", lista(dia.map(e => `${horaMin(e.ts)} ${textoDia(e)}${e.ferramenta ? ` · ${e.ferramenta}` : ""}`), "Nada ainda hoje"));
  const acoes = elem("div", "acoes");
  const seg = elem("button", "botao fantasma seguir"); seg.type = "button"; seg.setAttribute("aria-pressed", String(seguir === sid));
  const ic = elem("span", "ic"); ic.append(iconeSvg("alvo")); seg.append(ic, document.createTextNode(seguir === sid ? "Seguindo" : "Seguir"));
  seg.addEventListener("click", () => { seguir = seguir === sid ? null : sid; renderFicha(); $("ficha").querySelector(".seguir").focus(); });
  const fe = elem("button", "botao fantasma", "Fechar"); fe.type = "button";
  fe.addEventListener("click", () => {
    if ($("ficha").classList.contains("ficha-recepc")) fecharFichaDoAtalho();
    else { fecharFicha(); focoNoMapa(); }
  });
  if (d.nativo) {
    const mesa = elem("button", "botao secundario", "Voltar à mesa");
    mesa.type = "button"; mesa.setAttribute("aria-haspopup", "dialog");
    mesa.addEventListener("click", () => Mesa.abrir(d.nome));
    acoes.append(mesa);
  }
  if ((d.provedor === "OpenBot" || d.provedor === "MausBot") && window.AcoesBots) {
    const bot = elem("button", "botao secundario", "Ações do " + d.provedor);
    bot.type = "button"; bot.setAttribute("aria-haspopup", "dialog");
    bot.addEventListener("click", () => AcoesBots.abrir(d.provedor));
    acoes.append(bot);
  }
  acoes.append(seg, fe);
  if (!ehTucano(d)) fecharFichaTucano();
  const decisao = ehTucano(d) ? fichaTucano(d) : blocoDecisao(d, false);
  const focoTucano = ehTucano(d) && decisao.contains(document.activeElement) ? document.activeElement : null;
  // o que a ponte lê de cada fonte: só leitura, e resolver é lá (a ficha não promete o que não faz)
  const ajuda = d.nativo ? "Agente local desta reunião. Seus registros ficam nesta aba." : d.provedor === "OpenBot" ? "A ponte só lê o quadro de tarefas da fila: o dono, o projeto liberado, o estado e a hora. Não é presença ao vivo, e resolver é no OpenBot."
    : d.provedor === "MausBot" ? "A ponte só lê o nome, o time e o estado dos bots. A conversa é no MausBot." : "Responder é no próprio terminal.";
  f.replaceChildren(topo, dl, decisao || elem("p", "term-ajuda", ajuda), acoes,
    ...(detalhe && detalhe.childNodes.length ? [detalhe] : []));
  if (focoTucano) focoTucano.focus({ preventScroll: true });   // decisão e ações junto do resumo; o resto depois
  requestAnimationFrame(marcarRolavel);
}

// ---------- vida social na ficha (contrato S, fatia 1): amizades pelo GET /api/social e "Mandar pro ringue" pelo POST
// /api/social/briga. É diversão: some sem o bloco social (servidor antigo), no modo sério, na demonstração e na Simulação.
const naSimulacao = () => ["data", "hora", "clima"].some(k => new URLSearchParams(location.search).has(k));
const CHEGADA_SIMULADA = naSimulacao();
const socialLigada = () => !!estado && !!estado.social && typeof estado.social === "object" && estado.social.serio !== true && !naSimulacao();
const nomeAgente = id => { const b = boneco(id); return b ? b.nome : (((estado && estado.agentes) || []).find(a => a.id === id) || {}).nome || "Agente"; };
let amizades = null, pedidoAmizades = 0, cenaVista = null, releitura = 0, releituraPlacar = 0, ringueDe = null, ringueOrigem = null;   // amizades: { id, d, erro, lida, v } da ficha aberta
async function carregarAmizades(id) {
  const n = ++pedidoAmizades;
  let r = null, d = null;
  try { r = await fetch(Andar.com(`api/social?agente=${encodeURIComponent(id)}`), { cache: "no-store", credentials: "same-origin" }); d = await r.json().catch(() => null); }
  catch (e) { r = null; }
  if (n !== pedidoAmizades || selecionado !== id) return;   // fechou ou trocou de agente enquanto esperava
  if (r && r.status === 401) { location.href = "/entrar"; return; }
  const ok = !!r && r.ok && !!d && Array.isArray(d.amigos) && Array.isArray(d.rivais);
  amizades = { id, d: ok ? d : null, erro: ok ? "" : r && r.status === 404 ? "sem" : "falhou", lida: performance.now(), v: ((amizades && amizades.v) || 0) + 1 };
  renderFicha();
}
// a cada leitura: relê as amizades da ficha aberta no fim de cada cena, de novo uns 70 s depois do fim (o servidor só conta a
// briga no passo seguinte, de 60 s) e a cada 60 s; o prazo sai da diferença para o social.agora, nunca do relógio da máquina
function vigiarSocial() {
  const c = socialLigada() && estado.social.cena, cena = c ? c.id : null, acabou = !!cenaVista && cenaVista !== cena;
  if (c && cena !== cenaVista) { const falta = Date.parse(c.fim) - Date.parse(estado.social.agora); if (Number.isFinite(falta)) releitura = releituraPlacar = performance.now() + falta + 70000; }
  cenaVista = cena;
  if (releituraPlacar && performance.now() >= releituraPlacar) { releituraPlacar = 0; if ($("dlg-placar").open) carregarPlacar(); }   // a briga entra no placar no passo seguinte
  if (Brincar.demo || $("ficha").hidden || !selecionado || !socialLigada()) return;   // na demonstração não há amizades (nada vai ao servidor)
  const tarde = releitura && performance.now() >= releitura;
  if (tarde) releitura = 0;
  if (!amizades || amizades.id !== selecionado || acabou || tarde || performance.now() - amizades.lida > 60000) carregarAmizades(selecionado);
}
function secaoAmizades(b) {
  const caixa = elem("div", "amizades"), a = amizades && amizades.id === b.id ? amizades : null;
  if (!a || !a.d) { caixa.append(elem("p", "suave", !a ? "Carregando…" : a.erro === "sem" ? "Nada para mostrar agora." : "Não deu para ler as amizades agora.")); return caixa; }
  const d = a.d, valor = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  if (Number.isFinite(d.media)) caixa.append(elem("p", "amz-media", `Média com a equipe: ${valor(d.media)} de 100`));
  const lista = (titulo, itens, vazio, tipo) => {
    caixa.append(elem("p", "amz-titulo", titulo));
    itens = itens.filter(it => it && typeof it.id === "string").slice(0, 3);
    if (!itens.length) { caixa.append(elem("p", "amz-vazio", vazio)); return; }
    const ul = elem("ul", `amz-lista ${tipo}`);
    for (const it of itens) { // barra e número: a informação não fica só na cor
      const v = valor(it.valor), barra = elem("span", "amz-barra"), cheio = elem("span"), num = elem("span", "amz-valor", String(v)), li = elem("li");
      cheio.style.width = `${v}%`; barra.append(cheio); barra.setAttribute("aria-hidden", "true"); num.append(elem("span", "oculto", " de 100"));
      li.append(elem("span", "amz-nome", nomeAgente(it.id)), barra, num); ul.append(li);
    }
    caixa.append(ul);
  };
  lista("Melhores amigos", d.amigos, "Ainda sem melhores amigos.", "amigos");
  lista("Rivais", d.rivais, "Nenhum rival por enquanto.", "rivais");
  const br = d.ultima_briga;
  caixa.append(elem("p", "amz-briga", br && typeof br.contra === "string"
    ? `Última briga hoje: ${br.venceu ? "venceu" : "perdeu para"} ${nomeAgente(br.contra)}${br.em ? ` às ${horaDe(br.em)}` : ""}.` : "Nenhuma briga hoje."));
  return caixa;
}
function motivoRingue(b) { // por que o botão está desabilitado agora ("" = pode mandar)
  if (Expediente.fora(Ceu.agora().h)) return "Fora do expediente: o ringue está fechado.";
  if (b.trabalho) return /^waiting_/.test(b.trabalho.status) ? `${b.nome} está esperando você agora.` : `${b.nome} está trabalhando agora.`;
  if (situacao(b) === "fora") return `${b.nome} não está no escritório agora.`;
  if (estado.social.cena) return estado.social.cena.tipo === "greve" ? "Tem greve na Sala comunal; o ringue espera." : "Já tem briga no ringue; espere acabar.";
  return "";
}
// seletor do par: só quem está livre e no escritório (o servidor confere de novo); Esc fecha e o foco volta ao botão
function abrirRingue(b, origem) {
  const d = $("dlg-ringue"); if (!d.showModal) return;
  ringueDe = b.id; ringueOrigem = origem;
  const livres = [...mundo.bonecos.values()].filter(o => o.id !== b.id && situacao(o) === "livres").sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  textoSe($("ringue-texto"), `Escolha quem enfrenta ${b.nome}. A briga começa em uns 15 segundos e aparece em todas as telas. É só diversão: não muda nada no trabalho dos agentes.`);
  $("ringue-lista").replaceChildren(...(livres.length ? livres.map(o => {
    const l = elem("label", "ringue-op"), i = elem("input"); i.type = "radio"; i.name = "rival"; i.value = o.id;
    l.append(i, mini(o.ap), elem("span", "ringue-nome", o.nome), elem("span", "ringue-onde", ondeEsta(o))); return l;
  }) : [elem("p", "suave", `Ninguém livre agora para enfrentar ${b.nome}.`)]));
  $("ringue-aviso").textContent = "";
  $("ringue-mandar").disabled = !livres.length;
  d.showModal();
  ($("ringue-lista").querySelector("input") || $("ringue-cancelar")).focus();
}
function aplicarCena(cena) { // a resposta do POST já traz a cena: a tela não espera a próxima leitura (que traz a mesma, pelo id)
  estado.social = { ...estado.social, cena };
  Vida.social(mundo, { v: 1, cena, eventos: [] });   // sem o "agora": o vida.js usa o desvio de relógio da última leitura
  renderFicha();
}
const ERROS_RINGUE = { origem: "Não deu para mandar desta página. Recarregue e tente de novo.", formato: "Não deu para mandar agora. Recarregue a página e tente de novo.",
  pedido: "Não deu para mandar agora. Recarregue a página e tente de novo." };
function textoErroRingue(r) {
  if (r.status === 0) return "Sem conexão com o escritório. Tente de novo.";
  const e = r.d && r.d.erro;
  return ERROS_RINGUE[e] || mensagemDe(r, r.status === 429 ? "O ringue já teve brigas demais hoje; volta amanhã."
    : r.status === 409 ? "O ringue não está livre agora. Tente daqui a pouco." : "Não deu para mandar pro ringue agora. Tente de novo.");
}
$("form-ringue").addEventListener("submit", async ev => {
  ev.preventDefault();
  const bt = $("ringue-mandar"), aviso = $("ringue-aviso"), rival = $("form-ringue").querySelector("input[name=rival]:checked");
  if (bt.disabled || bt.getAttribute("aria-disabled") === "true") return;   // sem envio duplo
  if (!rival) { aviso.textContent = "Escolha quem vai enfrentar."; return; }
  bt.setAttribute("aria-disabled", "true"); bt.textContent = "Mandando…"; aviso.textContent = "";
  const a = ringueDe, r = Brincar.demo ? Brincar.brigaDemo(a, rival.value) : await postarResposta("api/social/briga", { a, b: rival.value });   // demonstração: local, sem POST
  bt.removeAttribute("aria-disabled"); bt.textContent = "Mandar pro ringue";
  if (r.status === 401) { location.href = "/entrar"; return; }
  if (estado && estado.social && r.d && r.d.cena && typeof r.d.cena === "object") aplicarCena(r.d.cena);   // o 200 e o 409 "ocupado" trazem a cena
  if (r.status === 200) {
    textoSe($("social-anuncio"), `Gongo! ${nomeAgente(a)} e ${nomeAgente(rival.value)} vão para o ringue.`);
    $("dlg-ringue").close(); return;
  }
  if (r.d && r.d.erro === "modo_serio" && estado && estado.social) { estado.social.serio = true; renderFicha(); }
  aviso.textContent = textoErroRingue(r);
});
// ---------- placar do ringue (adendo da fatia 1c): ranking semanal, com o campeão da semana passada
const placarDaTela = () => (!naSimulacao() && estado && estado.social && estado.social.serio !== true && estado.social.placar) || null;   // null: "Ringue fechado"
let vencedorDito = null;
function anunciarVencedor() { // um aviso educado por cena, só quando o resultado chegou nesta tela
  const cs = mundo.cenaSocial;
  if (!cs || cs.fase !== "resultado" || !cs.vencedor || cs.id === vencedorDito) return;
  vencedorDito = cs.id;
  textoSe($("social-anuncio"), `${nomeAgente(cs.vencedor)} venceu ${nomeAgente(cs.vencedor === cs.a ? cs.b : cs.a)} no ringue.`);
}
let entregaDita = null, motoOuvida = null;
function anunciarEntrega() { // um aviso e um som por entrega, quando o pedido chega nesta tela (a campainha é do vida.js)
  const e = mundo.entrega;
  if (e && e.item === "pizza" && e.entregador && e.id !== motoOuvida) { motoOuvida = e.id; Som.evento("moto"); }   // o motoboy estacionou
  if (!e || e.fase !== "entregue" || e.id === entregaDita) return;
  entregaDita = e.id;
  setTimeout(() => Som.evento(`entrega_${e.item}`), 900);   // depois do "dim-dom"
  textoSe($("social-anuncio"), `Chegou o pedido da greve${typeof e.pedido === "string" && e.pedido ? `: ${paraLer(e.pedido)}` : ""}!`);
}
let placarOrigem = null, placarVez = 0, placarTimer = 0;
const semanaDe = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? `${Number(m[3])}/${Number(m[2])}` : ""; };
function abrirPlacar() {
  const d = $("dlg-placar"); if (!d.showModal || d.open) return;
  placarOrigem = document.activeElement;
  d.showModal(); $("placar-fechar").focus();
  carregarPlacar();
  clearInterval(placarTimer); placarTimer = setInterval(() => { if (d.open && !document.hidden) carregarPlacar(); }, 60000);   // a cada 60 s enquanto aberto
}
async function carregarPlacar() {
  const n = ++placarVez, aviso = $("placar-aviso"), corpo = $("placar-corpo");
  if (!socialLigada()) { $("placar-semana").textContent = ""; corpo.replaceChildren(); $("placar-tabela").hidden = true; $("placar-anterior").hidden = true; aviso.textContent = "Ringue fechado: o placar não aparece agora."; return; }
  let r = null, d = null;
  if (Brincar.demo) { r = { ok: true, status: 200 }; d = Brincar.placarDemo(); }   // demonstração: placar local, nada vai ao servidor
  else {
    aviso.textContent = "Carregando o placar…";
    try { r = await fetch(Andar.com("api/social/placar"), { cache: "no-store", credentials: "same-origin" }); d = await r.json().catch(() => null); } catch (e) { r = null; }
    if (n !== placarVez || !$("dlg-placar").open) return;
    if (r && r.status === 401) { location.href = "/entrar"; return; }
  }
  if (!r || !r.ok || !d || !Array.isArray(d.ranking)) { aviso.textContent = "Não deu para ler o placar agora. Tente de novo daqui a pouco."; return; }
  const num = v => Math.max(0, Math.round(Number(v) || 0)), linhas = d.ranking.filter(x => x && typeof x.id === "string" && boneco(x.id));
  const sem = semanaDe(d.semana);
  $("placar-semana").textContent = sem ? `Semana que começou na segunda, ${sem}. Só aparece quem está no escritório e já lutou.` : "Só aparece quem está no escritório e já lutou.";
  corpo.replaceChildren(...linhas.map((x, i) => {
    const tr = elem("tr"), seq = Math.round(Number(x.seq) || 0), cel = (txt, cls) => { const td = elem("td", cls, txt); tr.append(td); return td; };
    cel(String(i + 1), "pl-pos"); cel(nomeAgente(x.id), "pl-nome"); cel(String(num(x.v)), "pl-num"); cel(String(num(x.d)), "pl-num");
    const sq = cel("", "pl-seq");
    if (seq >= 2) { sq.append(elem("span", null, "🔥")); sq.firstChild.setAttribute("aria-hidden", "true"); sq.append(` ${seq}`, elem("span", "oculto", " vitórias seguidas")); }
    else if (seq <= -2) { sq.append(`−${-seq}`, elem("span", "oculto", " derrotas seguidas")); }
    else sq.textContent = "—";
    return tr;
  }));
  $("placar-tabela").hidden = !linhas.length;
  aviso.textContent = linhas.length ? "" : "Ninguém lutou nesta semana ainda.";
  const ant = d.anterior && typeof d.anterior.id === "string" && boneco(d.anterior.id) ? d.anterior : null;   // ausente: a linha some
  $("placar-anterior").hidden = !ant;
  if (ant) { // a coroa é enfeite: o leitor de tela lê só o texto
    const coroa = elem("span", null, "👑 "); coroa.setAttribute("aria-hidden", "true");
    $("placar-anterior").replaceChildren(coroa, `Campeão da semana passada: ${nomeAgente(ant.id)} (${num(ant.v)} ${num(ant.v) === 1 ? "vitória" : "vitórias"}, ${num(ant.d)} ${num(ant.d) === 1 ? "derrota" : "derrotas"}).`);
  }
}
// ---------- greve (fatia 2): o aviso em cima do mapa diz o motivo e atende o pedido pelo POST /api/social/greve/atender; no
// mapa, o clique nas plaquinhas faz o mesmo (brincar.js). Some sem social, no modo sério e na Simulação
let greveVista = null;
const salaDaGreve = () => (predio && predio.ringue && predio.ringue.sala && predio.ringue.sala.nome) || "Sala comunal";
const motivoGreve = g => (window.Vida && Vida.textoGreve ? String(Vida.textoGreve(Math.max(0, Math.round(Number(g.motivo) || 0))) || "") : "");
// "MAIS CAFÉ" -> "Mais café": o leitor de tela não soletra; sem a pontuação do fim ("PUFE JÁ!"), que a frase já põe a dela
const paraLer = t => (t.charAt(0) + t.slice(1).toLowerCase()).replace(/[!.]+$/, "");
function vigiarGreve() {
  const c = socialLigada() && estado.social.cena, g = c && c.tipo === "greve" && typeof c.id === "string" ? c : null, caixa = $("aviso-greve");
  if (!g) {
    if (!caixa.hidden && caixa.contains(document.activeElement)) tela.focus({ preventScroll: true });   // o foco não some com o aviso
    caixa.hidden = true; $("pular-greve").hidden = true; greveVista = null; return;
  }
  const motivo = motivoGreve(g), n = Array.isArray(g.participantes) ? g.participantes.length : 0;
  textoSe($("greve-motivo"), motivo ? `“${motivo}”` : "");
  if (motivo) $("greve-motivo").setAttribute("aria-label", paraLer(motivo)); else $("greve-motivo").removeAttribute("aria-label");   // em maiúsculas, alguns leitores soletram
  textoSe($("greve-texto"), `Greve na ${salaDaGreve()}`);
  caixa.hidden = false; $("pular-greve").hidden = false;
  if (g.id !== greveVista) { // um aviso por greve
    greveVista = g.id;
    textoSe($("social-anuncio"), `Greve na ${salaDaGreve()}! ${n > 1 ? `${n} agentes cruzaram os braços` : "Um agente cruzou os braços"}${motivo ? ` e ${n > 1 ? "pedem" : "pede"}: ${paraLer(motivo)}` : ""}.`);
  }
}
async function atenderGreve() {
  const c = socialLigada() && estado.social.cena, bt = $("greve-atender");
  if (!c || c.tipo !== "greve" || bt.getAttribute("aria-disabled") === "true") return;   // sem envio duplo
  bt.setAttribute("aria-disabled", "true");
  const r = Brincar.demo ? Brincar.atenderDemo(c.id) : await postarResposta("api/social/greve/atender", { id: c.id });   // demonstração: local
  bt.removeAttribute("aria-disabled");
  if (r.status === 401) { location.href = "/entrar"; return; }
  if (r.status === 200 || r.status === 404) { // 404: outra tela já atendeu, ou deu a hora; os grevistas se dispersam na hora
    if (estado.social && estado.social.cena && estado.social.cena.id === c.id) estado.social = { ...estado.social, cena: null };
    Vida.social(mundo, { v: 1, cena: null, eventos: [] });   // sem o "agora": o vida.js usa o desvio de relógio da última leitura
    vigiarGreve();
    textoSe($("social-anuncio"), r.status === 200 ? "Pedido atendido! A greve acabou." : "Essa greve já tinha acabado.");
    return;
  }
  if (r.d && r.d.erro === "modo_serio") { // o modo sério foi ligado em outra tela: os grevistas levantam já, e o leitor de tela sabe por quê
    if (estado.social) estado.social = { ...estado.social, serio: true, cena: null };
    Vida.social(mundo, { v: 1, serio: true, cena: null, eventos: [] });
    vigiarGreve();
    textoSe($("social-anuncio"), mensagemDe(r, "O modo sério está ligado: a vida social está pausada."));
    return;
  }
  textoSe($("social-anuncio"), r.status === 0 ? "Sem conexão com o escritório. Tente de novo." : mensagemDe(r, "Não deu para atender o pedido agora. Tente de novo."));
}
$("greve-atender").addEventListener("click", atenderGreve);
$("pular-greve").addEventListener("click", ev => { // atalho do topo (logo depois do "Ir para o conteúdo"): leva o foco direto ao botão
  ev.preventDefault();
  if ($("aviso-greve").hidden) return;
  $("greve-atender").scrollIntoView({ block: "nearest" }); $("greve-atender").focus();
});
$("placar-fechar").addEventListener("click", () => $("dlg-placar").close());
$("dlg-placar").addEventListener("click", ev => { if (ev.target === $("dlg-placar")) $("dlg-placar").close(); });   // clique no fundo escurecido
$("dlg-placar").addEventListener("close", () => { // Esc ou Fechar: para de reler e o foco volta para quem abriu
  clearInterval(placarTimer); placarVez++;
  const o = placarOrigem; placarOrigem = null;
  (o && o.isConnected && o !== document.body ? o : tela).focus();
});
$("ringue-cancelar").addEventListener("click", () => $("dlg-ringue").close());
$("dlg-ringue").addEventListener("click", ev => { if (ev.target === $("dlg-ringue")) $("dlg-ringue").close(); });   // clique no fundo escurecido
$("dlg-ringue").addEventListener("close", () => { // o foco volta ao botão; a ficha pode ter sido refeita enquanto o diálogo estava aberto,
  const o = ringueOrigem; ringueOrigem = null; ringueDe = null;   // e depois de um envio o botão novo vem desabilitado: o foco cai na ficha
  const bt = o && o.isConnected ? o : $("ficha").querySelector(".ringue");
  if ($("ficha").hidden) tela.focus(); else (bt && !bt.disabled ? bt : $("ficha")).focus();
});

// ---------- conversa do trabalho atual (contrato L, fase 1): só leitura pelo GET /api/conversa; texto puro, sem markdown
// nem autolink. Aparece no lugar da ficha; o nome de pessoas nunca vem do servidor, então quem não é agente aparece como "Pessoa".
const conversaLigada = () => !!config && !souMembro() && (config.conversas === "ler" || config.conversas === "responder") && !Brincar.demo
  && !["data", "hora", "clima"].some(k => new URLSearchParams(location.search).has(k));   // escondida na demonstração e na Simulação
const ERROS_CONVERSA = { 404: "Esta conversa não está disponível agora: a tarefa pode ter terminado.", 429: "Muitas leituras de conversa agora. Tente de novo em um minuto.",
  503: "O agentes.chat pediu uma pausa nas leituras. Tente de novo daqui a pouco.", 502: "O agentes.chat não respondeu agora. Tente de novo daqui a pouco." };
let pedidoConversa = 0;
function abrirConversa(b) {
  const c = $("conversa"), t = b.trabalho;
  const topo = elem("div", "conversa-topo"), nomes = elem("div");
  const volta = elem("button", "fechar", "←"); volta.type = "button"; volta.setAttribute("aria-label", "Voltar à ficha"); volta.addEventListener("click", () => fecharConversa(true));
  const h = elem("h2", null, "Conversa"); h.id = "conversa-titulo";
  nomes.append(h, elem("p", null, `${b.nome} · tarefa atual`));
  const x = elem("button", "fechar", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar a conversa"); x.addEventListener("click", () => { fecharFicha(); focoNoMapa(); });
  topo.append(volta, nomes, x);
  const aviso = elem("p", "conversa-estado"); aviso.setAttribute("role", "status");
  const lista = elem("ol", "conversa-lista"); lista.setAttribute("aria-label", "Mensagens, da mais antiga para a mais nova"); lista.tabIndex = 0;
  const pe = elem("div", "conversa-pe");
  const atualizar = elem("button", "botao fantasma", "Atualizar"); atualizar.type = "button"; atualizar.addEventListener("click", () => carregarConversa(b));
  const responder = elem("a", "botao", "Responder no agentes.chat"); responder.href = t.url; responder.target = "_blank"; responder.rel = "noopener";
  pe.append(atualizar, responder);
  c.replaceChildren(topo, aviso, lista, pe);
  $("ficha").hidden = true; c.hidden = false; c.focus({ preventScroll: true });
  carregarConversa(b);
}
function fecharConversa(voltar) {
  const c = $("conversa"); if (c.hidden) return;
  c.hidden = true; c.replaceChildren(); pedidoConversa++;   // uma leitura que ainda volte é descartada
  if (!voltar) return;
  if (boneco(selecionado)) { assinaturaFicha = ""; renderFicha(); $("ficha").hidden = false; ($("ficha").querySelector(".ver-conversa") || $("ficha")).focus(); }
  else focoNoMapa();   // o agente saiu da leitura enquanto a conversa estava aberta
}
function focoNoMapa() { tela.focus(); }
async function carregarConversa(b) {
  const n = ++pedidoConversa, c = $("conversa"), aviso = c.querySelector(".conversa-estado"), lista = c.querySelector(".conversa-lista"), bt = c.querySelector(".conversa-pe button");
  aviso.className = "conversa-estado"; aviso.textContent = "Carregando a conversa…"; lista.setAttribute("aria-busy", "true"); bt.disabled = true;
  let r = null, d = null;
  try { r = await fetch(Andar.com(`api/conversa?agente=${encodeURIComponent(b.id)}`), { cache: "no-store", credentials: "same-origin" }); d = await r.json().catch(() => null); }
  catch (e) { r = null; }
  if (n !== pedidoConversa) return;   // fechou ou pediu de novo enquanto esperava
  lista.removeAttribute("aria-busy"); bt.disabled = false;
  if (r && r.status === 401) { location.href = "/entrar"; return; }
  if (!r || !r.ok || !d || !Array.isArray(d.mensagens)) {
    const doServidor = d && typeof d.erro === "string" && d.erro.length <= 200 ? d.erro.charAt(0).toUpperCase() + d.erro.slice(1).replace(/\.?$/, ".") : "";
    aviso.className = "conversa-estado ruim"; aviso.textContent = doServidor || (r && ERROS_CONVERSA[r.status]) || "Não deu para ler a conversa agora. Tente de novo.";
    return;   // o que já estava na lista fica à vista
  }
  lista.replaceChildren(...d.mensagens.map(itemMensagem));
  const q = d.mensagens.length, lida = typeof d.atualizado === "string" && !isNaN(Date.parse(d.atualizado)) ? ` · lida às ${horaDe(d.atualizado)}` : "";
  aviso.textContent = q ? `${q} ${q === 1 ? "mensagem" : "mensagens"}${lida}` : "Ainda não há mensagens nesta conversa.";
  lista.scrollTop = lista.scrollHeight;   // a mais nova fica embaixo, à vista
}

// uma mensagem (ficha e página Conversas): texto puro, sempre por textContent
function itemMensagem(m) {
  const agente = m.autor === "agente", li = elem("li", `msg ${agente ? "de-agente" : "de-pessoa"}`), cab = elem("div", "msg-cabeca");
  cab.append(elem("strong", null, agente ? (typeof m.nome === "string" && m.nome ? m.nome : "Agente") : "Pessoa"));
  if (typeof m.hora === "string" && !isNaN(Date.parse(m.hora))) { const tm = elem("time", null, horaDe(m.hora)); tm.dateTime = m.hora; cab.append(tm); }
  const texto = typeof m.texto === "string" ? m.texto : "";
  li.append(cab, elem("p", texto ? "msg-texto" : "msg-texto vazio", texto || "sem texto: cartão ou anexo; veja no agentes.chat"));
  if (m.cortado === true) li.append(elem("p", "msg-nota", "Mensagem cortada; a inteira está no agentes.chat."));
  const anexos = Number.isInteger(m.anexos) && m.anexos > 0 ? m.anexos : 0;
  if (anexos) li.append(elem("p", "msg-nota", anexos === 1 ? "1 anexo, só no agentes.chat" : `${anexos} anexos, só no agentes.chat`));
  return li;
}

// ---------- página Conversas (contrato P) ---------------------------------------------
// A lista do dia vem pronta no /api/estado.conversas: ordenada, 7 campos, sem url nem canal. A conversa abre pelo id
// estável (GET /api/conversa?id=) e só é relida quando o item muda (run_id, status ou fim) com a página à vista, ou
// no "Atualizar": cada leitura conta no teto de 200 por dia, dividido com a ficha. Sem timer próprio.
const GRUPOS_CONV = [["Esperando você", s => /^waiting_/.test(s), "Ninguém esperando você agora."],
  ["Trabalhando", s => s === "running" || s === "still_running", "Ninguém trabalhando agora."],
  ["Terminadas hoje", s => s === "terminou", "Nenhuma tarefa terminou hoje."]];
const LED_CONV = { waiting_approval: "aprovacao", waiting_input: "pergunta", running: "trabalhando", still_running: "trabalhando", terminou: "fora" };
let convAberta = null, convLida = "", convDesenho = "", pedidoConv = 0;   // id aberto; versão do item na última leitura pedida; lista desenhada
const itensConv = () => (estado && Array.isArray(estado.conversas) ? estado.conversas.filter(i => i && typeof i.id === "string") : []);
const versaoConv = it => `${it.run_id}|${it.status}|${it.terminou_em}`;
const nomeConv = it => { const b = boneco(it.agente_id); return b ? b.nome : ((estado.agentes || []).find(a => a.id === it.agente_id) || {}).nome || "Agente"; };
const rotuloConv = it => (typeof it.rotulo === "string" && it.rotulo) || "Tarefa sem título";
const celularConv = () => matchMedia("(max-width: 760px)").matches;
function situacaoConv(it) {
  const desde = horaDe(it.desde), ate = horaDe(it.terminou_em);
  if (it.status === "terminou") return `Terminou${ate ? ` às ${ate}` : ""}${desde ? ` · começou às ${desde}` : ""}`;
  const t = { waiting_approval: "Esperando sua aprovação", waiting_input: "Esperando sua resposta", still_running: "Trabalhando há um tempo" }[it.status] || "Trabalhando";
  return desde ? `${t} · desde ${desde}` : t;
}
function fotoConv(it) {
  const b = boneco(it.agente_id);
  if (b) return mini(b.ap);
  const v = elem("span", "mini"); v.setAttribute("aria-hidden", "true"); return v;
}

// chamada a cada leitura do estado, ao entrar na tela e quando a aba volta a ficar visível
function paginaConversas() {
  const ligada = conversaLigada(), pronta = ligada && !!estado, itens = pronta ? itensConv() : [];
  $("conv-breve").hidden = ligada;   // desligada, demonstração e Simulação: o "em breve" de antes
  $("conv-reconectar").hidden = !(ligada && config.conversas === "responder" && config.pode_responder === false && !config.previa);   // a prévia nunca tem escrita
  $("conv-pagina").hidden = !itens.length; $("conv-vazio").hidden = !pronta || itens.length > 0;
  const n = f => itens.filter(i => f(i.status)).length, term = n(GRUPOS_CONV[2][1]);
  textoSe($("conv-resumo"), !ligada ? "Ler e responder os agentes por aqui ainda não está disponível." : !pronta ? "Carregando as conversas…"
    : !itens.length ? "Hoje · nenhuma conversa ainda"
    : `Hoje · ${n(GRUPOS_CONV[0][1])} esperando você · ${n(GRUPOS_CONV[1][1])} trabalhando · ${term} ${term === 1 ? "terminada" : "terminadas"}`);
  if (!pronta) return;
  // a lista só é refeita quando algo nela muda (o foco no item continua no lugar)
  const desenho = itens.map(i => `${i.id}|${versaoConv(i)}|${i.rotulo}|${i.desde}|${nomeConv(i)}`).join("\n") + `|${convAberta}`;
  if (desenho !== convDesenho) { convDesenho = desenho; desenharListaConv(itens); }
  if (!convAberta) { if (!$("conv-aberta").childElementCount) escolhaConv(); return; }
  const it = itens.find(i => i.id === convAberta);
  if (!it) { fecharConvPagina("Essa conversa saiu da lista de hoje (a lista recomeça à meia-noite e quando o serviço reinicia)."); return; }
  const st = $("conv-aberta").querySelector(".cp-status"); if (st) textoSe(st, situacaoConv(it));
  pintarCaixa(it);
  // o item mudou (tarefa nova, outro status, terminou): relê, mas só com a página à vista. A conversa só é montada de
  // novo quando a estrutura muda (virou terminada ou voltou a viver); no resto, o cabeçalho acompanha e a lista atual
  // fica até a leitura nova dar certo (numa pausa, a última leitura continua à vista)
  if (versaoConv(it) !== convLida && !document.hidden && !$("v-conversas").hidden) {
    if ($("conv-aberta").dataset.fim !== String(it.status === "terminou")) remontarConvAberta(it); else ajustarConvAberta(it);
    carregarConvPagina(it);
  }
}

function desenharListaConv(itens) {
  const lista = $("conv-lista"), focado = lista.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  lista.replaceChildren(...GRUPOS_CONV.map(([titulo, filtro, vazio]) => {
    const sel = itens.filter(i => filtro(i.status)), g = elem("section", "cp-grupo"), h = elem("h2", null, titulo);
    h.append(elem("b", null, String(sel.length))); g.append(h);
    if (!sel.length) { g.append(elem("p", "cp-vazio-grupo", vazio)); return g; }
    const ul = elem("ul");
    for (const it of sel) {
      const b = elem("button", "cp-item"), f = elem("span", "cp-foto"), rot = elem("span", "cp-rot"), nome = nomeConv(it);
      b.type = "button"; b.dataset.id = it.id;
      if (it.id === convAberta) b.setAttribute("aria-current", "true");
      f.append(fotoConv(it), elem("i", `led ${LED_CONV[it.status] || "trabalhando"}`));
      if (it.status === "waiting_approval") rot.append(elem("b", "selo-tipo aprovacao", "Aprovação"));
      if (it.status === "waiting_input") rot.append(elem("b", "selo-tipo pergunta", "Pergunta"));
      rot.append(elem("span", null, rotuloConv(it)));
      const hora = it.status === "terminou" ? (it.terminou_em ? `até ${horaDe(it.terminou_em)}` : "") : horaDe(it.desde);
      b.append(f, elem("span", "cp-nome", nome), elem("span", "cp-hora", hora), rot);
      b.setAttribute("aria-label", `${nome}: ${rotuloConv(it)}. ${situacaoConv(it)}`);
      b.addEventListener("click", () => abrirConvPagina(it.id));
      const li = elem("li"); li.append(b); ul.append(li);
    }
    g.append(ul); return g;
  }));
  if (focado) { const b = lista.querySelector(`[data-id="${CSS.escape(focado)}"]`); if (b) b.focus({ preventScroll: true }); }
}
// setas para cima e para baixo andam pela lista (o Tab também)
$("conv-lista").addEventListener("keydown", ev => {
  if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
  const bs = [...$("conv-lista").querySelectorAll(".cp-item")], i = bs.indexOf(document.activeElement);
  if (i < 0) return;
  ev.preventDefault(); bs[Math.max(0, Math.min(bs.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)))].focus();
});

function telaConv(t) { $("conv-pagina").dataset.tela = $("v-conversas").dataset.tela = t; }   // celular: lista ou conversa
function escolhaConv(nota) { // nada aberto: no computador, o convite à direita (no celular, só a lista aparece)
  const e = elem("div", "cp-escolha"), ic = elem("span", "ic ic-grande"); ic.dataset.icone = "balao"; ic.setAttribute("aria-hidden", "true");
  e.append(ic, elem("h2", null, "Escolha uma conversa"), elem("p", null, nota || "As que esperam você ficam em cima. A lista é só de hoje e recomeça à meia-noite."));
  $("conv-aberta").replaceChildren(e); pintarIcones(e);
}
function abrirConvPagina(id) {
  const it = itensConv().find(i => i.id === id); if (!it) return;
  convAberta = id; telaConv("conversa");
  for (const b of $("conv-lista").querySelectorAll(".cp-item")) { if (b.dataset.id === id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }
  convDesenho = convDesenho.replace(/\|[^|]*$/, `|${id}`);   // a lista já está certa: não precisa refazer
  montarConvAberta(it); carregarConvPagina(it);
  const sec = $("conv-aberta");
  if (celularConv()) sec.scrollIntoView({ block: "start" });
  sec.focus({ preventScroll: true });
}
function fecharConvPagina(nota) {
  if (!convAberta) return;
  const id = convAberta; convAberta = null; convLida = ""; pedidoConv++;   // uma leitura que ainda volte é descartada
  telaConv("lista"); escolhaConv(nota);
  for (const b of $("conv-lista").querySelectorAll(".cp-item[aria-current]")) b.removeAttribute("aria-current");
  convDesenho = convDesenho.replace(/\|[^|]*$/, "|null");
  const b = $("conv-lista").querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (b && celularConv()) { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); }   // volta ao item de onde saiu
}
function montarConvAberta(it) {
  const sec = $("conv-aberta"), fim = it.status === "terminou", nome = nomeConv(it);
  const topo = elem("div", "cp-topo"), v = elem("button", "cp-voltar", "←"), txt = elem("div"), h = elem("h2", null, `${nome} · ${rotuloConv(it)}`);
  v.type = "button"; v.setAttribute("aria-label", "Voltar às conversas"); v.addEventListener("click", () => fecharConvPagina());
  h.id = "conv-aberta-titulo"; txt.append(h, elem("p", "cp-status", situacaoConv(it)));
  topo.append(v, fotoConv(it), txt);
  const partes = [topo];
  if (fim) {
    const f = elem("p", "cp-fim"), t = elem("span"), ate = horaDe(it.terminou_em);
    t.append(elem("strong", null, `Tarefa terminada${ate ? ` às ${ate}` : ""}. `), "A conversa mostra só até o fim da tarefa; o que veio depois no canal não aparece aqui.");
    f.append(elem("i", "led fora"), t); partes.push(f);
  }
  const aviso = elem("p", "cp-aviso"); aviso.setAttribute("role", "status"); aviso.hidden = true;
  const est = elem("p", "conversa-estado"); est.setAttribute("role", "status");
  const lista = elem("ol", "conversa-lista"); lista.setAttribute("aria-label", "Mensagens, da mais antiga para a mais nova"); lista.tabIndex = 0;
  const pe = elem("div", "cp-pe");
  pe.append(caixaResposta(it));
  const ac = elem("div", "cp-acoes"), at = elem("button", "botao fantasma cp-atualizar", "Atualizar");
  at.type = "button"; at.addEventListener("click", () => {
    if (at.getAttribute("aria-disabled") === "true") return;   // carregando ou na pausa
    const i = itensConv().find(x => x.id === convAberta); if (i) carregarConvPagina(i);
  });
  const ext = elem("a", "botao secundario cp-externo", it.status === "waiting_approval" ? "Revisar no agentes.chat" : fim ? "Abrir no agentes.chat" : "Responder no agentes.chat");
  ext.target = "_blank"; ext.rel = "noopener"; ext.hidden = true;   // o link chega com a leitura (a lista não tem url)
  ac.append(at, ext); pe.append(ac);
  partes.push(aviso, est, lista, pe);
  sec.replaceChildren(...partes); sec.dataset.fim = String(fim); sec.dataset.run = "";
  pintarCaixa(it);
}
function remontarConvAberta(it) { // o foco que estava dentro da conversa volta para a peça equivalente (ou para a conversa)
  const sec = $("conv-aberta"), ativo = sec.contains(document.activeElement) ? document.activeElement : null;
  const classe = ativo && ["cp-atualizar", "cp-externo", "cp-voltar", "conversa-lista", "cp-texto", "cp-enviar", "cp-rapida"].find(c => ativo.classList.contains(c));
  const rapida = classe === "cp-rapida" ? [...sec.querySelectorAll(".cp-rapida")].indexOf(ativo) : -1;   // qual resposta pronta foi tocada
  const ta = sec.querySelector(".cp-texto"), rascunho = ta ? ta.value : "";   // o texto que estava sendo escrito não se perde
  montarConvAberta(it);
  if (rascunho) { sec.querySelector(".cp-texto").value = rascunho; contarResposta(); }
  const mesma = rapida >= 0 && sec.querySelectorAll(".cp-rapida")[rapida];
  const alvo = mesma && !mesma.closest("[hidden]") ? mesma : classe && sec.querySelector(`.${classe}:not([hidden]):not(:disabled)`);
  if (ativo) (alvo || sec).focus({ preventScroll: true });
}
function ajustarConvAberta(it) { // mesma estrutura: só o título, o status, a caixa e o rótulo do link
  const sec = $("conv-aberta"), h = sec.querySelector("#conv-aberta-titulo");
  if (h) textoSe(h, `${nomeConv(it)} · ${rotuloConv(it)}`);
  pintarCaixa(it);
}
async function carregarConvPagina(it) {
  const n = ++pedidoConv, sec = $("conv-aberta"), est = sec.querySelector(".conversa-estado"), aviso = sec.querySelector(".cp-aviso");
  const lista = sec.querySelector(".conversa-lista"), bt = sec.querySelector(".cp-atualizar"), ext = sec.querySelector(".cp-externo");
  if (!est) return;
  convLida = versaoConv(it);   // mesmo se falhar: a releitura automática só volta quando o item mudar de novo (orçamento)
  est.textContent = "Carregando a conversa…"; lista.setAttribute("aria-busy", "true"); bt.setAttribute("aria-disabled", "true");
  pintarCaixa(it);
  let r = null, d = null;
  try { r = await fetch(Andar.com(`api/conversa?id=${encodeURIComponent(it.id)}`), { cache: "no-store", credentials: "same-origin" }); d = await r.json().catch(() => null); }
  catch (e) { r = null; }
  if (n !== pedidoConv) return;   // fechou ou pediu de novo enquanto esperava
  lista.removeAttribute("aria-busy"); bt.removeAttribute("aria-disabled");
  const atual = itensConv().find(x => x.id === it.id) || it;
  if (r && r.status === 401) { if (!sec.querySelector(".cp-texto").value) location.href = "/entrar"; else avisoEnvio("ruim", "Sua sessão acabou. Copie o texto e entre de novo."); return; }   // com rascunho, não some com ele
  const tinha = lista.childElementCount > 0;
  if (!r || !r.ok || !d || !Array.isArray(d.mensagens)) {
    const doServidor = d && typeof d.erro === "string" && d.erro.length <= 200 ? d.erro.charAt(0).toUpperCase() + d.erro.slice(1).replace(/\.?$/, ".") : "";
    const pausa = !!r && (r.status === 503 || r.status === 429), dia = pausa && r.status === 429 && /hoje/i.test(doServidor);
    aviso.hidden = false; aviso.className = `cp-aviso${dia ? " neutro" : pausa ? "" : " ruim"}`;   // pausa: âmbar; teto do dia: neutro
    aviso.textContent = (doServidor || (r && ERROS_CONVERSA[r.status]) || "Não deu para ler a conversa agora. Tente de novo.")
      + (tinha ? " A conversa abaixo é a última leitura." : "") + (dia ? " Dá para ler no agentes.chat." : "");
    est.textContent = tinha ? est.dataset.ultima || "" : "";
    if (pausa) { bt.setAttribute("aria-disabled", "true"); setTimeout(() => { if (n === pedidoConv) bt.removeAttribute("aria-disabled"); }, 60000); }   // espera antes de pedir de novo
    pintarCaixa(atual);
    return;   // o que já estava na lista fica à vista
  }
  aviso.hidden = true;
  if (typeof d.url === "string" && /^https:\/\//.test(d.url)) { ext.href = d.url; ext.hidden = false; }
  sec.dataset.run = it.run_id;   // o envio leva o run_id da conversa que está à vista
  pintarCaixa(atual);
  const ta = sec.querySelector(".cp-texto");
  if (sec.dataset.focarTexto && !ta.disabled && (document.activeElement === sec || document.activeElement === document.body)) ta.focus({ preventScroll: true });
  delete sec.dataset.focarTexto;
  const fim = d.ate != null, itens = d.mensagens.map(itemMensagem);   // ate: terminada, já cortada no fim da tarefa (A1)
  if (fim && itens.length) { const ate = horaDe(it.terminou_em); itens.push(elem("li", "cp-corte", `Fim da tarefa${ate ? ` · ${ate}` : ""}`)); }
  lista.replaceChildren(...itens);
  const q = d.mensagens.length, lida = typeof d.atualizado === "string" && !isNaN(Date.parse(d.atualizado)) ? ` · lida às ${horaDe(d.atualizado)}` : "";
  est.textContent = est.dataset.ultima = q ? `${q} ${q === 1 ? "mensagem" : "mensagens"}${lida}`
    : fim ? "As mensagens desta tarefa já saíram das 20 mais recentes do canal; veja no agentes.chat." : "Ainda não há mensagens nesta conversa.";
  lista.scrollTop = lista.scrollHeight;   // a mais nova fica embaixo, à vista
}
// a aba voltou a ficar visível: se o item aberto mudou enquanto ela estava escondida, relê agora
// a aba voltou (o navegador segura o setInterval de aba escondida): relê já, e um pedido respondido em outro aparelho sai
document.addEventListener("visibilitychange", () => { if (!document.hidden) { luzDeVolta = true; buscar(); } });

// ---------- resposta pela página Conversas (fase R) -------------------------------------
// O modo resposta vive no servidor (1 h renovada a cada envio, teto de 8 h, só nesta sessão do navegador): o navegador só
// mostra o tempo que o /api/estado manda e a contagem local preenche os 10 s entre as leituras. A senha abre o modo e
// nunca é guardada. Uma caixa só, na página; a ficha leva até ela. Os erros das rotas novas vêm como {erro, mensagem}.
const RESPOSTA_MAX = 2000;   // depois da limpeza do servidor; o corpo do POST vai até 8 KB
const respostaLigada = () => conversaLigada() && config.conversas === "responder" && config.pode_responder === true;
let modoAte = 0, modoMudou = 0;   // performance.now() em que o modo fecha (0: fechado); quando ele mudou aqui por último
function modoDoServidor(m, pedido) {
  if (pedido < modoMudou) return;   // leitura pedida antes de abrir ou fechar aqui: já está velha
  const resta = m && Number.isFinite(m.resta_s) && Number.isFinite(m.teto_s) ? Math.min(m.resta_s, m.teto_s) : 0;
  modoAte = resta > 0 ? performance.now() + resta * 1000 : 0;
  pintarSelo();
}
const modoAberto = () => modoAte > performance.now();
function pintarSelo() {
  const s = $("modo-resposta"), resta = modoAte - performance.now(), aberto = resta > 0 && respostaLigada();
  if (!aberto && !s.hidden && s.contains(document.activeElement)) $("principal").focus({ preventScroll: true });   // o foco não cai no body
  s.hidden = !aberto; document.body.classList.toggle("modo-aberto", aberto);   // celular: a conversa aberta desconta o selo
  if (aberto) textoSe($("modo-tempo"), resta < 60000 ? "fecha em menos de 1 min" : `fecha em ${Math.floor(resta / 60000)} min`);
}
setInterval(pintarSelo, 1000);
$("modo-fechar").addEventListener("click", async () => {
  const bt = $("modo-fechar");
  if (bt.getAttribute("aria-disabled") === "true") return;
  bt.setAttribute("aria-disabled", "true");
  const r = await postarResposta("api/conversa/modo/fechar", {});
  bt.removeAttribute("aria-disabled");
  if (r.status !== 200) { $("modo-anuncio").textContent = r.status === 401 ? "Sua sessão acabou; o modo resposta já está fechado." : "Não deu para fechar o modo agora. Tente de novo."; if (r.status !== 401) return; }
  else $("modo-anuncio").textContent = "Modo resposta fechado. O próximo envio pede a senha.";
  modoMudou = performance.now(); modoAte = 0;
  const ta = $("conv-aberta").querySelector(".cp-texto");
  if (ta && !ta.disabled && !$("v-conversas").hidden) ta.focus({ preventScroll: true }); else $("principal").focus({ preventScroll: true });
  pintarSelo();
});

async function postarResposta(url, corpo) {   // POST same-origin com JSON exato (o navegador manda o Origin); status 0: sem conexão
  try {
    const r = await fetch(Andar.com(url), { method: "POST", cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    return { status: r.status, d: await r.json().catch(() => null) };
  } catch (e) { return { status: 0, d: null }; }
}
const mensagemDe = (r, padrao) => (r.d && typeof r.d.mensagem === "string" && r.d.mensagem && r.d.mensagem.length <= 300 ? r.d.mensagem.charAt(0).toUpperCase() + r.d.mensagem.slice(1).replace(/\.?$/, ".") : padrao);
function chaveEnvio() {   // uma nova por mensagem (vira a idempotency_key no servidor)
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;   // uuid4 fora de contexto seguro
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// diálogo da senha: resolve true quando o servidor abriu o modo; o campo é limpo logo depois de ler
let senhaFim = null;
function pedirSenha() {
  const d = $("dlg-senha");
  if (!d.showModal) return Promise.resolve(false);
  if (senhaFim) return Promise.resolve(false);   // já está aberto
  $("senha-aviso").textContent = ""; $("senha-campo").value = ""; $("senha-usuario").value = (estado && estado.usuario) || "";
  d.showModal(); $("senha-campo").focus();
  return new Promise(res => { senhaFim = res; });
}
function fecharSenha(ok) {
  const f = senhaFim; senhaFim = null;
  $("senha-campo").value = "";
  if ($("dlg-senha").open) $("dlg-senha").close();
  if (f) f(ok);
}
$("dlg-senha").addEventListener("close", () => fecharSenha(false));   // Esc (cancel do próprio <dialog>)
$("senha-cancelar").addEventListener("click", () => fecharSenha(false));
$("form-senha").addEventListener("submit", async ev => {
  ev.preventDefault();
  const campo = $("senha-campo"), bt = $("senha-abrir"), aviso = $("senha-aviso"), senha = campo.value;
  if (bt.getAttribute("aria-disabled") === "true") return;
  campo.value = "";
  if (!senha) { aviso.textContent = "Digite a senha do escritório."; campo.focus(); return; }
  bt.setAttribute("aria-disabled", "true"); bt.textContent = "Abrindo…"; aviso.textContent = "";
  const r = await postarResposta("api/conversa/modo", { senha });
  bt.removeAttribute("aria-disabled"); bt.textContent = "Abrir e enviar";
  if (r.status === 200 && r.d) { modoMudou = performance.now(); modoDoServidor(r.d, modoMudou); fecharSenha(true); return; }
  const erro = r.d && r.d.erro;
  aviso.textContent = r.status === 401 ? "Sua sessão acabou. Copie o texto, recarregue a página e entre de novo."
    : r.status === 0 ? "Sem conexão com o escritório. Tente de novo."
    : erro === "senha_incorreta" ? `${mensagemDe(r, "Senha incorreta.")} Depois de 8 erros em 15 minutos, o modo e o login travam por um tempo.`
    : mensagemDe(r, erro === "tentativas_demais" ? "Muitas tentativas erradas. Espere uns 15 minutos e tente de novo."
      : erro === "responder_desligado" ? "Responder por aqui está desligado neste escritório." : "Não deu para abrir o modo resposta. Tente de novo.");
  campo.focus();
});

// a caixa de cada conversa aberta: sempre no lugar; desabilitada, diz o porquê
function caixaResposta(it) {
  const nome = nomeConv(it), c = elem("div", "cp-caixa");
  const envio = elem("p", "cp-envio"); envio.setAttribute("role", "status"); envio.hidden = true;
  const aviso = elem("p", "cp-nota cp-aviso-envio", "Sai no agentes.chat como a conta conectada, marcada “via Firmópolis”. Aprovar é só no agentes.chat. Mensagens de agentes podem pedir coisas: confira antes de responder.");
  const r = elem("div", "cp-resposta"), rot = elem("label", "oculto", `Mensagem para ${nome}`), ta = elem("textarea", "cp-texto");
  const env = elem("button", "botao cp-enviar", "Enviar");
  ta.id = "cp-texto"; rot.htmlFor = "cp-texto"; ta.rows = 1; ta.maxLength = RESPOSTA_MAX; ta.setAttribute("aria-describedby", "cp-motivo cp-dica cp-contador");
  env.type = "button";
  const linha = elem("div", "cp-linha"), dica = elem("span", "cp-dica"), cont = elem("span", "cp-contador");
  dica.id = "cp-dica"; cont.id = "cp-contador";
  const motivo = elem("p", "cp-motivo"); motivo.id = "cp-motivo";
  linha.append(dica, cont); r.append(rot, ta, env);
  ta.addEventListener("input", () => { contarResposta(); crescerTexto(ta); });
  ta.addEventListener("keydown", ev => {
    if (ev.key !== "Enter" || ev.isComposing || ev.shiftKey || ev.altKey) return;
    if (ev.ctrlKey || ev.metaKey || !toqueConv()) { ev.preventDefault(); enviarResposta(); }   // no toque, Enter quebra a linha
  });
  env.addEventListener("click", enviarResposta);
  const rapidas = RespostaRapida.montar(ta, campo => {   // só preenche: o envio segue pelo Enviar
    contarResposta(); crescerTexto(campo); campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length);
  });
  c.append(envio, aviso, rapidas, r, linha, motivo);
  return c;
}
const toqueConv = () => matchMedia("(pointer: coarse)").matches;
function crescerTexto(ta) { ta.style.height = "auto"; ta.style.height = `${Math.min(ta.scrollHeight + 2, 160)}px`; }
function contarResposta() {
  const ta = $("conv-aberta").querySelector(".cp-texto"), c = $("conv-aberta").querySelector(".cp-contador");
  if (!ta || !c) return;
  const n = ta.value.length;
  textoSe(c, `${n.toLocaleString("pt-BR")} / ${RESPOSTA_MAX.toLocaleString("pt-BR")}`);
  c.classList.toggle("perto", n > RESPOSTA_MAX - 200);
}
function motivoCaixa(it, sec) { // "" quando dá para enviar
  if (!respostaLigada()) return config.conversas === "responder" ? "Responder por aqui não está disponível agora (a conexão com o agentes.chat é só de leitura). Use o agentes.chat."
    : "Responder por aqui está desligado neste escritório. Use o agentes.chat.";
  if (it.status === "waiting_approval") return "Pedido de aprovação: revise no agentes.chat.";
  if (it.status === "running" || it.status === "still_running") return "Espere o agente terminar para responder, ou mande no agentes.chat.";
  if (it.responder !== true) return "Esta conversa só recebe mensagens no agentes.chat (por enquanto, só as conversas diretas aceitam resposta por aqui).";
  if (sec.dataset.run !== it.run_id) return sec.querySelector(".conversa-lista[aria-busy]") ? "Carregando a conversa…" : "A conversa mudou. Atualize para responder.";
  return "";
}
function pintarCaixa(it) {
  const sec = $("conv-aberta"), ta = sec.querySelector(".cp-texto");
  if (!ta) return;
  const motivo = motivoCaixa(it, sec), pode = !motivo, enviando = sec.dataset.enviando === "1";
  const env = sec.querySelector(".cp-enviar"), ext = sec.querySelector(".cp-externo"), dica = sec.querySelector(".cp-dica");
  if (!pode && !enviando && document.activeElement === ta) sec.focus({ preventScroll: true });   // a caixa vai desabilitar: o foco não cai no body
  if (!enviando) { ta.disabled = !pode; env.disabled = !pode; }
  ta.placeholder = pode ? `Escreva para ${nomeConv(it)}…` : "Indisponível nesta conversa";   // o motivo inteiro fica logo abaixo
  textoSe(sec.querySelector(".cp-motivo"), motivo); sec.querySelector(".cp-motivo").hidden = pode;
  sec.querySelector(".cp-aviso-envio").hidden = sec.querySelector(".cp-linha").hidden = sec.querySelector(".cp-rapidas").hidden = !pode;
  textoSe(dica, toqueConv() ? "Toque em Enviar para mandar" : "Enter envia · Shift+Enter quebra a linha");
  contarResposta();
  if (ext) textoSe(ext, pode ? "Mandar imagem ou arquivo no agentes.chat" : it.status === "waiting_approval" ? "Revisar no agentes.chat" : it.status === "terminou" ? "Abrir no agentes.chat" : "Responder no agentes.chat");
}
function avisoEnvio(tipo, texto, link) { // link: "Abrir no agentes.chat" na thread, quando o envio só pode sair por lá
  const p = $("conv-aberta").querySelector(".cp-envio"); if (!p) return;
  p.className = `cp-envio ${tipo}`; p.textContent = texto; p.hidden = !texto;
  if (link) { const a = elem("a", null, "Abrir no agentes.chat"); a.href = link; a.target = "_blank"; a.rel = "noopener"; p.append(" ", a); }
}
const ERROS_ENVIO = { 400: "A mensagem não foi aceita. Confira o texto (de 1 a 2.000 caracteres) e tente de novo.",
  403: "Responder por aqui está desligado neste escritório.", 404: "Essa conversa saiu da lista de hoje. Mande no agentes.chat.",
  409: "A conversa mudou desde que você abriu. Atualize para ver o estado atual.", 429: "Limite de envios: até 5 por minuto e 50 por dia. Tente de novo daqui a pouco.",
  503: "O agentes.chat pediu uma pausa nos envios. Tente de novo em alguns minutos.", 502: "O agentes.chat não confirmou o envio; ela pode ter saído. Confira a conversa antes de mandar de novo.",
  0: "Sem resposta do escritório; a mensagem pode ter saído. Confira a conversa antes de mandar de novo." };
// a última tentativa sem 200: o mesmo envio (mesmo item, run_id e texto) repete a chave, para um 502 ou uma queda de
// conexão seguidos de um novo clique não duplicarem a mensagem; chave nova só depois de um 200 ou com outro texto ou item
let tentativaResp = null;
async function enviarResposta() {
  const sec = $("conv-aberta"), ta = sec.querySelector(".cp-texto"), env = sec.querySelector(".cp-enviar");
  const it = itensConv().find(x => x.id === convAberta);
  if (!ta || !it || sec.dataset.enviando === "1" || ta.disabled) return;   // sem envio duplo
  const texto = ta.value.trim();
  if (!texto) { avisoEnvio("ruim", "Escreva a mensagem antes de enviar."); ta.focus(); return; }
  if (!modoAberto() && !(await pedirSenha())) { ta.focus(); return; }   // cancelou a senha: o texto fica
  const t = tentativaResp, mesmo = t && t.id === it.id && t.run_id === sec.dataset.run && t.texto === texto;
  const corpo = { id: it.id, run_id: sec.dataset.run, texto, chave: mesmo ? t.chave : chaveEnvio() };
  tentativaResp = { ...corpo };
  const ocupado = sim => {
    sec.dataset.enviando = sim ? "1" : ""; ta.readOnly = sim; textoSe(env, sim ? "Enviando…" : "Enviar");
    if (sim) env.setAttribute("aria-disabled", "true"); else env.removeAttribute("aria-disabled");   // aria-disabled: o foco fica no botão
  };
  ocupado(true); avisoEnvio("", "");
  let r = await postarResposta("api/conversa/responder", corpo);
  if (r.status === 403 && r.d && r.d.erro === "modo_fechado") { // o modo venceu no servidor: senha de novo e o MESMO envio, com a mesma chave
    modoMudou = performance.now(); modoAte = 0; pintarSelo();
    ocupado(false);
    if (!(await pedirSenha())) { avisoEnvio("neutro", "O modo resposta fechou. A mensagem não saiu; ela continua na caixa."); ta.focus(); return; }
    ocupado(true);
    r = await postarResposta("api/conversa/responder", corpo);
  }
  if (r.status === 200) tentativaResp = null;
  if (convAberta !== it.id) return;   // saiu da conversa enquanto enviava: a caixa é outra
  ocupado(false);
  if (r.status === 200) {
    if (r.d) { modoMudou = performance.now(); modoDoServidor(r.d, modoMudou); }
    ta.value = ""; crescerTexto(ta); contarResposta();
    avisoEnvio("ok", `Mensagem enviada às ${horaDe(new Date().toISOString())}. Para ver a resposta, use Atualizar (ou abra no agentes.chat).`);
    buscar();   // o servidor já tirou o pedido de "Esperando você": o painel e o mapa acompanham sem esperar os 10 s
    ta.focus({ preventScroll: true });
    const reler = () => { const atual = itensConv().find(x => x.id === it.id); if (atual && convAberta === it.id) carregarConvPagina(atual); };
    reler();
    setTimeout(() => { if (!document.hidden && !$("v-conversas").hidden) reler(); }, 20000);   // uma releitura a mais por envio (teto do dia: 50 envios)
    return;
  }
  if (r.status === 401) { avisoEnvio("ruim", "Sua sessão acabou. Copie o texto e entre de novo; a mensagem não saiu."); return; }
  const erro = r.d && r.d.erro;
  if (erro === "modo_fechado") { modoMudou = performance.now(); modoAte = 0; pintarSelo(); }
  const neutro = r.status === 429 || r.status === 503;
  const ext = $("conv-aberta").querySelector(".cp-externo"), soLa = erro === "sem_thread" || erro === "tipo_nao_liberado";   // T1: canal só no agentes.chat
  avisoEnvio(neutro || soLa ? "neutro" : "ruim", mensagemDe(r, soLa ? "Mande esta no agentes.chat." : ERROS_ENVIO[r.status] || "A mensagem não saiu. Tente de novo."),
    soLa && ext && !ext.hidden ? ext.href : "");
  if (r.status === 409 || r.status === 404) buscar();   // o estado novo ajusta a caixa (e o motivo, se ela fechar)
  ta.focus({ preventScroll: true });
}
// ficha do agente: o item de hoje que aceita resposta (o da tarefa atual; sem tarefa, o último terminado)
function itemParaResponder(b) {
  if (!respostaLigada()) return null;
  const t = b.trabalho;
  return itensConv().find(i => i.agente_id === b.id && i.responder === true && (!t || i.run_id === t.run_id)) || null;
}
function irParaResposta(id) {
  fecharFicha();
  if (location.hash !== "#conversas") { location.hash = "#conversas"; rota(); }
  if (convAberta !== id) abrirConvPagina(id);
  const sec = $("conv-aberta"), ta = sec.querySelector(".cp-texto");
  if (ta && !ta.disabled) ta.focus({ preventScroll: true }); else { sec.dataset.focarTexto = "1"; sec.focus({ preventScroll: true }); }   // abre o texto quando a leitura chegar
}

// ---------- busca por nome -----------------------------------------------------------
let buscaIds = null, buscaAtivo = -1;
const normalizar = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
let contaFavoritos = "", favoritos = [], editandoFavoritos = false, desenhoFavoritos = "", abrindoFavorito = false;

function chaveContaFavoritos() {
  const usuario = estado?.usuario;
  if (!config || Brincar.demo || config.demo || typeof usuario !== "string" || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(usuario)) return "";
  // O localStorage já é isolado por origem. A base configurada identifica a instalação, sem usar a marca do andar.
  return "firmopolis:favoritos:" + JSON.stringify([config.base || "", usuario]);
}
const chaveFavorito = a => JSON.stringify([a.andar, a.sala]);
function favoritosDaConta() {
  const chave = chaveContaFavoritos();
  if (chave === contaFavoritos) return favoritos;
  contaFavoritos = chave;
  favoritos = [];
  if (chave) try {
    const lidos = JSON.parse(localStorage.getItem(chave));
    if (Array.isArray(lidos)) favoritos = lidos.filter(a => a && Andar.valido(a.andar)
      && (a.sala === undefined || (typeof a.sala === "string" && a.sala.length > 0)))
      .map(a => a.sala === undefined ? { andar: a.andar } : { andar: a.andar, sala: a.sala });
  } catch (e) { /* armazenamento bloqueado ou lista ilegível: vale a lista em memória */ }
  return favoritos;
}

function opcoesFavoritos() {
  const salvos = new Set(favoritosDaConta().map(chaveFavorito));
  if (!contaFavoritos || trocando || estadoAndar !== Andar.atual) return [];
  const opcoes = andares.map(a => ({ andar: a.id, nome: a.nome }));
  if (predio && andares.some(a => a.id === Andar.atual)) {
    const salas = new Map([...predio.salas, ...predio.baixo].filter(s => s.chave).map(s => [s.chave, s]));
    for (const s of salas.values()) opcoes.push({ andar: Andar.atual, sala: s.chave, nome: s.nome });
  }
  return opcoes.map(a => ({ ...a, salvo: salvos.has(chaveFavorito(a)) }));
}

function alternarFavorito(alvo) {
  const id = chaveFavorito(alvo), opcao = opcoesFavoritos().find(a => chaveFavorito(a) === id);
  if (!opcao) return;
  if (opcao.salvo) favoritos = favoritos.filter(a => chaveFavorito(a) !== id);
  else favoritos.push(alvo.sala === undefined ? { andar: alvo.andar } : { andar: alvo.andar, sala: alvo.sala });
  try { localStorage.setItem(contaFavoritos, JSON.stringify(favoritos)); } catch (e) { /* fica nesta visita */ }
  return opcao;
}

function desenharFavoritos() {
  const painel = $("busca-painel"), secao = $("busca-favoritos"), lista = $("favoritos-lista");
  if (painel.hidden) return;
  const opcoes = opcoesFavoritos(), visiveis = editandoFavoritos ? opcoes : opcoes.filter(a => a.salvo);
  const desenho = JSON.stringify([contaFavoritos, editandoFavoritos, !!opcoes.length, visiveis]);
  if (desenho === desenhoFavoritos) return;   // a releitura do mapa não arranca o foco de um botão
  desenhoFavoritos = desenho;
  const emFoco = document.activeElement, chaveFoco = lista.contains(emFoco) ? emFoco.dataset.favorito : null;
  const editar = $("favoritos-editar");
  secao.hidden = !opcoes.length;
  editar.textContent = editandoFavoritos ? "Concluir" : visiveis.length ? "Editar" : "Adicionar";
  editar.setAttribute("aria-label", editandoFavoritos ? "Concluir edição de favoritos" : (visiveis.length ? "Editar favoritos" : "Adicionar favoritos"));
  $("favoritos-vazio").hidden = !!visiveis.length;
  let devolverFoco;
  lista.replaceChildren(...visiveis.map(a => {
    const li = elem("li"), botao = elem("button", "favorito");
    botao.type = "button"; botao.dataset.favorito = chaveFavorito(a);
    const tipo = a.sala === undefined ? "Andar" : "Sala";
    if (editandoFavoritos) {
      botao.setAttribute("aria-pressed", String(a.salvo));
      botao.setAttribute("aria-label", `${a.nome} · ${tipo}`);
    }
    botao.append(elem("span", "favorito-nome", a.nome), elem("span", "favorito-tipo", tipo));
    if (editandoFavoritos) botao.append(elem("span", "favorito-acao", a.salvo ? "Remover" : "Adicionar"));
    botao.addEventListener("click", () => {
      botao.focus({ preventScroll: true });
      if (!editandoFavoritos) { abrirFavorito(a); return; }
      const mudou = alternarFavorito(a);
      desenharFavoritos();
      if (mudou) anunciarFavorito(mudou.salvo ? "Favorito removido." : "Favorito adicionado.");
    });
    if (botao.dataset.favorito === chaveFoco) devolverFoco = botao;
    li.append(botao); return li;
  }));
  if (chaveFoco || (secao.hidden && secao.contains(emFoco))) (devolverFoco || (secao.hidden ? $("busca") : editar)).focus();
}

async function abrirFavorito(alvo) {
  if (abrindoFavorito) return;
  const conta = chaveContaFavoritos(), disponivel = () => andares.some(a => a.id === alvo.andar);
  if (!conta || !disponivel()) { anunciarFavorito("Esse andar não está mais disponível."); return; }
  if (alvo.andar !== Andar.atual && alvo.sala === undefined) {
    abrindoFavorito = true;
    const ok = await trocarAndar(alvo.andar);
    abrindoFavorito = false;
    if (!ok) {
      anunciarFavorito(disponivel() ? "Não deu para abrir esse andar agora." : "Esse andar não está mais disponível.");
      return;
    }
  }
  if (conta !== chaveContaFavoritos() || !disponivel() || trocando || Andar.atual !== alvo.andar || estadoAndar !== alvo.andar) {
    anunciarFavorito("Esse destino não está mais disponível."); return;
  }
  const sala = alvo.sala === undefined ? null : [...(predio?.salas || []), ...(predio?.baixo || [])].find(s => s.chave === alvo.sala);
  if (alvo.sala !== undefined && !sala) { anunciarFavorito("Essa sala não está mais disponível."); return; }
  voltarDaBusca();
  if (sala) focarSala(sala);
}

function fecharBusca() {
  $("busca-painel").hidden = true;
  $("busca-lista").hidden = true;
  $("busca").setAttribute("aria-expanded", "false");
  $("busca").removeAttribute("aria-activedescendant");
  editandoFavoritos = false; desenhoFavoritos = "";
}
function resultadosBusca(q) {
  if (!mundo || !q) return [];
  const n = normalizar(q);
  return [...mundo.bonecos.values()].filter(b => normalizar(`${b.nome} ${b.handle} ${b.funcao}`).includes(n))
    .sort((a, b) => (normalizar(a.nome).startsWith(n) ? 0 : 1) - (normalizar(b.nome).startsWith(n) ? 0 : 1) || a.nome.localeCompare(b.nome)).slice(0, 8);
}
function desenharBusca() {
  const inp = $("busca"), lista = $("busca-lista"), q = inp.value.trim(), rs = resultadosBusca(q);
  buscaIds = q ? new Set(rs.map(b => b.id)) : null;       // no mapa, quem não bate fica apagado
  if (!q) { lista.hidden = true; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); return; }
  buscaAtivo = Math.min(Math.max(buscaAtivo, 0), rs.length - 1);
  lista.replaceChildren(...rs.map((b, i) => {
    const li = elem("li"); li.id = `busca-op-${i}`; li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(i === buscaAtivo));
    const txt = elem("span", "txt"), nome = elem("strong");
    const k = normalizar(b.nome).indexOf(normalizar(q));
    if (k >= 0) nome.append(b.nome.slice(0, k), elem("mark", null, b.nome.slice(k, k + q.length)), b.nome.slice(k + q.length)); else nome.textContent = b.nome;
    txt.append(nome, elem("span", null, `${textoEstado(b)} · ${ondeEsta(b)}`));
    li.append(mini(b.ap), txt);
    li.addEventListener("pointerdown", ev => ev.preventDefault());   // não tira o foco do campo antes do clique
    li.addEventListener("click", () => escolherBusca(b));
    return li;
  }));
  if (!rs.length) { const li = elem("li", "vazio", `Ninguém com “${q}”.`); li.setAttribute("role", "option"); li.setAttribute("aria-disabled", "true"); lista.append(li); }
  lista.hidden = false; inp.setAttribute("aria-expanded", "true");
  if (rs.length) inp.setAttribute("aria-activedescendant", `busca-op-${buscaAtivo}`); else inp.removeAttribute("aria-activedescendant");
}
function escolherBusca(b) {
  $("busca").value = ""; buscaIds = null; fecharBusca();
  irParaEscritorio();
  focarAgente(b, { seguir: true, foco: true });
}
$("favoritos-editar").addEventListener("click", ev => {
  editandoFavoritos = !editandoFavoritos;
  if (editandoFavoritos) ev.currentTarget.focus({ preventScroll: true });
  desenharFavoritos();
  if (!editandoFavoritos) $("busca").focus();
});
$("busca-painel").addEventListener("keydown", ev => {
  if (ev.key !== "Escape" || (!editandoFavoritos && !menuLargo.matches)) return;
  ev.stopPropagation();
  if (!editandoFavoritos) {
    $("busca").focus({ preventScroll: true });
    fecharBusca();
    return;
  }
  editandoFavoritos = false;
  desenharFavoritos();
  $("busca").focus();
});
$("busca").addEventListener("input", () => { buscaAtivo = 0; desenharBusca(); });
$("busca").addEventListener("keydown", ev => {
  const rs = resultadosBusca($("busca").value.trim());
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    if (rs.length) {
      buscaAtivo = (buscaAtivo + (ev.key === "ArrowDown" ? 1 : rs.length - 1)) % rs.length;
      desenharBusca();
      $(`busca-op-${buscaAtivo}`).scrollIntoView({ block: "nearest" });
    }
  }
  else if (ev.key === "Enter" && rs[buscaAtivo]) { ev.preventDefault(); escolherBusca(rs[buscaAtivo]); }
  else if (ev.key === "Escape" && $("busca").value) { ev.stopPropagation(); $("busca").value = ""; desenharBusca(); }   // vazio: o Esc segue e fecha a gaveta
  else if (ev.key === "Escape" && !editandoFavoritos) fecharBusca();
});
$("busca").addEventListener("blur", () => {
  $("busca-lista").hidden = true;
  $("busca").setAttribute("aria-expanded", "false");
  $("busca").removeAttribute("aria-activedescendant");
});
$("busca-controle").addEventListener("focusout", () => setTimeout(() => {
  if (!$("busca-controle").contains(document.activeElement)) fecharBusca();
}, 120));
document.addEventListener("pointerdown", ev => {
  if (!$("busca-painel").hidden && !$("busca-controle").contains(ev.target)) fecharBusca();
});
function abrirBusca() {
  const fechado = $("busca-painel").hidden;
  $("busca-painel").hidden = false;
  $("favoritos-anuncio").textContent = "";
  desenharFavoritos();
  if ($("busca").value.trim()) desenharBusca();
  if (fechado && chaveContaFavoritos() && andares.length > 1) recarregarAndares();
}
$("busca").addEventListener("focus", abrirBusca);
$("busca").addEventListener("click", () => { if ($("busca-painel").hidden) abrirBusca(); });
function anunciarFavorito(texto) { $("favoritos-anuncio").textContent = texto; }

// ---------- acontecendo agora (eventos) ---------------------------------------------
// O servidor manda eventos[] com horário. Sem eles (versão antiga), deduzimos pela diferença entre leituras.
const FRASES_EVENTO = { comecou: "começou uma tarefa", pediu_aprovacao: "pediu a sua aprovação", pediu_resposta: "fez uma pergunta", voltou_a_trabalhar: "voltou a trabalhar", terminou: "terminou uma tarefa" };
let eventosLocais = [], statusAnterior = null;
const vistosEvento = new Set();
function deduzirEventos(e) {
  const agora = new Map((e.trabalhos || []).map(t => [t.agente_id, t.status]));
  const handle = id => ((e.agentes || []).find(a => a.id === id) || {}).handle;
  if (statusAnterior) for (const id of new Set([...agora.keys(), ...statusAnterior.keys()])) {
    const a = statusAnterior.get(id), d = agora.get(id); if (a === d || (/running/.test(a) && /running/.test(d))) continue;
    const tipo = !d ? "terminou" : d === "waiting_approval" ? "pediu_aprovacao" : d === "waiting_input" ? "pediu_resposta" : a ? "voltou_a_trabalhar" : "comecou";
    eventosLocais.unshift({ em: e.atualizado || new Date().toISOString(), tipo, agente: handle(id) });
  }
  statusAnterior = agora; eventosLocais = eventosLocais.slice(0, 50);
  return eventosLocais;
}
const eventosDe = e => (Array.isArray(e.eventos) ? e.eventos : deduzirEventos(e));
// ---------- aprovações: esperando você, resolvidos hoje e todos (busca e abas) ---------
// "resolvidos" vem do diário do servidor (só hoje, em memória). Sem ele (demonstração ou servidor antigo),
// deduzimos pela troca de estado de cada agente entre leituras.
const DESFECHOS = { voltou_a_trabalhar: ["Voltou a trabalhar", "ok"], terminou: ["Terminou", "ok"], outro_pedido: ["Pediu outra coisa", "info"] };
const FMT_DIA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
let resolvidosLocais = [], pedidosAnteriores = null;
function deduzirResolvidos(e) {
  const handle = id => ((e.agentes || []).find(a => a.id === id) || {}).handle;
  const agora = new Map((e.trabalhos || []).map(t => [t.agente_id, t]));
  if (pedidosAnteriores) for (const [id, p] of pedidosAnteriores) {
    const t = agora.get(id); if (t && t.status === p.status) continue;
    const desfecho = !t ? "terminou" : /^waiting_/.test(t.status) ? "outro_pedido" : "voltou_a_trabalhar";
    resolvidosLocais.unshift({ run_id: p.run_id || id, agente: handle(id), tipo: p.status === "waiting_input" ? "pergunta" : "aprovacao", rotulo: p.rotulo || "",
      pediu_em: desdeDe(p), resolvido_em: e.atualizado || new Date().toISOString(), desfecho, desde_inicio: false });
  }
  pedidosAnteriores = new Map([...agora].filter(([, t]) => /^waiting_/.test(t.status)));
  resolvidosLocais = resolvidosLocais.slice(0, 50);
  return resolvidosLocais;
}
let resolvidosDaLeitura = null, leituraDosResolvidos = null;
function resolvidosHoje() {   // da leitura atual (a dedução roda uma vez por leitura) e só os de hoje em São Paulo
  if (leituraDosResolvidos !== estado) { leituraDosResolvidos = estado; resolvidosDaLeitura = Array.isArray(estado.resolvidos) ? estado.resolvidos : deduzirResolvidos(estado); }
  const hoje = FMT_DIA.format(new Date());
  // item com data inválida fica de fora (nunca derruba o painel); agente que saiu da organização também, como no "Acontecendo agora"
  return resolvidosDaLeitura.filter(r => { const em = r && Date.parse(r.resolvido_em); return Number.isFinite(em) && Object.hasOwn(DESFECHOS, r.desfecho) && porHandle(r.agente) && FMT_DIA.format(new Date(em)) === hoje; });
}
function duracao(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
}
function metaPedido(meta) {   // "Dev · esperando há 6 min, desde 10:24" (o tempo anda sem refazer a linha)
  const d = meta.dataset.desde, ha = tempoDesde(d);
  textoSe(meta, `${meta.dataset.sala ? meta.dataset.sala + " · " : ""}esperando ${ha === "agora" ? "agora" : ha}${d ? `, desde ${horaDe(d)}` : ""}`);
}
function linhaResolvido(r) {
  const b = porHandle(r.agente), nome = b ? b.nome : r.agente || "Agente", sala = salaDoAgente(r.agente);
  const [texto, tom] = DESFECHOS[r.desfecho], li = elem("li"), linha = elem(b ? "button" : "div", "linha-resolvido");
  const ms = Date.parse(r.resolvido_em) - Date.parse(r.pediu_em), espera = Number.isFinite(ms) ? ` · esperou ${r.desde_inicio ? "pelo menos " : ""}${duracao(ms)}` : "";
  const txt = elem("span", "txt");
  txt.append(elem("strong", null, `${nome} · ${r.rotulo || "Pedido sem descrição"}`),
    elem("span", "sub", `${sala ? sala + " · " : ""}${r.tipo === "pergunta" ? "pergunta" : "aprovação"}${espera} · hoje ${horaDe(r.resolvido_em)}`));
  const selo = elem("span", `selo-desfecho ${tom}`), ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
  p.setAttribute("d", tom === "ok" ? "m5 12 5 5 9-10" : "M8 12h8"); svg.append(p); selo.append(svg, texto);
  linha.append(mini(aparencia(r.agente)), txt, selo);
  if (b) { linha.type = "button"; linha.append(elem("span", "oculto", " · ver no mapa")); linha.addEventListener("click", () => { const q = porHandle(r.agente); if (q) { irParaEscritorio(); focarAgente(q, { seguir: true, foco: true }); } }); }
  li.append(linha);
  return li;
}
let abaAprov = "esperando", chaveAprov = "";
function desenharAprovacoes(esperando, nomeDe, handleDe) {
  const q = normalizar($("busca-pedidos").value.trim()), res = resolvidosHoje();
  const bate = (...txt) => !q || normalizar(txt.join(" ")).includes(q);
  const esp = esperando.filter(t => bate(nomeDe(t.agente_id), t.rotulo, salaDoAgente(handleDe(t.agente_id))));
  const rs = res.filter(r => bate((porHandle(r.agente) || {}).nome || r.agente, r.rotulo, salaDoAgente(r.agente)));
  const n = { esperando: esperando.length, resolvidos: res.length, todos: esperando.length + res.length };
  for (const b of document.querySelectorAll("#abas-aprov [data-aba]")) textoSe(b.querySelector(".n"), String(n[b.dataset.aba]));
  textoSe($("resumo-aprov"), esperando.length ? `${esperando.length} esperando você. Aprovar acontece no agentes.chat; o botão abre o pedido certo.` : "Nada esperando você agora. Aprovar acontece no agentes.chat; o botão abre o pedido certo.");
  const vistos = (abaAprov === "resolvidos" ? 0 : esp.length) + (abaAprov === "esperando" ? Math.min(3, rs.length) : rs.length);   // só o que a aba mostra
  textoSe($("aprov-busca-total"), q ? (vistos ? `${vistos} ${vistos === 1 ? "pedido" : "pedidos"} com “${$("busca-pedidos").value.trim()}”` : `Nenhum pedido com “${$("busca-pedidos").value.trim()}”.`) : "");
  // mesma lista: só o "há quanto tempo" anda (refazer as linhas tiraria o foco de quem está nelas)
  const chave = [abaAprov, q, ...esp.map(t => [t.run_id, t.agente_id, t.status, t.rotulo, t.url, desdeDe(t)].join("|")), ...rs.map(r => `${r.run_id}|${r.resolvido_em}|${r.desfecho}`)].join("¦");
  if (chave === chaveAprov) { for (const m of $("aprov-esperando").querySelectorAll(".meta")) metaPedido(m); return; }
  chaveAprov = chave;
  const mostraEsp = abaAprov !== "resolvidos";
  $("aprov-esperando").replaceChildren(...esp.map(t => cartaoPedido(t, nomeDe(t.agente_id), handleDe(t.agente_id))));
  $("aprov-esperando").hidden = !mostraEsp || !esp.length;
  $("aprov-vazio").hidden = !mostraEsp || esperando.length > 0 || !!q;
  if (!$("aprov-mascote").firstChild) $("aprov-mascote").append(mini(Avatar.padrao("tudo-decidido")));
  const lista = abaAprov === "esperando" ? rs.slice(0, 3) : rs;
  textoSe($("t-hist"), abaAprov === "esperando" ? "Resolvidos há pouco" : "Resolvidos hoje");
  $("ver-historico").hidden = abaAprov !== "esperando" || rs.length <= 3;
  $("aprov-hist").hidden = abaAprov === "esperando" && !lista.length;
  $("lista-resolvidos").replaceChildren(...lista.map(linhaResolvido));
  if (!lista.length) $("lista-resolvidos").append(elem("li", "vazio-linha", q ? "Nenhum pedido resolvido com essa busca." : "Nada resolvido hoje ainda."));
}
function escolherAba(aba, foco) {
  abaAprov = aba;
  for (const b of document.querySelectorAll("#abas-aprov [data-aba]")) {
    const sel = b.dataset.aba === aba; b.setAttribute("aria-selected", String(sel)); b.tabIndex = sel ? 0 : -1;
    if (sel) { $("painel-aprov").setAttribute("aria-labelledby", b.id); if (foco) b.focus(); }
  }
  if (estado) desenharPainel();
}
for (const b of document.querySelectorAll("#abas-aprov [data-aba]")) b.addEventListener("click", () => escolherAba(b.dataset.aba));
$("abas-aprov").addEventListener("keydown", ev => {   // abas: setas, Home e End (padrão ARIA de abas)
  const abas = [...document.querySelectorAll("#abas-aprov [data-aba]")], i = abas.findIndex(b => b.dataset.aba === abaAprov);
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 }[ev.key];
  if (j === undefined) return;
  ev.preventDefault(); escolherAba(abas[(j + abas.length) % abas.length].dataset.aba, true);
});
$("ver-historico").addEventListener("click", () => escolherAba("resolvidos", true));
$("busca-pedidos").addEventListener("input", () => { if (estado) desenharPainel(); });
// modo apresentação (apresentacao.js) ligado ou desligado: a lista de agentes troca os nomes na hora, sem esperar a leitura
addEventListener("apresentacao", () => { if (estado) desenharPainel(); });

let eventosTodos = false;   // "Ver tudo": 5 linhas fechado, 15 aberto
function desenharEventos() {
  const lista = $("eventos"), todos = eventosDe(estado).filter(v => FRASES_EVENTO[v.tipo] && porHandle(v.agente)).slice(0, 15);
  const evs = eventosTodos ? todos : todos.slice(0, 5);
  $("agora-n").textContent = todos.length || "";
  $("agora-tudo").hidden = todos.length <= 5;
  $("agora-tudo").textContent = eventosTodos ? "Ver menos" : "Ver tudo"; $("agora-tudo").setAttribute("aria-expanded", String(eventosTodos));
  if (!evs.length) { // sem eventos: diz isso sem negar quem está esperando você
    const n = (estado.trabalhos || []).filter(t => /^waiting_/.test(t.status)).length, chaveVazio = `vazio:${n}`;
    if (lista.dataset.chave === chaveVazio) return;
    lista.dataset.chave = chaveVazio;
    const li = elem("li", "vazio-linha", n ? "Sem novidades agora · " : "Sem novidades agora. Quando alguém começar, terminar ou pedir algo, aparece aqui.");
    if (n) { const a = elem("a", "link-suave espera", `${n} esperando você`); a.href = "#aprovacoes"; li.append(a); }
    lista.replaceChildren(li); return;
  }
  const chave = v => `${v.em}|${v.tipo}|${v.agente}|${v.run_id || ""}`;
  if (lista.dataset.chave === evs.map(chave).join(",")) { // mesma lista: só o "há quanto tempo" anda
    for (const q of lista.querySelectorAll("time")) { const txt = tempoDesde(q.dateTime); if (q.textContent !== txt) q.textContent = txt; }
    return;
  }
  lista.dataset.chave = evs.map(chave).join(",");
  const primeira = !vistosEvento.size;
  lista.replaceChildren(...evs.map(v => {
    const b = porHandle(v.agente), li = elem("li", !primeira && !vistosEvento.has(chave(v)) ? "novo" : null), bt = elem("button", "linha-ir");
    vistosEvento.add(chave(v));
    bt.type = "button"; bt.addEventListener("click", () => { const q = porHandle(v.agente); if (q) focarAgente(q, { seguir: true, foco: true }); });
    const quando = elem("time", null, tempoDesde(v.em)); quando.dateTime = v.em; quando.title = horaDe(v.em);
    const txt = elem("span", "txt"), frase = elem("span", "quem");
    frase.append(elem("strong", null, b.nome), ` ${FRASES_EVENTO[v.tipo]}`);
    txt.append(frase, quando);
    bt.append(mini(b.ap), txt, elem("span", "botao fantasma ver-mapa", "Ver no mapa"));
    li.append(bt); return li;
  }));
}
$("agora-tudo").addEventListener("click", () => { eventosTodos = !eventosTodos; $("eventos").dataset.chave = ""; desenharEventos(); });

// ---------- conexão: ao vivo, aviso do agentes.chat e sem conexão --------------------
// estado.conexao (escritorio.py): o que o pé da lateral diz, o texto da faixa e o que ela oferece. O agentes.chat é uma
// fonte entre outras (a ponte local, o Tucano pela ponte): sem conexão com ele, a faixa só aparece quando NENHUMA fonte
// está ativa, com texto neutro e o botão que abre o passo das fontes do assistente. Com outra fonte ativa, o estado do
// agentes.chat fica só no passo das fontes e em Personalizar, sem faixa.
// "recusada" e "pausa" mostram o texto do servidor (nosso, em pt-BR; o do agentes.chat fica só no log)
const CONEXAO = {
  carregando:  { rotulo: "Conectando…" },
  conectado:   { rotulo: "Conectado" },
  sem_conexao: { rotulo: "Sem fonte", texto: "Nenhuma fonte de agentes conectada ainda.", fontes: true, semFonte: true },
  recusada:    { rotulo: "Sem fonte", texto: "Nenhuma fonte de agentes conectada: o agentes.chat recusou a leitura.", fontes: true, semFonte: true },
  pausa:       { rotulo: "Em pausa", texto: "O agentes.chat pediu uma pausa. Mostrando a última leitura.", doServidor: true, tentar: true },
  falha:       { rotulo: "agentes.chat sem resposta", texto: "O agentes.chat não respondeu agora. Mostrando a última leitura.", tentar: true },
  outra_org:   { rotulo: "Outro workspace", texto: "O agentes.chat está conectado em outro workspace. Reconecte este andar escolhendo o workspace certo.", tentar: true },
  conferindo:  { rotulo: "Conferindo o workspace", texto: "Conectado. Conferindo se a conta é do workspace deste andar; os agentes aparecem depois disso." },
};
const capitular = t => t.charAt(0).toUpperCase() + t.slice(1).replace(/\.?$/, ".");
// o link do OAuth (o "Copiar o link" do guia do agentes.chat): o endereço configurado (ESCRITORIO_BASE), para onde o agentes.chat devolve
const linkConectar = () => Andar.com((typeof config?.base === "string" && config.base ? config.base : location.origin) + "/oauth/conectar");
// aberto por um endereço diferente da BASE: o retorno do OAuth cai na BASE, não aqui
function enderecoTrocado() {
  if (typeof config?.base !== "string" || !config.base) return "";
  let origem; try { origem = new URL(config.base).origin; } catch (e) { return ""; }
  return origem === location.origin ? "" : `Este escritório está configurado para ${config.base}, mas foi aberto por ${location.origin}. O agentes.chat vai devolver você para ${config.base}: ajuste ESCRITORIO_BASE no servidor.`;
}
// a ponte local ou o espelho trazendo terminais (e tucaninhos); na demonstração os agentes são de mentira e contam como fonte
const ponteAtiva = () => !!(window.Ponte && Ponte.ativa());
const ponteConferida = () => !window.Ponte || Ponte.conferida() || Ponte.ativa();
let falhou = false;
function mostrarConexao() {
  const at = $("atualizado"), faixa = $("faixa-erro"), aoVivo = $("ao-vivo");
  if (falhou) {
    textoSe(at, "Sem conexão com o servidor"); at.classList.add("erro"); aoVivo.classList.add("erro");
    estadoUsuario("Sem conexão", true);
    faixa.hidden = false; faixa.classList.remove("aviso-ambar"); $("faixa-base").hidden = true;
    textoSe($("faixa-erro-txt"), predio ? "Sem conexão. Mostrando a última leitura e tentando de novo a cada 10 s." : "Não consegui carregar o escritório. Tentando de novo a cada 10 s.");
    acoesDaFaixa({ tentar: true });
    return;
  }
  if (!estado) return;
  const erro = typeof estado.erro === "string" ? estado.erro : "";
  const chave = Object.hasOwn(CONEXAO, estado.conexao) ? estado.conexao : erro ? "falha" : "conectado";   // sem o campo: demonstração
  let c = CONEXAO[chave];
  if (c.semFonte && ponteAtiva()) c = { rotulo: "Ponte ligada" };   // outra fonte ativa: nada de faixa nem de alarme
  const esperaPonte = !!c.semFonte && !ponteConferida();   // a 1ª leitura da ponte ainda não veio: a faixa não pisca à toa
  const ruim = !!c.texto && !esperaPonte, troca = c.semFonte ? enderecoTrocado() : "";   // o endereço trocado só importa para quem vai conectar
  const texto = ruim ? (c.doServidor && erro ? capitular(erro) : c.texto) : "";   // textContent: o texto do servidor nunca vira HTML
  const alarme = ruim && !c.semFonte;   // "nenhuma fonte ainda" é um começo, não um erro: sem o vermelho do pé e do "ao vivo"
  at.classList.toggle("erro", alarme); aoVivo.classList.toggle("erro", alarme);
  textoSe(at, texto || (chave === "carregando" ? "Conectando ao escritório…" : estado.atualizado ? `Ao vivo · atualizado ${tempoDesde(estado.atualizado)}` : "Ao vivo"));   // role=status: só anuncia quando muda
  estadoUsuario(c.rotulo, alarme);
  faixa.hidden = !ruim && !(troca && !esperaPonte); faixa.classList.add("aviso-ambar");
  $("faixa-base").hidden = !troca; textoSe($("faixa-base"), troca);   // o endereço trocado vem antes de tudo
  textoSe($("faixa-erro-txt"), texto);
  acoesDaFaixa(ruim ? c : {});
  if (window.Assistente) Assistente.atualizar();   // o passo das fontes e Personalizar > Fontes de agentes acompanham
}
// nenhuma fonte: "Conectar uma fonte" (o passo das fontes do assistente) no lugar do "Tentar agora"
function acoesDaFaixa(c) {
  $("faixa-fontes").hidden = !c.fontes || !window.Assistente;
  $("tentar").hidden = !c.tentar;
}
$("faixa-fontes").addEventListener("click", () => Assistente.abrir("fontes"));
window.addEventListener("ponte-situacao", mostrarConexao);
// pé da lateral: quem entrou e o estado da conexão
function estadoUsuario(texto, ruim) {
  const e = $("usuario-estado"); if (e.textContent !== texto) e.textContent = texto;
  e.classList.toggle("ruim", ruim);
  const nome = estado && typeof estado.usuario === "string" && estado.usuario ? estado.usuario : "Você";
  if ($("usuario-nome").textContent !== nome) { $("usuario-nome").textContent = nome; $("usuario-ini").textContent = nome.trim().charAt(0).toUpperCase(); }
}
$("tentar").addEventListener("click", () => { $("faixa-erro-txt").textContent = "Tentando…"; buscar(); });

// ---------- som --------------------------------------------------------------------
// painel de som: liga/desliga geral, volume e cada tipo de som
const CATEGORIAS = [["teclado", "Teclado de quem digita"], ["conversa", "Conversas (simlês)"], ["jogos", "Jogos"], ["avisos", "Avisos de aprovação"], ["clima", "Chuva e trovão"], ["ambiente", "Portas e ambiente"], ["trilha", "Trilha dinâmica"], ["voz", "Voz das pessoas"]];
function montarPainelSom() {
  const p = $("painel-som"), c = Som.config;
  p.replaceChildren();
  const linha = (rotulo, input) => { const l = elem("label", "linha-som"); l.append(input, elem("span", null, rotulo)); return l; };
  const geral = elem("input"); geral.type = "checkbox"; geral.checked = c.ligado; geral.addEventListener("change", () => { Som.ajustar({ ligado: geral.checked }); atualizarBotaoSom(); });
  p.append(elem("h3", null, "Sons do escritório"), linha("Som ligado", geral));
  const vol = elem("input"); vol.type = "range"; vol.min = "0"; vol.max = "1"; vol.step = "0.05"; vol.value = c.volume; vol.setAttribute("aria-label", "Volume");
  vol.addEventListener("input", () => Som.ajustar({ volume: +vol.value }));
  const lv = elem("label", "linha-som volume"); lv.append(elem("span", null, "Volume"), vol); p.append(lv);
  for (const [k, rot] of CATEGORIAS) { const i = elem("input"); i.type = "checkbox"; i.checked = c[k]; i.addEventListener("change", () => Som.ajustar({ [k]: i.checked })); p.append(linha(rot, i)); }
  const volVoz = elem("input"); volVoz.type = "range"; volVoz.min = "0"; volVoz.max = "1"; volVoz.step = "0.05"; volVoz.value = c.vozVolume ?? 0.8; volVoz.setAttribute("aria-label", "Volume da voz");
  volVoz.addEventListener("input", () => Som.ajustar({ vozVolume: +volVoz.value }));
  const lvVoz = elem("label", "linha-som volume"); lvVoz.append(elem("span", null, "Volume da voz"), volVoz); lvVoz.hidden = !(window.Voz && Voz.disponivel()); p.append(lvVoz);
  if (window.Voz) Voz.painel(p, document);
}
function atualizarBotaoSom() {
  const on = Som.ligado;
  $("som").setAttribute("aria-pressed", String(on));
  $("som").setAttribute("aria-label", on ? "Sons ligados: abrir ajustes" : "Sons desligados: abrir ajustes");
}
function fecharPainelSom(devolverFoco) { const p = $("painel-som"); if (p.hidden) return; p.hidden = true; if (window.Voz) Voz.fecharPainel(); $("som").setAttribute("aria-expanded", "false"); if (devolverFoco) $("som").focus(); }
if (window.Simular) { $("simular").hidden = false; $("simular").addEventListener("click", () => Simular.abrir()); }   // simular.js: data, hora e clima (só visual)
$("som").addEventListener("click", ev => {
  ev.stopPropagation();
  const p = $("painel-som"), abrir = p.hidden;
  if (abrir) { montarPainelSom(); p.hidden = false; $("som").setAttribute("aria-expanded", "true"); p.querySelector("input").focus(); } else fecharPainelSom();
});
document.addEventListener("click", ev => { if (!$("painel-som").contains(ev.target)) fecharPainelSom(); });
atualizarBotaoSom();

// ---------- câmera: mouse, toque (um dedo arrasta, dois dão pinça) e teclado ----------
let roda = null;   // o zoom livre da roda, que a tela arredonda
tela.addEventListener("wheel", ev => {
  if (!predio) return; ev.preventDefault(); TV.tocou();
  const antes = paraMundo(ev.clientX, ev.clientY), agora = performance.now();
  // a roda acumula num zoom livre e a tela mostra o inteiro mais perto (o touchpad dá passos pequenos)
  cam.mexeu = true;
  roda = { k: prenderK((roda && agora - roda.t < 500 ? roda.k : cam.k) * Math.exp(-ev.deltaY * 0.0015)), t: agora };
  cam.alvo = null; seguir = null; cam.k = limitarK(roda.k);
  const depois = paraMundo(ev.clientX, ev.clientY);
  cam.x += antes.x - depois.x; cam.y += antes.y - depois.y;
  prenderCamera(cam);
  marcarSala(cam.k === kMinimo() ? null : salaEm(cam));
}, { passive: false });
// agente mais perto do ponto (no mundo) e selo "!"/"?" que foi tocado
function agenteEm(p, raio) {
  let perto = null, dist = raio;
  for (const b of mundo.bonecos.values()) { if (!visivel(b)) continue; const d = Math.hypot(b.x - p.x, b.y - 9 - p.y); if (d < dist) { dist = d; perto = b; } }
  return perto;
}
// o quadro do mural (só com o store) e as pessoas da equipe (vida.js), fora eu
function muralEm(p) {
  if (!config.equipe || !config.equipe.mural) return null;
  const s = [...predio.salas, ...predio.baixo].find(r => r.mural && p.x >= r.mural.x - 2 && p.x <= r.mural.x + r.mural.w + 2 && p.y >= r.mural.y - 2 && p.y <= r.mural.y + r.mural.h + 2);
  return s ? { canal: s.mural.canal, sala: s.nome } : null;
}
function pessoaEm(p, raio) {
  let melhor = null, dm = raio;
  for (const v of Vida.pessoas()) { const d = Math.hypot(v.x - p.x, v.y - 8 - p.y); if (!v.eu && d < dm) { dm = d; melhor = v; } }
  return melhor;
}
// o terminalzinho cujo corpo (uns 12×20 px acima dos pés, mais a coroa ou o capacete) está sob o ponto, o mais perto dos pés
function terminalEm(p) {
  let melhor = null, dm = Infinity;
  for (const k of Vida.terminais().filter(t => !t.dentro)) { const d = Math.hypot(k.x - p.x, k.y - 8 - p.y); if (Math.abs(p.x - k.x) <= 7 && p.y >= k.y - 23 && p.y <= k.y + 1 && d < dm) { dm = d; melhor = k; } }
  return melhor;
}
function seloEm(p) { return [...mundo.bonecos.values()].find(b => b.selo && visivel(b) && Math.hypot(b.selo.x - p.x, b.selo.y - p.y) < b.selo.r) || null; }
function esperaVoce(b) { return !!(b.trabalho && b.trabalho.url && /^waiting_/.test(b.trabalho.status)); }

const dedos = new Map();   // pointerId -> último ponto na tela
let arrasto = null, pinca = null;
tela.addEventListener("pointerdown", ev => {
  tela.setPointerCapture(ev.pointerId); TV.tocou();
  dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (dedos.size === 2) { // começa a pinça: guarda a distância e o ponto do mundo sob o meio dos dedos
    const [a, b] = [...dedos.values()];
    pinca = { d: Math.hypot(a.x - b.x, a.y - b.y), k: cam.k, meio: paraMundo((a.x + b.x) / 2, (a.y + b.y) / 2) };
    if (arrasto) arrasto.moveu = true;
  } else if (dedos.size === 1) arrasto = { x: ev.clientX, y: ev.clientY, cx: cam.x, cy: cam.y, moveu: false, tipo: ev.pointerType };
});
tela.addEventListener("pointermove", ev => {
  if (!dedos.has(ev.pointerId)) return;
  dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (pinca && dedos.size >= 2) {
    const [a, b] = [...dedos.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.alvo = null; seguir = null;
    cam.mexeu = true;
    cam.k = limitarK(pinca.k * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinca.d));
    const agora = paraMundo(mx, my); cam.x += pinca.meio.x - agora.x; cam.y += pinca.meio.y - agora.y;
    return;
  }
  if (!arrasto) return;
  const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
  if (Math.hypot(dx, dy) > (arrasto.tipo === "touch" ? 8 : 4)) arrasto.moveu = true;
  if (arrasto.moveu) { cam.mexeu = true; cam.alvo = null; seguir = null; cam.x = arrasto.cx - (dx * dpr) / cam.k; cam.y = arrasto.cy - (dy * dpr) / cam.k; tela.style.cursor = "grabbing"; }
});
function soltarDedo(ev) {
  dedos.delete(ev.pointerId);
  if (dedos.size < 2) pinca = null;
  if (dedos.size === 1) { const [p] = [...dedos.values()]; arrasto = { x: p.x, y: p.y, cx: cam.x, cy: cam.y, moveu: true }; }   // o dedo que ficou continua arrastando
}
tela.addEventListener("pointercancel", ev => { soltarDedo(ev); if (!dedos.size) arrasto = null; });
tela.addEventListener("pointerup", ev => {
  const toque = arrasto && !arrasto.moveu && dedos.size === 1;
  soltarDedo(ev); tela.style.cursor = "";
  if (dedos.size) return;
  arrasto = null;
  if (!toque || !mundo) {
    if (mundo) marcarSala(cam.k === kMinimo() ? null : salaEm(cam));
    return;
  }
  const p = paraMundo(ev.clientX, ev.clientY);
  if (vistaDistante()) {
    const sala = salaEm(p);
    if (sala) visitarSala(sala);
    return;
  }
  const selo = seloEm(p);
  if (selo && esperaVoce(selo)) { window.open(selo.trabalho.url, "_blank", "noopener"); return; }   // aprovar continua só no agentes.chat
  const perto = agenteEm(p, ev.pointerType === "touch" ? 16 : 12);
  if (perto) { focarAgente(perto); return; }
  const npc = window.Zeladoria && Zeladoria.npcEm(p);
  if (npc) { cartaoNpc(npc, ev.clientX, ev.clientY); return; }   // a equipe do prédio: o cartão diz o que está fazendo
  const tm = terminalEm(p);
  if (tm) { moverCamera({ x: tm.x, y: tm.y - 10, k: Math.max(cam.k, 3.2 * dpr) }); abrirFichaTerminal(tm.dado.id); return; }
  const q = muralEm(p);
  if (q) { abrirMural(q.canal, q.sala); return; }
  const pessoa = pessoaEm(p, ev.pointerType === "touch" ? 16 : 12);
  if (pessoa) { abrirEquipe(true, pessoa.ref); return; }   // a pessoa da equipe: a lista abre nela (ir até, acenar)
  const s = salaDaPlacaEm(p);
  if (s) { abrirResumoSala(s, tela); return; }
  if (Brincar.tocar(p, ev.pointerType)) return;   // objeto do mapa (TV, café, sino…)
  const daPorta = salaDaPortaEm(p);
  if (daPorta) { abrirResumoSala(daPorta, tela); return; }   // a porta também abre o resumo, sem roubar o móvel da frente
  fecharFicha();
  fecharResumoSala(false);
  Vida.irAte(mundo, p);   // o chão: o meu boneco anda até lá (na TV e com "Aparecer" desligado não há boneco)
});
// cartão rápido ao passar o mouse (no toque, a ficha faz esse papel)
tela.addEventListener("pointermove", ev => {
  const card = $("cartao-agente");
  if (ev.pointerType !== "mouse" || !mundo || (arrasto && arrasto.moveu)) { card.hidden = true; return; }
  const p = paraMundo(ev.clientX, ev.clientY);
  if (vistaDistante()) {
    card.hidden = true;
    tela.style.cursor = salaEm(p) ? "zoom-in" : "";
    return;
  }
  const perto = seloEm(p) || agenteEm(p, 11), npc = !perto && window.Zeladoria && Zeladoria.npcEm(p), objeto = npc || salaDaPlacaEm(p) || Brincar.sobre(p) || muralEm(p) || pessoaEm(p, 11) || terminalEm(p) || salaDaPortaEm(p);
  tela.style.cursor = perto || objeto ? "pointer" : "";
  if (npc) cartaoNpc(npc, ev.clientX, ev.clientY); else mostrarCartao(perto, ev.clientX, ev.clientY);
});
// o cartão rápido de alguém da equipe do prédio (zeladoria.js): o nome, a função e o que está fazendo
function cartaoNpc(n, cx, cy) {
  const card = $("cartao-agente");
  const cv = document.createElement("canvas"); cv.width = cv.height = 44; cv.className = "mini"; cv.setAttribute("aria-hidden", "true");
  const c = cv.getContext("2d"); c.imageSmoothingEnabled = false; c.scale(2, 2);
  Zeladoria.npc(c, { ...n, x: 10, y: 21, rota: [], pose: "parado", acao: null, lado: 1 }, 0);   // o mesmo boneco do mapa, parado
  card.replaceChildren(cv, elem("strong", null, n.nome), elem("span", "chips", ""), elem("p", null, n.fazendo));
  card.querySelector(".chips").append(elem("span", "chip", n.funcao));
  const r = $("palco").getBoundingClientRect();
  card.style.left = `${Math.min(cx - r.left + 14, r.width - 254)}px`; card.style.top = `${Math.max(8, cy - r.top - 20)}px`;
  card.hidden = false;
}
// cartão rápido de um agente perto do ponteiro (null esconde)
function mostrarCartao(perto, cx, cy) {
  const card = $("cartao-agente");
  if (!perto || perto.id === selecionado) { card.hidden = true; return; }
  const chips = elem("span", "chips");
  chips.append(elem("span", `chip ${classeDe(perto)}`, textoEstado(perto)), ...(Vida.horaExtra(perto, mundo.fora) ? [elem("span", "chip hora-extra", "Hora extra")] : []));
  card.replaceChildren(mini(perto.ap), elem("strong", null, perto.nome), chips,
    elem("p", null, perto.trabalho ? perto.trabalho.rotulo : ondeEsta(perto)));
  card.append(elem("p", "dica", esperaVoce(perto) ? "Toque no selo para abrir o pedido; no agente, para ver o cartão" : "Clique para abrir o cartão"));
  const r = $("palco").getBoundingClientRect();
  card.style.left = `${Math.min(cx - r.left + 14, r.width - 254)}px`; card.style.top = `${Math.max(8, cy - r.top - 20)}px`;
  card.hidden = false;
}
tela.addEventListener("pointerleave", () => { $("cartao-agente").hidden = true; Brincar.sobre({ x: -1e9, y: -1e9 }); });
tela.addEventListener("dblclick", ev => { const s = predio && salaEm(paraMundo(ev.clientX, ev.clientY)); if (s) visitarSala(s); });
$("zoom-mais").addEventListener("click", () => moverCamera({ x: cam.x, y: cam.y, k: degrau(true) }));
$("zoom-menos").addEventListener("click", () => { seguir = null; moverCamera({ x: cam.x, y: cam.y, k: degrau(false) }); });
$("ver-fachada").addEventListener("click", () => {
  if (!predio?.fachada) return;
  fecharFicha(); fecharResumoSala(false); marcarSala(null);
  seguir = null; cam.mexeu = true;
  const { x, y } = predio.fachada.porta;
  moverCamera({ x, y: y + 9, k: Math.max(2, Math.min(4, Math.floor(vw / 110))) * dpr });
});
$("ver-tudo").addEventListener("click", () => { fecharFicha(); fecharResumoSala(false); verTudo(); });
function telaCheia(ligar) {
  const c = $("palco-cartao"); if (ligar === c.classList.contains("cheio")) return;
  c.classList.toggle("cheio", ligar); document.body.classList.toggle("travado", ligar);
  $("tela-cheia").setAttribute("aria-pressed", String(ligar)); $("tela-cheia").setAttribute("aria-label", ligar ? "Sair da tela cheia" : "Mapa em tela cheia");
  $("tela-cheia").querySelector(".ic").replaceChildren(iconeSvg(ligar ? "recolher" : "expandir"));
  $("tela-cheia").querySelector(".rotulo-menu").textContent = ligar ? "Sair da tela cheia" : "Tela cheia";
  ajustarEscala();
  if (!ligar && (document.activeElement === document.body || document.activeElement === $("tela-cheia"))) $("controles-mais").focus();   // o botão de sair fica no menu, que fecha: o foco vai para o botão do menu, não para o body
}
$("tela-cheia").addEventListener("click", () => telaCheia(!$("palco-cartao").classList.contains("cheio")));
// o menu "⋯" da câmera: tela cheia, foto, TV, rádio, time-lapse (e o modo apresentação, apresentacao.js). Fecha ao escolher,
// no Esc e no clique fora; o foco volta para o "⋯"
function menuCamera(abrir, devolverFoco) {
  const m = $("controles-menu"), b = $("controles-mais");
  if (abrir === !m.hidden) return;
  const dentro = m.contains(document.activeElement);   // o foco estava num item: volta para o botão do menu (o item some com ele)
  m.hidden = !abrir; b.setAttribute("aria-expanded", String(abrir));
  if (abrir) m.querySelector("button")?.focus(); else if (devolverFoco || dentro) b.focus();
}
// o botão que abriu um painel pode estar no menu da câmera, já fechado: o foco volta para ele se estiver à vista, senão para
// o botão do menu (tv.js, radio.js, timelapse.js e brincar.js)
window.focarOuMenu = el => {
  const alvo = el && el.isConnected && el.offsetParent !== null ? el : document.getElementById("controles-mais");
  if (alvo && alvo.offsetParent !== null) alvo.focus({ preventScroll: true });
};
$("controles-mais").addEventListener("click", () => menuCamera($("controles-menu").hidden));
$("controles-menu").addEventListener("click", ev => { if (ev.target.closest("button")) menuCamera(false); });
$("controles-menu").addEventListener("keydown", ev => { if (ev.key === "Escape") { ev.stopPropagation(); menuCamera(false, true); } });
document.addEventListener("pointerdown", ev => { if (!$("controles-menu").hidden && !ev.target.closest(".controles")) menuCamera(false); });
document.querySelector(".controles").addEventListener("focusout", ev => {   // o foco saiu da barra da câmera (Tab, diálogo aberto): o menu fecha
  // só com destino conhecido fora da barra: no Safari/Firefox do Mac o clique não dá foco ao botão (relatedTarget nulo) e o
  // menu fecharia antes do click chegar ao item; o clique fora já fecha pelo pointerdown acima
  if (!$("controles-menu").hidden && ev.relatedTarget && !ev.currentTarget.contains(ev.relatedTarget)) menuCamera(false);
});
// o selo do mapa: curto (hora, ícone do tempo e temperatura); o clique abre a cidade e o tempo por extenso
$("selo-vivo").addEventListener("click", () => {
  const aberto = $("selo-vivo").getAttribute("aria-expanded") !== "true";
  $("selo-vivo").setAttribute("aria-expanded", String(aberto)); $("selo-mais").hidden = !aberto;
});
// "Toque num agente" some depois do primeiro toque no mapa (lembrado neste navegador)
const CHAVE_DICA = "firmopolis.dica-mapa";
try { if (localStorage.getItem(CHAVE_DICA) === "1") document.querySelector(".dica-mapa").hidden = true; } catch (e) { /* armazenamento bloqueado: a dica fica */ }
tela.addEventListener("pointerdown", () => {
  const d = document.querySelector(".dica-mapa"); if (d.hidden) return;
  d.hidden = true;
  try { localStorage.setItem(CHAVE_DICA, "1"); } catch (e) { /* só nesta visita */ }
}, { passive: true });
document.addEventListener("keydown", ev => {
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "k") { ev.preventDefault(); irParaBusca(); return; }
  if (ev.key === "Escape") {
    if ($("dlg-mesa")?.open || $("dlg-bots")?.open || $("dlg-senha").open || $("dlg-ringue").open || $("dlg-placar").open) return;   // o próprio <dialog> fecha com o Esc
    if (!$("painel-som").hidden) { fecharPainelSom(true); return; }
    if (gavetaAberta()) { fecharGaveta(true); return; }
    if (!$("conversa").hidden) { fecharConversa(true); return; }
    if (!$("v-conversas").hidden && convAberta && celularConv()) { fecharConvPagina(); return; }
    if (!$("resumo-sala").hidden) {   // o foco pode estar no mapa, no gatilho ou no body: o resumo fecha do mesmo jeito
      const foco = document.activeElement, campo = foco && /INPUT|SELECT|TEXTAREA/.test(foco.tagName);
      if (!campo && !document.querySelector("dialog[open]")) { fecharResumoSala(true); return; }
    }
    if (recepcaoUI && recepcaoUI.estaAberto()) {
      const foco = document.activeElement, campo = foco && /INPUT|SELECT|TEXTAREA/.test(foco.tagName);
      if (!campo && (foco === $("recepc") || foco === tela || foco === document.body)) { recepcaoUI.fechar(true); return; }
    }
    if (!$("ficha").hidden) {
      if ($("ficha").classList.contains("ficha-recepc") && !$("recepc").hidden) fecharFichaDoAtalho();
      else { fecharFicha(); focoNoMapa(); }
      return;
    }
    if (TV.ligada) { TV.desligar(); return; }
    if ($("palco-cartao").classList.contains("cheio")) { telaCheia(false); return; }
  }
  if (!predio || $("v-escritorio").hidden || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (["+", "=", "-", "0"].includes(ev.key)) TV.tocou();
  if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); irParaBusca(); }
  else if (ev.key === "+" || ev.key === "=") moverCamera({ x: cam.x, y: cam.y, k: degrau(true) });
  else if (ev.key === "-") { seguir = null; moverCamera({ x: cam.x, y: cam.y, k: degrau(false) }); }
  else if (ev.key === "0") $("ver-tudo").click();
});
// ---------- visitantes: quem mais está olhando (o /api/estado manda os outros, sem a própria sessão) ----------
let aparecer = true;   // "Aparecer no escritório", por navegador (ligado por padrão)
try { aparecer = localStorage.getItem("escritorio:aparecer") !== "nao"; } catch (e) { /* aba anônima: vale o padrão */ }
$("aparecer").checked = aparecer;
$("aparecer").addEventListener("change", () => {
  aparecer = $("aparecer").checked;
  try { localStorage.setItem("escritorio:aparecer", aparecer ? "sim" : "nao"); } catch (e) { /* fica só nesta visita */ }
  mostrarOlhando(); buscar();   // o servidor fica sabendo já na próxima leitura (quem desliga some em até 45 s)
});
// as pessoas da equipe no mapa (vida.js); a TV e quem desligou "Aparecer" leem sem marcar presença. Na prévia não há conta
addEventListener("aovivo", mostrarOlhando);   // a cada leitura das pessoas do andar
addEventListener("aovivo", atualizarResumoSala);   // gente, terminais e agenda novas: o resumo aberto acompanha
function ligarAoVivo() { if (!Brincar.demo && !config.previa && !config.demo) Vida.aoVivo({ invisivel: () => TV.invisivel || !aparecer }); }
// os outros vêm das pessoas deste andar no mapa (vida.js); antes da 1ª leitura e na prévia, do /api/estado.
// O texto é o botão que abre a lista de quem está no andar
function mostrarOlhando() {
  const lista = estado && Array.isArray(estado.visitantes) ? estado.visitantes : null, noMapa = Vida.olhando();
  $("olhando").hidden = (noMapa === null && !lista) || Brincar.demo;   // servidor antigo ou demonstração: sem a linha
  if ($("olhando").hidden) return;
  const outros = Math.min(noMapa ?? lista.length, 50), n = outros + (aparecer ? 1 : 0);
  textoSe($("olhando-txt"), aparecer && n === 1 ? "Só você está olhando" : !n ? "Ninguém mais olhando" : `${n} ${n === 1 ? "pessoa olhando" : "pessoas olhando"}`);
  desenharEquipe();
}

// ---------- a equipe no mapa (1.6 Onda 2): a lista do andar, o meu status, acenar, bater na porta e o mural ----------
// vida.js tem as pessoas, o "ir até" e os pedidos; o store (config.equipe) liga o status, o aceno e o mural. A lista só
// é redesenhada quando muda (o /api/ao-vivo chega a cada 1,5 s), e o foco volta para o mesmo botão
const NOME_STATUS = { disponivel: "Disponível", ocupado: "Ocupado", reuniao: "Em reunião", ausente: "Ausente" };
let equipeAberta = false, equipeAssinatura = "", minhaSala = "";
addEventListener("minha-sala", ev => { minhaSala = ev.detail && typeof ev.detail.sala === "string" ? ev.detail.sala : ""; equipeAssinatura = ""; desenharEquipe(); });
$("olhando-txt").addEventListener("click", () => abrirEquipe(!equipeAberta));
function abrirEquipe(abre, foco) {
  equipeAberta = abre;
  $("equipe").hidden = !abre; $("olhando-txt").setAttribute("aria-expanded", String(abre));
  if (!abre) return;
  equipeAssinatura = ""; desenharEquipe();
  const alvo = foco && $("equipe-lista").querySelector(`li[data-chave="${CSS.escape(foco)}"] button`);
  if (alvo) { alvo.focus(); alvo.closest("li").scrollIntoView({ block: "nearest" }); }
}
// a voz por proximidade (voz.js): quem está transmitindo, pelo texto "falando" na lista (nunca só a cor do balão)
function falandoDe(p) {
  if (!window.Voz) return false;
  if (p.eu) return Voz.estado() === "falando";
  const q = Vida.pessoas().find(x => x.ref === p.chave);
  return !!q && Voz.falando(q.usuario);
}
if (window.Voz) Voz.aoMudar(() => { equipeAssinatura = ""; desenharEquipe(); });
function desenharEquipe() {
  if (!equipeAberta || !mundo || !config) return;
  const eq = config.equipe, lista = Vida.equipe(mundo), noSaguao = Andar.perfil(config).noSaguao, total = Vida.noPredio();
  const dm = { equipe: eq, noSaguao }, comPainel = !!(window.ChatSala && ChatSala.abrirDM);   // o painel carrega depois do app.js
  const assinatura = JSON.stringify([lista, !!eq, total, minhaSala, comPainel, lista.map(falandoDe)]);
  if (assinatura === equipeAssinatura) return;
  equipeAssinatura = assinatura;
  const comTotal = noSaguao && total !== null;   // só no saguão: o total do prédio, sem nome (D12 a)
  textoSe($("equipe-predio"), comTotal ? `${total} ${total === 1 ? "pessoa" : "pessoas"} no prédio agora, somando todos os andares` : "");
  $("equipe-predio").hidden = !comTotal;
  const eu = lista.find(p => p.eu);
  $("meu-status").hidden = !eq || !eu;
  if (eq && eu && !$("meu-status").contains(document.activeElement)) { $("status-sel").value = eu.status || "disponivel"; $("status-txt").value = eu.texto; }
  const ativo = document.activeElement, voltar = ativo && ativo.dataset && ativo.dataset.acao && ativo.closest("#equipe-lista") ? [ativo.closest("li").dataset.chave, ativo.dataset.acao] : null;
  const salaMinha = eu ? eu.sala : "";
  $("equipe-lista").replaceChildren(...lista.map(p => {
    const li = elem("li", "equipe-pessoa"); li.dataset.chave = p.chave;
    const ico = elem("span", "status-ico"); ico.dataset.status = p.status || "nenhum"; ico.setAttribute("aria-hidden", "true");
    const quem = elem("span", "equipe-quem");
    quem.append(elem("span", "equipe-nome", p.eu ? `${p.nome} (você)` : p.nome),
      elem("span", "equipe-onde", [p.sala, p.status && NOME_STATUS[p.status], p.texto, falandoDe(p) && "falando"].filter(Boolean).join(" · ")));
    li.append(ico, quem);
    if (!p.eu) {
      const acoes = elem("span", "equipe-acoes");
      const botao = (acao, txt, rotulo) => { const b = elem("button", "botao fantasma", txt); b.type = "button"; b.dataset.acao = acao; b.setAttribute("aria-label", rotulo); return b; };
      acoes.append(botao("ir", "Ir até", `Ir até ${p.nome}`));
      if (Vida.dmCom(p.chave, dm)) acoes.append(botao("dm", "Mensagem direta", `Mensagem direta para ${p.nome}`));   // só no andar da empresa
      if (eq && p.status !== "ocupado") {   // ocupado não recebe aceno
        acoes.append(botao("aceno", "Acenar", `Acenar para ${p.nome}`));
        if (p.sala !== "Corredor" && p.sala !== salaMinha) acoes.append(botao("porta", "Bater na porta", `Bater na porta de ${p.nome}, na ${p.sala}`));
      }
      li.append(acoes);
    }
    return li;
  }));
  if (voltar) { const b = $("equipe-lista").querySelector(`li[data-chave="${CSS.escape(voltar[0])}"] button[data-acao="${voltar[1]}"]`); if (b) b.focus(); }
  const m = muralDaMinhaSala();
  $("equipe-mural").hidden = !(eq && eq.mural);
  textoSe($("equipe-mural"), m.canal === "geral" ? (noSaguao ? "Mural do prédio" : "Mural do andar") : `Mural da ${m.nome}`);
}
// o mural da sala onde o meu boneco está; na recepção e no corredor, o geral (no saguão, o do prédio)
function muralDaMinhaSala() {
  const s = minhaSala && predio ? [...predio.salas, ...predio.baixo].find(r => r.chave === minhaSala) : null;
  return !s || s.tipo === "recepcao" ? { canal: "geral", nome: "" } : { canal: "sala:" + s.chave, nome: s.nome };
}
$("equipe-lista").addEventListener("click", async ev => {
  const b = ev.target.closest("button[data-acao]"); if (!b || !mundo) return;
  const chave = b.closest("li").dataset.chave, acao = b.dataset.acao;
  textoSe($("equipe-aviso"), "");
  if (acao === "ir") { if (!Vida.irAtePessoa(mundo, chave)) textoSe($("equipe-aviso"), "Não achei um caminho até essa pessoa agora."); return; }
  if (acao === "dm") {
    const usuario = Vida.dmCom(chave, { equipe: config.equipe, noSaguao: Andar.perfil(config).noSaguao });
    if (usuario) ChatSala.abrirDM(usuario); else textoSe($("equipe-aviso"), "Essa pessoa já saiu do andar.");
    return;
  }
  const r = Vida.acenar(mundo, chave, acao);
  if (!r) { textoSe($("equipe-aviso"), "Essa pessoa já saiu do andar."); return; }
  const res = await r;
  textoSe($("equipe-aviso"), res.ok ? (acao === "porta" ? "Você bateu na porta." : "Você acenou.") : res.mensagem);
});
$("status-salvar").addEventListener("click", async () => {
  const r = await Vida.mudarStatus($("status-sel").value, $("status-txt").value.trim());
  textoSe($("equipe-aviso"), !r ? "" : r.ok ? "Status salvo." : r.mensagem);
  equipeAssinatura = ""; desenharEquipe();
});
$("status-txt").addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); $("status-salvar").click(); } });
$("equipe-mural").addEventListener("click", () => { const m = muralDaMinhaSala(); abrirMural(m.canal, m.nome); });

// aceno recebido e convocação para a reunião geral (vida.js): uma faixa curta, lida pelo leitor de tela (role=status)
let acenoTimer = 0;
function faixaAviso(texto) {
  const el = $("aceno-aviso");
  el.textContent = texto; el.hidden = false; clearTimeout(acenoTimer); acenoTimer = setTimeout(() => { el.hidden = true; }, 6000);
}
addEventListener("aceno", ev => {
  const d = ev.detail || {};
  faixaAviso(d.tipo === "porta" ? `${d.nome} bateu na porta` : `${d.nome} acenou para você`);
});
addEventListener("convocacao", ev => {
  const d = ev.detail || {};
  faixaAviso(`${d.nome} chamou a equipe para ${d.sala ? `a ${d.sala}` : "uma reunião"}`);
});

// o mural (GET /api/mural; fixar e tirar): só texto (textContent); relê quando o mural_v do canal no /api/ao-vivo muda
// (canal sem aviso não vem: null também conta como valor visto)
let muralCanal = null, muralVisto = null, muralAbriu = null;
function abrirMural(canal, nomeSala) {
  const d = $("dlg-mural"); if (!d.showModal) return;
  muralCanal = canal; muralAbriu = document.activeElement;
  textoSe($("mural-titulo"), canal === "geral" ? (Andar.perfil(config).noSaguao ? "Mural do prédio" : "Mural do andar") : `Mural da ${nomeSala}`);
  $("mural-lista").replaceChildren(); $("mural-vazio").hidden = true; textoSe($("mural-aviso"), "Abrindo…"); $("mural-texto").value = "";
  const soLe = !!(config.equipe && config.equipe.pode_escrever === false);   // o admin do prédio no andar de uma empresa só lê
  for (const id of ["mural-rotulo", "mural-texto", "mural-fixar"]) $(id).hidden = soLe;
  if (!d.open) d.showModal();
  carregarMural();
}
async function carregarMural() {
  const canal = muralCanal;
  muralVisto = Vida.muralV(canal);
  let d;
  try { d = await json(`api/mural?canal=${encodeURIComponent(canal)}`); } catch (e) { if (canal === muralCanal) textoSe($("mural-aviso"), "Não deu para abrir o mural agora."); return; }
  if (canal === muralCanal) mostrarMural(d);
}
const dataCurta = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };
function mostrarMural(d) {
  const avisos = d && Array.isArray(d.avisos) ? d.avisos.slice(0, 10) : [], moderar = !!(config.equipe && config.equipe.pode_moderar);
  textoSe($("mural-aviso"), "");
  $("mural-vazio").hidden = avisos.length > 0;
  $("mural-lista").replaceChildren(...avisos.map(a => {
    const li = elem("li", "mural-item"), nome = String(a.nome || "Alguém");
    li.append(elem("p", "mural-txt", String(a.texto || "")), elem("span", "mural-de", [nome, dataCurta(a.em)].filter(Boolean).join(" · ")));
    if (a.meu || moderar) { const b = elem("button", "botao fantasma", "Tirar"); b.type = "button"; b.dataset.id = String(a.id); b.setAttribute("aria-label", `Tirar o aviso de ${nome}`); li.append(b); }
    return li;
  }));
  const cheio = avisos.length >= 10;
  $("mural-fixar").disabled = cheio;
  if (cheio) textoSe($("mural-aviso"), "O mural está cheio (10 avisos). Tire um para fixar outro.");
}
$("form-mural").addEventListener("submit", async ev => {
  ev.preventDefault();
  const texto = $("mural-texto").value.trim();
  if (!texto) { textoSe($("mural-aviso"), "Escreva o aviso antes de fixar."); $("mural-texto").focus(); return; }
  const r = await postarResposta("api/mural/fixar", { canal: muralCanal, texto });
  if (r.status === 200) { $("mural-texto").value = ""; mostrarMural(r.d); textoSe($("mural-aviso"), "Aviso fixado."); }
  else textoSe($("mural-aviso"), mensagemDe(r, "Não deu para fixar agora. Tente de novo."));
});
$("mural-lista").addEventListener("click", async ev => {
  const b = ev.target.closest("button[data-id]"); if (!b) return;
  const r = await postarResposta("api/mural/tirar", { id: Number(b.dataset.id) });
  if (r.status === 200) { mostrarMural(r.d); textoSe($("mural-aviso"), "Aviso tirado."); $("mural-texto").focus(); }
  else textoSe($("mural-aviso"), mensagemDe(r, "Não deu para tirar agora. Tente de novo."));
});
$("mural-fechar").addEventListener("click", () => $("dlg-mural").close());
$("dlg-mural").addEventListener("click", ev => { if (ev.target === $("dlg-mural")) $("dlg-mural").close(); });   // clique no fundo escurecido
$("dlg-mural").addEventListener("close", () => { muralCanal = null; if (muralAbriu && muralAbriu.isConnected) muralAbriu.focus(); });
addEventListener("aovivo", () => { if (muralCanal && $("dlg-mural").open && Vida.muralV(muralCanal) !== muralVisto) carregarMural(); });


// ---------- modo TV (tv.js): a câmera e as notícias que o diretor usa ----------------
function salasComGente() { // salas com alguém visível dentro, na ordem do prédio
  const n = new Map();
  for (const b of mundo.bonecos.values()) { if (!visivel(b)) continue; const s = salaEm(b); if (s) n.set(s, (n.get(s) || 0) + 1); }
  return [...predio.salas, ...predio.baixo].filter(s => n.has(s)).map(s => ({ sala: s, n: n.get(s) }));
}
function seguirAgente(handle, ja) {
  const b = porHandle(handle); if (!b || !visivel(b)) return false;
  seguir = b.id;
  moverCamera({ x: b.x, y: b.y - 10, k: 3.2 * dpr }, ja);
  return true;
}
function ligarTV() {
  TV.iniciar({
    estado: () => estado,
    eventos: est => eventosDe(est).filter(v => FRASES_EVENTO[v.tipo] && porHandle(v.agente)),
    cena: () => { const c = socialLigada() && estado.social.cena; return c && typeof c.id === "string" && (c.tipo === "briga" || c.tipo === "greve") ? c : null; },
    salaDaCena: () => (predio.ringue && predio.ringue.sala) || null,
    salasComGente, seguirAgente, enquadrar,
    destaque(sala, ciclo) {
      const gente = [...mundo.bonecos.values()].filter(b => b.handle && visivel(b) && salaEm(b) === sala);
      const b = gente[ciclo % gente.length];
      return b && { handle: b.handle, ap: b.ap, nome: b.nome, atividade: textoEstado(b) };
    },
    temAgente: h => !!porHandle(h),
    agente: h => { const b = porHandle(h); return b ? { nome: b.nome, ap: b.ap } : null; },
    frase: tipo => FRASES_EVENTO[tipo] || "",
    verTudo: ja => verTudo(ja),
    soltar: () => { seguir = null; },
    irAoMapa: () => { if (location.hash && location.hash !== "#escritorio") { history.replaceState(history.state, "", "#escritorio"); rota(); } },
    aoLigar: () => Timelapse.preferir(),   // a TV fica com a gravação do time-lapse
    fecharFicha, telaCheia, mini,
  });
}
// time-lapse (timelapse.js): o prédio inteiro, sem mexer na câmera de quem olha (redesenha do jeito que estava antes de a tela pintar)
function fotografar(out, largura) {
  if (!predio || !mundo || !tela.width) return false;
  const antes = { x: cam.x, y: cam.y, k: cam.k, alvo: cam.alvo }, seg = seguir, t = performance.now();
  cam.alvo = null; seguir = null; Object.assign(cam, { x: predio.W / 2, y: predio.H / 2, k: encaixe() });
  desenharCena(t);
  out.width = largura; out.height = Math.round((largura * tela.height) / tela.width);
  out.getContext("2d").drawImage(tela, 0, 0, out.width, out.height);
  Object.assign(cam, antes); seguir = seg;
  desenharCena(t);
  return true;
}
function marcarSala(s) {
  guiaSalas?.selecionar(s);
  for (const b of $("salas").querySelectorAll("[data-sala]")) {
    const valor = String(!!s && b.dataset.sala === s.nome);
    if (b.getAttribute("aria-current") !== valor) b.setAttribute("aria-current", valor);
  }
}

// ---------- relógio e atualizações de 1 s -----------------------------------------
// faixa acima do mapa enquanto o escritório está fechado; segue a hora do mapa (?hora, Simulação, demonstração)
function mostrarExpediente(h) {
  const fora = Expediente.fora(h), f = $("faixa-fora");
  if (f.hidden === !fora) return;
  f.hidden = !fora;
  textoSe($("faixa-fora-txt"), `Fora do expediente · abre às ${Expediente.proximaAbertura()}`);
  $("faixa-fora-mudar").hidden = Brincar.demo;   // na demonstração o Personalizar não abre
}
// "Mudar o horário" da faixa e a placa do expediente no mapa (brincar.js): abrem o Personalizar já no campo "Abre às"
// (o rota() troca a tela no mesmo hashchange, antes)
function abrirExpediente() { addEventListener("hashchange", () => $("m-abre").focus(), { once: true }); location.hash = "#personalizar"; }
$("faixa-fora-mudar").addEventListener("click", ev => { ev.preventDefault(); abrirExpediente(); });

setInterval(() => {
  const c = Ceu.agora(), mo = Vida.momento();
  const f = (festa ? ` · ${festa.nome}` : "") + (mo ? ` · ${{ daily: "hora da daily", almoco: "almoço", cafe: "pausa do café" }[mo.nome]}` : "");
  const completo = `${c.hora} · ${c.periodo} · ${Clima.texto()}${f}`, curto = Clima.texto(true);
  const vivo = falhou ? "Sem conexão" : estado && estado.erro ? "Última leitura" : "Ao vivo";
  const icone = { limpo: c.escuro > 0.5 ? "☾" : "☀", nublado: "☁", neblina: "≋", garoa: "☂", chuva: "☂", tempestade: "⚡", neve: "❄" }[Clima.tipo()] || "";
  textoSe($("relogio"), `${vivo === "Ao vivo" ? "" : vivo + " · "}${c.hora}`); textoSe($("selo-icone"), icone); textoSe($("selo-temp"), curto);
  textoSe($("selo-mais"), `${vivo} · ${completo}`);
  $("selo-vivo").title = `${vivo} · ${completo}`; $("selo-vivo").setAttribute("aria-label", `${vivo} · ${completo}`);
  mostrarExpediente(c.h);
  if (!predio || !mundo || document.hidden) return;
  atualizarEstados(); atualizarSalas(); mostrarConexao();
  if (seguir) {
    const alvo = boneco(seguir) || Vida.terminais().find(k => k.id === seguir);
    if (alvo && visivel(alvo)) marcarSala(salaEm(alvo));
  }
  if (!$("ficha").hidden) renderFicha();
}, 1000);

// ---------- menu lateral: fixo no computador (dá para recolher); gaveta no celular -------
const menuLargo = matchMedia("(min-width: 901px)");
let lateralRecolhida = false, focoAntesDaGaveta = null;
try { lateralRecolhida = localStorage.getItem("escritorio:lateral") === "recolhida"; } catch (e) { /* aba anônima ou armazenamento bloqueado */ }
function gavetaAberta() { return document.body.classList.contains("gaveta-aberta"); }
function aplicarLateral() {
  document.body.classList.toggle("lateral-recolhida", lateralRecolhida && menuLargo.matches);
  if (menuLargo.matches) fecharGaveta();
  medirFaixa();
  $("abrir-menu").setAttribute("aria-label", menuLargo.matches ? "Mostrar o menu" : "Abrir o menu");
  ajustarEscala();
}
function recolherLateral(recolher) {
  lateralRecolhida = recolher;
  try { localStorage.setItem("escritorio:lateral", recolher ? "recolhida" : "fixa"); } catch (e) { /* fica só nesta visita */ }
  aplicarLateral();
  (recolher ? $("abrir-menu") : $("recolher")).focus();
}
function abrirGaveta(naBusca) {
  focoAntesDaGaveta = document.activeElement;
  document.body.classList.add("gaveta-aberta"); $("veu").hidden = false;
  $("abrir-menu").setAttribute("aria-expanded", "true");
  $("principal").inert = $("topo").inert = true;   // o resto da página fica fora do Tab e do leitor de tela
  (naBusca ? $("busca") : $("fechar-menu")).focus();
}
function fecharGaveta(devolverFoco) {
  if (!gavetaAberta()) return;
  fecharBusca();
  document.body.classList.remove("gaveta-aberta"); $("veu").hidden = true;
  $("abrir-menu").setAttribute("aria-expanded", "false");
  $("principal").inert = $("topo").inert = false;
  if (devolverFoco) (focoAntesDaGaveta && focoAntesDaGaveta.isConnected && focoAntesDaGaveta !== document.body ? focoAntesDaGaveta : $("abrir-menu")).focus();
}
// Ctrl K, "/" e a lupa da barra: o campo "Ir para…" da lateral (abre a gaveta ou mostra o menu recolhido)
function irParaBusca() {
  if (!menuLargo.matches && !gavetaAberta()) { abrirGaveta(true); return; }
  if (menuLargo.matches && lateralRecolhida) recolherLateral(false);
  $("busca").focus();
  if ($("busca-painel").hidden) abrirBusca();
}
// escolher sala ou agente na lateral leva ao mapa (e fecha a gaveta antes, para o foco ir à ficha)
function irParaEscritorio() {
  fecharGaveta();
  if (location.hash && location.hash !== "#escritorio") { location.hash = "#escritorio"; rota(); }   // já mostra o mapa: o foco vai para a ficha
}
function voltarDaBusca() {
  $("busca").value = ""; buscaIds = null; fecharBusca();
  irParaEscritorio(); marcarAndarNaUrl();
  fecharFicha(); fecharResumoSala(false);
  if (innerWidth <= 760) $("palco-cartao").scrollIntoView({ block: "start", behavior: menosMovimento.matches ? "auto" : "smooth" });
  tela.focus({ preventScroll: true });
}
// faixa de demonstração ou de prévia presa no topo: a lateral fixa começa embaixo dela
function medirFaixa() {
  const f = document.querySelector("body > .faixa-demo");
  document.documentElement.style.setProperty("--faixa", `${f && menuLargo.matches ? f.offsetHeight : 0}px`);
}
$("abrir-menu").addEventListener("click", () => (menuLargo.matches ? recolherLateral(false) : abrirGaveta(false)));
$("recolher").addEventListener("click", () => recolherLateral(true));
$("fechar-menu").addEventListener("click", () => fecharGaveta(true));
$("veu").addEventListener("click", () => fecharGaveta(true));
$("topo-busca").addEventListener("click", irParaBusca);
$("atalho-tv").addEventListener("click", () => $("modo-tv").click());
$("dock-agentes").addEventListener("click", irParaBusca);
$("dock-mapa").addEventListener("click", () => {
  $("palco-cartao").scrollIntoView({ block: "center" });
  tela.focus({ preventScroll: true });
});
$("dock-rever").addEventListener("click", () => $("abrir-timelapse").click());
menuLargo.addEventListener("change", aplicarLateral);
for (const id of ["t-salas", "t-agentes"]) $(id).addEventListener("click", () => {   // seções recolhíveis da lateral
  const b = $(id), abrir = b.getAttribute("aria-expanded") !== "true";
  b.setAttribute("aria-expanded", String(abrir)); $(b.getAttribute("aria-controls")).hidden = !abrir;
});
aplicarLateral();

// ---------- andares: o elevador do prédio -----------------------------------------------
// Cada workspace do agentes.chat é um andar, com a sua conexão e os seus times. O /api/config traz "andares" (o principal
// primeiro) e "andar" (o atual). Com um andar só, o elevador fica escondido e a tela é a de sempre. Trocar de andar não
// recarrega a página: relê o config, zera o que era do outro andar e o prédio é refeito na próxima leitura do estado.
let andares = [], chaveElevador = "", trocando = false;
function lerAndares(c) {   // só ids e nomes conferidos; texto vem do servidor e entra por textContent
  const lista = c && Array.isArray(c.andares) ? c.andares : [];
  return lista.filter(a => a && Andar.valido(a.id) && typeof a.nome === "string" && a.nome && a.nome.length <= 80)
    .map(a => ({ id: a.id, nome: a.nome, conexao: typeof a.conexao === "string" ? a.conexao : "", cidade: Andar.cidadeOk(a.cidade) })).slice(0, 7);
}
const nomeDoAndar = id => (andares.find(a => a.id === id) || { nome: "principal" }).nome;
const anunciarAndar = t => { $("modo-anuncio").textContent = t; };
function mostrarElevador() {
  andares = lerAndares(config);
  const varios = andares.length >= 2 && !Brincar.demo;
  // os links do escritório que levam ao OAuth e ao modo construção seguem o andar atual
  const principal = Andar.atual === Andar.PRINCIPAL;
  for (const a of document.querySelectorAll("[data-conectar]")) a.setAttribute("href", "/oauth/conectar" + (principal ? "" : `?andar=${Andar.atual}`));
  if (Brincar.demo) $("atalho-decorar").href = "construir.html?demo=1";
  else for (const a of document.querySelectorAll("#as-construcao a, #m-construcao a, #atalho-decorar")) a.setAttribute("href", "construir.html" + (principal ? "" : `#andar=${Andar.atual}`));
  const chave = JSON.stringify(andares);
  const atual = andares.find(a => a.id === Andar.atual) || andares[0];
  for (const caixa of document.querySelectorAll("[data-elevador]")) {
    caixa.hidden = !varios;
    if (!varios) continue;
    const sel = caixa.querySelector("select");
    if (chave !== chaveElevador || sel.options.length !== andares.length) {   // sem refazer a lista aberta a cada leitura
      sel.replaceChildren(...andares.map(a => { const o = elem("option", null, Andar.rotuloAndar(a)); o.value = a.id; return o; }));
    }
    sel.value = atual.id;
    caixa.querySelector(".elevador-led").dataset.conexao = atual.conexao;
    const estadoAndar = caixa.querySelector(".elevador-estado"); if (estadoAndar) { textoSe(estadoAndar, Andar.estadoDoAndar(atual.conexao)); estadoAndar.dataset.conexao = atual.conexao; }
    const onde = atual.cidade ? ` · ${atual.cidade}` : "";
    sel.title = atual.conexao ? `Andar ${atual.nome}${onde}: ${Andar.rotuloConexao(atual.conexao)}` : `Andar ${atual.nome}${onde}`;
  }
  chaveElevador = chave;
  document.body.classList.toggle("com-andares", varios);
  desenharFavoritos();
  if (vistaPredio && recepcaoUI?.estaAberto() && linhasPredio.length) desenharResumoPredio();
}
for (const sel of document.querySelectorAll("[data-elevador] select")) sel.addEventListener("change", () => trocarAndar(sel.value));
// só a lista de andares (a conexão de cada um muda sem o config do andar atual mudar)
let leituraElevador = 0;
const lerElevador = coordenarLeitura(async () => {
  if (Brincar.demo || trocando) return;
  const geracao = Andar.geracao;
  const leitura = ++leituraElevador, vigente = () => leitura === leituraElevador && geracao === Andar.geracao;
  try {
    const c = await json("api/config");
    if (!vigente()) return;
    config.andares = c.andares; config.andar = c.andar; mostrarElevador();
    return c;
  } catch (e) { if (vigente() && e instanceof AndarInvalido) voltarAoPrincipal(); }
});
function recarregarAndares(interativa) { return lerElevador(interativa); }
setInterval(() => { if (!document.hidden && andares.length >= 2) recarregarAndares(); }, 60000);

// o endereço leva #andar=<id> enquanto se está no mapa (as outras telas usam o # para a rota; o andar continua guardado)
function marcarAndarNaUrl() {
  const h = location.hash, base = location.pathname + location.search;
  if (Andar.atual !== Andar.PRINCIPAL) { if (!h || h === "#escritorio" || Andar.doHash(h)) history.replaceState(history.state, "", `${base}#andar=${Andar.atual}`); }
  else if (Andar.doHash(h)) history.replaceState(history.state, "", base);
}
function sairDoAndarInvalido() { Andar.limpar(); marcarAndarNaUrl(); }   // 404 {"codigo":"andar"}: o guardado não vale mais
function voltarAoPrincipal() { trocarAndar(Andar.PRINCIPAL, `Esse andar não está mais disponível. Você voltou para ${config && Andar.perfil(config).saguao ? "o saguão" : "o andar principal"}.`); }

// zera o que era do andar de antes: ficha, conversa aberta, eventos e pedidos deduzidos, social e greve
function reiniciarAndar() {
  limparFilaRecepcao();   // a fila do andar de antes não sobrevive à troca
  fecharResumoSala(false);   // e o resumo da sala também não
  Vida.aoVivo(null);   // as pessoas e o seq são do andar de antes
  assinatura = ""; selecionado = null; estadoAndar = "";
  eventosLocais = []; statusAnterior = null; vistosEvento.clear();
  resolvidosLocais = []; pedidosAnteriores = null; resolvidosDaLeitura = leituraDosResolvidos = null; chaveAprov = "";
  convAberta = null; convLida = ""; convDesenho = ""; pedidoConv++; pedidoConversa++; $("conv-aberta").replaceChildren();
  amizades = null; pedidoAmizades++; cenaVista = null; releitura = releituraPlacar = 0; greveVista = null;
  if ($("dlg-placar").open) $("dlg-placar").close();
  if ($("dlg-mural").open) $("dlg-mural").close();
  Jornal.reiniciar();
  if (window.Ajustes) Ajustes.esquecerAndar();
}
async function trocarAndar(id, aviso) {
  if (Brincar.demo || trocando || !Andar.valido(id)) { mostrarElevador(); return; }
  const anterior = Andar.atual;
  if (id === anterior) { mostrarElevador(); return; }
  trocando = true;
  globalThis.Comando?.suspender();
  Timelapse.suspender(); LinhaTempo.limpar();
  window.Mesa?.encerrar();
  window.AcoesBots?.fechar();
  Andar.definir(id);
  limparFilaRecepcao();   // a fila antiga some já na troca, sem esperar a leitura do andar novo
  if (fichaPendencia) fecharFicha();
  fecharResumoSala(false);   // o resumo da sala do andar de antes também
  try {
    const c = await json("api/config");   // com o andar novo; falhando, nada do andar de antes é mexido
    const mapaJson = await json(Andar.com("tema/atlas.json"));   // a arte do andar novo, antes de remontar o prédio
    const img = await imagem(Andar.com(`tema/atlas.png?v=${encodeURIComponent(mapaJson.versao || "")}`));
    reiniciarAndar();
    enquadradoInicial = false; cam.mexeu = false;   // o novo andar enquadra de novo, mesmo se a câmera foi mexida no anterior
    Andar.seguir(c);   // pediu o principal sem ter acesso: o servidor respondeu pelo primeiro andar da conta
    config = c; Expediente.definir(c.expediente); if (window.Radio) Radio.configurar(c.radio); if (window.Voz) Voz.configurar(c.voz); aplicarConfig();
    await trocarLogo(config.logo);   // o logo do mapa é o do andar novo (o do topo já trocou no aplicarMarca)
    atlas = { img, json: mapaJson };   // a arte do andar novo; o prédio é remontado na leitura seguinte
    marcarAndarNaUrl();
    if (!$("v-personalizar").hidden) Ajustes.abrir(config);
    const geracao = Andar.geracao;
    trocando = false;
    const carregou = await buscar(true);
    if (geracao !== Andar.geracao) return false;
    ligarAoVivo();
    if (carregou && $("tela")?.animate && !menosMovimento.matches) $("tela").animate([
      { clipPath: "inset(0 49% 0 49%)", opacity: 0.4 }, { clipPath: "inset(0)", opacity: 1 }
    ], { duration: 360, easing: "steps(9, end)" });
    anunciarAndar(aviso || `Você está no andar ${nomeDoAndar(Andar.atual)}.`);
    return !!carregou && Andar.atual === id;
  } catch (e) {
    trocando = false;
    if (id === Andar.PRINCIPAL) { falhou = true; mostrarConexao(); atualizarEstados(); setTimeout(() => location.reload(), 10000); return; }   // como a carga inicial
    Andar.definir(anterior);
    globalThis.Comando?.atualizar();
    if (e instanceof AndarInvalido && Array.isArray(config.andares)) config.andares = config.andares.filter(a => a.id !== id);
    mostrarElevador();
    if (estado && estadoAndar === Andar.atual) desenharPainel();   // a fila do andar de antes volta com a leitura que já estava na tela
    posicionarRecepcao();
    anunciarAndar(e instanceof AndarInvalido ? "Esse andar não está mais disponível." : "Não deu para ir para esse andar agora. Tente de novo.");
    if (e instanceof AndarInvalido) recarregarAndares();
  }
}

// ---------- telas (rotas pelo #) ---------------------------------------------------
let telaAtual = "";
function rota() {
  if (gavetaAberta()) { fecharGaveta(); $("principal").focus({ preventScroll: true }); }   // item do menu na gaveta: o foco vai ao conteúdo
  const r = (location.hash || "#escritorio").slice(1);
  const TELAS = ["escritorio", "conversas", "aprovacoes", "jornal", "reunioes", "personalizar", "novidades", "ajuda"];
  // na demonstração o Personalizar não existe: ele grava a marca no servidor de verdade
  // reuniões só com config.equipe.reunioes (fora do saguão, com o store ligado)
  const valida = TELAS.includes(r) && !(r === "personalizar" && Brincar.demo) && !(r === "reunioes" && !Reunioes.ligado(config)) && Andar.telaLiberada(r, config) ? r : "escritorio";
  for (const v of TELAS) $(`v-${v}`).hidden = v !== valida;
  // outra tela começa no topo (sem isso, voltar do Personalizar ao Escritório deixava o mapa fora de vista); o pulo para
  // uma âncora da mesma tela (#principal, #aviso-greve) não troca de tela e fica como está
  if (telaAtual && valida !== telaAtual) scrollTo({ top: 0, behavior: "instant" });
  telaAtual = valida;
  if (valida === "personalizar" && window.Personalizar) { Personalizar.abrir(config); if (window.Ajustes) Ajustes.abrir(config); Reunioes.ajustes(config); }
  if (valida === "reunioes") Reunioes.abrir();
  if (valida === "conversas") paginaConversas();
  if (valida === "jornal") Jornal.abrir();
  if (valida === "novidades") Novidades.abrir(); else Novidades.fechar();
  document.querySelectorAll("[data-rota]").forEach(a => { if (a.dataset.rota === valida) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (valida !== "escritorio") { TV.desligar(); telaCheia(false); }
  else { ajustarEscala(); enquadrarInicial(); }
}

// ajuda: procurar nas perguntas, com o termo destacado, a contagem e "Copiar" nos comandos de terminal
const faqOriginal = new Map();
function prepararPergunta(d, q) {
  if (!faqOriginal.has(d)) faqOriginal.set(d, d.innerHTML);
  d.innerHTML = faqOriginal.get(d);   // conteúdo fixo do próprio index.html
  const ok = !q || normalizar(d.textContent).includes(q);
  if (q && ok) { // <mark> em cada ocorrência, ignorando acentos e maiúsculas
    const nos = [], w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) nos.push(w.currentNode);
    for (const no of nos) {
      const txt = no.nodeValue, mapa = [];
      let norm = "";
      for (let i = 0; i < txt.length; i++) for (const ch of normalizar(txt[i])) { norm += ch; mapa.push(i); }
      let ini = norm.indexOf(q); if (ini < 0) continue;
      const frag = document.createDocumentFragment(); let ultimo = 0;
      for (; ini >= 0; ini = norm.indexOf(q, ini + q.length)) {
        const a = mapa[ini], b = mapa[ini + q.length - 1] + 1;
        frag.append(txt.slice(ultimo, a), elem("mark", null, txt.slice(a, b))); ultimo = b;
      }
      frag.append(txt.slice(ultimo)); no.replaceWith(frag);
    }
  }
  for (const c of d.querySelectorAll("code.cmd")) {
    const bt = elem("button", "copiar"); bt.type = "button"; bt.setAttribute("aria-label", `Copiar o comando: ${c.textContent}`);
    const ic = elem("span", "ic"); ic.append(iconeSvg("copiar")); bt.append(ic, elem("span", null, "Copiar"));
    bt.addEventListener("click", async () => {
      let ok2 = true; try { await navigator.clipboard.writeText(c.textContent); } catch (e) { ok2 = false; }
      bt.lastChild.textContent = ok2 ? "Copiado" : "Selecione e copie"; setTimeout(() => { bt.lastChild.textContent = "Copiar"; }, 1600);
    });
    c.after(bt);
  }
  return ok;
}
function buscarNaAjuda() {
  const q = normalizar($("faq-busca").value.trim());
  let n = 0;
  for (const d of document.querySelectorAll(".faq details")) { const ok = prepararPergunta(d, q); d.hidden = !ok; if (ok) n++; if (q && ok) d.open = true; }
  for (const h of document.querySelectorAll(".faq .faq-grupo, .faq .atalhos")) h.hidden = !!q;
  $("faq-total").hidden = !q;
  $("faq-total").textContent = n ? `${n} ${n === 1 ? "resposta" : "respostas"}` : "Nenhuma pergunta com esse termo.";
}
$("faq-busca").addEventListener("input", buscarNaAjuda);
buscarNaAjuda();

// aviso no celular (avisar.js e sw.js): o toque abre /?agente=<id>; aqui o mapa vai até ele
function irAoAgente(id) {
  if (location.hash && location.hash !== "#escritorio") { location.hash = "#escritorio"; rota(); }
  const b = boneco(id); if (b) focarAgente(b, { seguir: true, foco: true });
}
function irAoAgentePedido() {
  const u = new URL(location.href), id = u.searchParams.get("agente");
  if (!id) return;
  u.searchParams.delete("agente"); history.replaceState(history.state, "", u);   // recarregar não volta a abrir
  irAoAgente(id);
}
// o toque no aviso de reunião (sw.js): troca de andar e abre a agenda com o foco nessa reunião. Sem a aba aberta, o sw.js
// abre /?reuniao=<id>#andar=<id>
async function abrirReuniao(andar, id) {
  if (andar !== Andar.atual) await trocarAndar(andar);
  if (andar !== Andar.atual) return;   // a troca falhou: fica onde está
  Reunioes.destacar(id);
  if (location.hash === "#reunioes") rota(); else location.hash = "#reunioes";
}
function irReuniaoPedida() {
  const u = new URL(location.href), id = Number(u.searchParams.get("reuniao"));
  if (!u.searchParams.has("reuniao")) return;
  u.searchParams.delete("reuniao"); history.replaceState(history.state, "", u);   // recarregar não volta a abrir
  if (Number.isSafeInteger(id) && id > 0) abrirReuniao(Andar.atual, id);
}
Avisar.iniciar({ demo: () => Brincar.demo });
Reunioes.iniciar({ salas: () => (predio ? [...predio.salas, ...predio.baixo] : []) });
Timelapse.iniciar({
  fotografar,
  escopo() {
    if (Apresentacao.ligado() || !recepcaoDoAndarAtual() || (window.AcessoSessao && !AcessoSessao.paginaAtiva())) return "";
    const conta = chaveContaFavoritos();
    return conta ? JSON.stringify([conta, Andar.atual]) : "";
  },
  podeGravar: () => !!predio && !naSimulacao() && !Brincar.demo && !Expediente.fora(Ceu.agora().h),
  demo: () => Brincar.demo,
});
// jornal (jornal.js): os nomes e as aparências saem desta tela; o resto vem do /api/jornal
Jornal.iniciar({
  agente: id => {
    const b = boneco(id); if (b) return { nome: b.nome, ap: b.ap };
    const a = ((estado && estado.agentes) || []).find(x => x.id === id);
    return a ? { nome: a.nome, ap: aparencia(a.handle) } : null;
  },
  empresa: () => (config && config.empresa) || "",
  andar: () => (Andar.atual === Andar.PRINCIPAL ? "" : (andares.find(a => a.id === Andar.atual) || {}).nome || ""),
  demo: () => Brincar.demo,
  socialLigada, mini,
});
// novidades (novidades.js): o histórico de mudanças e o selo "Novo" no menu
Novidades.iniciar();

pintarIcones(document);
window.addEventListener("hashchange", () => { const id = Andar.doHash(location.hash); if (id && id !== Andar.atual) trocarAndar(id); });
window.addEventListener("hashchange", rota);
window.addEventListener("resize", () => { medirFaixa(); ajustarEscala(); marcarRolavel(); posicionarRecepcao(); sincronizarFiltros(); });
rota();
sincronizarFiltros();
// a abertura do Firmópolis (abertura.js): uma vez por sessão, por cima do carregamento; a TV liga direto
if (window.Abertura && new URLSearchParams(location.search).get("tv") !== "1") Abertura.tocar();
iniciar().catch(() => { falhou = true; mostrarConexao(); atualizarEstados(); setTimeout(() => location.reload(), 10000); });
window.addEventListener("acesso:descartar", () => {
  rascunhos.clear();
  fecharFicha();
  fecharConvPagina();
  window.ChatSala?.fechar(false);
});
async function abrirAviso(a) {
  if (!a) return;
  if (a.andar !== Andar.atual) await trocarAndar(a.andar);
  if (a.andar === Andar.atual && a.canal && window.ChatSala && ChatSala.abrirCanal) ChatSala.abrirCanal(a.canal);   // a troca falhou: fica onde está
}
montarRecepcao();   // o atalho da recepção já existe no HTML; só liga os eventos e aplica a preferência
// PWA (ícone na tela de início): o sw.js não guarda nada; sem ele (http fora do localhost, servidor antigo), o app abre igual
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // toque no aviso com esta aba aberta: o sw.js foca a aba e manda ir ao agente, ou (aviso pessoal: menção, DM, aceno,
  // porta) o andar e o canal: troca para o andar e abre o canal no painel (chat_sala.js)
  navigator.serviceWorker.addEventListener("message", async ev => {
    if (window.AcessoSessao && !await AcessoSessao.revalidar()) return;
    const d = ev.data;
    if (d && d.tipo === "reuniao" && Andar.valido(d.andar) && Number.isSafeInteger(d.reuniao) && d.reuniao > 0) abrirReuniao(d.andar, d.reuniao);
    else if (ev.data && ev.data.tipo === "agente" && typeof ev.data.agente === "string") irAoAgente(ev.data.agente);
    else abrirAviso(Andar.doAviso(ev.data));
  });
}
