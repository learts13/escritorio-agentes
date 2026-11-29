# Firmópolis para Android (TWA)

O app da Play Store é uma **Trusted Web Activity**: o próprio site `https://escritorio.devmaniacs.com.br` aberto pelo
Chrome em tela cheia, sem barra de endereço, com os avisos do Web Push que o site já tem (`/api/push/*`) entregues como
notificações do app (delegação de notificações). Não há app nativo paralelo: toda mudança no site chega ao app sem
publicar versão nova.

| | |
|---|---|
| Pacote | `br.com.devmaniacs.firmopolis` |
| Versão | `versionCode 3`, `versionName 1.1.0` (em `app/build.gradle.kts`; suba o `versionCode` a cada envio) |
| SDK | `minSdk 24` (Android 7), `targetSdk 36` e `compileSdk 36` (Android 16, o exigido pela Play desde 31/08/2026) |
| Biblioteca | `com.google.androidbrowserhelper:androidbrowserhelper:2.8.0` (o template oficial do Bubblewrap) |
| Permissão | `POST_NOTIFICATIONS` (Android 13+), pedida só quando o site pede para ligar os avisos |
| Sem Chrome | outro navegador com TWA; sem nenhum, a WebView do sistema (`FALLBACK_STRATEGY=webview`; ali o push não funciona) |
| Ícone | adaptativo no Android 8 ou mais novo, com versão monocromática para temas compatíveis |
| Abertura | bichinhos, terminalzinhos, tucaninhos e humaninhos sobre o fundo `#0F0F0E` |

## Compilar

Precisa do JDK 17+ e do Android SDK (`ANDROID_HOME`, ou `sdk.dir` no `local.properties`, que fica fora do Git).

```bash
cd android
./gradlew bundleRelease     # app/build/outputs/bundle/release/app-release.aab  -> o que vai para a Play
./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk    -> instalar à mão, apontando para a produção
./gradlew assembleQa        # app/build/outputs/apk/qa/app-qa.apk              -> o teste local (veja abaixo)
```

## A chave de upload (nunca no Git)

Fica em `~/.config/firmopolis-android/` (pasta 0700, arquivos 0600): `upload.jks` (PKCS12, RSA 4096, alias `upload`,
validade de 10.000 dias), `senha-upload.txt` e `assinatura.properties` (`storeFile`, `storePassword`, `keyAlias`,
`keyPassword`), que o Gradle lê. Outro caminho: `FIRMOPOLIS_ASSINATURA=/caminho/assinatura.properties`. Sem o
arquivo, o release sai sem assinatura. **Faça cópia da pasta num cofre**: perder a chave de upload obriga a pedir a
troca no Play Console.

A impressão SHA-256 pública da chave de upload:

```
70:18:40:09:8E:67:0A:CF:01:E5:C1:3A:2B:30:1D:A6:D4:5A:85:0F:D7:FB:9F:A2:0D:B2:E0:9E:2F:B6:44:CC
```

Para conferir: `keytool -list -v -keystore ~/.config/firmopolis-android/upload.jks -storepass:file ~/.config/firmopolis-android/senha-upload.txt | grep SHA256`.

## Digital Asset Links (tela cheia sem barra de endereço)

O Chrome só abre em tela cheia se o site confirmar o app. O servidor responde o
`/.well-known/assetlinks.json` com as impressões da variável **`ESCRITORIO_ANDROID_SHA256`** (separadas por vírgula,
no formato do keytool). Sem ela, a rota dá 404 e o app abre com a barra de endereço. Na Play, o app instalado é
assinado pela **chave de assinatura da Play** (App Signing), e não pela de upload: ponha as duas.

```bash
# /etc/escritorio.env (ou o environment do docker-compose.yml), depois: sudo systemctl restart escritorio
ESCRITORIO_ANDROID_SHA256=70:18:40:09:8E:67:0A:CF:01:E5:C1:3A:2B:30:1D:A6:D4:5A:85:0F:D7:FB:9F:A2:0D:B2:E0:9E:2F:B6:44:CC,<SHA-256 do Play Console>
```

A impressão da Play fica em Play Console → o app → Testar e lançar → Configuração → Integridade do app → Assinatura
de apps → "Certificado da chave de assinatura do app" → SHA-256. Trocar ou acrescentar impressão é só mudar a variável
e reiniciar o serviço: o app não precisa de build novo. `ESCRITORIO_ANDROID_PACOTE` muda o pacote (padrão
`br.com.devmaniacs.firmopolis`).

### Verificar em produção

```bash
curl -s https://escritorio.devmaniacs.com.br/.well-known/assetlinks.json      # as duas impressões, Content-Type application/json
curl -s "https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://escritorio.devmaniacs.com.br&relation=delegate_permission/common.handle_all_urls"
```

No celular, com o app da Play instalado: abrir o app e ver que **não há barra de endereço** no topo. Se aparecer a
barra, a impressão da Play não está na variável (ou o serviço não foi reiniciado). Com o aparelho no USB:
`adb shell pm get-app-links br.com.devmaniacs.firmopolis` mostra `escritorio.devmaniacs.com.br: verified`.

## Testar no emulador sem tocar na produção (build `qa`)

O build `qa` é o release com o endereço trocado por `FIRMOPOLIS_QA_URL` (padrão `http://127.0.0.1:7407`). O Chrome só
abre em tela cheia uma origem **https** verificada pelo Google, então `http://127.0.0.1` (com `adb reverse`) serve para
testar login e navegação, mas sempre com a barra de endereço; a flag
`--disable-digital-asset-link-verification-for-url` não resolve para http. Para testar a verificação de verdade:

```bash
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:7407      # dá um https://<nome>.trycloudflare.com temporário
# servidor local com ESCRITORIO_BASE=<o https do túnel> e ESCRITORIO_ANDROID_SHA256=<impressão de upload>
FIRMOPOLIS_QA_URL=https://<nome>.trycloudflare.com ./gradlew assembleQa
adb install -r app/build/outputs/apk/qa/app-qa.apk
adb shell pm get-app-links br.com.devmaniacs.firmopolis               # <nome>.trycloudflare.com: verified
```

Com https o servidor exige porta abaixo de 1024; no teste, rode o `escritorio.py` por um invólucro que pule só essa
checagem (`erro_rede`). Encerre o túnel ao terminar.

## Ficha da loja

`loja/`: título, descrições (pt-BR e en-US), categoria e classificação, o rascunho do Data Safety, a lista das
capturas e o briefing da arte (ícone 512 e gráfico 1024x500) para o Time Criativo. Política de privacidade:
`https://escritorio.devmaniacs.com.br/privacidade`. Exclusão de conta: `https://escritorio.devmaniacs.com.br/excluir-conta`
(e dentro do app, em Personalizar → Acesso).
