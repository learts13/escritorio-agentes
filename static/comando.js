// Distrito privado do andar. Abre sobre o mapa e usa as mesmas fichas e fontes do escritório.
"use strict";

window.Comando = (() => {
  const M = Missoes, $c = id => document.getElementById("cid-" + id);
  const dlg = document.getElementById("cidade"), abrirBotao = document.getElementById("abrir-cidade");
  const vista = $c("vista"), ctxCidade = vista.getContext("2d"), corpo = dlg.querySelector(".cid-corpo");
  const prefixo = "firmopolis:cidade:1:";
  const avisar = msg => { $c("aviso").textContent = msg; };
  const botao = (texto, executar, classe = "botao fantasma") => {
    const b = elem("button", classe, texto);
    b.type = "button"; b.addEventListener("click", executar); return b;
  };
  const verbos = { criar: "Criada", bloquear: "Bloqueada", liberar: "Liberada", equipe: "Equipe atualizada",
    reunir: "Reunião", transferir: "Transferida", entregar: "Entregue" };
  const quantidade = (n, nome, plural = nome + "s") => n + " " + (n === 1 ? nome : plural);
  let chave, contaDaVisita, projetoDoFormulario, identidade, plano, bruto, ilegivel, predios = [], agentes = new Map();
  let atual, selecionada, modo, interior, reunidos, viagem, replay, arrastada, areas = [], quadroId, assinaturaFonte;
  let equipe = new Set(), porPagina = 4, festaEntrega = null;
  const projeto = () => predios.find(p => p.id === atual);
  const missao = () => plano.tarefas.find(m => m.id === selecionada);
  const nomes = ids => ids.map(id => agentes.get(id)?.nome || "Indisponível").join(", ") || "Sem equipe";
  const permitida = () => !!mundo && !!estado && !!config && !trocando && estadoAndar === Andar.atual &&
    !Andar.perfil(config).noSaguao && podeExibirRecepcao() && !$("v-escritorio").hidden;
  function contexto() {
    const conta = chaveContaFavoritos();
    const base = conta && !config.previa ? prefixo + JSON.stringify(conta) + ":" : "";
    return { base, conta: base ? base + Andar.atual : "",
      visita: JSON.stringify([conta, estado.usuario, Andar.atual, Andar.geracao]) };
  }
  let sync, remoto, legado, erroSync, autorizacao, enviando;
  function receber(d) {
    const anterior = missao();
    if (modo === "editar" && !enviando) {
      const fachada = plano => plano.projetos.find(p => p.id === projetoDoFormulario);
      if (JSON.stringify(fachada(plano)) !== JSON.stringify(fachada(d.plano))) {
        cancelar(); avisar("A fachada mudou em outro dispositivo. Abra novamente para editar.");
      }
    }
    if (erroSync && $c("aviso").textContent === erroSync) avisar("Conexão restabelecida.");
    plano = d.plano; remoto = d; erroSync = "";
    if (!dlg.open) return;
    const m = missao();
    if (anterior && (!m || M.ultimo(m).projeto !== atual || m.eventos.length !== anterior.eventos.length)) {
      if (modo === "transferir" || autorizacao) cancelar();
      if (!m || M.ultimo(m).projeto !== atual) selecionada = null;
      if (!modo) equipe = new Set(selecionada ? M.ultimo(m).equipe : []);
      replay = null; viagem = null; reunidos = null;
    }
    if (autorizacao && (!sync.pode() || d.rev !== autorizacao.rev)) cancelar();
    fontes(); renderizar();
  }
  function falhaSync(msg, offline) {
    if (offline) erroSync = msg;
    if (!dlg.open) return;
    if (offline) {
      if (autorizacao) cancelar();
      statusPlano(); painelMissoes(); painelEquipe();
    }
    avisar(msg);
  }
  function statusPlano() {
    const local = $c("local");
    local.textContent = !sync ? "Plano temporário nesta aba. A demonstração não envia missões." :
      erroSync || (!remoto ? "Sincronizando plano…" : "Sincronizado · Só você neste andar. O envio exige autorização por missão.");
    if (erroSync) local.append(" ", botao("Reconectar", () => sync.atualizar()));
    if (legado && remoto?.rev === 0 && !erroSync) {
      local.append(" ", botao("Importar deste navegador", () => salvar({ acao: "importar", plano: legado })));
    }
    for (const id of ["novo", "criar", "editar", "salvar"]) $c(id).disabled = !!sync && (!remoto || !!erroSync || !!enviando);
  }
  function carregar() {
    const c = contexto();
    if (identidade === c.visita) return;
    if (identidade) suspender();
    identidade = c.visita; chave = c.conta; bruto = null;
    if (chave) try { bruto = localStorage.getItem(chave); } catch { chave = ""; }
    legado = M.ler(bruto); ilegivel = !legado;
    plano = M.vazio(); atual = null; selecionada = null;
    if (c.conta) {
      if (!legado?.projetos.length) legado = null;
      sync = CidadeSync.criar({ usuario: estado.usuario, andar: Andar.atual, aberto: () => dlg.open,
        vigente: () => permitida() && c.visita === contexto().visita, receber, falha: falhaSync });
      sync.atualizar();
    }
  }
  function fontes() {
    const lista = new Map(), pessoas = new Map();
    const incluir = (id, nome, sala) => {
      if (lista.has(id)) return lista.get(id);
      const i = lista.size, p = { id, nome, sala, estilo: M.estilos[i % 3], cor: M.cores[i % 6], membros: [], esperas: 0, trabalhos: 0 };
      lista.set(id, p); return p;
    };
    // Antes de montar os times, a planta agrupa toda a empresa em Novos. O distrito já conhece os setores da fonte.
    const setores = new Map((estado.agentes || []).map(a => [a.id, a.setor?.nome]));
    const porSetor = !config.times.length && [...setores.values()].some(Boolean);
    for (const s of predio.salas) if (s.handles && (!porSetor || s.projeto)) incluir(s.chave, s.nome, s);
    const sede = () => incluir("sede", config.empresa || "Sede");
    const contagens = new Map();
    for (const t of estado.tarefas || []) {
      const n = contagens.get(t.agente_id) || { total: 0, esperas: 0 };
      n.total++;
      if (estadoDe(t.status).filtro === "esp") n.esperas++;
      contagens.set(t.agente_id, n);
    }
    function pessoa(p, a, contagem) {
      pessoas.set(a.id, a); p.membros.push(a.id);
      p.esperas += contagem?.esperas ?? Number(a.situacao === "esp");
      p.trabalhos += contagem?.total ?? Number(["esp", "trab"].includes(a.situacao));
      if (contagem?.total > 1) a.estado += " · " + quantidade(contagem.total, "tarefa");
    }
    for (const b of mundo.bonecos.values()) {
      const sala = b.mesa?.sala, setor = setores.get(b.id);
      const p = porSetor && setor && predio.salas.includes(sala) ? incluir("setor:" + setor, setor, sala) :
        lista.get(sala?.chave) || (sala && predio.salas.includes(sala) ? incluir(sala.chave, sala.nome, sala) : sede());
      pessoa(p, { id: "a:" + b.id, nome: b.nome, ap: b.ap, situacao: situacao(b), estado: textoEstado(b),
        tarefa: b.trabalho?.rotulo, abrir: () => focarAgente(b, { foco: true }) }, contagens.get(b.id));
    }
    for (const d of terminaisDaPonte()) {
      const p = d.projeto ? incluir("ponte:" + d.projeto, d.projeto) : sede();
      pessoa(p, { id: "t:" + d.id, nome: d.nome, terminal: d, situacao: situacaoTerminal(d),
        estado: esperaDe(d) || (d.estado === "ocupado" ? "Trabalhando" : "Livre"), tarefa: d.atividade, abrir: () => focarTerminal(d) });
    }
    if (!lista.size) sede();
    agentes = pessoas;
    predios = M.cidade(plano, [...lista.values()]);
    if (!projeto()) {
      if (modo) {
        cancelar();
        avisar("O projeto saiu do mapa. O formulário foi fechado sem salvar.");
      }
      atual = predios.find(p => p.bloqueios)?.id || predios[0].id;
      selecionada = null; equipe.clear(); reunidos = null; replay = null; viagem = null; interior = false;
    }
  }
  function atualizar() {
    // Uma página carregada direto em outra tela também precisa descartar o plano ao sair.
    // A primeira conta confirmada é a dona desta sessão, até o respectivo evento de descarte.
    if (!contaDaVisita && estado && config && !trocando && estadoAndar === Andar.atual) contaDaVisita = contexto().base;
    if (!permitida()) { abrirBotao.hidden = true; if (identidade) suspender(); return; }
    if (identidade && identidade !== contexto().visita) suspender();
    if (!identidade && contexto().conta && CidadeSync.direta()) carregar();
    abrirBotao.hidden = false;
    if (!dlg.open) return;
    if (autorizacao && !sync.pode()) {
      cancelar(); avisar("A ponte foi desconectada. Confira o destino antes de autorizar.");
    }
    fontes();
    const nova = JSON.stringify([predios.map(p => [p.id, p.nome, p.membros, p.esperas]), !!sync?.pode(),
      [...agentes.values()].map(a => [a.id, a.nome, a.ap, a.situacao, a.estado, a.tarefa]), falhou, estado.conexao]);
    if (nova !== assinaturaFonte) {
      assinaturaFonte = nova;
      if (modo === "criar") $c("form-titulo").textContent = titulos.criar + " · " + nomes([...equipe]);
      renderizar();
    }
  }
  function abrir(id) {
    if (!permitida() || dlg.open) return;
    carregar(); fontes();
    if (id) atual = (predios.find(p => p.id === id) || predios.find(p => p.sala?.chave === id))?.id || atual;
    interior = false; equipe.clear(); selecionada = null; assinaturaFonte = null;
    avisar(ilegivel ? "O plano antigo deste navegador não pôde ser importado." : "");
    dlg.showModal(); sync?.atualizar(); dimensionar(); atualizar(); corpo.scrollTop = 0; animar(0);
  }
  function cancelar() {
    autorizacao = null; $c("automacao").hidden = true; $c("automacao").replaceChildren();
    modo = ""; projetoDoFormulario = null; $c("form").hidden = true; $c("form").reset();
    $c("depende").replaceChildren(); $c("para").replaceChildren();
  }
  function limpar() {
    cancelar(); cancelAnimationFrame(quadroId); festaEntrega = null;
    replay = null; reunidos = null; viagem = null; arrastada = null;
    equipe.clear(); agentes.clear(); predios = []; areas = []; assinaturaFonte = null;
    for (const id of ["agentes", "missoes", "predios", "nome", "aviso", "contagem", "fonte", "form-titulo", "filme", "local"]) $c(id).replaceChildren();
    ctxCidade.clearRect(0, 0, vista.width, vista.height);
  }
  function fechar() { if (dlg.open) dlg.close(); limpar(); }
  function suspender() {
    sync?.encerrar(); sync = remoto = legado = erroSync = enviando = null;
    fechar(); abrirBotao.hidden = true; plano = null; chave = null; identidade = null; bruto = null;
  }
  function escolher(id) {
    if (id === atual) { alternarSala(); return; }
    cancelar(); selecionada = null; equipe.clear(); atual = id; interior = false;
    reunidos = null; viagem = null; replay = null; avisar(""); renderizar();
  }
  function alternarSala() {
    if (replay) { replay = null; interior = false; avisar(""); renderizar(); $c("ver").focus(); return; }
    interior = !interior; reunidos = null; viagem = null; replay = null; renderizar();
  }
  function dimensionar() {
    if (!dlg.open) return;
    const w = vista.clientWidth;
    porPagina = w < 560 ? 2 : w < 780 ? 3 : 4;
    vista.width = Math.max(144, Math.round(w / 2)); vista.height = w < 560 ? 144 : 158;
    rua();
  }
  function pagina() {
    // Uma transferência coloca origem e destino na mesma rua, inclusive entre páginas.
    const r = replay?.rota || viagem?.rota;
    if (r) return predios.filter(p => [r.de, r.para].includes(p.id));
    const i = predios.findIndex(p => p.id === (replay?.evento.projeto || atual));
    const inicio = Math.floor(i / porPagina) * porPagina;
    return predios.slice(inicio, inicio + porPagina);
  }
  function rua() {
    const lista = pagina();
    $c("predios").replaceChildren(...lista.map(p => {
      const b = botao(p.nome, () => escolher(p.id), "cid-predio");
      b.title = p.nome;
      if (p.bloqueios) b.prepend(elem("span", "", "! " + p.bloqueios + " "));
      if (p.id === (replay?.evento.projeto || atual)) b.setAttribute("aria-current", "true");
      return b;
    }));
    for (const id of ["antes", "depois"]) $c(id).disabled = predios.length <= porPagina || !!replay || !!viagem;
  }
  function paginar(passo) {
    const total = Math.ceil(predios.length / porPagina), i = Math.floor(predios.indexOf(projeto()) / porPagina);
    escolher(predios[((i + passo + total) % total) * porPagina].id);
  }
  async function salvar(op) {
    if (!dlg.open || !permitida() || identidade !== contexto().visita || enviando) return false;
    const origem = sync, visita = identidade;
    try {
      if (sync) {
        enviando = op; statusPlano();
        await sync.salvar(op);
        if (!dlg.open || origem !== sync || visita !== identidade) return false;
      } else plano = M.mudar(plano, op);
    } catch (erro) {
      if (dlg.open && visita === identidade) {
        avisar(erroSync || erro.message);
        $c("aviso").scrollIntoView({ block: "nearest" });
      }
      return false;
    } finally {
      if (enviando === op) { enviando = null; if (dlg.open) statusPlano(); }
    }
    if (["programar", "cancelar", "importar"].includes(op.acao)) {
      cancelar();
      avisar(({ programar: "Envio autorizado. Acompanhe a missão abaixo.", cancelar: "Envio cancelado.", importar: "Plano importado." })[op.acao]);
      renderizar(); return true;
    }
    if (op.projeto) atual = op.projeto.id;
    selecionada = op.acao === "fachada" ? null : op.id;
    const m = missao();
    cancelar(); fontes(); replay = null; viagem = null; reunidos = null;
    equipe = new Set(m ? M.ultimo(m).presentes || M.ultimo(m).equipe : []);
    if (op.acao === "transferir") {
      viagem = { rota: M.rota(m, m.eventos.length - 1), fim: performance.now() + 8500 }; interior = false;
    }
    if (op.acao === "reunir" || op.acao === "bloquear" || (op.acao === "criar" && M.bloqueada(plano, m))) {
      interior = true; reunidos = [...equipe];
    }
    if (op.acao === "fachada") interior = false;
    if (op.acao === "entregar") {
      interior = false;
      festaEntrega = { projeto: atual, inicio: performance.now() };
      corpo.scrollTop = 0;
    }
    avisar(m ? verbos[op.acao] + " · " + m.titulo : "Projeto salvo · " + projeto().nome);
    renderizar();
    if (interior || op.projeto) corpo.scrollTop = 0;
    return true;
  }
  const novoId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
  const titulos = { criar: "Nova missão", novo: "Novo projeto", editar: "Personalizar fachada", transferir: "Transferir missão" };
  function formulario(tipo) {
    cancelar(); modo = tipo; projetoDoFormulario = atual; replay = null;
    avisar("");
    const p = projeto(), nova = tipo === "criar", mover = tipo === "transferir", editar = tipo === "editar";
    $c("form").hidden = false;
    $c("form-titulo").textContent = titulos[tipo] + (nova ? " · " + nomes([...equipe]) : "");
    $c("nome-label").hidden = mover || editar;
    $c("nome-label").firstChild.textContent = nova ? "O que precisa ser entregue?" : "Nome do projeto";
    $c("texto").disabled = mover || editar; $c("texto").maxLength = nova ? 120 : 36;
    $c("personalizar").hidden = nova || mover; $c("vinculo").hidden = !nova; $c("destino").hidden = !mover;
    $c("estilo").value = editar ? p.estilo : M.estilos[predios.length % 3];
    for (const radio of $c("cores").querySelectorAll("input")) radio.checked = radio.value === (editar ? p.cor : M.cores[predios.length % 6]);
    $c("depende").append(new Option("Sem dependência", ""));
    for (const m of plano.tarefas) if (!M.entregue(m)) $c("depende").append(new Option(m.titulo, m.id));
    for (const outro of predios) if (outro.id !== atual) $c("para").append(new Option(outro.nome, outro.id));
    $c("salvar").textContent = nova ? "Criar missão" : mover ? "Transferir" : editar ? "Salvar fachada" : "Criar projeto";
    $c(mover ? "para" : editar ? "estilo" : "texto").focus();
    $c("form").scrollIntoView({ block: "nearest" });
  }
  $c("form").addEventListener("submit", ev => {
    ev.preventDefault();
    if (projetoDoFormulario !== atual || !projeto()) { cancelar(); avisar("Selecione novamente o projeto."); return; }
    const texto = $c("texto").value.trim();
    if (modo === "criar") salvar({ acao: "criar", id: novoId(), titulo: texto, equipe: [...equipe], depende: $c("depende").value, projeto: projeto() });
    else if (modo === "transferir") {
      const destino = predios.find(p => p.id === $c("para").value);
      if (destino && destino.id !== atual && missao()) salvar({ acao: "transferir", id: selecionada, projeto: destino });
      else { cancelar(); avisar("Destino indisponível. Escolha outro prédio."); }
    } else if (modo === "editar" || modo === "novo") {
      const editar = modo === "editar";
      if (!editar && predios.some(p => normalizar(p.nome) === normalizar(texto))) { avisar("Já existe um prédio com esse nome."); return; }
      salvar({ acao: "fachada", projeto: { id: editar ? atual : "local:" + novoId(), nome: editar ? projeto().nome : texto,
        estilo: $c("estilo").value, cor: $c("cores").querySelector(":checked").value } });
    }
  });
  function selecionar(m) {
    cancelar(); replay = null; reunidos = null; viagem = null;
    selecionada = selecionada === m.id ? null : m.id;
    equipe = new Set(selecionada ? M.ultimo(m).equipe : []);
    renderizar();
  }
  function linhaTempo(m) {
    const lista = elem("ol", "cid-historia");
    for (const [i, e] of m.eventos.entries()) {
      const li = elem("li");
      const hora = new Date(e.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      const destino = predios.find(p => p.id === e.projeto);
      const b = botao(verbos[e.acao] + " · " + destino.nome, () => reproduzir(m, i, false), "cid-evento");
      b.append(elem("small", "", hora + " · " + nomes(e.presentes || e.equipe)));
      if (replay?.indice === i) b.setAttribute("aria-current", "step");
      li.append(b); lista.append(li);
    }
    return lista;
  }
  function reproduzir(m, i, auto) {
    cancelar();
    const evento = m.eventos[i], rota = M.rota(m, i);
    replay = { evento, rota, indice: i, inicio: performance.now(), auto };
    viagem = null; interior = !rota;
    avisar("Replay " + (i + 1) + "/" + m.eventos.length + " · " + verbos[evento.acao] + " · " +
      predios.find(p => p.id === evento.projeto).nome + " · " + nomes(evento.presentes || evento.equipe));
    renderizar(); corpo.scrollTop = 0;
    $c("ver").focus({ preventScroll: true });
  }
  const etapas = {
    agendada: "Envio agendado", enviando: "Enviando", incerto: "Sem confirmação · confira no provedor antes de prosseguir",
    recebido: "Recebida pelo OpenBot", duplicado: "Já recebida pelo OpenBot", resposta: "Resposta recebida",
    working: "Em execução · acompanhe no MausBot", needs_approval: "Aprovação pendente no MausBot",
    desligado: "Ponte indisponível", invalido: "Pedido inválido", ocupado: "Destino ocupado",
    recusado: "Envio recusado", ausente: "Destino ausente", cota: "Cota esgotada"
  };
  async function automatizar(m) {
    cancelar(); avisar("");
    const pedido = autorizacao = { rev: remoto.rev }, painel = $c("automacao");
    painel.hidden = false;
    const voltar = botao("Cancelar", cancelar);
    painel.replaceChildren(elem("h3", "", "Envio automático"), elem("strong", "", m.titulo),
      elem("p", "", "Consultando a ponte local…"), voltar);
    painel.scrollIntoView({ block: "nearest" });
    try {
      const alvos = await sync.listar();
      if (autorizacao !== pedido) return;
      const escolha = elem("select"), label = elem("label", "", "Agente de destino");
      label.append(escolha);
      escolha.append(new Option("Escolha o agente", ""));
      for (const [i, d] of alvos.entries()) escolha.append(new Option(d.nome + " · " + d.provedor, String(i)));
      const autorizar = botao("Autorizar envio automático", () => {
        if (autorizacao !== pedido || !sync.pode() || escolha.value === "") return;
        const { nome, provedor, vinculo } = alvos[Number(escolha.value)];
        salvar({ acao: "programar", id: m.id, nome, provedor, vinculo });
      }, "botao");
      autorizar.disabled = true;
      escolha.onchange = () => { autorizar.disabled = escolha.value === ""; };
      const acoes = elem("div", "cid-linha");
      acoes.append(autorizar, voltar);
      painel.replaceChildren(elem("h3", "", "Envio automático"), elem("strong", "", m.titulo), label,
        elem("p", "", "Assim que a missão estiver livre, a ponte enviará o título acima uma vez. Mantenha o escritório visível neste computador. O provedor pode cobrar pelo uso. A resposta ficará salva na sua conta."), acoes);
      escolha.focus(); painel.scrollIntoView({ block: "nearest" });
    } catch (erro) {
      if (autorizacao === pedido) painel.replaceChildren(elem("p", "", erro.message), voltar);
    }
  }
  function painelMissoes() {
    const lista = $c("missoes"); lista.replaceChildren();
    const aqui = plano.tarefas.filter(m => M.ultimo(m).projeto === atual).reverse();
    if (sync && !remoto) return;
    if (!aqui.length) lista.append(elem("p", "cid-vazio", "Selecione a equipe e crie a primeira missão deste prédio."));
    for (const m of aqui) {
      const e = M.ultimo(m), aberta = selecionada === m.id, fim = M.entregue(m), depende = M.pendencia(plano, m);
      const item = elem("article", "cid-missao");
      const ir = botao(m.titulo, () => selecionar(m), "cid-tarefa");
      ir.setAttribute("aria-expanded", String(aberta)); ir.dataset.foco = m.id;
      const x = remoto && Object.hasOwn(remoto.fila, m.id) ? remoto.fila[m.id] : null;
      const situacao = fim ? "Entregue" : e.bloqueada ? "Bloqueada" : depende ? "Em espera" :
        ["resposta", "recebido", "duplicado"].includes(x?.estado) ? "A conferir" : "Planejada";
      ir.append(elem("small", fim ? "cid-ok" : M.bloqueada(plano, m) ? "cid-alerta" : "", situacao + (x && !e.equipe.length ? "" : " · " + nomes(e.equipe))));
      if (x) ir.append(elem("small", x.estado === "resposta" ? "cid-ok" : "cid-alerta", x.nome + " · " + etapas[x.estado]));
      if (!fim && !erroSync && x?.estado !== "enviando") {
        ir.draggable = true; ir.title = "Arraste até um agente para incluí-lo nesta missão";
        ir.ondragstart = ev => { arrastada = m.id; ev.dataTransfer.setData("application/x-firmopolis", m.id); };
        ir.ondragend = () => { arrastada = null; };
      }
      item.append(ir); lista.append(item);
      if (depende) {
        const ver = botao("Aguarda → " + depende.titulo, () => {
          const p = M.ultimo(depende).projeto;
          if (p !== atual) escolher(p);
          selecionar(depende);
        }, "cid-link");
        item.append(ver);
      }
      if (!aberta) continue;
      const acoes = elem("div", "cid-linha");
      if (x?.resposta) item.append(elem("p", "cid-resposta", x.resposta));
      if (!fim && !erroSync && x?.estado !== "enviando") {
        if (x?.estado === "agendada") {
          item.append(elem("p", "cid-nota", M.bloqueada(plano, m) ? "Aguardando liberação da missão." :
            "Aguardando o escritório visível no computador autorizado. Se a ponte reiniciou, cancele e autorize de novo."));
          acoes.append(botao("Cancelar envio", () => salvar({ acao: "cancelar", id: m.id })));
        } else if (remoto?.executar && (!x || CidadeSync.falhas.includes(x.estado))) {
          if (sync.pode()) acoes.append(botao("Automatizar", () => automatizar(m), "botao"));
          else item.append(elem("p", "cid-nota", "Para automatizar, conecte a ponte local no computador."));
        }
        const pessoas = botao("Salvar equipe", () => salvar({ acao: "equipe", id: m.id, equipe: [...equipe] }), "botao");
        pessoas.disabled = JSON.stringify([...equipe]) === JSON.stringify(e.equipe);
        const bloquear = botao(e.bloqueada ? "Desbloquear" : "Bloquear", () => salvar({ acao: e.bloqueada ? "liberar" : "bloquear", id: m.id }));
        const transferir = botao("Transferir", () => formulario("transferir"));
        transferir.disabled = predios.length < 2;
        const entregar = botao("Entregar", () => salvar({ acao: "entregar", id: m.id }));
        entregar.disabled = M.bloqueada(plano, m);
        acoes.append(pessoas, bloquear, transferir, entregar);
      }
      acoes.append(botao("Replay", () => reproduzir(m, 0, !menosMovimento.matches)));
      item.append(acoes, linhaTempo(m));
    }
  }
  function soltar(ev, id) {
    ev.preventDefault(); ev.currentTarget.classList.remove("cid-alvo");
    const m = plano.tarefas.find(t => t.id === arrastada);
    arrastada = null;
    if (!m || ev.dataTransfer.getData("application/x-firmopolis") !== m.id || M.ultimo(m).projeto !== atual) return;
    const ids = M.ultimo(m).equipe;
    if (!ids.includes(id)) salvar({ acao: "equipe", id: m.id, equipe: [...ids, id] });
  }
  function painelEquipe() {
    const lista = $c("agentes"), p = projeto();
    lista.replaceChildren();
    const ordem = a => (p.equipe.has(a.id) ? 0 : 2) + (a.situacao === "esp" ? 0 : 1);
    for (const a of [...agentes.values()].sort((a, b) => ordem(a) - ordem(b))) {
      const linha = elem("div", "cid-agente"), label = elem("label"), marcar = elem("input");
      marcar.type = "checkbox"; marcar.checked = equipe.has(a.id); marcar.dataset.foco = "equipe:" + a.id;
      marcar.setAttribute("aria-label", "Selecionar " + a.nome);
      marcar.onchange = () => {
        if (marcar.checked) equipe.add(a.id); else equipe.delete(a.id);
        if (modo === "criar") $c("form-titulo").textContent = titulos.criar + " · " + nomes([...equipe]);
        painelMissoes(); atualizarEquipe();
      };
      label.append(marcar, a.terminal ? miniTerminal(a.terminal, a.situacao === "esp") : mini(a.ap));
      const ir = botao(a.nome, () => { fechar(); a.abrir(); }, "cid-ficha");
      ir.dataset.foco = "ficha:" + a.id; ir.title = "Abrir ficha no escritório";
      const detalhe = [a.estado, a.tarefa].filter(Boolean).join(" · ");
      ir.append(elem("small", a.situacao === "esp" ? "cid-alerta" : "", detalhe));
      linha.append(label, ir);
      if (a.tarefa && ["esp", "trab"].includes(a.situacao)) {
        const planejar = botao("Planejar", () => {
          equipe = new Set([a.id]); selecionada = null;
          renderizar(); formulario("criar");
          $c("texto").value = a.tarefa.slice(0, 120);
          avisar("Revise o título antes de salvar uma cópia no seu plano.");
        });
        planejar.disabled = !!erroSync || (!!sync && !remoto);
        planejar.setAttribute("aria-label", "Planejar tarefa de " + a.nome);
        linha.append(planejar);
      }
      linha.ondragover = ev => { if (arrastada) { ev.preventDefault(); linha.classList.add("cid-alvo"); } };
      linha.ondragleave = () => linha.classList.remove("cid-alvo");
      linha.ondrop = ev => soltar(ev, a.id);
      lista.append(linha);
    }
    if (!agentes.size) lista.append(elem("p", "cid-vazio", "Nenhum agente disponível neste andar."));
    atualizarEquipe();
  }
  function atualizarEquipe() {
    $c("limpar").hidden = !equipe.size;
    $c("reunir").disabled = !equipe.size || !!erroSync || (!!sync && !remoto);
    $c("reunir").textContent = equipe.size ? "Reunir na sala (" + equipe.size + ")" : "Reunir na sala";
    const semLeitura = falhou || !Brincar.demo && (estadoDaLeitura() !== "pronto" || ["pausa", "falha"].includes(estado.conexao));
    $c("fonte").textContent = semLeitura ? "Última leitura disponível. Confira a conexão." :
      "Selecione pelos retratos ou arraste uma missão. Toque no nome para abrir a ficha.";
  }
  function renderizar() {
    const p = projeto(), foco = document.activeElement?.dataset.foco;
    rua();
    $c("mapa").hidden = !p.sala || !!replay;
    $c("editar").hidden = $c("novo").hidden = dlg.querySelector(".cid-paineis").hidden = !!replay;
    $c("filme").hidden = !replay;
    $c("filme").replaceChildren();
    if (replay) {
      const m = missao();
      $c("ver").textContent = "Sair do replay";
      $c("nome").textContent = predios.find(q => q.id === replay.evento.projeto).nome;
      $c("contagem").textContent = m.titulo;
      $c("filme").append(linhaTempo(m));
      return;
    }
    $c("ver").textContent = interior ? "Voltar à rua" : "Entrar na sala";
    $c("nome").textContent = p.nome;
    $c("contagem").textContent = [quantidade(p.trabalhos || 0, "tarefa"), quantidade(p.ativas, "missão", "missões"), quantidade(p.entregas, "entrega"),
      quantidade(p.bloqueios, "pendência")].join(" · ");
    statusPlano();
    painelMissoes(); painelEquipe();
    if (foco) [...dlg.querySelectorAll("[data-foco]")].find(el => el.dataset.foco === foco)?.focus({ preventScroll: true });
  }
  function reunir() {
    const m = missao();
    if (m && !M.entregue(m)) salvar({ acao: "reunir", id: m.id, equipe: [...equipe] });
    else {
      reunidos = [...equipe]; interior = true; replay = null; viagem = null;
      avisar("Reunião local · " + nomes(reunidos)); renderizar(); corpo.scrollTop = 0;
    }
  }
  // Dois jatos de papel picado saem da cobertura, em coordenadas do próprio distrito.
  function celebrar(t, id) {
    if (!festaEntrega) return;
    const f = Math.floor((t - festaEntrega.inicio) / 80);
    if (menosMovimento.matches || id !== festaEntrega.projeto || f > 23) { festaEntrega = null; return; }
    const a = areas.find(area => area.id === id);
    if (!a || f < 0) return;
    const cores = ["#ffdf82", "#96f7dd", "#ff9585", "#c0adff"];
    ctxCidade.save();
    for (let i = 0; i < 32; i++) {
      const k = f - (i % 4);
      if (k < 0) continue;
      const lado = i % 2 ? -1 : 1;
      const x = a.x + a.w / 2 + lado * (a.w * 0.28 + k * ((i % 7) - 2) * 0.5);
      const y = a.y + 10 - k * (2 + (i % 5) * 0.7) + 0.24 * k * k;
      if (y > a.y + a.h) continue;
      ctxCidade.fillStyle = cores[(i + Math.floor(k / 4)) % cores.length];
      ctxCidade.fillRect(Math.round(x), Math.round(y), k % 3 ? 2 : 1, 2);
    }
    ctxCidade.restore();
  }
  let anterior = -100;
  function animar(t) {
    if (!dlg.open) return;
    if (!permitida()) { fechar(); return; }
    quadroId = requestAnimationFrame(animar);
    if (t && t - anterior < 80) return;
    anterior = t;
    if (viagem && t >= viagem.fim) { viagem = null; rua(); }
    if (replay?.auto && t - replay.inicio > (replay.rota ? 5700 : 2200)) {
      const m = missao();
      if (replay.indice + 1 < m.eventos.length) reproduzir(m, replay.indice + 1, true);
      else replay.auto = false;
    }
    const ceu = Ceu.agora(), clima = Clima.tipo(), r = replay?.rota || viagem?.rota;
    const tempo = menosMovimento.matches ? 0 : r ? Math.max(0, Math.min(5680, t - (replay?.inicio ?? (viagem.fim - 8500)))) : t;
    textoSe($c("tempo"), ceu.hora + " · " + (Clima.texto(true) || ceu.periodo));
    const p = predios.find(p => p.id === replay?.evento.projeto) || projeto();
    if (interior) {
      const ids = replay?.evento.presentes || replay?.evento.equipe || reunidos || [...p.equipe];
      const pessoas = ids.map(id => agentes.get(id)).filter(Boolean);
      areas = SalaProjeto.desenhar(ctxCidade, vista.width, vista.height, p, pessoas, ceu, tempo, replay?.evento, !!reunidos);
    } else {
      areas = Distrito.desenhar(ctxCidade, vista.width, vista.height,
        { predios: pagina(), ceu, clima, atual: p.id, rotas: r ? [r] : [] }, tempo);
      celebrar(t, p.id);
    }
  }
  vista.addEventListener("click", ev => {
    const ret = vista.getBoundingClientRect();
    const x = (ev.clientX - ret.left) * vista.width / ret.width, y = (ev.clientY - ret.top) * vista.height / ret.height;
    const alvo = areas.find(a => x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h);
    if (!alvo) return;
    if (!interior) escolher(alvo.id);
    else if (!replay && agentes.has(alvo.id)) {
      const id = alvo.id;
      if (equipe.has(id)) equipe.delete(id); else equipe.add(id);
      renderizar(); avisar("Seleção · " + nomes([...equipe]));
    }
  });
  for (const [i, cor] of M.cores.entries()) {
    const label = document.createElement("label"), radio = document.createElement("input");
    radio.type = "radio"; radio.name = "fachada"; radio.value = cor;
    radio.setAttribute("aria-label", ["Coral", "Azul", "Verde", "Ouro", "Violeta", "Rosa"][i]);
    radio.style.backgroundColor = cor; label.append(radio); $c("cores").append(label);
  }
  abrirBotao.onclick = () => abrir();
  $c("fechar").onclick = fechar;
  $c("antes").onclick = () => paginar(-1); $c("depois").onclick = () => paginar(1);
  $c("mapa").onclick = () => { const s = projeto().sala; fechar(); if (s) visitarSala(s); };
  $c("ver").onclick = alternarSala;
  $c("limpar").onclick = () => {
    equipe.clear(); renderizar();
    if (modo === "criar") $c("form-titulo").textContent = titulos.criar + " · Sem equipe";
  };
  $c("novo").onclick = () => formulario("novo"); $c("editar").onclick = () => formulario("editar");
  $c("criar").onclick = () => formulario("criar"); $c("reunir").onclick = reunir; $c("cancelar").onclick = cancelar;
  dlg.addEventListener("keydown", ev => {
    if (ev.altKey && ev.shiftKey && ev.code === "KeyP" && !ev.ctrlKey && !ev.metaKey) return;
    ev.stopPropagation();
  });
  dlg.addEventListener("cancel", ev => { ev.preventDefault(); if (modo || autorizacao) cancelar(); else fechar(); });
  new ResizeObserver(dimensionar).observe(vista);
  document.addEventListener?.("visibilitychange", () => {
    if (!document.hidden) { atualizar(); sync?.atualizar(); }
    else if (autorizacao) cancelar();
  });
  for (const evento of ["ponte-situacao", "ponte", "apresentacao", "hashchange", "pageshow", "acesso:retomar"]) addEventListener(evento, atualizar);
  for (const evento of ["acesso:suspender", "pagehide"]) addEventListener(evento, suspender);
  addEventListener("acesso:descartar", () => {
    // Uma aba encerrada pode chegar depois do login de outra conta. Só toca nos andares da sua própria visita.
    const base = contaDaVisita; contaDaVisita = "";
    suspender();
    if (!base) return;
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(base)) localStorage.removeItem(k);
    } catch { /* navegador sem armazenamento */ }
  });
  addEventListener("storage", ev => { if (chave && (!ev.key || ev.key === chave)) { suspender(); atualizar(); } });
  return { abrir, atualizar, suspender };
})();
