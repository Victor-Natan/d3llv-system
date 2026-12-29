# D3llv

Site da D3llv feito com Angular standalone. A API de pedidos roda como Cloudflare Pages Function; não há API da Vercel neste projeto.

## Desenvolvimento

Requer Node.js LTS e npm.

```bash
npm install
npm start
```

Para executar as Pages Functions localmente:

1. Crie um bucket **private** no Neon Object Storage e uma credencial com escopo `storage:write`.
2. Aplique [`migrations/0001_create_pedido_tables.sql`](./migrations/0001_create_pedido_tables.sql) no Neon SQL Editor.
3. Copie `.dev.vars.example` para `.dev.vars` e preencha as credenciais locais. `.dev.vars` é ignorado pelo Git.
4. Execute:

```bash
npm run dev:pages
```

O comando compila o Angular e inicia `wrangler pages dev`, incluindo `POST /api/pedidos`. Sem as variáveis de Neon, storage ou rate limit, a função retorna `503` e não confirma o pedido. As variáveis do Resend podem faltar ou falhar: nesse caso o pedido permanece salvo e a notificação é registrada como falha.

## API de pedidos

`functions/api/pedidos.ts` implementa `POST /api/pedidos`. A função aceita o `multipart/form-data` do formulário, valida novamente campos e consentimento, exige prazo futuro no fuso de São Paulo e verifica quantidade, tamanho, MIME e assinatura dos arquivos JPG/PNG/WEBP.

As imagens são enviadas pelo servidor ao bucket privado do Neon usando o cliente S3 compatível. O servidor verifica os bytes antes de armazenar e nunca entrega credenciais ao navegador. As chaves dos objetos e os dados do pedido são gravados no Neon em uma transação. O status inicial é `Novo`. O envio direto pelo servidor foi escolhido para inspecionar o conteúdo real das imagens antes do upload, em vez de confiar apenas em URLs pré-assinadas e metadados do navegador.

Há honeypot e limite de 5 tentativas por IP por hora. O limitador armazena somente HMAC do IP, com limpeza de registros antigos. O aviso é enviado via Resend aos dois sócios. Falha no Resend é registrada, mas não desfaz o pedido nem altera a resposta `201` depois que a gravação termina. Em qualquer falha anterior à gravação, a API não responde com sucesso e tenta remover os objetos enviados.

Configure estas variáveis como **secrets/vars do servidor Cloudflare Pages**:

**Secrets**

- `DATABASE_URL`
- `NEON_STORAGE_ACCESS_KEY_ID`
- `NEON_STORAGE_SECRET_ACCESS_KEY`
- `RESEND_API_KEY`
- `RATE_LIMIT_HMAC_SECRET` — segredo aleatório forte para pseudonimizar IPs no rate limit

**Variables**

- `NEON_STORAGE_ENDPOINT`
- `NEON_STORAGE_REGION`
- `NEON_STORAGE_BUCKET`
- `RESEND_FROM_EMAIL` — endereço em um domínio verificado no Resend
- `RESEND_TO_EMAILS` — opcional, e-mails separados por vírgula; sem essa variável, os avisos vão aos dois destinatários de produção

Para cadastrar pelo terminal, faça `npx wrangler login`, confirme o projeto com `npx wrangler pages project list` e copie `.dev.vars.example` para `.env.production` (por exemplo, no PowerShell: `Copy-Item .dev.vars.example .env.production`). Substitua todos os valores de exemplo por valores reais antes de enviar; para o teste do Resend, use `RESEND_FROM_EMAIL=onboarding@resend.dev` e adicione `RESEND_TO_EMAILS` com somente o e-mail dono da conta. Não rode o bulk com placeholders ou campos ainda não preenchidos. Confira antes que o arquivo é ignorado (`git check-ignore -v .env.production`) e então execute:

```bash
npx wrangler pages secret bulk .env.production --project-name NOME_DO_PROJETO
```

O comando `secret bulk` cadastra todas as entradas como **Secrets**, inclusive endpoint, região, bucket e remetente que poderiam ser Variables. Isso é seguro, embora esses valores não secretos também fiquem ocultos no painel. `.env.production` e `.dev.vars*` são ignorados pelo Git; mantenha valores reais fora de arquivos versionados. Depois de alterar os bindings/secrets, faça um novo deploy no Pages para testar a nova configuração. A URL de preview/produção da Vercel não executará essa Function.

Para testar antes de verificar um domínio, use `onboarding@resend.dev` em `RESEND_FROM_EMAIL` e configure `RESEND_TO_EMAILS` somente com o e-mail dono da conta Resend. O rate limit apaga registros com mais de 24 horas no início de cada tentativa; sem novas tentativas, a limpeza só ocorre quando chegar a próxima solicitação.

Após verificar o domínio, troque `RESEND_FROM_EMAIL` por um remetente desse domínio e remova `RESEND_TO_EMAILS`; assim a API volta a enviar aos dois destinatários de produção.

### Homologação antes do login

1. Crie o banco e um bucket privado no Neon; aplique a migration acima e gere uma credencial de storage com permissão de escrita.
2. Cadastre as variáveis/secrets no projeto Cloudflare Pages, sem copiá-los para o código ou para o chat.
3. Verifique no Resend o domínio usado em `RESEND_FROM_EMAIL`.
4. Faça o deploy de homologação e, pelo celular, envie um pedido com cinco fotos próximas de 5 MB cada.
5. Confirme no Neon o pedido com status `Novo`, as cinco referências; no bucket privado, os cinco objetos; e o aviso recebido nos dois endereços configurados.
6. Confira nos logs/métricas do Cloudflare o tempo de CPU e eventuais erros 1102. O build e os testes locais não reproduzem o limite de CPU do plano Cloudflare.

Se ocorrer 1102 no plano gratuito, teste primeiro no Workers Paid. A alternativa de URLs pré-assinadas exige um fluxo de upload e finalização separado, incluindo validação dos objetos já enviados antes de marcar o pedido como salvo.

## Verificação e deploy

```bash
npm test -- --watch=false
npm run test:server
npm run typecheck:server
npm run build
npm run deploy:pages
```

## Rotas e etapas seguintes

- `/` — apresentação da D3llv.
- `/portfolio` — ideias de projeto com ilustrações conceituais; substituir pelas fotos reais.
- `/contatos` — informações e acesso ao formulário; incluir os canais públicos quando definidos.
- `/pedido` — formulário com validação e confirmação apenas após resposta `201` válida da API.

Login real, painel administrativo, gestão de pedidos, edição do conteúdo, estoque e custos continuam sendo etapas futuras. O painel permanece bloqueado até a autenticação ser implementada, e as operações administrativas também precisarão validar a sessão no servidor.
