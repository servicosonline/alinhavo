-- Alinhavo · Vida da assinatura (Fase 16.3, docs/19-plano-meio-de-pagamento.md).
--
-- Regras:
--   * Pagamento que falha (past_due no Stripe) tem 15 dias de tolerância (decisão do Paulo,
--     22/12/2026), contados do primeiro atraso (past_due_since). Nesse prazo o plano continua e
--     o dono é avisado; depois vale o Grátis, sem apagar nada. A conta é feita na leitura, como a
--     do teste vencido: não depende de rotina. Pagou, volta na hora.
--   * O STATUS DE AGORA sai sempre de private.subscription_status_now: 'vencida' = teste ou
--     tolerância com o prazo passado.
--   * Assentos acompanham a equipe: claim_seat_syncs compara a equipe de agora com o que é
--     cobrado e entrega a diferença à Edge Function stripe-assentos (Supabase Cron, a cada
--     minuto). Não há marcador: qualquer caminho que mude a equipe (convite, papel, saída, conta
--     apagada, superadmin) aparece na comparação. Aceitar um convite nunca espera o Stripe.
--   * Com pagamento atrasado os assentos não mudam: a diferença contaria dias não pagos. Quando
--     o pagamento entra, a comparação acerta tudo.

alter table public.org_subscriptions
  add column past_due_since timestamptz,
  add column seat_sync_attempts integer not null default 0,
  add column seat_sync_after timestamptz;

comment on column public.org_subscriptions.past_due_since is 'Primeiro atraso do pagamento em aberto; null = em dia.';

-- Quem já estivesse atrasado começa a contar da última leitura.
update public.org_subscriptions set past_due_since = provider_observed_at where provider_status = 'past_due' and status = 'ativa';

-- A mesma tolerância de PAYMENT_GRACE_DAYS em apps/web/src/lib/account.ts.
create function private.payment_grace()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '15 days' $$;

create function private.subscription_status_now(s public.org_subscriptions)
returns public.subscription_status
language sql
stable
set search_path = ''
as $$
  select (case
    when s.status = 'trial' and s.trial_ends_at <= now() then 'vencida'
    when s.status = 'ativa' and s.past_due_since + private.payment_grace() <= now() then 'vencida'
    else s.status::text
  end)::public.subscription_status
$$;

revoke all on function private.payment_grace() from public, anon, authenticated;
revoke all on function private.subscription_status_now(public.org_subscriptions) from public, anon, authenticated;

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
      when private.subscription_status_now(s) in ('ativa', 'cortesia') then s.plan_id
      when private.subscription_status_now(s) = 'trial' and s.trial_ends_at is not null then s.plan_id
      else 'gratis'
    end
    from public.org_subscriptions s
    where s.org_id = p_org_id
  ), 'gratis');
$$;

-- Ganha o fim da tolerância (null = em dia) e o ciclo da cobrança.
drop function public.org_plan_status(uuid);
create function public.org_plan_status(p_org_id uuid)
returns table (plan_id text, status public.subscription_status, trial_ends_at timestamptz, days_left integer, seats integer,
               payment_due_at timestamptz, billing text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.plan_id,
    private.subscription_status_now(s),
    s.trial_ends_at,
    case when s.status = 'trial' then greatest(0, ceil(extract(epoch from (s.trial_ends_at - now())) / 86400)::integer) end,
    s.seats,
    case when s.status = 'ativa' then s.past_due_since + private.payment_grace() end,
    s.billing
  from public.org_subscriptions s
  where s.org_id = p_org_id and private.is_org_member(p_org_id)
$$;

revoke all on function public.org_plan_status(uuid) from public, anon;
grant execute on function public.org_plan_status(uuid) to authenticated;

-- Iguais às de antes, com o status de agora vindo da função acima.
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
      where m.user_id = auth.uid() and s.plan_id = p_value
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
    s.plan_id,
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
    'plan', (select jsonb_build_object('plan_id', s.plan_id, 'status', s.status, 'trial_ends_at', s.trial_ends_at, 'seats', s.seats,
                                                 'payment_due_at', case when s.status = 'ativa' then s.past_due_since + private.payment_grace() end)
             from public.org_subscriptions s where s.org_id = o.id),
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

-- Igual à de antes, com o começo do atraso e o aviso ao dono (uma vez por atraso).
create or replace function public.apply_billing_subscription(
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
  v_past_due timestamptz;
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
    -- O prazo conta do primeiro atraso desta assinatura; voltou a pagar, zera.
    v_past_due := case
      when p_provider_status is distinct from 'past_due' then null
      when v.provider_subscription_id = p_subscription_id then coalesce(v.past_due_since, p_observed_at)
      else p_observed_at
    end;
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
      provider_observed_at = p_observed_at,
      past_due_since = v_past_due
    where s.org_id = v.org_id;
    if v_past_due is not null and (v.past_due_since is null or v.provider_subscription_id is distinct from p_subscription_id) then
      perform private.notify_user(
        m.user_id,
        'O pagamento da assinatura não passou',
        'A cobrança de ' || o.name || ' foi recusada. O plano continua até '
          || to_char((v_past_due + private.payment_grace()) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
          || '; depois a organização passa para o Grátis, sem apagar nada. Confira o cartão na página da assinatura.',
        '/painel/' || o.id || '/assinar'
      )
      from public.org_members m join public.orgs o on o.id = m.org_id
      where m.org_id = v.org_id and m.role = 'owner';
    end if;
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

-- Igual à de antes, com o recado novo.
create or replace function public.begin_checkout(p_org_id uuid, p_livemode boolean)
returns table (customer_id text, session_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.org_subscriptions;
begin
  if auth.uid() is null or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização assina o plano.' using errcode = 'insufficient_privilege';
  end if;
  select * into v from public.org_subscriptions s where s.org_id = p_org_id;
  if v.status = 'cortesia' then
    raise exception 'Esta organização tem o plano de cortesia: não há o que pagar.' using errcode = 'invalid_parameter_value';
  end if;
  -- Uma assinatura da área de testes não impede a de verdade.
  if (v.status = 'ativa' or private.provider_alive(v.provider_status)) and not (v.provider_livemode is false and p_livemode) then
    raise exception 'Esta organização já tem uma assinatura. Cuide dela na página da assinatura.' using errcode = 'invalid_parameter_value';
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

-- ---------------------------------------------------------------------------
-- O dono cuida da assinatura
-- ---------------------------------------------------------------------------

-- Os ids no Stripe, só para o dono: o servidor do app abre o portal e troca o plano com eles, e
-- confere no Stripe que a assinatura é desta organização. Sem linha = nunca assinou neste modo.
create function public.billing_account(p_org_id uuid, p_livemode boolean)
returns table (customer_id text, subscription_id text, provider_status text, alive boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização cuida da assinatura.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.provider_customer_id, s.provider_subscription_id, s.provider_status, private.provider_alive(s.provider_status)
  from public.org_subscriptions s
  where s.org_id = p_org_id and s.provider_customer_id is not null and s.provider_livemode = p_livemode;
end;
$$;

revoke all on function public.billing_account(uuid, boolean) from public, anon;
grant execute on function public.billing_account(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Assentos que acompanham a equipe
-- ---------------------------------------------------------------------------

-- Quem ocupa assento, por tipo (a mesma regra de teamSeats em apps/web/src/lib/invite-price.ts).
create function private.team_seats(p_org_id uuid, p_plan_id text)
returns table (full_seats integer, stylist_seats integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    greatest(1, count(*) filter (where m.role in ('owner', 'admin', 'modelista') or (m.role = 'estilista' and p_plan_id <> 'confeccao')))::integer,
    (count(*) filter (where m.role = 'estilista' and p_plan_id = 'confeccao'))::integer
  from public.org_members m where m.org_id = p_org_id
$$;

revoke all on function private.team_seats(uuid, text) from public, anon, authenticated;

-- As assinaturas em dia cuja cobrança não bate com a equipe. Cada entrega vale 2 min e o prazo
-- dobra a cada falha, até 12 h. Devolve as pessoas, não os assentos: quem converte é a Edge
-- Function, pelo plano que está no Stripe naquele momento.
create function public.claim_seat_syncs(p_livemode boolean, p_limit integer default 20)
returns table (org_id uuid, subscription_id text, full_people integer, stylists integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    select s.org_id as id
    from public.org_subscriptions s cross join lateral private.team_seats(s.org_id, s.plan_id) t
    where s.status = 'ativa' and s.provider_status in ('active', 'trialing') and s.provider_livemode = p_livemode
      and (s.seats, s.stylist_seats) is distinct from (t.full_seats, t.stylist_seats)
      and (s.seat_sync_after is null or s.seat_sync_after <= now())
    order by s.seat_sync_after nulls first
    limit greatest(1, least(coalesce(p_limit, 20), 50))
    for update of s skip locked
  ), taken as (
    update public.org_subscriptions s set
      seat_sync_attempts = s.seat_sync_attempts + 1,
      seat_sync_after = now() + least(interval '2 minutes' * power(2, least(s.seat_sync_attempts, 10)), interval '12 hours')
    from due where s.org_id = due.id
    returning s.org_id, s.provider_subscription_id
  )
  select k.org_id, k.provider_subscription_id,
    (select count(*)::integer from public.org_members m where m.org_id = k.org_id and m.role in ('owner', 'admin', 'modelista')),
    (select count(*)::integer from public.org_members m where m.org_id = k.org_id and m.role = 'estilista')
  from taken k;
end;
$$;

create function public.finish_seat_sync(p_org_id uuid, p_ok boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.org_subscriptions;
begin
  if p_ok then
    update public.org_subscriptions s set seat_sync_attempts = 0, seat_sync_after = null where s.org_id = p_org_id;
    return;
  end if;
  select * into v from public.org_subscriptions s where s.org_id = p_org_id;
  if v.seat_sync_attempts = 5 then
    perform private.notify_billing_problem(
      'A cobrança não acompanhou a equipe',
      'Depois de 5 tentativas, os assentos da assinatura ' || v.provider_subscription_id
        || ' não foram acertados no Stripe. O erro está nos logs da função stripe-assentos.'
    );
  end if;
end;
$$;

revoke all on function public.claim_seat_syncs(boolean, integer) from public, anon, authenticated;
revoke all on function public.finish_seat_sync(uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_seat_syncs(boolean, integer) to service_role;
grant execute on function public.finish_seat_sync(uuid, boolean) to service_role;
