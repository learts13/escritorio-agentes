// Uma fila privada por visita. Só a aba que ganhou a reserva pode enviar à ponte local.
"use strict";
window.CidadeSync = (() => {
  const falhas = ["desligado", "invalido", "ocupado", "recusado", "ausente", "cota"];
  const novoId = () => crypto.randomUUID().replaceAll("-", "");
  const direta = () => !document.hidden && !window.Brincar?.demo && !naSimulacao() &&
    window.AcessoSessao?.ponteDireta() && window.Ponte?.situacao() === "ligada";
  const aguardar = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function resumo(vinculo) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(vinculo));
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  }
  function criar({ usuario, andar, vigente, aberto, receber, falha }) {
    let fim = false, leitura, gravando = false, rodando = false, dados, proxima = 0, indisponivel = false;
    const canais = new Set(), controle = new AbortController();
    const ativa = () => !fim && vigente();
    const pode = () => ativa() && dados?.executar === true && direta();
    function conferir() {
      if (!pode()) throw new Error("A ponte local está indisponível.");
    }
    async function api(rota, op) {
      const tempo = new AbortController(), cancelar = () => tempo.abort();
      const limite = setTimeout(cancelar, 12000);
      controle.signal.addEventListener("abort", cancelar);
      try {
        const r = await fetch(Andar.com("api/" + rota), {
          credentials: "same-origin", cache: "no-store", signal: tempo.signal,
          ...(op && { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usuario, andar, rev: dados.rev, op }) })
        });
        if (!r.ok) throw Object.assign(new Error("Falha na sincronização."), { status: r.status });
        const d = await r.json();
        if (!ativa() || (rota === "cidade" && (d.usuario !== usuario || d.andar !== andar ||
            !Number.isSafeInteger(d.rev) || !d.plano || !d.fila))) throw new Error("Sessão alterada.");
        return d;
      } finally {
        clearTimeout(limite);
        controle.signal.removeEventListener("abort", cancelar);
      }
    }
    function aplicar(d) {
      const mudou = indisponivel || d.rev !== dados?.rev || d.executar !== dados?.executar ||
        JSON.stringify(d.fila) !== JSON.stringify(dados?.fila);
      indisponivel = false;
      dados = d;
      if (mudou) receber(d);
    }
    async function atualizar() {
      if (!ativa() || gravando || leitura || document.hidden || !(aberto() || direta())) return;
      const vez = leitura = {};
      try {
        const d = await api("cidade");
        if (vez !== leitura) return;
        aplicar(d);
        executar();
      } catch {
        if (ativa() && vez === leitura) {
          indisponivel = true;
          falha("Sem sincronização. Edições pausadas até reconectar.", true);
        }
      } finally {
        if (vez === leitura) leitura = null;
      }
    }
    async function gravar(op) {
      // O resultado já existe no provedor. Serialize só a gravação, nunca repita o envio.
      while (op.acao === "resultado" && gravando) await gravando;
      if (!ativa() || !dados || gravando || (indisponivel && op.acao !== "resultado")) throw new Error("Aguarde a sincronização.");
      let concluir;
      gravando = new Promise(resolve => { concluir = resolve; });
      leitura = null;
      try {
        const d = await api("cidade", op);
        const ticket = d.ticket;
        delete d.ticket;
        aplicar(d);
        return ticket;
      } catch (erro) {
        if (ativa()) {
          if (!erro.status || erro.status >= 500) {
            indisponivel = true;
            falha("Gravação sem confirmação. Confira o plano após reconectar.", true);
          }
          setTimeout(atualizar, 0);
        }
        throw new Error(erro.status === 409 ? "O plano mudou em outro dispositivo. Confira a atualização e tente de novo." :
          erro.status === 403 ? "Sem permissão neste andar." : "Não foi possível confirmar a alteração. Confira o plano.");
      } finally {
        gravando = false; concluir();
      }
    }
    // Um canal exclusivo conserva os identificadores de destino e a conversa só nesta sessão.
    async function canal(usar) {
      conferir();
      const ws = Ponte.canalBots();
      if (!ws) throw new Error("Ligue a ponte local.");
      canais.add(ws);
      function esperar(enviar, id) {
        return new Promise((resolve, reject) => {
          const limite = setTimeout(() => terminar(), id ? 20000 : 6000);
          function terminar(d) {
            clearTimeout(limite);
            ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null;
            if (d) resolve(d); else reject(new Error("Sem resposta da ponte."));
          }
          ws.onclose = ws.onerror = () => terminar();
          if (!id) { ws.onopen = () => terminar(true); return; }
          ws.onmessage = ev => {
            if (typeof ev.data !== "string" || ev.data.length > 524288) return;
            let d;
            try { d = JSON.parse(ev.data); } catch { return; }
            if (d?.v === 1 && d.tipo === "bots_resultado" && d.id === id) terminar(d);
          };
          try { enviar(); } catch { terminar(); }
        });
      }
      async function pedir(tipo, acao = "", texto = "", id = novoId(), reserva) {
        conferir();
        if ((await api("ponte")).decidir !== true) throw new Error("Sem permissão para decidir pela ponte.");
        conferir();
        if (reserva) {
          const d = await api("cidade");
          const x = d.fila[reserva.id];
          if (!d.executar || x?.estado !== "enviando" || x.em !== reserva.em || x.vinculo !== reserva.vinculo ||
              Date.now() - reserva.inicio > 30000) throw new Error("Reserva vencida.");
          conferir();
        }
        if (ws.readyState !== 1) throw new Error("Ponte desconectada.");
        return esperar(() => ws.send(JSON.stringify({ v: 1, tipo, id, acao, texto })), id);
      }
      try {
        await esperar();
        const r = await pedir("bots_listar");
        if (r.estado !== "pronto" || !Array.isArray(r.destinos)) throw new Error("Confira os destinos e as cotas da ponte.");
        const destinos = r.destinos.slice(0, 24).filter(a => /^[a-zA-Z0-9]{16,64}$/.test(a?.id) &&
          /^[a-f0-9]{64}$/.test(a.vinculo) && typeof a.nome === "string" && ["MausBot", "OpenBot"].includes(a.provedor));
        conferir();
        if (!destinos.length) throw new Error("Configure um destino e atualize a ponte para automatizar.");
        return await usar(destinos, pedir);
      } finally {
        canais.delete(ws); ws.close();
      }
    }
    async function executar() {
      if (rodando || !pode() || indisponivel || Date.now() < proxima) return;
      const pendentes = dados.plano.tarefas.filter(m => dados.fila[m.id]?.estado === "agendada" &&
        !Missoes.entregue(m) && !Missoes.bloqueada(dados.plano, m));
      if (!pendentes.length) return;
      rodando = true;
      const origem = dados;
      try {
        await canal(async (destinos, pedir) => {
          const locais = await Promise.all(destinos.map(async a => ({ ...a, resumo: await resumo(a.vinculo) })));
          if (origem.rev !== dados.rev || !pode()) return;
          for (const m of pendentes) {
            const x = dados.fila[m.id];
            const alvo = locais.find(a => a.resumo === x.vinculo && a.nome === x.nome && a.provedor === x.provedor);
            if (!alvo) continue;
            const id = m.id, inicio = Date.now();
            const ticket = await gravar({ acao: "reservar", id, vinculo: alvo.vinculo });
            if (!/^[a-f0-9]{32}$/.test(ticket) || Date.now() - inicio > 15000) return;
            let estado = "incerto", resposta = "";
            try {
              let r = await pedir("bots_enviar", alvo.id, m.titulo, ticket,
                { id, inicio, em: dados.fila[id].em, vinculo: x.vinculo });
              if (falhas.includes(r.estado)) estado = r.estado;
              else if (x.provedor === "OpenBot" && ["duplicado", "recebido"].includes(r.estado)) estado = r.estado;
              else if (x.provedor === "MausBot") {
                for (let i = 0; i < 2 && r.estado === "working"; i++) {
                  estado = "working";
                  await aguardar(2200);
                  if (Date.now() - inicio > 48000) break;
                  r = await pedir("bots_consultar", alvo.id);
                }
                if (r.estado === "needs_approval") estado = r.estado;
                if (r.estado === "resposta" && typeof r.texto === "string") {
                  estado = "resposta"; resposta = Array.from(r.texto).slice(0, 4000).join("");
                }
              }
            } catch { /* Reserva consumida. Nunca reenviar por perda de conexão. */ }
            if (ativa()) await gravar({ acao: "resultado", id, ticket, estado, resposta });
            proxima = Date.now() + 1200;
            return;
          }
          proxima = Date.now() + 60000;
          falha("Destino não encontrado nesta ponte. Se ela reiniciou, cancele o agendamento e autorize de novo.");
        });
      } catch {
        proxima = Date.now() + 30000;
        if (ativa()) falha("Confira a ponte e o estado da missão. Envios sem confirmação não serão repetidos.");
      } finally { rodando = false; }
    }
    const timer = setInterval(atualizar, 5000);
    return {
      atualizar, pode, listar: () => canal(destinos => destinos),
      async salvar(op) {
        if (op.projeto) {
          const { id, nome, cor, estilo } = op.projeto;
          op = { ...op, projeto: { id, nome, cor, estilo } };
        }
        if (op.acao === "programar") conferir();
        await gravar(op);
        if (op.acao === "programar") proxima = 0;
        executar();
      },
      encerrar() {
        fim = true; clearInterval(timer); controle.abort();
        for (const ws of canais) ws.close();
      }
    };
  }
  return { criar, direta, falhas };
})();
