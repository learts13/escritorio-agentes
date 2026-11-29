# Como adicionar um novo provedor de agentes

Um provedor é um programa ou serviço cujos agentes aparecem no mapa pela ponte local, como o Claude Code, o Codex ou o Tucano. A integração de leitura do Tucano serve de modelo para bots que rodam fora deste computador. Cada fonte tem uma pasta própria e fica desligada sem configuração. O Tucano tem também um [fluxo opcional de escrita](#escrita-para-tucaninhos), com credencial separada.

## 1. Na ponte (Go)

1. **Uma pasta por fonte:** `ponte/internal/fontes/<nome>/`, com o mesmo corte do `fontes/tucano/`:
   - `config.go`: o arquivo de config na pasta da ponte (`<nome>.json`, 0600). Sem arquivo válido, a fonte fica desligada: não conecta e não registra nada no log. Arquivo aberto a outros usuários também conta como desligado.
   - `cliente.go`: só as chamadas de leitura, com prazo, teto de resposta e campos explícitos. O que não vai ao mapa (instruções, conversas, custos, texto de erro) nem é decodificado.
   - `mapa.go`: uma função pura que monta os moradores do contrato v1 (`mundo.Morador`) e o workspace.
   - `leitor.go`: o laço de leitura, com recuo em falha. Ele relê a config a cada ciclo, então ligar ou desligar não pede reiniciar a ponte.
2. **O nome do provedor:** acrescente uma constante em `ponte/internal/mundo/morador.go` (como `ProvedorTucano = "tucano"`).
3. **Ligar no servidor:** um campo em `servidor.Opcoes` que devolve a config (`Tucano func() (tucano.Config, bool)`), lido em `cmd/ponte/main.go`, e um arquivo como o `internal/servidor/tucano.go`, que entrega os moradores pela fila única (`enfileirar`). Fora do modo demonstração, e nunca como pedido pendente.
4. **Setup:** um `ponte setup --<nome> ... | --sem-<nome>` no padrão do `cmd/ponte/tucano.go`. Se houver chave, ela entra por arquivo (nunca por argumento), aparece mascarada (`tk_…` mais os 4 últimos caracteres) e só é gravada depois de o nível de leitura ser confirmado.

## 2. No navegador (`static/ponte.js`)

Acrescente o provedor em `PROVEDORES`, com o valor do contrato apontando para o nome que aparece na tela (por exemplo, `tucano: "Tucano"`). Provedor fora da lista vira "Terminal". Se o agente se responde em outro lugar, ajuste os textos da ficha no `static/app.js`, de acordo com a autorização e o estado atual.

## 3. O sprite (`static/sprites.js`)

Sem família própria, o agente sai como terminalzinho, na cor do programa. Para ter uma família própria:

1. Escreva a função de desenho com a assinatura do `terminal(c, x, pes, f, esquerda, v, agora, acao, quem)`, na mesma grade de 14x18 com contorno automático. Ela precisa cobrir as ações `andar`, `parar`, `ficar`, `esperar`, `acenar`, `dormir` e, se houver, `erro`.
2. Registre a função em `FAMILIAS`, pelo nome exato que o `ponte.js` dá: `var FAMILIAS = { Tucano: tucano, NovoBot: novoBot };`. O `Sprites.terminal` consulta o registro, e o resto do app (mapa, ficha, widget, miniatura e as cantoneiras de quem espera você) passa a usar a família sem mudar nada.

## 4. Testes

- **Go:** um servidor falso como o `fontes/tucano/falso_test.go`, com testes para config ausente ou aberta a outros (desligado), nível errado, falhas com recuo, tetos e a chave que nunca aparece em log, WebSocket ou espelho.
- **JS:** um teste como o `test_sprites_tucano.js` (a família desenha em todas as ações e cabe na miniatura de 22 px) e outro como o `test_tucano.js` (o provedor chega do `ponte.js` à ficha e ao mapa). Rode a suíte inteira: `test_sprites_tucano.js`, `test_tucano.js` e `test_marcador_espera.js` precisam seguir verdes.

## 5. A regra de arte

Toda arte do Firmópolis (site, capturas, vídeos) mostra as famílias juntas: hoje são os **bichinhos** (agentes do agentes.chat), os **terminalzinhos** (terminais deste computador), os **tucaninhos** (Tucano) e os **humaninhos** (a equipe e as visitas). Um provedor com família própria vira a quinta família e passa a entrar nas artes. Sem família própria, ele aparece como terminalzinho e não muda a regra.


## Escrita para tucaninhos

O escritor usa uma sessão MCP separada com nível exato `talk`. Para oferecer o formulário, a ponte confere a DM e envia somente os IDs públicos dos tucaninhos elegíveis no cabeçalho `X-Tucano-DM` de `retirar`. O `GET /api/ponte/tucano?agente_id=…` responde com o mesmo contrato de capacidade, restrito ao alvo. Espelho, histórico e decisões de terminal mantêm seus contratos.

Na hora de despachar, a ponte repete a conferência de nível, agente, DM e pergunta. O Firmópolis cruza a autorização com a sessão original e grava a transição antes do envio. O relé recebe apenas o texto do operador, e a ponte devolve apenas o resultado enumerado. IDs de conversa e thread, conteúdo do histórico e campos livres da resposta MCP ficam na ponte. Consulte o [setup e a homologação](../ponte/README.md#responder-pelo-firmópolis-opcional).
