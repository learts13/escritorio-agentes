// A avenida do Firmópolis. Coordenadas em pixels lógicos, relógio em ms.
// Toda a cena deriva da página e do quadro, inclusive depois de voltar de outra página.
"use strict";
window.Distrito = (() => {
  const tinta = "#1b1930", creme = "#fff4dc", ouro = "#f5b83d";
  const piso = Math.floor;
  const limitar = n => Math.max(0, Math.min(1, n));
  const ciclo = (n, total) => ((n % total) + total) % total;

  function semente(id) {
    let n = 17;
    for (const c of String(id)) n = (Math.imul(n, 31) + c.codePointAt(0)) >>> 0;
    return n;
  }

  function misturar(a, b, peso) {
    const de = parseInt(a.slice(1), 16), para = parseInt(b.slice(1), 16);
    let rgb = 0;
    for (const i of [16, 8, 0]) {
      const canal = n => (n >> i) & 255;
      rgb = rgb * 256 + Math.round(canal(de) * (1 - peso) + canal(para) * peso);
    }
    return "#" + rgb.toString(16).padStart(6, "0");
  }

  function identidade(cor) {
    if (/^#[\da-f]{3}$/i.test(cor)) return cor.replace(/[\da-f]/gi, c => c + c);
    return /^#[\da-f]{6}$/i.test(cor) ? cor : "#5cc4ea";
  }

  function desenhar(ctx, largura, altura, dados, t = 0) {
    const { predios = [], rotas = [], ceu = {}, clima = "limpo" } = dados;
    const quadro = piso(t / 80);
    const hora = ceu.h ?? 12, noite = limitar(ceu.escuro ?? 0);
    const chuva = ["garoa", "chuva", "tempestade"].includes(clima), neve = clima === "neve";
    const fechado = chuva || neve || clima === "nublado" || clima === "neblina";
    const entardecer = limitar(1 - Math.min(Math.abs(hora - 6), Math.abs(hora - 18)) / 2.5);
    const base = altura - 39, rua = base + 12;
    const luz = (dia, escuro) => misturar(dia, escuro, noite);
    const sombra = luz("#544366", "#16162e"), neveCor = luz("#fffdf2", "#c4dbff");
    const verde = [luz("#215161", "#132442"), luz("#29816d", "#205062"),
      luz("#63b857", "#28756d"), luz("#b5dc59", "#58a779")];
    const vento = fase => [0, 1, 1, 0, -1, 0][(piso(quadro / 3) + fase) % 6];

    function pixel(x, y, w, h, cor) {
      ctx.fillStyle = cor;
      ctx.fillRect(x, y, w, h);
    }
    function disco(x, y, raio, cor) {
      for (let i = -raio; i <= raio; i++) {
        const r = Math.round(Math.sqrt(raio * raio - i * i));
        pixel(x - r, y + i, 2 * r + 1, 1, cor);
      }
    }
    function brilho(x, y, r) {
      disco(x, y, r, "#ffb34416");
      disco(x, y, piso(r * 2 / 3), "#ffbb4c30");
      disco(x, y, piso(r / 3), "#ffe89a57");
    }

    function horizonte() {
      // Faixas de luz sobre a baía, com o sol entre dois lotes sempre que possível.
      const faixa = predios.length || 1;
      const solX = piso(largura * (faixa > 1 ? 1 / faixa : 0.17));
      const solY = 16 + piso(entardecer * 16);
      const cores = ["#498bd1", "#5eb4e3", "#86d6ec", "#b3eaec", "#ffe5b5"];
      const por = ["#6754ae", "#ae65b6", "#f48799", "#ffb480", "#ffe080"];
      const noiteCeu = ["#101435", "#191e4a", "#322e65", "#644578", "#af6283"];
      const ceus = cores.map((cor, i) => luz(fechado ? misturar(cor, "#8c89a3", 0.65)
        : misturar(cor, por[i], entardecer), noiteCeu[i]));
      for (let i = 0; i < ceus.length; i++) {
        const y = [0, 14, 26, 39, 51][i];
        pixel(0, y, largura, base - y, ceus[i]);
        if (i) for (let x = 0; x < largura; x += 33) pixel(x + i * 3, y - 1, 6 + x % 13, 1, ceus[i]);
      }
      if (!fechado) {
        if (noite > 0.55) {
          for (let i = 0; i < largura / 6; i++) {
            const x = (i * 113 + 21) % largura, y = (i * i * 7 + i * 3 + 5) % 49;
            pixel(x, y, 1, 1, (piso(quadro / 7) + i) % 6 ? "#a3b6df" : creme);
          }
        }
        brilho(solX, solY, 15);
        disco(solX, solY, 8, noite > 0.55 ? "#f4f2ff" : "#fff7be");
        if (noite > 0.55) {
          pixel(solX - 4, solY - 4, 3, 2, "#d7dcff");
          pixel(solX - 2, solY - 2, 2, 2, "#d7dcff");
          pixel(solX + 2, solY + 3, 3, 2, "#d7dcff");
        }
      }
      const claro = luz(fechado ? "#c5cbdb" : "#ffefd4", "#3c3c70");
      const nuvem = luz(fechado ? "#8e98b7" : "#f6c7b4", "#2c2e5f");
      for (let i = 0; i <= largura / 83; i++) {
        const x = ciclo(i * 97 + piso(quadro / 5) + 17, largura + 80) - 60, y = 11 + (i * 17) % 32;
        pixel(x - 7, y + 4, 66, 2, nuvem);
        pixel(x, y, 47, 5, claro);
        pixel(x + 6, y - 3, 32, 4, claro);
        pixel(x + 13, y - 7, 16, 6, claro);
        pixel(x + 16, y - 9, 10, 3, claro);
        pixel(x + 27, y - 4, 5, 4, nuvem);
        pixel(x + 31, y - 1, 7, 3, nuvem);
        pixel(x + 17, y + 2, 29, 2, nuvem);
        pixel(x + 51, y + 1, 15, 1, claro);
      }
      if (!fechado && noite < 0.6) {
        for (let i = 0; i < 3; i++) {
          const x = ciclo(largura - piso(quadro / 2) - i * 9 - 28, largura);
          const y = 14 + (i === 1 ? 4 : 0), a = vento(i);
          pixel(x, y, 2, 1, sombra);
          pixel(x - 2, y - a, 2, 1, sombra);
          pixel(x + 2, y - a, 2, 1, sombra);
        }
      }

      // Dois planos de prédios distantes. Em primeiro plano, o reflexo no canal e o gradil.
      const cais = base - 18;
      for (let plano = 0; plano < 2; plano++) {
        const cor = plano ? luz("#637caa", "#202448") : luz("#939cc0", "#393765");
        const lado = plano ? luz("#506293", "#161c3d") : luz("#818bb4", "#2e2c56");
        const janela = luz("#b8c6cf", "#efad79");
        for (let x = -5, i = plano * 47; x < largura; i++) {
          const n = semente(i * 737 + 56) % 131, w = 9 + n % 14;
          const y = cais - 9 - (plano ? n % 27 : 12 + n % 39);
          pixel(x, y, w, cais - y, cor);
          pixel(x + w - 4, y, 4, cais - y, lado);
          if (n % 3) pixel(x + 2, y - 3, w - 6, 3, cor);
          if (n % 5 === 1) {
            pixel(x + 3, y - 6, w - 6, 6, cor);
            pixel(x + 4, y - 8, w - 8, 3, cor);
          }
          if (n % 4 === 0) {
            pixel(x + 4, y - 13, 1, 11, cor);
            pixel(x + 4, y - 13, 1, 1, "#ff7371");
          }
          if (plano) {
            for (let j = 0; j < 5; j++) {
              if (y + j * 5 < cais - 4) {
                const faixa = n % 4 === 0;
                pixel(x + 2 + (faixa ? 0 : j * 7 % (w - 6)), y + j * 5 + 2, faixa ? w - 7 : 2, 2, janela);
              }
            }
          }
          x += w + n % 3;
        }
      }
      // Ponte suspensa vista por trás das fachadas.
      const ponte = luz("#475480", "#161932");
      for (let x = 0; x < largura; x += 4) {
        const distancia = ciclo(x, 156) - 78;
        const y = cais - 10 - Math.round(22 * (distancia / 78) ** 2);
        pixel(x, y, 4, 2, ponte);
        if (x % 12 === 0) pixel(x, y, 1, cais - y - 5, ponte);
        if (x % 156 === 0) {
          pixel(x - 2, cais - 37, 7, 37, ponte);
          pixel(x - 1, cais - 36, 2, 35, sombra);
          pixel(x, cais - 38, 2, 1, "#fe847b");
        }
      }
      pixel(0, cais - 5, largura, 3, ponte);
      if (clima === "neblina") pixel(0, 0, largura, cais, "#d0d7e052");
      pixel(0, cais, largura, 18, luz("#65b8c8", "#344678"));
      for (let i = 0; i < largura / 3; i++) {
        pixel((i * 53 + piso(quadro / 5)) % largura, cais + i * 7 % 16, 2 + i % 9, 1,
          i % 4 ? "#efeafa44" : "#203a6244");
      }
      pixel(0, base - 10, largura, 2, sombra);
      pixel(0, base - 10, largura, 1, luz("#ffe5bc", "#9382a1"));
      for (let x = 0; x < largura; x += 8) pixel(x, base - 8, 1, 8, sombra);
    }

    function pavimento() {
      pixel(0, base, largura, 12, luz("#c7a5a0", "#575273"));
      for (let x = -6; x < largura; x += 16) {
        pixel(x, base, 1, 5, sombra);
        pixel(x + 8, base + 6, 1, 4, sombra);
      }
      pixel(0, base + 5, largura, 1, "#32234444");
      pixel(0, rua - 3, largura, 3, sombra);
      pixel(0, rua - 3, largura, 1, neve ? neveCor : luz("#ffe1be", "#9985a6"));
      pixel(0, rua, largura, altura - rua, luz(chuva ? "#505679" : "#605b73", "#242541"));
      pixel(0, rua, largura, 2, "#100e264d");
      for (let x = 1; x < largura; x += 25) pixel(x, rua + 11, 12, 1, luz("#f3cd90", "#b78574"));
      for (let i = 0; i < largura / 4; i++) {
        pixel((i * 71) % largura, rua + 2 + (i * i * 13 + i) % 23, 2 + i % 7, 1,
          i % 3 ? "#17112c36" : "#cabee629");
      }
      pixel(0, altura - 2, largura, 2, sombra);
      pixel(0, altura - 2, largura, 1, neve ? neveCor : luz("#f0bc97", "#78668b"));
    }

    // Massas de folhas em três alturas, com pontas ao vento e neve só na face superior.
    function folhagem(x, y, r, fase, flor) {
      const topo = neve ? neveCor : verde[3];
      const dx = vento(fase);
      pixel(x - r, y - 3, r * 2, 5, verde[0]);
      pixel(x - r + 2, y - 5, r * 2 - 4, 8, verde[1]);
      pixel(x - r + 1, y - 3, r, 3, verde[2]);
      pixel(x - 3 + dx, y - 7, r, 6, verde[2]);
      pixel(x - 2 + dx, y - 8, r - 2, 2, topo);
      pixel(x - r + dx, y - 4, 3, 2, topo);
      pixel(x + r - 3, y, 3, 2, verde[0]);
      pixel(x - 1, y - 2, 2, 1, flor || verde[3]);
      if (flor) pixel(x + 3, y - 5, 2, 2, flor);
    }

    function arvore(x, y, fase) {
      pixel(x - 6, y, 16, 2, "#21163777");
      pixel(x - 2, y - 17, 4, 18, tinta);
      pixel(x - 1, y - 14, 1, 14, "#a8664f");
      pixel(x - 4, y - 13, 3, 3, sombra);
      folhagem(x + 4, y - 17, 7, fase);
      folhagem(x - 5, y - 16, 6, fase + 1);
      folhagem(x + vento(fase), y - 23, 7, fase);
      folhagem(x - 4, y - 2, 5, fase, "#ff8996");
    }

    function poste(x) {
      const y = base - 27;
      pixel(x - 2, base + 4, 7, 2, "#21163788");
      pixel(x, y, 2, 32, tinta);
      pixel(x - 1, y + 27, 4, 5, tinta);
      pixel(x - 3, y, 8, 6, tinta);
      pixel(x - 1, y - 2, 4, 2, tinta);
      pixel(x - 2, y + 1, 6, 4, noite > 0.3 ? "#ffcc69" : "#e2cede");
      pixel(x - 1, y + 1, 3, 3, creme);
      if (noite > 0.3 || fechado) {
        brilho(x, y + 3, 10);
        pixel(x - 9, base + 3, 20, 3, "#ffcb6424");
        for (let i = 0; i < 6; i++) pixel(x - 2 - i % 3, rua + i * 4, 5 + i % 4, 1, "#ffc85c50");
      }
    }

    function placa(x, y, w, nome, cor, atual) {
      pixel(x - 1, y - 1, w + 2, 14, tinta);
      pixel(x, y, w, 12, atual ? ouro : cor);
      pixel(x, y, w, 1, atual ? creme : "#ffffff66");
      pixel(x + 1, y + 1, w - 2, 10, "#19172a");
      for (const lado of [x + 2, x + w - 4]) pixel(lado, y + 5, 2, 2, atual ? ouro : cor);
      const letras = Array.from(String(nome).trim().toUpperCase()).slice(0, 28);
      let texto = letras.join("");
      while (letras.length && ctx.measureText(texto).width > w - 11) {
        letras.pop();
        texto = letras.join("") + "…";
      }
      const meio = x + piso(w / 2);
      ctx.fillStyle = "#120e16";
      ctx.fillText(texto, meio - 1, y + 8);
      ctx.fillText(texto, meio + 1, y + 8);
      ctx.fillText(texto, meio, y + 7);
      ctx.fillText(texto, meio, y + 9);
      ctx.fillStyle = atual ? "#ffda70" : creme;
      ctx.fillText(texto, meio, y + 8);
    }

    function edificio(p, i) {
      const n = semente(p.id), cor = identidade(p.cor), atual = p.id === dados.atual;
      const torre = p.estilo === "torre", jardim = p.estilo === "jardim";
      const oficina = !torre && !jardim;
      const lote = largura / predios.length;
      const centro = piso(lote * (i + 0.5));
      const w = Math.min(torre ? 84 : 100, piso(lote * 0.76) - 4) & ~1;
      const x = centro - w / 2 - 3, direita = x + w, porta = x + w / 2;
      const terreo = base - 29;
      // A primeira entrega já muda a silhueta. O limite reserva o espaço da cobertura e da seta.
      const ganhos = [1, 5, 15, 40].filter(marco => p.entregas >= marco).length;
      const andares = Math.min(piso((terreo - 23) / 13), (torre ? 2 : 1) + ganhos);
      const y = terreo - 13 * andares;
      const material = oficina ? ["#dc7655", "#d99064", "#bb5a49"]
        : jardim ? ["#ffdb9d", "#ebe4c0", "#ffc479"] : ["#6485a7", "#4c719e", "#6c87a0"];
      const parede = misturar(material[n % 3], cor, 0.28);
      const face = luz(parede, misturar(parede, "#292450", 0.58));
      const borda = misturar(face, tinta, 0.52);
      const claro = luz(misturar(parede, creme, 0.56), misturar(face, "#a7b5f9", 0.35));
      const esmalte = misturar(cor, "#fff4dc", 0.15);
      const vidro = luz("#365877", "#212341"), reflexo = luz("#85cde4", "#5b649e");
      const acesa = k => ((n + k * 7 + piso(hora)) % 11) < (p.ativas > 0 || p.trabalhos > 0 ? 5 : 1) + noite * 3;

      // Lateral em fuga, com frisos acompanhando os andares.
      for (let j = 0; j < 4; j++) {
        const lado = direita + j * 2;
        pixel(lado, y - j - 1, 2, base - y + 1, j === 3 ? tinta : borda);
        for (let a = 0; a <= andares; a++) pixel(lado, y + a * 13 - j, 2, 2, tinta);
        pixel(lado, y - j - 2, 2, 1, claro);
        pixel(x + j * 2, y - j - 2, w, 1, claro);
      }
      pixel(x - 1, y - 1, w + 2, base - y + 2, tinta);
      pixel(x, y, w, base - y, face);
      pixel(x, y, 2, base - y, claro);
      pixel(direita - 3, y, 3, base - y, borda);
      pixel(x - 2, base, w + 13, 2, "#1a163669");
      pixel(x + 3, base + 2, w + 11, 1, "#1a163634");

      // O mesmo lote conserva seus detalhes mesmo quando muda de página.
      if (oficina) {
        const ch = n % 2 ? x + 5 : direita - 10;
        if (n % 2) {
          // Caixa-d'água sobre cavaletes de aço.
          pixel(ch, y - 11, 2, 8, tinta);
          pixel(ch + 9, y - 11, 2, 8, tinta);
          pixel(ch - 2, y - 19, 15, 10, tinta);
          pixel(ch - 1, y - 18, 13, 8, borda);
          pixel(ch, y - 18, 4, 8, face);
          pixel(ch + 2, y - 21, 7, 2, tinta);
          pixel(ch, y - 20, 11, 1, claro);
          for (const dy of [12, 16]) pixel(ch - 1, y - dy, 13, 1, claro);
        } else {
          pixel(ch, y - 16, 6, 15, tinta);
          pixel(ch + 1, y - 15, 3, 13, face);
          pixel(ch - 1, y - 16, 8, 2, borda);
          pixel(ch + 1, y - 12, 4, 3, claro);
          for (let k = 0; k < 3; k++) {
            const d = (piso(quadro / 3) + k * 4) % 12;
            pixel(ch + 1 + piso(d / 2), y - 18 - d, 3 + piso(d / 3), 2, "#eee4df8c");
          }
        }
        const telhas = piso(w / 16);
        for (let j = 0; j < telhas; j++) {
          const inicio = x + piso(w * j / telhas);
          const fim = x + piso(w * (j + 1) / telhas);
          for (let k = 0; k < 5; k++) {
            const esquerda = inicio + 3 * k;
            pixel(esquerda, y - 4 - k, fim - esquerda, 2, tinta);
            pixel(esquerda + 1, y - 3 - k, fim - esquerda - 2, k + 1, k % 2 ? reflexo : vidro);
          }
        }
      } else if (torre) {
        const antena = n % 2 ? x + 10 : direita - 10;
        pixel(antena, y - 20, 2, 17, tinta);
        pixel(antena - 1, y - 20, 4, 2, quadro % 12 < 6 ? "#fc656a" : "#b6395a");
        pixel(x + 6, y - 9, w - 12, 8, tinta);
        pixel(x + 7, y - 8, w - 14, 5, borda);
        pixel(x + 8, y - 7, w - 16, 1, esmalte);
        for (let j = x + 9; j < direita - 11; j += 4) pixel(j, y - 5, 2, 2, vidro);
        if (n % 3) {
          pixel(antena - 4, y - 14, 10, 10, tinta);
          pixel(antena - 3, y - 13, 8, 9, face);
          pixel(antena - 2, y - 12, 2, 8, claro);
          pixel(antena + 2, y - 12, 1, 8, esmalte);
        }
      } else {
        for (let j = x + 6; j < direita - 6; j += 12) {
          folhagem(j, y - 6 - (j + n) % 5, 6, j, "#ff9a80");
        }
        pixel(x + 2, y - 6, w - 4, 5, borda);
        for (let j = x + 3; j < direita; j += 6) pixel(j, y - 6, 2, 4, claro);
      }
      pixel(x - 2, y - 3, w + 5, 4, tinta);
      pixel(x - 1, y - 2, w + 3, 2, neve ? neveCor : torre ? esmalte : claro);

      const colunas = piso((w - 6) / (torre ? 9 : 14));
      for (let a = 0; a < andares; a++) {
        const nivel = terreo - 13 * (a + 1);
        pixel(x + 2, nivel + 1, w - 4, 2, borda);
        for (let j = 0; j < colunas; j++) {
          const passo = (w - 6) / colunas;
          const u = x + 3 + piso(j * passo), v = nivel + 3;
          const larguraJanela = piso(passo) - (torre ? 1 : 4);
          const aceso = acesa(a * colunas + j);
          const fundo = aceso ? "#ffa651" : vidro;
          const luzAlta = aceso ? "#ffe998" : reflexo;
          if (oficina) {
            pixel(u, v + 1, larguraJanela + 2, 8, borda);
            pixel(u + 2, v - 1, larguraJanela - 2, 2, claro);
            pixel(u + larguraJanela + 2, v + 5, 3, 1, borda);
          }
          pixel(u + 1, v, larguraJanela, 9, tinta);
          pixel(u + 2, v + 1, larguraJanela - 2, 7, fundo);
          pixel(u + 2, v + 1, larguraJanela - 2, aceso ? 4 : 2, luzAlta);
          if (torre) {
            pixel(u + 2, v + 4, larguraJanela - 2, 2, aceso ? "#ffd578" : borda);
            pixel(u + 1, v + 9, larguraJanela, 1, esmalte);
            if (!aceso && (j + a + n) % 3 === 0) {
              for (let k = 0; k < 3; k++) pixel(u + 4 - k, v + 2 + k * 2, 2, 2, reflexo);
            }
          } else {
            pixel(u + 1 + piso(larguraJanela / 2), v + 1, 1, 7, borda);
            pixel(u + 1, v + 3, larguraJanela, 1, tinta);
            pixel(u, v + 9, larguraJanela + 2, 1, claro);
            if (jardim) {
              pixel(u, v + 6, larguraJanela + 2, 1, borda);
              for (let k = 1; k < larguraJanela; k += 3) pixel(u + k, v + 6, 1, 3, borda);
              if ((j + a + n) % 2) {
                pixel(u + 1, v + 7, 7, 3, verde[1]);
                pixel(u + 2, v + 6, 4, 2, verde[3]);
                pixel(u + 5, v + 7, 2, 1, "#ff666d");
                pixel(u + 1, v + 9, 2, 4, verde[2]);
              }
            }
          }
        }
      }
      if (torre) {
        for (const lateral of [x, direita - 3]) {
          pixel(lateral, y - 5, 3, terreo - y + 6, tinta);
          pixel(lateral + 1, y - 4, 1, terreo - y + 4, esmalte);
        }
      }

      // Vitrines, portas e marquises.
      pixel(x + 2, terreo, w - 4, 29, borda);
      for (const u of [x + 4, porta + 9]) {
        const vitrine = w / 2 - 13;
        pixel(u, base - 14, vitrine, 13, tinta);
        pixel(u + 1, base - 13, vitrine - 2, 10, oficina ? face : vidro);
        if (oficina) {
          for (let k = 0; k < 4; k++) pixel(u + 1, base - 11 + k * 2, vitrine - 2, 1, borda);
          for (let k = 1; k < vitrine - 2; k += 4) pixel(u + k, base - 3, 2, 2, ouro);
        } else {
          pixel(u + 1, base - 12, vitrine - 2, 6, noite > 0.4 ? "#ffbc66" : reflexo);
          for (let k = 5; k < vitrine - 2; k += 6) pixel(u + k, base - 12, 1, 9, tinta);
          if (jardim) folhagem(u + piso(vitrine / 2), base - 3, 5, u, "#ff7587");
        }
      }
      pixel(porta - 7, base - 15, 14, 15, tinta);
      for (const u of [porta - 5, porta + 1]) {
        pixel(u, base - 12, 5, 11, "#b86145");
        pixel(u, base - 12, 5, 8, "#ffbd62");
        pixel(u, base - 12, 5, 3, "#ffe493");
        pixel(u + 2, base - 6, 1, 2, tinta);
      }
      pixel(porta - 8, base, 16, 1, claro);
      pixel(x - 2, base - 17, w + 4, 5, tinta);
      pixel(x - 1, base - 16, w + 2, 3, cor);
      if (jardim) for (let u = x; u < direita - 3; u += 8) pixel(u, base - 16, 4, 4, creme);
      else pixel(x, base - 16, w, 1, claro);
      placa(x + 1, terreo, w - 2, p.nome || p.id, esmalte, atual);
      if (noite > 0.3 || fechado) {
        brilho(porta, base - 5, 9);
        pixel(porta - 6, base + 1, 12, 3, "#ffbb5842");
      }
      if (chuva || noite > 0.4) {
        for (let k = 0; k < 10; k++) {
          const u = porta + (k * 11 % 7) - 7;
          pixel(u, rua + 2 * k, 7 + k % 5, 1, k % 2 ? "#ffa75750" : cor + "55");
        }
      }
      if (atual) {
        const v = y - 22 + (piso(quadro / 5) % 2);
        for (let k = 0; k < 6; k++) pixel(porta - 6 + k, v + k, 13 - k * 2, 3, tinta);
        for (let k = 0; k < 6; k++) {
          pixel(porta - 5 + k, v + k + 1, 11 - k * 2, 1, ouro);
        }
        pixel(porta - 4, v + 1, 9, 1, creme);
      }
      if (p.bloqueios > 0 || p.ativas > 0 || p.trabalhos > 0) {
        const u = direita - 7, v = terreo - 11;
        pixel(u - 1, v - 1, 11, 11, tinta);
        pixel(u, v, 9, 9, p.bloqueios > 0 ? "#e0a84a" : "#5fc48a");
        if (p.bloqueios > 0) {
          pixel(u + 4, v + 1, 2, 4, tinta);
          pixel(u + 4, v + 6, 2, 2, tinta);
        } else {
          for (let k = 0; k < 3; k++) pixel(u + 3 + k, v + 2 + k, 1, 5 - k * 2, tinta);
        }
      }
      const topo = y - (atual ? 22 : torre ? 20 : jardim ? 18 : n % 2 ? 21 : 16);
      return { id: p.id, x: x - 2, y: topo, w: w + 10, h: base - topo + 1 };
    }

    function pedestre(x, y, i, dir) {
      const pele = ["#fdb27c", "#9c5546", "#e5935d"][i % 3];
      const roupa = ["#e9556e", "#62cfbe", "#df8e35", "#9d79e4"][i % 4];
      const passo = [0, 1, 0, -1][(piso(quadro / 2) + i) % 4];
      pixel(x - 4, y, 9, 1, "#1a153c85");
      for (const sinal of [-1, 1]) pixel(x + sinal * (1 + passo), y - 3, 2, 3, tinta);
      pixel(x - 2, y - 8, 5, 6, tinta);
      pixel(x - 1, y - 7, 3, 4, roupa);
      pixel(x - dir * 3, y - 6, 2, 3, sombra);
      pixel(x + passo, y - 5, 2, 2, pele);
      pixel(x - 2, y - 12, 5, 5, tinta);
      pixel(x - 1 + dir, y - 10, 3, 3, pele);
      pixel(x + dir, y - 10, 1, 1, tinta);
      if (i % 2) pixel(x - 2, y - 12, 5, 2, "#bc603f");
      if (chuva) {
        pixel(x + 3, y - 13, 1, 8, tinta);
        pixel(x - 6, y - 14, 13, 2, tinta);
        pixel(x - 5, y - 15, 11, 2, roupa);
        pixel(x - 3, y - 16, 7, 1, roupa);
      }
    }

    // A carroceria é desenhada no sentido da viagem. Só a van de uma rota leva a caixa.
    function veiculo(x, y, dir, cor, carga) {
      function parte(dx, dy, w, h, tom) {
        pixel(x + (dir > 0 ? dx : 1 - dx - w), y + dy, w, h, tom);
      }
      const escura = misturar(cor, tinta, 0.45);
      parte(-13, -1, 27, 2, "#110e2688");
      if (noite > 0.35 || chuva) {
        for (let k = 0; k < 18; k++) {
          const r = piso(k / 6);
          parte(11 + k, -4 - r, 1, 2 + r * 2, ["#fff3ac57", "#fff3ac35", "#fff3ac1c"][r]);
        }
      }
      parte(-11, -6, 23, 5, tinta);
      parte(-10, -6, 21, 3, cor);
      parte(-10, -3, 21, 1, escura);
      if (carga) {
        parte(3, -10, 6, 6, cor);
        parte(4, -9, 4, 3, "#496583");
        parte(5, -9, 2, 2, "#a1dcf4");
        parte(-12, -13, 15, 11, tinta);
        parte(-11, -12, 13, 9, creme);
        parte(-11, -5, 13, 2, carga);
        parte(-9, -11, 6, 6, "#713d35");
        parte(-8, -10, 4, 4, "#e68d43");
        parte(-7, -10, 1, 2, "#ffe193");
        parte(-2, -9, 3, 1, tinta);
        parte(-1, -10, 1, 3, tinta);
      } else {
        parte(-7, -9, 13, 4, tinta);
        parte(-5, -10, 9, 1, cor);
        parte(-6, -8, 5, 3, "#5e99be");
        parte(0, -8, 5, 3, "#8ec8d9");
        parte(-9, -6, 17, 1, cor);
        parte(-9, -5, 18, 1, "#fff4dc66");
      }
      parte(-11, -5, 2, 2, "#ff6458");
      parte(9, -5, 3, 2, "#fff6b0");
      for (const dx of [-7, 7]) {
        parte(dx - 2, -3, 5, 3, tinta);
        parte(dx - 1, -4, 3, 5, tinta);
        parte(dx - 1, -2, 2, 2, "#b3b8cc");
      }
      if (chuva) {
        parte(-9, 1, 18, 1, cor + "65");
        parte(7, 2, 6, 1, "#ffe98685");
      }
    }

    function transito(areas) {
      const passo = largura + 48;
      const carros = Math.ceil(largura / 225);
      for (let i = 0; i < carros; i++) {
        const x = ciclo(piso((i + 0.3) * passo / carros) - quadro * 2, passo) - 24;
        veiculo(x, rua + 10, -1, ["#ef6458", "#ffc958", "#78cfde"][i % 3]);
      }
      const posicoes = new Map(areas.map((a, i) => [a.id,
        { porta: a.x + a.w / 2 - 3, cor: identidade(predios[i].cor) }]));
      const viagens = rotas.filter(r => r.de !== r.para && (posicoes.has(r.de) || posicoes.has(r.para)));
      if (!viagens.length) {
        veiculo(ciclo(quadro * 3 + piso(largura * 0.76), passo) - 16, rua + 23, 1, "#58c0b1");
        return;
      }
      // Uma viagem por vez na faixa de carga: aproximação, parada e troca de rota.
      const viagem = viagens[piso(quadro / 72) % viagens.length];
      const de = posicoes.get(viagem.de), para = posicoes.get(viagem.para);
      const inicio = de?.porta ?? (para.porta < largura / 2 ? largura + 12 : -12);
      const fim = para?.porta ?? (de.porta < largura / 2 ? largura + 12 : -12);
      const f = limitar(((quadro % 72) - 6) / 58);
      const x = Math.round(inicio + (fim - inicio) * f * f * (3 - 2 * f));
      veiculo(x, rua + 23, Math.sign(fim - inicio), para?.cor ?? creme, de?.cor ?? ouro);
    }

    function precipitacao() {
      if (!neve && !chuva) return;
      const total = piso(largura * (clima === "tempestade" ? 0.6 : clima === "garoa" ? 0.1 : 0.32));
      for (let i = 0; i < total; i++) {
        const y = (i * 67 + quadro * (neve ? 1 + i % 2 : 5 + i % 4)) % altura;
        const x = ciclo(i * 139 - piso(y / 4) + (neve ? vento(i) : 0), largura);
        if (y > base - 30 && y < base - 16) continue; // Preserva a leitura das placas.
        if (neve) {
          const d = i % 5 ? 1 : 2;
          pixel(x, y, d, d, "#f3f8ffce");
        } else {
          pixel(x, y, 1, 2, "#c6eaff85");
          pixel(x - 1, y + 2, 1, 2, "#c6eaff66");
          if (y > rua) pixel(x - 2, y + 3, 4, 1, "#bbdeff70");
        }
      }
    }

    ctx.save();
    try {
      ctx.font = "8px Silkscreen, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      horizonte();
      pavimento();
      const areas = predios.map(edificio);
      const lotes = Math.max(1, areas.length);
      for (let i = 0; i <= lotes; i++) {
        const x = piso(largura * i / lotes);
        arvore(x, base + 3, i);
        if (largura / lotes >= 140) poste(x + (i === lotes ? -14 : 14));
        else if (largura / lotes >= 100 && i % 2) poste(x + (i === lotes ? -8 : 8));
      }
      if (largura / lotes > 180) {
        for (let i = 0; i < lotes; i++) {
          const centro = piso(largura * (i + 0.5) / lotes);
          arvore(centro - 73, base + 2, i);
          poste(centro + 69);
        }
      }
      const pessoas = Math.ceil(largura / 90);
      for (let i = 0; i < pessoas; i++) {
        const dir = i % 2 ? -1 : 1;
        const x = ciclo(piso((i + 0.4) * largura / pessoas) + dir * piso(quadro / 2), largura + 16) - 8;
        pedestre(x, base + (dir === 1 ? 5 : 8), i, dir);
      }
      transito(areas);
      precipitacao();
      return areas;
    } finally {
      ctx.restore();
    }
  }

  return { desenhar };
})();
