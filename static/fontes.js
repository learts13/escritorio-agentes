"use strict";
// Vocabulário único do estado das fontes de agentes (agentes.chat, ponte local, Tucano, OpenBot e MausBot).
// As três telas que mostram o estado — a faixa da recepção (app.js), Personalizar > Fontes de agentes e o passo das
// fontes do assistente (assistente.js) — usam estes nomes, para que a mesma fonte apareça com o mesmo estado em todas.
// Só lê o que já existe: o /api/estado (conexao, atualizado, leitura_completa e leitura_intervalo) e o mapa "fontes" do
// /api/pendencias (resumo_pendencias, no escritorio.py). Não inventa campo no servidor.
const Fontes = (() => {
  const LIGADA = "ligada", DESLIGADA = "desligada", RECONECTANDO = "reconectando", INDISPONIVEL = "indisponivel",
    DESATUALIZADO = "desatualizado", PARCIAL = "parcial", CARREGANDO = "carregando";
  const ROTULO = { ligada: "Ligada", desligada: "Desligada", reconectando: "Reconectando", indisponivel: "Indisponível",
    desatualizado: "Última leitura", parcial: "Leitura parcial", carregando: "Reconectando" };
  // a cor nunca vai sozinha: o texto sempre diz o estado; tipo só pinta. "recuo" é o amarelo de espera.
  const TIPO = { ligada: "ok", desligada: "", reconectando: "recuo", indisponivel: "ruim", desatualizado: "", parcial: "", carregando: "recuo" };
  // o mapa "fontes" do resumo_pendencias: pronto, parcial, desatualizado, indisponivel, carregando ou desligada
  const DO_SERVIDOR = { pronto: LIGADA, parcial: PARCIAL, desatualizado: DESATUALIZADO, indisponivel: INDISPONIVEL,
    carregando: CARREGANDO, desligada: DESLIGADA };
  const doServidor = v => Object.hasOwn(DO_SERVIDOR, v) ? DO_SERVIDOR[v] : null;
  const rotulo = (estado, minusculo) => { const t = ROTULO[estado] || ""; return minusculo ? t.toLowerCase() : t; };
  const tipo = estado => TIPO[estado] || "";
  const texto = (estado, detalhe, minusculo) => [rotulo(estado, minusculo), detalhe].filter(Boolean).join(" · ");
  // a leitura do agentes.chat está velha? a mesma conta do resumo_pendencias: mais de max(90 s, 2 intervalos)
  function vencida(estado) {
    const marca = Date.parse(estado && estado.atualizado);
    if (!Number.isFinite(marca)) return false;
    const intervalo = Number(estado && estado.leitura_intervalo);
    const limite = Math.max(90000, 2 * (Number.isFinite(intervalo) && intervalo > 0 ? intervalo * 1000 : 0));
    return Date.now() - marca > limite;
  }
  // o agentes.chat pelo /api/estado; semAgentes: o servidor está sem AGENTES_ORG (não há como conectar)
  function doConexao(estado, semAgentes) {
    if (semAgentes) return { estado: DESLIGADA, detalhe: "sem config" };
    const c = estado && typeof estado.conexao === "string" ? estado.conexao : CARREGANDO;
    if (c === "conectado") {
      if (vencida(estado)) return { estado: DESATUALIZADO };   // a mesma ordem do resumo_pendencias
      if (estado && estado.leitura_completa === false) return { estado: PARCIAL };
      return { estado: LIGADA };
    }
    if (c === "conferindo") return { estado: LIGADA, detalhe: "conferindo o workspace" };
    if (c === "pausa" || c === "falha") return { estado: RECONECTANDO, detalhe: "aguardando nova tentativa" };
    if (c === "recusada" || c === "outra_org") return { estado: INDISPONIVEL };
    if (c === "sem_conexao") return { estado: DESLIGADA };
    return { estado: CARREGANDO };
  }
  // a ponte local (deste navegador) ou o espelho, pela situação do ponte.js
  function daPonte(ponte) {
    const s = ponte && typeof ponte.situacao === "function" ? ponte.situacao() : "desligada";
    if (s === "ligada" || s === "servidor") return { estado: LIGADA };
    if (s === "conectando" || s === "sem-ponte") return { estado: RECONECTANDO, detalhe: "aguardando nova tentativa" };
    return { estado: DESLIGADA };
  }
  // o Tucano não tem conexão própria: chega pela ponte, então só está ligado com tucaninhos no mapa
  function doTucano(ponte, n) {
    if (n > 0) return { estado: LIGADA };
    return daPonte(ponte).estado === LIGADA ? { estado: DESLIGADA, detalhe: "sem tucaninhos" }
      : { estado: DESLIGADA, detalhe: "precisa da ponte ligada" };
  }
  // as fontes que ainda não existem aparecem desligadas, sem alarme
  const emBreve = () => ({ estado: DESLIGADA, detalhe: "Em breve" });
  return { LIGADA, DESLIGADA, RECONECTANDO, INDISPONIVEL, DESATUALIZADO, PARCIAL, CARREGANDO,
    doServidor, rotulo, tipo, texto, vencida, doConexao, daPonte, doTucano, emBreve };
})();
window.Fontes = Fontes;
