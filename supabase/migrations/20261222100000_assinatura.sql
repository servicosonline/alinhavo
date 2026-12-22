-- Alinhavo · Assinatura pelo Stripe: o banco (Fase 16.1, docs/19-plano-meio-de-pagamento.md).
--
-- Regras:
--   * O plano continua valendo por status + plan_id (private.org_plan). O pagamento só muda
--     essa linha por public.apply_billing_subscription, que é da chave de serviço
--     (Edge Function stripe-webhook). Ninguém escreve nessas colunas pelo app.
--   * A função recebe a assinatura como ela ESTÁ no Stripe (a Edge Function busca na hora),
--     com o instante em que a busca começou. Leitura mais velha que a já aplicada não muda
--     nada, então a ordem em que os avisos chegam não importa.
--   * Cada aviso (billing_events.id = id do evento no Stripe) vale uma vez. O registro e a
--     mudança do plano ficam na mesma transação: se falhar, o Stripe manda de novo.
--   * CORTESIA NUNCA MUDA por aviso do Stripe. Se ela já assinava, só o estado da assinatura no
--     Stripe acompanha, para a organização não ficar presa a uma assinatura que já terminou.
--   * Uma segunda assinatura viva na mesma organização não toma o lugar da primeira: fica
--     registrada como `duplicada` e o dono da plataforma é avisado (há cobrança em dobro).
--   * Pagamento recusado na primeira tentativa (incomplete) não mexe no plano nem no teste.
--   * past_due mantém o plano; a tolerância de 7 dias e o aviso no app são da Fase 16.3.
--   * Assinatura da área de testes (livemode = false) nunca substitui uma de verdade.

alter table public.org_subscriptions
  add column stylist_seats integer not null default 0 check (stylist_seats between 0 and 500),
  add column billing text check (billing in ('mensal', 'anual')),
  add column currency text check (currency ~ '^[a-z]{3}$'),
  add column current_period_end timestamptz,
  add column cancel_at_period_end boolean not null default false,
  add column provider text check (provider in ('stripe')),
  add column provider_customer_id text,
  add column provider_subscription_id text unique,
  add column provider_status text,
  add column provider_livemode boolean,
  add column provider_observed_at timestamptz,
  add constraint org_subscriptions_provider_ok check (
    provider_subscription_id is null
    or (provider is not null and provider_customer_id is not null and provider_status is not null
        and provider_livemode is not null and provider_observed_at is not null)
  );

comment on column public.org_subscriptions.seats is 'Assentos cheios (dono, admin e modelista).';
comment on column public.org_subscriptions.stylist_seats is 'Assentos Estilista.';

-- A equipe lê o plano; os ids do provedor, ninguém pelo app.
revoke select on public.org_subscriptions from authenticated;
grant select (org_id, plan_id, status, trial_ends_at, seats, stylist_seats, billing, currency,
              current_period_end, cancel_at_period_end, created_at, updated_at)
  on public.org_subscriptions to authenticated;

-- ---------------------------------------------------------------------------
-- Avisos recebidos
-- ---------------------------------------------------------------------------

create table public.billing_events (
  id text primary key check (char_length(id) between 1 and 255),
  -- null = aviso sem organização nossa (assinatura criada à mão no Stripe, organização apagada).
  org_id uuid references public.orgs (id) on delete set null,
  type text not null,
  subscription_id text not null,
  livemode boolean not null,
  result text not null check (result in ('aplicado', 'antigo', 'aguardando', 'cortesia', 'duplicada', 'outra', 'sem-organizacao')),
  observed_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index billing_events_org on public.billing_events (org_id, received_at desc);

alter table public.billing_events enable row level security;
-- Sem política e sem grant: só as funções do banco.
revoke all on public.billing_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Aplicar um aviso
-- ---------------------------------------------------------------------------

-- A assinatura ainda pode cobrar? (as terminadas e a que nunca foi paga, não)
create function private.provider_alive(p_status text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select coalesce(p_status in ('active', 'trialing', 'past_due', 'unpaid', 'paused'), false) $$;

revoke all on function private.provider_alive(text) from public, anon, authenticated;

-- Avisa os donos da plataforma de algo que precisa de uma pessoa (cobrança sem plano correspondente).
create function private.notify_billing_problem(p_title text, p_body text)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.notify_user(a.user_id, p_title, p_body, '/painel/admin')
  from public.platform_admins a where a.role = 'dono'
$$;

revoke all on function private.notify_billing_problem(text, text) from public, anon, authenticated;

create function public.apply_billing_subscription(
  p_event_id text,
  p_event_type text,
  p_observed_at timestamptz,
  p_livemode boolean,
  p_org_id uuid,
  p_subscription_id text,
  p_customer_id text,
  p_provider_status text,
  p_plan_id text,
  p_billing text,
  p_currency text,
  p_seats integer,
  p_stylist_seats integer,
  p_period_end timestamptz,
  p_cancel_at_period_end boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.org_subscriptions;
  v_result text;
  v_paid boolean := coalesce(p_provider_status in ('active', 'trialing', 'past_due'), false);
begin
  -- A trava da linha vem antes de conferir o aviso: dois avisos da mesma organização entram em fila.
  select * into v from public.org_subscriptions s where s.org_id = p_org_id for update;

  if exists (select 1 from public.billing_events e where e.id = p_event_id) then
    return 'repetido';
  end if;

  if v.org_id is null then
    v_result := 'sem-organizacao';
  elsif v.status = 'cortesia' then
    v_result := 'cortesia';
  elsif v.provider_subscription_id = p_subscription_id then
    if p_observed_at < v.provider_observed_at then
      v_result := 'antigo';
    elsif p_provider_status = 'incomplete' then
      v_result := 'aguardando';
    else
      v_result := 'aplicado';
    end if;
  elsif not v_paid then
    -- Outra assinatura que não está paga (recusada, vencida ou encerrada): não derruba o que vale hoje.
    v_result := case when p_provider_status = 'incomplete' then 'aguardando' else 'outra' end;
  elsif private.provider_alive(v.provider_status) and (v.provider_livemode or not p_livemode) then
    v_result := 'duplicada';
  elsif v.provider_livemode and not p_livemode then
    v_result := 'outra';
  else
    v_result := 'aplicado';
  end if;

  insert into public.billing_events (id, org_id, type, subscription_id, livemode, result, observed_at)
  values (p_event_id, v.org_id, p_event_type, p_subscription_id, p_livemode, v_result, p_observed_at)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;

  if v_result = 'aplicado' then
    if v_paid and (p_plan_id is null or p_plan_id not in ('modelista', 'confeccao')) then
      raise exception 'Assinatura sem um plano conhecido.' using errcode = 'invalid_parameter_value';
    end if;
    update public.org_subscriptions s set
      status = (case when v_paid then 'ativa' else 'cancelada' end)::public.subscription_status,
      plan_id = coalesce(p_plan_id, s.plan_id),
      billing = coalesce(p_billing, s.billing),
      currency = coalesce(p_currency, s.currency),
      seats = coalesce(p_seats, s.seats),
      stylist_seats = coalesce(p_stylist_seats, s.stylist_seats),
      current_period_end = p_period_end,
      cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
      provider = 'stripe',
      provider_customer_id = p_customer_id,
      provider_subscription_id = p_subscription_id,
      provider_status = p_provider_status,
      provider_livemode = p_livemode,
      provider_observed_at = p_observed_at
    where s.org_id = v.org_id;
  elsif v_result = 'cortesia' and v.provider_subscription_id = p_subscription_id then
    update public.org_subscriptions s set provider_status = p_provider_status, provider_observed_at = p_observed_at
    where s.org_id = v.org_id and s.provider_observed_at <= p_observed_at;
  end if;

  if v_paid and v_result in ('duplicada', 'cortesia', 'sem-organizacao')
    -- Uma vez por assinatura, não a cada aviso dela.
    and not exists (
      select 1 from public.billing_events e
      where e.subscription_id = p_subscription_id and e.id <> p_event_id and e.result = v_result
    ) then
    perform private.notify_billing_problem(
      'Assinatura paga sem efeito',
      'A assinatura ' || p_subscription_id || ' está paga no Stripe, mas não mudou nenhum plano: '
        || case v_result
          when 'duplicada' then 'a organização já tem outra assinatura ativa (cobrança em dobro).'
          when 'cortesia' then 'a organização é cortesia.'
          else 'ela não é de nenhuma organização do Alinhavo.'
        end || ' Confira no painel do Stripe.'
    );
  end if;
  return v_result;
end;
$$;

revoke all on function public.apply_billing_subscription(text, text, timestamptz, boolean, uuid, text, text, text, text, text, text, integer, integer, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_billing_subscription(text, text, timestamptz, boolean, uuid, text, text, text, text, text, text, integer, integer, timestamptz, boolean)
  to service_role;

-- Apagar a organização não encerra a cobrança no Stripe: primeiro cancela, depois apaga.
create function private.tg_org_delete_billing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.org_subscriptions s where s.org_id = old.id and private.provider_alive(s.provider_status)) then
    raise exception 'Esta organização tem uma assinatura ativa. Cancele a assinatura antes de apagar.' using errcode = 'invalid_parameter_value';
  end if;
  return old;
end;
$$;
revoke all on function private.tg_org_delete_billing() from public, anon, authenticated;
create trigger orgs_delete_billing before delete on public.orgs
  for each row execute function private.tg_org_delete_billing();
