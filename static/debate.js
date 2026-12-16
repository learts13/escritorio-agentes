// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
"use strict";
// A revisão usa somente os registros estruturados. Não infere vínculos entre
// decisões e tarefas nem interpreta uma fala de bot como ordem.
function revisarMesa(registros, hoje) {
  const decisoes = registros.filter(r => r.tipo === "decisao");
  const abertas = registros.filter(r => r.tipo === "tarefa" && !r.feita);
  const curto = s => s.length > 115 ? s.slice(0, 114) + "…" : s;
  const data = s => s.split("-").reverse().join("/");
  const lia = decisoes.length ? "Última decisão registrada — “" + curto(decisoes.at(-1).texto) + "”"
    : "Ainda não há uma decisão registrada. O que precisa ser decidido nesta reunião?";
  const riscos = [], prazos = new Map();
  for (const r of abertas) {
    const tarefa = "“" + curto(r.texto) + "”";
    if (r.prazo && r.prazo < hoje) riscos.push("O prazo de " + tarefa + " venceu em " + data(r.prazo) + ".");
    if (!r.dono || !r.prazo) riscos.push("Falta definir " + [!r.dono && "responsável", !r.prazo && "prazo"].filter(Boolean).join(" e ") + " para " + tarefa + ".");
    if (r.dono && r.prazo) {
      const chave = r.prazo + "/" + r.dono.toLocaleLowerCase("pt-BR");
      if (!prazos.has(chave)) prazos.set(chave, []);
      prazos.get(chave).push(r);
    }
  }
  for (const grupo of prazos.values()) {
    if (grupo.length > 1) riscos.unshift(grupo[0].dono + " tem " + grupo.length + " entregas em " + data(grupo[0].prazo) + ". Cabe tudo no mesmo dia?");
  }
  const proxima = abertas.filter(r => r.prazo).sort((a,b) => a.prazo.localeCompare(b.prazo))[0];
  const bento = riscos.length ? riscos.slice(0, 3).join("\n") + (riscos.length > 3 ? "\nOutros alertas no plano de ação — " + (riscos.length - 3) : "")
    : proxima ? "Primeiro prazo em " + data(proxima.prazo) + " — " + proxima.dono + ", “" + curto(proxima.texto) + "”."
    : "Não há tarefas abertas no plano.";
  const sintese = riscos.length ? "Revise os alertas com Bento antes de assumir novos prazos."
    : !decisoes.length ? "Registre a decisão da equipe na ata."
    : !abertas.length ? "Confirme se a decisão exige uma nova tarefa ou se o assunto está encerrado."
    : "Confira se o plano cobre a decisão e combine como validar a primeira entrega.";
  return [lia, bento, sintese];
}

window.Debate = (() => {
  const dlg = document.getElementById("dlg-debate");
  const $ = id => document.getElementById("debate-" + id);
  const pauta = $("pauta"), falas = $("falas"), estado = $("estado");
  const preparo = $("preparo"), dicaPreparo = preparo.textContent;
  const sala = SalaMesa.montar(dlg.querySelector(".mesa-cenario canvas"));
  const trilha = $("progresso");
  const etapas = [
    { id: "proposta", nome: "Lia · Proposta", aviso: "Lia prepara a proposta…" },
    { id: "contraponto", nome: "Bento · Contraponto", aviso: "Bento avalia a proposta…" },
    { id: "replica", nome: "Lia · Réplica", aviso: "Lia responde ao contraponto…" },
    { id: "revisao", nome: "Bento · Revisão", aviso: "Bento revisa a resposta…" },
    { id: "sintese", nome: "Lia · Síntese", aviso: "Lia prepara a síntese…" }
  ];
  const curto = [etapas[0], etapas[1], etapas[4]];
  const painel = $("ao-vivo"), mesa = document.getElementById("dlg-mesa");
  const motores = [["ollama", "Ollama local"], ["codex", "Codex"], ["claude", "Claude Code"], ["agy", "Antigravity"],
    ["minimax:MiniMax-M4", "MiniMax M4", "MINIMAX_API_KEY"], ["go:kimi-k3", "Go · Kimi K3", "OPENCODE_GO_API_KEY"]];
  function montarComando() {
    const motor = id => motores[$(id).selectedIndex][0];
    $("comando").textContent = "ponte debate --lia " + motor("lia") + " --bento " + motor("bento") + " --aplicar";
    const chaves = new Set(["lia", "bento"].map(id => motores[$(id).selectedIndex][2]).filter(Boolean));
    $("chaves").textContent = chaves.size
      ? "Configure " + [...chaves].join(" e ") + " no ambiente da ponte com a chave do plano. Confira a cota e a cobrança excedente antes de enviar."
      : "Para outras APIs ou modelos, use ponte debate --help. Guarde as chaves no ambiente da ponte.";
    $("copiar").textContent = "Copiar";
  }
  for (const id of ["lia", "bento"]) {
    for (const [valor, nome] of motores) $(id).add(new Option(nome, valor));
    $(id).addEventListener("change", montarComando);
  }
  montarComando();
  $("config").addEventListener("toggle", () => {
    if ($("config").open) $("config").scrollIntoView({block:"nearest"});
  });
  $("copiar").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("comando").textContent);
      $("copiar").textContent = "Copiado";
    } catch {
      window.getSelection().selectAllChildren($("comando"));
      $("copiar").textContent = "Copie o texto";
    }
  });
  const externo = $("externo");
  externo.addEventListener("change", () => {
    $("preparar").disabled = externo.checked;
    $("iniciar").textContent = externo.checked ? "Conferir motores e custos" : "Iniciar debate local";
  });
  let noMapa = false, falando = "", consultaCotas = null;
  function mostrarCotas(c) {
    const box = $("cotas"), txt = $("cotas-txt"), fill = $("cotas-fill"), liberar = $("liberar");
    if (!box || !txt || !fill) return;
    if (!c || typeof c.debates_dia_max !== "number") { box.hidden = true; return; }
    const ativoOutro = !!c.debate_ativo && !rodada;
    const partes = [
      "Debates: " + c.debates_hora + "/" + c.debates_hora_max + " na hora · " + c.debates_dia + "/" + c.debates_dia_max + " hoje",
      "Envios: " + c.envios_dia + "/" + c.envios_dia_max + " hoje"
    ];
    if (ativoOutro) partes.push("Sala ocupada em outra aba");
    txt.textContent = partes.join(" · ");
    const pct = Math.min(100, Math.round(Math.max(
      c.debates_hora_max ? (c.debates_hora / c.debates_hora_max) * 100 : 0,
      c.debates_dia_max ? (c.debates_dia / c.debates_dia_max) * 100 : 0
    )));
    fill.style.width = pct + "%";
    fill.className = pct >= 100 ? "cheio" : pct >= 80 ? "alerta" : "";
    if (liberar) liberar.hidden = !ativoOutro;
    box.hidden = false;
  }
  function comandoRapido(tipo, aoResponder) {
    if (consultaCotas) { clearTimeout(consultaCotas.timer); consultaCotas.ws.close(); consultaCotas = null; }
    if (window.Brincar?.demo || (window.AcessoSessao && !AcessoSessao.ponteDireta()) || Ponte.situacao() !== "ligada") return;
    let ws;
    try { ws = Ponte.canalBots(); } catch { return; }
    if (!ws) return;
    const id = crypto.randomUUID().replaceAll("-", "");
    const c = consultaCotas = { ws, timer: setTimeout(() => { if (consultaCotas === c) { consultaCotas = null; ws.close(); } }, 5000) };
    ws.onopen = () => {
      if (consultaCotas !== c) return;
      try { ws.send(JSON.stringify({ v: 1, tipo, id })); } catch { ws.close(); }
    };
    ws.onmessage = ev => {
      if (consultaCotas !== c || typeof ev.data !== "string" || ev.data.length > 65536) return;
      let d;
      try { d = JSON.parse(ev.data); } catch { return; }
      if (d?.v !== 1 || d.tipo !== "bots_resultado" || d.id !== id) return;
      clearTimeout(c.timer); consultaCotas = null; ws.close();
      if (d.cotas) mostrarCotas(d.cotas);
      if (aoResponder) aoResponder(d);
    };
    ws.onclose = () => { if (consultaCotas === c) { clearTimeout(c.timer); consultaCotas = null; } };
  }
  function atualizarMapa() {
    $("turno").textContent = estado.textContent;
    $("ultima").textContent = falas.lastElementChild?.textContent
      ? falas.lastElementChild.querySelector("strong").textContent + " — " + falas.lastElementChild.querySelector("div").textContent
      : "Aguardando a primeira fala…";
    painel.dataset.vez = falando;
    $("retomar").textContent = resultado ? "Ver síntese" : "Ver debate";
    if ($("cancelar-mapa")) $("cancelar-mapa").hidden = !rodada;
  }
  function retomar() {
    if (!noMapa) return false;
    noMapa = false;
    painel.hidden = true;
    mesa.showModal();
    dlg.showModal();
    sala(falando ? Number(falando === "Bento") : -1);
    falas.scrollTop = falas.scrollHeight;
    atualizarAtalho();
    (resultado ? $("salvar") : rodada ? $("parar") : $("fechar")).focus();
    return true;
  }
  $("retomar").addEventListener("click", retomar);
  $("mapa").addEventListener("click", () => {
    if (!rodada || rodada.preparar || !window.focarDebate) return;
    noMapa = true;
    atualizarMapa();
    dlg.close(); mesa.close();
    painel.hidden = false;
    window.focarDebate();
    $("retomar").focus({preventScroll:true});
  });
  function progresso(r) {
    const i = r.textos.length;
    falando = i % 2 ? "Bento" : "Lia";
    $("mapa").hidden = !window.focarDebate;
    sala(i % 2);
    trilha.hidden = false;
    trilha.replaceChildren(...r.etapas.map((etapa, j) => {
      const passo = document.createElement("span");
      passo.className = j < i ? "feito" : j === i ? "atual" : "";
      return passo;
    }));
    estado.textContent = (i + 1) + " de " + r.etapas.length + " · " + r.etapas[i].aviso;
    if (noMapa) atualizarMapa();
  }
  let revisao, salvar, rodada, resultado;
  const saltar = $("saltar");
  function atualizarAtalho() {
    saltar.hidden = !falas.querySelector(".sintese") || falas.scrollHeight <= falas.clientHeight + 2;
    saltar.textContent = falas.scrollTop < 12 ? "Ver síntese" : "Ver início";
  }
  saltar.addEventListener("click", () => {
    falas.scrollTop = falas.scrollTop < 12 ? falas.scrollHeight : 0;
    atualizarAtalho();
  });
  falas.addEventListener("scroll", () => {
    if (!saltar.hidden) saltar.textContent = falas.scrollTop < 12 ? "Ver síntese" : "Ver início";
  });
  window.addEventListener("resize", atualizarAtalho);
  $("opcoes").addEventListener("toggle", atualizarAtalho);
  function fala(nome, texto) {
    const item = document.createElement("article"), autor = document.createElement("strong");
    autor.textContent = nome;
    const avatar = document.createElement("canvas"), bento = nome.startsWith("Bento");
    avatar.width = avatar.height = 44;
    avatar.setAttribute("aria-hidden", "true");
    const c = avatar.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.scale(2, 2);
    const quem = { nome: bento ? "Bento" : "Lia", provedor: "Firmópolis" };
    Sprites.terminal(c, 5, 20, 0, bento, 0, 900, "parar", quem);
    item.className = bento ? "bento" : "lia";
    const mensagem = document.createElement("div");
    if (nome === "Lia · Síntese") {
      item.classList.add("sintese");
      for (const [i, linha] of texto.split("\n").entries()) {
        if (i) mensagem.append("\n");
        const pos = linha.indexOf(" — ");
        if (pos > 0 && pos < 28) {
          const titulo = document.createElement("b");
          titulo.textContent = linha.slice(0, pos);
          mensagem.append(titulo, linha.slice(pos));
        } else mensagem.append(linha);
      }
    } else mensagem.textContent = texto;
    item.append(avatar, autor, mensagem);
    const noFim = falas.scrollHeight - falas.scrollTop <= falas.clientHeight + 16;
    falas.append(item);
    if (noFim) falas.scrollTop = falas.scrollHeight;
    return nome + "\n" + texto;
  }
  function parar(motivo, cancelarNaPonte = false) {
    const anterior = rodada; rodada = null;
    falando = "";
    $("mapa").hidden = true;
    trilha.hidden = true;
    sala(-1);
    if (anterior) {
      clearTimeout(anterior.timer); anterior.cancelar.abort();
      if (cancelarNaPonte && anterior.ws.readyState === 1) {
        try { anterior.ws.send(JSON.stringify({ v: 1, tipo: "bots_cancelar_debate", id: anterior.id, acao: anterior.id })); } catch { /* fechando */ }
      }
      anterior.ws.close();
    }
    $("preparar").textContent = "Preparar IA";
    externo.disabled = false; $("preparar").disabled = externo.checked;
    $("iniciar").textContent = "Iniciar debate local";
    $("parar").hidden = true;
    if ($("cancelar-mapa")) $("cancelar-mapa").hidden = true;
    $("segunda").disabled = pauta.disabled = false; $("iniciar").disabled = !pauta.value.trim();
    if (motivo) { (anterior?.preparar ? preparo : estado).textContent = motivo; $("opcoes").open = true; }
  }
  function limpar() {
    if (consultaCotas) { clearTimeout(consultaCotas.timer); consultaCotas.ws.close(); consultaCotas = null; }
    if ($("cotas")) $("cotas").hidden = true;
    $("config").open = false; $("copiar").textContent = "Copiar"; externo.checked = false; noMapa = false; painel.hidden = true;
    $("turno").textContent = $("ultima").textContent = "";
    parar(); preparo.textContent = dicaPreparo; pauta.value = ""; falas.replaceChildren(); saltar.hidden = true; estado.textContent = "";
    salvar = resultado = revisao = null;
  }
  function fechar() { limpar(); dlg.close(); }
  function rever() {
    falas.replaceChildren(); saltar.hidden = true;
    estado.textContent = "Revisão local · Somente registros salvos.";
    $("rever").hidden = true; $("salvar").hidden = !revisao;
    resultado = null;
    if (!revisao) { estado.textContent = "Registre uma decisão ou tarefa para revisar o plano. Você também pode propor uma questão à IA."; return; }
    const textos = revisao.map((t,i) => fala(["Lia · Ata", "Bento · Plano de ação", "Lia · Próximo passo"][i], t));
    resultado = ["Revisão local", textos.join("\n\n")];
  }
  function abrir(registros, texto, incluir) {
    limpar();
    const d = new Date(), hoje = [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
    if (registros.some(r => ["decisao", "tarefa"].includes(r.tipo))) revisao = revisarMesa(registros, hoje);
    salvar = incluir; pauta.value = texto; $("iniciar").disabled = !texto.trim();
    $("opcoes").open = !revisao;
    rever(); dlg.showModal(); sala(-1); dlg.scrollTop = 0;
    comandoRapido("bots_cotas");
  }
  function iniciar(preparar) {
    const texto = preparar ? "" : pauta.value.trim();
    if ((!preparar && !texto) || rodada || !dlg.open) return;
    const aviso = preparar ? preparo : estado;
    let ws;
    try { ws = Ponte.canalBots(); } catch { ws = null; }
    if (!ws) { aviso.textContent = "Ligue a ponte local para debater com IA. A revisão da mesa continua disponível."; return; }
    const r = rodada = { ws, preparar, externo: !preparar && externo.checked, etapas: $("segunda").checked ? etapas : curto, cancelar: new AbortController(), geracao: Andar.geracao, id: crypto.randomUUID().replaceAll("-", ""), textos: [] };
    externo.checked = false; externo.disabled = true;
    $("iniciar").disabled = true;
    if (preparar) {
      $("preparar").textContent = "Cancelar preparo";
    } else {
      preparo.textContent = dicaPreparo;
      resultado = null; falas.replaceChildren(); saltar.hidden = true;
      $("salvar").hidden = true; $("rever").hidden = true; $("parar").hidden = false;
      $("opcoes").open = false; $("segunda").disabled = $("preparar").disabled = pauta.disabled = true;
      $("parar").focus(); dlg.scrollTop = 0;
    }
    aviso.textContent = "Conferindo o acesso à ponte…";
    const falhar = msg => {
      if (rodada !== r) return;
      parar(msg); if (noMapa) atualizarMapa(); if (!preparar) $("rever").hidden = !revisao;
    };
    const valido = () => (dlg.open || noMapa) && Andar.geracao === r.geracao && !window.Brincar?.demo &&
      (!window.AcessoSessao || AcessoSessao.ponteDireta()) && Ponte.situacao() === "ligada";
    r.timer = setTimeout(() => falhar("A ponte não respondeu. Confira se a versão instalada aceita esta ação."), 12000);
    function enviar() {
      const acao = r.etapas === etapas ? "duas_rodadas" : r.externo ? "curto" : undefined;
      ws.send(JSON.stringify({ v: 1, tipo: r.externo ? "bots_externo" : "bots_debater", id: r.id, texto, acao }));
      clearTimeout(r.timer);
      r.timer = setTimeout(() => falhar("Tempo esgotado. Confira a ponte e os motores configurados."), 185000);
      progresso(r);
    }
    ws.onopen = async () => {
      try {
        const acesso = await fetch(Andar.com("api/ponte"), { cache: "no-store", credentials: "same-origin", signal: r.cancelar.signal });
        const permitido = acesso.ok && (await acesso.json()).decidir === true;
        if (rodada !== r) return;
        if (!permitido || !valido() || document.hidden) return falhar("Sem permissão para usar a ponte neste andar.");
        if (preparar || r.externo) {
          ws.send(JSON.stringify({ v: 1, tipo: preparar ? "bots_preparar" : "bots_perfil", id: r.id }));
        } else enviar();
      } catch { falhar("Não foi possível confirmar o acesso à ponte."); }
    };
    ws.onclose = () => falhar("O canal da ponte foi encerrado.");
    ws.onmessage = evento => {
      if (rodada !== r || typeof evento.data !== "string" || evento.data.length > 65536) return;
      if (!valido()) return fechar();
      let d;
      try { d = JSON.parse(evento.data); } catch { return; }
      if (d?.v !== 1 || d.tipo !== "bots_resultado" || d.id !== r.id) return;
      if (d.cotas) mostrarCotas(d.cotas);
      if (r.externo && !r.confirmado) {
        if (d.estado === "cota") return falhar("Cota da ponte atingida neste período. Confira o painel de cotas ou ajuste em acoes-bots.json.");
        if (d.estado !== "perfil" || !d.texto || document.hidden)
          return falhar("Configure os motores na ponte. Exemplo com clientes instalados e autenticados — ponte debate --lia codex --bento claude --aplicar");
        const aviso = d.texto + "\n\n" + r.etapas.length + " turnos. A pergunta e as falas anteriores podem ir aos provedores e consumir sua cota ou gerar cobranças. Enviar?";
        if (!window.confirm(aviso)) return falhar("Cancelado. A pergunta não foi enviada.");
        if (rodada !== r || !valido() || document.hidden) return falhar("O acesso mudou. Abra o debate novamente.");
        r.confirmado = true;
        try { enviar(); } catch { falhar("A ponte foi desconectada."); }
        return;
      }
      if (d.estado === "desligado") return falhar(r.externo ? "O perfil mudou. Confira os motores novamente." : "Configure o Ollama local com ponte debate --aplicar.");
      if (d.estado === "cota") return falhar("Cota de debates da ponte atingida neste período. Confira o painel de cotas ou ajuste em acoes-bots.json.");
      if (d.estado === "ocupado") { comandoRapido("bots_cotas"); return falhar("A IA está ocupada com outro preparo ou debate neste computador."); }
      if (preparar) {
        if (d.estado === "preparando") {
          clearTimeout(r.timer);
          r.timer = setTimeout(() => falhar("O carregamento passou de cinco minutos. Confira o Ollama."), 305000);
          preparo.textContent = "Carregando o modelo local… Sua pergunta continua aqui.";
        } else if (d.estado === "preparado") {
          parar();
          preparo.textContent = "Modelo carregado. Após 5 minutos sem uso, ele pode sair da memória.";
        } else falhar("Não foi possível carregar. Confira se o Ollama está aberto e o modelo instalado é local.");
        return;
      }
      const etapa = r.etapas[r.textos.length];
      if (etapa.id === "replica" && d.estado === "sintese")
        return falhar("A ponte enviou uma síntese antecipada. Atualize a ponte ou desmarque a segunda rodada.");
      if (d.estado !== etapa.id || typeof d.texto !== "string" || !d.texto.trim() || d.texto.length > 6000)
        return falhar(r.externo ? "Confira o login dos clientes, as chaves e os modelos da ponte. A rodada foi interrompida." : "Não foi possível concluir. Confira o Ollama e o modelo instalado.");
      r.textos.push(fala(etapa.nome, d.texto));
      if (r.textos.length < r.etapas.length) return progresso(r);
      parar(); resultado = [r.externo ? "Debate com IA externa" : "Debate com IA local", [texto, ...r.textos].join("\n\n")];
      estado.textContent = r.textos.length + " falas com IA · Revise antes de salvar.";
      atualizarAtalho();
      if (noMapa) atualizarMapa();
      $("salvar").hidden = false; $("rever").hidden = !revisao;
      comandoRapido("bots_cotas");
    };
  }
  $("parar").addEventListener("click", () => {
    parar("Debate interrompido. Nenhuma fala foi salva.", true);
    $("rever").hidden = !revisao;
    comandoRapido("bots_cotas");
  });
  $("cancelar-mapa")?.addEventListener("click", () => {
    if (!rodada) return;
    parar("Debate cancelado pelo mapa. Nenhuma fala foi salva.", true);
    noMapa = false; painel.hidden = true;
    comandoRapido("bots_cotas");
  });
  $("liberar")?.addEventListener("click", () => {
    comandoRapido("bots_cancelar_debate", d => {
      estado.textContent = d.estado === "cancelado" ? "Debate anterior cancelado. A sala está livre." : "Nenhum debate ativo no momento.";
    });
  });
  $("preparar").addEventListener("click", () => {
    if (rodada?.preparar) parar("Preparo interrompido. A pergunta não foi enviada.", true);
    else iniciar(true);
  });
  $("iniciar").addEventListener("click", () => iniciar(false));
  $("rever").addEventListener("click", rever);
  $("salvar").addEventListener("click", () => { if (resultado && salvar) { salvar(...resultado); fechar(); } });
  pauta.addEventListener("input", () => { $("iniciar").disabled = !!rodada || !pauta.value.trim(); });
  $("fechar").addEventListener("click", fechar);
  dlg.addEventListener("close", () => { if (!dlg.open && !noMapa) limpar(); });
  window.addEventListener("ponte-situacao", () => { if (rodada && Ponte.situacao() !== "ligada") fechar(); });
  return { abrir, fechar, retomar, noMapa: () => noMapa, falando: () => falando };
})();
