# Data Safety (Segurança dos dados) · rascunho para o Play Console

Rascunho conferido contra o código em 28/11/2026 (acesso.py, conversas_equipe.py, anexos.py, avisos.py, presenca.py,
escritorio.py). O app Android não tem SDK de terceiros: é o site aberto pelo Chrome (TWA), então tudo o que é coletado
é coletado pelo servidor escritorio.devmaniacs.com.br. Se o servidor passar a guardar algo novo, refaça este formulário.

## Visão geral (primeira tela do formulário)

| Pergunta | Resposta |
|---|---|
| O app coleta ou compartilha algum dos tipos de dados do usuário exigidos? | **Sim** |
| Todos os dados coletados são criptografados em trânsito? | **Sim** (só HTTPS em produção) |
| Você oferece uma forma de os usuários pedirem a exclusão dos dados? | **Sim**: no app (Personalizar → Acesso → Excluir a sua conta) e em https://escritorio.devmaniacs.com.br/excluir-conta |
| Contas: o app permite criar conta? | **Sim**, por convite (usuário e senha). URL de exclusão: https://escritorio.devmaniacs.com.br/excluir-conta |

## Tipos de dados

Nenhum dado é **compartilhado** com terceiros. Os serviços de push (Google FCM) e o agentes.chat atuam como prestadores de
serviço/origem dos dados, que a Play não conta como compartilhamento. Nenhum dado é usado para publicidade, análise,
personalização de anúncios ou venda.

| Categoria da Play | Tipo | Coletado | Compartilhado | Processado só de forma efêmera | Obrigatório ou opcional | Finalidades |
|---|---|---|---|---|---|---|
| Informações pessoais | **Nome** (nome de exibição) | Sim | Não | Não | Obrigatório | Funcionalidade do app; Gerenciamento da conta |
| Informações pessoais | **IDs do usuário** (usuário de login) | Sim | Não | Não | Obrigatório | Funcionalidade do app; Gerenciamento da conta; Segurança, conformidade e prevenção a fraudes |
| Mensagens | **Outras mensagens no app** (canais, DMs, mural) | Sim | Não | Não | Opcional (só se a pessoa escrever) | Funcionalidade do app |
| Fotos e vídeos | **Fotos** (imagens anexadas: PNG, JPEG, WEBP, GIF) | Sim | Não | Não | Opcional | Funcionalidade do app |
| Arquivos e documentos | **Arquivos e documentos** (PDF, TXT, CSV anexados) | Sim | Não | Não | Opcional | Funcionalidade do app |
| Atividade no app | **Outro conteúdo gerado pelo usuário** (reações, status, reuniões marcadas, boneco escolhido) | Sim | Não | Não | Opcional | Funcionalidade do app |
| Atividade no app | **Outras ações** (presença: sala e andar no mapa) | Sim | Não | **Sim** (só na memória, some em minutos) | Opcional ("Aparecer no escritório") | Funcionalidade do app |
| IDs do dispositivo ou outros IDs | **IDs do dispositivo ou outros IDs** (endereço de assinatura do Web Push) | Sim | Não | Não | Opcional (só com os avisos ligados) | Funcionalidade do app |

### O que **não** declarar (não é coletado)

- Localização (precisa ou aproximada): o clima usa a cidade escolhida pelo admin, não a do aparelho.
- E-mail, telefone, endereço, informações financeiras, saúde, contatos, agenda do aparelho, histórico de navegação,
  áudio, registros de falha e diagnóstico, identificador de publicidade.
- Senha: não é um tipo de dado da Play; fica só o resumo scrypt no servidor.

### Atenção

- O endereço IP pode aparecer nos registros do proxy HTTPS da produção (segurança). A Play não tem tipo próprio para IP;
  se o proxy guardar IP por mais tempo que o necessário para segurança, confirme com quem opera a VPS e reveja.
- A administração da empresa pode ler as conversas diretas; cada leitura fica registrada (quem leu, o par, quando e
  quantas mensagens, nunca o texto) por até 365 dias, com o usuário, mesmo depois da exclusão da conta. Está em
  `/privacidade` e `/excluir-conta`.
- A sala de visitas (sem conta) não grava mensagens: não entra no formulário.
- A exclusão da conta apaga login, perfil, sessões, presença e avisos na hora. As mensagens e anexos que a pessoa mandou
  (canais, mural e conversas diretas) ficam sem o nome dela, para os outros, até o prazo de guarda da empresa (até 365
  dias), como dizem `/privacidade` e `/excluir-conta`. Na Play, a exclusão segue "Sim", com essa retenção descrita.
