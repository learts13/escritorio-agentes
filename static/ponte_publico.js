// Páginas públicas (sem o ciclo de acesso): elas não usam o registro do token da ponte local que a aba pode ter trazido
// de uma página do escritório, e ele não pode ficar no armazenamento enquanto a página está aberta. Este script o tira
// assim que a sessão termina, muda de geração, fica travada ou passa a ter o bloqueio ativo, o registro não serve ou é
// anterior ao último desligamento ou à última passagem interrompida da ponte (com ou sem número de período); sem rede, a
// próxima página do escritório confere, e o aviso de fim de sessão que chegou antes do registro é confrontado com ele. Com
// a sessão da mesma geração, o registro fica para ela (a volta pelo histórico depende dele).
"use strict";
(() => {
  const chavePonte = "firmopolis.ponte", chaveDesligou = "firmopolis.ponte-desligou", chaveQuebra = "firmopolis.ponte-quebra", chaveFim = "firmopolis-acesso-fim";
  const PASSO = 1000;   // a ordem de uma intenção é período × 1000 + intenção (como em acesso.js)
  const QUEBRA_SEM_NUMERO = "?";   // a passagem anterior se interrompeu sem número de período (como em acesso.js)
  const LIMITE_ENCERRADAS = 32;   // teto de gerações encerradas guardadas na memória desta página (deduplicadas por geração)
  const tokenPonte = v => (typeof v === "string" && /^[0-9a-f]{64}$/.test(v) ? v : "");
  const numero = v => { const n = Number(v); return v !== null && v !== undefined && Number.isInteger(n) && n >= 0 ? n : null; };
  let ciclo = 0, removerPendente = "";   // removerPendente: o registro que a página já decidiu tirar e cuja remoção falhou
  const geracoesEncerradas = new Set();   // gerações cujo fim já foi avisado (aplicados ou aguardando registro tardio; teto de 32)

  function registrarEncerrada(valor) {
    const sep = typeof valor === "string" ? valor.indexOf(":") : -1;
    const geracao = sep > 0 ? valor.slice(0, sep) : "";
    if (!geracao) return "";
    if (geracoesEncerradas.has(geracao)) geracoesEncerradas.delete(geracao);
    geracoesEncerradas.add(geracao);
    if (geracoesEncerradas.size > LIMITE_ENCERRADAS) geracoesEncerradas.delete(geracoesEncerradas.values().next().value);
    return geracao;
  }

  function remover(bruto) {   // só o registro examinado: um mais novo fica
    try {
      if (sessionStorage.getItem(chavePonte) !== bruto) { if (removerPendente === bruto) removerPendente = ""; return; }
      sessionStorage.removeItem(chavePonte);
      removerPendente = "";
    } catch (e) { removerPendente = bruto; }   // a remoção que falha é repetida nas próximas vigias, sem consultar de novo
  }

  function registro() {   // o que a aba tem: { bruto, r } (r = null quando não serve), null quando não há, undefined quando o armazenamento falhou
    let bruto, desligou, brutoQuebra;
    try { bruto = sessionStorage.getItem(chavePonte); desligou = numero(sessionStorage.getItem(chaveDesligou)); brutoQuebra = sessionStorage.getItem(chaveQuebra); } catch (e) { return undefined; }
    if (!bruto) return null;
    let r = null;
    try {
      // sem ordem (outra versão), anterior ao último desligamento ou à última passagem interrompida (com ou sem número): não serve
      const dado = JSON.parse(bruto), ordem = numero(dado?.ordem), quebra = numero(brutoQuebra);
      const piso = brutoQuebra === QUEBRA_SEM_NUMERO ? Infinity : Math.max(desligou ?? -1, quebra !== null ? quebra * PASSO : -1);
      if (dado && tokenPonte(dado.token) && typeof dado.geracao === "string" && dado.geracao && ordem !== null && ordem > 0 && ordem > piso) r = dado;
    } catch (e) { /* não é um registro */ }
    return { bruto, r };
  }

  async function conferir(bruto, r, meu) {   // a rede só decide sobre o registro examinado, e só se a página não voltou do histórico desde então
    let resposta;
    try { resposta = await fetch("/api/acesso/estado", { cache: "no-store", credentials: "same-origin" }); }
    catch (e) { return; }   // sem rede: a próxima vigia confere
    let dados = null;
    try { dados = resposta.ok ? await resposta.json() : null; } catch (e) { dados = null; }   // um corpo que não é o estado da sessão: o registro sai
    if (meu !== ciclo) return;
    // a sessão terminou, mudou de geração, está travada ou tem o bloqueio ativo: o registro não serve para a próxima página
    if (!dados || dados.geracao !== r.geracao || dados.estado !== "ativa" || dados.timeout_s !== null) remover(bruto);
  }

  function vigia() {   // a cada 5 s, ao voltar pelo histórico e ao ficar visível: a rede só quando há registro
    if (removerPendente) { remover(removerPendente); return; }   // a remoção já decidida não depende de uma nova consulta
    const achado = registro();
    if (!achado) return;   // sem registro, ou sem armazenamento: a vigia local continua
    if (!achado.r) { remover(achado.bruto); return; }
    // a sessão desta geração terminou (o aviso já aplicado ou recebido antes do registro): sai sem consultar a rede
    if (geracoesEncerradas.has(achado.r.geracao)) { remover(achado.bruto); return; }
    conferir(achado.bruto, achado.r, ciclo);
  }

  try { localStorage.removeItem(chavePonte); } catch (e) { /* o que versões anteriores deixavam na chave compartilhada */ }
  setInterval(vigia, 5000);   // a vigia nunca é cancelada: o registro pode aparecer depois (o pagehide de quem sai vem após o pageshow de quem volta)
  vigia();
  window.addEventListener("pageshow", ev => { if (ev.persisted) { ciclo++; vigia(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) vigia(); });
  window.addEventListener("storage", ev => {   // outra aba encerrou a sessão: o aviso diz de qual geração é
    if (ev.key !== chaveFim || typeof ev.newValue !== "string") return;
    const geracao = registrarEncerrada(ev.newValue);
    if (!geracao) return;
    const achado = registro();
    if (achado && achado.r && achado.r.geracao === geracao) remover(achado.bruto);
  });
})();
