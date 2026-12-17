// O plano é privado. Os estados da fonte são lidos à parte e nunca inferidos das missões.
"use strict";

const Missoes = (() => {
  const estilos = ["oficina", "torre", "jardim"];
  const cores = ["#eb7957", "#648be1", "#48b993", "#e6ad48", "#ac80df", "#e26b97"];
  const vazio = () => ({ projetos: [], tarefas: [] });
  const texto = (v, n) => typeof v === "string" && v.trim().length > 0 && v.length <= n;
  const idValido = v => texto(v, 512);
  const grupo = v => Array.isArray(v) && v.length <= 24 && v.every(idValido) && new Set(v).size === v.length;
  const acoes = ["criar", "equipe", "transferir", "bloquear", "liberar", "entregar", "reunir"];
  function validar(plano) {
    if (!Array.isArray(plano?.projetos) || !Array.isArray(plano.tarefas) ||
        plano.projetos.length > 200 || plano.tarefas.length > 500) return false;
    const projetos = new Set(), tarefas = new Set();
    for (const p of plano.projetos) {
      if (!idValido(p?.id) || projetos.has(p.id) || Object.keys(p).length !== 4 || !texto(p.nome, 240) ||
          !estilos.includes(p.estilo) || !cores.includes(p.cor)) return false;
      projetos.add(p.id);
    }
    for (const m of plano.tarefas) {
      // Só se pode depender de uma missão criada antes desta. Impossível fechar um ciclo.
      if (!idValido(m?.id) || tarefas.has(m.id) || !texto(m.titulo, 120) ||
          !(m.depende === "" || tarefas.has(m.depende)) || !Array.isArray(m.eventos) ||
          !m.eventos.length || m.eventos.length > 250) return false;
      for (const e of m.eventos) {
        if (!acoes.includes(e?.acao) || !projetos.has(e.projeto) || !grupo(e.equipe) ||
            (e.presentes !== undefined && (e.acao !== "reunir" || !grupo(e.presentes))) ||
            !Number.isSafeInteger(e.em) || e.em < 0 || e.em > 8640000000000000 || typeof e.bloqueada !== "boolean") return false;
      }
      tarefas.add(m.id);
    }
    return true;
  }
  function ler(valor) {
    if (valor === null) return vazio();
    try {
      const plano = JSON.parse(valor);
      if (validar(plano)) return plano;
    } catch { /* nunca substituir um registro ilegível */ }
    return null;
  }
  const ultimo = m => m.eventos.at(-1);
  const entregue = m => ultimo(m).acao === "entregar";
  function pendencia(plano, m) {
    const anterior = m.depende && plano.tarefas.find(a => a.id === m.depende);
    return anterior && !entregue(anterior) ? anterior : null;
  }
  const bloqueada = (plano, m) => !entregue(m) && (ultimo(m).bloqueada || !!pendencia(plano, m));
  function fachada(plano, { id, nome, estilo, cor }) {
    const p = { id, nome, estilo, cor };
    const indice = plano.projetos.findIndex(a => a.id === id);
    if (indice < 0) plano.projetos.push(p);
    else plano.projetos[indice] = p;
  }
  // Opera sempre sobre cópia. O chamador só publica depois de gravar com sucesso.
  function mudar(original, op, em = Date.now()) {
    const plano = structuredClone(original);
    if (op.projeto) fachada(plano, op.projeto);
    if (op.acao !== "fachada") {
      const nova = op.acao === "criar";
      const m = nova ? { id: op.id, titulo: op.titulo, depende: op.depende || "", eventos: [] } : plano.tarefas.find(a => a.id === op.id);
      if (!m || (!nova && entregue(m))) throw new Error("Missão indisponível.");
      const antes = ultimo(m);
      const e = { em, acao: op.acao, projeto: op.projeto?.id ?? antes?.projeto,
        equipe: op.equipe ?? antes?.equipe ?? [], bloqueada: antes?.bloqueada ?? false };
      if (op.acao === "reunir") {
        // Participar de uma reunião não muda a responsabilidade pela entrega.
        e.presentes = e.equipe;
        e.equipe = antes.equipe;
      }
      if (op.acao === "entregar" && bloqueada(plano, m)) throw new Error("Resolva o bloqueio antes da entrega.");
      if (op.acao === "bloquear") e.bloqueada = true;
      if (op.acao === "liberar") e.bloqueada = false;
      if (nova) plano.tarefas.push(m);
      m.eventos.push(e);
    }
    if (!validar(plano)) throw new Error("Confira os campos e os limites do plano. Até 24 participantes por missão.");
    return plano;
  }
  function cidade(plano, fontes) {
    const lista = new Map(fontes.map(p => [p.id, p]));
    for (const p of plano.projetos) lista.set(p.id, { ...lista.get(p.id), ...p });
    const predios = [...lista.values()].map(p => ({ ...p, entregas: 0, ativas: 0, bloqueios: p.esperas || 0, equipe: new Set(p.membros) }));
    const porId = new Map(predios.map(p => [p.id, p]));
    for (const m of plano.tarefas) {
      const e = ultimo(m), p = porId.get(e.projeto);
      if (entregue(m)) p.entregas++;
      else {
        p.ativas++;
        if (bloqueada(plano, m)) p.bloqueios++;
        for (const id of e.equipe) p.equipe.add(id);
      }
    }
    return predios;
  }
  function rota(m, i) {
    const e = m?.eventos[i], de = m?.eventos[i - 1]?.projeto;
    return e?.acao === "transferir" && de && de !== e.projeto ? { de, para: e.projeto } : null;
  }
  return { cores, estilos, vazio, ler, mudar, ultimo, entregue, pendencia, bloqueada, cidade, rota };
})();
if (typeof module !== "undefined") module.exports = Missoes;
