# Firmópolis • Landing page

## Público e objetivo
Quem coordena agentes no computador ou no celular precisa reconhecer o seu fluxo de trabalho, ver o mapa e decidir se instala a aplicação. Projeto independente da Dev Maniac's. O escritório acompanha os agentes sem consumir tokens. A infraestrutura fica com quem instala.

## Direção visual
Landing page em HTML, CSS e JS puro. V8 M4 D4. A fachada ao anoitecer usa o prédio do ícone como personagem. O visitante passa da ilustração para imagens reais da aplicação em modo demonstração. Usar apenas dados de demonstração nas imagens.

```design-tokens
fonts: Figtree, Pixeloid, monospace
colors: #0e1430, #0b1024, #141d39, #263456, #fff7e6, #dce3f4, #b7c3dd, #ffc54d, #ffdd86, #c98a1e, #111936, #39476c, #202d50, #ffffff
radii: 0, 4px, 8px, 12px, 16px
```

## Tipografia, cor e composição
A fonte Figtree conduz os títulos e o texto de 17 px. A fonte Pixeloid marca a identidade, o destaque no título e as falas. Âmbar para ações, links e estados ativos. Tons de azul para a noite e as divisórias. Margens e intervalos em múltiplos de 4 px, conteúdo de até 1200 px e seções de 56 a 96 px de respiro. No celular, a ilustração passa para baixo do texto.

## Interação e movimento
Controles nativos, foco visível, legendas do tour e imagens estáticas quando há preferência por movimento reduzido. Os moradores e a rua usam os sprites originais. A arte da capa é ilustrativa, gerada a partir do ícone do projeto.

## Decisões
- 11/12/2026 • Proposta avaliada em separado. Agrupar as cenas por assunto para evitar uma rolagem obrigatória por todos os andares. Preservar acesso por âncoras, comandos, links de instalação e integrações.
- 11/12/2026 • A fachada mantém a leitura de cima a baixo no celular. Os cinco personagens são desenhados pela biblioteca original de sprites sobre a calçada. O encontro termina em 4,4 segundos e se repete ao tocar no mascote. As capturas das cenas podem ser ampliadas em resolução original.
- 11/12/2026 • Helbert aprovou a página. A proposta está em `site/index.html`. A imagem `img/firmopolis-ao-anoitecer.webp` e os arquivos `landing.css` e `landing.js` complementam os recursos compartilhados com a página de novidades.

## Verificação e publicação
Servir a pasta `site` por HTTP e conferir o menu, o tour com legenda, as cenas, a ampliação e o comando de instalação em 1440 × 900 e 390 × 844. Quando alterar CSS ou JavaScript, atualizar a versão na URL do arquivo, pois o site utiliza cache imutável. Publicar os recursos antes de substituir a home.
