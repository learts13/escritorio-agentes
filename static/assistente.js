// Assistente de instalação, no lugar das boas-vindas. Abre sozinho uma vez por sessão só quando NENHUMA fonte de agentes
// está ativa (o agentes.chat sem conexão ou recusado e a ponte local desligada, sem espelho); espera a 1ª conferência da
// ponte para decidir. Reabre pelo Personalizar e pela faixa "Conectar uma fonte"; não abre na demonstração.
// Passos: fontes, cidade, nome/cor/logo, times (só com o agentes.chat conectado e agentes) e pronto. O passo das fontes
// mostra um cartão por fonte (agentes.chat, ponte local, Tucano, MausBot e OpenBot) com o estado de cada uma e um
// guia curto; a pessoa liga uma, várias ou nenhuma. Cada passo salva na hora, pela própria rota (/oauth/conectar, o token
// da ponte em Ponte.usarToken, /api/clima, /api/logo e /api/marca), e todos têm "Pular". O "Conectar ao agentes.chat" sai
// da página: grava escritorio:assistente=fontes no sessionStorage e, na volta do agentes.chat, o assistente reabre ali.
"use strict";
const Assistente = (() => {
  const $ = id => document.getElementById(id);
  const PASSOS = [["fontes", "De onde vêm os seus agentes?"], ["cidade", "Onde fica o escritório?"], ["marca", "Como se chama a sua empresa?"],
    ["times", "Organizar em times?"], ["pronto", "Pronto!"]];
  const RETOMAR = "escritorio:assistente", VISTO = "escritorio:assistente-visto";
  let cfg = null, lerConfig = () => null, lerEstado = () => null, passo = "fontes", recarregar = false, montado = false, vigia = 0, corEscolhida = null;
  let irPara = "";   // para onde a página vai ao fechar ("Montar os times" ou "Ir para o escritório")
  let guiaAberto = "";   // o guia de fonte à vista no passo das fontes ("" = a lista de cartões)
  let decidirAbrir = false;   // a abertura sozinha espera a 1ª conferência da ponte (ponte-situacao)

  const guardar = (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
  const ler = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const estadoAgora = () => lerEstado() || {};
  const conexao = () => (typeof estadoAgora().conexao === "string" ? estadoAgora().conexao : "carregando");
  const agentes = () => (Array.isArray(estadoAgora().agentes) ? estadoAgora().agentes.length : 0);
  const temTimes = () => conexao() === "conectado" && agentes() > 0;
  const passosValem = () => PASSOS.filter(([k]) => k !== "times" || temTimes());
  function aviso(id, t, tipo) { const a = $(id); a.textContent = t; a.className = "aviso-form" + (tipo ? ` ${tipo}` : ""); }
  function texto(el, t) { if (el && el.textContent !== t) el.textContent = t; }
  // o botão de seguir de cada passo: "Pular" (fantasma) até salvar ou conectar, depois "Seguir" (principal)
  function seguir(sec, pronto) { const b = sec.querySelector("[data-seguir]"); if (b.dataset.rotulo == null) b.dataset.rotulo = b.textContent; b.textContent = pronto ? "Seguir" : b.dataset.rotulo; b.className = pronto ? "botao" : "botao fantasma"; return b; }
  const secao = k => document.querySelector(`#assistente .as-passo[data-passo="${k}"]`);

  // ---------- as fontes ---------------------------------------------------------------------
  const ponte = () => window.Ponte || null;
  // AGENTES_ORG vazio no servidor: o agentes.chat não existe neste escritório (indisponível, sem Conectar)
  const semAgentes = () => { const c = lerConfig(); return !!c && c.agentes_chat === false; };
  const agentesAtivo = () => ["conectado", "pausa", "falha", "conferindo"].includes(conexao());
  const ponteAtiva = () => !!(ponte() && ponte().ativa());
  // as três fontes que a ponte lê de fora: o provedor (como sai do ponte.js) e o plural de quem aparece no mapa
  const FONTES_PONTE = { tucano: ["Tucano", "tucaninho", "tucaninhos"], openbot: ["OpenBot", "dono", "donos"], mausbot: ["MausBot", "bot", "bots"] };
  const provedoresPonte = new Set(Object.values(FONTES_PONTE).map(([p]) => p));
  const daFonte = f => (ponte() ? ponte().terminais().filter(t => t.provedor === FONTES_PONTE[f][0]).length : 0);
  const terminais = () => (ponte() ? ponte().terminais().filter(t => !provedoresPonte.has(t.provedor)).length : 0);
  const algumaAtiva = () => agentesAtivo() || ponteAtiva();
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  // o mesmo vocabulário da faixa da recepção e de Personalizar > Fontes de agentes (static/fontes.js)
  const fonte = () => window.Fontes;
  const compor = (estado, detalhe) => fonte().texto(estado, detalhe);
  // o estado curto de cada cartão, com o nome do estado sempre por extenso (a cor nunca vai sozinha)
  function estadoDaFonte(f) {
    const F = fonte();
    if (f === "agenteschat") {
      const r = F.doConexao(estadoAgora(), semAgentes());
      return [compor(r.estado, r.detalhe), F.tipo(r.estado)];
    }
    if (f === "ponte") {
      const p = ponte(), r = F.daPonte(p);
      if (r.estado !== F.LIGADA) return [compor(r.estado, r.detalhe), F.tipo(r.estado)];
      const n = terminais(), onde = p && p.situacao() === "servidor" ? "pelo espelho" : "";
      const detalhe = n ? plural(n, "terminal", "terminais") + (onde ? ` · ${onde}` : "") : onde;
      return [compor(r.estado, detalhe), F.tipo(r.estado)];
    }
    const [, um, varios] = FONTES_PONTE[f], n = daFonte(f);   // sem ninguém da fonte no mapa: desligada, sem alarme
    if (n > 0) return [compor(F.LIGADA, plural(n, um, varios)), F.tipo(F.LIGADA)];
    return [compor(F.DESLIGADA, F.daPonte(ponte()).estado === F.LIGADA ? `sem ${varios}` : "precisa da ponte ligada"), F.tipo(F.DESLIGADA)];
  }
  function mostrarConexao() {   // o guia do agentes.chat: o mesmo texto de antes, com o "Reconectar" quando recusou
    const c = conexao(), erro = typeof estadoAgora().erro === "string" ? estadoAgora().erro : "";
    const textos = { conectado: "Conectado. Os agentes já aparecem no mapa.", sem_conexao: "Ainda não conectado.", carregando: "Conferindo a conexão…",
      recusada: erro ? erro.charAt(0).toUpperCase() + erro.slice(1).replace(/\.?$/, ".") : "O agentes.chat recusou a leitura.",
      outra_org: "Conectado em outro workspace do agentes.chat. Reconecte este andar escolhendo o workspace certo.",
      pausa: "Conectado, mas o agentes.chat pediu uma pausa nas leituras. Aguardando nova tentativa.",
      falha: "Conectado, mas o agentes.chat não respondeu na última leitura. Aguardando nova tentativa.",
      conferindo: "Conectado. Conferindo se a conta é do workspace deste andar." };
    const indisponivel = semAgentes();
    texto($("as-conexao"), indisponivel ? "Indisponível: o servidor deste escritório está sem a variável AGENTES_ORG. Quem administra o servidor liga o agentes.chat definindo AGENTES_ORG com o id da organização e reiniciando o serviço."
      : Object.hasOwn(textos, c) ? textos[c] : textos.carregando);
    $("as-conectar").hidden = $("as-copiar-link").hidden = agentesAtivo() || indisponivel;
    texto($("as-conectar"), c === "recusada" || c === "outra_org" ? "Reconectar" : "Conectar ao agentes.chat");
    const troca = !indisponivel && typeof enderecoTrocado === "function" ? enderecoTrocado() : "";   // o mesmo aviso do endereço trocado (app.js)
    $("as-base").hidden = !troca; texto($("as-base"), troca);
  }
  function mostrarFontes() {
    for (const f of ["agenteschat", "ponte", "tucano", "mausbot", "openbot"]) {
      const [t, tipo] = estadoDaFonte(f), e = $(`as-e-${f}`);
      texto(e, t); e.className = "as-fonte-estado" + (tipo ? ` ${tipo}` : "");
      const bt = document.querySelector(`#assistente [data-guia="${f}"]`);
      texto(bt, tipo === "ok" ? "Ver o guia" : "Como ligar");
      bt.closest(".as-fonte").classList.toggle("ativa", tipo === "ok");
    }
    mostrarConexao();
    const p = ponte();
    if (p) { const [t, tipo] = estadoDaFonte("ponte"); texto($("as-pt-estado"), p.situacao() === "desligada" && !p.ativa() ? "" : t); $("as-pt-estado").className = "as-status" + (tipo ? ` ${tipo}` : ""); }
    const [tt, ttipo] = estadoDaFonte("tucano"); texto($("as-tc-estado"), tt); $("as-tc-estado").className = "as-status" + (ttipo ? ` ${ttipo}` : "");
    for (const [f, id] of [["mausbot", "as-mb-estado"], ["openbot", "as-ob-estado"]]) {
      const [t, tipo] = estadoDaFonte(f); texto($(id), t); $(id).className = "as-status" + (tipo ? ` ${tipo}` : "");
    }
    const rec = $("as-pt-reconectar");   // a ponte caiu e está tentando de novo: dá para reconectar na hora
    if (rec) rec.hidden = !(p && p.situacao() === "sem-ponte" && typeof p.reconectar === "function");
    seguir(secao("fontes"), algumaAtiva());
  }
  // a lista de cartões ou o guia de uma fonte; o foco vai para o título do guia (ou volta ao botão do cartão)
  function verGuia(f) {
    const antes = guiaAberto;
    guiaAberto = f;
    $("as-fontes").hidden = !!f;
    for (const g of document.querySelectorAll("#assistente .as-guia")) g.hidden = g.dataset.guiaDe !== f;
    $("as-voltar").hidden = !f;
    if (f) $(`as-guia-${f}`).querySelector(".as-guia-titulo").focus();
    else if (antes) { const bt = document.querySelector(`#assistente [data-guia="${antes}"]`); if (bt) bt.focus(); }
  }
  // O mesmo provedor do mapa escolhe o avatar no cartão.
  function cartaoTerminal(provedor, cor) {
    const quem = { provedor, nome: provedor };
    return c => Sprites.terminal(c, 4, 20, 0, false, cor, 0, "acenar", quem);
  }
  const FAMILIA = { agenteschat: c => Sprites.bichinho(c, 0, 21, 0, false, 2, 0, "acenar"),
    ponte: cartaoTerminal("Claude Code", 1), tucano: cartaoTerminal("Tucano", 1),
    mausbot: cartaoTerminal("MausBot", 3), openbot: cartaoTerminal("OpenBot", 4) };
  function desenharFamilias() {
    if (!window.Sprites) return;
    for (const li of document.querySelectorAll("#assistente .as-fonte")) {
      const cv = li.querySelector("canvas"), c = cv.getContext && cv.getContext("2d"), f = FAMILIA[li.dataset.fonte];
      if (!c || !f) continue;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.imageSmoothingEnabled = false; c.scale(2, 2);
      try { f(c); } catch (e) { /* sem o sprite, o cartão segue com o nome e o texto */ }
    }
  }

  // ---------- passos ----------------------------------------------------------------------
  const preparar = {
    fontes() { verGuia(""); desenharFamilias(); mostrarFontes(); vigia = setInterval(mostrarFontes, 2000); },   // o estado chega a cada 10 s
    cidade() {
      $("as-cidade").textContent = cfg.clima && cfg.clima.cidade ? `Agora: ${cfg.clima.cidade}.` : "Sem cidade ainda: o céu fica sempre limpo.";
      aviso("as-cidade-aviso", ""); seguir(secao("cidade"), false);
    },
    marca() {
      $("bv-empresa").value = cfg.marca_exemplo === true ? "" : cfg.empresa || "";
      corEscolhida = cfg.cor || Personalizar.PALETA[0][0];
      for (const i of document.querySelectorAll("#bv-paleta input")) i.checked = i.value.toLowerCase() === corEscolhida.toLowerCase();
      aviso("bv-aviso", "");
    },
    times() {
      const n = agentes();
      $("as-times-texto").textContent = `Hoje são ${n} ${n === 1 ? "agente" : "agentes"}. Sem times, todos sentam juntos na sala “Novos”; com times, cada um ganha uma sala com a própria cor e o ícone na placa. Os times se montam em Personalizar.`;
    },
    pronto() {
      const aviso = $("as-construcao"), atual = lerConfig();
      aviso.hidden = !atual || !Andar.perfil(atual).admin;
      if (!aviso.hidden) aviso.querySelector("a").href = "construir.html" + (Andar.atual === Andar.PRINCIPAL ? "" : `#andar=${Andar.atual}`);
    },
  };

  function ir(k) {
    clearInterval(vigia);
    if (k === "times" && !temTimes()) k = "pronto";
    passo = k;
    const lista = passosValem(), n = lista.findIndex(([p]) => p === k);
    for (const s of document.querySelectorAll("#assistente .as-passo")) s.hidden = s.dataset.passo !== k;
    $("as-progresso").textContent = `Passo ${n + 1} de ${lista.length}`;
    $("as-titulo").textContent = PASSOS.find(([p]) => p === k)[1];
    preparar[k]();
    $("as-titulo").focus();   // o leitor de tela lê o título do passo novo
  }
  const seguinte = () => { const ks = PASSOS.map(([p]) => p); ir(ks[ks.indexOf(passo) + 1] || "pronto"); };

  // copiar um comando (ou o link do OAuth); sem a área de transferência (fora de https), o texto fica selecionado
  async function copiar(bt, valor, campoReserva) {
    let ok = !!navigator.clipboard;
    if (ok) try { await navigator.clipboard.writeText(valor); } catch (e) { ok = false; }
    if (ok) { const antes = bt.textContent; bt.textContent = "Copiado"; setTimeout(() => { bt.textContent = antes; }, 1600); return; }
    campoReserva();
  }
  function selecionar(el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

  // ---------- liga uma vez ----------------------------------------------------------------
  function montar() {
    if (montado) return;
    montado = true;
    const d = $("assistente");
    for (const b of d.querySelectorAll("[data-seguir]")) b.addEventListener("click", seguinte);
    for (const b of d.querySelectorAll("[data-guia]")) b.addEventListener("click", () => verGuia(b.dataset.guia));
    $("as-voltar").addEventListener("click", () => verGuia(""));
    $("as-cmd-setup").textContent = `ponte setup --aplicar --origem ${location.origin}`;
    for (const b of d.querySelectorAll("[data-copiar]")) {
      const cod = $(b.dataset.copiar);
      b.addEventListener("click", () => copiar(b, cod.textContent, () => selecionar(cod)));
    }
    $("as-conectar").addEventListener("click", () => guardar(RETOMAR, "fontes"));   // sai da página; a volta retoma nas fontes
    $("as-copiar-link").addEventListener("click", () => copiar($("as-copiar-link"), linkConectar(), () => {
      const campo = $("as-link-campo"); campo.value = linkConectar(); $("as-link").hidden = false; campo.focus(); campo.select();
    }));
    $("as-link-campo").addEventListener("focus", ev => ev.target.select());
    $("as-form-ponte").addEventListener("submit", ev => {
      ev.preventDefault();
      const p = ponte();
      const erro = p ? p.usarToken($("as-pt-token").value) : "A ponte não carregou nesta página. Recarregue e tente de novo.";
      if (erro) { $("as-pt-estado").textContent = erro; $("as-pt-estado").className = "as-status ruim"; $("as-pt-token").focus(); return; }
      $("as-pt-token").value = ""; mostrarFontes();
    });
    const reconectarPonte = $("as-pt-reconectar");
    if (reconectarPonte) reconectarPonte.addEventListener("click", () => {
      const p = ponte();
      if (p && typeof p.reconectar === "function") p.reconectar();
      mostrarFontes();
    });
    const limpar = Ajustes.ligarBusca($("as-q"), $("as-q-lista"), $("as-q-status"), async r => {
      aviso("as-cidade-aviso", "Salvando…");
      try {
        const c = await Ajustes.usarCidade(r, cfg);
        limpar();
        $("as-cidade").textContent = `Agora: ${c ? c.cidade : r.nome}.`;
        aviso("as-cidade-aviso", `Pronto: o tempo lá fora é o de ${c ? c.cidade : r.nome}.`, "ok");
        seguir(secao("cidade"), true).focus();
      } catch (e) { aviso("as-cidade-aviso", `Não salvou: ${e.message}`, "ruim"); }
    }, () => !Ajustes.andarExtra(cfg));   // num andar extra, a busca e a cidade são as do andar
    Personalizar.montarPaleta($("bv-paleta"), "bv-paleta", c => { corEscolhida = c; aplicarCor(c); });   // a página mostra a cor na hora
    $("bv-logo").addEventListener("change", () => {
      const f = $("bv-logo").files[0], erro = f ? Personalizar.erroDoLogo(f) : "";
      if (erro) $("bv-logo").value = "";
      $("bv-logo-nome").textContent = f && !erro ? f.name : "Nenhuma imagem escolhida";
      aviso("bv-aviso", erro, erro ? "ruim" : "");
    });
    $("form-bv").addEventListener("submit", async ev => {
      ev.preventDefault();
      if (!$("bv-empresa").reportValidity()) return;
      const bt = $("bv-salvar"), f = $("bv-logo").files[0];
      bt.disabled = true; bt.textContent = "Salvando…";
      let logoFoi = false;
      try {
        if (f) { await Personalizar.enviar("/api/logo", f, f.type); logoFoi = true; }
        await Personalizar.enviar("/api/marca", JSON.stringify({ empresa: $("bv-empresa").value.trim(), cor: corEscolhida }), "application/json");
        cfg.empresa = $("bv-empresa").value.trim(); cfg.cor = corEscolhida; cfg.marca_exemplo = false;
        recarregar = true;   // o nome e o logo valem no mapa e no menu depois de recarregar (ao fechar o assistente)
        seguinte();
      } catch (e) {
        aviso("bv-aviso", `Não salvou${logoFoi ? " o nome e a cor (o logo já foi)" : ""}: ${e.message}. Tente de novo ou pule e faça depois em Personalizar.`, "ruim");
        if (logoFoi) recarregar = true;
      } finally { bt.disabled = false; bt.textContent = "Salvar e seguir"; }
    });
    $("as-montar").addEventListener("click", () => { irPara = "#personalizar"; d.close(); });
    $("as-fim").addEventListener("click", () => { irPara = "#escritorio"; d.close(); });
    d.addEventListener("close", () => {
      clearInterval(vigia);
      if (irPara) { if (location.hash !== irPara) location.hash = irPara; }
      if (recarregar) { location.reload(); return; }
      aplicarCor(cfg.cor || Personalizar.PALETA[0][0]);   // pulou a marca (ou Esc): volta a cor de antes
      if (irPara === "#personalizar") setTimeout(() => { const t = $("t-equipe"); t.tabIndex = -1; t.scrollIntoView({ block: "start" }); t.focus({ preventScroll: true }); }, 0);
      else $("principal").focus({ preventScroll: true });
      irPara = "";
    });
  }

  function abrir(k) {
    cfg = lerConfig();
    const d = $("assistente");
    if (!cfg || !Andar.perfil(cfg).admin || !d.showModal || (window.Brincar && Brincar.demo)) return;
    montar();
    const fonteDe = $("as-tc-guia");   // o guia da ponte no código-fonte deste escritório (AGPL), quando ele está no GitHub
    if (typeof cfg.fonte === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(cfg.fonte)) fonteDe.href = `${cfg.fonte.replace(/\/$/, "")}/blob/main/ponte/README.md#responder-pelo-firmópolis-opcional`;
    if (!d.open) d.showModal();
    ir(PASSOS.some(([p]) => p === k) ? k : "fontes");
  }

  // sem nenhuma fonte ativa, uma vez por sessão; só depois da 1ª conferência da ponte (senão abriria por cima de quem
  // já tem a ponte ligada, no meio segundo antes de ela responder)
  function talvezAbrirSemFonte() {
    if (!decidirAbrir || !lerConfig()) return;
    const p = ponte();
    if (p && !p.conferida() && !p.ativa()) return;   // espera o ponte-situacao
    if (conexao() === "carregando") return;
    decidirAbrir = false;
    if (ler(VISTO) || algumaAtiva()) return;
    guardar(VISTO, "1"); abrir("fontes");
  }
  // depois da primeira leitura (app.js): na volta do OAuth retoma o passo guardado; senão, uma vez por sessão, se
  // nenhuma fonte de agentes está ativa
  function talvez(configFn, estadoFn) {
    lerConfig = configFn; lerEstado = estadoFn;
    mostrarCartao();
    const c = lerConfig();
    if (!c || (window.Brincar && Brincar.demo)) return;
    const perfil = Andar.perfil(c);
    if (!perfil.admin || perfil.noSaguao) return;
    montar();
    const volta = ler(RETOMAR);
    if (volta) {   // a volta do OAuth (deu certo ou não) retoma nas fontes, que mostram o estado e o "Reconectar"
      guardar(RETOMAR, null);
      abrir(volta);
      return;
    }
    decidirAbrir = true;
    talvezAbrirSemFonte();
  }
  // Personalizar > Fontes de agentes: o estado de cada fonte, discreto, e o Conectar/Reconectar do agentes.chat só quando falta
  function mostrarCartao() {
    if (!$("a-fontes")) return;
    for (const f of ["agenteschat", "ponte", "tucano", "mausbot", "openbot"]) {
      const [t, tipo] = estadoDaFonte(f), e = $(`pf-${f}`);
      texto(e, t); e.className = "pf-estado" + (tipo ? ` ${tipo}` : "");
    }
    const c = conexao(), bt = $("pf-conectar");
    bt.hidden = semAgentes() || (c !== "sem_conexao" && c !== "recusada" && c !== "outra_org");
    texto(bt, c === "recusada" || c === "outra_org" ? "Reconectar o agentes.chat" : "Conectar ao agentes.chat");
  }
  // a leitura chegou ou a ponte mudou (ligou, caiu, espelho ou a 1ª conferência): o passo das fontes, o cartão do
  // Personalizar e a abertura sozinha acompanham
  function atualizar() {
    mostrarCartao();
    talvezAbrirSemFonte();
    const d = $("assistente");
    if (montado && d.open && passo === "fontes") mostrarFontes();
  }
  $("abrir-assistente").addEventListener("click", () => abrir("fontes"));
  $("pf-guias").addEventListener("click", () => abrir("fontes"));
  return { talvez, abrir, atualizar };
})();
window.Assistente = Assistente;
