// Navegação do andar. A miniatura usa a mesma planta e o mesmo retângulo de câmera do mapa.
// O trilho e as setas dão acesso às salas mesmo quando não cabem como alvos de toque na planta.
"use strict";

const GuiaSalas = (() => {
  function projetar(ret, w, h) {
    const k = Math.min((w - 4) / ret.w, (h - 4) / ret.h);
    const dx = (w - ret.w * k) / 2 - ret.x * k, dy = (h - ret.h * k) / 2 - ret.y * k;
    return {
      x: v => Math.round(v * k + dx), y: v => Math.round(v * k + dy),
      mundo: (x, y) => ({ x: (x - dx) / k, y: (y - dy) / k }),
    };
  }

  function vizinha(salas, atual, passo) {
    const i = salas.indexOf(atual);
    return salas[((i < 0 && passo < 0 ? 0 : i) + passo + salas.length) % salas.length];
  }

  function montar(predio, { icone, ir, resumo, geral, localizar }) {
    const guia = document.getElementById("guia-salas"), trilho = document.getElementById("guia-trilho");
    const planta = document.getElementById("guia-planta"), cv = planta.querySelector("canvas");
    const salas = [...predio.salas, ...predio.baixo].sort((a, b) => a.py - b.py || a.px - b.px);
    const g = cv.getContext("2d"), { width: w, height: h } = cv;
    const p = projetar(predio.predioRet, w, h);
    const botoes = new Map();
    let atual = null, destaque = null, ultimoQuadro = "";
    function previa(s) { if (destaque !== s) { destaque = s; ultimoQuadro = ""; } }
    function escolher(s) { if (s) ir(s); }
    function rotular(s, item) {
      const acao = s === atual ? "Abrir resumo de " : "Focar ";
      item.botao.title = acao + s.nome;
      item.botao.setAttribute("aria-label", item.botao.title + ", " + item.estado.textContent + (item.espera ? ", com pendência" : ""));
    }
    // Encaixa um número inteiro de botões, sem recortar o ícone da primeira sala.
    let colunas = 1;
    function revelar() {
      const botao = botoes.get(atual)?.botao;
      if (!botao || !trilho.clientWidth) return;
      const inicio = botao.offsetLeft, fim = inicio + botao.offsetWidth;
      if (inicio >= trilho.scrollLeft - 1 && fim <= trilho.scrollLeft + trilho.clientWidth + 1) return;
      const i = Math.max(0, salas.indexOf(atual) - Math.floor(colunas / 2));
      trilho.scrollLeft = botoes.get(salas[i]).botao.offsetLeft;
    }
    function ajustar() {
      if (!trilho.clientWidth) return;
      colunas = Math.max(1, Math.min(salas.length, Math.floor((trilho.clientWidth + 4) / 140)));
      trilho.style.setProperty("--colunas", colunas);
      revelar();
    }
    function selecionar(s) {
      if (s === atual) return;
      atual = s;
      ultimoQuadro = "";
      for (const [sala, item] of botoes) {
        const { botao } = item;
        const ativa = sala === atual;
        botao.setAttribute("aria-current", String(ativa));
        rotular(sala, item);
      }
      revelar();
    }
    for (const s of salas) {
      const botao = document.createElement("button"), nome = document.createElement("strong"), estado = document.createElement("span");
      botao.type = "button";
      nome.textContent = s.nome;
      botao.append(icone(s), nome, estado);
      botao.title = "Focar " + s.nome;
      botao.onclick = () => s === atual ? resumo(s, botao) : escolher(s);
      botao.onpointerenter = ev => { if (ev.pointerType === "mouse") previa(s); };
      botao.onpointerleave = () => previa(null);
      botao.onfocus = () => previa(s);
      botao.onblur = () => previa(null);
      botoes.set(s, { botao, estado });
    }
    trilho.replaceChildren(...Array.from(botoes.values(), item => item.botao));
    trilho.scrollLeft = 0;
    document.getElementById("guia-anterior").onclick = () => escolher(vizinha(salas, atual, -1));
    document.getElementById("guia-proxima").onclick = () => escolher(vizinha(salas, atual, 1));
    const apontar = ev => {
      const r = cv.getBoundingClientRect();
      return localizar(p.mundo((ev.clientX - r.left) * w / r.width, (ev.clientY - r.top) * h / r.height));
    };
    planta.onpointermove = ev => {
      if (ev.pointerType !== "mouse") return;
      const s = apontar(ev);
      previa(s);
      planta.title = s ? "Focar " + s.nome : "Ver o andar inteiro";
    };
    planta.onpointerleave = () => previa(null);
    planta.onclick = ev => {
      const s = ev.detail ? apontar(ev) : null;
      if (s) escolher(s); else geral();
    };
    guia.hidden = !salas.length;
    ajustar();

    function ocupacao(s, texto, espera) {
      const item = botoes.get(s);
      if (!item || (item.estado.textContent === texto && item.espera === espera)) return;
      item.estado.textContent = texto;
      item.espera = espera;
      item.botao.classList.toggle("guia-pendente", espera);
      rotular(s, item);
      ultimoQuadro = "";
    }
    function pintar(v) {
      const x = Math.max(0, p.x(v.l)), y = Math.max(0, p.y(v.t));
      const fimX = Math.min(w, p.x(v.r)), fimY = Math.min(h, p.y(v.b));
      const chave = [x, y, fimX, fimY].join("/");
      if (chave === ultimoQuadro) return;
      ultimoQuadro = chave;
      g.fillStyle = "#101015"; g.fillRect(0, 0, w, h);
      for (const [s, item] of botoes) {
        const a = p.x(s.px), b = p.y(s.py), l = Math.max(2, p.x(s.px + s.pw) - a - 1), alt = Math.max(2, p.y(s.py + s.ph) - b - 1);
        const acesa = s === (destaque || atual);
        const cor = Mapa.temIdentidade(s) ? Mapa.corDaIdentidade(s) : Mapa.corDaSala(s);
        g.fillStyle = Mapa.clarear(cor, acesa ? 0.34 : -0.24);
        g.fillRect(a, b, l, alt);
        g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(a, b, l, 1);
        if (acesa) {
          g.fillStyle = "#fff4dc";
          g.fillRect(a, b + alt - 1, l, 1);
        }
        g.fillStyle = "rgba(16,16,21,.6)";
        for (const m of s.mesas || []) g.fillRect(p.x(m.x) - 1, p.y(m.topo), 3, 1);
        if (item.espera && l >= 6 && alt >= 7) {
          g.fillStyle = "#14141a"; g.fillRect(a + l - 6, b + 1, 5, 6);
          g.fillStyle = "#ffca61"; g.fillRect(a + l - 4, b + 2, 1, 2); g.fillRect(a + l - 4, b + 5, 1, 1);
        }
      }
      g.strokeStyle = "#fff4dc"; g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, Math.max(1, fimX - x - 1), Math.max(1, fimY - y - 1));
    }
    return { selecionar, ocupacao, pintar, ajustar };
  }
  return { montar, projetar, vizinha };
})();
