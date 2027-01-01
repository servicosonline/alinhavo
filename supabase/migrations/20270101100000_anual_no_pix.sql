-- Alinhavo · Plano anual pago no Pix (Fase 16.4, docs/19-plano-meio-de-pagamento.md).
--
-- Regras:
--   * O ano no Pix é um pagamento avulso, não uma assinatura no Stripe. Cada pagamento é uma linha de
--     billing_pix_payments (a chave é o PaymentIntent do Stripe) e vale de starts_on até ends_on, os dois
--     dias inteiros, no horário de Brasília. Nada renova sozinho.
--   * Ele NÃO grava em org_subscriptions: um aviso atrasado do cartão não derruba um ano pago, e a função
--     dos assentos e o portal continuam só do cartão. Quem junta os dois é a leitura: cortesia, depois o
--     Pix que cobre hoje, depois a regra de sempre. Venceu, vale o Grátis, sem rotina.
--   * Só a chave de serviço (Edge Function stripe-webhook, com o aviso assinado) grava pagamento. Plano,
--     assentos e datas vão nos dados da página de pagamento, que só o servidor do app cria.
--   * Renovar antes soma 12 meses ao vencimento. Um segundo pagamento, mesmo por engano, também: nenhum some.
--   * Assentos são os pagos. Gente nova além deles só entra depois da diferença paga (kind 'assentos'), que
--     vale até o vencimento. Quem sai deixa o lugar livre; nada é devolvido sozinho.
--   * Devolução inteira (ou contestação) encerra aquele pagamento na hora; a que chega antes do próprio
--     pagamento fica guardada, e ele já nasce devolvido. Devolução parcial só avisa o dono da plataforma.
--   * Cartão e Pix não cobram juntos: begin_checkout recusa um enquanto o outro vale.
--   * Área de testes do Stripe (livemode = false) separada: nunca soma com o pagamento de verdade nem o cobre.

create table public.billing_pix_payments (
  id text primary key check (id ~ '^pi_[A-Za-z0-9_]{1,250}$'),
  -- null = organização apagada depois, ou devolução que chegou antes do pagamento.
  org_id uuid references public.orgs (id) on delete set null,
  livemode boolean not null,
  state text not null default 'pago' check (state in ('pago', 'devolvido')),
  kind text check (kind in ('anual', 'assentos')),
  plan_id text check (plan_id in ('modelista', 'confeccao')),
  -- No 'anual', a equipe do ano; em 'assentos', só os que entraram a mais.
  seats integer check (seats between 0 and 500),
  stylist_seats integer check (stylist_seats between 0 and 500),
  amount_cents integer check (amount_cents > 0),
  refunded_cents integer not null default 0 check (refunded_cents >= 0),
  starts_on date,
  ends_on date,
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint billing_pix_payments_paid_ok check (
    state = 'devolvido'
    or (num_nonnulls(kind, plan_id, seats, stylist_seats, amount_cents, starts_on, ends_on, paid_at) = 8 and ends_on >= starts_on)
  )
);
create index billing_pix_payments_org on public.billing_pix_payments (org_id, ends_on);
alter table public.billing_pix_payments enable row level security;
-- Sem política e sem grant: só as funções do banco.
revoke all on public.billing_pix_payments from anon, authenticated;
select private.ai_guard('public.billing_pix_payments', false);

-- Os avisos de vencimento já dados: um por vencimento e por marco.
create table public.billing_pix_reminders (
  org_id uuid not null references public.orgs (id) on delete cascade,
  livemode boolean not null,
  ends_on date not null,
  days integer not null check (days in (30, 7, 1)),
  sent_at timestamptz not null default now(),
  primary key (org_id, livemode, ends_on, days)
);
alter table public.billing_pix_reminders enable row level security;
revoke all on public.billing_pix_reminders from anon, authenticated;
select private.ai_guard('public.billing_pix_reminders', false);

create function private.today_br() returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Quantos dias antes do vencimento a renovação abre (RENEW_DAYS em apps/web/src/lib/billing/pix.ts).
create function private.pix_renew_days() returns integer language sql immutable set search_path = '' as $$ select 60 $$;

-- O que está pago de hoje em diante, em trechos seguidos com o mesmo número de assentos. O primeiro cobre
-- hoje; sem linha, não há ano pago agora.
create function private.pix_segments(p_org_id uuid, p_livemode boolean)
returns table (starts_on date, ends_on date, plan_id text, seats integer, stylist_seats integer)
language sql
stable
security definer
set search_path = ''
as $$
  with paid as (
    select p.* from public.billing_pix_payments p
    where p.org_id = p_org_id and p.livemode = p_livemode and p.state = 'pago' and p.ends_on >= private.today_br()
  ), marks as (
    select distinct greatest(p.starts_on, private.today_br()) as day from paid p
  ), days as (
    select m.day, lead(m.day) over (order by m.day) as next_day from marks m
  )
  select d.day, least(a.ends_on, d.next_day - 1), a.plan_id,
    (select sum(p.seats)::integer from paid p where d.day between p.starts_on and p.ends_on),
    (select sum(p.stylist_seats)::integer from paid p where d.day between p.starts_on and p.ends_on)
  from days d
  join paid a on a.kind = 'anual' and d.day between a.starts_on and a.ends_on
  where exists (select 1 from paid t where t.kind = 'anual' and private.today_br() between t.starts_on and t.ends_on)
  order by d.day
$$;

-- O ano pago da organização: o que cobre hoje (o de verdade antes do de teste) ou, sem ele, o último que
-- venceu. ends_on já é o fim das renovações pagas.
create function private.pix_last(p_org_id uuid)
returns table (covers boolean, plan_id text, ends_on date, seats integer, stylist_seats integer, livemode boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select private.today_br() between p.starts_on and p.ends_on, p.plan_id,
    (select max(l.ends_on) from public.billing_pix_payments l where l.org_id = p_org_id and l.livemode = p.livemode and l.state = 'pago' and l.kind = 'anual'),
    (select sum(t.seats)::integer from public.billing_pix_payments t
     where t.org_id = p_org_id and t.livemode = p.livemode and t.state = 'pago' and private.today_br() between t.starts_on and t.ends_on),
    (select sum(t.stylist_seats)::integer from public.billing_pix_payments t
     where t.org_id = p_org_id and t.livemode = p.livemode and t.state = 'pago' and private.today_br() between t.starts_on and t.ends_on),
    p.livemode
  from public.billing_pix_payments p
  where p.org_id = p_org_id and p.state = 'pago' and p.kind = 'anual' and p.starts_on <= private.today_br()
  order by private.today_br() <= p.ends_on desc, p.livemode desc, p.ends_on desc
  limit 1
$$;

revoke all on function private.today_br() from public, anon, authenticated;
revoke all on function private.pix_renew_days() from public, anon, authenticated;
revoke all on function private.pix_segments(uuid, boolean) from public, anon, authenticated;
revoke all on function private.pix_last(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- O plano de agora, com o Pix
-- ---------------------------------------------------------------------------

create or replace function private.subscription_status_now(s public.org_subscriptions)
returns public.subscription_status
language sql
stable
set search_path = ''
as $$
  select (case
    when s.status = 'cortesia' then 'cortesia'
    when x.covers then 'ativa'
    when s.status = 'trial' and s.trial_ends_at <= now() then 'vencida'
    when s.status = 'ativa' and s.past_due_since + private.payment_grace() <= now() then 'vencida'
    -- Cancelou o cartão, depois pagou no Pix e o ano acabou: o que venceu foi o Pix.
    when s.status = 'cancelada' and x.ends_on >= coalesce((s.current_period_end at time zone 'America/Sao_Paulo')::date, '-infinity') then 'vencida'
    else s.status::text
  end)::public.subscription_status
  from (select 1) o left join lateral private.pix_last(s.org_id) x on true
$$;

-- O plano de agora: o do Pix que cobre hoje (ou do que acabou de vencer), senão o da assinatura.
create function private.subscription_plan_now(s public.org_subscriptions)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when s.status <> 'cortesia' and (x.covers or (s.status <> 'ativa' and private.subscription_status_now(s) = 'vencida')) then coalesce(x.plan_id, s.plan_id)
    else s.plan_id
  end
  from (select 1) o left join lateral private.pix_last(s.org_id) x on true
$$;
revoke all on function private.subscription_plan_now(public.org_subscriptions) from public, anon, authenticated;

create or replace function private.org_plan(p_org_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    -- Teste sem prazo gravado não vale, como antes.
    select case
      when private.subscription_status_now(s) in ('ativa', 'cortesia') then private.subscription_plan_now(s)
      when private.subscription_status_now(s) = 'trial' and s.trial_ends_at is not null then s.plan_id
      else 'gratis'
    end
    from public.org_subscriptions s
    where s.org_id = p_org_id
  ), 'gratis');
$$;

-- Ganha paid_until: o último dia do ano pago no Pix (ou o dia em que ele venceu); null = não é Pix.
drop function public.org_plan_status(uuid);
create function public.org_plan_status(p_org_id uuid)
returns table (plan_id text, status public.subscription_status, trial_ends_at timestamptz, days_left integer, seats integer,
               payment_due_at timestamptz, billing text, paid_until date)
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.subscription_plan_now(s),
    n.status,
    s.trial_ends_at,
    case when n.status <> 'ativa' and s.status = 'trial' then greatest(0, ceil(extract(epoch from (s.trial_ends_at - now())) / 86400)::integer) end,
    case when n.pix then coalesce(x.seats, s.seats) else s.seats end,
    case when s.status = 'ativa' and not n.pix then s.past_due_since + private.payment_grace() end,
    case when n.pix then 'anual' else s.billing end,
    case when n.pix then x.ends_on end
  from public.org_subscriptions s
  left join lateral private.pix_last(s.org_id) x on true
  cross join lateral (
    select private.subscription_status_now(s) as status,
      -- Vale o Pix: cobre hoje, ou foi ele que venceu (e não o cartão atrasado).
      coalesce(s.status <> 'cortesia' and (x.covers or (x.ends_on is not null and s.status <> 'ativa' and private.subscription_status_now(s) = 'vencida')), false) as pix
  ) n
  where s.org_id = p_org_id and private.is_org_member(p_org_id)
$$;
revoke all on function public.org_plan_status(uuid) from public, anon;
grant execute on function public.org_plan_status(uuid) to authenticated;

-- As quatro abaixo são iguais às de antes, com o plano e o status de agora vindo das funções acima.
create or replace function private.notification_visible(p_audience text, p_value text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_audience
    when 'todos' then auth.uid() is not null
    when 'pessoa' then p_value = auth.uid()::text
    when 'org' then exists (select 1 from public.org_members m where m.user_id = auth.uid() and m.org_id::text = p_value)
    when 'plano' then exists (
      select 1 from public.org_members m join public.org_subscriptions s on s.org_id = m.org_id
      where m.user_id = auth.uid() and private.subscription_plan_now(s) = p_value
    )
    when 'status' then exists (
      select 1 from public.org_members m join public.org_subscriptions s on s.org_id = m.org_id
      where m.user_id = auth.uid()
        and private.subscription_status_now(s)::text = p_value
    )
    else false
  end
$$;

create or replace function public.platform_clients()
returns table (
  id uuid, name text, created_at timestamptz, thumbnail_path text,
  plan_id text, status public.subscription_status, trial_ends_at timestamptz,
  full_seats integer, stylist_seats integer, reader_seats integer,
  last_activity timestamptz, actions_30d integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform();
  return query
  select
    o.id, o.name, o.created_at, o.thumbnail_path,
    private.subscription_plan_now(s),
    private.subscription_status_now(s),
    s.trial_ends_at,
    (select count(*)::integer from public.org_members m where m.org_id = o.id and m.role in ('owner', 'admin', 'modelista')),
    (select count(*)::integer from public.org_members m where m.org_id = o.id and m.role = 'estilista'),
    (select count(*)::integer from public.org_members m where m.org_id = o.id and m.role = 'leitura'),
    (select max(a.created_at) from public.activity_log a where a.org_id = o.id),
    (select count(*)::integer from public.activity_log a where a.org_id = o.id and a.created_at > now() - interval '30 days')
  from public.orgs o
  left join public.org_subscriptions s on s.org_id = o.id
  order by o.created_at desc;
end;
$$;

create or replace function public.platform_client(p_org_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.require_platform();
  select jsonb_build_object(
    'id', o.id,
    'name', o.name,
    'created_at', o.created_at,
    'thumbnail_path', o.thumbnail_path,
    'plan', (select jsonb_build_object('plan_id', private.subscription_plan_now(s),
                                                 'status', case when x.ends_on is null then s.status else private.subscription_status_now(s) end,
                                                 'paid_until', x.ends_on, 'trial_ends_at', s.trial_ends_at, 'seats', s.seats,
                                                 'payment_due_at', case when s.status = 'ativa' then s.past_due_since + private.payment_grace() end)
             from public.org_subscriptions s left join lateral private.pix_last(s.org_id) x on true where s.org_id = o.id),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'email', u.email, 'role', m.role, 'joined_at', m.created_at,
        'last_activity', (select max(a.created_at) from public.activity_log a where a.org_id = o.id and a.user_id = m.user_id)
      ) order by array_position(array['owner', 'admin', 'modelista', 'estilista', 'leitura']::text[], m.role::text), m.created_at)
      from public.org_members m join auth.users u on u.id = m.user_id where m.org_id = o.id
    ), '[]'::jsonb),
    'usage', coalesce((
      select jsonb_object_agg(x.action, x.n) from (
        select a.action, count(*)::integer as n from public.activity_log a
        where a.org_id = o.id and a.created_at > now() - interval '30 days' group by a.action
      ) x
    ), '{}'::jsonb),
    'ai', coalesce((
      select jsonb_object_agg(x.kind, jsonb_build_object('n', x.n, 'input_tokens', x.inp, 'output_tokens', x.outp)) from (
        select g.kind, count(*)::integer as n, coalesce(sum(g.input_tokens), 0)::bigint as inp, coalesce(sum(g.output_tokens), 0)::bigint as outp
        from public.ai_generations g
        where g.org_id = o.id and g.status <> 'erro' and g.created_at > now() - interval '30 days' group by g.kind
      ) x
    ), '{}'::jsonb),
    'activity', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'meta', a.meta, 'email', u.email, 'created_at', a.created_at) order by a.id desc)
      from (select * from public.activity_log a2 where a2.org_id = o.id order by a2.id desc limit 25) a
      left join auth.users u on u.id = a.user_id
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role, 'token', i.token, 'expires_at', i.expires_at) order by i.created_at desc)
      from public.invites i where i.org_id = o.id and i.accepted_at is null and i.expires_at > now()
    ), '[]'::jsonb)
  ) into v
  from public.orgs o where o.id = p_org_id;
  return v;
end;
$$;

create or replace function public.platform_set_subscription(p_org_id uuid, p_status public.subscription_status, p_trial_days integer default null, p_plan_id text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform(true);
  if p_status = 'trial' and (p_trial_days is null or p_trial_days < 1 or p_trial_days > 90) then
    raise exception 'Para o teste, escolha de 1 a 90 dias a partir de hoje.' using errcode = 'invalid_parameter_value';
  end if;
  if p_status = 'vencida' then
    raise exception 'Vencida é calculada pelo prazo do teste; não se marca à mão.' using errcode = 'invalid_parameter_value';
  end if;
  -- O ano pago no Pix vale por cima da linha da assinatura: mudar só ela não teria efeito nenhum.
  if p_status <> 'cortesia' and exists (select 1 from private.pix_last(p_org_id) x where x.covers) then
    raise exception 'Esta organização tem um ano pago no Pix. Para encerrar antes, devolva o pagamento no Stripe: o plano cai sozinho.' using errcode = 'invalid_parameter_value';
  end if;
  insert into public.org_subscriptions (org_id, plan_id, status, trial_ends_at)
  values (
    p_org_id,
    coalesce(p_plan_id, 'confeccao'),
    p_status,
    case when p_status = 'trial' then now() + make_interval(days => p_trial_days) end
  )
  on conflict (org_id) do update set
    status = excluded.status,
    trial_ends_at = excluded.trial_ends_at,
    -- Mudança feita à mão vale na hora; se o Stripe ainda acusar atraso, o próximo aviso conta de novo.
    past_due_since = null,
    plan_id = coalesce(p_plan_id, public.org_subscriptions.plan_id);
  perform private.platform_log('plano_mudou', p_org_id, null, jsonb_build_object('status', p_status, 'dias', p_trial_days, 'plano', p_plan_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Preço fundador: a vaga também nasce do ano pago no Pix
-- ---------------------------------------------------------------------------

create function private.grant_founder(p_org_id uuid, p_livemode boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
  v_name text;
begin
  -- Um pagamento por vez: dois ao mesmo tempo não pegam a mesma vaga nem passam do limite.
  perform pg_advisory_xact_lock(hashtext('billing_founders'));
  if exists (select 1 from public.billing_founders f where f.org_id = p_org_id and f.livemode = p_livemode) then
    return;
  end if;
  select count(*) + 1 into v_number from public.billing_founders f where f.livemode = p_livemode;
  if v_number > private.founder_slots() then
    return;
  end if;
  insert into public.billing_founders (livemode, number, org_id, until)
  values (p_livemode, v_number, p_org_id, now() + private.founder_term());
  if p_livemode then
    select o.name into v_name from public.orgs o where o.id = p_org_id;
    perform private.notify_billing_problem(
      'Cliente fundador ' || v_number || ' de ' || private.founder_slots(),
      v_name || ' assinou e mantém o preço de lançamento por 12 meses.'
        || case when v_number = private.founder_slots() then ' Foi a última vaga: tire a oferta da página de preços.' else '' end
    );
  end if;
end;
$$;
revoke all on function private.grant_founder(uuid, boolean) from public, anon, authenticated;

create or replace function private.tg_billing_founder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.grant_founder(new.org_id, new.provider_livemode);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- O pagamento chega (Edge Function stripe-webhook)
-- ---------------------------------------------------------------------------

-- p_until: só em 'assentos', o vencimento que entrou na conta da diferença; p_from: o primeiro dia dela.
create function public.apply_pix_payment(
  p_id text,
  p_livemode boolean,
  p_org_id uuid,
  p_kind text,
  p_plan_id text,
  p_seats integer,
  p_stylist_seats integer,
  p_from date,
  p_until date,
  p_amount_cents integer,
  p_currency text,
  p_customer_id text,
  p_paid_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.org_subscriptions;
  v_org uuid;
  v_old public.billing_pix_payments;
  v_day date := (p_paid_at at time zone 'America/Sao_Paulo')::date;
  v_start date;
  v_end date;
  v_problem text;
begin
  -- A trava da organização vem antes de tudo: pagamentos, devoluções e entrada de gente entram em fila.
  select * into v from public.org_subscriptions s where s.org_id = p_org_id for update;
  v_org := v.org_id;
  -- E a do próprio pagamento: a devolução dele pode estar chegando agora.
  perform pg_advisory_xact_lock(hashtextextended('pix:' || p_id, 0));

  select * into v_old from public.billing_pix_payments p where p.id = p_id;
  if v_old.kind is not null then
    return 'repetido';
  end if;

  -- A nota é devida pelo dinheiro que entrou, libere ele um plano ou não. Uma vez só: a chave é o pagamento.
  perform public.record_billing_invoice(p_id, v_org, p_customer_id, null, null, p_amount_cents, p_currency,
    case when p_kind = 'assentos' then 'pix_assentos' else 'pix_anual' end, p_livemode, p_paid_at);

  if p_kind = 'assentos' then
    v_start := greatest(v_day, p_from);
    v_end := p_until;
  else
    -- Renovação (ou segundo pagamento): começa no dia seguinte ao que já está pago.
    select greatest(v_day, max(p.ends_on) + 1) into v_start from public.billing_pix_payments p
    where p.org_id = v_org and p.livemode = p_livemode and p.state = 'pago' and p.kind = 'anual';
    v_end := (v_start + interval '12 months')::date - 1;
  end if;

  insert into public.billing_pix_payments as p
    (id, org_id, livemode, state, kind, plan_id, seats, stylist_seats, amount_cents, starts_on, ends_on, paid_at)
  values (p_id, v_org, p_livemode, 'pago', p_kind, p_plan_id, p_seats, p_stylist_seats, p_amount_cents, v_start, v_end, p_paid_at)
  -- Só chega aqui a devolução que veio antes: o pagamento entra, mas já devolvido.
  on conflict (id) do update set org_id = excluded.org_id, kind = excluded.kind, plan_id = excluded.plan_id, seats = excluded.seats,
    stylist_seats = excluded.stylist_seats, amount_cents = excluded.amount_cents, starts_on = excluded.starts_on, ends_on = excluded.ends_on, paid_at = excluded.paid_at;

  -- A página de pagamento cumpriu o papel dela.
  delete from public.org_checkouts c where c.org_id = v_org;
  if v_old.state = 'devolvido' then
    perform public.referral_refund(p_id);
    return 'devolvido';
  end if;
  if v_org is null then
    v_problem := 'ela não é de nenhuma organização nossa (ou foi apagada)';
  elsif v.status = 'cortesia' then
    v_problem := 'a organização é cortesia';
  else
    if p_kind = 'anual' then
      perform private.grant_founder(v_org, p_livemode);
    end if;
    if private.provider_alive(v.provider_status) and v.provider_livemode = p_livemode then
      v_problem := 'a organização também tem uma assinatura aberta no cartão (cobrança em dobro)';
    elsif p_kind = 'assentos' and not exists (select 1 from private.pix_segments(v_org, p_livemode)) then
      v_problem := 'são assentos a mais, e a organização não tem um ano pago agora';
    end if;
  end if;
  if v_problem is not null then
    perform private.notify_billing_problem('Pix pago que precisa de conferência',
      'O pagamento ' || p_id || ' entrou, mas ' || v_problem || '. Confira no painel do Stripe se é caso de devolver.');
  end if;
  return case when v_org is null then 'sem-organizacao' when v_problem is not null then 'conferir' else 'aplicado' end;
end;
$$;

-- Devolução ou contestação. p_pix: o aviso diz que foi Pix; sem isso e sem o pagamento conhecido, a cobrança é
-- de cartão e segue o caminho de sempre ('outro'). p_full: voltou o valor inteiro.
create function public.refund_pix_payment(p_id text, p_livemode boolean, p_pix boolean, p_full boolean, p_refunded_cents integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.billing_pix_payments;
  v_next record;
  v_start date;
  v_end date;
  v_shift boolean := false;
begin
  -- A mesma ordem de travas do pagamento: organização, depois o pagamento.
  select * into v from public.billing_pix_payments p where p.id = p_id;
  perform 1 from public.org_subscriptions s where s.org_id = v.org_id for update;
  perform pg_advisory_xact_lock(hashtextextended('pix:' || p_id, 0));
  select * into v from public.billing_pix_payments p where p.id = p_id for update;
  if v.id is null then
    if not p_pix then
      return 'outro';
    end if;
    if not p_full then
      return 'parcial';
    end if;
    insert into public.billing_pix_payments (id, livemode, state, refunded_cents, refunded_at) values (p_id, p_livemode, 'devolvido', coalesce(p_refunded_cents, 0), now());
    return 'guardado';
  end if;
  if v.state = 'devolvido' then
    return 'repetido';
  end if;
  if not p_full then
    if coalesce(p_refunded_cents, 0) > v.refunded_cents then
      update public.billing_pix_payments p set refunded_cents = p_refunded_cents where p.id = p_id;
      perform private.notify_billing_problem('Devolução parcial de um Pix',
        'Parte do pagamento ' || p_id || ' foi devolvida. O plano não mudou: só a devolução inteira encerra o período pago.');
    end if;
    return 'parcial';
  end if;

  update public.billing_pix_payments p set state = 'devolvido', refunded_at = now(), refunded_cents = v.amount_cents where p.id = p_id;
  perform public.referral_refund(p_id);
  if v.kind = 'anual' and v.org_id is not null then
    -- As renovações pagas depois deste ano andam para a frente, para não sobrar um buraco sem plano.
    v_start := greatest(v.starts_on, private.today_br());
    for v_next in
      select p.id, p.starts_on from public.billing_pix_payments p
      where p.org_id = v.org_id and p.livemode = v.livemode and p.state = 'pago' and p.kind = 'anual' and p.starts_on > v.ends_on
      order by p.starts_on
    loop
      v_shift := true;
      update public.billing_pix_payments p set starts_on = v_start, ends_on = (v_start + interval '12 months')::date - 1 where p.id = v_next.id
      returning p.ends_on + 1 into v_start;
    end loop;
    -- Assento a mais não vale além do fim do que ficou pago.
    select max(p.ends_on) into v_end from public.billing_pix_payments p
    where p.org_id = v.org_id and p.livemode = v.livemode and p.state = 'pago' and p.kind = 'anual';
    if v_shift then
      update public.billing_pix_payments p set starts_on = least(p.starts_on, v_end), ends_on = v_end
      where p.org_id = v.org_id and p.livemode = v.livemode and p.state = 'pago' and p.kind = 'assentos' and p.ends_on > v_end;
    end if;
  end if;
  perform private.notify_billing_problem('Pix devolvido',
    'O pagamento ' || p_id || ' foi devolvido, e o que ele pagava deixou de valer.'
      || case when v.kind = 'anual' then ' Confira se a organização tem assentos pagos à parte que também precisam de devolução.' else '' end);
  return 'devolvido';
end;
$$;

revoke all on function public.apply_pix_payment(text, boolean, uuid, text, text, integer, integer, date, date, integer, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.refund_pix_payment(text, boolean, boolean, boolean, integer) from public, anon, authenticated;
grant execute on function public.apply_pix_payment(text, boolean, uuid, text, text, integer, integer, date, date, integer, text, text, timestamptz) to service_role;
grant execute on function public.refund_pix_payment(text, boolean, boolean, boolean, integer) to service_role;

-- Assinatura no cartão que entrou com um ano pago no Pix: há cobrança em dobro, e alguém precisa olhar.
create function private.tg_subscription_over_pix()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.pix_segments(new.org_id, new.provider_livemode)) then
    perform private.notify_billing_problem('Assinatura no cartão com ano pago no Pix',
      'A assinatura ' || new.provider_subscription_id || ' entrou numa organização que já tem um ano pago no Pix (cobrança em dobro). Confira no painel do Stripe.');
  end if;
  return null;
end;
$$;
revoke all on function private.tg_subscription_over_pix() from public, anon, authenticated;
create trigger org_subscriptions_over_pix after update on public.org_subscriptions
  for each row when (new.status = 'ativa' and new.provider_subscription_id is distinct from old.provider_subscription_id)
  execute function private.tg_subscription_over_pix();

-- ---------------------------------------------------------------------------
-- Antes de pagar
-- ---------------------------------------------------------------------------

-- Igual à de antes para o cartão; p_method 'pix' (o ano) e 'pix-assentos' (a diferença da equipe). O valor
-- padrão mantém o app de antes funcionando.
drop function public.begin_checkout(uuid, boolean);
create function public.begin_checkout(p_org_id uuid, p_livemode boolean, p_method text default 'cartao')
returns table (customer_id text, session_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.org_subscriptions;
  v_until date;
begin
  if auth.uid() is null or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização assina o plano.' using errcode = 'insufficient_privilege';
  end if;
  if p_method is null or p_method not in ('cartao', 'pix', 'pix-assentos') then
    raise exception 'Escolha a forma de pagamento.' using errcode = 'invalid_parameter_value';
  end if;
  select * into v from public.org_subscriptions s where s.org_id = p_org_id;
  if v.status = 'cortesia' then
    raise exception 'Esta organização tem o plano de cortesia: não há o que pagar.' using errcode = 'invalid_parameter_value';
  end if;
  -- Uma assinatura da área de testes não impede a de verdade.
  if (v.status = 'ativa' or private.provider_alive(v.provider_status)) and not (v.provider_livemode is false and p_livemode) then
    raise exception 'Esta organização já tem uma assinatura. Cuide dela na página da assinatura.' using errcode = 'invalid_parameter_value';
  end if;
  select max(g.ends_on) into v_until from private.pix_segments(p_org_id, p_livemode) g;
  if p_method = 'cartao' and v_until is not null then
    raise exception 'O plano já está pago no Pix até %. Depois desse dia dá para assinar no cartão.', to_char(v_until, 'DD/MM/YYYY') using errcode = 'invalid_parameter_value';
  end if;
  if p_method = 'pix' and v_until > private.today_br() + private.pix_renew_days() then
    raise exception 'O plano já está pago até %. A renovação abre % dias antes.', to_char(v_until, 'DD/MM/YYYY'), private.pix_renew_days() using errcode = 'invalid_parameter_value';
  end if;
  if p_method = 'pix-assentos' and v_until is null then
    raise exception 'Esta organização não tem um ano pago no Pix. Atualize a página.' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (
    select 1 from public.org_billing_details d where d.org_id = p_org_id and private.billing_country_open(d.country)
  ) then
    raise exception 'Preencha os dados da nota antes de pagar.' using errcode = 'invalid_parameter_value';
  end if;
  return query select
    case when v.provider_livemode = p_livemode then v.provider_customer_id end,
    (select c.session_id from public.org_checkouts c where c.org_id = p_org_id);
end;
$$;
revoke all on function public.begin_checkout(uuid, boolean, text) from public, anon;
grant execute on function public.begin_checkout(uuid, boolean, text) to authenticated;

-- O que está pago no Pix de hoje em diante, para o dono: a tela e a conta da diferença saem daqui.
create function public.billing_pix(p_org_id uuid, p_livemode boolean)
returns table (starts_on date, ends_on date, plan_id text, seats integer, stylist_seats integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização cuida da assinatura.' using errcode = 'insufficient_privilege';
  end if;
  return query select g.starts_on, g.ends_on, g.plan_id, g.seats, g.stylist_seats from private.pix_segments(p_org_id, p_livemode) g;
end;
$$;
revoke all on function public.billing_pix(uuid, boolean) from public, anon;
grant execute on function public.billing_pix(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- A equipe cabe no que está pago
-- ---------------------------------------------------------------------------

-- Só recusa o que AUMENTA a ocupação: a equipe pode já estar maior que o pago (alguém entrou com o pagamento
-- aberto), e diminuir precisa continuar possível. A Estilista pode ocupar um assento cheio vago.
create function private.tg_member_fits_pix()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pix record;
  v record;
  v_full integer;
  v_total integer;
begin
  if tg_op = 'UPDATE' and new.role = old.role then
    return null;
  end if;
  select * into v_pix from private.pix_last(new.org_id) x where x.covers;
  if v_pix is null then
    return null;
  end if;
  -- Dois convites aceitos ao mesmo tempo para o mesmo lugar: o segundo espera e conta o primeiro.
  perform 1 from public.org_subscriptions s where s.org_id = new.org_id and s.status <> 'cortesia' for update;
  if not found then
    return null;
  end if;
  for v in select g.*, t.full_seats as full_now, t.full_seats + t.stylist_seats as total_now
    from private.pix_segments(new.org_id, v_pix.livemode) g cross join lateral private.team_seats(new.org_id, g.plan_id) t
  loop
    -- O que esta mudança somou, na regra de assento deste plano.
    v_full := private.seat_weight(new.role, v.plan_id, true) - case when tg_op = 'UPDATE' then private.seat_weight(old.role, v.plan_id, true) else 0 end;
    v_total := private.seat_weight(new.role, v.plan_id, false) - case when tg_op = 'UPDATE' then private.seat_weight(old.role, v.plan_id, false) else 0 end;
    if (v_full > 0 and v.full_now > v.seats) or (v_total > 0 and v.total_now > v.seats + v.stylist_seats) then
      raise exception 'Falta um assento para esta pessoa. O ano foi pago no Pix, e o dono da organização libera o lugar pagando a diferença na página da assinatura.'
        using errcode = 'program_limit_exceeded';
    end if;
  end loop;
  return null;
end;
$$;

-- Quanto um papel ocupa: assento cheio (p_full) ou qualquer assento. A mesma regra de private.team_seats.
create function private.seat_weight(p_role public.org_role, p_plan_id text, p_full boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_role in ('owner', 'admin', 'modelista') then 1
    when p_role = 'estilista' and (not p_full or p_plan_id <> 'confeccao') then 1
    else 0
  end
$$;
revoke all on function private.tg_member_fits_pix() from public, anon, authenticated;
revoke all on function private.seat_weight(public.org_role, text, boolean) from public, anon, authenticated;
create trigger org_members_fits_pix after insert or update of role on public.org_members
  for each row execute function private.tg_member_fits_pix();

-- ---------------------------------------------------------------------------
-- Avisos de vencimento
-- ---------------------------------------------------------------------------

-- Chamada pela Edge Function stripe-assentos (o Cron que já existe, a cada minuto). Cada marco sai uma vez por
-- vencimento; se o Cron ficar dias parado, sai só o mais perto. Renovou: o vencimento muda e não há aviso.
create function public.remind_pix_due(p_livemode boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_count integer := 0;
begin
  for v in
    select d.org_id, d.ends_on, o.name, case when d.ends_on - private.today_br() <= 1 then 1 when d.ends_on - private.today_br() <= 7 then 7 else 30 end as days
    from (
      select p.org_id, max(p.ends_on) as ends_on from public.billing_pix_payments p
      where p.livemode = p_livemode and p.state = 'pago' and p.kind = 'anual' and p.org_id is not null
      group by p.org_id
    ) d
    join public.orgs o on o.id = d.org_id
    join public.org_subscriptions s on s.org_id = d.org_id and s.status <> 'cortesia'
    where d.ends_on between private.today_br() and private.today_br() + 30
  loop
    insert into public.billing_pix_reminders (org_id, livemode, ends_on, days) values (v.org_id, p_livemode, v.ends_on, v.days) on conflict do nothing;
    if found then
      v_count := v_count + 1;
      perform private.notify_user(m.user_id,
        case when v.ends_on = private.today_br() then 'O plano anual vence hoje'
             when v.ends_on = private.today_br() + 1 then 'O plano anual vence amanhã'
             else 'O plano anual vence em ' || (v.ends_on - private.today_br()) || ' dias' end,
        'O ano de ' || v.name || ' pago no Pix vale até ' || to_char(v.ends_on, 'DD/MM/YYYY')
          || ' e não renova sozinho. Renovando antes, os dias que faltam continuam valendo; sem renovar, a organização passa para o Grátis, sem apagar nada.',
        '/painel/' || v.org_id || '/assinar')
      from public.org_members m where m.org_id = v.org_id and m.role = 'owner';
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.remind_pix_due(boolean) from public, anon, authenticated;
grant execute on function public.remind_pix_due(boolean) to service_role;
