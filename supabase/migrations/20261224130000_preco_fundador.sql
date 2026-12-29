-- Alinhavo · Preço fundador (Fase 16.6, docs/19-plano-meio-de-pagamento.md).
--
-- Regras (decisão do Paulo, 15/11/2026: os 10 primeiros clientes mantêm o preço de lançamento por 12 meses):
--   * Cliente = organização. Ela ganha a vaga no primeiro pagamento, na ordem em que eles entram, e os 12
--     meses contam desse dia. Cortesia e teste grátis não ocupam vaga.
--   * A vaga não volta: cancelar ou apagar a organização não abre lugar para outra. Quem cancela e volta
--     dentro dos 12 meses continua com o preço.
--   * O preço em si mora no app (FOUNDER.precos em apps/web/src/lib/plans.ts); aqui só quem tem direito e até
--     quando. Enquanto há vaga, quem ainda não assinou também vê e paga o preço de lançamento.
--   * A área de testes do Stripe (livemode = false) tem as vagas dela e não gasta as de verdade.

create table public.billing_founders (
  livemode boolean not null,
  number integer not null check (number > 0),
  -- null = organização apagada depois; a vaga continua ocupada.
  org_id uuid references public.orgs (id) on delete set null,
  since timestamptz not null default now(),
  until timestamptz not null,
  primary key (livemode, number),
  unique (org_id, livemode)
);
alter table public.billing_founders enable row level security;
-- Sem política e sem grant: só as funções do banco.
revoke all on public.billing_founders from anon, authenticated;
-- Fechada também para login de IA (20261224110000_trava_login_de_ia.sql).
select private.ai_guard('public.billing_founders', false);

-- As mesmas de FOUNDER.clientes e FOUNDER.meses em plans.ts (conferidas em teste).
create function private.founder_slots() returns integer language sql immutable set search_path = '' as $$ select 10 $$;
create function private.founder_term() returns interval language sql immutable set search_path = '' as $$ select interval '12 months' $$;

-- O preço de lançamento vale para esta organização agora? (é fundadora no prazo, ou ainda há vaga)
create function private.founder_price(p_org_id uuid, p_livemode boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select f.until > now() from public.billing_founders f where f.org_id = p_org_id and f.livemode = p_livemode),
    (select count(*) from public.billing_founders f where f.livemode = p_livemode) < private.founder_slots()
  )
$$;

create function private.tg_billing_founder()
returns trigger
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
  if exists (select 1 from public.billing_founders f where f.org_id = new.org_id and f.livemode = new.provider_livemode) then
    return null;
  end if;
  select count(*) + 1 into v_number from public.billing_founders f where f.livemode = new.provider_livemode;
  if v_number > private.founder_slots() then
    return null;
  end if;
  insert into public.billing_founders (livemode, number, org_id, until)
  values (new.provider_livemode, v_number, new.org_id, now() + private.founder_term());
  if new.provider_livemode then
    select o.name into v_name from public.orgs o where o.id = new.org_id;
    perform private.notify_billing_problem(
      'Cliente fundador ' || v_number || ' de ' || private.founder_slots(),
      v_name || ' assinou e mantém o preço de lançamento por 12 meses.'
        || case when v_number = private.founder_slots() then ' Foi a última vaga: tire a oferta da página de preços.' else '' end
    );
  end if;
  return null;
end;
$$;
create trigger org_subscriptions_founder after insert or update on public.org_subscriptions
  for each row when (new.status = 'ativa' and new.provider_status = 'active' and new.provider_livemode is not null)
  execute function private.tg_billing_founder();

revoke all on function private.founder_slots() from public, anon, authenticated;
revoke all on function private.founder_term() from public, anon, authenticated;
revoke all on function private.founder_price(uuid, boolean) from public, anon, authenticated;
revoke all on function private.tg_billing_founder() from public, anon, authenticated;

-- Para o dono da organização, em Assinar: a vaga dela (ou null) e se o preço de lançamento vale agora.
create function public.billing_founder(p_org_id uuid, p_livemode boolean)
returns table (founder_number integer, founder_until timestamptz, founder_price boolean)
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
  select f.number, f.until, private.founder_price(p_org_id, p_livemode)
  from (select 1) x left join public.billing_founders f on f.org_id = p_org_id and f.livemode = p_livemode;
end;
$$;
revoke all on function public.billing_founder(uuid, boolean) from public, anon;
grant execute on function public.billing_founder(uuid, boolean) to authenticated;

-- As vagas de verdade, para o superadmin.
create function public.platform_founders()
returns table (founder_number integer, org_id uuid, founder_until timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform();
  return query select f.number, f.org_id, f.until from public.billing_founders f where f.livemode order by f.number;
end;
$$;
revoke all on function public.platform_founders() from public, anon;
grant execute on function public.platform_founders() to authenticated;

-- A Estilista que entra depois na equipe também sai pelo preço garantido: a função dos assentos precisa saber.
drop function public.claim_seat_syncs(boolean, integer);
create function public.claim_seat_syncs(p_livemode boolean, p_limit integer default 20)
returns table (org_id uuid, subscription_id text, full_people integer, stylists integer, founder boolean)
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
    (select count(*)::integer from public.org_members m where m.org_id = k.org_id and m.role = 'estilista'),
    private.founder_price(k.org_id, p_livemode)
  from taken k;
end;
$$;
revoke all on function public.claim_seat_syncs(boolean, integer) from public, anon, authenticated;
grant execute on function public.claim_seat_syncs(boolean, integer) to service_role;
