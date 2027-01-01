-- Sartelia · O crédito de indicação vira desconto na cobrança (Fase 16.6, docs/19-plano-meio-de-pagamento.md).
--
-- Regras:
--   * O crédito nasce na primeira cobrança DE VERDADE da organização (linha nova em billing_invoices, com
--     livemode). A pessoa é quem paga: private.billing_payer. Teste grátis e fatura zerada não têm linha ali;
--     cobrança de teste e organização cortesia ficam de fora.
--   * O desconto entra na fatura de renovação, enquanto ela é rascunho (Edge Function stripe-webhook, aviso
--     invoice.created), como um item negativo. Primeiro a reserva aqui (referral_reserve), depois o item no
--     Stripe. O crédito só conta como usado quando essa fatura é paga com o item nela (referral_settle).
--   * Uma mensalidade recebe um crédito só, do mais antigo para o mais novo. A renovação anual vale 12
--     mensalidades, cada uma de 1/12 do valor do ano. O desconto nunca passa do valor da mensalidade nem do
--     que falta pagar na fatura; a sobra não vai para a seguinte.
--   * O crédito é da pessoa: vale na organização que ela paga e que renovar primeiro. A trava na linha do
--     crédito impede duas organizações de usarem a mesma mensalidade.
--   * Fatura anulada, incobrável ou de assinatura que terminou sem pagar solta a reserva. Se ela for paga
--     depois, com o desconto, passa a contar como usada.
--   * Crédito e fatura são sempre do mesmo modo (livemode). Crédito de teste só se cria à mão, pelo SQL
--     (docs/07-deploy.md): serve para testar o desconto sem gastar o de ninguém.

alter table public.referral_rewards
  add column livemode boolean not null default true,
  alter column referral_id drop not null,
  add constraint referral_rewards_referral_ok check (referral_id is not null or not livemode);

create table public.referral_uses (
  invoice_id text not null check (char_length(invoice_id) between 1 and 255),
  reward_id uuid not null references public.referral_rewards (id) on delete cascade,
  org_id uuid references public.orgs (id) on delete set null,
  subscription_id text not null,
  months integer not null check (months between 1 and 12),
  amount_cents integer not null check (amount_cents > 0),
  state text not null default 'reservado' check (state in ('reservado', 'usado', 'solto')),
  created_at timestamptz not null default now(),
  used_at timestamptz,
  primary key (invoice_id, reward_id)
);
create index referral_uses_reward on public.referral_uses (reward_id);
create index referral_uses_subscription on public.referral_uses (subscription_id) where state = 'reservado';
alter table public.referral_uses enable row level security;
-- Sem política e sem grant: só as funções do banco.
revoke all on public.referral_uses from anon, authenticated;
select private.ai_guard('public.referral_uses', false);

-- Quem paga a organização: quem preencheu os dados da nota (é o passo antes de pagar), se ainda é dono;
-- senão, o dono mais antigo.
create function private.billing_payer(p_org_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id
  from public.org_members m
  left join public.org_billing_details d on d.org_id = m.org_id and d.updated_by = m.user_id
  where m.org_id = p_org_id and m.role = 'owner'
  order by (d.org_id is not null) desc, m.created_at, m.user_id
  limit 1
$$;

-- Mensalidades do crédito ainda livres: nem usadas nem reservadas numa fatura aberta.
create function private.referral_months_left(p_reward public.referral_rewards)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, p_reward.months - coalesce(sum(u.months), 0))::integer
  from public.referral_uses u where u.reward_id = p_reward.id and u.state <> 'solto'
$$;

-- ---------------------------------------------------------------------------
-- O crédito nasce
-- ---------------------------------------------------------------------------

create function private.tg_invoice_marks_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payer uuid;
begin
  -- Só a primeira cobrança da organização: quem vira dono depois não "faz o primeiro pagamento".
  if exists (select 1 from public.billing_invoices i where i.org_id = new.org_id and i.livemode and i.id <> new.id)
    or exists (select 1 from public.org_subscriptions s where s.org_id = new.org_id and s.status = 'cortesia') then
    return null;
  end if;
  v_payer := private.billing_payer(new.org_id);
  if v_payer is not null then
    perform public.referral_mark_paid(v_payer);
  end if;
  return null;
end;
$$;
create trigger billing_invoices_marks_referral after insert on public.billing_invoices
  for each row when (new.livemode and new.org_id is not null)
  execute function private.tg_invoice_marks_referral();

-- ---------------------------------------------------------------------------
-- O crédito vira desconto (Edge Function stripe-webhook)
-- ---------------------------------------------------------------------------

-- Vale a pena olhar esta fatura no Stripe? Sem crédito, a resposta é não e nada mais acontece.
create function public.referral_credit_open(p_invoice_id text, p_org_id uuid, p_livemode boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.referral_uses u where u.invoice_id = p_invoice_id)
      then exists (select 1 from public.referral_uses u where u.invoice_id = p_invoice_id and u.state = 'reservado')
    else exists (
      select 1 from public.referral_rewards w
      where w.user_id = private.billing_payer(p_org_id) and w.status = 'pendente' and w.livemode = p_livemode
        and private.referral_months_left(w) > 0
    )
  end
$$;

-- Reserva o desconto desta fatura e devolve quanto é (em centavos; 0 = nenhum). Repetir devolve o mesmo valor.
-- p_base_cents: o valor do período, sem os ajustes proporcionais; p_months: quantas mensalidades ele cobre
-- (1 ou 12); p_cap_cents: o que falta pagar na fatura.
create function public.referral_reserve(
  p_invoice_id text,
  p_subscription_id text,
  p_org_id uuid,
  p_livemode boolean,
  p_base_cents integer,
  p_months integer,
  p_cap_cents integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.referral_rewards;
  v_months integer := p_months;
  v_left integer := p_cap_cents;
  v_each numeric;
  v_use integer;
  v_cents integer;
begin
  if p_months not in (1, 12) then
    raise exception 'A fatura cobre 1 ou 12 mensalidades.' using errcode = 'invalid_parameter_value';
  end if;
  -- Dois avisos da mesma fatura entram em fila.
  perform pg_advisory_xact_lock(hashtextextended('referral_uses:' || p_invoice_id, 0));
  if exists (select 1 from public.referral_uses u where u.invoice_id = p_invoice_id) then
    return (select coalesce(sum(u.amount_cents), 0)::integer from public.referral_uses u where u.invoice_id = p_invoice_id and u.state = 'reservado');
  end if;

  for w in
    select * from public.referral_rewards r
    where r.user_id = private.billing_payer(p_org_id) and r.status = 'pendente' and r.livemode = p_livemode
    order by r.created_at, r.id
    for update
  loop
    exit when v_months <= 0 or v_left <= 0;
    v_each := least(
      case when w.kind = 'percentual' then p_base_cents::numeric * w.value / (100 * p_months) else w.value::numeric end,
      p_base_cents::numeric / p_months
    );
    continue when v_each < 1;
    v_use := least(private.referral_months_left(w), v_months, ceil(v_left / v_each)::integer);
    continue when v_use < 1;
    v_cents := least(round(v_each * v_use)::integer, v_left);
    insert into public.referral_uses (invoice_id, reward_id, org_id, subscription_id, months, amount_cents)
    values (p_invoice_id, w.id, p_org_id, p_subscription_id, v_use, v_cents);
    v_months := v_months - v_use;
    v_left := v_left - v_cents;
  end loop;
  return p_cap_cents - v_left;
end;
$$;

-- A fatura tem desconto nosso sem baixa? (reservado, ou solto e paga depois)
create function public.referral_invoice_open(p_invoice_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.referral_uses u where u.invoice_id = p_invoice_id and u.state <> 'usado') $$;

-- Dá baixa: a fatura foi paga com o desconto (p_used) ou o desconto não valeu e volta para a pessoa.
create function public.referral_settle(p_invoice_id text, p_used boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('referral_uses:' || p_invoice_id, 0));
  if not p_used then
    update public.referral_uses u set state = 'solto' where u.invoice_id = p_invoice_id and u.state = 'reservado';
    return case when found then 'solto' else 'nada' end;
  end if;
  -- A trava no crédito: duas faturas pagas ao mesmo tempo somam certo.
  perform 1 from public.referral_rewards w
    where w.id in (select u.reward_id from public.referral_uses u where u.invoice_id = p_invoice_id) order by w.id for update;
  update public.referral_uses u set state = 'usado', used_at = now() where u.invoice_id = p_invoice_id and u.state <> 'usado';
  if not found then
    return 'nada';
  end if;
  update public.referral_rewards w set status = 'aplicado', applied_at = now()
  where w.status = 'pendente'
    and w.id in (select u.reward_id from public.referral_uses u where u.invoice_id = p_invoice_id)
    and w.months <= (select sum(u.months) from public.referral_uses u where u.reward_id = w.id and u.state = 'usado');
  return 'usado';
end;
$$;

-- A assinatura terminou com a fatura em aberto: o crédito volta.
create function private.tg_subscription_releases_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.provider_subscription_id is distinct from old.provider_subscription_id or not private.provider_alive(new.provider_status) then
    update public.referral_uses u set state = 'solto'
    where u.subscription_id = old.provider_subscription_id and u.state = 'reservado';
  end if;
  return null;
end;
$$;
create trigger org_subscriptions_releases_referral after update on public.org_subscriptions
  for each row when (old.provider_subscription_id is not null)
  execute function private.tg_subscription_releases_referral();

revoke all on function private.billing_payer(uuid) from public, anon, authenticated;
revoke all on function private.referral_months_left(public.referral_rewards) from public, anon, authenticated;
revoke all on function private.tg_invoice_marks_referral() from public, anon, authenticated;
revoke all on function private.tg_subscription_releases_referral() from public, anon, authenticated;
revoke all on function public.referral_credit_open(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.referral_reserve(text, text, uuid, boolean, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.referral_invoice_open(text) from public, anon, authenticated;
revoke all on function public.referral_settle(text, boolean) from public, anon, authenticated;
grant execute on function public.referral_credit_open(text, uuid, boolean) to service_role;
grant execute on function public.referral_reserve(text, text, uuid, boolean, integer, integer, integer) to service_role;
grant execute on function public.referral_invoice_open(text) to service_role;
grant execute on function public.referral_settle(text, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Para a tela
-- ---------------------------------------------------------------------------

-- Os descontos de quem chama. months_open: mensalidades numa fatura ainda não paga; paying: a pessoa paga
-- alguma organização agora (o desconto entra na renovação).
create function public.my_referral_credits()
returns table (id uuid, side text, kind text, value integer, months integer, months_used integer, months_open integer,
               status text, livemode boolean, paying boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.side, w.kind, w.value, w.months,
    coalesce((select sum(u.months) from public.referral_uses u where u.reward_id = w.id and u.state = 'usado'), 0)::integer,
    coalesce((select sum(u.months) from public.referral_uses u where u.reward_id = w.id and u.state = 'reservado'), 0)::integer,
    w.status, w.livemode,
    exists (
      select 1 from public.org_members m join public.org_subscriptions s on s.org_id = m.org_id
      where m.user_id = w.user_id and m.role = 'owner' and s.status = 'ativa' and s.provider_livemode = w.livemode
        and private.provider_alive(s.provider_status) and private.billing_payer(m.org_id) = w.user_id
    ),
    w.created_at
  from public.referral_rewards w
  where w.user_id = auth.uid()
  order by w.created_at desc, w.id
  limit 200
$$;
revoke all on function public.my_referral_credits() from public, anon;
grant execute on function public.my_referral_credits() to authenticated;
