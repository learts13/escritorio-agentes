# Relatório de compliance · Firmópolis na Google Play

Auditoria antes do envio, em 28/11/2026, com a skill app-store-compliance (rule pack v2.5.3, fontes conferidas entre
13/07/2026 e 26/11/2026). Conta do Play Console: **organização com D-U-N-S**, então o teste fechado com 12 testadores
por 14 dias **não se aplica** (só vale para conta pessoal criada depois de 13/11/2023).

## 1. Varredura automática (o código)

`bash /home/dm/ferramentas/app-store-compliance/agent-os/hooks/app-store-compliance-guard.sh android/`

```
Platforms. iOS=0 Android=1 Web=0
  [MEDIUM]   GOOGLE-12-TESTER-RULE  Verify the closed testing requirement
Summary. critical=0 high=0 medium=1
CLEAR. 0 critical risks in the code scan.
```

O único aviso (12 testadores) não se aplica a conta de organização. Um HIGH da primeira passada (política de privacidade
sem referência no projeto) foi resolvido: a URL está em `res/values/strings.xml` e o app leva a ela em Personalizar → Acesso.

## 2. O que está ok

| Item | Situação | Onde |
|---|---|---|
| Target API | `targetSdk 36` (Android 16), o piso da Play para apps novos desde 31/08/2026 | `app/build.gradle.kts` |
| Formato | `.aab` assinado com a chave de upload (pronto para o App Signing da Play) | `app/build/outputs/bundle/release/` |
| Permissões | `INTERNET` (normal, sem pedido; explícita para o fallback WebView) e `POST_NOTIFICATIONS` (Android 13+), pedida no contexto (quando a pessoa liga os avisos) | `AndroidManifest.xml` |
| Sem SDK de terceiros | nenhum SDK de análise, anúncio ou rastreamento; o app é o site no Chrome | `app/build.gradle.kts` |
| Funcionalidade mínima (4.2 da Apple / spam e funcionalidade da Play) | TWA de um PWA completo (mapa ao vivo, conversas, reuniões, avisos), não um site raso embrulhado | — |
| Digital Asset Links | `/.well-known/assetlinks.json` por config, com as duas impressões | `escritorio.py`, `ESCRITORIO_ANDROID_SHA256` |
| Política de privacidade | pública, pt-BR e en, coerente com o que o servidor guarda | `/privacidade` |
| Exclusão de conta | **dentro do app** (Personalizar → Acesso → Excluir a sua conta) e **pela web** (`/excluir-conta`, com e-mail) | `POST /api/conta/excluir` |
| Data Safety | rascunho conferido contra o código | `loja/data-safety.md` |
| Backup | `allowBackup=false` e regras de extração vazias (o app não guarda dado) | `AndroidManifest.xml`, `res/xml/extracao.xml` |
| Sem Chrome | fallback para outro navegador TWA e, sem nenhum, a WebView | `FALLBACK_STRATEGY=webview` |
| Ficha | título ≤ 30, curta ≤ 80, completa ≤ 4000, sem promessa que o app não cumpre, sem selo nem preço | `loja/pt-BR`, `loja/en-US` |

## 3. Pendências antes de enviar (do Helbert)

| # | Severidade | O quê | Por quê |
|---|---|---|---|
| 1 | **Bloqueia** | Deploy do servidor desta branch (rotas `/privacidade`, `/excluir-conta`, `/api/conta/excluir`, assetlinks) e a variável `ESCRITORIO_ANDROID_SHA256` com **as duas** impressões | Sem isso, a ficha aponta para páginas que não existem, o revisor não acha a exclusão de conta e o app abre com barra de endereço (reprovação por "webview/spam" é comum) |
| 2 | **Bloqueia** | Conta de revisão: crie um membro de teste na produção (convite) com dados de exemplo e informe usuário e senha em "Acesso ao app" | Todas as funções exigem login; sem conta, a Play reprova por "app não acessível" |
| 3 | Alta | Arte do Time Criativo: ícone 512 e gráfico 1024x500 (`loja/briefing-arte.md`) | Obrigatórios na ficha |
| 4 | Alta | Confirmar com quem opera a VPS por quanto tempo o proxy guarda IP e se há cópia de segurança dos dados | A política diz "para proteger o serviço"; se houver backup longo, a página de exclusão precisa citar o prazo |
| 5 | Média | Declaração de trader (UE/Reino Unido) no Play Console, prazo 01/02/2027 | Exigência de lei europeia para quem distribui na UE; dá para restringir os países ao Brasil e evitar |
| 6 | Média | Verificação de desenvolvedor Android (rollout global em 01/01/2027) | A conta de organização com D-U-N-S já cobre a maior parte; confira o status no Console |
| 7 | Alta | Capturas de celular do app em uso (o emulador da VM não rendeu) e o teste de ponta a ponta no aparelho: login, navegação, voltar do Android e um aviso chegando (passo 4) | `loja/capturas.md` |

## 4. Passo a passo no Play Console

1. **Criar o app**: Play Console → Criar app. Nome **Firmópolis**; idioma padrão **Português (Brasil)**; **App**;
   **Gratuito**; aceite as declarações (políticas do desenvolvedor e leis de exportação dos EUA).
2. **Assinatura (App Signing)**: Testar e lançar → Configuração → Integridade do app → Assinatura de apps. Deixe a Play
   gerar e guardar a chave de assinatura (padrão). A chave de upload é a de `~/.config/firmopolis-android/upload.jks`
   (impressão `70:18:40:09:...:44:CC`). Copie o **SHA-256 do "Certificado da chave de assinatura do app"**.
3. **Assetlinks**: no servidor, `ESCRITORIO_ANDROID_SHA256=<upload>,<Play>` e reinicie (veja `android/README.md`).
   Confira com `curl https://escritorio.devmaniacs.com.br/.well-known/assetlinks.json`.
4. **Subir o .aab**: Testar e lançar → Teste interno → Criar versão → enviar `app-release.aab` (versionCode 1,
   1.0.0). Notas da versão: "Primeira versão do Firmópolis no Android." Instale pelo link do teste interno e confira a
   tela cheia (sem barra de endereço) e um aviso chegando. Depois, promova para **Produção**.
5. **Ficha principal da loja** (Crescer → Presença na loja → Ficha principal): título, descrição curta e completa de
   `loja/pt-BR/`; acrescente a tradução **inglês (Estados Unidos)** com `loja/en-US/`. Ícone 512, gráfico 1024x500 e
   de 2 a 8 capturas de celular (`loja/capturas.md`). E-mail de contato: contato@devmaniacs.com.br. Site:
   https://escritorio.devmaniacs.com.br.
6. **Conteúdo do app** (Política → Conteúdo do app), um por um:
   - Política de privacidade: `https://escritorio.devmaniacs.com.br/privacidade`
   - Acesso ao app: "Todas ou algumas funções são restritas" → usuário e senha da conta de revisão, com a instrução
     "Entre com o usuário e a senha; o escritório abre com os agentes de exemplo".
   - Anúncios: **Não**.
   - Classificação de conteúdo: questionário IARC com as respostas de `loja/classificacao-e-categoria.md`.
   - Público-alvo: **18+**; não é direcionado a crianças.
   - Segurança dos dados: preencha com `loja/data-safety.md`.
   - Exclusão de conta: URL `https://escritorio.devmaniacs.com.br/excluir-conta`.
   - Apps de notícias, saúde, governamentais, financeiros: **Não**.
7. **Categoria e contato** (Presença na loja → Configurações da loja): Produtividade; e-mail e site.
8. **Preço e países**: Monetizar → Produtos → Preço do app: **Gratuito**. Testar e lançar → Produção → Países e
   regiões: **Brasil** (sugestão para começar; incluir UE/Reino Unido exige a declaração de trader, item 5).
9. **Enviar para revisão**: Visão geral da publicação → Enviar alterações para revisão. A primeira revisão de um app
   novo costuma levar de alguns dias a uma semana.

## 5. Veredito

**Código: liberado para envio** (0 crítico, 0 alto). **Envio: bloqueado até as pendências 1 e 2** (deploy com a
variável e a conta de revisão), que são do Helbert e estão fora do escopo deste pacote.
