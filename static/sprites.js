/* Firmópolis — sprites do site: as famílias de moradores e os veículos da rua.
 * Cada sprite é uma grade de letras (paleta por letra), desenhada com contorno escuro automático.
 * Os bichinhos de feltro vêm do avatar.js do próprio escritório; aqui ficam os terminaizinhos, a gente e os carros.
 * Gente e terminais andam num passo de 4 tempos (contato, passagem, contato, passagem) e têm ações:
 * 'andar', 'parar' (olha em volta / digita no celular), 'acenar' e, nos terminais, a telinha muda de cara. */
(function () {
  'use strict';
  var CONTORNO = '#14131f';

  // Desenha a grade em (x, y) = canto superior esquerdo; espelha para a esquerda; contorno de 1 px em volta.
  // Cada combinação de grade, paleta e lado é pintada uma vez num canvas guardado; depois é só um drawImage.
  var prontos = new Map(), idPaleta = new WeakMap(), proximaPaleta = 1, paletas = new Map();
  function paleta(chave, fazer) {   // a mesma paleta (mesmo objeto) para a mesma chave, para o cache acertar
    var p = paletas.get(chave);
    if (!p) { p = fazer(); paletas.set(chave, p); }
    return p;
  }
  function sprite(c, linhas, cores, x, y, esquerda) {
    var id = idPaleta.get(cores);
    if (!id) { id = proximaPaleta++; idPaleta.set(cores, id); }
    var chave = id + (esquerda ? '<' : '>') + linhas.join('|'), pronto = prontos.get(chave);
    if (!pronto) {
      if (prontos.size > 900) prontos.clear();
      pronto = pintarSprite(linhas, cores, esquerda);
      prontos.set(chave, pronto);
    }
    c.drawImage(pronto, x - 1, y - 1);
  }
  function pintarSprite(linhas, cores, esquerda) {
    var h = linhas.length, w = 0, i, j, ch;
    for (i = 0; i < h; i++) w = Math.max(w, linhas[i].length);
    var cv = document.createElement('canvas'); cv.width = w + 2; cv.height = h + 2;
    var c = cv.getContext('2d');
    var cel = function (i, j) { return linhas[i] && linhas[i][esquerda ? w - 1 - j : j]; };
    c.fillStyle = CONTORNO;
    for (i = 0; i < h; i++) for (j = 0; j < w; j++) {
      ch = cel(i, j); if (!ch || ch === '.') continue;
      c.fillRect(j, i + 1, 3, 1); c.fillRect(j + 1, i, 1, 3);
    }
    for (i = 0; i < h; i++) for (j = 0; j < w; j++) {
      ch = cel(i, j); if (!ch || ch === '.') continue;
      c.fillStyle = cores[ch] || CONTORNO; c.fillRect(j + 1, i + 1, 1, 1);
    }
    return cv;
  }
  // sombra de contato: uma elipse achatada sob os pés (a linha do meio é a mais larga; a de cima fica atrás dos pés)
  function sombra(c, x, pes, w) {
    c.fillStyle = 'rgba(0,0,0,.26)';
    c.fillRect(x + 2, pes - 1, w - 4, 1); c.fillRect(x, pes, w, 1); c.fillRect(x + 2, pes + 1, w - 4, 1);
  }
  function trocar(linha, j, ch) { return linha.slice(0, j) + ch + linha.slice(j + 1); }

  /* ---------- Gente (você e as visitas): chibi de cabeção, no traço dos bichinhos ----------
   * 12 px de largura e 18 de altura: cabeça de 11 linhas (cabelo, franja, olhos grandes com brilho, bochecha e boca)
   * e corpo de 7 (blusa, braços, calça e sapato). Olha para o lado em que anda; o espelho cuida da esquerda. */
  var CABECAS = [
    [ // curto, com topete
      '...hhhhhh...',
      '..hhHHHhhh..',
      '.hhHHhhhhhh.',
      '.hhhhhhhhhhh',
      '.hhhsshhsshh',
      '.hhssssssssh',
      '.hsssowsssow',
      '.hsssoosssoo',
      '.hsskssssssk',
      '..hssssmsss.',
      '...ssssss...'],
    [ // comprido, até o ombro
      '...hhhhhh...',
      '..hhHHHhhh..',
      '.hhHHhhhhhh.',
      'hhhhhhhhhhhh',
      'hhhhsshhsshh',
      'hhhssssssssh',
      'hhsssowsssow',
      'hhsssoosssoo',
      'hhsskssssssk',
      'hhhssssmsss.',
      'hh.ssssss...'],
    [ // cacheado, volumoso
      '..hHhhHhh...',
      '.hHHhhHHhhh.',
      'hhHhhhhhHhhh',
      'hhhhhhhhhhhh',
      'hhhhshhhshhh',
      'hhhssssssssh',
      '.hsssowsssow',
      '.hsssoosssoo',
      '.hsskssssssk',
      '..hssssmsss.',
      '...ssssss...']];
  // corpo: 7 linhas. c blusa, C dobra clara, a manga, s mão, P perna de perto, p perna de longe, z sapato, g celular
  var CORPO = {
    parado:   ['...cCCccc...', '..acCcccca..', '..acccccca..', '..sPPPPPPs..', '...PP..pp...', '...PP..pp...', '..zzz..zzz..'],
    contato1: ['...cCCccc...', '..acCcccca..', '..acccccca..', '..sPPPPPPs..', '...PP..pp...', '..PP....pp..', '.zzz....zzz.'],
    passa1:   ['...cCCccc...', '..acCcccca..', '..acccccca..', '..sPPPPPPs..', '....PPpp....', '....PPpp....', '....zzzz....'],
    contato2: ['...cCCccc...', '..acCcccca..', '..acccccca..', '..sppppPPs..', '...pp..PP...', '..pp....PP..', '.zzz....zzz.'],
    passa2:   ['...cCCccc...', '..acCcccca..', '..acccccca..', '..sppppPPs..', '....ppPP....', '....ppPP....', '....zzzz....'],
    celular:  ['...cCCccc...', '..acCcssga..', '..acccsscc..', '...PPPPPP...', '...PP..pp...', '...PP..pp...', '..zzz..zzz..'],
    acenar:   ['...cCCcccas.', '..acCccca...', '..acccccc...', '..sPPPPPP...', '...PP..pp...', '...PP..pp...', '..zzz..zzz..']};
  var CICLO = ['contato1', 'passa1', 'contato2', 'passa2'];
  var CABELOS = ['#3b2a20', '#1b1a2b', '#c98a1e', '#8a3b2a', '#e8d9b0', '#6b3fa0', '#2f6db5'];
  var PELES = ['#f6d2ae', '#e0ad84', '#b07a52', '#7a4b2e'];
  var ROUPAS = ['#e8574a', '#3fb35c', '#3a92e6', '#f5b83d', '#9566e6', '#ff7a8a', '#33b3a0'];
  var CALCAS = ['#2c3a78', '#3b3b47', '#5a4632', '#1f2650'];

  // f: tempo do passo (0..3); acao: 'andar' | 'parar' | 'acenar' | 'celular'; agora: ms (piscar e aceno);
  // blusa: a cor que a pessoa escolheu no perfil (#rrggbb), no lugar da sorteada pela variação v
  // visual (opcional): { blusa: '#hex', cabelo: 0-6, pele: 0-3 }, o que a pessoa escolheu; o que faltar vem da semente v
  function gente(c, x, pes, f, esquerda, v, acao, agora, visual) {
    acao = acao || 'andar'; agora = agora || 0; visual = visual || {};
    var cab = CABELOS[visual.cabelo >= 0 ? visual.cabelo % 7 : v % 7], pele = PELES[visual.pele >= 0 ? visual.pele % 4 : (v >> 2) % 4];
    var roupa = visual.blusa || ROUPAS[(v >> 1) % 7], calca = CALCAS[(v >> 3) % 4];
    var cores = paleta('g' + v + roupa + cab + pele, function () { return { h: cab, H: clarear(cab), s: pele, o: '#1b1a2b', w: '#ffffff', k: '#ff8a98',
      m: '#a0463f', c: roupa, C: clarear(roupa), a: escurecer(roupa), P: calca, p: escurecer(calca), z: '#1b1a2b', g: '#9fd3ff' }; });
    var t = agora + v * 1311, cabeca = CABECAS[(v >> 2) % 3].slice(), corpo, sobe = 0;
    var piscou = (t % 4200) < 140;
    if (acao === 'andar') { corpo = CORPO[CICLO[f % 4]]; sobe = f % 2; }       // sobe 1 px na passagem
    else if (acao === 'celular') {
      corpo = CORPO.celular;
      cabeca[6] = trocar(trocar(trocar(trocar(cabeca[6], 5, 's'), 6, 's'), 10, 's'), 11, 's');   // olhos para baixo, no celular
      cabeca[8] = trocar(trocar(cabeca[8], 5, 'o'), 10, 'o');
    } else if (acao === 'acenar') {
      corpo = CORPO.acenar;
      var lado = Math.floor(agora / 180) % 2;                                  // a mão balança ao lado da cabeça
      cabeca = cabeca.map(function (l) { return l + '..'; });
      cabeca[9] = trocar(cabeca[9], 12, 'a'); cabeca[10] = trocar(cabeca[10], 11, 'a');
      cabeca[8] = trocar(cabeca[8], 12 + lado, 's'); cabeca[7] = trocar(cabeca[7], 12 + lado, 's');
      cabeca[9] = trocar(cabeca[9], 7, 'o');                                   // boca aberta: "oi!"
      corpo = corpo.map(function (l) { return l + '..'; });
    } else {
      corpo = CORPO.parado;
      if ((t % 5200) > 3600) {                                                 // olha para trás
        [[6, 4, 'w'], [6, 5, 'o'], [6, 6, 's'], [6, 9, 'w'], [6, 10, 'o'], [6, 11, 's'], [7, 4, 'o'], [7, 6, 's'], [7, 9, 'o'], [7, 11, 's']]
          .forEach(function (m) { cabeca[m[0]] = trocar(cabeca[m[0]], m[1], m[2]); });
      }
    }
    if (piscou && acao !== 'celular') cabeca[6] = cabeca[6].slice(0, 2) + cabeca[6].slice(2).replace(/[ow]/g, 's');   // piscou: sobra a linha de baixo
    var linhas = cabeca.concat(corpo);
    sombra(c, x + 2, pes, 9);
    sprite(c, linhas, cores, x, pes - linhas.length - sobe, esquerda);
  }

  /* ---------- Terminaizinhos (terminais locais): monitor CRT de cabeça, telinha com cara, crachá e o cabo de força ---------- */
  var MONITOR = [
    '.GGGGGGGGGG.',
    'Gg@@@@@@@@gd',
    'Gg@@@@@@@@gd',
    'Gg@@@@@@@@gd',
    'Gg@@@@@@@@gd',
    'Gg@@@@@@@@gd',
    'Gg@@@@@@@@gd',
    '.dddddddddd.',
    '....kKKk....',
    '..bBBbbbbb..',
    '.bBBbbbyybb.'];
  // telinha 8x6 (linhas 1 a 6, colunas 2 a 9). # fundo, e verde, x linha de varredura, r/S brilho, w âmbar, u cursor
  var TELAS = {
    olhos:  ['rS######', '#EE##EE#', '#ee##ee#', 'xxxxxxxx', '###uu###', '########'],
    feliz:  ['rS######', '##e##e##', '#e#ee#e#', 'xxxxxxxx', '#e####e#', '##eeee##'],
    espera: ['rS##w###', '####w###', '####w###', 'xxxxxxxx', '########', '####w###'],
    olhaLado: ['rS######', '#EE##EE#', '##ee##ee', 'xxxxxxxx', '####uu##', '########'],
    apagada: ['########', '########', '########', 'xxxxxxxx', '########', '########']};   // cochilando: a tela apaga
  var CORPO_T = {
    contato1: ['abBbbbbyyb..', 'k.bbbbbbbb..', '..bbbbbbbbak', '..ppPP..PP..', '.pp.....PP..', 'zzz......zzz'],
    passa1:   ['.abbbbbyyb..', '.kbbbbbbbba.', '..bbbbbbbbk.', '...ppPPPP...', '...pp..PP...', '..zzz..zzz..'],
    contato2: ['..bbbbbyyba.', '..bbbbbbbb.k', 'kabbbbbbbb..', '..PP..ppPP..', '..PP.....pp.', 'zzz......zzz'],
    passa2:   ['.abbbbbyyb..', '.abbbbbbbbk.', '.kbbbbbbbb..', '...PPPPpp...', '...PP..pp...', '..zzz..zzz..'],
    parado:   ['.abbbbbyyba.', '.abbbbbbbba.', '.kbbbbbbbbk.', '...PPPPPP...', '...PP..PP...', '..zzz..zzz..'],
    acenar:   ['.abbbbbyybak', '.abbbbbbbb..', '.kbbbbbbbb..', '...PPPPPP...', '...PP..PP...', '..zzz..zzz..']};
  var MOLDURAS = ['#e8794a', '#5fa8ff', '#9be15d', '#c38bff', '#ffd166'];
  // a cor do programa (o provedor da ponte.js): dá para saber quem é quem só pela cor
  var PROGRAMAS = { 'Claude Code': '#e8794a', Codex: '#d9dde6', OpenCode: '#9be15d', agy: '#5fa8ff', MiniMax: '#ff6fa8', Terminal: '#b48cff' };
  // o papel sai do campo papel da ponte ou do nome do Maestri ("Papel · Modelo"); o gerente sem papel conhecido é o Maestro
  function papelDe(quem) {
    var n = ((quem.papel || '') + ' ' + String(quem.nome || '').split(' · ')[0]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/maestro/.test(n)) return 'maestro';
    if (/auditor/.test(n)) return 'auditor';
    if (/bracal|implementador/.test(n)) return 'bracal';
    return quem.gerente ? 'maestro' : '';
  }
  // acessórios por cima do monitor (linhas a mais no topo do sprite): coroa do Maestro e capacete do Braçal
  var CHAPEUS = {
    maestro: ['..Y..YY..Y..', '..YYRYYQYY..', '..jjjjjjjj..'],
    bracal:  ['....HhHH....', '..HHHhHHHH..', '.HHHHhHHHHH.', 'JJJJJJJJJJJJ']};
  // os óculos do Auditor, por cima da cara na telinha (8x6): aro nas duas lentes e a ponte no meio
  function oculos(cara) {
    return cara.map(function (l, i) {
      if (i === 0 || i === 3) return '.oo..oo.'.split('').map(function (ch, j) { return ch === 'o' ? 'o' : l[j]; }).join('');
      if (i === 1 || i === 2) return 'o' + l.slice(1, 3) + 'oo' + l.slice(5, 7) + 'o';
      return l;
    });
  }
  // a lupa do Auditor, na mão de quem está parado: o aro com o vidro nas linhas 8 a 10, à direita, e o cabo descendo até a mão
  var LUPA = { 8: 'mmm', 9: 'mlm', 10: 'mmm' };
  // linhas de código que sobem na telinha quando o terminal está "digitando" (parado pensando)
  function telaDigitando(t) {
    var r = ['rS######'], base = Math.floor(t / 260);
    for (var i = 0; i < 5; i++) {
      var n = (base + i) * 2654435761 >>> 0, larg = 2 + n % 6, rec = 1 + (n >> 5) % 2, s = '#';
      for (var j = 1; j < 8; j++) s += j > rec && j <= rec + larg ? 'e' : '#';
      r.push(i === 4 ? s.slice(0, 7) + (Math.floor(t / 300) % 2 ? 'u' : '#') : s);
    }
    return r;
  }
  // acao: 'andar' | 'parar' (digitando) | 'acenar' (carinha feliz) | 'esperar' (! âmbar) | 'dormir' (tela apagada, parado)
  // quem (opcional): { provedor, nome, papel, gerente } do terminal (ponte.js). Com ele, a cor é a do programa e o papel
  // ganha o acessório (coroa, óculos ou capacete); sem ele, a cor sai da semente v, como antes
  function terminal(c, x, pes, f, esquerda, v, agora, acao, quem) {
    var familia = familiaDe(quem);   // cada provedor desenha sua família, quando tem uma
    if (familia) return familia(c, x, pes, f, esquerda, v, agora, acao, quem);
    acao = acao || 'andar'; agora = agora || 0;
    var g = quem ? PROGRAMAS[quem.provedor] || PROGRAMAS.Terminal : MOLDURAS[v % 5], t = agora + v * 997, papel = quem ? papelDe(quem) : '';
    var piscando = (t % 3600) < 140, cursor = Math.floor(t / 420) % 2;
    var tela = '#0b1a12', verde = '#4ade80';
    var cores = paleta('t' + g + piscando + cursor, function () { return { G: clarear(g), g: g, d: escurecer(g), '#': tela, x: '#10261a', r: '#c8ffd9', S: '#5f8f70',
      E: piscando ? tela : verde, e: verde, u: cursor ? verde : tela, w: '#f5b83d', k: '#7a8196', K: '#b5bccc',
      b: escurecer(g), B: g, y: '#fff4dc', a: escurecer(escurecer(g)), P: '#3b3b47', p: '#2b2b35', z: '#14131f',
      Y: '#ffc94a', j: '#b9791c', R: '#e8574a', Q: '#5fa8ff', H: '#ffd23f', h: '#fff1a8', J: '#c98a12', o: '#f4ead2', m: '#c9a227', l: '#bfe6ff', n: '#6b4a2c' }; });
    var cara = acao === 'acenar' ? TELAS.feliz : acao === 'esperar' ? TELAS.espera : acao === 'dormir' ? TELAS.apagada : acao === 'parar' ? telaDigitando(t)
      : (t % 6000) > 5200 ? TELAS.olhaLado : TELAS.olhos;
    if (papel === 'auditor') cara = oculos(cara);
    var monitor = MONITOR.map(function (l, i) { return i >= 1 && i <= 6 ? l.slice(0, 2) + cara[i - 1] + l.slice(10) : l; });
    var corpo, sobe = 0;
    if (acao === 'andar') { corpo = CORPO_T[CICLO[f % 4]]; sobe = f % 2; }
    else if (acao === 'acenar') {
      corpo = CORPO_T.acenar;
      var alto = Math.floor(agora / 180) % 2;   // o braço sobe ao lado da tela e a mão balança
      monitor = monitor.map(function (l) { return (l + '..').slice(0, 14); });
      monitor[8] = trocar(monitor[8], 11, 'B'); monitor[7] = trocar(monitor[7], 12, 'B'); monitor[6] = trocar(monitor[6], 12, 'B');
      monitor[5] = trocar(monitor[5], 12, 'B'); monitor[4] = trocar(monitor[4], 12 + alto, 'K'); monitor[3] = trocar(monitor[3], 12 + alto, 'K');
    } else corpo = CORPO_T.parado;
    var linhas = monitor.concat(corpo), extra = 0;
    if (papel === 'auditor' && acao !== 'andar' && acao !== 'acenar') {
      extra = 3;
      linhas = linhas.map(function (l, i) { return (l + '............').slice(0, 12) + (LUPA[i] || '...'); });
      linhas[11] = trocar(linhas[11], 12, 'n'); linhas[12] = trocar(linhas[12], 11, 'n');
    }
    var chapeu = (CHAPEUS[papel] || []).map(function (l) { return (l + '....').slice(0, linhas[0].length); });
    linhas = chapeu.concat(linhas);
    var topo = pes - linhas.length - sobe;
    sombra(c, x + 1, pes, 11);
    cabo(c, x, pes, esquerda, agora, acao === 'andar');
    sprite(c, linhas, cores, x - (esquerda ? extra : 0), topo, esquerda);   // a lupa sai para o lado da mão: o corpo não pula ao virar
  }
  // o cabo de força arrastando atrás, ondulando no passo
  function cabo(c, x, pes, esquerda, agora, andando) {
    var y0 = pes - 4, dir = esquerda ? 1 : -1, x0 = esquerda ? x + 11 : x;
    c.fillStyle = '#5b6275';
    for (var i = 1; i <= 7; i++) {
      var onda = andando ? Math.round(Math.sin(agora / 120 - i * 0.9) * (i / 7) * 1.4) : 0;
      c.fillRect(x0 + dir * i, Math.min(pes - 1, y0 + Math.min(3, i >> 1) + onda), 1, 1);
    }
    c.fillStyle = '#c8ccd8'; c.fillRect(x0 + dir * 8, pes - 1, 1, 1);   // a tomada na ponta
  }
  /* ---------- Tucaninhos (agentes do Tucano, provedor 'Tucano' da ponte.js) ----------
   * Base gerada no PixelLab e redesenhada na grade (arte/pixellab/tucano). 14x18, de perfil olhando para a direita:
   * cabeça preta com o olho de anel azul, o bico grande amarelo e laranja, o papo branco, o colete na cor do setor com
   * o crachá, a asa nas costas e as pernas azuladas. O passo é o mesmo dos terminais (4 tempos) e o estado vem do quem:
   * 'parar' digita no notebook; 'esperar' levanta a asa (aprovação), olha para os lados (pergunta) ou fica de olho vermelho
   * com a nuvenzinha (erro; também com acao 'erro'). Com quem.balao === true, aparece também o balão do estado: ?, relógio ou nuvem com raio. */
  var TUCANO_CABECA = [
    '...nnnnn......',
    '..nNNnnnnn....',
    '.nNNnnnnyyYY..',
    '.nNnnssYYYYYYY',
    '.nnnnseYYYYYKK',
    '.nnnnnnLLLLLK.',
    '.nnnnwLLLoo...',
    '..nnwwwoo.....',
    '..nnwwwww.....',
    '..nnwwwwW.....'];
  var TUCANO_CORPO = [
    '.nNNnCccc.....',
    'nnNNnaccbc....',
    'nnnNnacccc....',
    'nnnnnnacc.....',
    '.nn.nnnnn.....'];
  // a asa (colunas 1 a 4 das linhas 10 a 13): no alto ou embaixo, batendo no passo
  var TUCANO_ASA = { alta: ['nNNn', 'nNNn', 'nnNn', 'nnnn'], baixa: ['nnnn', 'nNNn', 'nNNn', 'nnNn'], lisa: ['nnnn', 'nnnn', 'nnnn', 'nnnn'] };
  // pernas: p a de perto, q a de longe
  var TUCANO_PERNAS = {
    parado:   ['....p..p......', '....p..p......', '....pp.pp.....'],
    contato1: ['...q....p.....', '..q......p....', '..qq.....pp...'],
    passa1:   ['.....qp.......', '.....qp.......', '.....qpp......'],
    contato2: ['...p....q.....', '..p......q....', '..pp.....qq...'],
    passa2:   ['.....pq.......', '.....pq.......', '.....pqq......']};
  // as cores dos setores (o band do Tucano): o mesmo setor tem sempre a mesma cor do colete
  var SETORES = ['#3fb35c', '#3a92e6', '#e8574a', '#9566e6', '#f5b83d', '#33b3a0'];
  // famílias de sprite por provedor (o quem.provedor exato do ponte.js): quem não está aqui é terminalzinho. Um bot novo
  // ganha a função de desenho dele (mesma assinatura e grade 14x18 do terminal) e uma linha aqui (docs/provedores.md)
  var FAMILIAS = { Tucano: tucano, MausBot: mausbot, OpenBot: openbot, Firmópolis: nativo };
  function familiaDe(quem) { return quem && Object.prototype.hasOwnProperty.call(FAMILIAS, quem.provedor) ? FAMILIAS[quem.provedor] : null; }
  function ehTucano(quem) { return familiaDe(quem) === tucano; }
  function corSetor(quem, v) {
    var k = quem ? String(quem.band || quem.setor || '') : '', h = 0;
    if (!k) return SETORES[(v >>> 0) % SETORES.length];
    for (var i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
    return SETORES[h % SETORES.length];
  }
  var NUVEM_ERRO = ['.ss.ss.', 'sssssss', '..r.r..'];   // nuvem cinza pingando vermelho
  // o balão do estado de espera (só com quem.balao, no cartão e na prancha: no mapa, o app já põe o selo "!"/"?")
  function balaoEstado(quem) {
    var e = quem && quem.estado;
    return e === 'aprovacao' ? 'relogio' : e === 'erro' ? 'nuvem' : 'pergunta';
  }
  function tucano(c, x, pes, f, esquerda, v, agora, acao, quem) {
    acao = acao || 'andar'; agora = agora || 0; v = v >>> 0;
    if (acao === 'erro') { acao = 'esperar'; quem = Object.assign({}, quem, { estado: 'erro' }); }   // o 'erro' do app é a espera com erro
    var cor = corSetor(quem, v), t = agora + v * 997, papel = quem ? papelDe(quem) : '';
    var estado = quem && quem.estado, erro = acao === 'esperar' && estado === 'erro', tela = Math.floor(t / 260) % 2;
    var cores = paleta('k' + cor + erro + tela, function () { return { n: '#3a354f', N: '#5d5880', w: '#fff4dc', W: '#e9d39f',
      Y: '#ffc94a', y: '#ffe7a3', L: '#f28a2e', o: '#c9651f', a: escurecer(cor), K: '#3a2a22', s: erro ? '#9aa3b8' : '#7fd3ff', e: erro ? '#e8574a' : '#0d0c14', c: cor, C: clarear(cor),
      b: '#fff4dc', p: '#6f8fd0', q: '#4f6aa3', m: '#7a8196', M: '#b5bccc', T: tela ? '#9fd3ff' : '#e8f6ff', U: tela ? '#e8f6ff' : '#9fd3ff',
      R: '#e8574a', Q: '#5fa8ff', j: '#b9791c', H: '#ffd23f', h: '#fff1a8', J: '#c98a12' }; });
    var cabeca = TUCANO_CABECA.slice(), corpo = TUCANO_CORPO.slice(), pernas, sobe = 0, asa = 'alta';
    var piscou = (t % 3800) < 140;
    if (acao === 'andar') { pernas = TUCANO_PERNAS[CICLO[f % 4]]; sobe = f % 2; asa = f % 2 ? 'alta' : 'baixa'; }
    else pernas = TUCANO_PERNAS.parado;
    if (acao !== 'andar' && Math.floor(t / (acao === 'dormir' ? 1400 : 900)) % 2) {   // o respiro: o papo e a barriga enchem 1 px
      corpo[2] = trocar(corpo[2], 10, 'c'); cabeca[9] = trocar(cabeca[9], 9, 'W');
    }
    if (acao === 'parar') {                                    // digitando no notebook: a asa vai ao teclado e bate
      var bate = Math.floor(t / 200) % 2, tampa = ['mmmm', 'mTUm', 'mUTm', 'mTUm'];
      cabeca[9] = cabeca[9].slice(0, 10) + tampa[0];
      for (var k = 0; k < 3; k++) corpo[k] = corpo[k].slice(0, 10) + tampa[k + 1];
      corpo[3] = corpo[3].slice(0, 8) + (bate ? 'nnMMMMM' : 'n.MMMMM').slice(0, 6);
      corpo[2] = trocar(corpo[2], 9, bate ? 'c' : 'n');
      cabeca[4] = trocar(trocar(cabeca[4], 5, 's'), 6, 'e');   // olho no teclado
    } else if (acao === 'acenar' || (acao === 'esperar' && estado === 'aprovacao')) {   // a asa de trás sobe e balança (na aprovação, devagar: "eu!")
      var alto = Math.floor(agora / (acao === 'acenar' ? 180 : 600)) % 2;
      for (var r = 4; r <= 8; r++) cabeca[r] = trocar(cabeca[r], 0, 'N');
      cabeca[3 - alto] = trocar(cabeca[3 - alto], 0, 'N');
      asa = 'lisa';
    }
    if (acao === 'dormir' || (piscou && acao !== 'andar')) { cabeca[3] = trocar(trocar(cabeca[3], 5, 'n'), 6, 'n'); cabeca[4] = trocar(trocar(cabeca[4], 5, 'N'), 6, 'N'); }
    else if (acao === 'esperar' && estado === 'pergunta' && Math.floor(agora / 700) % 2) cabeca[4] = trocar(trocar(cabeca[4], 5, 'e'), 6, 's');   // olha para os lados
    else if (acao === 'ficar' && (t % 6000) > 5000) cabeca[4] = trocar(trocar(cabeca[4], 5, 'e'), 6, 's');   // olha para trás
    for (var i = 0; i < 4; i++) corpo[i] = corpo[i].slice(0, 1) + TUCANO_ASA[asa][i] + corpo[i].slice(5);
    var linhas = cabeca.concat(corpo, pernas);
    var chapeu = (CHAPEUS[papel] || []).map(function (l) { return (l + '..').slice(0, 14); });
    linhas = chapeu.concat(linhas);
    var topo = pes - linhas.length - sobe, x0 = esquerda ? x - 2 : x;   // o corpo fica no mesmo lugar ao virar
    sombra(c, x + 1, pes, 11);
    sprite(c, linhas, cores, x0, topo, esquerda);
    if (erro && !(quem && quem.balao === true)) sprite(c, NUVEM_ERRO, CORES_BALAO, x + 2 + (Math.floor(agora / 400) % 2), Math.max(1, topo - 5), false);   // na miniatura (22 px) encosta no topo, com o contorno   // a nuvenzinha do erro sobre a cabeça
    if (acao === 'esperar' && quem && quem.balao === true) balao(c, balaoEstado(quem), x + 1, topo - 11 - (Math.floor(agora / 500) % 2));
  }

  /* ---------- MausBot e OpenBot: 14x18, contando as orelhas e a bobina de papel ----------
   * O corpo ocupa as 16 primeiras linhas. Os dois últimos pixels de altura ficam para o passo.
   * O app manda "esperar" também no bloqueio do OpenBot. O selo da espera já vem do mapa. */
  var PES_BOT = {
    parado:   ['....dd..dd....', '....ggg.ggg...'],
    contato1: ['...dd....dd...', '..ddd....ggg..'],
    passa1:   ['....ddd.gg....', '.......ggg....'],
    contato2: ['...gg....dd...', '..ggg....ddd..'],
    passa2:   ['....ggg.dd....', '.......ddd....']
  };
  function desenharBot(c, linhas, cores, x, pes, esquerda, acao, f, agora) {
    var passo = acao === 'andar' ? f % 4 : 0;
    if (acao === 'acenar') {   // a mão de trás sobe ao lado da cabeça
      var mao = Math.floor(agora / 180) % 2;
      for (var i = 8 - mao; i <= 10; i++) linhas[i] = 'g..' + linhas[i].slice(3);
      linhas[6 - mao] = 'ww.' + linhas[6 - mao].slice(3);
      linhas[7 - mao] = 'wg.' + linhas[7 - mao].slice(3);
      linhas[11] = '.gg' + linhas[11].slice(3);
      linhas[12] = '..gg' + linhas[12].slice(4);
      for (var j = 13; j <= 15; j++) linhas[j] = '....' + linhas[j].slice(4);
    }
    var pernas = PES_BOT[acao === 'andar' ? CICLO[passo] : 'parado'];
    sombra(c, x + 1, pes, 10);
    sprite(c, linhas.concat(pernas), cores, x - 1, pes - 18 - passo % 2, esquerda);
  }

  // Lia é uma coruja de óculos. Bento é um castor de capacete com uma prancheta.
  var LIA = [
    '..gg......gg..', '..gLg....gLg..', '..gLLggggLLg..', '..LLLLLLLLLL..',
    '.gLLwwLLwwLLg.', '.gLwwwwwwwwLg.', '.gwnnnwwnnnwg.', '.gwnwnwwnwnwg.',
    '..gwwwYYwwwg..', '..ggwwYwwwgg..', '...dggggggd...', '..gLdAAAAAdg..',
    '..gLgwwwwgLg..', '..dggwggwggd..', '...dgwwwwgd...', '....ddggdd....'
  ];
  var BENTO = [
    '.....YYYY.....', '...YYyYYyYY...', '..YYYyYYyYYY..', '.YYYYYYYYYYYY.',
    '.yyyyyyyyyyyy.', '..gLLLgLLLLg..', '..gLnnLLnnLg..', '..gLnnLLnnLg..',
    '..gwwwNNwwwg..', '...gggwwggg...', '....dgwWgd....', '..gLdAAAAAdg..',
    '..gLgAAAAggg..', '..dggAAAAggd..', '...dgAAAAgd...', '....dddddd....'
  ];
  var PLUMA = { L:'#ceb4ff', g:'#946cc9', d:'#583c89', w:'#fff2d5', n:'#2e2347', Y:'#ffb547', A:'#5de2c0' };
  var PELE = { L:'#e79868', g:'#ad573f', d:'#683347', w:'#ffefd8', W:'#fff', n:'#311d36', N:'#46243a', Y:'#ffd564', y:'#e99137', A:'#49c2ce' };
  function nativo(c, x, pes, f, esquerda, v, agora, acao, quem) {
    var lia = quem.nome === 'Lia', l = (lia ? LIA : BENTO).slice(), t = (agora || 0) + (v >>> 0) * 19;
    if (acao === 'dormir' || t % 3800 < 130) {
      l[6] = lia ? '.gwwwwwwwwwwg.' : '..gLLLLLLLLg..';
      l[7] = lia ? '.gwnnnwwnnnwg.' : '..gLnnLLnnLg..';
    }
    if (acao === 'parar') {
      l[11] = '..gLdAAggggg..'; l[12] = '..gLgggwwwwg..';
      l[13] = Math.floor(t / 460) % 2 ? '..dgggwgAAwg..' : '..dgggwgwwww..';
      l[14] = '...dgggwwwwg..'; l[15] = '....ddgggggd..';
    }
    if (!lia && acao === 'revisar') {
      var y = Math.floor(t / 550) % 2 ? 9 : 10;
      ['ggAAg','gwwwg','gAAwg','gwwwg','ggggg'].forEach(function (linha, i) {
        l[y+i] = l[y+i].slice(0,9) + linha;
      });
    }
    desenharBot(c, l, lia ? PLUMA : PELE, x, pes, esquerda, acao, f, t);
  }

  // MausBot: orelhas de concha, lenço, cauda articulada e um teclado de bolso.
  var MAUS = [
    '..LLL....LLL..',
    '.LpppL..LpppL.',
    'LprrrpLLprrrpL',
    'LprpLLLLLLprpL',
    '.gpgLLLLLLLpg.',
    '..ggLLLwwwww..',
    '..gLLLwwwwww..',
    '..gLLLwwwwww..',
    '..ggppwwwwwwrr',
    '...gggwwwwwww.',
    '....daaaaaad..',
    '..aAaaAAaag...',
    '...dgLggwwgL..',
    '...dgwwgwwgw..',
    '...ddgggwwd...',
    '....ddgggd....'
  ];
  var PELO = { L: '#d9ccff', g: '#9682db', d: '#544087', w: '#fff4dc', p: '#ffa1b8', r: '#d9527d',
    a: '#188387', A: '#54f5d3', n: '#221d39', R: '#c3214b' };
  function mausbot(c, x, pes, f, esquerda, v, agora, acao, quem) {
    acao = acao || 'andar'; agora = agora || 0;
    var t = agora + (v >>> 0) * 997, l = MAUS.slice();
    var erro = acao === 'erro' || (acao === 'esperar' && quem && quem.estado === 'erro');
    var olha = acao === 'esperar' || erro, dorme = acao === 'dormir';
    var olhos = erro ? ['RwwwwR', 'wRwwRw']
      : dorme || (acao === 'ficar' && t % 3600 > 3450) ? ['wwwwww', 'nnwwnn'] : ['nnwwnn', 'nnwwnn'];
    var y = olha ? 5 : 6;
    for (var i = 0; i < 2; i++) l[y + i] = l[y + i].slice(0, 6) + olhos[i] + '..';
    if (acao === 'acenar') { l[6] = '..gLLwnwwwnw..'; l[7] = '..gLLnwnwnwn..'; }
    if (olha) l[9] = '...gggwwwnwww.';
    if (acao === 'parar') {
      l[12] = '...dgLggwnnnnn';
      l[13] = Math.floor(t / 200) % 2 ? '...dgwwgnAAnAn' : '...dgLggnAnAAn';
      l[14] = '...ddggwwggggg';
    }
    // A ponta enrola para dentro e se recolhe quando o braço sobe.
    if (acao !== 'acenar') {
      var baixa = dorme || (acao === 'andar' ? f % 2 : Math.floor(t / 800) % 2);
      l[baixa ? 13 : 12] = 'pp.' + l[baixa ? 13 : 12].slice(3);
      if (!baixa) l[13] = trocar(l[13], 0, 'p');
      l[14] = trocar(l[14], 0, 'p');
      l[15] = '.prr' + l[15].slice(4);
    }
    desenharBot(c, l, PELO, x, pes, esquerda, acao, f, agora);
  }

  // OpenBot: a tarefa sai impressa pela fenda da carcaça. O visor acompanha a fila.
  var OPEN = [
    '.....wwwww....',
    '.....wdddw....',
    '.....wwwww....',
    '...Ygdddddgg..',
    '..Yyyyyyyyyyg.',
    '.Yygbbbbbbbbg.',
    '.ygbnnnnnnnnb.',
    '.gdbnnnnnnnnb.',
    '.gdbnnnnnnnnb.',
    '..gbnnnnnnnnk.',
    '...ggkkkkkkg..',
    '....ddggggd...',
    '..YYdyyyyydY..',
    '..ggdgkAAkdg..',
    '..kkdgggggdk..',
    '..ww.dkdkdww..'
  ];
  var COBRE = { Y: '#fff1a4', y: '#ffbb48', g: '#ed7535', d: '#983d2c', w: '#fff9de', k: '#47506a',
    b: '#263858', n: '#101b36', A: '#6fffe9', R: '#ff6166' };
  function openbot(c, x, pes, f, esquerda, v, agora, acao, quem) {
    acao = acao || 'andar'; agora = agora || 0;
    var t = agora + (v >>> 0) * 997, l = OPEN.slice(), olhos = ['nAAnnnAA', 'nAAnnnAA', 'nnnnnnnn'];
    if (acao === 'erro' || (acao === 'esperar' && quem && quem.estado === 'erro')) {
      olhos = ['RnRnnRnR', 'nRnnnnRn', 'RnRnnRnR'];
    } else if (acao === 'esperar') {
      olhos = ['nnnYYnnn', 'nnnnnnnn', 'nnnYYnnn'];
      l[5] = '.YygbbbYYbbbg.';
    } else if (acao === 'parar') {
      var avanca = Math.floor(t / 300) % 2;
      if (avanca) { l[0] = '..............'; l[1] = OPEN[2]; l[2] = OPEN[1]; }
      olhos = ['nnnnnnnn', avanca ? 'nAAnAAnn' : 'nnAAnAAn', 'nnnnnnnn'];
    } else if (acao === 'acenar') olhos = ['nAnnnnAn', 'AnAnnAnA', 'nnnnnnnn'];
    else if (acao === 'dormir' || (acao === 'ficar' && t % 3600 > 3450)) olhos = ['nnnnnnnn', 'nnnnnnnn', 'nkkknnkk'];
    if (acao === 'dormir') l[13] = '..ggdgkkkkdg..';
    for (var i = 0; i < 3; i++) l[6 + i] = l[6 + i].slice(0, 4) + olhos[i] + 'b.';
    desenharBot(c, l, COBRE, x, pes, esquerda, acao, f, agora);
  }

  function escurecer(cor) {
    var rgb = cor[0] === '#' ? [1, 3, 5].map(function (i) { return parseInt(cor.slice(i, i + 2), 16); }) : cor.match(/\d+/g).map(Number);
    return 'rgb(' + rgb.map(function (v) { return Math.round(v * 0.62); }).join(',') + ')';
  }

  /* ---------- Bichinhos de feltro (agentes.chat), pelo avatar.js do escritório ---------- */
  var APARENCIAS = [];
  var POSE_BICHO = { andar: 'andando', parar: 'cafe', acenar: 'acenando', celular: 'parado', esperar: 'parado' };
  function bichinho(c, x, pes, f, esquerda, v, agora, acao) {
    var Av = window.Avatar;
    if (!Av) return;
    if (!APARENCIAS.length) APARENCIAS = ['ana', 'bento', 'cacau', 'dara', 'enzo', 'flora', 'gael', 'hana', 'icaro', 'jade'].map(Av.padrao);
    Av.boneco(c, { x: x + 11, y: pes, ap: APARENCIAS[v % APARENCIAS.length], pose: POSE_BICHO[acao || 'andar'], olha: esquerda ? 'esq' : 'dir', semente: v }, agora || 0, 1);
  }

  /* ---------- Balõezinhos sobre a cabeça (encontros na calçada) ---------- */
  var ICONES = {
    debate: ['wwwwwwwww','wwwwwwwww','wnwwnwwnw','wwwwwwwww','wwwwwwwww','.ww......','.w.......'],
    oi:     ['wwwwwwwww', 'wnwnwwnww', 'wnnnwwnww', 'wnwnwwwww', 'wnwnwwnww', 'wwwwwwwww', '.ww......', '.w.......'],
    coracao:['wwwwwwwww', 'wwrrwrrww', 'wwrrrrrww', 'wwwrrrwww', 'wwwwrwwww', 'wwwwwwwww', '.ww......', '.w.......'],
    nota:   ['wwwwwwwww', 'wwwwwnnww', 'wwwwwnwnw', 'wwnnnwwww', 'wwnnnwwww', 'wwwwwwwww', '.ww......', '.w.......'],
    cafe:   ['wwwwwwwww', 'wwwswswww', 'wwmmmmmww', 'wwmmmmwmw', 'wwwmmmwww', 'wwwwwwwww', '.ww......', '.w.......'],
    comida: ['wwwwwwwww', 'wwwwgmwww', 'wwrrgrrww', 'wwrrrrrww', 'wwwrrrwww', 'wwwwwwwww', '.ww......', '.w.......'],   // a maçã
    zz:     ['wwwwwwwww', 'wnnnnwwww', 'wwwnwwwww', 'wwnwwnnnw', 'wnnnnwnww', 'wwwwwnnnw', '.ww......', '.w.......'],   // um Z grande e um z
    alerta: ['wwwwwwwww', 'wwwwrwwww', 'wwwwrwwww', 'wwwwrwwww', 'wwwwwwwww', 'wwwwrwwww', '.ww......', '.w.......'],
    wc:     ['wwwwwwwww', 'wnwwwnwnn', 'wnwnwnwnw', 'wnwnwnwnw', 'wwnwnwwnn', 'wwwwwwwww', '.ww......', '.w.......'],   // "WC" em azul
    eca:    ['wwwwwwwww', 'wwgwwgwgw', 'wgwwgwgww', 'wwgwwgwgw', 'wgwwgwgww', 'wwwwwwwww', '.ww......', '.w.......'],   // o fedor (zeladoria.js)
    quebrada: ['wwwwwwwww', 'wwrwwwrww', 'wwwrwrwww', 'wwwwrwwww', 'wwwrwrwww', 'wwrwwwrww', 'wwwwwwwww', '.ww......', '.w.......'],   // o X vermelho
    pergunta: ['wwwwwwwww', 'wwwnnnwww', 'wwnwwwnww', 'wwwwwnwww', 'wwwwnwwww', 'wwwwwwwww', 'wwwwnwwww', 'wwwwwwwww', '.ww......', '.w.......'],   // tucaninho: esperando resposta
    relogio:  ['wwwwwwwww', 'wwwaaawww', 'wwawnwaww', 'wawwnwwaw', 'wawwnnwaw', 'wwawwwaww', 'wwwaaawww', 'wwwwwwwww', '.ww......', '.w.......'],   // tucaninho: esperando aprovação
    nuvem:    ['wwwwwwwww', 'wwwsswwww', 'wwssssssw', 'wssssssss', 'wwwwrwwww', 'wwwrrwwww', 'wwwwrwwww', 'wwwwwwwww', '.ww......', '.w.......']};   // tucaninho: erro (nuvem com raio)
  var CORES_BALAO = { w: '#fff4dc', r: '#e8574a', n: '#3d4f9e', m: '#8a5a3a', s: '#b5bccc', g: '#4f9a4a', a: '#f5b83d' };
  function balao(c, tipo, x, y) {
    var g = ICONES[tipo]; if (!g) return;
    sprite(c, g, CORES_BALAO, x, y, false);
  }

  /* ---------- Veículos ---------- */
  var CARRO = [
    '.......CCCCCCCCCC...........',
    '......CwwwwCwwwwwC..........',
    '.....CwwwwwCwwwwwwC.........',
    '..CCCCCCCCCCCCCCCCCCCCCCC...',
    '.CLLLLLLLLLLLLLLLLLLLLLLLCY.',
    'RCCCCCCCCCCCCCCCCCCCCCCCCCY.',
    '.DDDDDDDDDDDDDDDDDDDDDDDDDD.',
    '...WWW..............WWW.....',
    '..WhhW..............WhhW....',
    '...WWW..............WWW.....'];
  var VAN = [
    '....CCCCCCCCCCCCCCCCCCCCC.....',
    '...CCCCCCCCCCCCCCCCCCCwwwC....',
    '...CCCCCCCCCCCCCCCCCCCwwwwC...',
    '...CCCCCCCCCCCCCCCCCCCwwwwwC..',
    '...AAAAAAAAAAAAAAAAAAACCCCCCC.',
    '...CCCCCCCCCCCCCCCCCCCCCCCCCY.',
    '..RCCCCCCCCCCCCCCCCCCCCCCCCCY.',
    '...DDDDDDDDDDDDDDDDDDDDDDDDDD.',
    '.....WWW............WWW.......',
    '....WhhW............WhhW......',
    '.....WWW............WWW.......'];
  var MOTO = ['....AAA.....', '....AAA.....', '..sss.......', '..CCCCw.....', '.CCCCCCCCC..', 'WW.....WW...', 'WhW...WhW...', 'WW.....WW...'];
  var PINTURAS = ['#e8574a', '#f5b83d', '#4ade80', '#5fa8ff', '#fff4dc', '#ff7a8a', '#c38bff'];
  function veiculo(c, tipo, x, rodas, esquerda, v, noite, agora) {
    var cor = PINTURAS[v % PINTURAS.length];
    var linhas = tipo === 'van' ? VAN : tipo === 'moto' ? MOTO : CARRO;
    // as rodas giram: o miolo da calota alterna
    var gira = Math.floor((agora || 0) / 90) % 2;
    var cores = paleta('v' + tipo + (v % PINTURAS.length) + gira + !!noite, function () { return { C: tipo === 'moto' ? '#e8574a' : cor, L: clarear(tipo === 'moto' ? '#e8574a' : cor), D: escurecer(cor), w: '#9fd3ff', W: '#1b1a2b',
      h: gira ? '#9aa3b8' : '#5b6275', R: '#ff4f4f', Y: noite ? '#fff1a8' : '#ffe9a0', A: '#f5b83d', s: '#f2c9a0' }; });
    var sobe = tipo === 'moto' ? 0 : (Math.floor((agora || 0) / 260 + v) % 7 === 0 ? 1 : 0);   // um solavanco de vez em quando
    c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x + 2, rodas, linhas[0].length - 4, 1);
    sprite(c, linhas, cores, x, rodas - linhas.length - sobe, esquerda);
    if (noite && tipo !== 'moto') {  // farol na rua
      c.fillStyle = 'rgba(255,236,150,.32)';
      var fx = esquerda ? x - 18 : x + linhas[0].length - 1;
      c.fillRect(fx, rodas - 6, 18, 4);
    }
  }
  function clarear(hex) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgb(' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) { return Math.round(v + (255 - v) * 0.3); }).join(',') + ')';
  }

  // marcador de quem espera você: 4 cantoneiras em L (braço de 3 blocos) em volta da caixa [x0, y0, x1, y1] do boneco
  // (inclusiva), na cor por dentro e com o contorno escuro em volta (os pixels a até e dela, em cruz). e: o tamanho do
  // bloco em pixels do mundo (a vista geral engrossa); abre: 1 afasta as cantoneiras um bloco (o pulso). fillRect inteiro
  function cantoneiras(c, x0, y0, x1, y1, escura, cor, e, abre) {
    e = Math.max(1, Math.round(e || 1));
    var d = (abre ? 1 : 0) * e, L = 3 * e, X0 = x0 - d, Y0 = y0 - d, X1 = x1 + d, Y1 = y1 + d, faixa = {}, contorno = {}, k, i, j;
    var marcar = function (x, y, w, h) { for (i = 0; i < w; i++) for (j = 0; j < h; j++) faixa[(x + i) + ',' + (y + j)] = [x + i, y + j]; };
    marcar(X0, Y0, L, e); marcar(X0, Y0, e, L);                       // em cima à esquerda
    marcar(X1 - L + 1, Y0, L, e); marcar(X1 - e + 1, Y0, e, L);       // em cima à direita
    marcar(X0, Y1 - e + 1, L, e); marcar(X0, Y1 - L + 1, e, L);       // embaixo à esquerda
    marcar(X1 - L + 1, Y1 - e + 1, L, e); marcar(X1 - e + 1, Y1 - L + 1, e, L);   // embaixo à direita
    for (k in faixa) for (i = -e; i <= e; i++) for (j = Math.abs(i) - e; j <= e - Math.abs(i); j++) {
      var q = (faixa[k][0] + i) + ',' + (faixa[k][1] + j);
      if (!faixa[q]) contorno[q] = [faixa[k][0] + i, faixa[k][1] + j];
    }
    c.fillStyle = escura;
    for (k in contorno) c.fillRect(contorno[k][0], contorno[k][1], 1, 1);
    c.fillStyle = cor;
    for (k in faixa) c.fillRect(faixa[k][0], faixa[k][1], 1, 1);
  }

  window.Sprites = { cantoneiras: cantoneiras, gente: gente, terminal: terminal, tucano: tucano, ehTucano: ehTucano, familia: familiaDe, corSetor: corSetor, bichinho: bichinho, veiculo: veiculo, balao: balao, larguras: { carro: 28, van: 30, moto: 12 } };
})();
