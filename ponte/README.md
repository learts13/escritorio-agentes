# Ponte do Firmópolis

Serviço local em Go (127.0.0.1:47820), vindo do Escritório Vivo. Lê os agentes (Claude Code, Codex, agy, OpenCode e MiniMax Code, com o Maestri como modo turbinado) e conversa por WebSocket com o jogo e com o Firmópolis aberto no navegador. Não gasta token: nada aqui chama modelo.

A pasta de config agora se chama `Firmopolis` (`%APPDATA%\Firmopolis`, `~/.config/Firmopolis`), e a marca das integrações é `firmopolis`. Quem vem do Escritório Vivo não precisa desfazer nada antes:
- a pasta `EscritorioVivo` é renomeada sozinha na primeira execução, com o token, o histórico, o clima e o manifesto;
- o `setup --aplicar` instala as entradas `firmopolis` e tira as `escritorio-vivo`: a entrada do agy e os plugins do OpenCode e do MiniMax, só quando o arquivo é o que a ponte pôs (pelo manifesto ou pelo hash do plugin antigo). Um arquivo antigo editado fica, com aviso, porque com os dois cada evento iria em dobro. No Claude Code e no Codex, a marca é o próprio comando (`ponte hook ...`), que é trocado no lugar;
- no Windows, o `--aplicar` tira o autostart antigo (`EscritorioVivo` na chave Run), que subiria a ponte antiga na mesma porta. Compile a ponte nova no bin novo (passo 1) e rode o `--aplicar` com ele;
- o `--desfazer` tira as duas marcas, e os backups antigos (`.bak-escritorio-vivo-*`) também entram na lista do que sobrou.

## 1. Compilar no lugar definitivo
Os hooks do Claude Code, do agy, do Codex e do MiniMax Code guardam o caminho absoluto do `ponte.exe` que rodou o `setup`. Por isso, compile direto no lugar onde o executável vai ficar. É o mesmo lugar que o instalador da Fase 4 usa.

```powershell
cd ponte
$bin = "$env:LOCALAPPDATA\Firmopolis\bin"
go build -o "$bin\ponte.exe" ./cmd/ponte
go build -ldflags=-H=windowsgui -o "$bin\ponte-fundo.exe" ./cmd/ponte   # só para o autostart
```

O `ponte-fundo.exe` é o mesmo programa sem console: não abre janela e escreve o log em `%APPDATA%\Firmopolis\ponte-fundo.log` (recomeça ao passar de 1 MiB). Ele só serve para o autostart.

Os passos seguintes usam sempre o `ponte.exe` do bin, nunca o `go run`. O `--aplicar` recusa um binário temporário do `go run`.

## 2. Ligar as integrações
```powershell
$ponte = "$env:LOCALAPPDATA\Firmopolis\bin\ponte.exe"
& $ponte setup --plano      # mostra o que muda em cada arquivo; não escreve nada
& $ponte setup --aplicar    # instala, com backup <arquivo>.bak-firmopolis-<data>
& $ponte setup --desfazer   # tira tudo o que é firmopolis (e o que sobrou do escritorio-vivo), inclusive o autostart
```

- **Claude Code:** hooks em `~/.claude/settings.json`, chamando `ponte.exe hook claude` em segundo plano (`"async": true`) e sem shell no meio (`args`). O Claude não espera o hook, e o hook sai sempre com 0 e calado. O hook `http` das versões anteriores mostrava erro em toda ação com a ponte desligada; o `--aplicar` troca esse hook no lugar, e o `--desfazer` tira os dois.
- **OpenCode:** plugin em `~/.config/opencode/plugins/firmopolis.js`.
- **agy:** entrada `firmopolis` em `~/.gemini/config/hooks.json`, chamando `ponte.exe hook agy`.
- **Codex:** hooks em `~/.codex/hooks.json`, chamando `ponte.exe hook codex` em segundo plano (`"async": true`), menos no `SessionEnd`, que o Codex só roda síncrono. O Codex só roda hook aprovado: depois do `--aplicar`, abra o `codex`, rode `/hooks` e aprove. A ponte não grava o `trusted_hash`. O `command` (o do sh, fora do Windows) leva o caminho entre aspas simples; o `commandWindows` roda no PowerShell. Quem instalou antes, com o caminho entre aspas duplas, aprova de novo depois do próximo `--aplicar`.
- **MiniMax Code (`mcode`):** plugin local em `~/.minimax/plugins/firmopolis/.claude-plugin/plugin.json` (ou no `MINIMAX_DATA_DIR`, se houver; com `--home`, sempre `<home>/.minimax`). É um arquivo só, todo nosso: os hooks vão inline no campo `hooks` do manifesto, chamando `'<ponte.exe>' hook mcode` em 8 eventos (`SessionStart`, `UserPromptSubmit`, `PermissionRequest`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `Stop` e `SessionEnd`). O caminho vai entre aspas simples, porque o Git Bash expandiria `$` e crase entre aspas duplas. Sem o `PreToolUse`: cada hook do mcode é síncrono e custa uns 330 ms, e o `PostToolUse` já dá a atividade e tira a espera. O mcode vigia a pasta `plugins` e carrega o plugin sozinho; não há comando de instalar nem aprovação. Sem backup: o `--desfazer` apaga o arquivo e as pastas que a instalação criou. O `--plano` mostra o manifesto inteiro, porque o comando muda com o lugar do `ponte.exe`. O `~/.minimax/config.yaml` não é tocado.

Só os agentes instalados entram. As sessões que já estavam abertas pegam os hooks depois de reiniciar. Para conferir numa cópia das configs, use `--home <pasta>`.

Se o `ponte.exe` mudar de lugar, rode o `setup --aplicar` de novo. Ele troca o caminho no lugar, e o Codex pede uma nova aprovação.

### Com a ponte desligada, travada ou lenta
Nenhum agente mostra erro. O `ponte hook` lê o token do arquivo da ponte, repassa o evento e sai com 0, sem escrever nada, em no máximo 0,9 s. O plugin do OpenCode manda sem esperar a resposta e engole a falha. Custo medido por evento no Windows (mediana, `ponte.exe` chamado direto):

| Situação | `ponte hook` | Claude Code | agy | Codex |
|---|---|---|---|---|
| ligada | ~80 ms | não espera (async) | ~155 ms (com o shell) | não espera (async); ~500 ms só no `SessionEnd` |
| desligada | ~90 ms | não espera (async) | igual | igual |
| travada | ~850 ms (prazo) | não espera (async) | ~850 ms + o shell | não espera; `SessionEnd`: ~850 ms + o PowerShell |

O agy e o mcode esperam o hook terminar. O mcode só aceita hook síncrono e roda o comando no Git Bash (`bash -c`): o `ponte hook mcode` custa de 315 a 340 ms por evento com o arranque do bash (medido na auditoria; ~220 ms na primeira medição, com a ponte desligada), a cada evento, inclusive depois de cada ferramenta. Por isso o plugin não assina o `PreToolUse`: com ele, eram uns 0,6 s por ferramenta. Com o hook saindo com 0 e calado, o `mcode exec` não mostra nada dele, nem no `--output-format stream-json` (conferido com a ponte desligada). O Codex abre um PowerShell para rodar o `commandWindows` (500 a 700 ms), mas só espera no `SessionEnd`; nos outros eventos, segue e não mostra nada do hook (com hook síncrono, o `codex exec` mostra `hook: SessionStart` e `Completed`).

O `timeout` dos hooks é de 10 s no Claude Code, no agy, no Codex e no mcode (o máximo do mcode). No Codex, o `SessionEnd` e o `Interrupt` ficam em 3 s, porque ele não aceita mais que isso nesses dois eventos. Esse prazo não muda a espera normal, porque o `ponte hook` sai sozinho em 0,9 s. Mas o agente conta o prazo desde que abre o processo do hook (no Codex, o PowerShell), mesmo nos hooks em segundo plano, e, quando ele estoura, mata o processo.
- No primeiro uso de um `ponte.exe` novo (depois de compilar ou atualizar), o Windows leva de 1,2 a 2,5 s para arrancar o exe (até 4 s com a máquina carregada), enquanto o antivírus examina o binário. Nos usos seguintes, leva de 0,1 a 0,25 s. O agy, que espera o hook, sente o arranque (1,2 a 4 s); os 10 s são só o teto.
- Com o antigo prazo de 2 s, o `SessionStart` e o `UserPromptSubmit` da primeira sessão do Codex morriam antes do POST, e o Claude e o agy corriam o mesmo risco.
- No `SessionEnd` do Codex, o único síncrono, os 3 s contam a abertura do PowerShell. Com a máquina carregada, o PowerShell e o `ponte hook` podem não caber nesse prazo, e o evento se perde. Nesse caso, a ponte encerra a sessão quando o processo do Codex morre.

Fora de ordem, os eventos do Claude e do Codex se acertam pela hora em que o agente criou o processo do hook (`X-Ponte-Hora`).

### Quem aparece no prédio
Só quem tem processo vivo. A cada passo (3 s), a ponte relê `~/.claude/sessions` e confere os agentes resolvidos pelos hooks:

- **Processo morto sai**, com ou sem `SessionEnd`. Um `/exit` cujo hook não chegou a sair some no passo seguinte, porque o arquivo da sessão some e o processo morreu.
- **PID reaproveitado conta como morto.** O Windows reusa PIDs depressa. A ponte compara a hora em que o processo nasceu com o `procStart` do arquivo da sessão (no Claude) ou com a hora guardada quando resolveu o agente do hook. Essa hora fica com a sessão (e com o morador), não com o PID: um agente novo que herde o PID não mantém o morador velho. Se o PID já é de outro processo, a sessão sai.
- **"dialog open" só é esperando você no meio do turno.** No fim do turno, o Claude abre um diálogo opcional (a pesquisa "How is Claude doing this session?", a oferta de compactar...) e grava `waiting`/`dialog open` no arquivo, uns 16 ms depois do `Stop`: quem já está ocioso segue ocioso. O mesmo `dialog open` também cobre diálogos que pedem ação ("Session paused", para tentar de novo no modelo de reserva depois de uma recusa da API, o ultraplan, as managed settings); nesses, o terminal ainda estava ocupado e passa a esperando você. O `input needed` (ou permissão) é sempre espera e também dispara o hook `Notification`.
- **Solto** é uma sessão viva que ainda não mandou hook a esta ponte, então a ponte não sabe o terminal dela. Depois de reiniciar a ponte, os terminais parados aparecem soltos até o primeiro evento, quando voltam ao terminal.

### MiniMax Code: identidade e limites
O mcode passa ao hook só uma lista fixa de variáveis: o `MAESTRI_TERMINAL_ID` não chega ao `ponte hook`. A ponte acha o terminal assim:

1. **Agente:** a subida pelos pais a partir do hook, a mesma dos outros, para no primeiro processo que não é shell. No mcode, é o `node.exe` do `@minimax-ai\code\cli.js`. Cadeia medida: `ponte.exe` ← `bash` ← `bash -c` ← `node.exe` (mcode) ← `cmd.exe` (`mcode.cmd`) ← shell do terminal. O PID e a hora em que ele nasceu servem para a vida e a morte, como nos outros.
2. **Terminal:** a ponte lê o `MAESTRI_TERMINAL_ID` do ambiente desse `node.exe`, pela PEB (`processo.TerminalMaestri`). O dono do processo precisa ter o mesmo SID do usuário da ponte (pelo token dele); senão, nada é lido. A ponte procura só essa variável (o nome sem caixa, como no Windows), direto no bloco de ambiente, sem decodificar as outras, e zera o bloco lido no fim. Um bloco acima de 1 MiB, ou lido pela metade, não vale. O valor só vale com letras, dígitos, `.`, `_` e `-` (até 128). A leitura é feita uma vez por sessão. Se o hook trouxer o `X-Maestri-Terminal-Id`, vale o do header. Fora do Windows, a ponte lê o `/proc/<pid>/environ` no Linux; nos demais sistemas, e na ponte de 32 bits, o mcode fica solto.
3. **Sem o terminal no ambiente** (o mcode fora do Maestri): solto, como os outros.

O `provedor` no contrato é `minimax_code`. Os estados seguem as regras do Claude, mais o `PostToolUse` (ocupado), porque o mcode não tem `Notification`: é a ferramenta terminando que tira o "esperando permissão" (o hook é síncrono, então um `PostToolUse` não chega depois do `Stop`). A atividade também vem do `PostToolUse`, a ferramenta que acabou de rodar; um `PostToolUse` sem ferramenta não mexe na atividade. As ferramentas vêm em minúsculas (`bash`, `read`, `edit`...) e vão assim no `atividade.ferramenta`, como as do OpenCode.

Subagentes, pelo código do mcode 0.7.7 (ele não tem `StopFailure`): o `SubagentStart` (`agent_id`, `agent_type`) e o `SubagentStop` (mais `stop_hook_active`, `agent_transcript_path` e `last_assistant_message`) vêm com o `session_id` do pai e contam como ajudante, como no Claude. Os outros eventos de dentro do subagente vêm com o `agent_id` e o `session_id` do próprio subagente, e a ponte os ignora: o `PostToolUse` do subagente não tira a espera do pai, e o `PermissionRequest` do subagente não vira espera (no Claude, vira espera do pai; no mcode, não há como achar o pai).

Visto em execução (mcode 0.7.7):
- **Vistos:** o `SessionStart` (com `source: "startup"`), o `UserPromptSubmit`, o vínculo com o terminal pelo ambiente, o projeto pelo `cwd` e a saída do morador quando o processo morre.
- **Sem `SessionEnd` no fim do `mcode exec`,** nem no fim por timeout ou por kill: quem tira o morador é a varredura, quando o processo morre.
- **Ainda não vistos:** o `PostToolUse`, o `PermissionRequest`, o `SubagentStart`, o `SubagentStop`, o `Stop` e o `SessionEnd` do TUI. A chamada ao modelo não respondeu nesta máquina (`llm_request_failed`, `kind: network`). Esses eventos seguem o formato do Claude, segundo o recon, e estão cobertos por testes com esse formato.
- **Prompt barrado:** um prompt barrado por outro hook (exit 2 no `UserPromptSubmit`) deixa o morador ocupado até o próximo evento ou até o processo morrer. O `ponte hook` nunca barra.

### Projeto
Cada morador e cada workspace levam o campo `projeto`, o nome legível do projeto em que trabalham (por exemplo, `EscritorioVivo`, `dm-erp`, `purple-ribbon`). A ponte só manda o campo; o texto do crachá (`<projeto> · <4 letras>` no solto) é do jogo.

- **Do cwd da sessão:** o nome da raiz git (sobe até achar o `.git`). Um worktree conta como o repositório de origem: o `gitdir` do arquivo `.git` aponta para `<repo>/.git/worktrees/...` (`<repo>.git/worktrees/...` no repo bare, `<repo>/.git/modules/<sub>/worktrees/...` no submódulo, que dá o `<sub>`). Um arquivo `.git` sem `gitdir:` (vazio ou estragado) conta como a raiz. Sem git, o nome da pasta. A busca para antes da home e da raiz do disco.
- **Floor do Maestri** (`<pasta>\.maestri\floors\<repo>--<floor>`): a busca não sai do floor, mesmo com um `.git` acima dele. O floor é worktree, e vale o repositório de origem. Sem `.git` no floor, vale o `<repo>` do nome da pasta, que o Maestri grava em minúsculas; com a caixa da pasta de mesmo nome em `<pasta>`, se houver (`escritoriovivo` vira `EscritorioVivo`), para não dividir o projeto.
- **Pasta do papel:** o Maestri abre os terminais em `<pasta do workspace>\.maestri\roles\<papel>`. Esse cwd conta como a pasta do workspace.
- **Pasta genérica** (a home, a raiz do disco): o cwd não dá projeto. O terminal do Maestri fica com o projeto dele no `workspace.json`: o da pasta do terminal, senão o do floor, senão o do workspace. O solto fica com o projeto do workspace dessa pasta quando todos os workspaces dessa pasta têm o mesmo projeto (um ou vários); com projetos diferentes, `null`.
- **Caminho de rede** (`\\servidor\pasta\...`): a ponte não lê o disco, para não travar com o servidor fora do ar. Vale o nome da pasta; o `\\servidor\pasta` é genérico.
- **cwd relativo** (`.`, `dev\loja`, `C:dev`): sem projeto.
- **Junction e symlink:** a ponte não resolve o link; o projeto é o nome do link (ou o da raiz git acima dele).
- **Workspace:** o projeto da pasta dele (`workingDirectory`). Na home, o mais comum entre os floors e as pastas dos terminais (no empate, o primeiro em ordem alfabética). Sem nenhum, o nome do canvas. Nunca vai vazio.
- **Custo:** o projeto de cada cwd é lido do disco uma vez e fica em cache enquanto a ponte roda. Um `git init` depois disso só aparece quando a ponte reiniciar.

Se um terminal "desligado" segue no prédio, o processo dele ainda está vivo. Confira com `Get-Process -Id <pid>`, usando o `pid` do `~/.claude/sessions/<pid>.json`. Um `/exit` enviado com o diálogo de fim de turno aberto pode ser engolido pelo diálogo, e o Claude continua rodando.

### Clima e datas do dia
A ponte manda ao jogo o tempo de agora na cidade configurada e as datas festivas do dia. É a única saída da ponte para um serviço de fora (o espelho e o [Tucano](#7-tucano-os-agentes-de-um-tucano-no-mapa-opcional) só vão aos endereços que você configurar).

```powershell
& $ponte setup --plano --cidade "Nome da cidade"                 # procura no Open-Meteo e lista; não grava
& $ponte setup --aplicar --cidade "Nome da cidade" --escolha 2   # grava a 2ª da lista (com uma só, não precisa)
& $ponte setup --aplicar --sem-cidade                            # desliga: clima null, nada sai da máquina
```

- **Onde fica:** `clima.json` na pasta da ponte (`%APPDATA%\Firmopolis`), com `cidade`, `lat`, `lon`, `fuso`, `pais` e `consentimento`. O setup do clima não toca as configs dos agentes. A ponte lê a cidade ao subir, então reinicie a ponte depois de mudar.
- **Privacidade:** gravar a cidade com `--aplicar` é o consentimento. A busca da cidade manda só o nome, uma vez. Depois, a cada consulta, saem só a latitude e a longitude (com 2 casas, cerca de 1 km) e o fuso. Sem cidade, nada sai.
- **Busca:** o Open-Meteo (`weather_code`, `temperature_2m`, `wind_speed_10m`, `wind_gusts_10m`, `precipitation`, `is_day`, `sunrise` e `sunset`) a cada 15 min. Se falhar (sem rede, 5xx, resposta acima de 64 KiB), a ponte tenta de novo em 1, 2, 4 e 8 min, e depois a cada 15, por mais longa que seja a queda. O último clima bom vale por 2 h e fica em `clima-cache.json`; uma ponte reiniciada não busca de novo antes da hora. Um cache com a hora de chegada no futuro (relógio adiantado quando gravou) é ignorado. Passadas as 2 h sem resposta, o clima vira `null`.
- **Largada:** a ponte manda as datas do dia (e o clima do cache, se ainda vale) assim que sobe, sem esperar a 1ª busca na rede. Depois, só manda a mensagem `clima` quando algo muda: um clima novo, o clima vencido ou o dia novo.
- **Céu**, pelo código WMO: `limpo` (0, 1), `nublado` (2, 3 e código desconhecido), `neblina` (45, 48), `garoa` (51 a 57), `chuva` (61 a 67, 80 a 82), `neve` (71 a 77, 85, 86), `tempestade` (95) e `granizo` (96, 99).
- **Vento**, pela rajada (ou pelo vento médio, se for maior): `calmo`, `ventania` a partir de 75 km/h e `furacao` a partir de 118 km/h.
- **Hoje:** com cidade, o dia vira à meia-noite do fuso dela (o `fuso` do `clima.json`); sem cidade, ou com um fuso que a ponte não conhece, à meia-noite do PC. Contrato: para a decoração do dia, o jogo usa as `datas_hoje` da ponte, e não a data do PC; assim os dois concordam mesmo com a cidade em outro fuso.
- **Datas** (`datas_hoje`), no dia acima, no país da cidade (BR sem cidade; `br` minúsculo também vale):
  - no BR: Ano Novo, Carnaval (do sábado à terça), Sexta-feira Santa, Páscoa, Tiradentes, Dia do Trabalho, Corpus Christi, Festa Junina (o mês de junho), Independência, Dia do Programador (256º dia do ano), Nossa Senhora Aparecida, Dia das Crianças, Halloween, Finados, Proclamação da República, Consciência Negra, Véspera de Natal, Natal e Réveillon;
  - em outro país, só as universais (Ano Novo, Páscoa, Dia do Programador, Halloween, Véspera de Natal, Natal e Réveillon), com feriado só no Ano Novo e no Natal;
  - Páscoa pelo algoritmo de Meeus/Jones/Butcher, e Carnaval e Corpus Christi contados a partir dela.

### Autostart (opcional)
A ponte precisa estar ligada quando a sessão abre; senão, o vínculo com o terminal do Maestri se perde. Com `--autostart`, ela sobe sozinha no login do Windows, sem janela:

```powershell
& $ponte setup --plano --autostart     # mostra o valor que seria gravado
& $ponte setup --aplicar --autostart   # grava
```

O setup grava o valor `Firmopolis` em `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` com `"<bin>\ponte-fundo.exe"`, entre aspas. Não precisa de admin.

- O `--autostart` só funciona com o `ponte.exe` do bin instalado (`%LOCALAPPDATA%\Firmopolis\bin`), com o `ponte-fundo.exe` ao lado e compilado com `-H=windowsgui`. Se faltar alguma dessas coisas, o setup recusa e não grava nada. Assim, um `go run`, o `%TEMP%` ou um fundo com console nunca vão para o login.
- O `--desfazer` tira o valor, mas só quando ele termina em `\ponte-fundo.exe"`. Um valor `Firmopolis` (ou `EscritorioVivo`) de outro programa fica onde está.
- O `--autostart` não combina com `--home`: o registro é sempre o do usuário de verdade.
- Uma segunda ponte de fundo na mesma porta sai sem janela, com código 1, e anota no log que a porta estava ocupada.
- Para achar (ou parar) a ponte real, filtre pelo caminho, nunca só pelo nome: `Get-Process ponte-fundo | ? Path -eq "$env:LOCALAPPDATA\Firmopolis\bin\ponte-fundo.exe"`. O `go test ./cmd/ponte` sobe, por uns segundos, um `ponte-fundo.exe` de teste (`%TEMP%\ponte-teste-*`, `--demo`, porta livre, log na pasta do teste). Parar esse processo pelo nome derruba o teste de quem estiver rodando.

## 3. Rodar
```powershell
& $ponte            # ponte de verdade
& $ponte --demo     # 10 moradores de mentira; não lê nem grava nada real
```

O `ponte.exe` só sobe a ponte num terminal (ou com o stdin no NUL). Com o stdin num pipe ou num arquivo, ele sai com 1 e não sobe nada, porque é assim que um agente chama um hook. Um Claude Code antigo, que ignore o `args` do hook, rodaria o `ponte.exe` puro a cada evento; sem essa trava, subiria uma ponte por evento. Para rodar sem terminal, use o `ponte-fundo.exe`.

## 4. Ver os terminais no Firmópolis (navegador)
O Firmópolis no navegador lê a ponte direto do seu computador; nada vai para o servidor do escritório.

```powershell
& $ponte setup --aplicar --origem https://escritorio.exemplo.com   # o endereço em que você abre o Firmópolis
```

O comando grava o endereço em `origens.txt` (na pasta da ponte) e mostra o token. No Firmópolis, abra Personalizar > Ponte local e cole o token; ele fica só neste navegador, na memória da aba, e não vai ao servidor. Vale na hora, sem reiniciar a ponte. Para tirar: `--sem-origem <endereço>`. O `--plano` mostra o que mudaria, sem gravar.

- **Onde o token fica:** na memória da aba enquanto a página está aberta, coberta ou não, e só é entregue à ponte depois que a sessão é conferida. Entre o `pagehide` e a leitura seguinte, o `sessionStorage` (que é da aba, não do site) guarda, em texto claro, um registro com o token, a geração da sessão que o autorizou e a ordem da intenção que o autorizou; a leitura o tira do armazenamento na hora e só o adota após uma confirmação da sessão iniciada depois da leitura, se a sessão for da mesma geração, se a ordem for posterior ao piso (o último desligamento gravado, o desligamento que ainda não pôde ser gravado e a última passagem interrompida) e se não for anterior a um token que este documento já tenha. Uma sessão nova, outra conta, outra aba ou um documento antigo que volta do histórico não herdam o segredo: quem chega descarta a própria memória e só adota o registro depois de conferir a sessão (sem registro, a ponte fica desligada). Com o armazenamento indisponível, a ponte não adota o registro (fica desligada até colar o token de novo) e a limpeza é repetida quando ele volta; a sessão continua sendo conferida a cada 5 s mesmo assim. Sem conseguir gravar o contador de períodos, a página só adota o registro anterior se conseguir removê-lo do armazenamento na hora (sem período e sem remoção, não adota automaticamente), suas próprias intenções ficam sem ordem, a saída não marca nada e o registro adotado não é retransmitido. Quando a leitura do piso falha temporariamente, nada é adotado nem transmitido e o registro lido fica pendente, invalidando consultas anteriores à leitura até o piso poder ser conferido; já uma quebra sem número (`?`) invalida qualquer registro anterior e derruba na vigia seguinte (em até 5 s) uma conexão já aberta com registro anterior. O aviso de fim de sessão de uma geração (deduplicado por geração, teto de 32 na memória do documento) impede adoção, retransmissão na saída e novas intenções manuais naquela geração; se a remoção do registro falhar durante o descarte e seguir pendente na saída, a passagem é marcada como interrompida. Trocar de aba, recarregar, oscilar a rede e voltar pelo histórico mantêm o token; desligar a ponte em uma página vale para as outras da mesma aba. Enquanto a tela está coberta, a ponte fecha; no armazenamento da aba fica só o registro da transição entre páginas. Ele é descartado quando a sessão é bloqueada, encerrada (`/sair`, sair de todos os aparelhos, exclusão da conta) ou invalidada (401, troca de geração), e quando o bloqueio de sessão está ativo (aí a ponte direta não liga e os terminais usam o espelho autenticado) — desde que a página perceba (a sessão é conferida na carga, a cada 5 s, ao voltar pelo histórico, ao ficar visível e a cada aviso de outra aba) e o armazenamento da aba responda. Toda troca de geração descarta o token, inclusive a que a própria aba provoca ao salvar as preferências de acesso (tempo do bloqueio, cadastrar ou revogar dispositivo, desativar o bloqueio): a página só confia na troca que o servidor devolveu junto com a operação e, se a sessão for de outra conta quando ela conferir de novo, recarrega com os rascunhos e as conversas da tela descartados. O aviso de fim de sessão entre abas leva a geração encerrada: o de outra geração é ignorado, e o de versões anteriores, que não levava geração, também (a aba confere a sessão sozinha). O aviso também vale para o registro da carga anterior que ainda não foi confirmado: ele sai da memória, e a consulta em andamento não decide mais — a sessão é confirmada de novo. O aviso que chega antes de a página conhecer a geração fica guardado (deduplicado por geração, teto de 32) e vale quando a sessão é confirmada. Depois, cole-o de novo (`ponte setup --aplicar --origem <endereço>` mostra o token). Sem o `acesso.js` na página, a ponte local não liga.
- **A ordem das intenções:** cada período de atividade (uma carga, ou a volta do histórico de uma página privada) recebe um número do contador `firmopolis.ponte-ordem`, e só vale se esse número foi gravado (ao reservar o número, se houver quebra sem número `?`, o novo período a substitui por esse número mesmo sem registro remanescente); cada intenção explícita (ligar, desligar, trocar o token) recebe um número dentro do período (até 999), e a ordem é período × 1000 + intenção. O último desligamento explícito fica em `firmopolis.ponte-desligou`, e um registro só vale se a ordem dele for posterior ao piso: o último desligamento gravado, o desligamento que ainda não pôde ser gravado (a página o guarda na memória) e a última passagem interrompida (`firmopolis.ponte-quebra`). Quem desliga não é desfeito por um registro antigo, e quem liga depois de desligar não é cancelado por um desligamento anterior. A ordem do desligamento é congelada na hora da intenção: com o contador legível, vale o início do próximo período; sem ele, o desligamento fica sem ordem, não é gravado (outro documento pode ter avançado o contador até lá) e bloqueia a adoção e a transmissão com piso infinito até publicar `?` uma única vez assim que o armazenamento responder (sem regravar `?` depois em voltas pelo histórico). Um período sem número não grava marca de saída nem retransmite o registro que adotou: as intenções dele ficam sem ordem (o token colado não é transmitido na saída), e o registro anterior só é adotado se puder ser removido do armazenamento na hora. Um registro de versão anterior, sem ordem, é descartado; a versão da base (3.0.0) não gravava registro: usava o `localStorage` direto, e o que ela deixava na chave compartilhada sai na carga.
- **A passagem entre documentos:** o navegador mostra o documento que volta do histórico antes de o que sai receber o `pagehide` (medido no Chrome 158). Por isso, no `pagehide` a página grava o registro (se a intenção que o autorizou ainda vale, sem sobrescrever uma intenção posterior já publicada) e, por último, a marca de saída `firmopolis.ponte-saida` = período (sem retroceder uma saída posterior). Quem chega só lê o armazenamento depois de ver a saída do período anterior: espera por ela a cada 50 ms, até 2 s; sem notícia, a ponte fica desligada naquele período, e a vigia local de 5 s volta a liberar a leitura se a saída atrasada chegar. Assim o registro é lido uma vez, já final, e o que a página que sai deixa não é apagado por quem ainda não o examinou. A passagem se interrompe quando o que a página tinha não chega ao armazenamento (um desligamento que não pôde ser gravado, o próprio registro que não foi transmitido, ou uma remoção pendente que não se concluiu) e, num período numerado, quando ela sai sem ter lido o armazenamento e a saída do período anterior não chegou: a saída marca `firmopolis.ponte-quebra` = período (sem retroceder uma quebra posterior nem rebaixar `?`), e o que ficou no armazenamento é anterior a ela e não vale para quem chegar. Sem a marca da interrupção, a saída não é publicada: quem chega espera e fica com a ponte desligada. Sem número de período, a interrupção fica marcada com `?`, e o próximo documento que reservar número a substitui por uma quebra numerada. Um documento sem número de período e sem nada pendente não marca nada: o registro que ficou é o do documento que saiu antes dele, e continua válido. O token colado sem ordem ganha a ordem do período na saída, se a passagem chegou a ter número. Um `pageshow` repetido, sem `pagehide` antes, não começa um período novo nem uma espera nova, mas cobre a tela e confere a sessão de novo. O registro lido na passagem não substitui um token colado neste período (intenção mais recente, ou sem ordem conhecida). As páginas públicas não gravam registro nem marca de saída: quem chega depois delas vê a saída da última página do escritório.
- **O que a passagem não garante:** se o documento que saiu não gravou a marca de saída, quem chega não lê o registro naquele período e a ponte fica desligada até colar o token de novo. Isso acontece quando o armazenamento estava indisponível na saída (ou durante toda a vida da página), quando a página que saiu não tinha número de período, e quando a página que saiu é de uma versão anterior (ela grava um registro sem ordem, que é descartado); numa aba duplicada, a cópia do armazenamento é conferida como qualquer outro registro (o navegador decide o que copia, e isso não foi exercitado). Se todas as operações de escrita e remoção do `sessionStorage` falharem durante toda a vida de um documento, a página não adota automaticamente o registro anterior, mas nenhuma intenção manual nem desligamento feito nela consegue alcançar a carga seguinte (o armazenamento permanece intacto e a próxima página não tem como distinguir os dois históricos). Um desligamento feito com o armazenamento indisponível fica pendente e só é gravado se o armazenamento responder antes de a página sair (a vigia de 5 s, a volta do histórico ou a saída da página); se o contador não pôde ser lido na hora da intenção, a ordem não é determinada depois, e o desligamento nunca é gravado: a passagem fica marcada com `?` uma única vez assim que o armazenamento responde, e o próximo documento que reservar número a substitui por uma quebra numerada. Enquanto está pendente, ele já vale na memória da página: nada anterior a ele é adotado nem transmitido. Um desligamento pendente só vale para os outros documentos depois de gravado ou marcado: outro documento da mesma aba que volte do histórico antes disso pode ler o registro anterior ao desligamento até a página que desligou publicar o desligamento ou `?` e a vigia de 5 s de quem adotou rodar (quando a conexão anterior é derrubada). Se um documento numerado sai sem conseguir gravar o desligamento nem marcar a interrupção, a saída não é publicada, e quem chega espera e fica com a ponte desligada. As telas de login e de desbloqueio descartam o registro e repetem a limpeza a cada 5 s, ao voltar pelo histórico, ao ficar visíveis e ao sair: abrir `/entrar` com a sessão ativa descarta o registro da aba, e a ponte fica desligada na página seguinte até colar o token de novo. Um fluxo que sai da origem, como o login com provedor externo (OAuth), pode deixar o registro no armazenamento da aba sem um documento do Firmópolis ativo para descartá-lo: a próxima página do escritório o confere antes de adotar.
- **Nas páginas públicas (que não carregam o `acesso.js`):** o `ponte_publico.js` mantém uma vigia local que nunca para: a cada 5 s, ao voltar pelo histórico e ao ficar visível, ele lê o armazenamento da aba e só consulta a sessão quando há registro (na volta pelo histórico o registro pode chegar depois, porque o `pagehide` do escritório vem após o `pageshow` da página pública). Ele tira o registro quando a sessão termina, muda de geração, fica travada ou passa a ter o bloqueio ativo, quando o corpo da resposta não é o estado da sessão, ou quando o registro não serve (sem ordem, ou anterior ao último desligamento ou à última passagem interrompida da ponte, com ou sem número de período); só remove o registro que examinou (um mais novo fica) e ignora a resposta de uma consulta que começou antes de a página voltar do histórico; o aviso de fim da mesma geração, vindo de outra aba, o tira na hora, e a geração avisada (tanto a já aplicada quanto a que chegou antes do registro ou com a leitura falhando) fica guardada em memória — deduplicada por geração, com teto de 32 gerações distintas (acima disso a mais antiga sai) — para remover registros tardios da mesma geração nas leituras seguintes, mesmo sem rede; uma remoção já decidida (401 ou aviso de fim) é repetida localmente quando o armazenamento volta, mesmo sem rede. Sem rede, o registro fica, e a próxima página do escritório confere. Com a sessão válida, o registro pode continuar no `sessionStorage` da aba enquanto uma página pública está aberta.
- A guarda segue recusando qualquer pedido com Origin, menos o GET /ws de um endereço da lista. O handshake do `/ws` confere a origem de novo, sozinho: um Origin só e da lista; Origin vazio conta como presente e é recusado, e sem Origin só passa quem leva o token no `Authorization`. Vale https em qualquer endereço e http só no próprio PC (`http://localhost:<porta>`, para desenvolvimento).
- O navegador não manda `Authorization` no WebSocket. Por isso, o token vai como subprotocolo: o app pede `firmopolis.v1` e `token.<hex>`, e a ponte responde só com `firmopolis.v1`.
- O navegador recebe só o que a tela usa: sem o alvo da atividade e sem o histórico do dia.
- Liberar um endereço é confiar em tudo o que esse endereço serve: libere só o do seu Firmópolis. O mesmo token vale para os hooks; se desconfiar que vazou, apague o arquivo `token` da pasta da ponte e rode o `setup --aplicar` de novo.
- No Chrome, a primeira conexão de um site da internet para 127.0.0.1 pode pedir a permissão de acesso à rede local.

## 5. Espelho: ver os terminais desta máquina de outro navegador (opcional)
Para quem roda os terminais numa máquina (uma VM, por exemplo) e abre o Firmópolis em outra, sem túnel. Vem desligado. No Firmópolis, o admin do prédio gera a chave em Personalizar > Ponte local, e a tela mostra o comando pronto. Rode na máquina dos terminais:

```bash
ponte conectar https://escritorio.exemplo.com             # pede a chave, testa, instala os hooks e grava o espelho
ponte conectar https://escritorio.exemplo.com --servico   # no Linux, também cria e liga o serviço systemd do usuário
```

O `conectar` testa a chave antes de mudar qualquer coisa (o teste não troca o que o servidor mostra), roda o `setup --aplicar`, grava `espelho.json` na pasta da ponte (0600) e diz o próximo passo. O `--servico` cria `~/.config/systemd/user/firmopolis-ponte.service` e roda `systemctl --user enable --now`; se a unit já existe, fica como está.

Só o espelho, sem mexer nos hooks: `setup --aplicar --espelho <endereço> --chave-espelho <chave>`; para desligar, `setup --aplicar --sem-espelho`. Vale na hora, sem reiniciar a ponte: o `espelho.json` é relido a cada envio.

- Vai ao servidor a mesma versão reduzida do navegador (moradores sem o alvo, workspaces e bands só com os nomes, o dia sem alvo), num `POST <endereço>/api/ponte/espelho` com `Authorization: Bearer <chave>` e `User-Agent: Firmopolis-ponte/<versão>`. **Os nomes dos terminais e dos projetos passam a ir ao servidor.**
- Envia uns 2 s depois de uma mudança (juntando as que vierem nesse meio-tempo) e, sem mudança, a cada 30 s. Na falha, espera de 5 s a 5 min, sem travar a ponte. O log diz só quando para e quando volta, nunca a chave.
- Corpo de até 200 KiB: passou, o dia perde os eventos mais velhos. Timeout de 10 s. Só https, ou http no próprio PC para desenvolvimento.

## 6. Responder pelo escritório (Permitir/Negar)
O `setup --aplicar` instala também um hook **síncrono só no `PermissionRequest`** do Claude Code e do Codex: `ponte decidir <claude|codex>`, num grupo próprio, com timeout = espera + 10 s (130 s no Claude, 35 s no Codex). O desfazer reconhece e tira os dois. No Codex, aprove de novo em `/hooks`.

- O `decidir` manda o stdin a `POST 127.0.0.1:47820/pendente/<rota>` e espera. O token não vai: vão `X-Ponte-Nonce` (128 bits) e `X-Ponte-Assinatura` = HMAC-SHA256(token, nonce‖sha256(corpo)); a ponte responde `{"acao","assinatura"}` com HMAC(token, nonce‖ação), e o hook só escreve a decisão se ela conferir. Origin é recusado. No Codex, o comando leva `--porta`.
- O `/evento` também vai assinado (o `ponte hook` e o plugin do OpenCode): o token não viaja. Transição: o `X-Ponte-Token` puro ainda vale no `/evento` para o plugin do OpenCode de uma versão anterior, até o próximo `setup --aplicar`; sai numa versão futura. O `/pendente` só aceita assinado.
- Com o `--sem-decidir-remoto`, a ponte relê o `espelho.json` antes de aplicar as decisões de cada long-poll: as que chegarem depois de desligar não valem.
- Risco aceito: o navegador deste PC leva o token (na memória da página, para o `/ws`; veja **Onde o token fica** na seção 4). A ponte supõe uma máquina de uma pessoa só: quem usa a mesma conta do sistema, ou consegue rodar código na página, já tem o token. Com decisão, escreve só `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}` ou o `deny` com `"message":"Negado pelo Firmópolis"`; sem decisão, nada no stdout e exit 0, e o agente mostra o prompt dele. Nunca `updatedInput`, `updatedPermissions`, `interrupt` nem `setMode`.
- **Só espera com alguém atendendo:** um navegador neste PC mandou `{"v":1,"tipo":"atender"}` no `/ws` no último minuto, ou o servidor disse `X-Ponte-Atendendo: 1` no último long-poll. Senão, responde na hora. O `atender` só avisa que alguém está olhando e vale para qualquer cliente com o token, mesmo sem Origin: ele segura o pedido até o prazo, mas não decide nem responde — `decidir` e `responder` só contam de um navegador de uma origem da lista.
- **Decisão pelo servidor é opt-in:** `decidir_remoto` no `espelho.json`, ligado só com `conectar|setup --decidir-remoto`. Sem ele, nenhum pedido vai no espelho e não há long-poll; com ele, os pedidos vão só enquanto o servidor diz que alguém que decide está atendendo.
- `completo` só numa lista fechada: Bash com as chaves `command`, `description`, `timeout` e `run_in_background`, WebFetch de URL sem query e o `bash` do OpenCode. Escrita (Write, Edit, MultiEdit, NotebookEdit, `edit`), MCP e qualquer outra chave: `completo:false`. Também `completo:false` quando o resumo foi cortado, está vazio, a ferramenta passou de 80 caracteres ou o arquivo está fora do projeto ("fora do projeto: …/pasta/arquivo"): aí a ponte recusa "permitir" vindo do servidor (só "negar" vale de longe). Controle, C1, bidi e largura zero viram `‹U+XXXX›`. `AskUserQuestion` e `ExitPlanMode` dão 204.
- O pedido vira `{"v":1,"tipo":"pendente","pendente":{id,morador_id,tipo,ferramenta,resumo,completo,expira_em}}` no `/ws` (e no espelho v2, já mascarado e cortado em 300 caracteres) e termina em `{"v":1,"tipo":"resolvido","id","por":"local|remoto|terminal|expirou"}`. O navegador decide com `{"v":1,"tipo":"decidir","id","acao":"permitir|negar"}` (no `/ws`, `decidir` e `responder` só contam de um navegador de uma origem da lista: um cliente com o token e sem Origin não decide nem responde); o servidor, pela fila que a ponte busca em `GET <endereço>/api/ponte/decisoes?espera=25` (Bearer do espelho, sem seguir redirecionamento).
- Id de 128 bits (crypto/rand), uso único, no máximo 16 esperando; o primeiro a responder leva (o terminal, quando o morador sai da espera de permissão ou o agente desiste). O OpenCode faz o mesmo pelo plugin e responde pelo SDK dele (`postSessionIdPermissionsPermissionId`).
- No Claude Code 2.1.327, o diálogo do terminal aparece enquanto o hook espera. Cancelar lá (Esc) mata o hook, e a ponte fecha o pedido na hora; escolher uma opção não mata, e a ponte fecha o pedido quando vê o morador sair da espera de permissão. Uma decisão do Firmópolis que chega depois da resposta no terminal é ignorada pelo Claude (conferido: o comando não roda duas vezes).

### Responder uma pergunta (fase 2)
- **Só quando a espera aceita texto (`Morador.AceitaTexto`, lista positiva no normalizador):** só o hook liga: a notificação `elicitation_dialog`, o `agent_needs_input` com a mensagem "Your cloud session needs an answer before it can start" (o único com `needs: "answer: ..."` no Claude Code 2.1.329; o "Teammate setup needs your input", de iTerm2 ou tmux, e os dois avisos do modo auto são diálogos de opções com o mesmo tipo) e o `question.asked` do OpenCode. A mensagem do `agent_needs_input` entra na `Espera`. O arquivo de sessão nunca liga: o `waitingFor: "input needed"` vale para toda elicitação, inclusive "MCP input: open link", e vai como sinal fraco (`EsperaFraca`): com o morador já em `esperando_resposta`, não troca a `Espera` nem o `AceitaTexto` que o hook pôs, em qualquer ordem. `dialog open`, `sandbox request`, `goal proposal`, `elicitation_url_dialog` e qualquer valor desconhecido ficam `false` e, vindos do arquivo, trocam a espera (diálogo de opções: texto e Enter confirmariam a opção padrão). O morador guarda também a `Espera` (o tipo exato) e a `Geracao`, que sobe a cada mudança do estado ou da espera; nenhum dos três vai no JSON.

Com a espera aceitando texto, a ponte abre um pedido `{"tipo":"pergunta","via":"maestri|opencode",resumo,...}` (o mesmo `pendente`/`resolvido` do /ws e do espelho) e quem decide manda um texto: `{"v":1,"tipo":"responder","id","texto"}` no /ws, ou `{"id","acao":"responder","texto"}` pela fila do servidor. Recusada no /ws, só esse cliente recebe `{"v":1,"tipo":"recusado","id","motivo":"texto|estado|encerrado|limite"}`. Código em `internal/servidor/respostas.go` e `internal/maestri/cli.go`.

- **Texto (`decisao.ValidarTexto`):** até 1000 runas, UTF-8 válido, só o que o `unicode.IsGraphic` aceita (letras, marcas, números, pontuação, símbolos e espaços) e sem `\`. Controle (quebra de linha, tab, ESC), C1, Cf (bidi, largura zero, BOM, tags), separador de linha/parágrafo, uso privado e não atribuído são **recusados**, nunca trocados. Quebra de linha é recusada porque, no terminal, envia a resposta pela metade; a barra, porque o `--raw` lê `\n`, `\e` e `\xNN` como teclas. Tira os espaços das pontas e põe um único `\n` no fim. O servidor (`ponte_espelho.texto_resposta`) e a tela (`Ponte.textoResposta`) conferem a mesma regra.
- **Só na pergunta, uma vez:** a resposta vale só para um id de pergunta que esta ponte abriu, uma vez, com o último estado publicado do morador em `esperando_resposta` (senão, `estado`; id usado, vencido ou de permissão, `encerrado`). A pergunta do Maestri guarda a geração e a espera de quando abriu; na hora de digitar, a ponte exige as mesmas (antes e depois de um `maestri list` novo) e resolve o alvo de novo com os terminais de agora, abortando se o nome mudou ou deixou de ser único. Mudou de geração, a pergunta fecha e reabre na nova; a espera deixou de aceitar texto (inclusive `esperando_permissao`), fecha. Depois de chamar o `maestri ask`, deu certo ou não, nunca reabre (um timeout pode vir depois de digitar). O texto que começa com `-` também é recusado (nas três camadas). `Decidir` só aceita permissão; `Responder`, só pergunta.
- **Prazo e teto:** 5 min (`EsperaPergunta`); vencida com o morador ainda na pergunta, a ponte abre outra. A pergunta espera mesmo sem ninguém atendendo. Até 20 tentativas de resposta por minuto, somando o /ws e o servidor; só conta a tentativa com id válido de uma pergunta aberta (id lixo não gasta a cota). O log leva o id cortado, a via, quem e o **tamanho** do texto, nunca o conteúdo.
- **Maestri:** o `maestri` precisa de `MAESTRI_SOCKET` e `MAESTRI_TERMINAL_ID` (quem chama) e só alcança os terminais conectados a quem chama; o alvo não alcança a si mesmo (`No connection to '...'`). Conferido nesta VM com a ponte como serviço do systemd, que não tem nenhuma variável do Maestri nem `/opt/maestri-box/resources/cli` no `PATH`: sem as duas variáveis, `maestri: only available inside Maestri terminals`; com o socket e o id de um terminal conectado ao alvo, o `ask --raw` digita no alvo (0,35 s), e um texto começando com `--` vai como texto. Por isso a ponte:
  1. acha o binário (`MAESTRI_CLI`, `PATH`, `/opt/maestri-box/resources/cli/maestri`, o do app no macOS; só do root ou do próprio usuário e sem escrita para grupo e outros) e o socket (`MAESTRI_SOCKET` da própria ponte ou o `<tmp>/maestri-*/maestri.sock` mais novo, só socket e pasta do próprio usuário, pasta sem permissão para grupo e outros; no Windows, só o `MAESTRI_SOCKET`);
  2. exige o nome do terminal único entre todos os terminais do Maestri, sem diferença de caixa, e sem começar com `-` (o `ask` acha pelo nome);
  3. roda `maestri list` como o próprio alvo e escolhe um conectado a ele, do mesmo workspace e de nome único (o Maestro primeiro, depois pelo nome);
  4. chama `maestri ask <nome> --raw <texto>\n` como esse terminal, por `exec` com os argumentos, sem shell, com tempo-limite de 10 s; a saída (texto do terminal) e o stderr nunca vão ao log.
  Sem binário, socket, conectado ou nome único, não abre a pergunta (sem botão). O OpenCode no Maestri não passa por aqui: vai pelo plugin.
- **OpenCode:** no `question.asked` com uma questão só e `custom` diferente de `false`, o plugin manda `{sessionID,id,pergunta,cwd,pai?}` a `POST /pendente/opencode-pergunta` (assinado como o `/pendente`) e espera até 5 min e 10 s. A ponte mascara e corta a pergunta e responde `{"acao":"responder","texto","assinatura"}` com HMAC(token, nonce‖"responder"‖texto); o plugin confere e chama `POST /question/{requestID}/reply` com `answers: [[texto]]` pelo cliente HTTP do SDK (o v1 não tem o método). `question.replied` e `question.rejected` fazem o plugin desistir.
- **Fora disso** (Claude, Codex e agy soltos, sem o Maestri): sem pergunta. O `tmux send-keys` ficou para depois.
- **Teste com o Maestri de verdade** (desligado por padrão; só num terminal de teste criado para isso, nunca num que alguém usa): `PONTE_TESTE_MAESTRI="<id>|<nome>" PONTE_TESTE_MAESTRI_DE=<id de um conectado> env -u MAESTRI_SOCKET -u MAESTRI_TERMINAL_ID go test ./internal/maestri -run Real`.

## 7. Tucano: os agentes de um Tucano no mapa (opcional)
A ponte lê o time de um [Tucano](https://github.com/eduwxyz/tucano) pelo servidor MCP dele (`POST /mcp`) e o mostra no mapa como a sala **Ninho**. A integração começa em modo de leitura. A opção de responder usa outra chave e só atende perguntas em conversas privadas confirmadas.

**Vem desligado.** Sem um `tucano.json` válido (chave no formato certo, de nível Ler), a ponte não tenta conectar, não registra nada no log e o Ninho não existe no mapa. O arquivo é gravado pelo `ponte setup` na pasta da ponte: `~/.config/Firmopolis/tucano.json` no Linux (ou em `$XDG_CONFIG_HOME`), `%APPDATA%\Firmopolis\tucano.json` no Windows e `~/Library/Application Support/Firmopolis/tucano.json` no macOS.

1. No Tucano, em Configurações > Harnesses, gere uma chave com o nível **Ler** (o padrão é Configurar: troque antes de gerar).
2. Guarde a chave num arquivo só seu (`umask 077; cat > ~/tucano-chave.txt`, cole e Ctrl-D). Ela não vai em argumento de comando.
3. Rode e depois apague o arquivo:

```sh
ponte setup --plano   --tucano http://127.0.0.1:7337/mcp --tucano-chave-arquivo ~/tucano-chave.txt
ponte setup --aplicar --tucano http://127.0.0.1:7337/mcp --tucano-chave-arquivo ~/tucano-chave.txt
rm ~/tucano-chave.txt
```

`--sem-tucano` desliga. Vale em até 60 s, sem reiniciar uma ponte que já seja desta versão. Revogar no Tucano (Tirar) corta na hora.

- **Chave:** fica só em `tucano.json` (0600) na pasta da ponte. Não vai a log, WebSocket, espelho nem histórico; o `--plano` mostra `tk_…` e os 4 últimos caracteres.
- **Nível:** a ponte confere duas vezes (o `tools/list` sem `send_message` e `key_level: read` em cada `get_state`). Com outro nível, o setup não grava; se mudar depois, a ponte para de chamar e tira os tucaninhos. Detectar não desfaz a exposição: tire a chave errada no Tucano.
- **Chamadas:** só `initialize`, `tools/list`, `get_state` (a cada 60 s) e `list_runs` com `limit: 100` (a cada 5 s), cerca de 13 por minuto. Sem redirect, 5 s de prazo, resposta de até 4 MiB. `http` só em `127.0.0.1`, `localhost` ou `::1`; fora do PC, `https`.
- **O que sai da ponte** (para o navegador e, pelo espelho, para o servidor e quem é do andar): nome e papel de cada agente (até 40), o nome do workspace do Tucano, o setor ("Setor de <chefe>"), o estado e as horas. Instruções, skills, conectores, canais, pessoas, custos e textos de erro não são lidos.
- **No mapa:** um morador por agente não arquivado (até 24, por nome). O setor sai do organograma, por nome: nome repetido fica sem setor e sem estado. Estados: aprovação pendente, pergunta, trabalhando (os três só se a execução começou há menos de 24 h), erro (até 10 min depois do fim) e livre. A ficha do tucaninho oferece **Aprovar no Tucano** quando o endereço da interface está configurado.
- **Falhas:** 429 e 503 esperam o `retry-after` (5 s a 5 min); rede e respostas inesperadas recuam de 5 s a 5 min, e depois de 3 min sem resposta boa o Ninho sai do mapa. Com 401, sai na hora e a ponte só volta a chamar quando o `tucano.json` mudar. O motivo vai para o log.

### Responder pelo Firmópolis (opcional)

1. No Firmópolis, configure o espelho com a origem HTTPS canônica e o andar correto. Defina `ESCRITORIO_TUCANO_OPERADOR` com o login da conta administradora do principal que pertence ao andar do espelho. No proxy HTTPS, configure o endereço exato em `ESCRITORIO_VISITAS_PROXY`. O proxy deve preservar o `Host` original, substituir `X-Forwarded-Proto` por `https` na conexão TLS e manter a porta interna inacessível ao público.
2. Gere uma credencial exclusiva do relé com `openssl rand -hex 32`, diretamente para um arquivo privado com `umask 077`. Configure o mesmo valor em `ESCRITORIO_TUCANO_RELE_CHAVE` no servidor. No Tucano, entre com a conta que enviará as respostas, crie uma chave exclusiva de nível **Falar** e guarde-a em outro arquivo privado. Os arquivos de entrada devem ter modo `0600`.
3. Rode o setup e remova os arquivos de entrada. A ponte guarda a chave Falar em `tucano.json` e a do relé em `tucano-rele.json`, ambos privados. O plano mostra somente a opção e a origem do Firmópolis.

```sh
ponte setup --plano --tucano-responder --tucano-talk-chave-arquivo ~/tucano-falar.txt --tucano-rele-chave-arquivo ~/tucano-rele.txt
ponte setup --aplicar --tucano-responder --tucano-talk-chave-arquivo ~/tucano-falar.txt --tucano-rele-chave-arquivo ~/tucano-rele.txt
```

Configure `ESCRITORIO_TUCANO_WEB_URL` com o endereço HTTPS da interface do Tucano acessível ao operador. Use a origem e o caminho da tela, sem query, fragmento ou credenciais. O botão **Aprovar no Tucano** abre esse endereço. Sessões travadas no Firmópolis precisam ser desbloqueadas antes de responder.

O texto digitado passa pelo Firmópolis em HTTPS e aguarda em RAM por até 45 s. Depois de a ponte retirar o pedido, o servidor guarda somente autor, andar, tucaninho, horários, estado e motivo, por 30 dias em `dados/tucano-respostas.db` (0600). **Enviada ao Tucano** indica que o MCP confirmou o registro da mensagem. O Tucano resolve a pergunta pendente no momento do envio. Se a confirmação se perder, confira a conversa privada antes de escrever novamente. A ponte faz uma única chamada de envio. Se o estado mudar entre a autorização e o envio, nada é enviado e o pedido fecha como recusado.

Para desligar as respostas, rode `ponte setup --aplicar --sem-tucano-responder`. Para desligar também a leitura, use `--sem-tucano`. Antes de liberar, homologue a imagem instalada com um tucaninho de teste. Confira uma resposta única em DM, aprovação e espera em canal no Tucano, e o acesso ao link privado no computador e no celular.

## 8. OpenBot: os donos das tarefas da fila no mapa (opcional)
A ponte lê o quadro de tarefas da fila do OpenBot (dm-fila, `POST /mcp`) e mostra no mapa, como a sala **OpenBot**, um morador por dono de tarefa. Essa fonte só lê a fila. Ela não responde nem aprova nada e não chama `dm-runner` nem `jev`.

**Vem desligado.** Sem um `openbot.json` válido (endereço do `/mcp` e token no formato `dmf_` mais 43 caracteres), a ponte não tenta conectar, não registra nada no log e a sala OpenBot não existe no mapa. Arquivo aberto a outros usuários também conta como desligado. O arquivo é gravado pelo `ponte setup` na pasta da ponte: `~/.config/Firmopolis/openbot.json` no Linux (ou em `$XDG_CONFIG_HOME`), `%APPDATA%\Firmopolis\openbot.json` no Windows e `~/Library/Application Support/Firmopolis/openbot.json` no macOS.

1. Na fila, emita um token para a ponte e guarde-o num arquivo só seu (`umask 077; cat > ~/openbot-token.txt`, cole e Ctrl-D). Ele não vai em argumento de comando. A fila não tem papel só de leitura: `listar_tarefas` não exige permissão, então qualquer token serve, e o token vale para tudo o que o papel dele permitir (a ponte só chama `listar_tarefas`).
2. Rode e depois apague o arquivo:

```sh
ponte setup --plano   --openbot http://127.0.0.1:7410/mcp --openbot-token-arquivo ~/openbot-token.txt
ponte setup --aplicar --openbot http://127.0.0.1:7410/mcp --openbot-token-arquivo ~/openbot-token.txt
rm ~/openbot-token.txt
```

`--sem-openbot` desliga. Vale em até 60 s, sem reiniciar uma ponte que já seja desta versão. Revogar o token na fila tira a sala do mapa na leitura seguinte (em até 30 s).

- **Token:** fica só em `openbot.json` (0600) na pasta da ponte. Não vai a log, WebSocket, espelho nem histórico; o `--plano` mostra `dmf_…` e os 4 últimos caracteres. Antes de publicar, o token é removido dos campos livres e só então eles são truncados.
- **ACL no Windows:** o `openbot.json` e o arquivo do token são validados pela ACL (só o seu usuário, SYSTEM e Administrators); no Unix vale 0600. O caminho Windows compila e passa em `GOOS=windows go build ./...` e `GOOS=windows go vet ./...`, mas **não foi executado em Windows real nesta máquina**.
- **Conferência:** o `setup` só grava depois de ler a fila com o token (prazo de 20 s). A ponte confere que o MCP é o da fila: o `tools/list`, sem paginação, precisa trazer `listar_tarefas`. Com 403, com um texto de recusa por permissão ou com um `tools/list` sem `listar_tarefas`, ela para de chamar e tira a sala do mapa até o `openbot.json` mudar. Detectar não desfaz a exposição: revogue o token errado na fila.
- **Chamadas:** só `initialize` e `tools/list` (uma vez por cliente) e `listar_tarefas`, sem filtro de estado, a cada 30 s: cerca de 2 por minuto. Sem redirect, 5 s de prazo, resposta de até 4 MiB. `http` só em `127.0.0.1`, `localhost` ou `::1`; fora do PC, `https`. O endereço é exatamente o do `/mcp`, sem usuário, query nem fragmento.
- **O que sai da ponte** (para o navegador e, pelo espelho, para o servidor e quem é do andar): o dono de cada tarefa (até 40 caracteres), o projeto (só quando liberado na config, até 60), o estado e o horário da última atualização. Título, prazo, versão, data de criação, pareceres, dados externos, custos e texto de erro não são lidos.
- **No mapa:** um morador por dono com tarefa na fila (até 24, por nome), papel `bot`. O estado é o da tarefa de maior peso e, no empate, da mais recente: em andamento (`spec`, `implementacao`, `revisao`, `deploy_homolog`, `deploy_prod`) conta como ocupado; `bloqueado` ou `vetado` há menos de 10 min conta como erro; o resto é livre. A ficha abre as [ações configuradas à parte](#acoes-bots). O widget mostra **Veja no OpenBot** e, no erro, a ficha diz **Tarefa bloqueada**.
- **Bandas:** sem `projetos` no `openbot.json`, todo mundo fica na banda única "Fila" e nenhum nome de projeto sai da ponte. Com a lista (até 32 nomes de 60 caracteres, editada à mão no arquivo), cada projeto liberado vira uma banda; quem não está na lista fica sem banda. A ponte relê o arquivo a cada 60 s.
- **Falhas:** 429 e 503 esperam o `retry-after` (5 s a 5 min); rede e respostas inesperadas recuam começando em 5 s e dobrando até 5 min (a leitura normal segue a cada 30 s), e depois de 3 min sem resposta boa a sala sai do mapa. Com 401, sai na hora e a ponte só volta a chamar quando o `openbot.json` mudar. O motivo vai para o log, sempre com frases da própria ponte, nunca com o texto da fila.
- **Ainda não homologado:** não há fila nenhuma em produção hoje. Tudo foi validado contra um servidor falso; a tabela de estados e o texto "Tarefa bloqueada" da ficha são proposta a validar com o Helbert antes de ligar em uma fila de verdade.

## 9. MausBot: os bots de um OpenMausBot no mapa (opcional)
A ponte lê a frota de um [OpenMausBot](https://github.com/milind-soni/OpenMausBot) (`GET /api/health`, `GET /api/auth/session` e `GET /api/bots?messages=0`) e mostra no mapa, como a sala **MausBot**, um morador por bot. A fonte de presença só chama essas três rotas de leitura. Ela não envia mensagens, aprova ações ou lê transcrições. O token de sessão, porém, tem o escopo `client`, que no app ainda escreve (conversa e aprovações); por isso a ponte recusa qualquer sessão com `admin` e vale a permissão mínima (veja o limite em **Token**).

**Vem desligado.** Sem um `mausbot.json` válido (endereço base, sem caminho), a ponte não tenta conectar, não registra nada no log e a sala MausBot não existe no mapa. Arquivo aberto a outros usuários também conta como desligado. O arquivo é gravado pelo `ponte setup` na pasta da ponte, no mesmo lugar do `openbot.json`.

1. O token é opcional: sem ele, a ponte lê sem `Authorization`. O OpenMausBot pode recusar um programa sem sessão pareada (403: o app instalado exige, ou é um servidor compartilhado, que só libera o `/api/health`; o `cloud_personal` responde 403 quando o servidor só aceita `admin`); nesse caso a ponte para, a sala sai do mapa e o `setup` não grava. O token é o de uma sessão pareada de **conversa** (`openmausbot pair --phone`), no formato `omb_sess_` mais 43 caracteres. O pareamento imprime um código; a troca é `POST /api/auth/pair` com `{"code":"...","label":"..."}`, que devolve o `token`. Num servidor do app desktop, rode `openmausbot login` antes. Revogue em Settings → Devices ou com `openmausbot devices revoke ID`. Guarde o token num arquivo só seu (`umask 077; cat > ~/mausbot-token.txt`, cole e Ctrl-D). Ele não vai em argumento de comando.
2. Rode e depois apague o arquivo:

```sh
ponte setup --plano   --mausbot http://127.0.0.1:8799
ponte setup --aplicar --mausbot http://127.0.0.1:8799
# com sessão (fora do PC, https):
ponte setup --aplicar --mausbot https://mausbot.exemplo.com --mausbot-token-arquivo ~/mausbot-token.txt
rm ~/mausbot-token.txt
```

`--sem-mausbot` desliga. Vale em até 60 s, sem reiniciar uma ponte que já seja desta versão.

- **Token (opcional):** fica só em `mausbot.json` (0600) na pasta da ponte e só vai no `Authorization: Bearer` do `GET /api/auth/session` e do `GET /api/bots?messages=0`; a sonda `/api/health` é pública e vai sem token. Não vai a log, WebSocket, espelho nem histórico; o `--plano` mostra "sem token" ou `omb_sess_…` e os 4 últimos caracteres. **Limite de escrita:** o escopo `client` ainda escreve no app (conversa e aprovações). A ponte não chama nenhuma rota de escrita, mas o token, se vazar, permite escrever; use a permissão mínima e revogue em Settings → Devices ou com `openmausbot devices revoke ID`.
- **Conferência:** o `setup` só grava depois de ler a frota (prazo de 20 s). A sonda pública `GET /api/health` precisa responder `{"app":"openmausbot"}`; a introspecção `GET /api/auth/session` confirma o tipo e os escopos: com token exige `kind:"session"` com o escopo `client` e sem `admin`; sem token exige `kind:"loopback"`. Com 403, com outro app, com outro tipo ou com `admin`, a ponte para de chamar e tira a sala do mapa até o `mausbot.json` mudar.
- **Chamadas:** só `GET /api/health` e `GET /api/auth/session` (uma vez por cliente) e `GET /api/bots?messages=0` a cada 5 s: cerca de 12 por minuto. Sem redirect, 5 s de prazo, resposta de até 4 MiB. `http` só em `127.0.0.1`, `localhost` ou `::1`; fora do PC, `https`. O endereço é a base, sem caminho, usuário, query nem fragmento.
- **O que sai da ponte** (para o navegador e, pelo espelho, para o servidor e quem é do andar): o id, o nome (até 40 caracteres), o time (até 60) e os três sinais de presença de cada bot. Título, descrição, tarefas, mensagens, transcrição e o texto da atividade não são repassados; da atividade só sai o booleano "esperando você". Antes de publicar, o token é removido dos campos livres e só então eles são truncados.
- **No mapa:** um morador por bot (até 24, por nome), papel `bot`, e uma banda por time (`section`; sem time, sem banda). O estado segue a mesma conta do CLI do OpenMausBot: esperando você é pergunta; ocupado ou esperando colegas é ocupado; o resto é livre. A ficha abre as [ações configuradas à parte](#acoes-bots). O widget mostra **Responda no MausBot** quando o bot espera você e **Veja no MausBot** no resto.
- **Falhas:** 429 e 503 esperam o `retry-after` (5 s a 5 min); rede e respostas inesperadas recuam começando em 5 s e dobrando até 5 min (a leitura normal segue a cada 5 s), e depois de 3 min sem resposta boa a sala sai do mapa. Com 401, sai na hora e a ponte só volta a chamar quando o `mausbot.json` mudar. O motivo vai para o log, sempre com frases da própria ponte, nunca com o texto do servidor.
- **ACL no Windows:** o `mausbot.json` e o arquivo do token são validados pela ACL (só o seu usuário, SYSTEM e Administrators); no Unix vale 0600. O caminho Windows compila e passa em `GOOS=windows go build ./...` e `GOOS=windows go vet ./...`, mas **não foi executado em Windows real nesta máquina**.
- **Ainda não homologado:** não há OpenMausBot instalado em lugar nenhum hoje. Tudo foi validado contra um servidor falso; o token de sessão `client` aceito e o `admin` recusado, e a tabela de estados (que não distingue "falhou" nem "pausado", como o CLI) são proposta a validar com o Helbert antes de ligar em um servidor de verdade.

<a id="acoes-bots"></a>
## 10. Conversar com o MausBot e enviar tarefas ao OpenBot

**Os envios vêm desligados.** Você pode configurar um único bot, várias rotinas ou os dois provedores. As fontes de presença das seções 8 e 9 continuam opcionais. Não é preciso ter a fila da DM para enviar uma tarefa ao OpenBot.

### Preparar os destinos

1. Use uma ponte com a opção `--acoes-bots-arquivo`. [Pareie o navegador com a ponte local](#4-ver-os-terminais-no-firmópolis-navegador). Use o andar da ponte com uma conta que possa decidir por ela (admin do prédio ou alguém em `ESCRITORIO_PONTE_DECISORES`). O modo demonstração, a prévia e o acesso só por espelho não permitem envios. Se o bloqueio de sessão exigir o espelho, a conexão direta fica indisponível.
2. No **MausBot**, abra as configurações do bot e habilite a [Bot API](https://github.com/milind-soni/OpenMausBot/blob/main/docs/bot-api.md). Copie a URL completa de mensagens e a chave exibida uma vez. Deixe **Acts as me** desmarcado. Não use o token de pareamento da frota (`omb_sess_`) nem chaves gerais de API/conta (`sk-`, `AIza`, `ghp_`, `github_pat_`, `dmf_`, `whsec_`): a ponte recusa esses prefixos estaticamente e, antes do primeiro envio de uma conversa, consulta `GET /api/auth/session` no host configurado para recusar sessões (`kind: "session"`) ou credenciais com escopo `admin`/`owner` ou `actsAsMe`/`acts_as_owner`. O plano Cloud Starter não inclui a Bot API.
3. No **OpenBot**, configure uma [rotina com gatilho Webhook](https://github.com/nightly-labs/openbot/blob/main/docs/webhooks.md) e o evento `firmopolis.task`. Defina na instrução o que a rotina deve fazer com `data.message`. Copie o endereço gerado e o segredo próprio da rotina (`whsec_`). Mantenha o host conectado. A ponte usa a assinatura nativa do OpenBot com HMAC-SHA256.
4. Em uma pasta privada fora do repositório, crie `bots.json`. Use nomes únicos, sem segredos, e a origem exata do escritório, sem caminho. Mantenha apenas os destinos que quiser, até 24. Troque os exemplos pelos valores dos aplicativos. Use HTTPS. HTTP só funciona em loopback.

```json
{
  "origem": "https://firma.exemplo",
  "destinos": [
    {
      "nome": "Pesquisa",
      "provedor": "MausBot",
      "url": "https://seu-host/hooks/api/bots/ID/messages",
      "chave": "CHAVE_DA_BOT_API"
    },
    {
      "nome": "Triagem",
      "provedor": "OpenBot",
      "url": "https://hooks.openbot.run/v1/webhooks/ID",
      "chave": "SEGREDO_DA_ROTINA"
    }
  ]
}
```

Proteja o arquivo antes de inserir as chaves. No Linux ou macOS, use permissão `0600`. No Windows, limite a ACL ao seu usuário, SYSTEM e Administrators. Confira o plano e aplique a lista completa.

```sh
ponte setup --plano --acoes-bots-arquivo bots.json
ponte setup --aplicar --acoes-bots-arquivo bots.json
```

O plano valida o formato e a origem localmente. Aplicar substitui a lista em `acoes-bots.json` na pasta da ponte. Nenhum dos comandos testa as credenciais com um envio. Proteja as duas cópias. **Modelo de confiança local:** o token da ponte é a credencial local completa de leitura e escrita para a origem e os destinos configurados neste computador; a checagem de `/api/ponte` na página protege contra uso acidental na interface, mas não substitui o isolamento da máquina nem da origem confiável. Use apenas um computador e uma origem de confiança.

### Cotas padrão e personalizadas

Para evitar rajadas acidentais ou abuso de créditos, a ponte aplica cotas por janela deslizante e por dia civil local em todos os comandos `bots_*`. Os valores padrão entram em vigor automaticamente e podem ser ajustados com o objeto opcional `cotas` no `acoes-bots.json`:

```json
{
  "origem": "https://firma.exemplo",
  "cotas": {
    "envios_por_minuto": 6,
    "envios_por_dia": 60,
    "debates_por_hora": 6,
    "debates_por_dia": 20,
    "consultas_por_minuto": 30
  },
  "destinos": [ ]
}
```

Faixas aceitas: `envios_por_minuto` (1 a 60), `envios_por_dia` (1 a 500), `debates_por_hora` (1 a 30), `debates_por_dia` (1 a 100) e `consultas_por_minuto` (5 a 300). O consumo atual é consultado por `bots_cotas` e devolvido em `cotas` nas respostas da ponte, alimentando a barra de cotas nos diálogos **Debater** e **Ações dos bots**.

### Usar e desligar

Abra **Personalizar → Ponte local → Ações dos bots** ou o botão na ficha de um morador. Escolha o destino pelo nome configurado. A ficha filtra pelo provedor, sem presumir que o morador do mapa seja o destinatário. Nesse diálogo, cada envio é manual, aceita até 1.000 caracteres e pode consumir créditos do provedor.

- **MausBot** abre uma conversa da Bot API. Envie outra mensagem para continuar, use **Consultar resposta** enquanto o bot trabalha e **Nova conversa** para recomeçar. Aprove pedidos apenas no aplicativo do MausBot. Fechar o diálogo limpa a conversa da tela. O provedor mantém seu próprio histórico.
- **OpenBot** recebe um evento como `{"type":"firmopolis.task","data":{"message":"Organize a pauta"}}`. A confirmação de recebimento também pode ocorrer se a rotina estiver pausada ou se um filtro ignorar o evento. Confira a execução no histórico do OpenBot. Cada novo envio manual tem seu próprio identificador.
- A ponte limita as chamadas a uma por segundo (além das cotas por minuto e por dia) e não repete o envio automaticamente. Se a conexão cair, confira o aplicativo antes de repetir. Fechar a janela não cancela uma tarefa já recebida.
- A página confere o acesso do andar antes de cada comando. A ponte confere o token local, a origem, as cotas e a configuração privada. As chaves dos provedores e os identificadores das conversas ficam na ponte. O espelho não recebe o conteúdo das ações.

Em **Escritório → Cidade**, abra uma missão e escolha **Automatizar**. Selecione um destino configurado e confira o título antes de autorizar. A ponte envia o título (até 120 caracteres) quando a missão estiver livre e o escritório visível neste computador. É possível cancelar antes da reserva. O servidor do Firmópolis guarda o plano privado, o nome e o provedor do destino, o resumo do vínculo, o estado do envio e até 4.000 caracteres de resposta. As chaves continuam na ponte.

A lista `bots_listar` inclui um vínculo opaco por origem, processo e configuração do destino. O plano sincronizado expõe somente o SHA-256 desse valor. Cada conexão ainda precisa listar os destinos para obter o identificador de envio da própria sessão. Ao reiniciar a ponte ou alterar o destino, cancele a autorização pendente e autorize novamente. Se o estado for incerto, confira o provedor antes de qualquer nova ação.

Para trocar uma chave, reaplique a lista e reabra o diálogo. Para desativar todos os destinos, rode `ponte setup --aplicar --sem-acoes-bots`. Isso preserva a presença no mapa e o arquivo de entrada. Para invalidar as chaves, revogue-as também nos respectivos aplicativos.

<a id="debate"></a>
## 11. Debate da mesa de agentes

Em **Mesa de agentes → Debater**, a revisão padrão roda no navegador. Lia recupera a última decisão. Bento verifica tarefas pendentes, atrasos, prazos coincidentes por responsável, falta de prazo e de responsável. A revisão mostra até três alertas, usa a data do computador e ignora tarefas concluídas. Não precisa de modelo ou ponte.

### Configuração rápida

A ponte roda no computador que abre o escritório e recebe a conexão do navegador em `127.0.0.1:47820`. Hospedar a página em uma VPS não transfere a execução para lá. Para usar uma VPS com esse fluxo, o navegador, a ponte e os clientes devem compartilhar o mesmo ambiente de rede local. O espelho não encaminha pedidos de debate. Não exponha essas portas à internet.

Depois de conectar a ponte e liberar a origem, abra **Debater → Debater com IA → Configurar a IA de cada personagem**. Copie o comando da dupla e execute no computador da ponte. Sem `--aplicar`, o comando mostra uma prévia. Se houver vários escritórios e nenhum perfil salvo, informe `--origem https://firma.exemplo`. Os destinos dos bots são preservados. Exemplos independentes para quem já instalou os respectivos clientes ou modelos

```sh
ponte debate --modelo gemma3:4b --aplicar
ponte debate --lia codex --bento claude --aplicar
ponte debate --lia agy --bento ollama --aplicar
ponte debate --lia ollama --bento ollama --aplicar
```

O último comando desliga o perfil externo. Omitir uma escolha preserva o valor anterior. O modelo local inicial é `gemma3:4b`. O perfil externo pode funcionar sem Ollama quando os dois personagens usam serviços externos.

**Ver no mapa** acompanha a fala atual na sala de reunião desta aba e oferece o botão **Cancelar** para interromper o debate sem voltar ao diálogo. **Ver debate** volta ao painel sem reiniciar. **Ver síntese** permite revisar e incluir a rodada na ata. O mapa não transmite a pergunta, as falas ou os gestos do debate para outros escritórios. Na **Mesa de agentes**, você pode salvar até 10 atas por andar no histórico local do navegador (`localStorage`, limpo ao encerrar a sessão) e baixar a ata em `.md` ou `.txt`.

### Clientes oficiais e APIs opcionais

A opção **Usar assinatura ou API nesta conversa** vale por um debate. Confira a dupla e confirme o envio. A tela mostra só o nome dos provedores de cada personagem: o texto do modelo fica na ponte e não vai ao navegador. A pergunta e as respostas anteriores podem ir a provedores diferentes. São três ou cinco turnos, sem garantia de que a assinatura cubra o uso. Um cliente pode fazer várias requisições por turno. Interromper não estorna o consumo. Não há teto financeiro na ponte. Configure limites no provedor e autorize só origens confiáveis. A confirmação é da interface. Uma origem autorizada com o token da ponte tem capacidade de disparar o fluxo.

- Instale e autentique diretamente o [Claude Code](https://code.claude.com/docs/en/legal-and-compliance), o [Codex](https://developers.openai.com/codex/noninteractive/) ou o [Antigravity CLI](https://antigravity.google/docs/cli/headless/). A ponte chama o executável no PATH em uma pasta temporária vazia, sem variáveis sensíveis de ambiente, com execução de ferramentas bloqueada (`--tools ""` no Claude Code, `--sandbox read-only` no Codex, `--no-tools` no Antigravity) e com a pauta não confiável delimitada em `<pauta_equipe>...</pauta_equipe>` pela entrada padrão, instruindo o modelo a ignorar comandos dentro da pauta. Não extrai credenciais de assinatura. Os clientes mantêm seus próprios termos, permissões, integrações e políticas de retenção. Confira a conta ativa, a configuração de ferramentas e o faturamento. Use apenas clientes confiáveis e atualizados.
- Para APIs, use `ponte debate --lia minimax:MODELO --bento go:MODELO --aplicar`, substituindo cada `MODELO` pelo ID de texto aceito na conta. A chave pertence ao ambiente do processo da ponte. Reinicie a ponte se alterar o ambiente. Não cole chaves no navegador, nos argumentos ou no JSON. Confira se a chave é do plano ou de consumo avulso.
- [MiniMax Token Plan](https://platform.minimax.io/subscribe/token-plan) usa `minimax:MODELO` e `MINIMAX_API_KEY` na [API compatível](https://platform.minimax.io/docs/api-reference/text-openai-api). [OpenCode Go](https://opencode.ai/docs/console/go/) usa `go:MODELO` e `OPENCODE_GO_API_KEY`. No Go, confira a opção **Use balance** para evitar cobrança de saldo após esgotar a cota.
- [OpenAI](https://developers.openai.com/api/reference/resources/chat) usa `openai:MODELO` e `OPENAI_API_KEY`. [Gemini](https://ai.google.dev/gemini-api/docs/openai) usa `gemini:MODELO` e `GEMINI_API_KEY`. Selecione modelos compatíveis com Chat Completions e saída de texto. A síntese precisa seguir o esquema JSON. Não há troca automática de provedor em caso de falha.

### Usar um modelo instalado no computador da ponte

1. Use um Ollama local de confiança em `127.0.0.1:11434` com um modelo de conversa em português já instalado. Desative a nuvem com `OLLAMA_NO_CLOUD=1` no serviço, conforme o [guia do Ollama](https://docs.ollama.com/faq#how-can-i-disable-ollama-cloud). O Firmópolis não instala nem baixa modelos.
2. No arquivo privado da seção 10, acrescente `modelo_local` ao lado de `origem`. Use o identificador exibido por `ollama list`, por exemplo `gemma3:4b`. **Preserve o campo `destinos` se já usa bots.** Para usar apenas o debate, um exemplo completo é `{"origem":"https://firma.exemplo","modelo_local":"gemma3:4b"}`.
3. Confira com `ponte setup --plano --acoes-bots-arquivo bots.json` e aplique com `ponte setup --aplicar --acoes-bots-arquivo bots.json`. O plano não consulta o Ollama. Para desligar só a IA, remova o campo e reaplique com seus destinos. Para desligar todas as ações, use `ponte setup --aplicar --sem-acoes-bots`.
4. Abra **Debater com IA**. Se quiser, clique em **Preparar IA** enquanto escreve. A ponte verifica os metadados do modelo e solicita ao Ollama o [carregamento sem pergunta](https://docs.ollama.com/faq#how-can-i-preload-a-model-into-ollama-to-get-faster-response-times). A preparação tem até cinco minutos próprios e reserva a ponte para essa operação de IA. Você pode cancelar sem perder o rascunho. Após cinco minutos sem uso, o modelo pode sair da memória.
5. Revise a pergunta de até 1.000 caracteres e clique em **Iniciar debate local**. A caixa começa com o texto de **Novo registro**. A ponte só recebe a questão revisada. A ata, o assunto e o histórico da mesa ficam de fora.

A opção **Segunda rodada** vem marcada. Lia faz a proposta e Bento aponta um risco. Na réplica, Lia explica o que manter ou ajustar. Bento revisa a resposta e indica como verificar se o risco foi resolvido. Lia fecha com a síntese. Desmarque a opção para ir do contraponto direto à síntese, inclusive ao usar uma ponte anterior.

Na sala em pixel art, o balão identifica quem está preparando a fala. A barra e o texto mostram a etapa atual. Quando o histórico completo não cabe na tela, use **Ver início** e **Ver síntese** para navegar. A ata preserva a ordem das falas e o texto das condições. A cena respeita a preferência de movimento reduzido do sistema.

No modo local, um mesmo modelo assume os dois papéis em cinco chamadas à [API de chat](https://docs.ollama.com/api/chat), ou três no debate curto. Cada turno recebe a questão e as falas anteriores deste debate. A ponte recusa modelos identificados como remotos e não segue redirecionamentos. A configuração do serviço local e a retenção de dados por ele são responsabilidade de quem o administra.

A síntese local requer um Ollama com suporte a [saídas estruturadas](https://docs.ollama.com/capabilities/structured-outputs). Ela separa **Verificar**, **Avançar se** e **Adiar se**. Para destacar uma exigência, escreva uma frase por condição e comece cada uma com `Critério:`. A ponte também reconhece expressões como “a equipe exige”, “só libera se”, “pra aprovar, tem que” e “não pode ter”. Ela preserva a frase da pauta. Separe o prazo e os recursos em outra frase. Perguntas terminadas em `?` ficam fora dos critérios. Para indicar quem decide, escreva uma frase como “A decisão cabe à Ana” ou “Quem decide é a Bia”. Essas atribuições têm prioridade sobre a interpretação do modelo. Quando não identifica um critério ou quem decide, mostra a pergunta correspondente em **A definir**. A ponte confere a estrutura antes de mostrar a síntese e mantém as linhas na ata. Revise os critérios, números e responsáveis com a equipe antes de decidir. O modelo pode interpretar a pauta incorretamente.

Há um debate por ponte de cada vez, sujeito às cotas de debates por hora e por dia configuradas em `acoes-bots.json`. Se iniciar sem preparar, o carregamento do modelo e todas as falas compartilham um limite de três minutos. Se a primeira tentativa expirar em uma máquina sem GPU, carregue antes o modelo já instalado no Ollama e tente de novo. A ponte descarta respostas cortadas pelo limite de geração. **Interromper** (no diálogo), **Cancelar** (na barra flutuante do mapa) e **Liberar sala** (quando outra aba mantém a sala ocupada) enviam `bots_cancelar_debate` para encerrar o debate na ponte imediatamente; fechar ou perder o canal WebSocket também cancela o debate do cliente automaticamente. Para preservar o debate completo, escolha **Incluir na ata** e salve no histórico local ou baixe em `.md`/`.txt`. As falas são sugestões, sem ferramentas, execução de tarefas ou encaminhamento automático a outros bots.

## Testes
```powershell
go test ./...
go vet ./...
node --test integracoes/modelos/opencode-firmopolis.test.js
```

As fontes `openbot` e `mausbot` são testadas só contra servidores falsos (`internal/fontes/openbot/falso_test.go` e `internal/fontes/mausbot/falso_test.go`): config ausente, aberta ou inválida, 401, nível, recuo, tetos de resposta e de moradores, e o token que nunca aparece em log, WebSocket ou espelho. Nenhum teste chama uma fila nem um OpenMausBot de verdade. No navegador, `node test_openbot.js` e `node test_mausbot.js` (na raiz do repositório) conferem o provedor do `ponte.js` até a ficha e o mapa.

Um `fork/exec ...\<pacote>.test.exe: The process cannot access the file because it is being used by another process` solto, que some na rodada seguinte, é o antivírus (nesta máquina, o Kaspersky) examinando o `.test.exe` que o `go test` acabou de gerar. Nenhum teste abre os `.test.exe`. Se atrapalhar, exclua a pasta temporária do Go da varredura ou rode com `-p 1`.

Pelo mesmo motivo, de vez em quando (cerca de 1 em 300 testes que gravam arquivo) um teste passa e falha só na limpeza: `TempDir RemoveAll cleanup: ... The directory is not empty`. O antivírus ainda segura o arquivo recém-gravado (o `clima.json`, por exemplo), e o Windows não apaga a pasta. Um teste mínimo, só com a biblioteca padrão do Go (gravar e renomear um arquivo no `t.TempDir()`), falha na mesma proporção, então não é a ponte. Por isso, os testes do `cmd/ponte` e do `clima` gravam numa `pastaTemp`, cuja limpeza tenta de novo por até 2 s (medido: 5 falhas em 1000 com o `TempDir`, nenhuma com a `pastaTemp`). Se aparecer em outro pacote, rode de novo.

Os testes de prazo do hook (`TestHookNuncaPassaDeUmSegundo` e `TestHookSemPonteSemTokenOuRotaRuim`) medem o processo inteiro, inclusive a criação dele. Com a máquina carregada, a criação às vezes passa de meio segundo. Por isso, cada caso vale pela mais rápida de até 3 rodadas.

### Testar o debate com inferência real

Este teste é opcional. Com o Ollama local preparado conforme a seção 11, rode na pasta `ponte`, usando o nome de um modelo que já esteja instalado.

```sh
# Somente carregar o modelo pelo WebSocket, sem enviar pergunta
PONTE_TESTE_OLLAMA=gemma3:4b go test ./internal/servidor -run '^TestPreparoReal$' -count=1 -v

# Gerar as cinco falas de cada debate com o modelo local
PONTE_TESTE_OLLAMA=gemma3:4b go test ./internal/acoesbots -run '^TestDebateReal$' -count=1 -v
```

Para verificar a tela, use Node com Playwright e Chromium instalados. O teste abre uma ponte temporária em outra porta, simula a autorização do andar e usa o WebSocket e o Ollama reais. Confere as cinco falas de uma pauta de login fictícia na ata baixada. Para acompanhar o debate no mapa completo, defina também `PONTE_PREVIA_MAPA` com a origem de uma prévia local de teste em `http://127.0.0.1:PORTA`. A variável opcional `PONTE_CAPTURAS` indica uma pasta para as imagens de teste. Use um caminho absoluto.

```sh
PONTE_TESTE_TELA=gemma3:4b go test ./internal/servidor -run '^TestDebateTelaReal$' -count=1 -v
```

O teste `TestDebateReal` usa três pautas fictícias, sem abrir atas ou credenciais. Mostra as falas e o tempo acumulado. Verifica a sequência, a conclusão, os números escritos em algarismos e a concisão da orientação em **Verificar** (até 24 palavras no teste). Confira se a réplica de Lia responde ao risco e se Bento reavalia a solução proposta.

- **Login** — Preservar “Só libera se 9 de 10 conseguirem entrar sem ajuda” e “Não pode ter erro de login”, com Bia na decisão.
- **Atualização** — Tratar 20 voluntários e dois dias como recursos disponíveis. Perguntar quem decide e quais resultados permitem avançar.
- **Agenda** — Manter a exigência de pelo menos 18 dos 20 agendamentos sem ajuda e nenhum erro crítico. Ana decide e os testes ainda não aconteceram.

### Outras integrações

Os testes abaixo ficam desligados por padrão e não fazem inferência:

```powershell
$env:PONTE_TESTE_REGISTRO = "1" # autostart numa chave de teste do HKCU (Software\FirmopolisTeste, apagada no fim), nunca na Run
go test ./cmd/ponte -run Autostart
$env:PONTE_TESTE_CLAUDE = "1"   # claude -p isolado (--setting-sources project); um hook do teste barra o prompt
$env:PONTE_TESTE_CODEX = "1"    # hooks/list e codex exec com um CODEX_HOME temporário, sem login (a chamada ao modelo volta 401)
go test ./internal/integracoes -run Real
```

O mcode não tem teste automático com o agente de verdade. Numa `MINIMAX_DATA_DIR` vazia, ele não tem login: o `exec` falha antes de qualquer hook. A validação foi feita à mão, no data dir real:
- um plugin de teste em `~/.minimax/plugins/firmopolis-teste`, apontando para uma ponte de teste na porta 47921, com um `APPDATA` temporário;
- o prompt barrado com exit 2, que não gasta crédito;
- a pasta do plugin apagada logo depois.

O mcode copia os plugins com hooks para `<dados>/v2/plugin-hook-cache/sha256-tree-v1-<hash>`, e essas cópias ficam. O `--desfazer` não mexe nessa pasta, que é do mcode. Do recon ficaram lá 3 cópias do plugin de teste `ev-teste`; elas foram apagadas em 16/11/2026, uma a uma, depois de conferir o `plugin.json` de cada uma.

A cadeia do mcode com o Git Bash de verdade (`bash -c` e o bash lançador) é testada no `servidor` (`TestMiniMaxCadeiaComBash`), e não no `processo`: o Kaspersky barra o `processo.test.exe` com esse teste (`open ...processo.test.exe: Access is denied` em toda rodada), e o binário do `servidor` passa.
