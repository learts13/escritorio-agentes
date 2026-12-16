# DESIGN.md · Firmópolis

A biblioteca de UI em pixel do Firmópolis: os tokens e as cinco peças (botão, chip, placa, folha de baixo e badge) que toda tela nova usa. Quem decide é este arquivo; a fonte dos valores é o `:root` do `static/estilo.css` (e, no canvas, o `static/mapa.js`).

## Princípios

- **Pixel de verdade.** Cantos retos ou em degrau, sombra dura sem desfoque, relevo em bisel de 3 px. Nada de `border-radius`, sombra borrada ou degradê liso em luz (luz é em 3 degraus duros).
- **Escala inteira.** Canvas e sprites só em 1x, 2x, 3x, 4x…; fora disso o pixel borra. Texto do canvas sai em Silkscreen ou Pixeloid, com contorno escuro de 1 px.
- **Movimento curto e em degraus.** `steps()` no CSS e quadros fixos no canvas (2 a 6 quadros, 50 a 700 ms). Com `prefers-reduced-motion: reduce`, tudo para no primeiro quadro (o `estilo.css` zera as animações e o canvas recebe `t = 0`).
- **Cor de estado não segue a marca.** Âmbar = esperando você, azul = pergunta, verde = trabalhando. A cor da marca (`--destaque`) só vai no botão principal, no item ativo e no foco.
- **Sempre um texto junto da cor.** Nenhum estado depende só da cor (o selo tem "!" ou "?", o chip tem o nome).

## Tokens

| Grupo | Token | Valor | Uso |
|---|---|---|---|
| Fundo | `--fundo` / `--lateral` | `#14141a` / `#101015` | página e barra lateral |
| Cartão | `--cartao` / `--cartao2` / `--cartao3` | `#1c1c22` / `#26262e` / `#2f2f39` | cartão, botão neutro, escolhido |
| Texto | `--texto` / `--suave` / `--creme` | `#e9e3d4` / `#b5ae9e` / `#fff4dc` | corpo (14,3:1 sobre `--fundo`), secundário (7,7:1 sobre `--cartao`), títulos |
| Marca | `--destaque` | `#f5b83d` (troca no Personalizar) | botão principal, ativo, foco; o texto dele é `--destaque-texto`, calculado pelo contraste |
| Estado | `--ambar` / `--azul` / `--verde` | `#e0a84a` / `#5cc4ea` / `#5fc48a` | com o `-fundo` e o `-texto` de cada um |
| Acento | `--indigo` / `-claro` / `-escuro` | `#3d4f9e` / `#5468bf` / `#2c3a78` | Simulação, HUD índigo |
| HUD | `--hud` | `rgba(16,16,21,.92)` | fundo das peças sobre o mapa |
| Relevo | `--relevo`, `--relevo-neutro`, `--relevo-ambar`, `--relevo-indigo` | `inset ±3px` | o bisel dos botões e selos |
| Sombra | `--sombra-dura` | `6px 6px 0 rgba(0,0,0,.45)` | cartões e painéis flutuantes |
| Forma | `--pixel` / `--degrau` | `4px` / `polygon(...)` | o canto em degrau |
| Toque | `--ctl` | 44 px no toque, 32 px com mouse no computador | altura mínima de todo controle |
| Tempo | `--rapido` / `--medio` | `120ms steps(3, end)` / `200ms cubic-bezier(.16, 1, .3, 1)` | hover e entrada de painel; o cartão do agente sobe em `160ms steps(4, end)` |
| Fonte | `--fonte-pixel` | Pixeloid | títulos, HUD e rótulos; o corpo é Figtree |

## Peças

### Botão (`.botao`)
- Principal: fundo `--destaque`, texto `--destaque-texto`, `--relevo`. Um por tela.
- Secundário (`.botao.secundario`): `--cartao2` com `--relevo-neutro`. Perigo: `.botao.perigo`.
- Altura `--ctl`, canto reto, hover sobe 2 px, clique afunda (`inset 3px 3px 0`). Foco: contorno de 2 px em `--destaque`.

### Chip (`.chip`)
- 22 px de altura, led quadrado de 6 px na cor do estado e o nome do estado. `trabalhando` 6,6:1, `aprovacao` 6,9:1, `pergunta` 7,5:1 (fundo `-fundo`, texto `-texto` do estado).

### Placa (canvas: `Mapa.pintarPlaca`)
- A placa da sala em pixel: moldura `#1b1a26`, face na cor da sala, brilho e sombra de 1 px, quatro parafusos, ícone 8x8 e o nome em Silkscreen maiúsculo (tinta clara ou escura pelo contraste). Mora no `mapa.js` (`Mapa.pintarPlaca`, com `Mapa.ICONES`, `corDaSala` e `iconeDaSala`) e é a mesma no mapa (o `app.js` cola o contador "na mesa x/y" ao lado) e no Modo construção. Nenhum rótulo de sala em outro estilo.
- **Sala de time ou de projeto** (chave `time:…`): variante da mesma placa, com moldura de latão, rebites e um **emblema 10×10** no lugar do ícone 8x8. O emblema é gerado do nome (`Mapa.identidadeDaSala` e `Mapa.pintarEmblema`): forma-base (escudo, hexágono, redondo ou bandeira), motivo no centro e a mesma cor de destaque do tapete/filete. É determinístico, desenhado em código na grade e no contorno das quatro famílias, e aparece igual no mapa, na lista e no resumo da sala. Sala comum (recepção, reunião, cozinha, banheiro) continua com o ícone do tipo; o contador "na mesa x/y" continua no time.
- Nas telas HTML, a placa equivalente é a do "Com convite" da visita (`visita.css`).

### Folha de baixo (celular)
- No celular, o painel do Mundo e da visita vira uma folha presa embaixo da cena, com um puxador de pixel e **uma** ação principal logo depois do estado.
- A ajuda longa fica sempre recolhida em `<details>` ("Como explorar", 44 px, seta ▾/▴), no computador e no celular: o painel mostra o título, uma frase de estado e a ação.

### Badge / selo (`.selo-vivo`, `.lat-n`, contador do HUD)
- Selo do HUD: `--hud` com relevo, Pixeloid, mínimo de 36 px. O "! Esperando você N" só aparece com N > 0.
- Contador: número em Pixeloid sobre caixa escura; na placa da sala, verde com alguém na mesa e cinza sem ninguém.

## Canvas (mapa, bairro, cidade e Brasil)
- Luz: `brilho()` em 3 degraus (discos de alfa 1, ⅔ e ⅓), farol em cone de colunas de 1 px, janela acesa em 2 tons.
- Anel de seleção do agente: elipse vazada na cor da marca com sombra de 1 px, 2 quadros de 400 ms.
- Transição do Mundo: cortina em pontilhado Bayer de blocos inteiros, 6 degraus de 50 ms para fechar e 6 para abrir (um degrau por quadro, no mínimo).
- Confete da tarefa concluída: 24 papéis de 1 px em 3 cores (`#facc15`, `#22d3ee`, `#f43f5e`) saindo de cima da mesa. Aprovação pendente: a sala tinge de âmbar a 10% com um filete de 2 px no alto, 700 ms aceso e 700 ms apagado.
- Nomes no mapa do Brasil: Silkscreen com contorno de 1 px `#120e16`, sempre opacos (o contorno só funciona sem transparência). Vizinho `#e6dcc4`: 14:1 sobre o contorno; em todo fundo, a letra ou o contorno ≥ 4,5:1.
- Modo construção: o palco tem a proporção do prédio (`--ar`), então o mapa inteiro encosta no topo e na base, sem tarja; no celular, o zoom fica numa faixa de 56 px embaixo do mapa.

## Conferência antes de entregar
- 390x844 e 1440x900, de dia e de noite, sem erro de console.
- Contraste: texto ≥ 4,5:1 (texto grande e peça de interface ≥ 3:1), conferido com `wcag-color-verification`.
- Teclado: tudo alcançável por Tab, foco visível, Esc fecha o que abriu.
