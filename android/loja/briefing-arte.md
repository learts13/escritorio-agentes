# Briefing para o Time Criativo · arte da ficha da Play

Projeto: Firmópolis (app Android, pacote br.com.devmaniacs.firmopolis). Pedido do Maestro em 28/11/2026.

## O que entregar
1. **Ícone da loja**: PNG 32 bits, **512x512**, até 1 MB, **sem transparência nos cantos** (a Play arredonda sozinha:
   não desenhe cantos redondos nem sombra). Base: `static/icone-mascara-512.png` (o prédio azul de óculos sobre o
   amarelo #F5B83D). Pode refinar o pixel art, mas o prédio precisa continuar reconhecível com o ícone do app no aparelho.
   Deixe o desenho dentro do círculo central de ~66% (a Play e o launcher recortam).
2. **Gráfico de recursos (feature graphic)**: PNG ou JPEG, **1024x500**, até 15 MB, sem transparência. Mostra o
   prédio da Firmópolis em pixel art com os agentes nas mesas (pode partir das capturas em
   `/home/dm/projetos/firmopolis-pixellab-cenas/android-qa/` e da arte em `static/tema/` e `static/mundo/`), com o nome
   **Firmópolis** em Pixeloid Sans (`static/fontes/PixeloidSans.woff2`). Nada importante nos 15% de cada borda (a
   Play sobrepõe o botão de vídeo e corta em telas pequenas).

## Identidade
- Cores: noite #0F0F0E / #14141A, grafite #1C1C22, amarelo da marca #F5B83D, creme #FFF4DC, céu noturno
  #0F1024 → #2B2A52. Estados: verde #5FC48A (trabalhando), âmbar #E0A84A (esperando você).
- Tipos: Pixeloid Sans nos títulos, Figtree no texto.
- Estilo: pixel art nítido (sem suavizar), cantos em degrau, sombra dura sem desfoque.

## Regras da Play (não reprovar a ficha)
- Sem moldura de aparelho falsa, sem selos ("nº 1", "melhor app"), sem preço, sem chamada para baixar, sem logos de
  outras lojas ou do Google, sem texto que prometa o que o app não faz.
- O texto do gráfico, se houver, só "Firmópolis" e no máximo uma frase curta ("Seus agentes de IA, ao vivo").
- Nada de personagens, marcas ou arte de terceiros.

## Onde salvar
`/home/dm/projetos/firmopolis-pixellab-cenas/android-qa/loja-icone-512.png` e
`/home/dm/projetos/firmopolis-pixellab-cenas/android-qa/loja-recurso-1024x500.png`. Avise o Maestro ao entregar.
