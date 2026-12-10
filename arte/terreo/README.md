# Arte do térreo

Seis peças originais foram desenhadas com as primitivas de superfície do Pixelcore 0.2.0, na escala nativa do mapa. `gerar.mjs` grava RGBA sem interpolação em `pecas/`. A cor armazenada é a do material; o Canvas 2D do aplicativo continua responsável por escurecer a cena e acender as janelas e as arandelas. Não há dependência do motor Pixelcore no aplicativo.

| Nome no atlas | Arquivo | Dimensão |
| --- | --- | --- |
| fachada_porta | porta.png | 24 × 26 |
| fachada_janela | janela.png | 22 × 27 |
| fachada_arandela | arandela.png | 8 × 20 |
| fachada_floreira | floreira.png | 26 × 18 |
| recepcao | recepcao.png | 37 × 21 |
| banco | banco.png | 36 × 22 |

A arte anterior, PixelLab e outras peças desenhadas em código continuam no tema. O texto de licença histórico do atlas permanece compatível com consumidores existentes: as peças Pixelcore também são arte própria desenhada em código. O tema padrão aplica estas seis imagens; uma pasta de origem explicitamente diferente continua independente.

Para regenerar, com Node 22 e Pixelcore 0.2.0 instalado em `~/.codex/skills/pixelcore` (ou `PIXELCORE_ROOT`):

```sh
node arte/terreo/gerar.mjs
python3 ferramentas/montar_tema.py
python3 -B -m unittest test_montar_tema test_temas
node test_entrega_predio_vivo.js
```

A prova de composição foi feita fora da árvore versionada, em `/tmp/firmopolis-terreo-arte/`; é um estudo de massas e luz, não uma imagem exportada para o jogo. Na prévia do aplicativo, com dados fictícios e câmera fixada, o poste pode ficar em frente à porta, comportamento já presente no posicionamento do mapa. A porta continua visível dos lados; a composição do poste não foi modificada nesta frente.
