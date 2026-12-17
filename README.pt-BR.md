> [🇺🇸 English](./README.md) | 🇧🇷 Português (Brasil)

<div align="center">

# Firmópolis

### Um escritório em pixel art, ao vivo, para o seu time do [agentes.chat](https://agentes.chat) e para os terminais do seu computador

*Antes chamado Escritório de agentes. Agora junta também o Escritório Vivo.*

**Veja quem está na mesa, quem joga sinuca na sala comunal e quem espera a sua aprovação. Só leitura (fora do modo opcional de responder), a cada 30 segundos, sem IA e sem gastar tokens.**

[![Licença: AGPL-3.0](https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-blue)](./LICENSE)
![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776ab?labelColor=1a1a1d)
![Sem build](https://img.shields.io/badge/front--end-JS%20puro%20%2B%20canvas-f7df1e?labelColor=1a1a1d)
[![Feito para o agentes.chat](https://img.shields.io/badge/feito%20para-agentes.chat-f5b83d?labelColor=1a1a1d)](https://agentes.chat)

**Docker / Coolify em ARM64:** veja o [guia de deploy privado](./COOLIFY.md).

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/screenshots/01-escritorio-dia.png">
  <img src="./docs/demo.gif" alt="Demonstração animada do escritório no modo demonstração, com agentes fictícios: o mapa em pixel art de dia, com agentes andando e trabalhando; a câmera aproxima de um agente com um balão de pergunta '?'; depois o cursor vai até um pedido da lista Esperando você (um clique leva até esse agente). Legendas curtas explicam cada passo." width="900">
</picture>

[Já usa o Maestri?](#já-usa-o-maestri) · [Recursos](#recursos) · [Capturas](#capturas) · [Instalar](#instalar) · [Andares](#andares-vários-workspaces-no-mesmo-prédio) · [Equipe](#equipe) · [Personalizar](#personalizar-white-label) · [Vida social](#vida-social) · [Zeladoria](#zeladoria) · [Rádio da firma](#rádio-da-firma) · [Modo construção](#modo-construção) · [Modo TV](#modo-tv) · [Modo apresentação](#modo-apresentação) · [App instalável](#app-instalável-pwa) · [Visitantes](#visitantes) · [Visitas por convite](#visitas-por-convite) · [Ponte local](#ponte-local-os-terminais-deste-computador) · [Jornal](#jornal) · [Time-lapse](#time-lapse) · [Avisar no celular](#avisar-no-celular) · [Segurança](#segurança) · [Arquitetura](#arquitetura) · [Desenvolvimento](#desenvolvimento) · [Histórico de mudanças](./CHANGELOG.pt-BR.md) · [Contribuir](./CONTRIBUTING.md) · [Código de conduta](./CODE_OF_CONDUCT.md)

🎬 **[Vídeo de lançamento](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2026.11.06)** (narração em português do Brasil, com legenda), anexado à release. 🌎 **[Vídeo do mundo e das visitas](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.3.0)** (1.3.0), também narrado e com legenda.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/screenshots/13-greve-plaquinhas.png">
  <img src="./docs/novidades.gif" alt="Trecho animado das novidades, no modo demonstração com agentes fictícios: uma greve na sala comunal, com todo mundo sentado no chão segurando plaquinhas de papelão; uma briga no Ringue que termina com a faixa 'VENCEU' e a plateia em volta; o pedido entregue (o motoboy da pizza na rua e a turma comendo na frente do ringue); e o editor do modo construção, onde se pintam as salas e se arrastam e espelham os móveis. As legendas em português ficam gravadas na imagem." width="600">
</picture>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/screenshots/19-mundo-brasil.png">
  <img src="./docs/mundo.gif" alt="Trecho animado do mundo e das visitas, com dados fictícios: o globo em pixel art girando à noite; o mapa do Brasil com as miniaturas das capitais; o zoom no mapa; o Rio de Janeiro visto de cima, com o Cristo e a orla; São Paulo na noite de Natal; e a página da visita por convite, com a sala de reunião e a conversa" width="100%">
</picture>

</div>

---

## O que é

O Firmópolis é uma página web pequena, que você mesmo hospeda, e que transforma o seu workspace do agentes.chat num escritório vivo. Ele lê o agentes.chat pelo conector de apps externos (MCP, escopo OAuth **só de leitura**; escrita só se você ligar o modo `"responder"`) a cada 30 segundos e desenha o seu time como pessoas em pixel art, num prédio que se monta sozinho a partir dos seus times.

Com a [ponte local](#ponte-local-os-terminais-deste-computador), opcional, o mapa mostra também os terminais do seu computador (Claude Code, Codex, agy, OpenCode, MiniMax e Maestri), sem que esses dados passem pelo servidor. No prédio vivem três espécies: os **bichinhos de feltro** são os agentes do agentes.chat, os **terminaizinhos** são os terminais deste computador e a **gente** são você e as visitas.

Ver o mapa **não chama nenhum modelo de IA** e não gasta tokens. Os envios opcionais ao MausBot e ao OpenBot podem consumir créditos no provedor. Na integração com o agentes.chat, você aprova no próprio serviço e pode responder pelo escritório se ativar o modo `"responder"`.

**Para quem é:** times e empresas que rodam agentes no [agentes.chat](https://agentes.chat) e querem uma visão rápida e divertida do time: numa TV na parede, num segundo monitor ou no celular. É white-label: qualquer empresa instala a sua cópia e põe a própria marca.

## Já usa o Maestri?

Se o seu dia roda no [Maestri](https://www.themaestri.app/pt-br), o Firmópolis entra pela [ponte local](#ponte-local-os-terminais-deste-computador), e, por padrão, os dados dos terminais não passam pelo servidor (o espelho é opcional).

- **Salas por workspace:** com a ponte ligada, cada workspace do Maestri em uso ganha sozinho uma sala no prédio, sob a placa "Projetos", e os terminais dele trabalham lá. A sala é só de exibição: não vai ao servidor nem ao modo construção.
- **Observação, não controle:** a ponte lê o estado local e o prédio desenha; nada chama modelo nem gasta token. O padrão é só olhar.
- **Permitir ou Negar:** nos terminais de Claude Code, Codex e OpenCode (inclusive os que rodam dentro do Maestri), os pedidos de permissão ganham os botões no cartão. O agy e o MiniMax soltos só mostram o estado.
- **Responder a perguntas elegíveis:** o campo **Responder** não aparece em toda espera: só quando ela aceita texto livre, nos terminais do Maestri e no OpenCode. Diálogos de opções e aprovações não ganham o campo; responda no terminal.
- **Remoto é opcional:** decidir pelo celular ou por outra máquina só com `--decidir-remoto`; sem isso, tudo acontece no navegador deste PC.

**Antes de instalar:** a `AGENTES_ORG`, o id da organização do [agentes.chat](https://agentes.chat), é opcional. Sem ela, o agentes.chat fica desligado (aparece como indisponível, sem erro) e o escritório funciona só com a ponte local e o Tucano. O Maestri é uma ferramenta de outro time: a Firmópolis é independente, agradece e aponta para o site oficial, sem parceria oficial.

O passo a passo, com o comando de cada sistema, está em [Ponte local](#ponte-local-os-terminais-deste-computador).

## Recursos

- 🏢 **Prédio montado pelos seus times:** recepção com o seu logo, uma sala por time (cresce com o número de agentes), corredor, sala de reunião, sala comunal, cozinha e banheiro. Agente novo ganha mesa na sala "Novos". São no máximo 6 salas por fileira: os times a mais e as salas do Maestri descem para blocos mais abaixo, com as salas de projeto juntas sob a placa "Projetos".
- 🖥️ **Terminais deste computador:** com a ponte local, cada terminal vira um terminalzinho no mapa. Ocupado, trabalha na sala do time (com o Maestri, cada workspace em uso ganha a sua sala sozinho); quando espera você, vai para a recepção com o "!" ou o "?"; livre, toma café e conversa no corredor com outro terminal livre. A cor diz o programa e o acessório diz o papel (coroa no Maestro, óculos e lupa no Auditor, capacete no Braçal). Terminais de outra máquina chegam pelo espelho, sem túnel (veja [Ponte local](#ponte-local-os-terminais-deste-computador)).
- 🐦 **Tucaninhos:** quem usa o [Tucano](https://tucano.sh) vê os agentes dele no mapa como tucaninhos, na sala Ninho, com o "!" e o "?" de quem espera você. A leitura é ativada com `ponte setup --tucano`. Se também ativar as [respostas com a chave **Falar**](./ponte/README.md#responder-pelo-firmópolis-opcional), você pode responder às perguntas na conversa privada pelo Firmópolis. **Aprovar no Tucano** abre a interface do Tucano para aprovar.
- ✅ **Responder pelo escritório:** os pedidos de permissão do Claude Code, do Codex e do OpenCode ganham **Permitir** e **Negar** no cartão do terminal, e as perguntas dos terminais do Maestri e do OpenCode ganham um campo **Responder**, também no celular (veja [Responder pelo escritório](#responder-pelo-escritório-permitir-ou-negar-de-qualquer-lugar)).
- 📻 **Rádio da firma:** três estações compostas na hora pelo navegador, sem arquivo de áudio, e uma rádio da internet opcional (veja [Rádio da firma](#rádio-da-firma)).
- 🧹 **Zeladoria:** o banheiro suja e é interditado, a faxineira limpa, o zelador conserta o que quebra e o porteiro cuida da entrada (veja [Zeladoria](#zeladoria)).
- 🧑‍💻 **Mapa vivo:** os agentes vão para a mesa e digitam quando recebem tarefa. Livres, jogam sozinhos fliperama, videogame, sinuca, pebolim, pingue-pongue, xadrez, dardos e basquete, tocam piano ou violão, tomam café ou conversam em dupla. Chegam de manhã e vão embora à noite pela porta da frente.
- ✋ **Aprovações num relance:** um "!" ou "?" sobre quem espera a sua aprovação ou resposta, e a lista **"Esperando você"**, com há quanto tempo cada pedido espera. Cada um abre o pedido certo no agentes.chat (aprovar é sempre lá).
- 🎵 **Vida e sons:** 21 poses, jogos em dupla até 3 pontos com torcida, roda de café, "toca aqui", robô aspirador à noite e mais. 45 efeitos de som opcionais, sintetizados no navegador (teclado, conversas em "simlês" com voz própria por agente, jogos, avisos, o ringue e a greve, chuva e trovão), com volume e liga/desliga por categoria. O áudio só começa depois que você interage com a página.
- 🖱️ **Objetos clicáveis** (mouse, toque, ou Tab e Enter): a TV (5 canais), os fliperamas, a jukebox, a cafeteira, o aquário, as luminárias, o quadro de avisos, as plantas, a placa do expediente, o gato, o relógio de parede, a lousa de código, o kanban e o moodboard, o sino das vendas, o placar do ringue e as plaquinhas da greve. A maioria também chama um agente livre. Os jogos (sinuca, pebolim, pingue-pongue, xadrez, dardos, basquete) não são clicáveis: os agentes jogam sozinhos.
- 🌦️ **Hora e clima reais:** dia e noite pelo relógio de verdade, luzes que apagam nas salas vazias e janelas com o céu da hora. Clima real da sua cidade ([Open-Meteo](https://open-meteo.com), sem chave): chuva, garoa, tempestade, neve, neblina, nublado, com vento em rajadas, raio na tempestade e árvores balançando.
- 🎉 **Datas comemorativas:** Natal, Ano Novo (fogos), Carnaval e Páscoa (calculados), Ano Novo Chinês, Halloween, Festa Junina, Independência, Dia do Programador, Diwali e mais, com enfeites, chapéus e falas.
- 🎨 **Personalização:** nome da empresa, cor de destaque e logo pela tela **Personalizar**, e os times montados sozinhos (pelo setor, pelo nome ou pelo papel), com prévia; salas, pisos, paredes, ícones e avatares também no `times.json`.
- 🕹️ **Simulação:** um painel para ver o escritório em outra data, hora ou clima (Natal à noite na neve, por exemplo). Nada é salvo: muda só o endereço daquela aba, e a faixa "Simulação" fica à vista, com "Voltar ao real".
- 🥊 **Vida social:** amizades e rivais, brigas de desenho animado no Ringue com placar semanal, reclamações, fofoca e uma greve que acaba com uma entrega (a pizza de moto, o café, a faixa "Sexta livre aprovada!"...). Iguais em todas as telas e só entre quem está livre (veja [Vida social](#vida-social)).
- 🧱 **Modo construção:** pintar as salas e mover, espelhar, tirar e pôr móveis com o mouse ou o teclado, com desfazer; a planta fica salva no servidor para todos (veja [Modo construção](#modo-construção)).
- 📺 **Modo TV:** tela cheia, tela sempre acesa e um diretor de câmera que corre para os pedidos, as brigas e as greves, com uma faixa de notícias (veja [Modo TV](#modo-tv)).
- 📲 **App e aviso no celular:** instale o escritório na tela de início e receba um aviso quando um agente pedir a sua aprovação ou fizer uma pergunta (veja [App instalável](#app-instalável-pwa) e [Avisar no celular](#avisar-no-celular)).
- 🏬 **Andares:** cada workspace do agentes.chat vira um andar do prédio, cada um na sua cidade, com o tempo e a hora de lá, e o elevador da barra troca de andar (veja [Andares](#andares-vários-workspaces-no-mesmo-prédio)).
- 👥 **Equipe:** contas de membro por convite, com nome e boneco no mapa (blusa, cabelo e pele escolhidos no perfil); conversas da equipe (geral, salas e DM, com menções, reações, anexos e busca), mural, status, reuniões com agenda e o resumo de enquanto você esteve fora (veja [Equipe](#equipe)).
- 🙈 **Modo apresentação:** troca os nomes por "Agente 1" e "Pessoa 2" e esconde o que é sensível, para mostrar a tela a um cliente (veja [Modo apresentação](#modo-apresentação)).
- 👀 **Visitantes:** quem mais da equipe está com o escritório aberto aparece no mapa com o próprio nome e boneco (veja [Visitantes](#visitantes)).
- 🚪 **Visitas por convite:** um link de 1 hora traz alguém de fora para a sala de reunião, sem senha (veja [Visitas por convite](#visitas-por-convite)).
- 🌎 **Mundo:** uma página pública que desce do globo ao Brasil, à cidade e à porta da recepção, com o tempo real de 28 cidades e as festas de cada uma, das nacionais às regionais (Parintins, Círio de Nazaré, São João...) e às de cada país de fora (veja [Mundo](#mundo)).
- 📰 **Jornal da semana:** manchete, notas e os números de cada agente nesta semana e na passada (veja [Jornal](#jornal)).
- 🎞️ **Time-lapse do dia:** o dia do escritório num vídeo de uns 30 s, gravado só no seu navegador (veja [Time-lapse](#time-lapse)).
- 📸 **Modo foto:** esconde a interface e salva um PNG do escritório.
- 🧪 **Modo demonstração:** `?demo=1` mostra agentes fictícios e um dia acelerado, com ringue e greve, sem mandar nem ler nada do servidor. Bom para experimentar e para capturas de tela.
- **Entrada pela rua** — No mapa, abra **⋯ → Ver fachada**. Toque na porta ou na passadeira para ir à recepção. As vitrines ganham luz com a atividade das salas.
- **Atalhos** — Use **Decorar** para editar o andar e **Assistir** para acompanhar a equipe. No celular, a barra inferior leva ao mapa, aos agentes, ao Mundo e ao replay. A trilha dinâmica é opcional. Ative **Som ligado** e **Trilha dinâmica** no painel de som. O ritmo acompanha a digitação e o horário.
- **Cidade e sala de comando** — Em **Escritório → Cidade**, escolha um prédio na avenida ou na faixa de nomes. A cidade usa os times do andar, os setores quando ainda não há times configurados e os projetos informados pela ponte. O símbolo **!** indica pendências. Clique no nome de um agente para abrir a ficha no escritório. Use **Planejar** para revisar uma cópia do título da atividade antes de criar uma missão.
- **Projetos e missões** — Crie um projeto e escolha a fachada e o ambiente. Selecione os retratos e use **+ Missão** ou **Reunir na sala**. Para alterar uma missão aberta, arraste-a até um agente ou marque a equipe e use **Salvar equipe**. Uma dependência pendente impede a entrega. **Bloquear** abre a reunião de emergência. **Transferir** move a missão para outro prédio do mesmo andar. **Replay** percorre os eventos registrados. Com movimento reduzido, escolha cada etapa na lista.
- **Seu plano nos dispositivos** — Entre com a mesma conta no mesmo andar. A Cidade sincroniza projetos, fachadas, missões, equipes, eventos e respostas pelo servidor a cada cinco segundos enquanto aberta e visível. Se outra tela salvar antes, confira a versão atualizada e refaça sua alteração. Sem conexão, as edições ficam pausadas. Com a conta ainda vazia, **Importar deste navegador** traz o plano antigo deste andar. Faça isso antes de criar o primeiro projeto ou sair da conta. Demonstração e prévia usam planos temporários.
- **Executar uma missão** — Em um computador com a [ponte local e os destinos configurados](ponte/README.md#10-conversar-com-o-mausbot-e-enviar-tarefas-ao-openbot), abra a missão, use **Automatizar**, escolha o agente e revise o título. **Autorizar envio automático** libera um único envio desse título, que pode consumir créditos. É necessário poder decidir pela ponte no andar, com bloqueio automático desativado. Deixe o escritório visível nesse computador. Você pode fechar a Cidade e liberar a dependência pelo celular. A troca de equipe ou de projeto e a entrega cancelam o agendamento pendente. Para trocar de ponte ou após reiniciá-la, use **Cancelar envio** e autorize de novo.
- **Conferência** — O recebimento pelo OpenBot não garante a execução da rotina. A resposta do MausBot fica no plano, limitada aos primeiros 4.000 caracteres. Se ainda estiver trabalhando ou aguardando aprovação, acompanhe pelo MausBot. Em caso de envio sem confirmação, confira o provedor. A Cidade não repete a tentativa automaticamente. Use **Entregar** ao conferir o resultado. As tarefas das fontes permanecem intactas. Evite segredos em títulos e respostas.
- **Explorar salas** — A faixa abaixo do mapa mostra a ocupação de cada sala e sinaliza pendências. Use as setas ou selecione uma sala para focar. Selecione a sala ativa para abrir o resumo. O retângulo claro na miniatura acompanha a câmera. Em telas de até 375 px, use as setas e a faixa deslizante. **Ver tudo** (tecla `0`) enquadra o andar inteiro. Quando o prédio fica muito pequeno, toque na sala para aproximar antes de interagir com os objetos.
- 🎥 **Câmera:** zoom em degraus inteiros (1x, 2x, 3x...) com a roda, a pinça ou os botões, arrastar, duplo clique para focar uma sala, "Ir para…" um agente (`/` ou `Ctrl+K`) e atalhos (`+`, `-`, `0`).
- **Favoritos:** use **Ir para… → Adicionar** para salvar salas e andares. As salas aparecem no próprio andar, e os atalhos de andar acompanham seu acesso. A lista fica neste navegador, para sua conta nesta instalação.
- **Pendências do prédio:** abra **Pendências → Ver por andar** para consultar os andares permitidos e abrir a pendência mais antiga com horário conhecido após nova conferência. No saguão, o painel abre no resumo do prédio. A lista sinaliza leituras parciais, antigas e indisponíveis.
- 📱 **Funciona no celular**, com objetos clicáveis que também respondem ao teclado e ao toque.
- 🔒 **Login** com usuário e senha, publicado **só na sua rede Tailscale**.

## Capturas

Todas as capturas saem do **modo demonstração** ou de uma prévia com **dados fictícios** (agentes, tarefas e conversas inventados), nunca de um workspace real. A lista completa, com o jeito de tirar cada uma, está em [`docs/screenshots/README.md`](./docs/screenshots/README.md).

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/02-esperando-voce.png"><img src="./docs/screenshots/02-esperando-voce.png" alt="Aprovações num relance, no modo demonstração: o prédio inteiro de dia, com um '!' sobre a Flora, que espera aprovação, e um '?' sobre o Gael, que tem uma pergunta, na sala Marketing; a lista 'Esperando você' mostra os dois pedidos com os botões Responder e Revisar" width="100%"></a>
      <p><em>Aprovações num relance: "!" e "?" no mapa e a lista "Esperando você".</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/03-noite-chuva.png"><img src="./docs/screenshots/03-noite-chuva.png" alt="O escritório às 18h48 na chuva: as salas Marketing e Ops acesas, com gente trabalhando, as outras salas de time escuras, postes e arandelas acesos e o resto do time na sala de reunião e na cozinha" width="100%"></a>
      <p><em>Noite e chuva: só acende a sala com trabalho de verdade, e os postes acendem.</em></p>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/04-natal-neve.png"><img src="./docs/screenshots/04-natal-neve.png" alt="Noite de Natal na neve: árvore de Natal na recepção e na sala comunal, agentes conversando na sala de reunião e na sala comunal, com balões de fala" width="100%"></a>
      <p><em>Datas comemorativas: noite de Natal na neve, pelo painel de Simulação.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/05-conversas.png"><img src="./docs/screenshots/05-conversas.png" alt="A página Conversas com dados fictícios: a lista do dia em Esperando você, Trabalhando e Terminadas hoje; a conversa aberta da Gaia pergunta qual horário oferecer a um cliente, com uma resposta escrita na caixa embaixo, e o selo 'Modo resposta · fecha em 59 min' com 'Fechar agora' no topo" width="100%"></a>
      <p><em>Conversas: as tarefas do dia e, no modo resposta opcional, a caixa de resposta.</em></p>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/11-ringue-plateia.png"><img src="./docs/screenshots/11-ringue-plateia.png" alt="Vida social no modo demonstração: Gael e Aurora brigam dentro de uma nuvem de poeira de desenho animado no Ringue da sala comunal, com a onomatopeia 'BUM!', enquanto a plateia se junta em volta com os balões 'Alguém chama o RH!' e 'Briga no ringue!'; o quadro do placar fica na parede atrás do ringue" width="100%"></a>
      <p><em>O Ringue: briga de desenho animado, com a plateia em volta.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/12-placar-campeao.png"><img src="./docs/screenshots/12-placar-campeao.png" alt="O diálogo do placar do ringue: a semana que começou na segunda, a campeã da semana passada, Hana, com 6 vitórias e 1 derrota, e a tabela com Aurora, Gael, Flora e Jade, com vitórias, derrotas e sequência" width="100%"></a>
      <p><em>Placar semanal, com a campeã da semana passada.</em></p>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/13-greve-plaquinhas.png"><img src="./docs/screenshots/13-greve-plaquinhas.png" alt="Greve na sala comunal: seis agentes livres sentados no chão na frente do ringue com plaquinhas de papelão ('MAIS CAFÉ', 'SONECA LIVRE', 'QUEREMOS PIZZA'), e um aviso no canto de baixo do mapa diz 'Greve na Sala comunal: QUEREMOS PIZZA', com o botão 'Atender o pedido'" width="100%"></a>
      <p><em>Greve: plaquinhas de papelão e o botão "Atender o pedido".</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/14-entrega-pizza.png"><img src="./docs/screenshots/14-entrega-pizza.png" alt="O pedido atendido: os grevistas, de pé na frente do ringue com as caixas de pizza que o motoboy trouxe e uma fatia na mão, e um deles diz 'Pizza!!'" width="100%"></a>
      <p><em>Pedido atendido: a pizza chega e a turma come na frente do ringue.</em></p>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/15-entrega-sexta-livre.png"><img src="./docs/screenshots/15-entrega-sexta-livre.png" alt="Outro pedido atendido: a faixa verde 'SEXTA LIVRE APROVADA!' com bandeirinhas acima do ringue, um ex-grevista diz 'Vitória!', enquanto o resto do time trabalha e o Bento espera aprovação" width="100%"></a>
      <p><em>Cada pedido tem a sua entrega: aqui, a faixa "Sexta livre aprovada!".</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/16-modo-construcao.png"><img src="./docs/screenshots/16-modo-construcao.png" alt="O editor do modo construção na demonstração: o prédio inteiro à esquerda, com a sala comunal contornada e o sofá escolhido; à direita, o painel Peça com Espelhar e Tirar, Pintar sala com 7 paredes e 10 pisos para a sala comunal e o catálogo de enfeites" width="100%"></a>
      <p><em>Modo construção: escolher a peça, pintar a sala, pôr enfeites.</em></p>
    </td>
  </tr>
</table>

<p align="center">
  <a href="./docs/screenshots/17-modo-construcao-antes-depois.png"><img src="./docs/screenshots/17-modo-construcao-antes-depois.png" alt="A sala comunal antes e depois do modo construção: em cima, a sala automática, com parede estampada e piso de madeira; embaixo, a mesma sala com parede verde, piso mais escuro, uma planta a menos, o sofá mudado de lugar e duas plantas novas" width="900"></a>
</p>
<p align="center"><em>Antes e depois: a mesma sala comunal, repintada e rearrumada.</em></p>

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/fachada-noite.png"><img src="./docs/screenshots/fachada-noite.png" alt="A entrada do escritório vista da rua, com vitrines iluminadas, letreiro e portas de vidro" width="100%"></a>
      <p><em>A fachada à noite. Toque na entrada para abrir a recepção.</em> <a href="./docs/screenshots/fachada-dia.png">Ver de dia</a></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/34-entrar.png"><img src="./docs/screenshots/34-entrar.png" alt="A tela de primeiro acesso: à esquerda, o céu noturno com o título 'Seu time de agentes trabalhando à vista' e uma cena com um terminalzinho na mesa, um agente de coroa, uma pessoa e dois terminais no sofá; à direita, o formulário com o código de primeiro acesso, usuário e senha, e o rodapé 'Firmópolis · Código aberto · AGPL'" width="100%"></a>
      <p><em>A tela de entrar, com a identidade nova.</em></p>
    </td>
  </tr>
</table>

<p align="center">
  <a href="./docs/screenshots/39-segredos-mascarados.png"><img src="./docs/screenshots/39-segredos-mascarados.png" alt="O cartão do agente com os segredos mascarados: a função diz 'Desenvolvimento · token: •••' e a tarefa 'Revisando o deploy com o token •••'; nas listas de baixo, o pedido diz 'Aplicando &quot;token&quot;: &quot;•••&quot; no servidor' e a pergunta diz 'Qual horário oferecer ao cliente? A chave é •••'" width="900"></a>
</p>
<p align="center"><em>Segredos na tela: um token vira "•••" antes de chegar ao mapa.</em></p>

<p align="center">
  <img src="./docs/screenshots/09-celular.png" alt="O escritório no celular: logo abaixo do título, o mapa alto, com a pílula da hora e do tempo em cima e a barra da câmera (−, 1x, +, Ver tudo e o menu ⋯) embaixo à esquerda; os filtros vêm depois do mapa" width="300">
</p>
<p align="center">
  <a href="./docs/screenshots/40-celular-ux.png"><img src="./docs/screenshots/40-celular-ux.png" alt="O escritório no celular: o mapa logo abaixo do título e, embaixo dele, os filtros de estado numa grade 2×2 — Todos 7, Trabalhando 5, Esperando você 2, Livres 0 — com Fora em linha própria" width="300"></a>
</p>
<p align="center"><em>No celular, os filtros ficam em grade, sem corte.</em></p>

## Instalar

**Só quer ver como é?** Abra `static/index.html?demo=1` com qualquer servidor estático (por exemplo, `cd static && python3 -m http.server 8000` e `http://127.0.0.1:8000/index.html?demo=1`). É o modo demonstração, com agentes fictícios, sem instalar nada.

**Para o seu time, em 4 passos** (Linux com systemd, Python 3.10+ com `venv` e [Tailscale](https://tailscale.com) com MagicDNS e HTTPS ligados; sem Tailscale, veja [Docker e Coolify](#docker-e-coolify)):

1. **Com o agentes.chat (opcional), pegue o id da organização:** é o que vem depois de `/org/` no endereço do agentes.chat. Sem ele, o escritório mostra os moradores da ponte local.
2. **Rode o instalador** na pasta do repositório (sem o agentes.chat, tire o `AGENTES_ORG=...`):
   ```bash
   sudo AGENTES_ORG=<id da sua organização> bash instalar.sh
   ```
3. **Crie a sua conta:** abra `https://<sua-máquina>.<sua-tailnet>.ts.net/` e use o **código de primeiro acesso** que o instalador mostrou no fim (para ver de novo: `sudo escritorio-codigo`). No celular, basta o app da Tailscale ligado.
4. **Ligue as fontes:** o assistente de instalação abre no passo **De onde vêm os seus agentes?**, com um cartão e um guia curto por fonte: agentes.chat, ponte local, Tucano, MausBot e OpenBot. No mapa, cada bot do MausBot aparece como um ratinho de lenço verde e cada dono de tarefa do OpenBot como um robô cor de cobre. No guia do agentes.chat, use **Conectar ao agentes.chat** e autorize a leitura; os agentes aparecem na hora. O instalador já configura o endereço de volta (`ESCRITORIO_BASE`).

Pronto. O resto (marca, cidade, times, rádio, andares) se ajusta pela tela **Personalizar**, sem mexer em arquivo. Para ver também os terminais do seu computador, siga a [Ponte local](#ponte-local-os-terminais-deste-computador). Os detalhes do instalador estão abaixo; só precisa deles se algo sair do comum.

#### Detalhes do instalador

No fim, num terminal, o instalador mostra o **código de primeiro acesso**. Para ver de novo, rode `sudo escritorio-codigo`. O código vale uma vez, só enquanto não existe usuário, e não expira. Quando a saída não é um terminal (automação, `| tee`), o código não aparece: rode `sudo escritorio-codigo` depois.

O id da organização é o que vem depois de `/org/` no endereço do agentes.chat, e é ele que filtra os links para a sua organização. É opcional: sem ele, o instalador avisa e segue, o servidor sobe com o agentes.chat desligado (o `/oauth/conectar` explica que ele não está configurado, nada sai para o agentes.chat e o log diz isso uma vez, na subida) e o escritório mostra a ponte local e o Tucano. Para ligar depois, defina `AGENTES_ORG` em `/etc/escritorio.env` e reinicie o serviço. Definido, ele precisa ser um id válido, ou nem o instalador nem o servidor sobem.

O serviço escuta em `127.0.0.1:737`, uma porta privilegiada, para que nenhum usuário comum da máquina consiga ocupá-la quando o serviço reinicia. Para usar outra, passe `ESCRITORIO_PORTA=<porta abaixo de 1024>`. O instalador para se `net.ipv4.ip_unprivileged_port_start` estiver abaixo de 1024, e o serviço também não sobe nesse caso.

O endereço do código-fonte que a página oferece a quem a usa (AGPL, seção 13) é, por padrão, este repositório; se você roda uma versão modificada, passe `ESCRITORIO_FONTE=<endereço https do seu código>` (um endereço `https://` simples, até 200 caracteres, sem aspas nem espaços; o instalador recusa qualquer outra coisa).

Duas variáveis opcionais das conversas da equipe (1.6): `ESCRITORIO_JITSI=<host>` aceita o Jitsi da sua instalação no link fixo das salas, além da lista fechada (Meet, Zoom, `meet.jit.si`, Teams e Whereby); vale um host exato, como `jitsi.exemplo.com`, e um valor fora desse formato é ignorado. `ESCRITORIO_PISO_DISCO_MB=<MB>` define quanto disco livre os anexos nunca usam; sem ela, o maior entre 2 GB e 10% do volume. O instalador não pede nenhuma das duas: acrescente a linha ao `/etc/escritorio.env` e reinicie o serviço (`sudo systemctl restart escritorio`), e refaça depois de cada reinstalação, que reescreve o arquivo. No Docker, ponha a variável no `environment` do serviço `escritorio` no `docker-compose.yml`.

App Android (Play Store): `ESCRITORIO_ANDROID_SHA256=<impressão>,<impressão>` liga o `/.well-known/assetlinks.json` que deixa o app abrir em tela cheia, com as impressões SHA-256 da chave de upload e da chave de assinatura da Play (formato do keytool, separadas por vírgula; uma fora do formato é ignorada, e sem nenhuma a rota dá 404). Trocar é só mudar a variável e reiniciar, sem build novo do app. O projeto, a chave e a ficha da loja estão em [`android/`](./android/README.md). A política de privacidade fica em `/privacidade` e a exclusão de conta em `/excluir-conta`, as duas públicas.

O instalador publica o endereço `/` da porta 443 desta máquina na tailnet (`tailscale serve`). Se essa rota já publica outra coisa, ele para sem mudar nada, para não derrubar o que já existe. Isso vale também ao reinstalar com outra `ESCRITORIO_PORTA`: libere a 443 antes (veja `tailscale serve status`).

**Reinstalar ou atualizar:** rode o instalador de novo com as mesmas variáveis. Ele reescreve o `/etc/escritorio.env` toda vez, então `ESCRITORIO_PORTA` e `ESCRITORIO_FONTE` voltam ao padrão quando ficam de fora (num fork, o link do código-fonte voltaria a apontar para este repositório). Usuários, sessões, tokens e o `/opt/escritorio/times.json` são mantidos.

**Se o escritório não lê o agentes.chat** e o `journalctl -u escritorio` mostra erros de resolução de nome, o problema é o DNS: o serviço só alcança a internet pública. A unit do systemd bloqueia endereços privados (`IPAddressDeny`), e isso inclui um resolvedor de DNS em IP privado, como o resolvedor da VPC na AWS ou o `169.254.169.254` no GCP e na Oracle. O stub do systemd-resolved (`127.0.0.53`) e o MagicDNS da Tailscale (`100.100.100.100`) são liberados. Para resolver, use o systemd-resolved (com o `/etc/resolv.conf` apontando para `127.0.0.53`) ou libere só o endereço do seu resolvedor num drop-in, que sobrevive às reinstalações (`sudo systemctl edit escritorio`):

```ini
[Service]
IPAddressAllow=<IP do seu resolvedor>/32
```

No GCP e na Oracle, o `169.254.169.254` também é o servidor de metadados; por isso, lá, prefira o systemd-resolved.

### Conectar ao agentes.chat

A `ESCRITORIO_BASE` é o endereço público do escritório, só a origem, como `https://escritorio.exemplo.com`: sem caminho e sem barra no fim. É para ela que o agentes.chat devolve depois da autorização, e com ela o servidor confere a origem de cada envio. Fora desse formato, o serviço não sobe e diz o porquê.

O agentes.chat é uma das fontes de agentes, ao lado da ponte local e do Tucano, e nenhuma é obrigatória. A faixa acima do mapa só aparece quando **nenhuma** fonte está ligada: diz "Nenhuma fonte de agentes conectada ainda." e traz **Conectar uma fonte**, que abre o passo das fontes do assistente (ele também abre sozinho, uma vez por sessão, nessa situação). Com a ponte ligada, não há faixa, e o estado do agentes.chat fica no passo das fontes e em **Personalizar > Fontes de agentes**.

No guia do agentes.chat, **Conectar ao agentes.chat** abre o `/oauth/conectar` na mesma aba, e a volta da autorização retoma o assistente no passo das fontes, com a primeira leitura na hora. **Copiar o link** copia `<ESCRITORIO_BASE>/oauth/conectar`, para abrir em outra aba ou em outro navegador. Sem área de transferência (fora do https), o guia mostra o endereço já selecionado.

Se o agentes.chat recusar a leitura (HTTP 401, 402 ou 403), o guia diz isso, com o código, e o botão vira **Reconectar**; em **Personalizar > Fontes de agentes** fica o mesmo **Reconectar**, discreto. Confira se a conta conectada é da organização e se o plano permite apps externos. Enquanto ele recusa, o escritório tenta de novo com espera crescente, de 30 s até 5 min.

Se o escritório for aberto por um endereço diferente da `ESCRITORIO_BASE`, o guia do agentes.chat (e a faixa, quando nenhuma fonte está ligada) avisa antes de tudo, porque o agentes.chat devolve sempre para a `ESCRITORIO_BASE`: ajuste a variável no servidor. A tela de entrar também mostra o endereço certo.

Quando o Conectar falha, uma página curta diz o motivo, com textos do próprio escritório: o servidor não alcança o agentes.chat, o endereço de retorno foi recusado, a autorização foi recusada ou venceu (ela vale 10 minutos). O texto que vem do agentes.chat nunca é mostrado.

### Andares: vários workspaces no mesmo prédio

Cada workspace do agentes.chat pode virar um andar do escritório, com a sua conexão, os seus times, a sua planta, a sua vida social e o seu jornal. O andar de sempre (o **Térreo**) é o da `AGENTES_ORG` e continua com os arquivos onde sempre estiveram: sem andares extras, nada muda.

Em **Configurações › Andares**, quem administra o escritório cria um andar com o nome e o id do workspace (o que vem depois de `/org/` no endereço do app), confirmando a senha da conta. Depois, o **Conectar** daquele andar abre a autorização do agentes.chat: escolha ali o workspace certo. Se a conta conectada for de outro workspace, o andar avisa e não mostra nada dele. Na barra do topo, o **elevador** troca de andar sem recarregar a página. São até 6 andares extras, e cada um lê o agentes.chat com o seu próprio token, no seu próprio ritmo.

A lista fica em `dados/andares.json` e os dados de cada andar em `dados/andares/<id>/` (`oauth.json`, `times.json`, `equipe.json`, `planta.json`, `placar.json`, `jornal.json` e, com cidade própria, `clima.json`; com tema próprio, `tema.json`). As datas, as visitas e o aviso no celular são do prédio inteiro.

**Cada andar na sua cidade:** um andar extra pode ficar em outra cidade, com o tempo e a hora local dela. Quem administra o andar escolhe a cidade em **Personalizar › Clima deste andar**, com a mesma busca do prédio; sem cidade própria, o andar herda a do prédio, como sempre. No mapa daquele andar, o céu, o dia e a noite, a chuva e o expediente seguem a cidade e o fuso dela, e o elevador mostra cada andar com a sua cidade (por exemplo, "Dev Maniac's · Mateus Leme"). A cidade de um andar só aparece para quem tem acesso a ele: o saguão, as visitas e o Mundo, que é público, mostram só a cidade do prédio. O tempo de cada cidade é consultado uma vez a cada 15 minutos, por coordenada (andares na mesma cidade dividem a consulta), e no máximo uma consulta por minuto no total. A vida social (o ringue) e o jornal (a hora extra) do andar usam o mesmo fuso; o aviso no celular continua no fuso de Brasília. Remover um andar desconecta o token dele, mas a pasta fica no servidor: apague `dados/andares/<id>/` à mão se não for usar mais. Um `andares.json` ilegível impede o serviço de subir, para nenhum andar sumir calado.

<p align="center">
  <a href="./docs/screenshots/31-andares-cidades.png"><img src="./docs/screenshots/31-andares-cidades.png" alt="O mesmo instante em dois andares do prédio: em cima, o Térreo em São Paulo às 10h30, de manhã e com sol; embaixo, o 2º andar em Tóquio às 22h30, de noite, fora do expediente e com o vigia na entrada. O elevador da lateral mostra o nome e a cidade de cada andar" width="900"></a>
</p>
<p align="center"><em>O mesmo instante em dois andares: São Paulo de manhã, Tóquio de noite.</em></p>

#### Saguão: o térreo de todas as empresas

A migração para o saguão transforma o térreo num saguão sem agentes, aberto a todas as pessoas do prédio, e sobe a empresa da `AGENTES_ORG` para um andar próprio, como as outras. Ela não roda sozinha: é um comando, com o serviço parado, rodando como o usuário do serviço (o dono da pasta de dados; como outro usuário, a migração recusa):

```bash
sudo systemctl stop escritorio
sudo sh -c 'set -a; . /etc/escritorio.env; exec runuser -u escritorio -- /usr/bin/python3 -I /opt/escritorio/escritorio.py saguao'
sudo systemctl start escritorio
```

No Docker: `docker compose stop escritorio`, depois `docker compose run --rm escritorio python3 -I escritorio.py saguao` e `docker compose start escritorio`. Faça backup da pasta de dados (ou do volume) antes. O relatório lista as contas que ganharam o andar da empresa, as que ficaram sem ele (dê pela aba Membros) e os convites que esperam e dão o térreo (revogue e reemita com o andar da empresa). Se o processo cair no meio, o serviço não sobe: rode o mesmo comando de novo para terminar.

O `saguao --desfazer` volta ao térreo de antes, mas só enquanto ninguém usou o modo novo: com conversa, mural, anexo ou acesso a DM, ou qualquer dado novo no andar da empresa, ele recusa sem mexer em nada, e a volta passa a ser pelo backup.

**Até migrar para o saguão**, nenhuma segunda empresa vai para produção, nem dado da Onda 2. No modo clássico, o convite de uma empresa sai só pela visão do andar dela (Configurações › Membros com `?andar=<id>` no endereço), para a pessoa não ganhar o térreo, que ainda é o da `AGENTES_ORG`.

### Equipe

Além de quem administra, o escritório pode ter contas de membro para o resto da equipe. Em **Configurações › Membros**, quem administra escreve o nome da pessoa, marca os andares que ela vai ver e confirma a senha da conta. O escritório mostra o link do convite (`/convite#...`) uma vez só: mande à pessoa por um canal de confiança. O convite é pessoal, vale para uma conta só, dura 48 horas e pode ser revogado enquanto espera (até 20 pendentes). Quem abre o link escolhe o usuário, a senha (pelo menos 10 caracteres), o nome e o boneco, e já entra. Na mesma aba, quem administra muda o papel de cada conta (admin ou membro) e os andares que ela vê, e remove contas. Cada uma dessas mudanças pede a senha da conta de quem administra. Remover derruba as sessões da pessoa na hora. O escritório nunca fica sem um admin.

O membro vê o escritório dos andares liberados, a vida social, o jornal e as novidades, pode ligar o aviso no celular e muda o próprio nome e boneco em **Configurações › Meu perfil**. Ele não lê as conversas dos agentes nem responde por eles, e não mexe em marca, planta, times, clima, andares, membros ou visitas. O **Sair de todos os aparelhos** de um membro derruba só as sessões dele e desliga o aviso só nos aparelhos dele.

No mapa, cada pessoa conectada aparece com o próprio nome e boneco, e cada sala tem um chat de texto. Sem nenhuma conta, o chat da sala chega só a quem está nela e some em 10 minutos. Com as conversas da equipe ligadas (abaixo), o que se diz numa sala fica guardado pela retenção, e toda pessoa do andar pode ler, inclusive o que foi dito antes de ela chegar. Visitantes de fora não veem a equipe.

**Conversas da equipe (1.6): agora ficam no disco.** Com pelo menos 1 conta, o chat geral e das salas, as mensagens diretas (DM), o mural, o status e os anexos ficam guardados por **1 ano** (a empresa pode baixar para 90 ou 30 dias), um arquivo por empresa. Antes da 1.6, nada disso ia ao disco. O que muda para quem usa:

- **A DM pode ser lida pela administração da empresa**, por uma tela de auditoria. Cada leitura fica registrada (sem o texto), e as duas pessoas da conversa veem a data. Toda DM avisa isso no topo, e a pessoa confirma antes da primeira.
- **O aviso no celular mostra o começo da mensagem** (até 60 caracteres) na menção e na DM, e ele pode aparecer na tela bloqueada. Dá para desligar no perfil ou no ajuste de notificações do celular.
- **Anexos de até 25 MB, ZIP incluído** (5 GB por empresa). O tipo sai do conteúdo, a foto perde a localização (GPS), e o ZIP é conferido sem nunca ser aberto no servidor. Não há antivírus.
- **O admin do prédio lê o geral, as salas, o mural e os anexos de toda empresa, sem escrever neles** (a DM, não). Moderar (apagar mensagem de outra pessoa, tirar aviso do mural) e mudar a retenção é só de quem administra cada empresa; no saguão, do admin do prédio.
- **Reuniões:** cada sala pode ter um link fixo de Meet, Zoom, Jitsi, Teams ou Whereby (o admin da empresa cola; só https e sem senha no endereço), e a agenda do andar guarda título, sala, horário e convidados pela mesma retenção, com aviso 5 minutos antes e o `.ics` para a agenda de cada um. A voz e o vídeo ficam no serviço do link, fora do escritório.
- **Mesa de agentes** no menu ⋯ do mapa ou em **Reuniões**. Lia organiza a ata e Bento ordena as tarefas por prazo, destaca pendências e permite editar responsáveis ou concluir tarefas. Os dois usam regras locais, sem IA, instalação de bots ou créditos. Minimize para vê-los na sala de reunião. Para incluir um bot externo, escreva o trecho em **Novo registro**, abra **Consultar bot ou enviar tarefa**, revise e envie ao [destino configurado](ponte/README.md#acoes-bots). Use **Levar à mesa** para anexar a pergunta e a resposta do MausBot ou o recibo do OpenBot. A mesa é privada nesta aba. Baixe o arquivo de texto antes de encerrar, recarregar, trocar de andar, entrar em apresentação ou bloquear a sessão.
- **Debater** revisa a última decisão e identifica prazos vencidos, entregas simultâneas e tarefas sem responsável. Com um [modelo local opcional](ponte/README.md#debate), Lia propõe uma solução e Bento apresenta um contraponto. Na segunda rodada opcional, Lia responde e Bento revisa a resposta antes da síntese final. Você escolhe a pergunta e decide se salva a rodada na ata. Use **Ver no mapa** para acompanhar a rodada nesta aba. Para associar clientes oficiais ou APIs a cada personagem, consulte a [configuração da ponte](ponte/README.md#debate). O envio externo é opcional e pode gerar custos.
- O banco não é cifrado: quem opera o servidor lê tudo.

No dia a dia: o **@login** menciona alguém do andar, as mensagens recebem reações e a busca procura no geral, nas salas e nas suas DMs. Cada sala tem um mural na parede (até 10 avisos), e cada pessoa escolhe um status (disponível, ocupado, em reunião, ausente) com um recado curto, que aparece no boneco. A lista do andar mostra quem está e onde, com **Ir até**, **Acenar**, **Bater na porta** e **Mensagem direta** (quem está ocupado não recebe aceno). Na agenda, quem administra a empresa também chama a equipe para uma **reunião geral**: chega o aviso a cada pessoa do andar, e o mapa leva o boneco até a sala. Quem está na sala de uma reunião em andamento e não pôs status aparece "em reunião", e a porta ganha a placa. Quem volta a um andar depois de mais de 1 hora vê no topo **Enquanto você esteve fora**, com as tarefas concluídas e as esperas de aprovação ou resposta dos agentes, e o cartão de cada agente mostra a linha do tempo de hoje.

Sem nenhuma conta, o chat continua só na memória, como antes. Os detalhes estão em [para onde vai cada dado](./docs/visitas-privadas-plano.md#conversas-da-equipe-no-disco-16).

### Voz por proximidade

Quem tem conta no escritório fala pelo mapa: o botão **Falar** fica no painel de som (o microfone só é pedido depois do clique). Quem está perto se ouve, quem se afasta vai baixando o volume até sumir; o balão no boneco e o texto "falando" na lista do andar mostram quem está transmitindo. O volume da voz tem ajuste próprio no painel de som, separado do mudo do microfone.

O áudio vai direto de um navegador para o outro e **nunca passa pelo servidor**: o escritório só apresenta os navegadores uns aos outros, em memória, e essa sinalização some em até 60 segundos (o que venceu sai da memória no próximo pedido de sinalização daquele andar). Não há gravação, histórico nem transcrição, e nada disso gasta token. Uma conta usa a voz em uma aba ou aparelho por vez.

Precisa de **HTTPS** (ou `localhost`): em `http://` numa rede local o botão não aparece e o painel explica o motivo. Sem TURN, a voz usa só o STUN público e pode não atravessar algumas redes; quem administra o prédio configura um TURN em **Personalizar > Voz por proximidade** (endereços, usuário e senha; fica em `dados/voz.json`). Como o navegador precisa da credencial para falar com o TURN, toda pessoa com conta consegue vê-la.

Com a aba em segundo plano, o navegador reduz os temporizadores da página: a voz já conectada continua, mas a abertura de novos pares fica lenta e pode não concluir.

### Com o agentes.chat self-host

Se a sua equipe usa a [versão self-host do agentes.chat](https://github.com/agentes-chat/agentes-chat/blob/main/SELF_HOSTING.md), o escritório lê dela em vez da nuvem. Só muda uma variável: **`AGENTES_URL`**, com o endereço que vocês abrem no navegador (o `PUBLIC_URL` da instalação).

```bash
sudo AGENTES_ORG=<id da organização> AGENTES_URL=https://agentes.<sua-tailnet>.ts.net bash instalar.sh
```

- **O id da organização** é o que vem depois de `/org/` no endereço da sua instalação, como na nuvem.
- **Na mesma tailnet:** a self-host padrão fica na Tailscale, e o escritório também. O instalador descobre o IP da instalação e libera só ele na rede do serviço (o arquivo `/etc/systemd/system/escritorio.service.d/agentes-url.conf`); o resto da rede privada continua bloqueado. Se o IP mudar, rode o instalador de novo.
- **https:** o login (OAuth) da self-host só aceita `https` (ou `http://localhost`). O instalador pede `https`: numa porta alta, outro usuário da máquina poderia ocupar o `localhost` quando a self-host reinicia. O `http://localhost` fica para o Docker e para testes na sua máquina. Numa rede local só com `http`, use a Tailscale ou um domínio com https.
- **Trocar de instalação** (da nuvem para a self-host, ou o contrário) pede **Conectar** de novo: o token guardado vale só para a instalação que o emitiu e é descartado sem ir a lugar nenhum. Revogue o da nuvem em Configurações → Apps de IA de lá.
- **No Docker e no Coolify:** defina `AGENTES_URL` junto com as outras variáveis. O container precisa alcançar esse endereço; com a self-host só na tailnet, prefira o `instalar.sh` numa máquina da tailnet.
- **Depois:** abra o escritório e use **Conectar ao agentes.chat**. A autorização abre na sua instalação, e os botões "Responder" e "Revisar" levam a ela. Sem a `AGENTES_URL`, tudo segue na nuvem, como antes.
- **Conferir:** `curl -s <AGENTES_URL>/.well-known/oauth-protected-resource/mcp`, rodado na máquina do escritório, deve mostrar o documento da instalação.

### Bloqueio da sessão

Em **Personalizar → Acesso**, confirme a senha e cadastre o dispositivo para ativar o bloqueio da conta. Escolha **Imediato**, **1**, **5**, **15** ou **30 minutos**. Cada sessão tem seu próprio relógio. No modo Imediato, colocar o app em segundo plano trava a sessão. Se o navegador cair ou o aviso de bloqueio se perder, a última licença vence em até 15 segundos.

A tela de desbloqueio aceita a senha do Firmópolis ou a verificação do dispositivo por digital, rosto ou PIN. O cadastro exige WebAuthn em contexto seguro. O servidor usa o hostname exato de `ESCRITORIO_BASE` como RP ID e guarda a chave pública e os metadados da credencial. A verificação de identidade fica no aparelho. Com a trava ativa, os terminais aparecem pelo [espelho da ponte](#ponte-local-os-terminais-deste-computador). Se perder o aparelho, entre com senha em outro, revogue o dispositivo em **Acesso** e use **Sair de todos os aparelhos**. Para apagar a cópia local da credencial, use o gerenciador de passkeys do aparelho.

A imagem Docker e `instalar.sh` instalam `webauthn==3.0.1` e as dependências fixadas por hash em `requirements-webauthn.txt`. Sem a biblioteca, sessões já protegidas continuam travando e podem ser recuperadas por senha. Reiniciar o processo trava as sessões protegidas existentes. Se precisar voltar uma versão, mantenha a guarda de bloqueio. Para voltar a uma imagem anterior à guarda, pare o serviço e mova `sessoes.json` para um backup de acesso restrito fora da pasta de dados. Preserve `usuarios.json`. A versão anterior abre sessões novas após o login de cada pessoa. Mantenha o arquivo antigo de sessões fora da pasta de dados ao subir novamente a versão com a guarda.

#### Homologação do bloqueio

- [ ] Em HTTPS de homologação, cadastrar uma credencial no Chrome desktop, no Chrome Android e na TWA do Galaxy Z Flip 6. Em cada um, confirmar que o objeto de atestação do cadastro usa `fmt: "none"` e que o servidor aceita o cadastro. Travar a sessão e testar o desbloqueio com o dispositivo. No Z Flip 6, cancelar o prompt e testar também a senha.

### Conta de demonstração

Para a revisão de uma loja de apps, ou para mostrar o Firmópolis sem expor o seu escritório, crie uma conta de demonstração. Ela entra com usuário e senha, como qualquer conta, mas vê só os dados fictícios da prévia: os agentes, as conversas, os terminalzinhos e os tucaninhos de `ferramentas/previa.exemplo.json`, com a faixa **Modo demonstração · dados fictícios**. Nada do escritório de verdade chega a ela. Agentes, conversas, anexos, ponte, Tucano, presença, aviso no celular, configurações e administração respondem 403. Mandar mensagem, aprovar ou salvar no Personalizar não grava nada e mostra "Modo demonstração". A conta não aparece para os outros, não recebe papel nem andar e não convida nem exclui contas.

Crie e remova com o serviço parado, porque o serviço só lê as contas ao subir. A senha é pedida duas vezes no terminal e nunca vai para a linha de comando:

```sh
docker compose stop escritorio
docker compose run --rm escritorio python3 -I -B escritorio.py demo criar revisao
docker compose start escritorio
# para remover: docker compose run --rm escritorio python3 -I -B escritorio.py demo remover revisao
```

Fora do Docker, rode `python3 -I -B escritorio.py demo criar revisao` com o serviço parado. Sem terminal, a senha vem da primeira linha da entrada.

## Docker e Coolify

O repositório traz um `Dockerfile` e um `docker-compose.yml`. Não há imagem publicada: o Coolify (ou você) constrói a imagem direto do Git. O build usa `pip` para instalar as dependências WebAuthn com hashes fixados. O serviço roda com um usuário próprio, sem shell. O `.dockerignore` é uma lista de permissão: mesmo construída de uma pasta que tem `dados/` ou `times.json`, a imagem não leva nada disso.

**No Coolify:**
1. Crie um recurso a partir do repositório, com o build pack **Docker Compose** e o arquivo `docker-compose.yml`.
2. No domínio do serviço `escritorio`, ponha `https://escritorio.exemplo.com:7371`. O `:7371` só diz ao proxy do Coolify em que porta o container escuta; quem visita continua no `https://` normal.
3. Nas variáveis, defina `ESCRITORIO_BASE=https://escritorio.exemplo.com` (o mesmo domínio, **sem** a porta e sem barra no fim) e, se for usar o agentes.chat, `AGENTES_ORG=<id da sua organização>`. O Coolify não deixa publicar sem a `ESCRITORIO_BASE`; a `AGENTES_ORG` é opcional.
4. Publique. Depois, no **Terminal** do serviço, rode `python3 -I -B escritorio.py codigo` para ver o código de primeiro acesso. Ele não vai para o log.
5. Abra o endereço, crie o usuário logo depois do deploy (veja [Endereço público](#endereço-público)) e conecte.

**Fora do Coolify**, atrás do seu próprio proxy HTTPS, na mesma rede do Docker: `ESCRITORIO_BASE=https://... AGENTES_ORG=... docker compose up -d` (a `AGENTES_ORG` é opcional). O primeiro acesso sai com `docker exec -it <container> python3 -I -B escritorio.py codigo`. O compose não publica porta nenhuma: publicada, a porta serve HTTP sem TLS, com a senha em texto puro. Para testar só na sua máquina, descomente o `127.0.0.1:7381:7371` e use `ESCRITORIO_BASE=http://127.0.0.1:7381`.

- **O volume `/dados`** guarda o token do agentes.chat, os usuários, as sessões, a marca e a planta. Faça backup cifrado e nunca o deixe público. Com o `docker-compose.yml` do repositório, o container roda com o sistema de arquivos só de leitura, sem capacidades e com 256 MB de memória.
- **`conversas`** (ler ou responder) ainda sai do `times.json`: crie o `/dados/times.json` no volume, por exemplo com `docker exec -i <container> sh -c 'cat > /dados/times.json' < times.json`. Ele vale sem reiniciar. O nome, a cor, o logo, o expediente, a cidade do clima, as datas comemorativas, os times e a aparência já vão pela tela **Personalizar**.
- **Atualizar** é fazer o redeploy. O volume fica.
- **Trocar de domínio** pede ajustar a `ESCRITORIO_BASE` e conectar de novo.
- **Esqueceu a senha:** `docker exec <container> rm /dados/usuarios.json /dados/sessoes.json`, depois `docker restart <container>` e `docker exec -it <container> python3 -I -B escritorio.py codigo` para o código novo. No Coolify, pelo Terminal do serviço.
- **Já montou o Docker por conta própria?** Troque o contorno do bind em `127.0.0.1` pela variável `ESCRITORIO_BIND=0.0.0.0`, que a imagem já traz. Com ela, a `ESCRITORIO_BASE` é obrigatória e a regra da porta abaixo de 1024 não vale, porque a porta é a do container.

## Personalizar (white-label)

Pela tela **Personalizar**: nome da empresa, cor de destaque e logo (PNG, JPEG ou WEBP), e mais:

- **Cidade do clima:** busque pelo nome. A busca passa pelo servidor, que pergunta ao geocoding do Open-Meteo (dados do Open-Meteo, com os mesmos termos do clima, em [Terceiros](#terceiros)), com no máximo 10 buscas por minuto e 200 por dia, para o escritório inteiro. Escolha **Usar esta**, **Sem clima** ou **Voltar ao times.json**. A cidade nova vale sem reiniciar nem recarregar; o tempo dela aparece em até 1 minuto. Fica em `dados/clima.json`, com as coordenadas em 2 casas (cerca de 1 km). Num andar extra, a mesma seção vira **Clima deste andar**: quem administra o andar escolhe a cidade dele (gravada em `dados/andares/<id>/clima.json`, com o fuso, para a hora do mapa) ou **Usar a cidade do prédio**. A cidade do prédio só se escolhe no andar principal, por quem administra o prédio.
- **Datas comemorativas:** ligue e desligue cada uma das 13 datas embutidas e crie até 24 datas próprias, com nome, dia (todo ano, ou uma vez só), de 1 a 14 dias, um tema (as cores, os enfeites e o chapéu de uma das festas, ou o genérico) e até 3 falas. Ficam em `dados/festas.json`.
- **Times e aparência:** nome, tipo, cor e ícone de cada time (até 12), os agentes de cada um (cada agente num time só) e a aparência de cada agente. Ficam em `dados/equipe.json` e substituem inteiros os `times` e a `aparencia` do `times.json`; **Voltar ao times.json** apaga o arquivo. Renomear um time tira da sala dele a pintura e os móveis do modo construção: a tela avisa antes de salvar. **Montar os times automaticamente** dá a cada agente o time da primeira fonte que tiver um: uma lista colada (`handle, time`, uma por linha, para quem automatiza por script), o setor do agentes.chat (quando o `list_agents` manda o `department`), o que vem depois de “ · ”, “ - ” ou “ | ” no nome (“Gandalf · Maestro” vai para Maestro) ou o papel curto (até 3 palavras). Nomes iguais sem acento nem caixa viram um time só. Uma prévia mostra os times, a fonte de cada um e quem ficou sem time (vai para “Novos”), e deixa renomear, tirar um agente e juntar dois times; acima de 12 times, os menores se juntam em “Outros”. O tipo e o ícone saem do nome (Infra, NOC e Ops: Ops; Direção, Diretoria e Gestão: Gabinete; o resto, Mesas), e time de mesmo nome mantém o tipo, a parede e o piso. A aparência do agentes.chat (`appearance`) entra só com o que está nas listas do app (cor `#hex` vira a mais próxima). Com a ponte local ligada, cada workspace do Maestri em uso (com terminal vivo) ganha sozinho uma sala só de exibição, com o nome do workspace, que não vai ao servidor nem ao Modo construção (entra em até 1 minuto, sai 5 minutos depois do último terminal, e não passa do teto de 12 times); time de mesmo nome recebe os terminais do workspace no lugar dela, e a prévia também oferece criar essas salas como times de verdade. Se nenhuma fonte der time, a prévia diz o que fazer. Nada vale antes de **Usar estes times** e **Salvar times**.
- **Voz por proximidade (TURN):** o endereço, o usuário e a senha de um TURN, para a voz da equipe atravessar redes fechadas; sem ele, vale só o STUN público. Fica em `dados/voz.json`.
- **Tema do escritório:** a arte do mapa, do Modo construção e da tela de visita (móveis, pisos, paredes e enfeites), que vale para o prédio inteiro e para os andares que não escolheram um tema próprio. A lista mostra os temas da instalação com a licença e a quantidade de peças de cada um; quem administra o prédio escolhe e a página recarrega com a arte nova. A escolha fica em `dados/tema.json`, com os temas em `dados/temas/<nome>/`. Sem escolha, vale o tema padrão do repositório; um tema com arquivo inválido é recusado e a instalação fica no padrão. Num andar extra, a mesma seção vira **Tema deste andar**: quem administra o andar (ou o prédio) escolhe o tema dele, que fica em `dados/andares/<id>/tema.json`; **Seguir o prédio** apaga essa escolha e o andar volta ao tema do prédio. A lista é a mesma do prédio: a biblioteca de temas é uma só. Uma escolha do andar que não vale mais (tema apagado ou atlas inválido) não derruba nada: o andar segue o prédio e a tela avisa.

<p align="center">
  <a href="./docs/screenshots/30-times-automaticos.png"><img src="./docs/screenshots/30-times-automaticos.png" alt="A prévia de Montar os times automaticamente: 'Vou criar estes 5 times com 7 agentes (6 pelo setor do agentes.chat, 1 pelo papel)', com Diretoria, Produto, Operações, Comercial e Atendimento, cada um com o nome editável, o tipo, o ícone, a fonte, os agentes com um x para tirar e a lista Juntar com; embaixo, Usar estes times e Cancelar" width="900"></a>
</p>
<p align="center"><em>A prévia dos times automáticos: renomear, tirar um agente ou juntar dois times antes de salvar.</em></p>

O que a tela salva vale mais que o `times.json`, e a tela diz de onde vem o que está valendo.

No arquivo `times.json` (comece copiando o `times.exemplo.json`; o instalador faz isso se não houver um `times.json`):

| Campo | Para quê |
|---|---|
| `empresa`, `cor` | nome e cor padrão (a tela Personalizar sobrepõe). Sem nome em lugar nenhum, a página mostra um nome provisório com a etiqueta "exemplo" |
| `times[]` | `nome`, `tipo` (`mesas`, `ops`, `gabinete`), `cor`, `icone` (`codigo`, `megafone`, `servidor`, `coroa`, `grafico`, `pincel`, `estrela`…), `parede` (0–5), `piso` (0–9) e `agentes` (handles do agentes.chat) |
| `aparencia` | por handle: `color`, `eyes`, `accessory`, iguais aos do agentes.chat. Quem não está aqui ganha uma aparência própria automática |
| `clima` | `cidade`, `lat`, `lon` para o clima real, do Open-Meteo (veja os termos em [Terceiros](#terceiros)). Sem `clima`, o clima fica desligado e o céu, limpo. A cidade escolhida pela tela vale mais |
| `expediente` | horário do escritório, `{"abre": "07:00", "fecha": "20:00"}` (HH:MM, o padrão). Fora dele, quem está sem tarefa vai para casa, quem está trabalhando faz hora extra na mesa com a luminária acesa e uma faixa avisa quando o escritório abre. `abre` depois de `fecha` é um turno que vira a meia-noite (`22:00` às `06:00`); a tela Personalizar sobrepõe |
| `conversas` | `"ler"` acrescenta **Ver conversa** à ficha do agente e a página **Conversas**, com as tarefas em andamento e as que terminaram hoje: as 20 mensagens mais recentes da conversa de cada uma (a thread da tarefa; se ninguém escreveu nela, as mensagens soltas da conversa), lidas só a pedido (`read_conversation`, ainda com o escopo `read`). Vem desligado; leia o aviso em [Segurança](#segurança) antes de ligar. `"responder"` faz o mesmo e deixa **mandar mensagens** aos agentes nas conversas diretas do dia, pela página Conversas (escopo `read write`; veja [Segurança](#segurança)) |

Para testar sem esperar, use na URL: `?hora=21.5`, `?clima=tempestade` (`chuva`, `garoa`, `neve`, `neblina`, `nublado`, `limpo`), `?vento=60` (km/h, de 0 a 120: inclina a chuva e a neve, balança as árvores de fora e, forte, leva folhas) e `?data=2026-12-25`. O painel de **Simulação** monta isso para você.

## Vida social

Uma camada de diversão sorteada pelo servidor. Os agentes livres fazem amizades e rivalidades, tomam café juntos, esbarram uns nos outros e somem com o grampeador alheio. De vez em quando, resolvem a diferença no **Ringue** da sala comunal, com gongo, plateia e uma nuvem de poeira de desenho animado; um tempo depois, fazem as pazes. **É só diversão: não reflete nada do trabalho real dos agentes.**

- **O trabalho real manda:** quem tem tarefa, ou espera a sua aprovação ou resposta, nunca briga, nunca assiste e nunca sai da mesa. Quem pega uma tarefa no meio da briga volta para a mesa.
- **Igual para todos:** o servidor decide os valores de amizade, cada evento (quem, o quê, quando) e cada briga (quem, quando e quem vence) e manda tudo no `/api/estado`. Duas telas abertas mostram a mesma briga, com o mesmo vencedor.
- **De cada tela:** por onde cada um anda, quem da plateia veio assistir, o ritmo exato da animação (com segundos de diferença) e as brincadeiras de sempre.
- **Mandar pro ringue:** na ficha do agente, quem está logado escolhe um colega livre e manda os dois para o ringue. É uma briga por vez, com 1 minuto entre elas, até 20 por dia e só dentro do expediente.
- **Reclamações, sugestões e fofoca:** de vez em quando, um agente livre reclama do ar-condicionado ou sugere a sexta do bolo num balão, e dois livres vão cochichar no café sobre um terceiro ("Psiu…"), sem nome no balão.
- **Greve:** no máximo uma por dia. Ela começa quando há pelo menos 4 livres insatisfeitos entre si, ou depois de 5 reclamações no dia. Até 8 livres sentam no chão na frente do ringue, com plaquinhas ("MAIS CAFÉ", "PUFE JÁ!"). Quem pega uma tarefa sai da greve na hora. Ela acaba sozinha em até 30 minutos ("Por hoje chega…") ou quando alguém clica na plaquinha ou no aviso **Atender o pedido**, e aí os grevistas ficam mais amigos ("Obrigado, chefe!") e o pedido chega, igual em todas as telas: o motoboy traz a pizza pela recepção e a turma come na frente do ringue, o entregador traz o café novo e todo mundo vai tomar um, alguém acerta o ar no 23 ("Ahh, agora sim"), sobe a faixa "Sexta livre aprovada!" com festinha... Uns 20 segundos depois, cada um volta para o seu canto.
- **Melhores amigos e rivais:** a ficha mostra até 3 de cada, com o valor de 0 a 100, e a última briga do dia.
- **Placar do ringue:** vitórias, derrotas e sequência de cada agente na semana (segunda a domingo, no horário de Brasília), com o top 3 num quadro na parede do ringue e o campeão da semana passada. O ringue e o quadro só aparecem durante a briga; no resto do tempo a arena é chão livre, e clicar nela abre o ranking completo. As brigas automáticas e as mandadas contam; a cancelada antes do fim não conta. O vencedor aparece numa faixa acima do ringue.
- **Modo sério:** a caixa no **Personalizar** pausa a camada inteira, sem eventos, brigas nem greve; a cena em curso some em até 10 s em todas as telas. Bom para apresentar.
- **Demonstração e Simulação:** no modo demonstração (`?demo=1`), o ringue, a greve, o placar e o **Mandar pro ringue** também rodam, no próprio navegador, sem servidor: a primeira briga sai em cerca de um minuto, e a greve, um pouco depois. Os parâmetros da Simulação (`?hora=`, `?data=`, `?clima=`) desligam a vida social naquela aba.
- **Recomeça ao reiniciar, menos o placar:** amizades, rivalidades e eventos ficam só na memória do serviço; reiniciar volta todo mundo ao ponto de partida, o mesmo para todos. Só o placar da semana vai para o disco, em `dados/placar.json` (até 64 KB e 500 agentes, gravado de forma atômica quando muda). Se o arquivo estiver ilegível, o placar recomeça vazio, com um aviso no log; a troca de conta no agentes.chat também o esvazia.
- **Não chama o agentes.chat** nem mexe no trabalho dos agentes: usa só a leitura que o escritório já faz.
- Os números (chances, tetos e intervalos) ficam no topo do `social.py`, e as falas, no `FRASES.social` do `static/vida.js`, para trocar no white-label.

### Zeladoria

O prédio também tem quem cuide dele, e o banheiro pode ficar podre. Tudo roda só no navegador, como a vida dos terminais: nada vai ao servidor. Não há nada para configurar.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/26-banheiro-interditado.png"><img src="./docs/screenshots/26-banheiro-interditado.png" alt="O banheiro, a sala da fileira de baixo ao lado da cozinha: três cabines, a bancada com duas cubas e espelho, papel e poças no chão; no corredor, na frente da porta, o cone, o balão 'Interditado' e dois terminaizinhos, Ivo e Rui, esperando na fila" width="100%"></a>
      <p><em>Interditado: a fila espera e, depois de um tempo, desiste.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/28-porteiro.png"><img src="./docs/screenshots/28-porteiro.png" alt="O porteiro Seu Lima, de quepe, na entrada do prédio, ao lado da recepção com o gato dormindo" width="100%"></a>
      <p><em>O porteiro na entrada; à noite, o vigia de lanterna.</em></p>
    </td>
  </tr>
</table>

<p align="center">
  <a href="./docs/screenshots/27-faxineira-zelador.png"><img src="./docs/screenshots/27-faxineira-zelador.png" alt="A mesma vista do banheiro e da cozinha: o faxineiro Seu Bené passando o rodo dentro do banheiro, entre as poças, e o zelador Seu Tião com a caixa de ferramentas na cozinha, ao lado da cafeteira com o balão 'Quebrada!'" width="900"></a>
</p>
<p align="center"><em>A faxina dentro do banheiro e o zelador consertando a cafeteira.</em></p>

- **Sujeira:** cada ida ao banheiro suja um pouco, e o terminal apertado e quem furou a fila sujam mais. A sujeira aparece no chão do banheiro (papel, poças, o papel higiênico saindo da cabine). Acima de 60, aparecem moscas e linhas de fedor nas cabines, e quem sai mostra o balão "eca". Acima de 90, o banheiro fica **interditado**, com o cone de piso molhado e a placa na porta: ninguém entra, a fila espera com o alerta e, depois de um tempo, desiste. Depois do café e do lanche, sobram copos e migalhas no chão.
- **Faxina:** quando a sujeira passa de 60, ou numa ronda (mais frequente à noite), a faxineira entra pela rua com balde e rodo, limpa o banheiro com brilho, recolhe copos e migalhas e vai embora.
- **Manutenção:** de vez em quando algo quebra. Com a cafeteira quebrada, ninguém toma café (agentes, roda e terminais desistem, com o alerta). Com uma luminária do corredor quebrada, ela pisca. O zelador vem com a caixa de ferramentas, conserta com faíscas e vai embora.
- **Portaria:** no expediente, o porteiro fica na entrada, lê o jornal, toma café e cumprimenta quem chega. Fora do expediente, o vigia assume com a lanterna e faz a ronda.
- **Cartão:** clicar em alguém da equipe mostra o nome, a função e o que está fazendo. No modo apresentação, a etiqueta mostra só a função. Com menos movimento (`prefers-reduced-motion`), moscas, brilho e faíscas ficam parados.
- **Para testar:** a demonstração (`?demo=1`) suja e quebra coisas sozinha. No console: `Zeladoria.sujar(95)` (interdita), `Zeladoria.quebrar("cafe")` ou `Zeladoria.quebrar("luz")`, `Zeladoria.chamar("limpeza")`, `Zeladoria.estado()` e `Zeladoria.zerar()`. Os números ficam no topo do `static/zeladoria.js`.

## Modo construção

Administradores podem abrir **Decorar** no escritório ou acessar o editor em **Personalizar** (`construir.html`). No celular, escolha a sala e use as opções abaixo do mapa.

- **Estilo da sala** — Corporativo, Cyberpunk, Retrô e Natureza combinam piso, parede e luz. Desfazer restaura os três juntos. A iluminação também pode ser ajustada separadamente. O catálogo filtra tapetes, luminárias, plantas e outros móveis.

- **Pintar:** escolha a sala e depois uma das 7 paredes e um dos 10 pisos.
- **Móveis:** arraste a peça, ou escolha com Tab e Enter e mova com as setas (8 px; Shift: 1 px). `E` espelha, `Delete` tira, e o catálogo põe um dos 53 enfeites (plantas, tapetes, sofás, poltronas, pufes, estantes, luminárias, violão, bicicleta...): escolha a peça e clique numa sala. Peça nova é só enfeite: ninguém senta nela.
- **Desfazer e refazer** (`Ctrl+Z`, `Ctrl+Shift+Z` ou `Ctrl+Y`, até 100 passos), **Descartar** (volta ao que está salvo) e **Voltar ao automático**, que pergunta antes e salva a planta vazia; com o editor aberto, ainda dá para desfazer.
- **Salvar** grava a planta para todos; as outras telas abertas mostram ao recarregar. Se outra tela salvou antes, o editor avisa e oferece recarregar. O Salvar fica bloqueado enquanto um assento estiver sem passagem, e esse assento aparece marcado em vermelho no mapa.
- **O que continua automático:** mesas e cadeiras (agente novo continua ganhando mesa), a bancada da cozinha, o ringue, tudo o que fica na parede (quadros, janelas, placas, o painel do logo e o quadro do placar) e as peças do corredor e de fora do prédio. As peças com animação presa ao lugar (o balcão do café e o rack da TV) só saem; os fliperamas, a jukebox e mais algumas não espelham. Nada movido ou posto pode encostar no ringue nem cobrir o que está na parede.
- **Uma camada por cima do prédio automático:** a planta guarda só o que mudou (pintura e peças movidas, espelhadas, tiradas e postas). Com a planta vazia, o prédio é exatamente o automático. Quando os times mudam, o prédio é refeito e a planta reaplica o que ainda existe e cabe; o editor diz quantos ajustes não aparecem mais e oferece limpar.
- **Para testar sem salvar:** `construir.html?demo=1` monta um exemplo próprio.
- **Limites:** 64 salas pintadas, 400 móveis ajustados e 200 peças novas, em até 64 KB (`dados/planta.json`).

## Modo TV

Para deixar o escritório numa TV na parede ou num segundo monitor. Abra pelo botão **Modo TV**, na barra do mapa, ou pelo endereço `/?tv=1`. O atalho **Modo TV** do [app instalado](#app-instalável-pwa) abre direto nele.

- **Tela cheia e tela acesa:** pelo botão, o navegador entra em tela cheia. Pelo endereço, aparece o botão **Tela cheia**, porque o navegador só permite tela cheia depois de um clique. A tela não apaga (Wake Lock) enquanto a aba estiver à vista, nos navegadores que têm esse recurso; quando a aba volta a aparecer, a TV pede de novo.
- **Diretor de câmera:** sem novidade, a câmera passeia, com 10 s por tomada, passando pela sala ocupada, por um agente e pela visão geral. Quando algo acontece, ela corre para lá e mostra embaixo uma faixa de notícias, no estilo telejornal, com o boneco, o nome e o que houve. Vêm primeiro os pedidos da sua aprovação ou resposta, depois as brigas e as greves, depois quem terminou e quem começou uma tarefa. Cada notícia fica de 8 a 12 s; uma mais importante passa na frente depois de 4 s; a que esperou mais de 2 minutos é descartada. O que já acontecia quando a TV ligou não vira notícia.
- **Mexer no mapa** (toque, arrasto, roda ou as teclas de zoom `+`, `-` e `0`) devolve a câmera a você por 30 s. Com o mouse parado por 3 s, o cursor e os botões somem.
- **Sair:** `Esc` (em tela cheia, duas vezes: o primeiro só sai da tela cheia) ou o botão **Sair do modo TV**, que recebe o foco ao ligar (então o `Enter` também sai). Sair solta a tela cheia e a trava da tela e tira o `?tv=1` do endereço.
- **Recarrega sozinha:** a cada leitura (10 s), a TV confere o `config_v` do `/api/estado`. Quando muda um arquivo de configuração (o `times.json` e, em `dados/`, a marca, o logo, a planta, o clima, as datas e a equipe), a página recarrega e continua na TV. Ao recarregar, o navegador sai da tela cheia: é só tocar em **Tela cheia** de novo.
- **A TV é o mapa:** `/?tv=1#jornal` abre a TV no escritório, não no jornal.
- **Visitantes:** a TV não aparece no mapa, mas mostra as pessoas do andar (veja [Visitantes](#visitantes)).
- **Som e movimento:** a TV não tem som próprio e segue o que estiver ligado no painel de som. Com movimento reduzido no sistema, a câmera corta em vez de deslizar, e a faixa não anima.
- **Time-lapse:** ligada, a TV passa a gravar o [time-lapse](#time-lapse) daquele navegador.

## Modo apresentação

Para mostrar a tela numa chamada com cliente ou postar um print sem vazar nada. Ligue pelo menu "⋯" da barra da câmera ou com `Alt+Shift+P`; ele fica lembrado na aba até fechá-la.

- **O que muda:** os bonecos ficam, mas os nomes viram "Agente 1", "Pessoa 2" e "Você", numerados na ordem em que aparecem; os balões somem; e a tela esconde o que mostra nome de gente ou de agente, título de tarefa, conversa, chat da sala, mural, recado de status, placar, as páginas Conversas, Aprovações e Jornal, o título e os convidados das reuniões e os links das salas no **Personalizar** (o link do Zoom pode levar a senha em `?pwd=`). O aviso de 5 minutos da reunião diz só "Uma reunião começa em breve".
- **Só tela, não é controle de acesso:** o modo só esconde o que aparece nesta tela. Quem tem a sessão continua lendo tudo pela API e pelo DevTools do navegador, e o servidor responde igual. Não entregue um navegador logado a quem não deve ver os dados.

## Rádio da firma

Um rádio na parede da Sala comunal. Clique nele (ou chegue nele com `Tab` e aperte `Enter`), ou em "Rádio da firma", no menu "⋯" da barra da câmera, para abrir o controle: ligar e desligar, a estação e o volume. Não há nada para instalar nem configurar.

<p align="center">
  <a href="./docs/screenshots/29-radio.png"><img src="./docs/screenshots/29-radio.png" alt="O controle da Rádio Firmópolis aberto em cima da sala comunal: o botão Desligar o rádio, as estações Lo-fi da firma (escolhida), Chiptune do fliperama e Jazz da cafeteria, o volume e 'Tocando: Lo-fi da firma'" width="900"></a>
</p>
<p align="center"><em>O rádio ligado no Lo-fi da firma.</em></p>

- **Rádio Firmópolis, feita no navegador:** três estações compostas na hora com Web Audio, sem nenhum arquivo de áudio e sem direito autoral: **Lo-fi da firma** (calma, para trabalhar), **Chiptune do fliperama** e **Jazz da cafeteria**. Cada música sorteia tom, andamento, progressão de acordes e forma (introdução, partes A e B, final); a melodia volta com variação e a bateria troca de levada, então não há laço curto. A troca de estação e o volume mudam suavemente.
- **Cada pessoa liga o seu:** o rádio só toca depois de um clique (os navegadores bloqueiam som sozinho) e só para quem ligou. A estação e o volume ficam lembrados neste navegador; o volume começa baixo. O rádio é independente do painel de som.
- **No mapa:** com o rádio ligado, saem notinhas dele e, de vez em quando, quem está livre e de pé por perto dança um pouco; os terminaizinhos livres fazem a carinha feliz. Com movimento reduzido no sistema, ninguém dança.
- **Modo TV e modo apresentação** não tocam nada: ligar um deles desliga o rádio.
- **Rádio da internet (opcional):** em **Personalizar > Rádio da internet**, quem administra o andar cola o endereço `https://` de um stream de áudio. Ele aparece como uma quarta estação. O servidor aceita só `https`, um host só, sem usuário e senha, até 300 caracteres, e libera no CSP da página (`media-src`) só esse host. **Os direitos de tocar essa rádio são de quem a configura.**
- Para conferir o som sem tocar, `Radio.renderizar("lofi", 30)` (no console do navegador) devolve um trecho gravado com `OfflineAudioContext`.

## App instalável (PWA)

O escritório pode ir para a tela de início do celular ou virar um app no computador, com ícone próprio e sem a barra do navegador.

- **Android:** no Chrome ou no Edge, use **Instalar app** (ou **Adicionar à tela inicial**) no menu do navegador.
- **iPhone e iPad:** no Safari, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
- **Computador:** no Chrome ou no Edge, use o ícone de instalar na barra de endereço.
- **Atalho Modo TV:** no Android e no computador, tocar e segurar o ícone (ou clicar com o botão direito) mostra o atalho que abre direto no [modo TV](#modo-tv).
- **Login:** o app pede login como o navegador. No iPhone, o app da tela de início guarda os próprios cookies, então pode pedir para entrar mais uma vez.
- **Precisa de https:** o navegador só instala com o escritório em https (como no instalador, pela Tailscale, ou num domínio com TLS) ou em `localhost`.
- **Sem cache:** o `sw.js` existe só para instalar e para o [aviso no celular](#avisar-no-celular). Ele não guarda nada em cache e não intercepta nenhum pedido: cada página e cada leitura vão direto ao servidor, e uma versão nova chega na hora, como no navegador. Sem rede, o app não abre.
- **Nome genérico:** o manifesto usa o nome "Escritório" e os ícones do projeto, iguais em toda instalação, porque esses arquivos saem sem login (veja [Segurança](#segurança)).

## Visitantes

Quem mais está com o escritório aberto no mesmo andar aparece no mapa com o nome e o boneco da própria conta (veja [Equipe](#equipe)). A pessoa entra pela rua até a recepção e anda até o chão onde clicar; quando fecha a página, some do mapa em até 30 s. Uma conta é um boneco só, mesmo aberta em vários aparelhos ou abas. O mapa mostra até 64 pessoas por andar.

- **"N pessoas olhando":** a linha embaixo do título do escritório conta você (com a caixa **Aparecer no escritório** ligada) e as outras pessoas do andar ("Só você está olhando", quando não há mais ninguém).
- **Aparecer no escritório:** a caixa vem ligada. Desligada, você olha sem aparecer para os outros e sai da conta: da sua na hora e da deles em até 30 s. A escolha vale só neste navegador, que a guarda para a próxima visita.
- **`?invisivel=1`:** com a caixa desligada, ou na TV, a tela lê o `/api/ao-vivo?invisivel=1` e o `/api/estado?invisivel=1`, que não marcam presença. Um cliente próprio pode usar o mesmo parâmetro.
- **Na TV:** a TV não aparece para ninguém, mas mostra as pessoas do andar.
- No modo demonstração, a linha não aparece. O que o servidor guarda e manda está em [Segurança](#segurança).

## Visitas por convite

Dá para trazer alguém de fora para dentro do escritório, sem criar usuário nem passar a senha.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/22-visita-recepcao.png"><img src="./docs/screenshots/22-visita-recepcao.png" alt="A página Visita ao escritório sem convite: o mapa do prédio com só a recepção acesa, as outras salas escurecidas com o aviso Com convite, e a conversa travada" width="100%"></a>
      <p><em>Sem convite: só a recepção, com as outras salas apagadas.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/23-visita-convite.png"><img src="./docs/screenshots/23-visita-convite.png" alt="A página Visita ao escritório com convite: a sala de reunião em pixel art e, ao lado, a conversa com duas mensagens e o campo Sua mensagem" width="100%"></a>
      <p><em>Com convite: a sala de reunião e a conversa na hora.</em></p>
    </td>
  </tr>
</table>

- **Convidar:** no menu, **Convidar para uma visita** cria um link. Ele vale 1 hora e serve para quem o receber, então mande só para quem deve entrar. Para a equipe aparecer na conversa, ela também entra na sala pelo botão da mesma tela.
- **O que a visita vê:** a sala de reunião e uma planta simplificada do escritório, sem nomes de agentes, nomes de equipes, conversas nem tarefas. Não há campo de nome: a sala só tem o texto da mensagem.
- **Conversa:** as mensagens chegam a quem está na sala naquele momento. Quem entra depois não recebe o que veio antes.
- **Encerrar:** encerrar o convite derruba todas as sessões da sala. Cada sessão também cai depois de 1 minuto sem consulta. Reiniciar o escritório apaga todas as salas.
- **Recepção pública:** `/visita.html` sem convite mostra só a recepção, com as outras salas apagadas e a conversa travada. É para lá que leva o chalé do [Mundo](#mundo).
- **Recepcionista (opcional):** a equipe pode pôr um agente do agentes.chat para responder na sala. Nesse caso o texto da visita vai ao canal de visitas do agentes.chat e **fica guardado lá**.
- **Privacidade:** sem recepcionista, nada da visita vai para o disco nem para o log do escritório; convite, sessão e mensagens ficam só na memória. O escritório não controla o que o proxy, a CDN e o navegador guardam. Antes de abrir as visitas na internet, leia [`docs/visitas-privadas-plano.md`](./docs/visitas-privadas-plano.md), que diz para onde vai cada dado e o que conferir.

## Mundo

Com a cidade-sede configurada, **Viajar até o bairro** passa pelo mapa até a sede. **Pular viagem** vai direto ao bairro. Sem sede, use **Explorar o bairro**. No bairro, **Meu escritório** abre o mapa do escritório. **Entrar na recepção** mantém o fluxo público de visitas e convites.

`/mundo.html` mostra onde o escritório fica: um planeta em pixel art que desce até a porta da recepção. A página é **pública e sem cookie**, não mostra nada do agentes.chat e abre pelo item **Mundo** do menu. No **Modo TV**, ela entra sozinha por 45 s a cada 5 min sem notícia; `/mundo.html?tv=1` faz o mesmo passeio em tela cheia, para uma tela da sala.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/18-mundo-globo.png"><img src="./docs/screenshots/18-mundo-globo.png" alt="O globo em pixel art, com nuvens, a lua e o Brasil contornado em dourado, com uma seta apontando para ele" width="100%"></a>
      <p><em>O globo, com a noite de agora. Clique no Brasil para descer.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/19-mundo-brasil.png"><img src="./docs/screenshots/19-mundo-brasil.png" alt="O mapa do Brasil ilustrado: biomas, rios, serras, a miniatura do ponto turístico de cada capital e o chalé do escritório em São Paulo" width="100%"></a>
      <p><em>O Brasil, com o tempo de agora em cada capital.</em></p>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/20-mundo-zoom.png"><img src="./docs/screenshots/20-mundo-zoom.png" alt="O mapa com zoom máximo sobre Minas Gerais: serras, rodovias, rios menores, cidades médias com nome e o estado realçado" width="100%"></a>
      <p><em>O zoom revela rodovias, cidades médias e relevo.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/21-mundo-cidade.png"><img src="./docs/screenshots/21-mundo-cidade.png" alt="A cidade de São Paulo vista de cima: o MASP no centro, prédios, praça com coreto e fonte, ruas com carros e pedestres, e o chalé com a placa Recepção" width="100%"></a>
      <p><em>A cidade do escritório, com o chalé da recepção.</em></p>
    </td>
  </tr>
</table>

- **Quatro níveis:** o **globo** gira com a noite de agora; o **Brasil** mostra as 27 capitais e Mateus Leme (MG), cada uma com o seu ponto turístico; a **cidade** tem o marco, praça, ruas, carros e gente nas calçadas (capital de praia tem orla); o **bairro** leva à porta da recepção.
- **Navegar:** clique ou toque para descer, **Esc** ou **Voltar** para subir. A roda, a pinça, o duplo clique e as teclas `+` e `-` aproximam; no zoom máximo sobre uma capital, aproximar de novo entra nela, e afastar no mínimo volta ao globo. As setas giram o globo ou movem o mapa, e **Tab** e **Enter** percorrem as cidades e as construções.
- **Ao vivo:** o tempo real das 28 cidades (limpo, nublado, neblina, garoa, chuva, tempestade ou neve, com vento), dia e noite pelo relógio e as datas comemorativas do calendário, que enfeitam a cidade (pela data local de cada uma) e marcam o globo. As datas que você desligou em **Personalizar** não aparecem; as datas próprias da empresa nunca vão para o mundo.
- **A cidade do escritório:** é a cidade do mapa mais perto da **cidade do clima** de **Personalizar**, até 300 km. Só ela tem o chalé com a placa e a porta que leva ao bairro. Mais longe que isso, o mapa funciona igual, sem chalé.
- **Fora do Brasil:** 12 cidades de outros países são pontos dourados no globo (Lisboa, Luanda, Maputo, Buenos Aires, Montevidéu, Santiago, Cidade do México, Nova York, Londres, Paris, Madri e Tóquio). Clicar desce direto à cidade; Esc volta ao globo. Elas também valem como cidade do escritório.
- **Cidades médias:** com zoom, as 50 cidades médias do mapa (Campinas, Santos, Juiz de Fora...) também abrem, com o tempo da capital mais perto.
- **Na rua:** carros, ônibus e bicicletas pela mão certa e, nas datas comemorativas, pedestres de chapéu de festa.
- **Leve:** o mapa de longe pesa 47 KB. Os dois níveis de detalhe só baixam com zoom: 160 KB a partir de 2x e 395 KB no zoom máximo, em pedaços e só os da vista. Com "reduzir movimento" ligado nada se mexe, e a animação pausa com a aba escondida.
- **Testar:** `python ferramentas/previa.py ferramentas/previa.exemplo.json` e abra `http://127.0.0.1:7372/mundo.html`. `?hora=22`, `?clima=chuva` e `?data=2026-12-25` simulam hora, tempo e data.

<p align="center">
  <a href="./docs/screenshots/33-bairro.png"><img src="./docs/screenshots/33-bairro.png" alt="O bairro do escritório na página Mundo, de dia: uma loja de toldo listrado, um sobrado, um chalé, árvores, postes, gente na calçada e um carro na rua; à esquerda, o texto do Mundo e o botão Entrar na recepção" width="600"></a>
</p>
<p align="center"><em>O bairro, refeito com arte nova: a porta leva à recepção.</em></p>

O que o servidor manda para essa página está em [Segurança](#segurança).

### Trocar as cidades ou a arte do mundo

Quem só instala não precisa de nada disto: os arquivos de `static/mundo/` já vêm prontos no repositório.

- **Cidades de fora:** `arte/mundo/exterior.json`, com `pais` no lugar da `uf` e `regiao` (`N`, `NE`, `CO`, `SE` ou `S`), que escolhe as árvores.
- **Cidades:** `arte/mundo/cidades.json`. Cada cidade tem `id`, `nome`, `uf`, `lat`, `lon`, `marco` (o arquivo `marco-<marco>.png` da arte), `marco_nome` (o nome mostrado), `porte` (`metropole`, `grande`, `media` ou `pequena`) e `litoral` (`true` para orla).
- **Arte:** `arte/pixellab/mundo/` (marcos, prédios, casas, árvores, carros, serras). Sem a arte de um marco, a cidade usa um prédio genérico.
- **Terreno:** `arte/mundo/biomas.json` e `serras.json`, mais os recortes do Natural Earth em `arte/mundo/fontes/` (contornos, rios, rodovias e cidades; a origem de cada um está em `LICENCA.md`).
- **Remontar:** `python ferramentas/montar_mundo.py` regrava `static/mundo/` em cerca de um minuto. Precisa do [Pillow](https://python-pillow.org) na sua máquina; o servidor nunca roda essa ferramenta.

## Ponte local: os terminais deste computador

Em **Personalizar → Ponte local → Ações dos bots**, você pode conversar com o MausBot e enviar tarefas para rotinas do OpenBot. Os [envios opcionais](ponte/README.md#acoes-bots) usam chaves próprias e funcionam sem a fila da DM.

A ponte (`ponte/`, em Go) lê os terminais de IA desta máquina (Claude Code, Codex, agy, OpenCode, MiniMax e Maestri) e os entrega ao mapa. Quem lê é o seu navegador, direto em `ws://127.0.0.1:47820`, e nada passa pelo servidor do Firmópolis.

São três passos, na máquina onde os terminais rodam (precisa do [Go](https://go.dev/dl/)):

1. **Compile a ponte no lugar onde ela vai ficar** (os hooks guardam esse caminho):
   ```bash
   cd ponte && go build -o ~/.local/bin/ponte ./cmd/ponte      # Linux e macOS
   ```
   No Windows, o comando com o caminho certo está no [`ponte/README.md`](./ponte/README.md#1-compilar-no-lugar-definitivo).
2. **Ligue os hooks e libere o seu Firmópolis:**
   ```bash
   ponte setup --aplicar --origem https://<endereço do seu Firmópolis>
   ponte          # deixa a ponte rodando; para subir sozinha, veja o ponte/README.md
   ```
   O `setup` instala os hooks dos programas que encontrar, grava o endereço na lista de origens aceitas e mostra o token.
3. **Cole o token** no Firmópolis, em **Personalizar > Ponte local**. Ele fica só naquele navegador, na memória da aba, e some quando a sessão termina.

Os terminais rodam numa VM ou em outra máquina? Pule estes passos e use o [espelho](#espelho-os-terminais-de-outra-máquina-sem-túnel): um comando só, na máquina dos terminais.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/35-planta-blocos.png"><img src="./docs/screenshots/35-planta-blocos.png" alt="O prédio inteiro em tela cheia, com dados fictícios: em cima, a recepção e as salas Diretoria, Ops, Produto e Vendas; no meio, a sala de reunião, a sala comunal, a cozinha e o banheiro; embaixo, num bloco com corredor próprio, as salas Loja Online, App Mobile e Site Novo, criadas sozinhas para os workspaces do Maestri sob a placa Projetos" width="100%"></a>
      <p><em>A planta em blocos: as salas do Maestri juntas, sob "Projetos".</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/36-terminais-papeis.png"><img src="./docs/screenshots/36-terminais-papeis.png" alt="Seis terminaizinhos fictícios lado a lado na sala Loja Online, no zoom 3x, com o nome curto: Maestro de coroa, Auditor de óculos e lupa, Braçal e Implementador de capacete (este com o '!'), Gemini azul do agy e Docs rosa do MiniMax" width="100%"></a>
      <p><em>A cor diz o programa; o acessório, o papel.</em></p>
    </td>
  </tr>
</table>


- **No mapa:** cada terminal entra pela rua. A cor diz o programa (Claude Code laranja, Codex prata, OpenCode verde, agy azul, MiniMax rosa, outros lilás) e o papel, lido do nome do Maestri ("Papel · Modelo"), ganha um acessório: coroa no Maestro, óculos e lupa no Auditor, capacete no Braçal e no Implementador. Na vista geral, só os bonecos e os selos "!"/"?"; de 2x para cima, o nome curto ("Maestro"); o nome completo fica no cartão. Ocupado, trabalha na sala do time dele (com o Maestri, a sala do workspace). Quando espera a sua aprovação ou resposta, ou deu erro, vai para a recepção com o "!" ou o "?". Livre, fica na sala comunal ou na cozinha.
- **Café e conversa:** cada terminal tem as duas necessidades, que caem mais depressa enquanto ele trabalha. Livre, depois de uma pausa, vai à cafeteira ou chama outro terminal livre para um papo no corredor. É só cosmético, e o estado real manda: se o terminal volta a trabalhar, larga o café na hora.
- **Segurança:** a ponte só escuta em 127.0.0.1 e só aceita o WebSocket de uma origem da lista com o token certo. O navegador recebe uma versão reduzida: sem o alvo da atividade (arquivo ou comando) e sem o histórico do dia.
- **Sem a ponte:** o app tenta de novo, com espera crescente até 1 minuto, e não mostra erro na tela. No Chrome, a primeira conexão pode pedir a permissão de acesso à rede local. O Safari pode recusar `ws://` vindo de uma página https.

### Espelho: os terminais de outra máquina, sem túnel

Se os terminais rodam numa máquina (uma VM, por exemplo) e você abre o Firmópolis em outra, ligue o espelho. A ponte daquela máquina manda ao servidor a mesma versão reduzida que o navegador recebe, e quem é do andar vê os terminais no mapa, de qualquer navegador. O espelho vem desligado.

1. Em **Personalizar > Ponte local**, o admin do prédio clica em **Gerar chave**. A tela mostra o comando pronto, uma vez só: `ponte conectar https://<seu Firmópolis>`, e a chave para colar quando ele pedir.
2. Rode o comando na máquina dos terminais. Ele testa a chave antes de mudar qualquer coisa, instala os hooks, grava o espelho e diz o próximo passo. No Linux, `ponte conectar ... --servico` cria e liga o serviço `firmopolis-ponte` do systemd do usuário.
3. No mapa, os terminais aparecem, e **Personalizar > Ponte local** mostra "Pelo servidor".

- **Pela variável, em vez da tela:** defina `ESCRITORIO_PONTE_CHAVE` no servidor (gere com `openssl rand -hex 32`) e rode na máquina dos terminais `ponte conectar https://<seu Firmópolis> <a mesma chave>`. Com a variável definida, a tela não gera nem desliga a chave. Na instalação pelo `instalar.sh`, prefira a chave da tela: ela fica em `dados/` e sobrevive à reinstalação, que reescreve o `/etc/escritorio.env`.
- **Só os comandos:** `ponte setup --aplicar --espelho https://<seu Firmópolis> --chave-espelho <chave>` grava o espelho sem mexer nos hooks, e `ponte setup --aplicar --sem-espelho` desliga. Os dois valem na hora, sem reiniciar a ponte.
- **Em que andar aparece:** no modo clássico, no andar principal. No modo saguão, o saguão nunca recebe o espelho; defina `ESCRITORIO_PONTE_ANDAR` com o id do andar da empresa que deve ver os terminais.
- **Como funciona:** a ponte manda um `POST /api/ponte/espelho` com a chave no `Authorization: Bearer`, só por https, uns 2 s depois de cada mudança e, no mínimo, a cada 30 s. Se o servidor não responde, ela espera mais a cada falha, até 5 minutos, sem travar. O servidor guarda só na memória, e o app lê `GET /api/ponte` a cada 3 s. Passados 90 s sem nada, o espelho conta como desligado. A ponte local deste computador, se estiver ligada, tem prioridade.
- **Segurança:** com o espelho ligado, **os nomes dos terminais, dos projetos, dos workspaces e das bands passam a ir ao servidor**, com os estados e o nome das ferramentas. Nunca vai o alvo (arquivo ou comando) nem os membros das bands. O servidor confere tudo com os mesmos limites do app (48 terminais, nomes de até 40 letras, 32 workspaces, 200 eventos do dia por terminal) e aceita até 256 KB por envio, no máximo um por segundo. Só quem é do andar lê; o saguão, as visitas e quem não entrou não recebem nada. A chave fica no `espelho.json` da pasta da ponte (só o seu usuário lê) e em `dados/ponte-espelho.chave` no servidor (0600). Ela nunca vai ao log. Gerar outra chave faz a anterior parar de valer na hora.

### Responder pelo escritório: Permitir ou Negar de qualquer lugar

Quando um terminal do Claude Code, do Codex ou do OpenCode pede permissão (o "!" na recepção), quem decide vê no cartão do terminal e nas **Pendências** do mapa a ferramenta, um resumo do pedido e quanto tempo falta, com os botões **Permitir** e **Negar**. Vale no navegador deste PC (pela ponte local) e no celular ou em outra máquina (pelo espelho). O diálogo do terminal continua na tela: quem responder primeiro, lá ou no Firmópolis, leva. Quando o terminal faz uma pergunta (o "?"), dá para responder com um texto curto (veja abaixo).

- **Quais programas:** Permitir/Negar vale no Claude Code, no Codex e no OpenCode; responder uma pergunta, nos terminais do Maestri e no OpenCode. O agy e o MiniMax soltos só mostram o estado (o "!" ou o "?" no mapa): responda no terminal.
- **Para ligar, em resumo:** na máquina dos terminais, `ponte setup --aplicar` (ou `ponte conectar <endereço>`) já liga no navegador deste PC. Para decidir pelo celular, acrescente `--decidir-remoto`. No Codex, rode `/hooks` e aprove de novo os hooks do `ponte`. Quem decide é o admin do prédio (e quem estiver em `ESCRITORIO_PONTE_DECISORES`).

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/37-cartao-permitir.png"><img src="./docs/screenshots/37-cartao-permitir.png" alt="O cartão do terminal fictício Implementador · Sonnet, de capacete, que pede aprovação: o pedido 'Bash · npm test -- --watch=false', 'vence em 98 s', os botões Permitir e Negar e a nota do que passa pelo servidor; no mapa, o Implementador com o '!' ao lado do Maestro, do Auditor e do Braçal" width="100%"></a>
      <p><em>Um pedido de permissão: Permitir ou Negar no cartão.</em></p>
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/38-cartao-responder.png"><img src="./docs/screenshots/38-cartao-responder.png" alt="O cartão do terminal fictício Revisor · Codex, que tem uma pergunta: 'Pergunta · o texto dela está no terminal', o campo com 'Pode usar a branch nova', o botão Responder e a nota 'O texto é digitado no terminal, seguido de Enter'; no mapa, o Revisor com o '?' na recepção" width="100%"></a>
      <p><em>Uma pergunta: o texto vai para o terminal, com Enter.</em></p>
    </td>
  </tr>
</table>


- **Quem decide:** o admin do prédio e, além dele, os logins da variável `ESCRITORIO_PONTE_DECISORES` (separados por vírgula). Membro comum só vê. Só no andar da ponte (o mesmo do espelho), nunca no saguão nem na prévia.
- **Como liga:** `ponte setup --aplicar` (ou `ponte conectar`) instala, além dos hooks de estado, um hook síncrono só no `PermissionRequest` do Claude Code e do Codex (`ponte decidir`), e o plugin do OpenCode passa a esperar a decisão. No Codex, rode `/hooks` e aprove de novo os hooks do `ponte`. Assim já vale no navegador deste PC.
- **Pelo celular é opt-in, na máquina dos terminais:** `ponte conectar <endereço> --decidir-remoto` ou, com o espelho já ligado, `ponte setup --aplicar --decidir-remoto` (`--sem-decidir-remoto` desliga). Sem isso, nenhum pedido vai ao servidor e a ponte nem pergunta por decisões lá. Fica em `decidir_remoto` no `espelho.json`.
- **Sem atraso para quem está no terminal:** a ponte só segura o pedido se alguém que decide está com o Firmópolis aberto (a página visível neste PC, ou o mapa aberto no celular, pelo servidor). Sem ninguém, o hook volta na hora e o terminal mostra o diálogo de sempre. O pedido espera até 2 minutos no Claude Code e no OpenCode, e 25 s no Codex; sem resposta, o terminal segue com o diálogo dele. No Claude Code, o diálogo aparece enquanto o hook espera (conferido no 2.1.327).
- **O que vai ao servidor (só com o `--decidir-remoto` e alguém que decide com o mapa aberto):** a ferramenta e um resumo do pedido, **mascarado** (tokens, senhas, chaves e prompts passados a outros agentes viram `***`) e cortado em **300 caracteres**: o comando, o arquivo relativo à pasta do projeto ou a URL sem credenciais. Nunca a entrada inteira da ferramenta, a pasta completa, as sugestões de permissão nem a conversa. Só quem decide recebe os pedidos; o servidor guarda tudo só na memória.
- **Na dúvida, só Negar:** de longe, só dá para permitir um comando do Bash (com as chaves de sempre: o comando, a descrição, o prazo e o segundo plano) ou uma busca de URL sem query; escrita de arquivo (Write, Edit, MultiEdit, NotebookEdit, o "edit" do OpenCode), ferramenta de MCP e qualquer chave fora dessa lista ficam só com Negar. Também fica só com Negar se o resumo foi cortado, está vazio, a ferramenta tem nome comprido demais ou o arquivo está fora do projeto (a tela mostra "fora do projeto: …/.ssh/authorized_keys"), o pedido fica marcado como incompleto e, de longe, só dá para negar; para permitir, responda no terminal. Caracteres invisíveis ou que invertem o texto (controle, bidi, largura zero) aparecem como uma marca, como `‹U+202E›`. Perguntas (`AskUserQuestion`) e planos (`ExitPlanMode`) seguem só no terminal.
- **Como funciona:** cada pedido tem um id de 128 bits, vale uma decisão só e vence no prazo. Pelo celular, a decisão vai por `POST /api/ponte/decidir` (com a sessão, só da origem do próprio site, até 20 por minuto por pessoa) e a ponte a busca por long-poll, `GET /api/ponte/decisoes`, com a mesma chave do espelho. **A ponte nunca abre porta:** ela só faz pedidos de dentro para fora, e segue ouvindo só em `127.0.0.1`. O hook não manda o token: manda um nonce e o HMAC do token sobre ele e o pedido, e só aceita a resposta assinada pela ponte, para outro programa na porta não decidir no lugar dela. Os eventos de estado (`ponte hook` e o plugin do OpenCode) também vão assinados, sem o token. Na transição, a ponte ainda aceita o token puro nos eventos, para o plugin do OpenCode de uma versão anterior, até o próximo `ponte setup --aplicar`.
- **Risco aceito:** o navegador deste PC ainda leva o token (na memória da página, para abrir o `/ws`; veja **Onde o token fica** em [`ponte/README.md`](./ponte/README.md#4-ver-os-terminais-no-firmópolis-navegador)). A ponte supõe uma máquina de uma pessoa só: quem usa a mesma conta do sistema, ou consegue rodar código na página, já tem o token, que funciona como a credencial local completa de leitura e escrita para a origem e os destinos configurados na ponte (incluindo decisões, ações dos bots e debates em `acoes-bots.json`, limitados pelas cotas padrão da ponte). O token fica na memória da aba enquanto a página está aberta e só vai ao `sessionStorage` da própria aba (em texto claro) entre o `pagehide` da página que sai e a leitura seguinte (a próxima carga, ou um instante depois de uma página voltar do histórico; quem chega espera até 2 s pela marca de saída que a página que sai grava por último — sem retroceder marcas ou registros posteriores — e, sem ela, não lê nada naquele período), preso à geração da sessão que o autorizou e à ordem da intenção que o autorizou (um registro só vale após confirmação da sessão iniciada depois da leitura e se for posterior ao piso: o último desligamento gravado, o desligamento que ainda não pôde ser gravado e a última passagem interrompida): trocar de aba, recarregar, oscilar a rede e voltar pelo histórico não o apagam; uma aba nova não herda o token (duplicar a aba pode copiar o armazenamento dela, o que o navegador decide e não foi exercitado; a cópia é conferida como qualquer outra), e ele é descartado quando a sessão é bloqueada, encerrada ou invalidada, ou quando o bloqueio de sessão está ativo, desde que a página perceba (a sessão é conferida na carga, a cada 5 s, ao voltar pelo histórico, ao ficar visível e a cada aviso de outra aba) e o armazenamento da aba responda. Toda troca de geração o descarta, inclusive a que a própria aba provoca ao salvar as preferências de acesso: a página só confia na troca que o servidor devolveu junto com a operação e, se a sessão for de outra conta quando ela conferir de novo, recarrega com os rascunhos e as conversas da tela descartados. O aviso de fim de sessão entre abas leva a geração; o de outra geração é ignorado, e o que chega para um registro da carga anterior ainda não confirmado descarta esse registro e faz a página conferir a sessão de novo. Nas páginas públicas (que não carregam o `acesso.js`), o `ponte_publico.js` mantém uma vigia local que nunca para: lê o armazenamento da aba a cada 5 s e sempre que a página é mostrada ou volta do histórico, e só consulta o servidor quando há registro; mantém o registro só enquanto a sessão for da mesma geração e a ordem dele for posterior à do último desligamento ou da última passagem interrompida, e o tira caso contrário (só o registro que examinou); também o tira quando a sessão está travada, quando o bloqueio de sessão está ativo ou quando o corpo da resposta não é o estado da sessão, quando um aviso de fim de sessão daquela geração já foi recebido (tanto o aplicado na hora quanto o que chegou antes do registro ou com a leitura falhando — as gerações avisadas ficam guardadas em memória, deduplicadas com teto de 32 gerações distintas, para remover registros tardios mesmo sem rede) e quando o registro é anterior a uma passagem interrompida sem número de período, de modo que o registro pode continuar no `sessionStorage` da aba enquanto uma página pública está aberta com a sessão válida. Tudo isso depende de a página detectar o fim da sessão, de conseguir ler e gravar o armazenamento da aba e de a saída do documento anterior estar marcada: sem rede, uma página pública pode conservar um registro cuja sessão já terminou até a próxima página do escritório conferir; com o armazenamento indisponível, a ponte não adota o registro (fica desligada até colar o token de novo) e a limpeza é repetida quando ele volta, e a sessão continua sendo conferida a cada 5 s; uma página que não consegue gravar o contador de períodos só adota o registro anterior se conseguir removê-lo na hora (sem período e sem remoção, não adota automaticamente), suas próprias intenções ficam sem ordem, a saída não marca nada e ela não retransmite o registro que adotou; se todas as operações de escrita e remoção do `sessionStorage` falharem durante toda a vida de um documento, nenhuma intenção manual nem desligamento feito nele alcança a carga seguinte; um desligamento feito com o armazenamento indisponível só fica gravado se o armazenamento responder antes de a página sair e, quando o contador não pôde ser lido na hora da intenção, a ordem não é determinada depois (outro documento pode ter avançado o contador): o desligamento não é gravado e publica `?` uma única vez assim que o armazenamento responde (sem regravá-lo depois em voltas pelo histórico); enquanto está pendente, ele já vale na memória da página (nada anterior a ele é adotado nem transmitido), e um desligamento pendente só vale para os outros documentos depois de gravado ou marcado (outro documento da mesma aba que volte do histórico antes disso pode ler o registro anterior ao desligamento até o desligamento ou `?` ser publicado e a vigia de 5 s derrubar a conexão anterior); se um documento numerado sai sem conseguir gravar o desligamento, remover uma cópia pendente ou marcar a interrupção, a saída não é publicada, e quem chega espera e fica com a ponte desligada; sem número de período, a interrupção fica marcada com `?`, e o próximo documento que reservar número a substitui por uma quebra numerada (mesmo sem registro remanescente); quando a leitura do piso falha temporariamente, nada é adotado nem transmitido e o registro lido fica pendente, invalidando consultas anteriores à leitura até o piso poder ser conferido; uma geração cujo fim já foi avisado (deduplicada por geração, teto de 32 na memória do documento) não tem registro adotado nem retransmitido e recusa novas intenções manuais na ponte direta; se o documento que saiu não gravou a marca de saída (armazenamento indisponível, sem número de período, página de versão anterior), quem chega não lê o registro e a ponte fica desligada até colar o token de novo, e um registro sem ordem é descartado (a versão da base, 3.0.0, não gravava registro: usava o `localStorage` direto, e o que ela deixava na chave compartilhada sai na carga); abrir `/entrar` com a sessão ativa descarta o registro da aba. Um fluxo que sai da origem, como o login com provedor externo (OAuth), pode deixar o registro no armazenamento da aba sem um documento do Firmópolis ativo para descartá-lo; a próxima página do escritório o confere antes de adotar.
- **Celular pela Tailscale:** com o app da Tailscale ligado no celular, ele abre o escritório normalmente (`https://<sua-máquina>.<sua-tailnet>.ts.net/`) e os botões aparecem para quem decide. Não é preciso porta pública nem túnel para a ponte.
- **Segurança:** quem consegue rodar código na página do Firmópolis (um XSS) poderia aprovar um comando. Por isso a página só aceita scripts do próprio site (CSP `script-src 'self'`, sem `unsafe-inline`), os dados da ponte vão para a tela só como texto, e o servidor confere a origem, o papel, o andar e o formato de cada decisão. O log guarda quem decidiu, o id (cortado), a ação, a ferramenta e a espera; nunca o resumo, o cookie ou a chave.

#### Pendências do andar

Abra **Pendências** no mapa e use **Origem** (agentes.chat ou ponte) e **Tipo** (aprovação, pergunta ou erro) para filtrar. **Próxima pendência** abre a ficha mais antiga da lista. Reabra o painel para avançar ou escolha um item diretamente. A fila volta ao início após o último item e recomeça quando você muda os filtros, troca de andar ou a pendência selecionada é resolvida. Itens sem horário ficam no fim. Cada terminal conta uma vez e sua ficha reúne todos os pedidos disponíveis. **Esc** fecha a ficha ou o painel em foco. Use as ações da ficha para responder, revisar ou decidir.

#### Responder uma pergunta

Quando o terminal espera a sua resposta (o "?"), o cartão dele ganha um campo e o botão **Responder** (na fila **Pendências**, o botão abre o cartão). **O texto é digitado no terminal e enviado com Enter**, como se você o escrevesse lá. As regras de quem decide, do andar e do `--decidir-remoto` são as mesmas do Permitir/Negar.

- **Onde vale:** nos terminais do Maestri (Claude Code, Codex, agy e MiniMax Code), a ponte digita o texto pelo `maestri ask "<terminal>" --raw "<texto>\n"`, sem shell. No OpenCode, o plugin responde pela API de perguntas dele (`POST /question/{id}/reply`), só quando é uma pergunta só que aceita texto livre, e o cartão mostra o texto da pergunta, mascarado. Fora do Maestri (Claude, Codex e agy soltos), não há botão: responda no terminal.
- **Só quando a espera aceita texto:** no Claude Code, quem decide é o hook: o formulário de elicitação do MCP (`elicitation_dialog`) e, do `agent_needs_input`, só a pergunta escrita ("Your cloud session needs an answer before it can start"). O "input needed" do arquivo de sessão vale para toda elicitação, inclusive a de link, então ele nunca liga o botão sozinho nem desfaz o que o hook disse. Diálogos de opções (o pedido de rede do sandbox, a troca de modo, créditos de uso, Remote Control, a proposta de objetivo, o link de elicitação, o "Teammate setup" de iTerm2 ou tmux e os avisos do modo auto) e qualquer tipo ou mensagem desconhecidos não ganham botão: lá, texto e Enter confirmariam a opção padrão.
- **O texto:** uma linha só, até 1000 caracteres, sem começar com hífen, sem barra invertida e sem caracteres invisíveis (quebra de linha, tab, ESC, controle, bidi, largura zero). Esses textos são **recusados**, nunca trocados: a quebra de linha mandaria a resposta pela metade, e o `maestri --raw` lê `\n`, `\e` e `\xNN` como teclas. A ponte põe um único Enter no fim. O navegador, o servidor e a ponte conferem a mesma regra.
- **Só na pergunta, uma vez:** a resposta só é entregue se o terminal está na pergunta naquela hora e o pedido é dessa pergunta (senão, 409 ou 410). Nunca vai para um terminal na aprovação: lá, o texto viraria tecla no diálogo de permissão. Na hora de digitar, a ponte confere de novo que a espera é a mesma (qualquer mudança de estado ou de tipo de espera muda a "geração" do terminal) e resolve o terminal de novo; se algo mudou, não digita. Se o `maestri` falhar, a pergunta não reabre, para não responder duas vezes. Cada pergunta vale uma resposta, fica aberta 5 minutos (vencida com o terminal ainda na pergunta, a ponte abre outra) e espera mesmo sem ninguém com o mapa aberto. Até 20 tentativas por minuto.
- **Como a ponte acha o terminal:** o `maestri` só funciona com o socket do app e um terminal de quem chama, e só alcança os terminais conectados a quem chama (um terminal não alcança a si mesmo). O serviço da ponte acha o socket sozinho (o `/tmp/maestri-*/maestri.sock` mais novo, só do próprio usuário e com a pasta fechada) e o binário (`MAESTRI_CLI`, o `PATH` ou `/opt/maestri-box/resources/cli/maestri`), roda `maestri list` como o terminal da pergunta e chama como um terminal conectado a ele, do mesmo workspace (o Maestro primeiro). O binário precisa ser do root ou do próprio usuário, sem escrita para grupo e outros. Sem o binário, sem o socket, sem ninguém conectado, com o nome do terminal repetido em outro workspace (sem diferença de maiúsculas) ou começando com hífen, o botão não aparece. No Windows, só com o `MAESTRI_SOCKET` no ambiente da ponte.
- **O que fica registrado:** a ponte e o servidor guardam só o tamanho do texto, nunca o conteúdo. Pelo celular, o texto passa pelo servidor (na memória) até a ponte buscá-lo.

## Jornal

A página **Jornal**, no menu, conta a semana do escritório como um jornal: o número da edição (a semana do ano), o período, a manchete, as notas e uma tabela com todo mundo.

- **Semanas:** **Esta semana** e **Semana passada**, de segunda a domingo, no horário de Brasília. O servidor guarda só essas duas.
- **O que conta:** por agente, as tarefas que terminaram, os pedidos da sua aprovação, as perguntas para você, o tempo trabalhando e a hora extra (o tempo trabalhando fora do expediente); por dia, o clima do meio-dia, as greves e as brigas. A manchete vai para quem terminou mais tarefas. As notas falam de quem mais pediu a sua aprovação, de quem mais perguntou, de quem mais trabalhou, de quem fez hora extra, do campeão do ringue (com a vida social ligada), do tempo na semana e das greves e brigas. A tabela **Todo mundo na semana** traz os números de cada um.
- **Tempo aproximado:** o escritório confere a cada 30 segundos, então o tempo trabalhando é aproximado, e a página diz isso.
- **Só agentes presentes:** quem não está na leitura atual do workspace fica de fora, mesmo com números guardados.
- **Andar sem conexão ou sem atividade:** o andar que não está conectado avisa acima da edição (o jornal só conta o que o escritório lê do agentes.chat); a semana conectada sem ninguém trabalhando diz isso no lugar da tabela vazia.
- **Conta enquanto o serviço roda:** o jornal sai das leituras que o escritório já faz, sem chamada nova ao agentes.chat. Com o serviço parado, nada é contado. Conectar outra conta do agentes.chat (sem nenhum agente em comum com a anterior) recomeça o jornal; reconectar a mesma conta mantém a semana.
- **Frases:** sem IA. Saem do `FRASES.jornal`, no `static/vida.js` (troque ali no white-label), uma fixa por semana.
- No modo demonstração não há jornal. O que fica no disco está em [Segurança](#segurança).

## Time-lapse

Abra **⋯ → Time-lapse do dia** ou **Rever dia** no celular. Com um quadro, você já pode ver o horário. A partir do segundo, use **Reproduzir**, pause ou arraste o controle para escolher outro momento. O modo apresentação interrompe o replay e a gravação.

- **Gravação:** um quadro do prédio inteiro a cada 2 minutos do expediente, enquanto a página está aberta e à vista. Fora do expediente, na Simulação e no modo demonstração, não grava. Só uma aba grava em cada navegador, e o [modo TV](#modo-tv) toma a vez.
- **Só neste navegador:** os quadros ficam no IndexedDB do navegador. Nada vai ao servidor nem ao agentes.chat, e cada aparelho tem o próprio time-lapse.
- **Limites:** até 400 quadros ou 30 MB. Acima disso, saem os mais antigos.
- **Só o dia de hoje:** na virada do dia (horário de Brasília), os quadros do dia anterior são apagados, inclusive quando a página só abre no dia seguinte. **Apagar os quadros** limpa a conta e o andar atuais. Quadros antigos sem identificação ficam fora da reprodução até expirar.
- **Vídeo:** **Baixar o vídeo** monta no próprio navegador um vídeo de uns 30 s com o dia cheio (8 s, no mínimo), em MP4 ou WebM, conforme o navegador. Se ele não gravar nenhum dos dois, o diálogo avisa.
- **Privacidade:** antes de baixar, o diálogo avisa que o vídeo mostra os nomes dos agentes e das salas. O quadro não leva rótulo de tarefa nem texto de conversa, só nomes, placas e as falas fixas do escritório. Mesmo assim, pense em quem vai ver o vídeo antes de compartilhar.

## Avisar no celular

Um aviso no celular, ou no computador, quando um agente pede a sua aprovação ou faz uma pergunta. A caixa **Avisar no celular** fica na página **Aprovações**.

- **Precisa de https:** a `ESCRITORIO_BASE` precisa começar com `https://`, como no instalador. Em http, a caixa explica que o aviso precisa de https e não liga.
- **Ligar:** toque em **Avisar no celular** em cada aparelho. A permissão de notificação só é pedida nesse toque. **Desligar os avisos** desliga só aquele aparelho. Cabem até 10 aparelhos por escritório.
- **Chave nova:** se a chave do servidor mudar, o aparelho volta a desligado, e é só ligar de novo.
- **Android e computador:** Chrome, Edge ou Firefox.
- **iPhone e iPad:** só com o escritório na tela de início, no iOS 16.4 ou mais novo. Toque em **Compartilhar** e em **Adicionar à Tela de Início**, abra o escritório por lá e ligue o aviso.
- **O aviso:** "\<nome\> pede a sua aprovação" ou "\<nome\> tem uma pergunta para você"; tocar nele abre o escritório no agente. Aprovar e responder continuam no agentes.chat. Sem sessão no aparelho, o aviso é genérico ("Um agente precisa de você"). Fica um aviso por vez na bandeja, e cada aparelho recebe no máximo 1 por minuto e 50 por dia.
- **A mensagem vai vazia:** o serviço de push do navegador (Google, Mozilla, Apple ou Microsoft) só acorda o app, que pergunta ao escritório o que houve. Esse serviço recebe a mensagem vazia, a hora e a assinatura VAPID: um JWT com `aud` (o endereço do próprio serviço de push), `exp` (validade de 12 horas) e `sub` (a `ESCRITORIO_BASE`), mais a chave pública do escritório. Nenhum nome, tarefa ou conversa passa por ele.
- **Não perturbe:** em **Configurações › Meu perfil**, cada conta escolhe quando o aviso toca nos aparelhos em que ela o ligou: **Avisar sempre** (o padrão), **Só no expediente** ou **Silêncio num horário** (que pode virar a meia-noite). O que chegar no silêncio não vira aviso depois: fica em **Esperando você**, e não gasta o teto do aparelho.
- **Sair de todos os aparelhos**, no **Personalizar**, também desliga o aviso: pedido por quem administra, em todos os aparelhos; por um membro, só nos aparelhos que ele ligou. Remover uma conta em **Membros** desliga o aviso nos aparelhos dela.
- **Bloqueou sem querer?** Libere as notificações nas configurações do site e toque em **Tentar de novo**.
- O que o servidor guarda (a chave, os aparelhos e os tetos) está em [Segurança](#segurança).

## Segurança

Em resumo: com o instalador, o escritório só é alcançável **na sua tailnet** (no Docker com endereço público, leia [Endereço público](#endereço-público)); ele **falha fechado** quando o arquivo de usuários não pode ser lido, e **nenhum segredo chega ao navegador**: o token do agentes.chat fica no servidor, e o navegador só guarda um cookie de sessão HttpOnly.

- **Segredos mascarados na tela:** tokens, senhas e chaves que vêm de uma conversa, do rótulo de uma tarefa ou do nome e da função de um agente viram "•••" antes de chegar ao mapa, à TV, ao celular e à sala de visitas. Entram os tokens conhecidos (OpenAI, GitHub, GitLab, Google, Slack), o JWT, a chave privada, `Bearer`, `senha: ...` e `"token": "..."`, e textos longos e aleatórios em base64; caminhos e nomes de arquivo continuam aparecendo. A troca acontece antes do corte do texto, então nenhum pedaço de token sobra.
- **Só leitura no agentes.chat:** escopo OAuth `read`. Um token com mais permissões é recusado. A exceção é o modo `"responder"` (abaixo), que pede `read write`; `manage` é recusado sempre.
- **Mundo (`/mundo.html`):** a página e os arquivos dela são servidos sem login, por nome exato. Ela chama só o `POST /api/mundo/clima`, com limite de pedidos por origem, que devolve por cidade o tipo de tempo, o vento (de 0 a 1) e se é noite; o `id` da cidade do escritório (`casa`); a versão do mapa; e as chaves das datas do calendário que você desligou (`festas_desligadas`). Nunca vão temperatura, coordenadas, IP, nome da empresa nem datas próprias, e nada do agentes.chat. O Open-Meteo é consultado pelo servidor, uma vez a cada 15 minutos para as 28 cidades; o navegador não fala com ele. Veja [Mundo](#mundo).
- **Senhas e sessões:**
  - a senha fica guardada como hash scrypt (N=2^15, r=8, p=1), e a sessão vai num cookie `__Host-esc_sessao`, HttpOnly, SameSite=Lax e Secure;
  - todo envio de formulário é conferido pela origem;
  - há limite de tentativas: 8 erros a cada 15 minutos por usuário (os usuários que não existem dividem um limite só, e o primeiro acesso tem o seu). O contador fica na memória, então reiniciar o serviço o zera.
- **Revogar sessões** (por exemplo, depois de trocar de computador ou de suspeitar de roubo): o caminho mais simples é o botão **Sair de todos os aparelhos**, no **Personalizar**, em **Acesso** (abaixo). Sem acesso à tela, pelo servidor:

  ```bash
  sudo systemctl stop escritorio
  sudo rm /var/lib/escritorio/sessoes.json
  sudo systemctl start escritorio
  ```

  Para recomeçar do zero, apague também `usuarios.json`: o serviço cria um novo código de primeiro acesso, e nenhuma sessão antiga volta a valer, mesmo que você recrie o mesmo nome de usuário.
- **Código de primeiro acesso vazou** antes de você criar o usuário: crie o usuário na hora, o que apaga o código. Ou troque o código:

  ```bash
  sudo rm /var/lib/escritorio/codigo-primeiro-acesso.txt
  sudo systemctl restart escritorio
  sudo escritorio-codigo
  ```
- **`usuarios.json` ilegível:** se o arquivo existir e não puder ser lido (permissão, arquivo vazio ou JSON quebrado), o serviço não sobe e o journal diz o motivo (`journalctl -u escritorio`). Assim um arquivo corrompido nunca reabre o primeiro acesso. Para sair: conserte o dono e a permissão (`escritorio`, 0600) ou restaure o backup. Para recomeçar do zero, apague o arquivo.
- **Conversas (`"conversas": "ler"`, desligado por padrão):** quem tem a senha, ou vê uma tela logada (por exemplo, uma TV na parede), vê a lista das tarefas do dia, com o agente e o assunto de cada uma, e lê as conversas das tarefas em andamento e das que terminaram hoje, até a meia-noite de Brasília. Lê com o que a conta conectada ao agentes.chat lê: as conversas diretas e privadas dessa pessoa e, nos canais, o que outras pessoas escreveram (sem o nome delas). Ligue só se esse público pode ler isso. O servidor escolhe a conversa pelas tarefas que ele mesmo viu (o navegador nunca escolhe o canal); numa tarefa que já terminou, mostra só as mensagens até o fim dela, limpa o texto (sem caracteres de controle nem invisíveis), nunca manda nome de pessoa nem anexo (só a contagem), guarda cada conversa por 60 segundos e faz no máximo 20 leituras por minuto e 200 por dia, dentro do limite do agentes.chat. Nada das conversas vai para o disco nem para o log. A lista do dia fica só na memória: some à meia-noite e quando o serviço reinicia.
- **Responder (`"conversas": "responder"`, desligado por padrão):** o escritório deixa de ser só leitura. Ele pede ao agentes.chat o escopo `read write` ("Lê e manda tarefas"; trocar de modo pede uma nova conexão em `/oauth/conectar`), e quem abre o **modo resposta** **manda mensagens aos agentes nas conversas diretas do dia**, como a conta conectada, e não só responde perguntas: cada mensagem pode começar uma tarefa nova do agente. Por enquanto, só conversa direta: numa tarefa de canal, responda no agentes.chat. O que é sensível continua pedindo aprovação no agentes.chat, e aprovar é só lá. Cada envio cai na thread da tarefa, dentro da conversa direta, marcado "via Escritório dos agentes", e aparece no Audit do agentes.chat. A página Conversas lê essa thread, então a mensagem e a resposta do agente aparecem ali (use Atualizar).
  - **Modo resposta:** a senha do escritório, confirmada de novo, libera os envios por 1 hora, renovada a cada envio que deu certo, com teto de 8 horas desde a senha. Vale só naquele navegador e naquela sessão (outro aparelho logado não herda), e fecha com "Fechar agora", ao sair e quando o serviço reinicia. Fechar o navegador também fecha, mas é melhor esforço: navegadores que restauram a sessão (e os de celular, que quase nunca fecham) guardam o cookie; quem garante é o servidor (1 h, 8 h, Sair). **Não abra o modo numa tela compartilhada; feche ao sair.**
  - **Resposta rápida:** embaixo da caixa, os botões "Pode seguir", "Sim", "Não", "Pare" e "Resuma o que fez" só preenchem o texto (com rascunho, entram na linha de baixo). Nada é enviado sem o **Enviar**.
  - **Limites:** no máximo 5 envios por minuto e 50 por dia; um pedido de pausa do agentes.chat pausa só os envios. O log de cada envio guarda o usuário, o agente, a tarefa e o tamanho, nunca o texto.
  - **Desligar na hora** (por exemplo, se uma mensagem cair no lugar errado): 1) "Fechar agora" no selo do modo; 2) `"ler"` no `times.json`, que vale sem reiniciar; 3) em **Settings › AI apps**, no agentes.chat, desconecte o "Escritório dos agentes".
  - **Voltar ao só leitura:** troque para `"ler"` (ou `"desligado"`) no `times.json`. O escritório revoga o token de escrita e pede uma nova conexão, só de leitura; até lá, a leitura também para. Um `times.json` ilegível ou com erro de digitação não revoga nada (só bloqueia os envios). Depois, desconecte o app antigo em **Settings › AI apps**, no agentes.chat.
- **Modo construção (`POST /api/planta`):** quem administra edita, a mesma regra do **Personalizar** (o membro não edita). A rota exige o `Origin` igual ao endereço do servidor (sem cair para o `Referer`), sessão, `application/json` (senão, 415), corpo de até 64 KB e o `rev` atual da planta (409 quando outra tela salvou antes). A planta é validada tudo ou nada, do mesmo jeito no salvar e na leitura, e gravada de forma atômica (0600), sob uma trava, em `dados/planta.json`; o log guarda contagens, nunca o conteúdo. Um arquivo ilegível ou inválido volta ao prédio automático, com uma linha no log. O servidor confere só o formato e os limites: a lista de peças é um catálogo fechado no navegador, e uma planta ruim nunca derruba a página.
- **Sair de todos os aparelhos** (`POST /api/sair-todos`): pede a senha de novo, que conta no mesmo limite de tentativas do login, encerra todas as sessões e os modos resposta de quem pediu e apaga os cookies deste navegador. Desliga também o aviso no celular: pedido por quem administra, de todos os aparelhos (a lista é do prédio); por um membro, só dos aparelhos que ele ligou. Use depois de perder um aparelho ou de suspeitar que alguém tem a senha. Ainda não há tela para trocar a senha: para isso, recomece do zero (apague `usuarios.json` e `sessoes.json` e crie o usuário de novo com o código de primeiro acesso), como em **Esqueceu a senha** e em **Revogar sessões**.
- **Configurações (`POST /api/clima`, `POST /api/festas` e `POST /api/equipe`):** as mesmas regras do modo construção: `Origin` igual ao endereço do servidor, sessão, só JSON, teto de corpo (512 B, 16 KB e 32 KB), validação tudo ou nada (`NaN`, `Infinity` e `true` não passam por número) e gravação atômica, sob trava. As datas e os times usam o `rev` (409 quando outra tela salvou antes). A tela de times não aceita `conversas`, `clima`, `empresa` nem outro campo: o modo de conversas muda o escopo OAuth e fica só no servidor. Um arquivo ilegível vale como ausente, com uma linha no log. O log nunca guarda a cidade, as coordenadas nem o que foi buscado. A busca de cidade (`GET /api/clima/busca`) exige sessão e fala só com `geocoding-api.open-meteo.com`, sem seguir redirecionamento. Nada disso vai para o agentes.chat.
- **Rotas da vida social:** o **Mandar pro ringue** (`POST /api/social/briga`) e o **Atender o pedido** (`POST /api/social/greve/atender`) seguem as mesmas regras de origem estrita e só JSON. O placar semanal (`dados/placar.json`) guarda só ids de agentes e números.
- **Visitantes:** cada tela logada pede o `/api/estado` a cada 10 s. As pessoas no mapa e a linha "N pessoas olhando" vêm do `/api/ao-vivo`, com as regras de [Equipe](#equipe). Para o `/api/estado`, o servidor guarda só o sha256 da sessão e o horário, na memória (nada vai ao disco nem ao log), até 50 sessões, e cada marca vence em 45 s. Os outros recebem só `{"id", "cor"}`: o id é um HMAC do sha da sessão com uma chave sorteada a cada subida, cortado em 8 hex, que não leva de volta à sessão nem ao aparelho e muda quando o serviço reinicia. Ninguém se vê na própria lista. Com `?invisivel=1` (a TV, ou quem desligar **Aparecer no escritório**), o pedido não marca presença; a marca anterior some em até 45 s. As abas de um navegador dividem o cookie e contam como um visitante só. Nada disso vai para o agentes.chat.
- **Jornal (`GET /api/jornal`, com sessão):** os números da semana, de segunda a domingo no fuso de Brasília, para a página Jornal montar as frases no navegador. Por agente: tarefas que terminaram, aprovações e respostas pedidas minutos trabalhando (aproximados pelas leituras de 30 s) e quantos deles foram fora do expediente. Por dia: o clima do meio-dia, as greves e as brigas. Sai do que o escritório já leu, sem chamada nova ao agentes.chat. O `dados/jornal.json` guarda só ids de agentes e números (nenhum rótulo, conversa ou pessoa), só a semana atual e a anterior, até 64 KB e 500 agentes por semana, com gravação atômica no máximo uma vez por minuto. Ilegível ou fora do formato, sobe vazio, com uma linha no log; conectar outra conta do agentes.chat também o esvazia, na primeira leitura que confirma que a conta é outra. A rota devolve só os agentes que estão na leitura, e o `conexao` do andar.
- **Novidades (`GET /api/novidades`, com sessão):** as 10 entradas mais novas do `CHANGELOG.pt-BR.md` da versão instalada (que vai na imagem e no `instalar.sh`), lido do disco e guardado em memória até o arquivo mudar, sem chamada ao agentes.chat. Os itens vão em markdown inline cru, de até 2.000 caracteres; os links saem só para o repositório e o navegador desenha tudo com `textContent`. Ausente ou ilegível, a lista vem vazia, com uma linha no log.
- **Corpo dos POST:** todo `POST` lê o corpo (até 128 KB) antes de responder, para a recusa (origem errada, tipo errado, grande demais) chegar ao cliente em vez de a conexão cair. Cada rota mantém o seu teto de tamanho; acima de 128 KB, só o envio do logo lê o corpo.
- **Aviso no celular (push):** o escritório avisa no celular quando um agente pede a sua aprovação ou uma resposta. A mensagem vai **vazia**: só a assinatura VAPID (ES256, `vapid.py`, em Python puro), com TTL de 5 minutos e `Urgency: high`, sem cifra nem conteúdo. O serviço de push só acorda o app, que busca `GET /api/avisos` com o cookie (o agente, o nome, o tipo e a hora, nunca o rótulo da tarefa); sem sessão, o aviso é genérico. Funciona só com a `ESCRITORIO_BASE` em https (sem ela, as rotas respondem 409 `precisa_https` e nada é assinado nem enviado). A chave privada fica em `dados/vapid.json` (0600) e nunca sai do servidor nem vai ao log; ilegível, o push desliga (as rotas respondem 404 `push_desligado`, com uma linha no log) sem gerar outra por cima. Até 10 aparelhos em `dados/push.json` (0600, gravação atômica), só com o endpoint, a data e a conta que ligou (para o Não perturbe; remover a conta apaga os aparelhos dela). O endpoint precisa ser https num host de uma lista fechada (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com` e `*.notify.windows.com`), o envio não segue redirecionamento e o endpoint nunca vai ao log. Um aviso por tarefa e estado, no máximo 1 por minuto e 50 por dia em cada aparelho; 404 ou 410 do serviço apagam a assinatura. As rotas `POST /api/push/assinar` e `/api/push/sair` seguem o molde do modo construção (`Origin` igual ao endereço, sessão, só JSON, até 2 KB). Os serviços de push (Google, Mozilla, Apple, Microsoft) recebem a mensagem vazia, a hora e a assinatura VAPID: um JWT com o endereço do escritório (`ESCRITORIO_BASE`) como contato (`sub`) e a chave pública; nada disso vai para o agentes.chat. O cabeçalho assinado vale para todos os aparelhos do mesmo serviço e é refeito a cada 11 horas.
- **Arquivos do app (PWA):** o manifesto (`manifest.webmanifest`, com o nome genérico "Escritório"), o `sw.js` e os 4 ícones saem sem login, porque o navegador busca o manifesto sem cookie. Nenhum deles tem segredo, marca ou endereço da organização; o resto da página continua pedindo login.
- **Marca na tela de entrar:** o nome, a cor e o logo da empresa aparecem para quem alcança a página na tailnet (ou na internet, com endereço público), antes do login. O logo aceita só PNG, JPEG e WEBP, de até 600 KB. Prefira uma imagem sem metadados sensíveis (EXIF, GPS).
- **Conectar:** as páginas de erro do OAuth usam só textos do escritório. O `error_description` e o corpo que o agentes.chat manda nunca aparecem na tela, e o log guarda o código do erro, nunca o código da autorização, o `state` nem o token.
- **Rede:** com o instalador, o serviço escuta só em 127.0.0.1, numa porta privilegiada, e quem o publica é a Tailscale. No Docker, `ESCRITORIO_BIND=0.0.0.0` (só `127.0.0.1` e `0.0.0.0` valem), sempre com a `ESCRITORIO_BASE` definida. O servidor não lê `X-Forwarded-*`: a origem aceita e o cookie saem da `ESCRITORIO_BASE`, e nada usa o IP de quem acessa.
- **Sistema:** roda com usuário próprio e unit systemd endurecida. Tokens, senhas e logo ficam em `/var/lib/escritorio` (0700). No Docker, ficam no volume `/dados` (0700); com o `docker-compose.yml` do repositório, o container roda só de leitura e sem capacidades (num build só pelo `Dockerfile`, essas travas ficam por conta de quem sobe o container).

### Endereço público

No Coolify, ou em qualquer Docker com domínio na internet, não há a camada da Tailscale. O login basta para começar, mas mude o que você espera dele:

1. Qualquer pessoa vê a tela de entrar, com o nome, a cor e o logo.
2. Qualquer pessoa trava o seu login com 8 senhas erradas a cada 15 minutos. As sessões já abertas continuam valendo.
3. A senha vira a única barreira, inclusive para ler as conversas (`ler`) e para mandar mensagens (`responder`).
4. Não há limite nem log por IP.
5. Se a porta do container for publicada, ela serve HTTP sem TLS, com a senha em texto puro. O compose não publica.
6. Contra conexões lentas, quem defende é o proxy.

Por isso:
- use uma senha longa, de 14 caracteres ou mais, ou uma frase;
- crie o usuário logo depois do deploy: até lá, a tela de primeiro acesso fica aberta na internet (o código é secreto e tem limite de tentativas);
- deixe `conversas` desligado ou em `ler`, e use `responder` só se precisar;
- se puder, ponha uma camada a mais na frente: Cloudflare Access, Tailscale ou uma lista de IPs no proxy.

Achou uma vulnerabilidade? Leia o [SECURITY.md](./SECURITY.md) e reporte em particular.

## Arquitetura

```
agentes.chat (MCP, OAuth "read")
        ▲  a cada 30 s
        │
escritorio.py ── 127.0.0.1:737 ── tailscale serve (HTTPS, só na tailnet) ──▶ navegador
   │  servidor HTTP da stdlib, login, OAuth + PKCE, leitor MCP, clima, marca
   ├─ acesso.py: usuários (scrypt), sessões, primeiro acesso
   ├─ social.py: diretor da vida social (na memória; o placar semanal em dados/placar.json)
   ├─ planta.py: planta do modo construção (validação, trava e rev; dados/planta.json)
   ├─ jornal.py: números da semana para a página Jornal (só ids e números; dados/jornal.json)
   ├─ avisos.py: aviso no celular (push sem conteúdo; dados/push.json)
   ├─ vapid.py: assinatura VAPID (ES256 em Python puro; dados/vapid.json)
   └─ ajustes.py: validação das configurações (dados/clima.json e dados/festas.json)
```

- **Servidor:** Python 3, com py_webauthn para verificar credenciais de dispositivo (`escritorio.py`, `acesso.py`, `social.py`, o diretor da [vida social](#vida-social), `planta.py`, a planta do [modo construção](#modo-construção), `jornal.py`, os números da semana do jornal, `avisos.py` e `vapid.py`, o aviso no celular, e `ajustes.py`, a validação das configurações salvas pela tela). Sem banco de dados: poucos arquivos na pasta de dados.
- **Front-end:** JavaScript puro e canvas, sem build (`static/`). `app.js` (interface, câmera, painéis), `mapa.js` (prédio procedural, colisão de móveis, portas e a planta aplicada por cima), `vida.js` (vida dos agentes), `avatar.js`, `efeitos.js`, `ceu.js`, `clima.js`, `festas.js`, `expediente.js`, `som.js` (WebAudio), `simular.js`, `brincar.js` (objetos clicáveis, modo foto, demonstração), `personalizar.js`, `planta.js` e `construir.*` (editor do modo construção) e `entrar.*` (login).
- **Instalação:** o `instalar.sh` cria o usuário, os arquivos, uma unit systemd endurecida e o `tailscale serve`. Ou, em container, o `Dockerfile` e o `docker-compose.yml` (veja [Docker e Coolify](#docker-e-coolify)).

### Diário de transições

A cada leitura (30 s), o servidor compara as tarefas com a leitura anterior, pelo `run_id`, e guarda na memória desde quando cada uma está no status atual. Daí saem os eventos recentes (no máximo 50): `comecou`, `pediu_aprovacao`, `pediu_resposta`, `voltou_a_trabalhar` e `terminou`, com horário, handle do agente e `run_id`, sem nenhum conteúdo das conversas. A primeira leitura depois de subir é só a base, sem eventos. O diário em si fica na memória: reiniciar o serviço o zera e o "desde" recomeça na hora da primeira leitura. Vai ao disco só a linha do tempo dos agentes (1.6): o id do agente, o estado e a hora de cada mudança, em `dados/linha/` (ou `dados/andares/<id>/linha/`), por 14 dias e até 5.000 linhas por dia.

## Desenvolvimento

```bash
python -m unittest test_escritorio test_planta test_ajustes
ESCRITORIO_TIMES=times.exemplo.json python ferramentas/previa.py ferramentas/previa.exemplo.json   # prévia local em http://127.0.0.1:7372, sem login
python -B ferramentas/checar_seguranca.py .  # confere login, origem, cookie, limite de tentativas e as rotas POST
node ferramentas/estresse_vida.mjs [url] [--minutos 40] [--acoes] [--brigas 10] [--times 20]  # regressão da vida sobre a prévia (Chrome/Edge headless); sai com 1 se achar algo
node ferramentas/checar_planta_mapa.mjs [url] [--ref main] [--prints]  # modo construção: com a planta vazia, o prédio fica idêntico ao da referência; plantas de exemplo e adulteradas
```

Na prévia, o modo construção grava numa pasta temporária (a prévia mostra o caminho ao subir, e a pasta some quando ela para); o `--greve` começa uma greve no primeiro passo do diretor da vida social; o `--conexao <estado>` (`carregando`, `sem_conexao`, `recusada`, `pausa` ou `falha`) mostra a faixa de cada estado da conexão, sem OAuth.

Para testar o **Conectar** inteiro sem o agentes.chat de verdade, use o servidor falso: `python -I -B ferramentas/agentes_falso.py --escritorio`. Ele sobe o falso em `127.0.0.1:7390` (consentimento com **Autorizar** e **Recusar**, token com PKCE e um `/mcp` com os dados do `previa.exemplo.json`) e o escritório em `http://127.0.0.1:7381`, com uma pasta de dados temporária. O `--modo` (ou, com tudo aberto, `curl -d mcp_403 http://127.0.0.1:7390/_modo`) simula cada falha: registro fora do ar ou recusado, consentimento recusado, troca do código recusada, escopo a mais e o `/mcp` respondendo 401, 402, 403 ou 429. Outra porta para o escritório: `--porta-escritorio`.

O `ferramentas/previa.exemplo.json` traz respostas fictícias do MCP (`agents` e `tasks`, com os handles do `times.exemplo.json`) para testar sem conectar; o `ESCRITORIO_TIMES` faz as salas do exemplo aparecerem. Para testar com o seu workspace, copie as respostas dele para `dados.json`, que o git ignora, e rode `python ferramentas/previa.py dados.json`. A prévia relê o arquivo quando ele muda: para ver os eventos ao vivo, mude o `status` de uma tarefa ou tire e ponha tarefas. Outra porta: `PREVIA_PORTA=7373`.

### Arte

- Móveis e objetos: gerados no [PixelLab](https://pixellab.ai) para este projeto (pasta `arte/pixellab`).
- Mundo: marcos, prédios, casas, árvores, carros e serras do PixelLab (pasta `arte/pixellab/mundo`); o globo, o terreno do mapa, as ruas e os enfeites de festa, desenhados em código; contornos, rios, rodovias e cidades do [Natural Earth](https://www.naturalearthdata.com), em domínio público (veja [Trocar as cidades ou a arte do mundo](#trocar-as-cidades-ou-a-arte-do-mundo)).
- Pisos, paredes, mesas, avatares, céu, clima e enfeites procedurais: desenhados em código.
- Logo padrão (`static/logo.png`, também o favicon): desenhado em código, com `python ferramentas/montar_tema.py --logo`.

Para trocar a arte, gere outro atlas com `python ferramentas/montar_tema.py <pasta de PNGs>`; o mapa usa os nomes do atlas e pula o que faltar. Precisa do [Pillow](https://python-pillow.org) na sua máquina; o servidor nunca roda essa ferramenta.

**Tema próprio, sem tocar no padrão:** `python ferramentas/montar_tema.py <pasta de PNGs> --nome minha-empresa --licenca "arte da empresa"` grava `atlas.png` e `atlas.json` em `dados/temas/minha-empresa/` (ou onde `ESCRITORIO_DADOS` apontar); `--saida <pasta>` grava em qualquer pasta, para copiar depois. O nome do tema é dado, não caminho: de 1 a 32 caracteres, só letras minúsculas, números e hífen. Quem administra o prédio escolhe o tema do prédio em **Personalizar > Tema do escritório**, e quem administra um andar extra escolhe o do andar em **Tema deste andar** (com a mesma lista); a escolha do prédio fica em `dados/tema.json`, a do andar em `dados/andares/<id>/tema.json`, e as duas valem sem reiniciar o serviço. O servidor valida cada atlas antes de servir: `atlas.json` de até 256 KB, `atlas.png` de até 2 MB e de até 4096 × 4096 pixels, `licenca` de até 200 caracteres e `quadros` de 1 a 64 por animação; o que não passar é recusado e a instalação fica no tema padrão. Como o atlas do prédio é público (a tela de visita abre sem sessão), em `dados/temas/` só entra arte e metadados de arte; o atlas de um andar extra só é servido a quem tem sessão e acesso ao andar. O `test_montar_tema.py` confere a ferramenta e precisa do Pillow, então não roda na suíte do CI.

A arte (`arte/pixellab` e `static/tema`) sai sob a mesma licença do projeto, a AGPL-3.0-or-later. Os [termos de serviço do PixelLab](https://www.pixellab.ai/termsofservice) (atualizados em 30/10/2026) dão a quem gera as imagens a propriedade delas e permitem "use, modify, and distribute the outputs from our tools for any purpose" (usar, modificar e distribuir para qualquer fim), exceto treinar outros modelos sem permissão explícita do PixelLab.

## Terceiros

- **Fontes** Figtree, Silkscreen e Pixeloid Sans: SIL Open Font License 1.1 (`static/fontes`, licenças em `static/fontes/OFL-figtree-silkscreen.txt` e `static/fontes/PixeloidSans-LICENCA-OFL.txt`).
- **Clima:** [Open-Meteo](https://open-meteo.com) (sem chave), com dados sob CC BY 4.0. A API gratuita é **só para uso não comercial** ([termos](https://open-meteo.com/en/terms)): uma empresa, ou um site com assinatura ou anúncios, precisa de um plano pago do Open-Meteo ou de um servidor Open-Meteo próprio ([código aberto](https://github.com/open-meteo/open-meteo)). A busca de cidade usa o geocoding do mesmo Open-Meteo (`geocoding-api.open-meteo.com`), com os mesmos termos. Este servidor chama os endereços gratuitos (nas classes `Clima` e `BuscaCidades` do `escritorio.py`), então qualquer das duas opções pede trocar esses endereços (e acrescentar a chave do plano). Senão, desligue o clima: **Sem clima** no **Personalizar**, ou tire o `clima` do `times.json`.

## Licença

Copyright (C) 2026 Dev Maniac's. Licenciado sob a [GNU Affero General Public License v3.0 ou posterior](./LICENSE). Se você roda uma versão modificada deste escritório para outras pessoas pela rede, a AGPL exige que você ofereça a elas o código-fonte da sua versão (seção 13): aponte o `ESCRITORIO_FONTE` para ele (veja [Instalar](#instalar)).

## Feito para o agentes.chat

Feito para o [agentes.chat](https://agentes.chat), com autorização dos desenvolvedores dele. Uma parceria **agentes.chat + [Dev Maniac's](https://devmaniacs.com.br)**.

## Agradecimentos

- Ao time do agentes.chat, pelo conector MCP só de leitura e pelo apoio a um escritório open source.
- Ao time do Maestri, pela ferramenta que usamos todos os dias. A Firmópolis é independente e não tem parceria oficial com o Maestri.
- Ao [Open-Meteo](https://open-meteo.com), à [Tailscale](https://tailscale.com) e ao [PixelLab](https://pixellab.ai).
- A quem desenhou as fontes Figtree, Silkscreen e Pixeloid Sans, por liberá-las sob a OFL.
