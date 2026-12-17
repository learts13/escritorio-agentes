// Corte frontal da sala privada. Os lugares são do plano, nunca alteram coordenadas da planta compartilhada.
"use strict";
const SalaProjeto = (() => {
  function desenhar(c, w, h, p, pessoas, ceu, t, evento, reunir) {
    const areas = [], centro = Math.floor(w / 2), chao = h - 84, f = Math.floor(t / 200);
    const tinta = "#201d34", luz = "#ffefc5", madeira = "#a45c42", metal = "#555477";
    const alerta = evento ? evento.bloqueada : p.bloqueios > 0;
    const reuniao = reunir || alerta || evento?.acao === "reunir";
    const cor = alerta ? "#ffa14f" : p.cor;
    const r = (x, y, a, b, tom) => { c.fillStyle = tom; c.fillRect(Math.floor(x), Math.floor(y), a, b); };
    const janela = x => {
      r(x - 3, 12, 44, 43, tinta); r(x, 15, 38, 37, ceu.cima);
      r(x, 33, 38, 19, ceu.baixo);
      for (let i = 0; i < 6; i++) {
        const k = 5 + (i * 13 + x) % 17;
        r(x + i * 6, 52 - k, 7, k, "#45466b");
        for (let j = 4; j < k; j += 4) r(x + 2 + i * 6, 51 - j, 2, 2, ceu.escuro > 0.4 ? "#ffc76b" : "#818bb1");
      }
      for (let i = 0; i < 25; i++) r(x + 28 - i, 16 + i, 3, 1, "#ffffff31");
      r(x + 18, 15, 2, 37, tinta); r(x, 29, 38, 2, tinta);
      r(x - 5, 54, 48, 3, madeira); r(x - 5, 54, 48, 1, "#efaf70");
      for (let y = 0; y < h - chao; y++) r(x + (ceu.h > 12 ? -1 : 1) * Math.floor(y * 0.55), chao + y, 39, 1, ceu.escuro > 0.5 ? "#bcc2ff0d" : "#ffe98926");
    };
    function planta(x, y, alta) {
      r(x - 9, y, 20, 2, "#16142888"); r(x - 6, y - 10, 13, 11, tinta);
      r(x - 5, y - 8, 10, 8, "#c06145"); r(x - 7, y - 10, 15, 3, "#f2995d");
      for (let i = -2; i <= 2; i++) {
        const dx = i * 3, altura = (alta ? 22 : 11) - Math.abs(dx) + (i % 2) * 3;
        const v = Math.round(Math.sin(f / 3 + x + i));
        r(x + dx, y - 10 - altura, 2, altura, "#205249");
        r(x + dx - 3 + v, y - 14 - altura, 7, 8, "#267757");
        r(x + dx - 2 + v, y - 15 - altura, 5, 4, "#73bd56");
        r(x + dx - 2 + v, y - 15 - altura, 3, 1, "#d4ed88");
      }
    }
    r(0, 0, w, h, tinta);
    r(0, 5, w, chao - 10, p.estilo === "jardim" ? "#406557" : p.estilo === "torre" ? "#424568" : "#754b49");
    for (let x = 0; x < w; x += 16) r(x, 7, 1, chao - 12, "#16172535");
    r(0, 6, w, 2, p.cor);
    for (let y = chao; y < h; y += 8) {
      const i = (y - chao) / 8;
      r(0, y, w, 8, i % 2 ? "#986348" : "#88533e");
      r(0, y, w, 1, "#583743");
      for (let x = i % 2 * 24; x < w; x += 48) {
        r(x, y, 1, 8, "#533343"); r(x + 5, y + 2, 26, 1, "#f9be782e");
      }
    }
    for (let x = 14; x < centro - 66; x += 60) { janela(x); janela(w - x - 38); }
    const painel = Math.min(116, w - 46), esq = centro - Math.floor(painel / 2);
    r(esq, 14, painel, 39, tinta); r(esq + 2, 16, painel - 4, 35, "#183144");
    r(esq + 4, 18, painel - 8, 1, cor);
    c.textAlign = "center"; c.textBaseline = "top"; c.font = "9px Pixeloid, monospace";
    c.fillStyle = luz; c.fillText(evento ? "REPLAY" : alerta ? "EMERGÊNCIA" : reunir ? "REUNIÃO" : p.nome, centro, 23, painel - 12);
    for (let i = 0; i < 5; i++) {
      const x = centro - 34 + i * 15;
      r(x, 40, 14, 1, metal);
      r(x, 37, 8, 7, i === f % 5 ? luz : cor); r(x + 1, 38, 6, 1, "#ffffff66");
    }
    if (p.estilo === "jardim") {
      for (let x = 18; x < w; x += 38) planta(x, chao + 12, x % 3 === 0);
    } else if (p.estilo === "oficina") {
      for (const x of [3, w - 29]) {
        r(x, chao - 30, 26, 38, tinta); r(x + 2, chao - 28, 22, 18, madeira);
        for (let i = 0; i < 3; i++) {
          r(x + 5 + i * 6, chao - 25, 2, 12, luz); r(x + 4 + i * 6, chao - 19, 4, 7, cor);
        }
        for (let i = 0; i < 3; i++) { r(x + 2, chao - 8 + i * 5, 22, 4, p.cor); r(x + 9, chao - 8 + i * 5, 8, 1, luz); }
      }
    } else {
      for (const x of [4, w - 24]) {
        r(x, chao - 42, 20, 51, tinta);
        for (let i = 0; i < 8; i++) {
          r(x + 2, chao - 40 + i * 6, 16, 5, metal);
          r(x + 3, chao - 39 + i * 6, 2, 2, (i + f) % 5 ? "#66e6bf" : "#ffa14f");
          r(x + 8, chao - 39 + i * 6, 9, 2, tinta);
        }
      }
    }
    if (w > 240) { planta(43, h - 10, true); planta(w - 44, h - 10, true); }
    const lugares = Math.min(12, Math.floor((w - 36) / 25));
    const grupo = pessoas.slice(0, lugares * 2);
    const colunas = Math.min(lugares, Math.max(3, grupo.length));
    const mesa = Math.min(w - 26, colunas * 29 + 8), x0 = centro - Math.floor(mesa / 2);
    r(x0 - 4, h - 53, mesa + 8, 43, "#19163358");
    r(x0, h - 50, mesa, 37, p.cor); r(x0 + 2, h - 48, mesa - 4, 33, "#333452");
    function fila(gente, y) {
      gente.forEach((a, i) => {
        const x = centro + Math.round((i - (gente.length - 1) / 2) * 26);
        const turno = reuniao && (Math.floor(f / 9) % grupo.length) === grupo.indexOf(a);
        const pose = evento?.acao === "entregar" ? "comemorando" : turno ? "acenando" :
          reuniao ? "sentado" : a.situacao === "esp" ? "esperando" : a.situacao === "trab" ? "digitando" : "cafe";
        const quem = a.terminal;
        if (quem) Sprites.terminal(c, x - 6, y, 0, x > centro, Avatar.semente(quem.id), t, turno ? "acenar" : "ficar", quem);
        else Avatar.boneco(c, { x, y, ap: a.ap, pose, olha: reuniao ? x < centro ? "dir" : "esq" : "baixo", semente: i }, t, 1);
        if (a.situacao === "esp" && !evento && !turno) {
          r(x - 4, y - 31, 9, 10, tinta); r(x - 3, y - 30, 7, 8, "#ffca57");
          r(x - 1, y - 29, 2, 4, tinta); r(x - 1, y - 24, 2, 1, tinta);
        }
        if (turno) {
          r(x - 6, y - 31, 13, 7, tinta); r(x - 5, y - 30, 11, 5, luz); r(x - 2, y - 25, 3, 2, luz);
          for (let j = 0; j < 3; j++) r(x - 3 + 3 * j, y - 28 - (t && j === f % 3 ? 1 : 0), 1, 1, tinta);
        }
        areas.push({ id: a.id, x: x - 12, y: y - 23, w: 24, h: 24 });
      });
    }
    fila(grupo.slice(0, lugares), h - 53);
    r(x0, h - 54, mesa, 23, tinta); r(x0 + 2, h - 52, mesa - 4, 13, "#d58954");
    r(x0 + 2, h - 52, mesa - 4, 2, "#ffcd85"); r(x0 + 2, h - 38, mesa - 4, 5, madeira);
    for (let i = 0; i < colunas; i++) {
      const x = centro + Math.round((i - (colunas - 1) / 2) * 26);
      if (reuniao) {
        r(x - 7, h - 49, 11, 7, luz); r(x - 5, h - 48, 7, 1, metal); r(x - 5, h - 46, 4, 1, metal);
        r(x + 6, h - 51, 5, 6, cor); r(x + 7, h - 51, 3, 1, madeira);
      } else {
        r(x - 9, h - 56, 18, 12, tinta); r(x - 7, h - 55, 14, 9, "#24425a");
        for (let j = 0; j < 3; j++) r(x - 6, h - 54 + 3 * j, 3 + (j + f + i) % 9, 1, i < grupo.length ? "#7adaba" : metal);
        r(x - 10, h - 44, 20, 2, "#9e9db1");
      }
    }
    // Gavetas e pés de metal. A frente da mesa ganha nichos conforme o número de assentos.
    for (const x of [x0 + 4, x0 + mesa - 18]) {
      r(x, h - 31, 14, 16, tinta); r(x + 1, h - 31, 12, 13, madeira);
      for (const y of [h - 30, h - 24]) { r(x + 2, y, 10, 5, "#c77c4f"); r(x + 5, y, 4, 1, luz); }
    }
    for (let i = 0; i < Math.min(p.entregas, 5); i++) {
      const x = centro - 18 + i * 8;
      r(x, h - 25, 5, 4, "#fabc51"); r(x + 1, h - 26, 3, 6, "#ffdb75");
    }
    fila(grupo.slice(lugares), h - 7);
    if (pessoas.length > grupo.length) { c.fillStyle = luz; c.fillText("+" + (pessoas.length - grupo.length), w - 11, h - 13); }
    return areas;
  }
  return { desenhar };
})();
