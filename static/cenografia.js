// Escala nativa, tempo em segundos. Entre Ceu.janela e Clima.naJanela,
// depois de Mapa.desenharMesa no caso das telas.
"use strict";

window.Cenografia = (() => {
  function ret(c, cor, x, y, w = 1, h = 1) {
    c.fillStyle = cor;
    c.fillRect(x, y, w, h);
  }

  // A silhueta distante já vem de Ceu. Na frente, coberturas, antenas e
  // apartamentos em dois tons. Cada metade termina antes do caixilho.
  function vidro(c, j, noite, clima, t) {
    const { x, y, w, h, estilo } = j;
    const chuva = /^(garoa|chuva|tempestade)$/.test(clima);
    const margem = estilo === 4 ? 4 : 0;
    const meio = x + Math.floor(w / 2);
    const base = y + h;
    const topo = estilo === 3 ? y + Math.round(h * (0.3 + 0.35 * noite)) + 1 : y;
    const escuro = noite > 0.45;
    const fachada = escuro ? "#232644" : "#526688";
    const face = escuro ? "#383a5e" : "#8197b1";
    const vez = Math.floor(t * 3) % 6;
    for (let lado = 0; lado < 2; lado++) {
      const a = lado ? meio + 1 : x + margem;
      const b = lado ? x + w - (estilo === 3 ? 5 : margem) : meio;
      const baixo = Math.max(topo, y + Math.floor(h / 2) + 1);
      if (b - a < 5 || base - baixo < 4) continue;
      for (let u = a; u + 4 <= b; u += 6) {
        const k = (u * 13 + y * 7 + lado * 3) % 17;
        const largura = Math.min(6, b - u);
        const telhado = Math.max(baixo + 1, base - 3 - k % 6);
        ret(c, fachada, u, telhado, largura, base - telhado);
        ret(c, face, u, telhado, 1, base - telhado);
        ret(c, clima === "neve" ? "#edf5ff" : face, u + 1, telhado - 1, largura - 2);
        if (k % 3 === 0 && telhado >= baixo + 4) {
          ret(c, fachada, u + 2, telhado - 3, 1, 2);
          ret(c, escuro && vez < 2 ? "#ff9b80" : face, u + 2, telhado - 4);
        }
        for (let v = telhado + 1; v < base; v += 2) {
          if ((k + v) % 3) ret(c, escuro ? "#ffd486" : "#bad8e7", u + 2, v);
          if (largura > 4 && (k + v) % 4) ret(c, escuro ? "#eb9b63" : "#324865", u + 4, v);
        }
      }
      // Reflexo em escada, longe da persiana e do cordão.
      const alto = Math.min(5, y + Math.floor(h / 2) - topo - 2);
      for (let i = 0; i < alto; i++) {
        ret(c, "rgba(255,255,240,.28)", a + 2 + Math.floor((alto - i) / 2), topo + 2 + i, 2);
      }
      if (chuva) {
        const v = baixo + (vez + lado * 3) % (base - baixo - 1);
        ret(c, "#c6e5fa", b - 2, v, 1, 2);
        ret(c, "rgba(179,219,255,.32)", a, base - 1, b - a);
      } else if (clima === "neblina") {
        ret(c, "rgba(214,226,241,.45)", a, baixo, b - a, base - baixo);
      }
    }
  }

  function luz(c, j, s, inclinacao, noite, clima) {
    const { x, y, w, h } = j;
    const sol = clima === "limpo" && noite < 0.45;
    const molhado = /^(garoa|chuva|tempestade)$/.test(clima);
    const cor = sol ? "255,232,158" : "161,207,255";
    const intensidade = sol ? 0.18 : noite > 0.45 ? 0.09 : 0.07;
    // Rebaixo do peitoril e luz rebatida na parede.
    ret(c, "rgba(31,24,47,.23)", x, y + h + 3, w, 2);
    ret(c, "rgba(31,24,47,.11)", x + 1, y + h + 5, w - 2);
    const altura = s.chao - (y + h + 6);
    if (altura > 0) ret(c, `rgba(${cor},${intensidade})`, x + 2, y + h + 6, w - 4, altura);

    // Duas folhas projetadas no piso. Atravessam três faixas de luz,
    // com um vão para a travessa e listras quando há persiana.
    const largura = Math.floor((w - 4) / 2);
    const passo = j.estilo === 3 ? 2 : 3;
    const faixas = [intensidade, intensidade * 2 / 3, intensidade / 3];
    for (let i = 0; i < 12; i++) {
      if (i === 5 && j.estilo !== 1) continue;
      const u = x + 1 + Math.round(inclinacao * (i + 4) / 10);
      const v = s.chao + i * 3;
      if (v + passo > s.py + s.ph - 3) break;
      if (u < s.px + 2 || u + w > s.px + s.pw - 2) continue;
      const tinta = `rgba(${cor},${faixas[Math.floor(i / 4)]})`;
      ret(c, tinta, u, v, largura, passo);
      ret(c, tinta, u + largura + 2, v, largura, passo);
      // Filetes quebrados de luz da cidade, frios quando o vidro está molhado.
      if ((molhado || noite > 0.45) && i < 8 && i % 2 === 1) {
        const reflexo = molhado ? "rgba(193,228,255,.24)" : "rgba(255,200,124,.18)";
        ret(c, reflexo, u + 2 + i % 3, v, 3);
        ret(c, reflexo, u + largura + 4, v + 1, 4);
      }
    }
  }

  // Bordado baixo no corredor das mesas: chaves, amostras, gráfico ou kanban.
  const motivos = {
    dev:       ["..#...#..", ".#.....#.", "#...#...#", ".#.....#.", "..#...#.."],
    marketing: ["##.......", "##.##....", "...##.##.", "......##.", "........."],
    vendas:    ["......##.", "......##.", "...##.##.", "...##.##.", "##.##.##."],
    produto:   ["##.##.##.", "##.##.##.", "...##....", "##.##.##.", "##....##."],
  };

  function piso(c, s, inclinacao) {
    const mesas = s.mesas;
    if (!mesas?.length) return;
    const dx = Math.round(inclinacao / 3);
    for (const m of mesas) {
      // A sombra de contato fica com Mapa.desenharMesa.
      ret(c, "rgba(34,24,53,.09)", m.x - 14 + dx, m.topo + 13, 29, 8);
      ret(c, "rgba(34,24,53,.13)", m.x - 13, m.topo + 13, 26, 5);
      ret(c, "rgba(34,24,53,.08)", m.x - 11 + dx, m.topo + 21, 23, 1);
    }
    const motivo = motivos[window.Mapa?.funcaoDaSala?.(s)];
    if (!motivo) return;
    const x = mesas[0].x - 4, y = s.chao + 5;
    ret(c, "rgba(36,22,44,.18)", x - 10, y + 2, 7);
    ret(c, "rgba(36,22,44,.18)", x + 12, y + 2, 7);
    for (let v = 0; v < motivo.length; v++) {
      for (let u = 0; u < motivo[v].length; u++) {
        if (motivo[v][u] === "#") ret(c, "rgba(255,244,220,.48)", x + u, y + v);
      }
    }
  }

  function chao(c, P, mundo, ceu, t, clima) {
    const tempo = typeof clima?.tipo === "function" ? clima.tipo() : clima?.tipo || clima || "limpo";
    const noite = ceu.escuro;
    const inclinacao = Math.round(Math.max(-10, Math.min(10, (12 - (ceu.h ?? 12)) * 1.7)));
    const salas = [...P.salas, ...(P.baixo || [])];
    c.save();
    for (const j of P.janelas) {
      vidro(c, j, noite, tempo, t);
      const s = salas.find(s => j.x >= s.px && j.x + j.w <= s.px + s.pw && j.y >= s.py && j.y < s.chao);
      if (s) luz(c, j, s, inclinacao, noite, tempo);
    }
    for (const s of salas) piso(c, s, inclinacao);
    c.restore();
  }

  // O rótulo só classifica a tarefa. Nenhum texto, nome ou conteúdo da
  // conversa entra no canvas. Tarefa genérica recebe um pulso de atividade.
  function atividade(b) {
    const rotulo = b.trabalho.rotulo || "";
    if (/revis|review|audit|valid|teste|testando|verific|checando|diff/i.test(rotulo)) return "revisao";
    if (/pesquis|busca|procur|lendo|consulta|investig|search|research|an[aá]lis|analis/i.test(rotulo)) return "pesquisa";
    if (/c[oó]dig|implement|program|debug|corrig|refator|compil|code|build|editando/i.test(rotulo)) return "codigo";
    return "atividade";
  }

  function tela(c, x, y, modo, f, noite) {
    ret(c, noite ? "#10152e" : "#17233b", x, y, 6, 5);
    if (modo === "pesquisa") {
      const u = x + [0, 1, 2, 2, 1, 0][f];
      ret(c, "#87d6f5", u + 1, y, 2);
      ret(c, "#87d6f5", u, y + 1, 1, 2);
      ret(c, "#87d6f5", u + 3, y + 1, 1, 2);
      ret(c, "#87d6f5", u + 1, y + 3, 2);
      ret(c, "#fff4dc", u + 3, y + 4);
    } else if (modo === "revisao") {
      ret(c, "#ff92a0", x, y + 1, 2);
      ret(c, "#ff92a0", x + 3, y + 1, 3);
      ret(c, "#80edb7", x, y + 3, 2);
      ret(c, "#80edb7", x + 1, y + 2, 1, 3);
      ret(c, "#80edb7", x + 3, y + 3, 2);
      ret(c, "#fff4dc", x + f, y);
    } else if (modo === "codigo") {
      ret(c, "#bc9bfa", x, y, 2);
      ret(c, "#78c9ff", x + 3, y, 3);
      ret(c, "#91edb4", x + 1, y + 2, 4);
      ret(c, "#f9c878", x, y + 4, 1 + f % 4);
      if (f < 4) ret(c, "#fff4dc", x + 1 + f, y + 4);
    } else {
      for (let i = 0; i < 3; i++) {
        const h = [1, 2, 3, 4, 3, 2][(f + i * 2) % 6];
        ret(c, "#80edb7", x + 2 * i, y + 5 - h, 1, h);
      }
    }
  }

  function mesa(c, o, b, t, ceu) {
    if (!b?.trabalho || !["running", "still_running"].includes(b.trabalho.status)) return;
    if (b.destino?.tipo === "fora" || b.situacao === "fora" || b.situacao === "esp") return;
    if (b.lugar ? b.lugar.tipo !== "mesa" : b.situacao !== "trab") return;
    const m = o.mesa || o;
    if (b.lugar?.mesa && b.lugar.mesa !== m) return;
    const x = m.x, y = (m.topo ?? o.y) - 5, n = m.monitores || 2;
    const modo = atividade(b);
    const f = Math.floor(t * 5) % 6;
    c.save();
    tela(c, x - (n === 1 ? 13 : 14), y, modo, f, ceu.escuro > 0.45);
    if (n > 1) tela(c, x + 8, y, "atividade", (f + 2) % 6, ceu.escuro > 0.45);
    c.restore();
  }

  return { chao, mesa };
})();
