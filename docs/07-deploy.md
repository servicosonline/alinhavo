# 07 · Deploy: Supabase, GitHub e Vercel

Ordem: Supabase → banco local ligado → GitHub → Vercel → ajustes finais. Leva uns 30 minutos.

Nunca cole a **service_role key** em lugar nenhum do app nem do GitHub. O app usa só a chave **publicável**.

---

## 1. Criar o projeto no Supabase

1. Entre em [supabase.com](https://supabase.com) → **New project**.
2. Nome: `alinhavo`. Região: **South America (São Paulo)**.
3. Crie uma senha forte para o banco e **guarde num gerenciador de senhas** (vai para o GitHub depois).
4. Quando o projeto estiver pronto, anote:
   - **Project ref**: o código em *Project Settings → General* (ex.: `abcdefghijklmnop`).
   - **Project URL** e **Publishable key** (`sb_publishable_…`): em *Project Settings → API Keys*.

### Login no app
Em *Authentication → URL Configuration*:
- **Site URL**: `http://localhost:3000` por enquanto (troque pela URL da Vercel no passo 5).
- **Redirect URLs**: adicione `http://localhost:3000/auth/callback`.

### Login com senha
O app entra com e-mail e senha (o link mágico fica como opção). Para criar conta sem receber e-mail nenhum, em *Authentication → Sign In / Providers → Email* desligue **Confirm email**. Se ficar ligado, o cadastro manda um link de confirmação uma vez; depois disso, entra-se só com a senha.

> **Em produção, Confirm email está ligado** (conferido em 30/12/2026).
>
> Com **Confirm email** desligado, o e-mail da conta não é verificado: qualquer pessoa pode criar conta com um endereço que não é dela. O que protege a organização é a RLS e, no convite, o link secreto (token) que só o dono copia e envia. Antes de abrir para usuários de verdade, religue a confirmação, ou faça o convite exigir e-mail confirmado (migração em `accept_invite`).

> **E-mails do login (desde 30/12/2026):** saem pelo SMTP da Hostinger (`smtp.hostinger.com`, porta 465, usuário `contato@sartelia.com`, remetente `Sartelia <nao-responda@sartelia.com>`, que é um apelido da mesma caixa), em *Authentication → Emails → SMTP Settings*. Trocou a senha da caixa, troque lá também. Os 6 modelos em português ficam em `supabase/templates/` (o assunto é a primeira linha) e são colados à mão em *Emails → Templates*: mudou o arquivo, cole de novo. Os personagens dos e-mails são PNG em `apps/web/public/emails` (gerados por `node marca/emails/gerar.mjs`) e abrem de `https://sartelia.com/emails/…`: imagem nova vai ao ar antes de colar o modelo, senão o e-mail sai com ela quebrada. O limite começa em 30 e-mails por hora (*Rate Limits*).

### Entrar com o Google (opcional)

O botão "Continuar com o Google" só aparece com `GOOGLE_LOGIN=1` na Vercel. **Ligue a variável por último**: com o provedor desligado no Supabase, a pessoa cai numa página de erro fora do app. **Confirm email** precisa estar ligado antes: o Supabase junta na mesma conta o Google e a senha que têm o mesmo e-mail.

1. No [Google Cloud](https://console.cloud.google.com), crie um projeto `Sartelia` e abra **Google Auth Platform**. Em *Branding*, o nome do app e o e-mail de suporte; em *Audience*, **External**; em *Data Access*, só `openid`, `userinfo.email` e `userinfo.profile` (com outros, o Google pode exigir verificação).
2. Em *Clients → Create client*, tipo **Web application**. Em *Authorized JavaScript origins*, `https://sartelia.com`. Em *Authorized redirect URIs*, o **Callback URL que o Supabase mostra** na tela do passo 3 (é o endereço do Supabase, não o do app).
3. No Supabase, *Authentication → Sign In / Providers → Google*: ligue e cole o Client ID e o Client Secret. O segredo fica só ali: nunca no git nem na Vercel.
4. No Google, em *Audience*, clique em **Publish app**. Em teste, só entram os e-mails cadastrados à mão.
5. Na Vercel, `GOOGLE_LOGIN` = `1` em Production, e publique de novo. Teste com uma conta que já existe (entra na mesma conta) e com um e-mail novo.

Sem a **verificação da marca** no Google, a tela dele mostra o endereço `….supabase.co` no lugar do nome Sartelia. Ela pede página inicial e política de privacidade publicadas em sartelia.com.

### Termos de uso e política de privacidade

As páginas `/termos` e `/privacidade`, os links do rodapé e o aceite no painel estão no ar desde 31/12/2026 (versão `2026-12-31`). Para publicar uma versão nova:

1. Em `apps/web/src/content/legal-text.ts`, ponha os dois textos em Markdown simples (títulos `##`, listas `- `, tabelas, **negrito** e links), sem o título da página. O teste `legal.test.ts` recusa marca de rascunho e lacuna entre colchetes.
2. Em `legal-version.ts`, ponha o dia em que passam a valer (`"AAAA-MM-DD"`).
3. Confira no computador e abra um PR. O repositório é público: o texto fica à vista desde o envio, então rascunho nunca entra.
4. Com o PR na `main`, todo mundo, também quem já tem conta, aceita no próximo acesso ao painel. O registro fica em `legal_acceptances`.

Mudou algo importante no texto, troque também a versão: o aceite é pedido de novo.

## 2. Ligar o projeto local ao Supabase

No terminal, na pasta do projeto:

```bash
npx supabase login
```

```bash
npm run db:link -- --project-ref SEU_PROJECT_REF
```

```bash
npm run db:push
```

```bash
npm run db:types
```

O `db:push` aplica as migrações. O `db:types` gera os tipos do banco no lugar do arquivo provisório. Depois copie `apps/web/.env.example` para `apps/web/.env.local`, preencha a URL e a chave publicável e rode:

```bash
npm run check
```

```bash
npm run dev
```

Teste em http://localhost:3000/entrar.

## 3. Publicar no GitHub

1. Em [github.com/new](https://github.com/new): nome `alinhavo`, **Private**, sem README, sem .gitignore.
2. No terminal (troque `SEU_USUARIO`):

```bash
git remote add origin https://github.com/SEU_USUARIO/alinhavo.git
```

```bash
git push -u origin main
```

3. Em *Settings → Environments*, crie o ambiente **production**. Ele protege a aplicação de migrações.
4. Em *Settings → Secrets and variables → Actions*:
   - aba **Variables**: `SUPABASE_PROJECT_ID` = o project ref;
   - aba **Secrets**: `SUPABASE_ACCESS_TOKEN` (crie em supabase.com → *Account → Access Tokens*) e `SUPABASE_DB_PASSWORD`.

A partir daí:
- **CI** (`ci.yml`) roda lint, tipos, testes e build em todo push e PR.
- **Migrações do Supabase** (`supabase-migrations.yml`) aplica migrações novas quando elas chegam na `main`, depois de passar nos testes de RLS.

## 4. Publicar na Vercel

1. Em [vercel.com/new](https://vercel.com/new), importe o repositório `alinhavo`.
2. **Root Directory**: `apps/web`. Framework: Next.js (detectado). Deixe os comandos padrão.
3. **Environment Variables**:

| Nome | Valor | Ambientes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Production, Preview, Development |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key | Production, Preview, Development |
| `NEXT_PUBLIC_SITE_URL` | `https://SEU-APP.vercel.app` | só Production |
| `ANTHROPIC_API_KEY` | Chave da API da Anthropic (textos do produto por IA; opcional) | Production (e Preview, se quiser testar a IA nas prévias) |
| `ANTHROPIC_BASE_URL` | Endereço do gateway de IA compatível com a API da Anthropic (opcional; sem ele, a chamada vai direto à Anthropic) | Production |
| `ANTHROPIC_AUTH_TOKEN` | Token do gateway (vai como `Authorization: Bearer`), quando o gateway pede token em vez de chave | Production |
| `OPENAI_TEXT_MODEL` | Modelo da OpenAI que escreve os textos do produto quando o Claude ou o gateway falha (usa a `OPENAI_API_KEY`; sem ele, não há reserva). O moodboard não precisa dele (usa `gpt-6.1-terra`; este valor, se existir, troca o modelo). Recusa do Claude não vai para a reserva | Production |
| `OPENAI_API_KEY` | Chave da API da OpenAI (fotos de catálogo e moodboard da coleção por IA; opcional). A OpenAI pode exigir a **verificação da organização** (em platform.openai.com → Settings → Organization) antes de liberar os modelos de imagem. Cada foto custa uns US$ 0,05 (rascunho) a US$ 0,20 (final), estimativa; limite de 30 por organização por mês | Production (e Preview, se quiser testar) |
| `GOOGLE_LOGIN` | `1` mostra "Continuar com o Google" em `/entrar` (opcional). Só depois de ligar o Google no Supabase: ver "Entrar com o Google" | Production |
| `STRIPE_SECRET_KEY` | Chave do Stripe (assinatura; opcional, sem ela o botão Assinar não aparece). Ver "Assinatura pelo Stripe" | **Chave de testes só em Preview; em Production, só a chave real** |

4. **Deploy**. Cada PR ganha uma URL de prévia; a `main` vai para produção.

## 5. Ajustes finais no Supabase

Em *Authentication → URL Configuration*:
- **Site URL**: `https://SEU-APP.vercel.app`.
- **Redirect URLs**: adicione `https://SEU-APP.vercel.app/auth/callback` e, para as prévias, `https://*-SEU-TIME.vercel.app/auth/callback`.

### Webhooks (envio a cada minuto)

A fila de webhooks é enviada pela Edge Function `webhooks-dispatch` (publicada pelo workflow), chamada a cada minuto pelo Supabase Cron. Sem este passo os avisos ficam na fila e nada sai. Uma vez só:

1. Gere um segredo longo (ex.: `openssl rand -hex 32`). Ele não vai para o git.
2. Em *Edge Functions → Secrets*, crie `WEBHOOK_DISPATCH_SECRET` com esse valor. Sem ele, a função recusa toda chamada.
3. Em *Integrations*, ligue **Cron** e **Vault** (e a extensão `pg_net`, em *Database → Extensions*).
4. No *SQL Editor*, troque `SEU-REF` e o segredo e rode:

```sql
select vault.create_secret('O-MESMO-SEGREDO', 'webhook_dispatch_secret');
select cron.schedule(
  'webhooks-dispatch',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://SEU-REF.supabase.co/functions/v1/webhooks-dispatch',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_dispatch_secret')
    ),
    timeout_milliseconds := 60000
  );
  $$
);
```

5. Teste: cadastre um webhook no painel (para uma URL de teste, como um endereço do webhook.site) e clique em "Mandar teste"; em até um minuto ele aparece como "Entregue" em "Últimos envios".

Para trocar o segredo: atualize os dois (`WEBHOOK_DISPATCH_SECRET` e `vault.update_secret`). Para parar os envios: `select cron.unschedule('webhooks-dispatch');` (os avisos esperam na fila).

### Exclusão de conta

A pessoa pede em *Minha conta*, tem 7 dias para desistir, e a Edge Function `excluir-contas` (publicada pelo workflow) apaga a conta e depois os arquivos. Ela usa o segredo que a `webhooks-dispatch` já tem; falta só agendar, uma vez, no *SQL Editor* (troque `SEU-REF`). **Sem o agendamento, os pedidos vencem e nada é apagado.**

```sql
select cron.schedule(
  'excluir-contas',
  '17 * * * *',
  $$
  select net.http_post(
    url := 'https://SEU-REF.supabase.co/functions/v1/excluir-contas',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_dispatch_secret')
    ),
    timeout_milliseconds := 60000
  );
  $$
);
```

Pedido que falha tenta de novo a cada hora, e os donos da plataforma são avisados pelo sino na primeira vez. Para ver os pedidos: `select status, reason, run_at from public.account_deletions order by run_at;`. **Pedido que chegou por e-mail:** confira que veio do e-mail da conta e peça à pessoa para usar o botão; se ela não conseguir entrar, `insert into public.account_deletions (user_id, run_at, orgs) select id, now(), array(select private.account_solo_orgs(id)) from auth.users where email = '…';` põe na fila para a próxima hora, com as mesmas travas. Antes, diga à pessoa quais organizações saem junto (`select name from public.orgs where id in (select private.account_solo_orgs('…'));`).

### Assinatura pelo Stripe

O app abre a página de pagamento, e a Edge Function `stripe-webhook` (publicada pelo workflow) recebe os avisos e libera o plano. As chaves são configuradas à mão, por quem tem acesso ao Stripe, e nunca vão para o git nem para uma conversa.

1. **Chave do app.** No Stripe, em *Developers → API keys*, crie uma chave **restrita** com escrita em *Checkout Sessions*, *Customer Portal*, *Invoices* (a prévia da troca de plano), *Products* e *Subscriptions*. Na Vercel, guarde em `STRIPE_SECRET_KEY`.
2. **Chave das funções.** Crie outra chave restrita, só com **escrita** em *Subscriptions* (a `stripe-assentos` muda a quantidade; a `stripe-webhook` só lê) e em *Invoices* (o desconto da indicação entra na fatura). Quem já tem a chave acrescenta *Invoices* nela. No Supabase, em *Edge Functions → Secrets*, guarde em `STRIPE_SECRET_KEY`.
3. **Endereço dos avisos.** No Stripe, em *Developers → Webhooks*, crie um destino para `https://SEU-REF.supabase.co/functions/v1/stripe-webhook` com os eventos `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` e `invoice.paid`. **O `invoice.paid` só entra depois de a função com a lista de notas (Fase 16.6) estar publicada, e antes da primeira venda:** a função antiga respondia que recebeu e ignorava, e o Stripe não manda de novo; sem o evento, a cobrança não aparece na lista de notas a emitir. **Para o desconto da indicação**, acrescente `invoice.created`, `invoice.voided`, `invoice.marked_uncollectible`, `invoice.deleted`, `charge.refunded` e `charge.dispute.created`, só depois de a função nova estar publicada e a chave do passo 2 ter *Invoices*, e antes de ligar o programa. Se a função responder com erro ao `invoice.created`, o Stripe segura a fatura por até 72 horas. Copie o segredo (`whsec_…`) para `STRIPE_WEBHOOK_SECRET`, também nos *Secrets* do Supabase. Sem ele, a função recusa tudo.
4. As três coisas precisam ser do **mesmo modo** (testes ou real) e da mesma conta.
5. **Novas tentativas no cartão.** No Stripe, em *Recuperação de receitas → Novas tentativas*, o prazo precisa passar dos **15 dias** de tolerância do app (ex.: 3 semanas) e, no fim, **cancelar a assinatura**. Com prazo menor, o Stripe cancela antes, e o cliente perde os dias prometidos. Vale para cada conta: repita na de produção.
6. **Assentos.** A função `stripe-assentos` (publicada pelo workflow) acerta a cobrança quando a equipe muda. Ela usa o segredo que a `webhooks-dispatch` já tem; falta só agendar, uma vez, no *SQL Editor* (troque `SEU-REF`):

```sql
select cron.schedule(
  'stripe-assentos',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://SEU-REF.supabase.co/functions/v1/stripe-assentos',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_dispatch_secret')
    ),
    timeout_milliseconds := 60000
  );
  $$
);
```

Sem o agendamento, quem entra na equipe não muda a cobrança. Depois de 5 falhas seguidas, os donos da plataforma são avisados pelo sino.

7. **A marca nas telas do Stripe.** A página de pagamento já sai do app com as cores, o logo e o ícone (`CHECKOUT_BRAND` e `checkoutLogo` em `lib/billing/stripe.ts`; o Stripe não tem a Fraunces, que entra pela imagem do logo). O resto (portal do cliente, faturas, recibos e e-mails) só muda no painel do Stripe, em [*Configurações → Marca*](https://dashboard.stripe.com/settings/branding), **uma vez na conta de testes e outra na real**:
   - Ícone: `marca/logo/sartelia-app.png`. Logotipo: `marca/logo/sartelia-horizontal.png`, com "Prefiro logotipo em vez de ícone" marcado. **O logo mudou em 02/01/2027 (a tesourinha): trocar os dois arquivos em cada conta.**
   - Cor da marca (fundo): `#F5EFE3` (Papel). Cor de destaque (botões): `#1D1B18` (Tinta). A documentação do Stripe diz o contrário; vale a prévia do painel (conferido em 22/12/2026). Trocadas, o logo escuro some sobre a Tinta.
   - Em *Catálogo de produtos*, os nomes com acento ("Sartelia Confecção", "Sartelia Modelista", "Sartelia Confecção, assento Estilista") e, de imagem, um personagem por produto (`apps/web/public/stripe/`, gerados por `node marca/stripe/gerar.mjs`). Numa conta nova o app já cria os produtos assim, com a imagem do site no ar; os que já existem ele não corrige.
   - Em *Dados da conta*, o nome. **Conta de testes:** nome, logotipo e os três produtos trocados para Sartelia em 01/01/2027. O título da aba do pagamento ainda mostra o nome antigo, porque vem dos dados da empresa, que só abrem com a conta ativada. **Conta real:** ainda se chama Alinhavo e só abre as configurações depois da ativação (dados da empresa e conta bancária, com o Paulo): ao ativar, usar Sartelia como nome público e no extrato do cartão.

As permissões das chaves restritas ainda não foram testadas de verdade. Se faltar alguma, o Stripe responde 403, e o registro do pedido em *Developers → Logs* diz qual.

**Chave de testes nunca na produção da Vercel.** O cartão de teste é público. O app só mostra o pagamento de teste para a equipe da plataforma (`platform_admins`), mas a regra é não depender disso. A função do Supabase é uma só: enquanto ela estiver com as chaves de teste, os avisos reais são recusados, e vice-versa.

**Teste do começo ao fim** (modo de teste, com a conta de um admin da plataforma, numa **organização criada só para o teste**: cancelar a deixa no Grátis e o teste grátis dela se perde).
Antes, o Supabase que o app usa precisa ter as migrações e a função `stripe-webhook`, que só chegam pelo workflow, na `main`. Se o Preview da Vercel aponta para o Supabase de produção, o teste grava lá.

1. Em *Configurações*, clique em **Assinar**, preencha os dados da nota e siga para o Stripe.
2. Pague com o cartão de teste `4242 4242 4242 4242`, qualquer validade futura e CVC. O plano deve entrar em segundos.
3. No Stripe, cancele a assinatura na hora: a organização volta para o Grátis.
4. Repita com `4000 0000 0000 0002` (recusado): o plano não muda.
5. Escolha "Outro país" no formulário: o botão desliga.
6. Com o plano ativo, aceite um convite de Estilista: em até um minuto a assinatura no Stripe ganha o assento, com a diferença proporcional na próxima fatura.
7. Em *Assinatura*, veja o valor da troca de plano, confira com a fatura de prévia do Stripe e confirme.
8. Pagamento que falha: numa organização com plano **anual**, troque o cartão no portal por `4000 0000 0000 0341` (guarda, mas recusa a cobrança) e aceite um convite. A diferença é cobrada na hora, falha, e aparece o aviso com o prazo de 15 dias. Troque pelo 4242 e pague a fatura no portal: o aviso some. (O relógio de teste do Stripe não serve aqui: só vale para clientes criados dentro dele.)
9. Cancele pelo portal: a página diz a data em que termina, e o plano continua até lá. No mensal, se alguém entrou na equipe depois do último pagamento, ela mostra também o valor da última cobrança.

10. Em *Superadmin → Notas*, aba **Teste**: cada cobrança paga nos passos acima aparece com o valor e os dados do cliente. Não emita nota para elas.

**Teste do desconto da indicação** (modo de teste). Cobrança de teste nunca gera crédito, de propósito; por isso o crédito é criado à mão, com a marca de teste, e só vale em cobrança de teste. O programa pode ficar desligado. Antes: a migração `20261231190000`, a função nova, a permissão *Invoices* e os eventos do passo 3 acima.

1. Crie uma organização só para o teste, com a sua conta, e **não assine** por ela. Preencha os dados da nota em *Assinar* e pare antes de pagar. Copie o código da organização, que fica no endereço do painel depois de `/painel/`.
2. No *SQL Editor*, com o seu e-mail, crie o crédito (20% em 2 mensalidades):

```sql
insert into public.referral_rewards (user_id, side, kind, value, months, livemode)
  select id, 'quem_indicou', 'percentual', 20, 2, false from auth.users where email = 'SEU-EMAIL';
```

3. Em *Minha conta*, o desconto aparece com a etiqueta **Teste** e "Pendente".
4. No Stripe (testes), em *Billing → Test clocks*, crie um relógio com a data de hoje. Dentro dele, crie um cliente com o cartão `4242 4242 4242 4242` e uma assinatura do produto "Sartelia Confecção", 1 usuário, R$ 119,00 por mês. Nos **metadados da assinatura**, ponha `org_id` = o código do passo 1. A organização passa para Confecção.
5. Confira a primeira fatura: valor cheio, sem desconto.
6. Avance o relógio até alguns minutos depois da renovação. A fatura nova fica em rascunho e, em segundos, ganha a linha **"Desconto por indicação", −R$ 23,80**, com total de R$ 95,20. Em *Minha conta*: "Está na cobrança em aberto".
7. Em *Developers → Webhooks*, reenvie o `invoice.created` dessa fatura: continua **uma** linha de desconto só.
8. Avance mais 2 horas. A fatura é paga: R$ 95,20. *Minha conta* mostra "Usado em 1 de 2", e *Superadmin → Notas*, aba Teste, mostra R$ 95,20.
9. Avance até a renovação seguinte e mais 2 horas: outros R$ 95,20 e "Já usado". Na próxima, a cobrança volta a R$ 119,00.
10. **Fatura zerada:** crie outro crédito com `100` no lugar de `20` e `1` no lugar de `2`, e avance até a renovação. O total é R$ 0,00, o crédito fica "Já usado" e nada entra na lista de notas.
11. **Anual:** cancele a assinatura na hora, repita o passo 2 e crie outra, de R$ 1.190,00 por ano. Na renovação, o desconto é de R$ 39,67 (2 mensalidades de 1/12 do ano, 20% cada) e o crédito fica "Já usado".
12. **Cancelar no meio:** com um crédito pendente, avance só até o rascunho com o desconto e cancele a assinatura na hora, sem cobrar. O crédito volta para "Pendente".
13. Limpe: cancele na hora a assinatura que ainda estiver ativa e veja a organização voltar para o Grátis. Só depois apague o relógio no Stripe (apaga o cliente junto) e rode

```sql
delete from public.referral_rewards where not livemode
  and user_id = (select id from auth.users where email = 'SEU-EMAIL');
```

O nascimento do crédito no primeiro pagamento só acontece com cobrança real; ele está coberto pelos testes do banco, com a espera de 45 dias e o cancelamento por devolução. No teste, dá para conferir só se o aviso de devolução chega: devolva uma das cobranças no Stripe e veja, em *Developers → Webhooks*, o `charge.refunded` com resposta 200 e `sem-credito`.

#### Anual no Pix (Fase 16.4)

É um pagamento avulso que vale 12 meses, sem assinatura no Stripe. A opção só aparece com `STRIPE_PIX=1`. **Ligue nesta ordem** (primeiro na conta de testes, depois na real):

1. **Banco e funções.** A migração `20270101100000_anual_no_pix.sql` e as funções `stripe-webhook` e `stripe-assentos` chegam pelo workflow, na `main`. Até aqui nada muda para ninguém.
2. **Pix no Stripe.** Em *Configurações → Formas de pagamento*, ligue o **Pix**. Na conta real, ele pode pedir aprovação.
3. **Eventos.** No destino dos avisos que já existe (passo 3 acima), acrescente `checkout.session.completed` e `checkout.session.async_payment_succeeded`. Confira que `charge.refunded` e `charge.dispute.created` estão lá: sem eles, a devolução de um Pix não tira o plano. **Não pule este passo:** sem o aviso, a pessoa paga e o plano não entra.
4. **Permissões das chaves.** Nenhuma nova: a chave do app já escreve em *Checkout Sessions* e a das funções não consulta o Stripe no Pix. O agendamento da `stripe-assentos` (passo 6 acima) também manda os avisos de vencimento; não há outro para criar.
5. **Chave na Vercel.** Crie `STRIPE_PIX` com o valor `1` e publique de novo. Para fechar a venda no Pix, apague-a: quem já pagou continua com o plano.

O Stripe tem um valor máximo por Pix (na documentação, o equivalente a US$ 3.000). Acima dele, a tela diz para usar o cartão ou o suporte.

**Teste do começo ao fim** (modo de teste, conta de admin da plataforma, organização criada só para isto):

1. Em *Assinar*, escolha **Anual no Pix**, confira o total (Confecção, 1 pessoa: R$ 1.190,00) e clique em **Gerar o Pix**. A página do Stripe só pode oferecer Pix.
2. Gere o código e **volte sem pagar**: o plano não muda. Tentar de novo na hora pode responder "Há um Pix gerado e ainda não pago"; passa quando o código vence.
3. Gere outro e conclua o pagamento de teste pela página do Stripe. Em segundos aparece "Pix confirmado", com a data daqui a 12 meses menos um dia.
4. Em *Developers → Webhooks*, reenvie o aviso do pagamento: a resposta é `repetido` e a data não muda.
5. Em *Superadmin → Notas*, aba **Teste**: uma linha só, "Plano anual pago no Pix". "Ver no Stripe" abre o pagamento.
6. Convide uma pessoa como modelista e aceite o convite com outra conta: a entrada é recusada com "Falta um assento". Em *Assinatura*, pague a diferença e aceite de novo: entra.
7. **Renovação e vencimento.** O relógio do Stripe não serve aqui, porque a data é do app. No *SQL Editor*, com o código da organização de teste, volte o tempo e confira a tela a cada vez: `335` mostra o aviso de 30 dias e o botão de renovar; mais `23`, o de 7 dias; mais `10`, vencido e no Grátis.

```sql
update public.billing_pix_payments set starts_on = starts_on - 335, ends_on = ends_on - 335
  where org_id = 'CODIGO-DA-ORGANIZACAO' and not livemode;
```

   Se o teste grátis da organização ainda não acabou, no fim ela volta para ele, e não para o Grátis. O aviso do sino chega em até um minuto, só para o dono.
8. **Devolução.** Com um ano novo pago, devolva o pagamento inteiro no Stripe: a resposta do `charge.refunded` é `devolvido`, o plano sai na hora e os donos da plataforma são avisados no sino. Devolução de parte só avisa.
9. Com o ano pago, tente assinar no cartão em outra aba: a tela recusa.

**Resultado do teste de 01/01/2027** (modo de teste, site de prévia): os passos 1 a 5 e a devolução do 8 deram certo. Total de R$ 1.190,00 e só Pix na página; gerar outro código com o primeiro ainda na tela encerra o primeiro e abre na hora; o plano entrou com data até 31/12/2027; o aviso reenviado respondeu `repetido`; a lista de notas ficou com uma linha por pagamento; um assento a mais foi pago e somado (passo 6, sem o convite); a devolução inteira respondeu `devolvido` e a organização voltou ao Grátis.

**Não foi feito nesse teste:** convidar alguém sem assento livre (6), renovação e vencimento com o tempo adiantado (7), cartão com o ano pago (9) e a mensagem "Pix confirmado" na volta do Stripe. Os testes automáticos cobrem essas regras. Só a conta real dirá se ela cobra IOF no Pix.

**Ao devolver um ano, devolva também os assentos comprados à parte:** cada um é um pagamento próprio no Stripe. Sem o ano eles deixam de valer, mas o dinheiro deles não volta sozinho.

**O que está pago** (Pix): `select org_id, kind, plan_id, seats, stylist_seats, starts_on, ends_on, state from public.billing_pix_payments where livemode order by paid_at;`. 

**Trocar de plano no meio do ano** é pelo suporte. Até 90 dias do pagamento, devolva o Pix inteiro no Stripe e a pessoa paga o plano novo. Depois disso o Stripe não devolve mais: combine o acerto com a cliente e encerre o ano à mão, com o SQL abaixo. Ele tira o plano na hora, não devolve dinheiro e abre o cartão e o Pix de novo.

```sql
update public.billing_pix_payments set state = 'devolvido', refunded_at = now()
  where org_id = 'CODIGO-DA-ORGANIZACAO' and livemode and state = 'pago'
    and ends_on >= (now() at time zone 'America/Sao_Paulo')::date;
```

Aviso que falha aparece em *Developers → Webhooks* no Stripe, com o botão de reenviar, e em *Edge Functions → Logs* no Supabase. Assinatura paga que não mudou nenhum plano (cobrança em dobro, cortesia, sem organização) avisa os donos da plataforma pelo sino.

### Superadmin da plataforma

A área `/painel/admin` (clientes, tempo de produção, erros, auditoria e equipe da administração). **Só o primeiro dono entra por SQL**; os ajudantes (Dono ou Suporte) ele adiciona depois pela aba Equipe. No *SQL Editor* do Supabase, com o e-mail de quem já tem conta (o papel padrão é `dono`):

```sql
insert into public.platform_admins (user_id)
  select id from auth.users where email = 'SEU-EMAIL';
```

Para tirar: `delete from public.platform_admins where user_id = (select id from auth.users where email = 'SEU-EMAIL');`. Quem não é superadmin recebe a página de não encontrado em `/painel/admin`.

### Trava dos logins de IA (Fase 19)

A migração `20261224110000_trava_login_de_ia.sql` liga uma função que a API chama antes de **todo** pedido, também os do app. **Aplique primeiro no projeto de testes** e confira, nesta ordem:

1. O app comum: entrar, abrir um produto, gravar um comentário, abrir `/aprovar/[token]` sem login e receber um evento do Stripe (usa `service_role`).
2. Um login de IA sem a chave: qualquer pedido à API volta 403.
3. Com a chave no cabeçalho `x-conector-chave`: lê `products`, não lê `contractors`, não grava.
4. Depois de renovar o login de IA, a marca `client_id` continua no token.
5. O login de IA não consegue trocar e-mail nem senha no serviço de login. **Se conseguir, o conector não abre.** (Em 22/12/2026, no `alinhavo-testes`, os itens 2 a 5 passaram; do 1, entrar, abrir as telas, comentar e receber o comentário em tempo real também passaram; em 28/12/2026, `/aprovar` pela tela e o caminho do Stripe, com avisos assinados por nós.)

Chave do conector, no *SQL Editor* (aparece uma vez só; guarde como segredo no servidor, nunca em `NEXT_PUBLIC_*`):

```sql
select private.ai_connector_key_new('producao');
-- revogar:
update private.ai_connector_keys set revoked_at = now() where name = 'producao';
```

**Abrir o conector** (`/api/mcp`), nesta ordem:

1. Confira `select to_regclass('auth.oauth_consents');`: se vier vazio, o conector recusa tudo (o app não é afetado).
2. No Supabase, *Authentication → OAuth Server*: ligar, com o caminho `/oauth/consent`. A *Site URL* precisa ser o endereço do app. Cadastro automático de aplicativos (*dynamic registration*) desligado enquanto não for decidido; cada IA é cadastrada à mão.
   - **Claude:** *Authentication → OAuth Apps → Add a new client*, tipo **Public** (sem segredo), com o endereço de volta exato `https://claude.ai/api/mcp/auth_callback`. Copie o *Client ID* para `AI_CONNECTOR_CLAUDE_CLIENT_ID` na Vercel (Production) e publique de novo: o cartão de Configurações passa a mostrar o código e os passos. Cliente do tipo Confidential não serve: o segredo teria de ser mostrado a todos.
   - **ChatGPT:** ainda não. Ele usa um endereço de volta por conector, então um cadastro só pode não servir para todos; precisa de teste.
3. Na Vercel, `AI_CONNECTOR_KEY` com a chave criada acima e `NEXT_PUBLIC_SITE_URL` com o endereço do app (é ele que vai nos metadados). Sem a chave, as telas não falam do conector e a rota responde 503.
4. O dono liga em Configurações → Geral. O endereço para colar na IA aparece ali.

**Quando a lista do que a IA pode consultar muda** (versão nova em `private.ai_permissions`): todas as IAs já ligadas param na hora, e cada pessoa autoriza de novo, uma vez. Não há nada para revogar à mão.

- **Na primeira vez, qualquer ordem é segura.** Juntar um PR na `main` dispara a migração e a Vercel ao mesmo tempo, sem ordem garantida.
- **Migração antes do app:** até o app novo entrar, nenhuma IA lê nada. O app antigo responde que o conector está fora do ar e a tela antiga não grava o aceite: quem autorizar nesse intervalo autoriza outra vez depois.
- **App antes da migração:** a tela de permissão diz para tentar em alguns minutos e não permite nada, e as IAs já ligadas seguem como antes até a migração entrar.
- **Nas próximas vezes,** a versão nova da lista vai num PR só dela, junto e aplicado antes do PR da consulta nova. Senão a consulta poderia ficar no ar por alguns minutos com a lista antiga.
- O `supabase db push` recusa uma migração com data anterior à última aplicada. Com outra branch aberta que tenha migração mais antiga, junte a mais antiga primeiro.
- Confira com uma IA de verdade: a que já estava ligada responde que é preciso autorizar de novo; depois de Desligar em Minha conta e conectar outra vez, a lista aparece e a consulta volta.

Para **fechar o conector para todos**, além de revogar a chave, tire `AI_CONNECTOR_KEY` da Vercel e publique de novo: a rota passa a responder 503. Só com a chave revogada, a IA fica pedindo login sem parar.

Se o app parar depois da migração, desligue a conferência. As políticas `ia_*` continuam valendo:

```sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
```

## 6. Roteiro de teste em produção

1. Entrar com o e-mail A → criar a organização "Teste A".
2. Convidar o e-mail B como modelista → copiar o link.
3. Numa janela anônima, abrir o link → entrar com o e-mail B → aceitar.
4. Com B: conferir que vê "Teste A", a equipe, e **não** vê convites nem pode convidar.
5. Com B: criar "Teste B". Com A: conferir que "Teste B" não aparece.
