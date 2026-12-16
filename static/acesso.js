// Bloqueio imposto pelo servidor. A cobertura entra antes da revalidação e permanece sem rede.
"use strict";

window.AcessoSessao = (() => {
  const raiz = document.documentElement;
  const privado = raiz.classList.contains("acesso-coberto");
  const caminho = "/api/acesso/";
  const rede = window.fetch.bind(window);
  const $ = id => document.getElementById(id);
  const hashDeVolta = /^#[a-z-]+(?:=(?:[0-9a-f]{8}|principal))?$/;
  const voltas = new Set(["/", "/index.html", "/construir.html", "/recepcionista.html", "/visitas-admin.html"]);
  const formas = {
    atividade: "atividade", travar: "travar", preferencia: "preferencia", revogar: "revogar",
    "credencial/opcoes": "cadastro", "credencial/confirmar": "cadastro",
    "desbloquear/opcoes": "dispositivo", "desbloquear/confirmar": "dispositivo", "desbloquear/senha": "senha",
  };
  const canal = "firmopolis-acesso";
  let estado, pedido, bloqueioPendente, prazo, atividade = null, revisao = 0, consultas = 0, ultimoSinal = -Infinity;
  let controle = new AbortController(), pronto;
  const iniciado = new Promise(resolver => { pronto = resolver; });

  // ---------- o token da ponte local (firmopolis.ponte) ----------
  // A ponte lê e grava o token por aqui. Ele mora na memória desta aba enquanto a página está aberta (coberta ou não) e
  // só é confiado a ela depois que a sessão é conferida. Entre o pagehide e a próxima carga, o sessionStorage (que é da
  // aba, não do site) guarda um registro com o token, a geração da sessão que o autorizou e a ordem da intenção que o
  // autorizou: uma sessão nova, outra conta ou outra aba não herdam o segredo, e um documento antigo que volta do
  // histórico descarta a própria memória.
  //
  // A ordem das intenções. Cada período de atividade (uma carga, ou a volta do histórico de uma página privada) recebe um
  // número do contador firmopolis.ponte-ordem, e só vale se esse número foi gravado; ao reservar o número, se havia quebra
  // sem número ("?"), ela é substituída por esse número. Cada intenção explícita (ligar, desligar, trocar o token) recebe
  // um número dentro do período (até 999), e a ordem é período × 1000 + intenção. O último desligamento explícito fica em
  // firmopolis.ponte-desligou. Um registro só vale se a ordem dele for posterior ao piso: o último desligamento gravado, o
  // desligamento que ainda não pôde ser gravado (este documento o guarda na memória) e a última passagem interrompida
  // (firmopolis.ponte-quebra). Quem desliga não é desfeito por um registro antigo, e quem liga depois de desligar não é
  // cancelado por um desligamento anterior. A ordem do desligamento é congelada na hora da intenção: com o contador legível,
  // vale o início do próximo período; sem ele, o desligamento fica sem ordem, não é gravado, bloqueia com piso infinito até
  // publicar "?" uma única vez assim que o armazenamento responder. Sem número de período, as intenções deste documento
  // ficam sem ordem (o token colado não é transmitido na saída), e o registro anterior só é adotado se puder ser removido do
  // armazenamento na hora; sem período nem remoção, a página não adota automaticamente. Quando o armazenamento não responde
  // na leitura do piso (piso null), nada é adotado nem transmitido e o registro lido fica pendente exigindo confirmação
  // posterior à leitura; já uma quebra "?" devolve piso infinito e também derruba uma conexão anterior na vigia seguinte.
  //
  // A passagem entre documentos. No pagehide, a página grava o registro (sem sobrescrever uma intenção posterior já
  // publicada) e, por último, a marca de saída firmopolis.ponte-saida = período (sem retroceder uma saída posterior). Quem
  // chega só lê o armazenamento depois de ver a saída do período anterior (o navegador mostra quem volta antes de quem sai
  // receber o pagehide): espera por ela a cada 50 ms, até 2 s; sem notícia, a ponte fica desligada naquele período, e a
  // vigia local de 5 s volta a liberar a leitura se a saída atrasada chegar. Assim o registro é lido uma vez, já final, e o
  // que a página que sai deixa não é apagado por quem ainda não o examinou. A passagem se interrompe quando o que este
  // documento tinha não chega ao armazenamento (um desligamento que não pôde ser gravado, o próprio registro que não foi
  // transmitido, ou uma remoção pendente que não se concluiu) e, num período numerado, quando ele sai sem ter lido o
  // armazenamento e a saída do período anterior não chegou: a saída marca firmopolis.ponte-quebra = período (sem retroceder
  // uma quebra posterior nem rebaixar "?"), e o que ficou no armazenamento é anterior a ela e não vale para quem chegar. Sem
  // a marca da interrupção, a saída não é publicada; sem número de período, a interrupção fica marcada com "?" e o próximo
  // documento com número a substitui por uma quebra numerada ao reservar o período. Um documento sem número de período e sem
  // nada pendente não marca nada: o registro que ficou é o do documento que saiu antes dele, e continua válido. Um período
  // sem número não retransmite o registro que adotou.
  //
  // Toda troca de geração descarta o token, inclusive a que a própria aba provoca ao salvar as preferências de acesso — a
  // página só confia na troca que o servidor devolveu junto com a operação; qualquer outra recarrega com os dados da tela
  // descartados. Some de vez quando a sessão é bloqueada, encerrada, invalidada (401, troca de geração) ou a política de
  // bloqueio é ativada. O registro nunca é adotado sem a sessão confirmada depois da leitura, nem o de uma geração cujo fim
  // já foi avisado (deduplicado por geração, teto de 32 na memória do documento; também recusa ponte direta e transmissão).
  // Sem armazenamento, a ponte fica desligada, e a limpeza é repetida quando ele volta; um desligamento feito assim fica
  // pendente e é gravado quando o armazenamento responde (na vigia, na volta do histórico ou na saída); a sessão continua
  // sendo conferida a cada 5 s mesmo sem armazenamento. Nas páginas públicas, quem descarta é o ponte_publico.js.
  const chavePonte = "firmopolis.ponte", chaveDesligou = "firmopolis.ponte-desligou", chaveOrdem = "firmopolis.ponte-ordem",
    chaveSaida = "firmopolis.ponte-saida", chaveQuebra = "firmopolis.ponte-quebra", chaveAntiga = "firmopolis.ponte-epoca", chaveFim = "firmopolis-acesso-fim";
  const tokenPonte = v => (typeof v === "string" && /^[0-9a-f]{64}$/.test(v) ? v : "");
  const PASSO = 1000;   // a ordem de uma intenção é período × 1000 + intenção (a intenção é o número dela dentro do período)
  const QUEBRA_SEM_NUMERO = "?";   // a passagem se interrompeu sem número de período: o que está no armazenamento não vale para quem chegar
  const LIMITE_ENCERRADAS = 32;   // teto de gerações encerradas guardadas na memória desta aba (deduplicadas por geração)
  const ler = chave => { try { return sessionStorage.getItem(chave); } catch (e) { return undefined; } };   // undefined: o armazenamento não respondeu
  const gravar = (chave, valor) => { try { sessionStorage.setItem(chave, String(valor)); return true; } catch (e) { return false; } };
  const numero = v => { const n = Number(v); return v !== null && v !== undefined && Number.isInteger(n) && n >= 0 ? n : null; };
  const lerDesligou = () => { const v = ler(chaveDesligou); return v === undefined ? undefined : numero(v); };   // undefined: sem armazenamento; null: nunca desligada
  const saidaAtual = () => numero(ler(chaveSaida)) ?? 0;   // o período que marcou a saída por último (0: nenhum)
  // ordemRetida: a ordem da intenção explícita por trás do token retido (colado ou adotado); null enquanto o período não tem
  // número, e se completa quando a passagem ganha o número. pendente: o registro lido, ainda não confirmado (fica guardado
  // enquanto o piso não puder ser determinado). periodo: o número deste período de atividade (null enquanto o
  // armazenamento não responde). intencoes: as intenções explícitas deste período. desligouPendente/ordemDesligou: um
  // desligamento explícito deste documento que ainda não está no armazenamento; a ordem é congelada na hora da intenção
  // (null: não pôde ser determinada — o desligamento não é gravado e bloqueia a passagem até marcar "?"). passagem:
  // a saída do período anterior já foi vista (ou não havia quem sair). leitura: este período pode ler o registro.
  // geracoesEncerradas: gerações cujo fim já foi visto neste documento (deduplicadas, teto de 32). avisosPendentes: avisos
  // de fim recebidos antes de este documento conhecer a geração. removerPendente: registro que precisa sair do armazenamento
  // após falha de remoção. saindo: depois do pagehide esta página não muda mais (a saída é idempotente).
  let ponteRetida = "", ordemRetida = null, pendente = null, periodo = null, intencoes = 0, desligouPendente = false, ordemDesligou = null,
    passagem = false, leitura = false, espera = 0, tentativas = 0, fimVisto = "", removerPendente = "", saindo = false;
  const geracoesEncerradas = new Set(), avisosPendentes = new Map();
  function marcarEncerrada(g) {
    if (!g) return;
    if (geracoesEncerradas.has(g)) geracoesEncerradas.delete(g);
    geracoesEncerradas.add(g);
    if (geracoesEncerradas.size > LIMITE_ENCERRADAS) geracoesEncerradas.delete(geracoesEncerradas.values().next().value);
  }
  function reservarPeriodo(atual) {   // reserva o número deste período e, se havia quebra sem número, a numera com ele
    const p = atual + 1;
    if (!gravar(chaveOrdem, p)) return null;   // sem o contador gravado, o período fica sem número (outro documento poderia repetir o número)
    periodo = p;
    if (ler(chaveQuebra) === QUEBRA_SEM_NUMERO) gravar(chaveQuebra, p);   // tudo antes deste período segue inválido; intenções dele valem
    return p;
  }
  function periodoDaAba() {   // o número deste período, fora da chegada: só quando o período anterior já saiu (senão este ficou para trás)
    if (periodo !== null) return periodo;
    const bruto = ler(chaveOrdem);
    if (bruto === undefined) return null;
    const atual = numero(bruto) ?? 0;
    if (saidaAtual() !== atual) return null;
    return reservarPeriodo(atual);
  }
  function ordemSemPeriodo() {   // a ordem de uma intenção sem número de período: o início do próximo (null: o contador não respondeu)
    const bruto = ler(chaveOrdem);
    return bruto === undefined ? null : ((numero(bruto) ?? 0) + 1) * PASSO;
  }
  function gravarDesligamento() {   // o desligamento explícito que ainda não está no armazenamento
    if (!desligouPendente) return;
    // sem ordem determinável: o desligamento não é gravado, e a passagem fica marcada como interrompida uma única vez assim que o armazenamento responder
    if (ordemDesligou === null) { if (gravar(chaveQuebra, QUEBRA_SEM_NUMERO)) desligouPendente = false; return; }
    const atual = lerDesligou();
    if (atual === undefined) return;   // sem armazenamento: continua pendente
    if (ordemDesligou <= (atual ?? -1)) { desligouPendente = false; return; }   // já há um desligamento posterior ou igual
    if (gravar(chaveDesligou, ordemDesligou)) desligouPendente = false;
  }
  function gravarQuebra(n) {   // marca a interrupção sem retroceder uma quebra posterior nem rebaixar uma quebra sem número
    const bruto = ler(chaveQuebra);
    if (bruto === undefined || bruto === QUEBRA_SEM_NUMERO) return false;
    const atual = numero(bruto);
    if (atual !== null && atual >= n) return true;
    return gravar(chaveQuebra, n);
  }
  function gravarSaida(n) {   // marca a saída deste período sem retroceder uma saída posterior
    const bruto = ler(chaveSaida);
    if (bruto === undefined) return false;
    const atual = numero(bruto) ?? 0;
    if (atual >= n) return true;
    return gravar(chaveSaida, n);
  }
  function gravarRegistro(r) {   // grava o registro na saída sem substituir uma intenção posterior já publicada
    const bruto = ler(chavePonte);
    if (bruto === undefined) return false;
    if (bruto) {
      try {
        const atual = JSON.parse(bruto), ordemAtual = numero(atual?.ordem);
        if (atual && tokenPonte(atual.token) && typeof atual.geracao === "string" && atual.geracao && ordemAtual !== null && ordemAtual > r.ordem) return true;
      } catch (e) { /* sobrescreve registro inválido */ }
    }
    if (!gravar(chavePonte, JSON.stringify(r))) return false;
    removerPendente = "";
    return true;
  }
  function limparPendente() {   // repete uma remoção falha só se o armazenamento ainda tiver o mesmo registro examinado
    if (!removerPendente) return;
    const atual = ler(chavePonte);
    if (atual === undefined) return;
    if (!atual || (removerPendente !== "*" && atual !== removerPendente)) { removerPendente = ""; return; }
    try { sessionStorage.removeItem(chavePonte); removerPendente = ""; } catch (e) { /* continua pendente */ }
  }
  function piso() {   // a maior ordem que já não vale: nada anterior a ela é adotado nem transmitido (null: sem leitura; Infinity: quebra/desligamento sem ordem)
    const tomb = lerDesligou();
    if (tomb === undefined) return null;
    if (desligouPendente && ordemDesligou === null) return Infinity;   // desligamento sem ordem: invalida qualquer registro anterior
    const brutoQuebra = ler(chaveQuebra);
    if (brutoQuebra === undefined) return null;   // a leitura da quebra falhou: não dá para saber o piso
    if (brutoQuebra === QUEBRA_SEM_NUMERO) return Infinity;   // a passagem anterior se interrompeu sem número: nada anterior vale
    let p = tomb ?? -1;
    const quebra = numero(brutoQuebra);
    if (quebra !== null && quebra * PASSO > p) p = quebra * PASSO;   // a última passagem interrompida
    if (desligouPendente && ordemDesligou > p) p = ordemDesligou;   // o desligamento que este documento ainda não conseguiu gravar
    return p;
  }
  function completarOrdem() {   // o token colado sem o número do período ganha a ordem quando o armazenamento volta (a vigia; na saída, um período sem número não grava nada)
    if (!ponteRetida || ordemRetida !== null) return;
    const p = periodoDaAba();
    if (p !== null) ordemRetida = p * PASSO + intencoes;
  }
  function lerRegistro() {   // o que a saída do período anterior deixou: sai do armazenamento na hora e só vale depois de conferida a sessão
    const bruto = ler(chavePonte);
    if (bruto === undefined) return undefined;   // falhou: não é ausência
    if (!bruto) return null;
    let r = null;
    try {
      const dado = JSON.parse(bruto), ordem = numero(dado?.ordem);
      if (dado && tokenPonte(dado.token) && typeof dado.geracao === "string" && dado.geracao && ordem !== null && ordem > 0 && !geracaoEncerrada(dado.geracao))
        r = { token: dado.token, geracao: dado.geracao, ordem };
    } catch (e) { /* não é um registro */ }
    let removido = false;
    try { sessionStorage.removeItem(chavePonte); removido = true; removerPendente = ""; }
    catch (e) { removerPendente = bruto; }   // a limpeza é repetida na próxima leitura ou saída
    // sem número de período e sem conseguir consumir o registro do armazenamento, esta página não tem como registrar a passagem nem um desligamento: não adota
    if (periodo === null && !removido) return null;
    return r;
  }
  function invalidarConsultas() { revisao++; pedido = null; }   // o que estava em andamento valia para o que se sabia antes
  function geracaoEncerrada(g) { return !!g && geracoesEncerradas.has(g); }   // a sessão desta geração terminou (aviso ou encerramento local)
  function lerPassagem() {   // a saída do período anterior já chegou (ou não havia quem sair): o armazenamento está final
    passagem = true; leitura = true;
    gravarDesligamento();   // o desligamento que ficou pendente entra no armazenamento antes da leitura
    pendente = lerRegistro() ?? null;
    invalidarConsultas();   // a consulta que começou antes da leitura não decide sobre este registro
    consultar();
  }
  function esperar() {   // a cada 50 ms, até a saída do período anterior chegar (ou 2 s sem notícia)
    if (saindo) return;
    if (saidaAtual() === saidaEsperada()) { lerPassagem(); return; }
    if (++tentativas >= 40) { passagem = true; consultar(); return; }   // sem notícia de quem saiu: a ponte fica desligada neste período
    espera = setTimeout(esperar, 50);
  }
  function saidaEsperada() {   // o período que deveria ter marcado a saída antes deste (null: sem armazenamento)
    if (periodo !== null) return periodo - 1;
    const bruto = ler(chaveOrdem);
    return bruto === undefined ? null : numero(bruto) ?? 0;
  }
  function iniciarPassagem() {   // a saída do período anterior vem antes da leitura
    clearTimeout(espera); espera = 0; tentativas = 0; passagem = false; leitura = false;
    const bruto = ler(chaveOrdem);
    if (bruto === undefined) return "sem armazenamento";   // a vigia tenta de novo
    const atual = numero(bruto) ?? 0;
    // sem o contador gravado, o período fica sem número: as intenções deste documento não ganham ordem e a saída não marca nada
    if (periodo === null) reservarPeriodo(atual);
    if (saidaAtual() === (periodo !== null ? periodo - 1 : atual)) { lerPassagem(); return "lido"; }
    esperar();
    return "esperando";
  }
  function chegar() {   // começo de um período (carga ou volta do histórico): a memória antiga não vale
    ponteRetida = ""; ordemRetida = null; pendente = null; periodo = null; intencoes = 0; removerPendente = "";
    gravarDesligamento();   // o desligamento que ficou pendente na vida anterior é gravado antes de ler
    return iniciarPassagem();
  }
  function gravarPonte() {   // só no pagehide: o registro fica até a próxima carga desta aba
    // o desligamento que não pôde ser gravado (armazenamento indisponível) é gravado agora, se o armazenamento voltou
    gravarDesligamento();
    const p = piso();
    // o token colado sem o número do período ganha a ordem agora, se a passagem chegou a ter número
    if (periodo !== null && ponteRetida && ordemRetida === null) ordemRetida = periodo * PASSO + intencoes;
    // o registro só sai com a ordem da intenção que o autorizou, e se ela for posterior ao piso; o que a carga anterior
    // deixou e ainda não foi confirmado sai com o vínculo original. Um período que não chegou a ter número não grava
    // registro nem marca de saída: ele não sabe onde as intenções dele ficaram na ordem
    const pode = periodo !== null && p !== null;
    const r = pode && ponteRetida && estado && ordemRetida !== null && ordemRetida > p ? { token: ponteRetida, geracao: estado.geracao, ordem: ordemRetida }
      : pode && !ponteRetida && pendente && pendente.ordem > p ? { token: pendente.token, geracao: pendente.geracao, ordem: pendente.ordem } : null;
    let transmitido = !ponteRetida && !pendente;
    if (r) { if (gravarRegistro(r)) transmitido = true; }
    else limparPendente();
    // a passagem se interrompeu quando o que este documento tinha não chegou ao armazenamento (um desligamento que não pôde
    // ser gravado, o próprio registro que não foi transmitido, ou uma remoção pendente que não se concluiu) e, num período
    // numerado, quando ele sai sem ter lido o armazenamento e a saída do período anterior não chegou: o que estiver lá é
    // anterior a ela e não vale para quem chegar
    const interrompida = desligouPendente || !transmitido || (!r && !!removerPendente) || (periodo !== null && !leitura && saidaAtual() !== saidaEsperada());
    if (periodo !== null) {
      // sem a marca da interrupção, a saída não é publicada: quem chegar não pode receber uma passagem que não se completou
      if (interrompida && !gravarQuebra(periodo)) return;
      gravarSaida(periodo);   // a saída deste período fica marcada por último, sem retroceder uma saída posterior
    } else if (interrompida) gravar(chaveQuebra, QUEBRA_SEM_NUMERO);   // sem número de período, a interrupção fica marcada assim mesmo
  }
  function limparPonte() {   // o registro desta aba e o que versões anteriores deixavam na chave compartilhada
    try { sessionStorage.removeItem(chavePonte); removerPendente = ""; }
    catch (e) { const atual = ler(chavePonte); if (atual !== null) removerPendente = atual === undefined ? "*" : atual; }
    try { localStorage.removeItem(chavePonte); } catch (e) { /* sem armazenamento */ }
  }
  function descartarPonte() { ponteRetida = ""; ordemRetida = null; pendente = null; limparPonte(); }
  // a sessão terminou: o token some, a ponte fecha e as outras abas fazem o mesmo. O aviso sai uma vez só por aba e por
  // geração, e diz de qual geração é: quem recebe só descarta o que é da sessão dela, e não responde de novo (duas abas se
  // avisariam para sempre). Uma aba que só descobriu que a sessão mudou (outra conta entrou) descarta o que era dela, sem
  // avisar: a sessão nova, que está nas outras abas, não tem nada a descartar.
  function encerrarPonte(avisar = true) {
    descartarPonte();
    window.dispatchEvent(new Event("acesso:descartar"));
    const geracao = estado?.geracao;
    if (geracao) marcarEncerrada(geracao);
    if (!avisar || !geracao || fimVisto.startsWith(geracao + ":")) return;
    try { fimVisto = geracao + ":" + crypto.randomUUID(); localStorage.setItem(chaveFim, fimVisto); }
    catch (e) { /* sem a API ou sem armazenamento: as outras abas conferem sozinhas */ }
  }
  try { localStorage.removeItem(chavePonte); } catch (e) { /* o que versões anteriores deixavam na chave compartilhada */ }
  try { sessionStorage.removeItem(chaveAntiga); } catch (e) { /* a época que versões anteriores deixavam */ }
  if (privado) chegar();   // o registro só é adotado depois que a sessão for conferida (consultar)
  else {   // página sem a cobertura (entrar, desbloquear): a sessão não está ativa, não sobra token
    descartarPonte(); window.dispatchEvent(new Event("acesso:descartar"));
    // a limpeza é repetida: a remoção pode ter falhado, e o registro pode chegar depois (o pagehide do escritório vem após o pageshow desta tela)
    window.addEventListener("pageshow", ev => { if (ev.persisted) descartarPonte(); });
    window.addEventListener("pagehide", () => descartarPonte());   // e na saída: o registro que chegou tarde não fica para a próxima carga
    document.addEventListener("visibilitychange", () => { if (!document.hidden) descartarPonte(); });
    setInterval(descartarPonte, 5000);
  }

  function publicar() {
    try { localStorage.setItem(canal, crypto.randomUUID()); } catch (e) { /* a consulta periódica cobre abas sem storage */ }
  }

  function cobrir() {
    if (!privado) return;
    invalidarConsultas();
    raiz.classList.add("acesso-coberto");
    clearTimeout(prazo);
    clearTimeout(atividade);
    atividade = null;
    controle.abort();
    controle = new AbortController();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    const senha = $("acesso-senha");
    if (senha) senha.value = "";
    window.dispatchEvent(new Event("acesso:suspender"));
  }

  function descartar(avisar = true) {
    encerrarPonte(avisar);
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    document.querySelectorAll("textarea, input[type=password], input[type=file], [contenteditable=true]").forEach(campo => {
      if (campo.isContentEditable) campo.textContent = "";
      else campo.value = "";
    });
  }

  function telaTravada() {
    cobrir();
    descartar();
    const destino = new URL("/desbloquear", location.origin);
    if (voltas.has(location.pathname)) destino.searchParams.set("voltar", location.pathname);
    if (location.hash && hashDeVolta.test(location.hash)) destino.hash = location.hash;
    location.replace(destino);
  }

  function voltar() {
    const destino = new URLSearchParams(location.search).get("voltar");
    const hash = hashDeVolta.test(location.hash) ? location.hash : "";
    location.replace((voltas.has(destino) ? destino : "/") + hash);
  }

  async function post(acao, dados, anterior = estado, keepalive = false) {
    const r = await rede(caminho + acao, {
      method: "POST", credentials: "same-origin", cache: "no-store", keepalive,
      headers: { "Content-Type": "application/json", "X-Acesso-CSRF": anterior?.csrf?.[formas[acao]] || "" },
      body: JSON.stringify(dados),
      signal: keepalive ? AbortSignal.timeout?.(15000) : privado ? controle.signal : undefined,
    });
    const resposta = await r.json();
    if (!r.ok) {
      if (privado && !keepalive && (r.status === 423 || r.status === 401)) { encerrarPonte(); revalidar(); }
      throw new Error(resposta.mensagem || "A sessão mudou. Tente novamente.");
    }
    return resposta;
  }

  function atualizar(dados) {
    estado = dados;
    clearTimeout(prazo);
    if (privado && dados.restante_s !== null && !document.hidden) {
      prazo = setTimeout(revalidar, Math.max(0, dados.restante_s * 1000));
    }
  }

  function consultar({ listar = false, geracaoEsperada = "" } = {}) {
    if (pedido && !listar && !geracaoEsperada) return pedido;
    const versao = revisao, consulta = ++consultas;
    const atual = () => versao === revisao && consulta === consultas;
    const sinal = controle.signal;
    const operacao = (async () => {
      try {
        if (bloqueioPendente) await bloqueioPendente;
        if (!atual() || (privado && document.hidden)) return null;
        const r = await rede(caminho + "estado" + (listar ? "?listar=1" : ""), { cache: "no-store", signal: sinal });
        const dados = r.ok ? await r.json() : null;
        if (!atual() || (privado && document.hidden)) return null;
        if (r.status === 401) { cobrir(); descartar(); location.replace("/entrar"); return null; }
        if (!dados) throw new Error("Não foi possível conferir a sessão.");
        if (privado && dados.estado === "travada") { telaTravada(); return null; }
        if (!privado && dados.estado === "ativa") { voltar(); return null; }
        const geracaoMudou = privado && estado && dados.geracao !== estado.geracao;
        if (geracaoMudou && dados.geracao !== geracaoEsperada) {   // outra sessão tomou o lugar desta: recarrega para a nova
          cobrir();
          descartar(false);
          location.reload();
          return false;   // quem pediu não continua como se a sessão fosse a mesma
        }
        const coberta = raiz.classList.contains("acesso-coberto");
        const politicaMudou = estado && estado.timeout_s !== dados.timeout_s;
        atualizar(dados);
        // o aviso de fim de sessão que chegou antes de este documento conhecer a geração vale agora: a sessão desta geração terminou
        const aviso = dados.geracao ? avisosPendentes.get(dados.geracao) : undefined;
        if (aviso) { fimVisto = aviso; avisosPendentes.delete(dados.geracao); encerrarPonte(); revalidar(); return null; }
        if (geracaoMudou || dados.timeout_s !== null) {   // o token não atravessa uma geração; com o bloqueio ativo a ponte direta não liga
          if (ponteRetida || pendente) { descartarPonte(); publicar(); }
        } else if (pendente) {   // o registro da carga anterior só vale para a mesma sessão e para uma intenção posterior ao piso
          const p = piso();   // reconferido na hora de adotar: a ponte pode ter sido desligada depois da leitura
          // o que este documento já tem é de uma intenção mais recente (colada neste período) ou sem ordem conhecida: o registro lido não o substitui
          const antigo = ponteRetida && (ordemRetida === null || pendente.ordem <= ordemRetida);
          if (pendente.geracao !== dados.geracao || (p !== null && pendente.ordem <= p) || antigo) pendente = null;
          else if (p !== null) {   // sem armazenamento, a adoção fica para a próxima consulta
            ponteRetida = pendente.token; ordemRetida = pendente.ordem; pendente = null;
            if (!coberta && !politicaMudou) window.dispatchEvent(new Event("acesso:retomar"));   // a adoção chegou com a tela já descoberta: a ponte precisa saber
          }
        }
        if (privado && politicaMudou && !coberta) {
          raiz.classList.add("acesso-coberto");
          window.dispatchEvent(new Event("acesso:suspender"));
        }
        if (privado && (coberta || politicaMudou)) {
          raiz.classList.remove("acesso-coberto");
          window.dispatchEvent(new Event("acesso:retomar"));
        }
        pronto();
        return dados;
      } catch (e) {
        if (atual()) {
          cobrir();
          const aviso = $("acesso-cobertura-status");
          if (aviso) aviso.textContent = "Não foi possível confirmar a sessão. Verifique a conexão.";
        }
        return null;
      }
    })();
    pedido = operacao;
    operacao.finally(() => { if (pedido === operacao) pedido = null; });
    return operacao;
  }

  function revalidar() {
    if (privado) cobrir();
    return consultar();
  }

  function fiscalizar() {   // a sessão é conferida periodicamente, com ou sem armazenamento
    if (estado?.timeout_s === 0 && !raiz.classList.contains("acesso-coberto")) sinal();
    else consultar();
  }

  function pausar() {
    const anterior = estado;
    cobrir();
    if (anterior?.timeout_s === 0 && anterior.estado === "ativa") {
      descartar();
      if (!bloqueioPendente) {
        bloqueioPendente = post("travar", { geracao: anterior.geracao }, anterior, true).then(publicar)
          .catch(() => {}).finally(() => { bloqueioPendente = null; });
      }
    }
  }

  async function sinal() {
    if (!estado?.geracao || document.hidden || raiz.classList.contains("acesso-coberto")) return;
    const anterior = estado;
    ultimoSinal = performance.now();
    try {
      await post("atividade", { geracao: anterior.geracao }, anterior);
      if (estado === anterior && !document.hidden) await consultar();
    } catch (e) {
      if (estado === anterior && !document.hidden && !raiz.classList.contains("acesso-coberto")) revalidar();
    }
  }

  function interagir(ev) {
    if (!ev.isTrusted || document.hidden || !estado?.timeout_s || atividade !== null ||
        raiz.classList.contains("acesso-coberto")) return;
    atividade = setTimeout(() => {
      atividade = null;
      sinal();
    }, Math.max(0, 2000 - (performance.now() - ultimoSinal)));
  }

  if (privado) {
    // Só requisições locais do app. O estado e os sinais usam a função original.
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === "object" && "url" in input ? input.url : input, location.href);
      if (url.origin !== location.origin) return rede(input, init);
      await iniciado;
      if (raiz.classList.contains("acesso-coberto")) throw new DOMException("Sessão em verificação.", "AbortError");
      const signal = init?.signal || (typeof input === "object" ? input.signal : null);
      const sinais = signal && AbortSignal.any ? AbortSignal.any([signal, controle.signal]) : controle.signal;
      const r = await rede(input, { ...init, signal: sinais });
      if (r.status === 423 || (r.status === 401 && url.pathname.startsWith("/api/"))) { encerrarPonte(); revalidar(); }
      return r;
    };
    document.addEventListener("visibilitychange", () => { if (!saindo) document.hidden ? pausar() : revalidar(); });
    document.addEventListener("freeze", () => { if (!saindo) pausar(); });
    window.addEventListener("pagehide", () => { if (saindo) return; saindo = true; pausar(); gravarPonte(); });   // a próxima carga desta aba herda o token; a espera que ficou pendente não lê mais nada (saindo)
    window.addEventListener("pageshow", ev => {
      if (!ev.persisted) return;
      if (!saindo) {   // sem pagehide antes: não é um período novo (o período e a espera continuam), mas a tela não fica à mostra sem conferir a sessão
        revalidar();
        return;
      }
      saindo = false;
      // a ponte pode ter sido desligada (e religada) em outro documento desta aba: o que este documento guardava não vale sem
      // confirmar. A memória antiga sai; o registro que a aba tem agora só é lido depois que o documento que sai marcar a saída
      // (o navegador mostra este antes de o que sai receber o pagehide, medido no Chrome 158), e só é adotado depois de conferir
      // a sessão (a geração também). Sem registro, a ponte fica desligada.
      cobrir();   // a tela não fica à mostra sem a sessão conferida, nem enquanto a saída de quem sai não chega
      if (chegar() === "sem armazenamento") consultar();
    });
    // popstate não: no Chromium ele dispara a cada troca de # (antes do hashchange) e revalidar ali cobriria a tela e abortaria
    // os pedidos em andamento a cada navegação interna — abrir o Personalizar pelo menu ficaria sem os blocos. O documento é o
    // mesmo, então a sessão também é: ela é conferida na volta do bfcache (pageshow), na visibilidade, no storage, no online e a cada 5 s.
    window.addEventListener("online", () => { if (!saindo) revalidar(); });
    window.addEventListener("storage", ev => {
      if (saindo) return;
      if (ev.key === canal) revalidar();
      else if (ev.key === chaveFim && ev.newValue && ev.newValue !== fimVisto) {
        // outra aba encerrou uma sessão (o aviso diz de qual geração é): esta descarta o que é dela, sem responder. O
        // registro da carga anterior ainda não confirmado também é da sessão encerrada: sai da memória, e a consulta em
        // andamento (que valia para a sessão de antes) não decide mais — a sessão é confirmada de novo.
        const sep = ev.newValue.indexOf(":");
        const gAviso = sep > 0 ? ev.newValue.slice(0, sep) : "";
        if (gAviso) marcarEncerrada(gAviso);
        const geracao = [estado?.geracao, pendente?.geracao].find(g => g && ev.newValue.startsWith(g + ":"));
        if (!geracao) {   // ainda não se sabe de qual geração é: fica guardado (deduplicado) e vale quando a sessão for confirmada
          if (gAviso) {
            if (avisosPendentes.has(gAviso)) avisosPendentes.delete(gAviso);
            avisosPendentes.set(gAviso, ev.newValue);
            if (avisosPendentes.size > LIMITE_ENCERRADAS) avisosPendentes.delete(avisosPendentes.keys().next().value);
          }
          return;
        }
        fimVisto = ev.newValue;
        if (gAviso) avisosPendentes.delete(gAviso);
        if (estado?.geracao === geracao) encerrarPonte(); else { pendente = null; limparPonte(); }
        revalidar();
      }
    });
    for (const evento of ["keydown", "pointerdown", "touchstart", "touchmove", "wheel"]) {
      document.addEventListener(evento, interagir, { passive: true, capture: true });
    }
    setInterval(() => {
      if (document.hidden || saindo) return;
      gravarDesligamento();   // o desligamento pendente entra no armazenamento antes de numerar ou ler a passagem
      // a vigia local: o período que não começou (armazenamento indisponível na carga) começa aqui; enquanto a saída de quem
      // estava ativo não chega, o armazenamento não é lido (a espera de 50 ms confere a sessão em até 2 s)
      if (!passagem) {
        if (espera) return;
        const situacao = iniciarPassagem();
        if (situacao === "sem armazenamento") { fiscalizar(); return; }   // sem armazenamento, a sessão ainda é conferida
        if (situacao !== "lido") return;
      } else if (!leitura && saidaAtual() === saidaEsperada()) leitura = true;   // a saída atrasada chegou depois da espera
      // o registro que a aba recebeu depois da última leitura é examinado antes da consulta periódica; com a ponte já ligada,
      // o que chegou tarde só troca o token da tela quando é de uma intenção mais recente
      limparPendente();
      const r = leitura ? lerRegistro() : null;
      completarOrdem();
      const p = piso();
      if (ponteRetida && ordemRetida !== null && p !== null && ordemRetida <= p) {   // desligaram a ponte depois do token retido ou a passagem quebrou sem número
        ponteRetida = ""; ordemRetida = null;
        window.dispatchEvent(new Event("acesso:descartar"));
      }
      if (r && p === null) { if (!pendente || r.ordem > pendente.ordem) { pendente = r; invalidarConsultas(); } }   // sem o piso, o registro fica pendente e exige confirmação posterior à leitura
      else if (r && r.ordem > p && (!ponteRetida || (ordemRetida !== null && r.ordem > ordemRetida))) { pendente = r; revalidar(); return; }
      fiscalizar();
    }, 5000);
    consultar();
  }

  async function temAutenticador() {
    try {
      return window.isSecureContext && window.top === window && !!window.PublicKeyCredential &&
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch (e) { return false; }
  }

  const bytes = valor => Uint8Array.from(atob(valor.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const textoBytes = valor => btoa(String.fromCharCode(...new Uint8Array(valor)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  function opcoes(dados, cadastro) {
    const pk = { ...dados, challenge: bytes(dados.challenge) };
    for (const campo of ["allowCredentials", "excludeCredentials"]) {
      if (pk[campo]) pk[campo] = pk[campo].map(c => ({ ...c, id: bytes(c.id) }));
    }
    if (cadastro) pk.user = { ...pk.user, id: bytes(pk.user.id) };
    return pk;
  }

  function prova(c, cadastro) {
    const resposta = { clientDataJSON: textoBytes(c.response.clientDataJSON) };
    if (cadastro) {
      resposta.attestationObject = textoBytes(c.response.attestationObject);
      resposta.transports = c.response.getTransports?.() || [];
    } else {
      resposta.authenticatorData = textoBytes(c.response.authenticatorData);
      resposta.signature = textoBytes(c.response.signature);
      if (c.response.userHandle?.byteLength) resposta.userHandle = textoBytes(c.response.userHandle);
    }
    return { id: c.id, type: c.type, rawId: textoBytes(c.rawId), response: resposta,
      authenticatorAttachment: c.authenticatorAttachment };
  }

  async function cerimonia(prefixo, dados, cadastro) {
    const atual = estado;
    const inicio = await post(prefixo + "/opcoes", dados, atual);
    const publicKey = opcoes(inicio.publicKey, cadastro);
    const sinal = privado ? { signal: controle.signal } : {};
    let c;
    try {
      c = cadastro ? await navigator.credentials.create({ publicKey, ...sinal }) :
        await navigator.credentials.get({ publicKey, ...sinal });
    } catch (e) {
      throw new Error(cadastro ? "Cadastro cancelado ou indisponível. Tente novamente." :
        "Verificação cancelada ou indisponível. Você pode usar sua senha.");
    }
    if (!c) throw new Error("O dispositivo não confirmou a operação.");
    return post(prefixo + "/confirmar", { cerimonia: inicio.cerimonia, credencial: prova(c, cadastro) }, atual);
  }

  function tarefa(form, mensagem, cb) {
    if (form.getAttribute("aria-busy") === "true") return;
    form.setAttribute("aria-busy", "true");
    mensagem.textContent = "Aguarde…";
    return cb().catch(e => { mensagem.textContent = e.message || "Tente novamente."; })
      .finally(() => form.removeAttribute("aria-busy"));
  }

  function montarDesbloqueio() {
    const form = $("acesso-desbloquear"), aparelho = $("acesso-dispositivo");
    if (!form) return;
    const status = $("acesso-retorno");
    const senha = $("acesso-senha");
    $("acesso-titulo").focus();
    async function conferir() {
      const dados = await consultar();
      aparelho.hidden = !(dados?.webauthn_disponivel && await temAutenticador());
      if (!dados) status.textContent = "Sem confirmação da sessão. Verifique a conexão e tente de novo.";
    }
    conferir();
    window.addEventListener("online", conferir);
    window.addEventListener("storage", ev => { if (ev.key === canal) conferir(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) conferir(); });
    const fim = () => { publicar(); voltar(); };
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      const segredo = senha.value;
      senha.value = "";
      tarefa(form, status, async () => {
        if (!await consultar()) throw new Error("Verifique a conexão e tente novamente.");
        await post("desbloquear/senha", { senha: segredo });
        fim();
      });
    });
    aparelho.addEventListener("click", () => tarefa(form, status, async () => {
      if (!await consultar()) throw new Error("Verifique a conexão e tente novamente.");
      await cerimonia("desbloquear", {}, false);
      fim();
    }));
  }

  let preferenciaMontada = false;
  async function abrirPreferencias() {
    const form = $("form-acesso");
    if (!form) return;
    const status = $("acesso-retorno");
    const dados = await consultar({ listar: true });
    if (!dados) return;
    if (dados.previa || window.Brincar?.demo) { form.hidden = true; return; }
    const aparelho = await temAutenticador();
    if (raiz.classList.contains("acesso-coberto")) return;
    const ativo = dados.timeout_s !== null, prazoCampo = $("acesso-prazo"), lista = $("acesso-credenciais");
    const senha = $("acesso-senha"), cadastrar = $("acesso-cadastrar");
    prazoCampo.value = String(dados.timeout_s ?? 300);
    $("acesso-situacao").textContent = ativo ? "Bloqueio ativo nesta conta." : "Bloqueio desativado.";
    $("acesso-salvar").hidden = $("acesso-desativar").hidden = !ativo;
    $("acesso-rotulo-grupo").hidden = cadastrar.hidden = !(aparelho && dados.webauthn_disponivel);
    $("acesso-incompativel").hidden = !cadastrar.hidden;
    $("acesso-campos").hidden = $("acesso-acoes").hidden = !ativo && cadastrar.hidden;
    lista.replaceChildren();
    for (const c of dados.credenciais || []) {
      const linha = document.createElement("li"), rotulo = document.createElement("span");
      const botao = document.createElement("button");
      const data = segundos => new Date(segundos * 1000).toLocaleDateString("pt-BR");
      rotulo.textContent = c.rotulo + " · " + (c.ultimo_uso ? "Usado em " + data(c.ultimo_uso) : "Cadastrado em " + data(c.criada));
      botao.type = "button";
      botao.className = "botao secundario";
      botao.textContent = "Revogar";
      botao.setAttribute("aria-label", "Revogar dispositivo " + c.rotulo);
      botao.addEventListener("click", () => alterar("revogar", { credencial_id: c.id }, "Dispositivo revogado."));
      linha.append(rotulo, botao);
      lista.append(linha);
    }
    form.hidden = false;

    function alterar(acao, campos, sucesso) {
      if (!senha.reportValidity()) return;
      const segredo = senha.value;
      senha.value = "";
      tarefa(form, status, async () => {
        const r = await post(acao, { ...campos, senha: segredo });
        await renovou(sucesso, r.geracao || "");
        $("acesso-prazo").focus();
      });
    }
    async function renovou(mensagem, geracao) {
      cobrir();
      publicar();
      // a geração nova só é desta operação se o servidor a devolveu no POST; sem ela, ou com outra, é outra sessão
      const dados = await consultar({ geracaoEsperada: geracao });
      if (dados === false) return;   // outra sessão tomou o lugar: a página está recarregando, com os dados da anterior descartados
      await abrirPreferencias();
      status.textContent = mensagem;
    }
    if (preferenciaMontada) return;
    preferenciaMontada = true;
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      if (ev.submitter?.id !== "acesso-cadastrar" && estado?.timeout_s !== null) {
        alterar("preferencia", { timeout_s: Number(prazoCampo.value) }, "Tempo salvo.");
        return;
      }
      if (cadastrar.hidden) return;
      const rotulo = $("acesso-rotulo");
      if (!rotulo.value.trim()) {
        status.textContent = "Informe um nome para o dispositivo.";
        rotulo.focus();
        return;
      }
      const dados = { senha: senha.value, rotulo: $("acesso-rotulo").value, timeout_s: Number(prazoCampo.value) };
      senha.value = "";
      tarefa(form, status, async () => {
        const r = await cerimonia("credencial", dados, true);
        $("acesso-rotulo").value = "";
        await renovou("Dispositivo cadastrado.", r.geracao || "");
        prazoCampo.focus();
      });
    });
    $("acesso-desativar").addEventListener("click", () => {
      if (confirm("Desativar o bloqueio e remover os dispositivos cadastrados no Firmópolis?")) {
        alterar("preferencia", { timeout_s: null }, "Bloqueio desativado.");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    montarDesbloqueio();
    $("acesso-cobertura-tentar")?.addEventListener("click", revalidar);
  });
  // sair da conta (o formulário de /sair, em qualquer página): o token da ponte não fica para quem entrar depois
  document.addEventListener("submit", ev => { if (ev.target?.action === location.origin + "/sair") encerrarPonte(); });
  const paginaAtiva = () => !raiz.classList.contains("acesso-coberto");
  const ponteDireta = () => estado?.timeout_s === null && paginaAtiva() && !geracaoEncerrada(estado?.geracao);
  return { iniciado, abrirPreferencias, revalidar, paginaAtiva, ponteDireta,
    // o token da ponte local é desta aba: a ponte lê e grava por aqui, e só com a sessão conferida, o bloqueio
    // desativado e a tela livre; o ciclo de acesso o apaga de vez
    ponteToken: () => (ponteDireta() ? ponteRetida : ""),
    // true: a intenção foi aceita (o token está na memória desta aba); false: recusada (a ponte não deve ligar com ele)
    guardarPonte: t => {
      const v = tokenPonte(t);
      if (v && !ponteDireta()) return false;
      if (v && v === ponteRetida) return true;   // reconectar com o mesmo token não é uma intenção nova (nem legitima o token de novo)
      if (v && intencoes >= PASSO - 1) return false;   // o período não comporta mais intenções: a ordem não invade o período seguinte
      if (intencoes < PASSO - 1) intencoes++;
      const p = periodoDaAba();   // null sem armazenamento: a intenção fica sem ordem até o armazenamento responder
      if (!v) {   // desligar: a intenção mais recente é "desligada", e um documento antigo desta aba não religa a ponte
        desligouPendente = true;
        // a ordem é congelada agora: sem número de período, vale o início do próximo período se o contador responder; se não
        // responder, o desligamento fica sem ordem (não é gravado e bloqueia a passagem até a saída)
        ordemDesligou = p !== null ? p * PASSO + intencoes : ordemSemPeriodo();
        ponteRetida = ""; ordemRetida = null; pendente = null;
        gravarDesligamento();   // o desligamento é gravado agora; sem armazenamento, fica pendente
        limparPonte();
        return true;
      }
      desligouPendente = false; ordemDesligou = null;   // ligar depois de desligar (no mesmo período) supera o desligamento pendente
      ordemRetida = p === null ? null : p * PASSO + intencoes;
      ponteRetida = v; pendente = null;
      return true;
    },
    descartarPonte: encerrarPonte };
})();
