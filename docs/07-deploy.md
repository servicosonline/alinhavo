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

> Com **Confirm email** desligado, o e-mail da conta não é verificado: qualquer pessoa pode criar conta com um endereço que não é dela. O que protege a organização é a RLS e, no convite, o link secreto (token) que só o dono copia e envia. Antes de abrir para usuários de verdade, religue a confirmação, ou faça o convite exigir e-mail confirmado (migração em `accept_invite`).

> O envio de e-mail embutido do Supabase manda poucos e-mails por hora e serve só para teste. Antes de chamar usuários de verdade, configure um SMTP próprio (ex.: Resend) em *Authentication → Emails → SMTP Settings*.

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

### Assinatura pelo Stripe

O app abre a página de pagamento, e a Edge Function `stripe-webhook` (publicada pelo workflow) recebe os avisos e libera o plano. As chaves são configuradas à mão, por quem tem acesso ao Stripe, e nunca vão para o git nem para uma conversa.

1. **Chave do app.** No Stripe, em *Developers → API keys*, crie uma chave **restrita** com escrita em *Checkout Sessions*, *Customer Portal*, *Invoices* (a prévia da troca de plano), *Products* e *Subscriptions*. Na Vercel, guarde em `STRIPE_SECRET_KEY`.
2. **Chave das funções.** Crie outra chave restrita, só com **escrita** em *Subscriptions* (a `stripe-assentos` muda a quantidade; a `stripe-webhook` só lê). No Supabase, em *Edge Functions → Secrets*, guarde em `STRIPE_SECRET_KEY`.
3. **Endereço dos avisos.** No Stripe, em *Developers → Webhooks*, crie um destino para `https://SEU-REF.supabase.co/functions/v1/stripe-webhook` com os eventos `customer.subscription.created`, `customer.subscription.updated` e `customer.subscription.deleted`. Copie o segredo (`whsec_…`) para `STRIPE_WEBHOOK_SECRET`, também nos *Secrets* do Supabase. Sem ele, a função recusa tudo.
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

7. **A marca nas telas do Stripe.** A página de pagamento já sai do app com as cores (`CHECKOUT_BRAND` em `lib/billing/stripe.ts`). O resto (logo, portal do cliente, faturas, recibos e e-mails) só muda no painel do Stripe, em [*Configurações → Marca*](https://dashboard.stripe.com/settings/branding), **uma vez na conta de testes e outra na real**:
   - Ícone: `marca/logo/alinhavo-simbolo.png`. Logotipo: `marca/logo/alinhavo-horizontal.png`, com "Prefiro logotipo em vez de ícone" marcado.
   - Cor da marca (fundo): `#F5EFE3` (Papel). Cor de destaque (botões): `#1D1B18` (Tinta). A documentação do Stripe diz o contrário; vale a prévia do painel (conferido em 22/12/2026). Trocadas, o logo escuro some sobre a Tinta.
   - Em *Catálogo de produtos*, os nomes com acento ("Alinhavo Confecção", "Alinhavo Confecção, assento Estilista") e o símbolo como imagem. O app cria os produtos com o nome certo numa conta nova, mas não corrige os que já existem.
   - Feito na conta de testes em 22/12/2026. Falta na conta real.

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

Aviso que falha aparece em *Developers → Webhooks* no Stripe, com o botão de reenviar, e em *Edge Functions → Logs* no Supabase. Assinatura paga que não mudou nenhum plano (cobrança em dobro, cortesia, sem organização) avisa os donos da plataforma pelo sino.

### Superadmin da plataforma

A área `/painel/admin` (clientes, tempo de produção, erros, auditoria e equipe da administração). **Só o primeiro dono entra por SQL**; os ajudantes (Dono ou Suporte) ele adiciona depois pela aba Equipe. No *SQL Editor* do Supabase, com o e-mail de quem já tem conta (o papel padrão é `dono`):

```sql
insert into public.platform_admins (user_id)
  select id from auth.users where email = 'SEU-EMAIL';
```

Para tirar: `delete from public.platform_admins where user_id = (select id from auth.users where email = 'SEU-EMAIL');`. Quem não é superadmin recebe a página de não encontrado em `/painel/admin`.

## 6. Roteiro de teste em produção

1. Entrar com o e-mail A → criar a organização "Teste A".
2. Convidar o e-mail B como modelista → copiar o link.
3. Numa janela anônima, abrir o link → entrar com o e-mail B → aceitar.
4. Com B: conferir que vê "Teste A", a equipe, e **não** vê convites nem pode convidar.
5. Com B: criar "Teste B". Com A: conferir que "Teste B" não aparece.
