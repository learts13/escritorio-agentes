// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Sala em três planos. Só o diálogo visível anima, sem tocar o relógio do mapa.
"use strict";
window.SalaMesa = (() => {
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
  const fundo = document.createElement("canvas");
  fundo.width = 320;
  fundo.height = 60;
  const ret = (c) => (x, y, w, h, cor) => {
    c.fillStyle = cor;
    c.fillRect(x, y, w, h);
  };
  const p = ret(fundo.getContext("2d"));
  const noite = "#15152f",
    borda = "#292346";
  // Céu em faixas, lua, janelas distantes e silhuetas em duas profundidades.
  ["#29265c", "#47357b", "#64458c", "#935098", "#bd6596", "#f08e93", "#ffb187"].forEach((cor, i) =>
    p(0, i * 6, 320, 6, cor),
  );
  for (let i = 0; i < 43; i++) p((i * 83) % 320, (i * 13) % 21, 1, 1, i % 3 ? "#af94da" : "#fff0c7");
  for (let y = -5; y <= 5; y++) {
    const r = Math.round(Math.sqrt(27 - y * y));
    p(176 - r, 10 + y, 2 * r + 1, 1, "#ffefbc");
  }
  for (let i = 0; i < 13; i++) {
    const x = i * 27,
      y = 14 + ((i * 13) % 14);
    p(x, y, 17, 1, "#dc91bc");
    p(x + 5, y - 1, 7, 1, "#dc91bc");
  }
  for (let z = 0; z < 2; z++)
    for (let i = 0; i < 31; i++) {
      const x = i * 11 - z * 4,
        y = 18 + z * 8 + ((i * 37 + z * 4) % 12),
        cor = z ? "#282654" : "#594280";
      p(x, y, 12, 45 - y, cor);
      p(x + 2, y - 2, 5, 2, cor);
      if (i % 4 === 0) {
        p(x + 4, y - 6, 1, 5, cor);
        p(x + 4, y - 6, 1, 1, "#ff9394");
      }
      for (let j = 0; j < 3; j++)
        for (let k = y + 2; k < 41; k += 4)
          if ((k * 3 + i + j * 2) % 7 < 3) p(x + 1 + j * 3, k, 2, 2, (i + j) % 3 ? "#f6ad82" : "#ab93ee");
    }
  p(0, 41, 320, 19, noite);
  p(0, 41, 320, 2, "#805170");
  for (const x of [55, 96, 137, 184, 222, 263]) {
    p(x, 0, 4, 41, noite);
    p(x, 0, 1, 41, "#574571");
  }
  p(0, 0, 320, 2, noite);
  p(0, 2, 320, 1, "#786098");
  for (const x of [0, 266]) {
    p(x, 0, 54, 60, noite);
    for (let y = 0; y < 45; y += 15) {
      p(x + 3, y + 1, 48, 12, borda);
      for (let i = 0; i < 11; i++) {
        const h = 5 + ((i * 11 + y + x) % 8),
          a = x + 5 + i * 4;
        p(a, y + 13 - h, 3, h, ["#965371", "#496581", "#e59c67", "#72579f", "#3d978d"][(i + y / 5 + x) % 5]);
        p(a, y + 14 - h, 2, 1, "#efba97");
      }
      p(x, y + 13, 54, 2, "#754258");
    }
  }
  for (const x of [87, 233]) {
    p(x - 6, 39, 12, 7, "#924662");
    p(x - 7, 37, 14, 3, "#ec9965");
    p(x - 4, 40, 3, 5, "#ce6e57");
    for (let i = -2; i <= 2; i++)
      for (let j = 0; j < 9; j++) {
        const a = x + Math.round(i * j * 0.65),
          b = 36 - j * 2 + Math.abs(i) * 3;
        p(a - 2, b, 5, 3, "#194b58");
        p(a - 1, b, 3, 2, j > 5 ? "#66d5a2" : "#329b86");
      }
  }
  // Coluna de luz e reflexo calculados em degraus de intensidade.
  for (let y = 12; y < 45; y++)
    for (let x = 130; x < 190; x++) {
      const d = Math.abs(x - 160);
      if (d < 7 + (y - 12) * 0.6)
        p(
          x,
          y,
          1,
          1,
          ["#ffc15712", "#ffcd7226", "#ffda884d"][Math.max(0, 2 - Math.floor(Math.hypot(d, y - 12) / 10))],
        );
    }
  p(159, 0, 3, 8, noite);
  p(155, 6, 11, 4, noite);
  p(151, 9, 19, 4, noite);
  p(154, 9, 13, 2, "#cd7644");
  p(157, 7, 7, 2, "#f69d46");
  p(152, 11, 17, 2, "#ffcb57");
  p(155, 13, 11, 2, "#fff5bd");
  function desenhar(canvas, ativo, t) {
    const c = canvas.getContext("2d"),
      r = ret(c);
    c.imageSmoothingEnabled = false;
    c.drawImage(fundo, 0, 0);
    for (const [i, x] of [119, 201].entries()) {
      const falando = ativo === i;
      r(x - 16, 25, 32, 24, noite);
      r(x - 14, 23, 28, 22, i ? "#88434e" : "#514381");
      c.save();
      c.translate(x, 51);
      c.scale(2, 2);
      const quem = {
        nome: i ? "Bento" : "Lia",
        provedor: "Firmópolis",
      };
      Sprites.terminal(c, -6, 0, 0, !!i, i, t + i * 900, falando ? "acenar" : "parar", quem);
      c.restore();
      if (falando) {
        const a = i ? 175 : 131;
        r(a - 1, 4, 17, 10, noite);
        r(a, 3, 15, 12, noite);
        r(a, 5, 15, 8, "#fff3ce");
        r(a + (i ? 11 : 2), 13, 3, 3, "#fff3ce");
        for (let k = 0; k < 3; k++) r(a + 3 + k * 4, Math.floor(t / 240) % 3 === k ? 7 : 9, 2, 2, borda);
      }
    }
    // Tampo, cadernos, lápis e xícaras em primeiro plano.
    r(55, 44, 210, 16, noite);
    for (let j = 0; j < 4; j++) {
      r(58 - j * 2, 45 + j * 2, 204 + j * 4, 2, ["#ae5c4d", "#c47859", "#b36452", "#e39763"][j]);
      const raio = 28 + j * 5;
      r(160 - raio, 45 + j * 2, raio * 2, 2, j % 2 ? "#f5b46c" : "#dd905a");
    }
    r(53, 54, 214, 4, "#673448");
    r(53, 54, 214, 1, "#934854");
    for (const x of [125, 183]) {
      r(x, 46, 13, 5, "#663e56");
      r(x, 45, 13, 5, "#fff2c8");
      r(x + 2, 46, 9, 1, "#9884a1");
      r(x + 2, 48, 6, 1, "#9884a1");
    }
    for (const x of [100, 214]) {
      r(x - 1, 48, 10, 2, "#713847");
      r(x + 5, 43, 4, 4, "#ffda8f");
      r(x, 42, 6, 7, "#da6354");
      r(x, 42, 6, 1, "#fff4dc");
      r(x + 1, 43, 2, 5, "#ffad69");
      for (let j = 0; j < 3; j++)
        r(x + 2 + Math.round(Math.sin(t / 420 + j)), 39 - ((j * 3 + Math.floor(t / 380)) % 9), 2, 2, "#fff3dfab");
    }
    r(150, 47, 21, 4, "#8a4950");
    r(151, 46, 19, 4, "#58374b");
    r(152, 45, 17, 3, "#ffc450");
    r(155, 45, 10, 2, "#fff7b5");
  }
  function montar(canvas) {
    const dlg = canvas.closest("dialog");
    let timer,
      ativo = -1;
    function pintar() {
      clearTimeout(timer);
      if (!dlg.open || document.hidden || !canvas.getClientRects().length) return;
      desenhar(canvas, ativo, reduzido.matches ? 950 : performance.now());
      if (!reduzido.matches) timer = setTimeout(pintar, 160);
    }
    dlg.addEventListener("close", pintar);
    dlg.querySelector("details")?.addEventListener("toggle", pintar);
    window.addEventListener("resize", pintar);
    reduzido.addEventListener("change", pintar);
    document.addEventListener("visibilitychange", pintar);
    return (i) => {
      ativo = i;
      pintar();
    };
  }
  return { montar };
})();
