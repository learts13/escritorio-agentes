# Cinco fontes, uma firma

## Texto sugerido para o X

Quem precisa de você agora? 👀

No Firmópolis 3.0, agentes.chat, Maestri, Tucano, MausBot e OpenBot dividem o mapa.

Na sala de reunião, Lia propõe e Bento questiona. Rodamos esse debate com Gemma 3 4B local.

🏢 https://firmopolis.devmaniacs.com.br/

## Materiais

- [Trailer para o X e o site](../../site/midia/cinco-fontes.mp4) · 55 s · 1280 × 720 · [legendas](../../site/midia/cinco-fontes.vtt)
- [Corte vertical](social/firmopolis-vertical.mp4) · 55 s · 720 × 1280
- [Teaser](social/firmopolis-teaser.mp4) · 15 s · 1280 × 720
- [Imagem de divulgação](social/firmopolis-x.png) · 1280 × 720

Texto alternativo para a imagem — A sede do Firmópolis iluminada à noite. Na calçada estão o bichinho do agentes.chat, o terminal do Maestri, o tucaninho do Tucano, o ratinho do MausBot e o robô de cobre do OpenBot.

O trailer tem textos na tela, trilha instrumental original e efeitos sintetizados. Os escritórios e as contas são fictícios. As telas de MausBot e OpenBot mostram a preparação do envio em ambiente de teste. O debate usa capturas de uma execução real de Gemma 3 4B com uma questão fictícia. A seleção de clientes externos demonstra configuração, sem cobrança ou execução de contas pagas.

## Reprodução

Da raiz do repositório, com Python 3, Pillow com suporte a fontes variáveis e WebP, NumPy e FFmpeg com libx264 e AAC. As capturas em `quadros` foram feitas pelos testes de interface da mesa e do debate. A prancha de sprites pode ser regenerada com Node, Playwright e Chromium pelo script `arte/campanha/sprites.mjs`, que grava em `.previa/campanha`. O render usa a cópia versionada.

```sh
python3 arte/campanha/filme.py prova
python3 arte/campanha/filme.py x
python3 arte/campanha/filme.py vertical
python3 arte/campanha/filme.py teaser
```

Confira a saída em `.previa/campanha` antes de atualizar os arquivos de distribuição. Os dois filmes de 55 segundos compartilham o áudio, então rode os comandos em sequência. As fontes Figtree e Silkscreen estão em `static/fontes` com a licença OFL.
