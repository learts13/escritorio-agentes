// Sem JavaScript as cenas seguem legíveis em sequência.
(() => {
  const cenas = [...document.querySelectorAll('.cena')];
  const seletor = document.querySelector('.seletor');
  const lista = seletor.querySelector('select');
  const [anterior, proxima] = seletor.querySelectorAll('button');
  const modos = document.querySelector('.modos');
  const botoes = [...modos.querySelectorAll('button')];

  function mostrarCena(indice) {
    lista.selectedIndex = (indice + cenas.length) % cenas.length;
    cenas.forEach((cena, i) => { cena.hidden = i !== lista.selectedIndex; });
  }

  function mostrarLugar(id) {
    for (const botao of botoes) {
      const lugar = document.getElementById(botao.getAttribute('aria-controls'));
      lugar.hidden = lugar.id !== id;
      botao.setAttribute('aria-pressed', String(!lugar.hidden));
    }
  }

  cenas.forEach(cena => lista.add(new Option(cena.dataset.nome, cena.id)));
  lista.addEventListener('change', () => mostrarCena(lista.selectedIndex));
  anterior.addEventListener('click', () => mostrarCena(lista.selectedIndex - 1));
  proxima.addEventListener('click', () => mostrarCena(lista.selectedIndex + 1));
  for (const botao of botoes) {
    botao.addEventListener('click', () => mostrarLugar(botao.getAttribute('aria-controls')));
  }
  seletor.hidden = modos.hidden = false;
  mostrarCena(0);
  mostrarLugar('mundo');

  // Links antigos e atalhos das integrações podem apontar a uma cena recolhida.
  function abrirDestino(hash) {
    const alvo = document.getElementById(hash.slice(1));
    if (alvo?.matches('details')) { alvo.open = true; return; }
    if (alvo?.matches('.cena')) mostrarCena(cenas.indexOf(alvo));
    else if (alvo?.matches('.lugar')) mostrarLugar(alvo.id);
    else return;
    alvo.closest('section').scrollIntoView();
  }
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', () => abrirDestino(link.hash));
  });
  window.addEventListener('hashchange', () => abrirDestino(location.hash));
  abrirDestino(location.hash);

  const video = document.querySelector('.tv-video');
  document.querySelector('.assistir').addEventListener('click', () => {
    video.play().catch(() => video.focus());
  });

  // A captura em resolução original permite ler os detalhes do mapa no celular.
  const ampliacao = document.querySelector('.ampliacao');
  const foto = ampliacao.querySelector('img');
  if (ampliacao.showModal) {
    document.querySelectorAll('.cena figure img, #mesa figure img').forEach(img => {
      const abrir = document.createElement('button');
      abrir.type = 'button';
      abrir.className = 'ampliar';
      abrir.setAttribute('aria-label', 'Ampliar imagem. ' + img.alt);
      abrir.setAttribute('aria-haspopup', 'dialog');
      img.replaceWith(abrir);
      abrir.append(img);
      abrir.addEventListener('click', () => {
        foto.src = img.src;
        foto.alt = img.alt;
        ampliacao.showModal();
        foto.parentElement.scrollLeft = 0;
      });
    });
    ampliacao.addEventListener('click', e => {
      if (e.target === ampliacao) ampliacao.close();
    });
  }

  const horarios = document.querySelector('#fachada .previsao');
  const fachada = document.querySelector('#fachada img');
  const noite = { src: fachada.src, alt: fachada.alt };
  const dia = { src: 'img/fachada-dia.png', alt: 'Fachada de dia, com a porta de vidro e a marquise de frente para a calçada.' };
  horarios.hidden = false;
  horarios.querySelectorAll('button').forEach(botao => {
    botao.addEventListener('click', () => {
      const vista = botao.dataset.fachada === 'dia' ? dia : noite;
      fachada.src = vista.src;
      fachada.alt = vista.alt;
      fachada.closest('.ampliar')?.setAttribute('aria-label', 'Ampliar imagem. ' + vista.alt);
      for (const opcao of horarios.querySelectorAll('button')) {
        opcao.setAttribute('aria-pressed', String(opcao === botao));
      }
    });
  });

  const campainha = document.querySelector('.campainha');
  const balao = document.querySelector('.balao');
  const falas = ['Entra, a firma é sua!', 'Aceita um café?', 'Quem pediu pizza?', 'Tem vaga na sinuca!'];
  let vez = 0;
  let tempo;
  // Encontro curto na calçada, com os mesmos personagens do mapa.
  const calcada = document.querySelector('.calcada');
  const contexto = calcada.getContext('2d');
  const reduzir = matchMedia('(prefers-reduced-motion: reduce)');
  let quadro;
  function encontro() {
    if (!window.Sprites) return;
    cancelAnimationFrame(quadro);
    const inicio = performance.now();
    function desenhar(agora) {
      const t = reduzir.matches ? 4400 : Math.max(0, agora - inicio);
      const caminho = Math.min(1, t / 3000);
      const passo = Math.floor(t / 160) % 4;
      const acao = caminho < 1 ? 'andar' : 'acenar';
      contexto.clearRect(0, 0, calcada.width, calcada.height);
      const avanco = Math.round(38 * caminho);
      Sprites.bichinho(contexto, 2 + avanco, 31, passo, false, 7, t, acao);
      Sprites.terminal(contexto, 36 + avanco, 31, passo, false, 2, t, acao);
      Sprites.tucano(contexto, 101, 30, passo, true, 3, t, 'acenar', { provedor: 'Tucano' });
      Sprites.terminal(contexto, 168 - avanco, 31, passo, true, 4, t, acao, { provedor: 'MausBot' });
      Sprites.terminal(contexto, 198 - avanco, 31, passo, true, 5, t, acao, { provedor: 'OpenBot' });
      if (t < 4400) quadro = requestAnimationFrame(desenhar);
    }
    desenhar(inicio);
  }
  encontro();
  campainha.hidden = false;
  campainha.addEventListener('click', () => {
    encontro();
    balao.textContent = falas[vez++ % falas.length];
    balao.classList.add('mostrar');
    clearTimeout(tempo);
    tempo = setTimeout(() => balao.classList.remove('mostrar'), 2600);
  });
})();
