-- Travas da indicação de amigos (decisão do Paulo, 31/12/2026), sobre 20261231190000_desconto_da_indicacao.sql.
--
--   * O crédito fica em espera 45 dias (private.referral_wait) e só vale se a organização indicada continuou
--     assinando e em dia; cancelou ou teve o pagamento devolvido ou contestado: cancelado.
--   * O CPF ou CNPJ da nota não pode ser o de quem indicou nem o de quem já pagou por outra organização (no
--     CNPJ, a raiz: filial é a mesma empresa).
--   * Teto em reais por mensalidade e limite de indicações por ano, que o dono da plataforma muda na tela; o teto
--     de cada crédito é o do dia em que ele nasceu.
--   * O crédito de teste (livemode = false, só pelo SQL) não tem espera nem teto.

alter table public.referral_settings
  -- Quanto um crédito pode descontar por mensalidade, e quantos créditos quem indica ganha em 12 meses.
  add column month_cap_cents integer not null default 3000 check (month_cap_cents between 100 and 100000),
  add column year_limit integer not null default 12 check (year_limit between 1 and 100);

alter table public.referral_rewards
  -- A organização indicada e a fatura que fizeram o crédito nascer; quando a espera acaba; o teto do dia.
  add column org_id uuid references public.orgs (id) on delete set null,
  add column invoice_id text references public.billing_invoices (id) on delete set null,
  add column release_at timestamptz,
  add column cap_cents integer check (cap_cents > 0);

-- A espera antes de o crédito valer (REFERRAL_WAIT_DAYS em lib/referral.ts; um teste cobra): no mensal, passa da
-- segunda cobrança.
create function private.referral_wait()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '45 days' $$;

-- De quem é o documento: o CPF, ou a raiz do CNPJ (8 primeiros).
create function private.document_key(p_type text, p_document text)
returns text
language sql
immutable
set search_path = ''
as $$ select case when p_type = 'cnpj' then 'cnpj:' || left(p_document, 8) else 'cpf:' || p_document end $$;

-- O crédito já pode ser usado? p_org_id: a organização que vai usar (null = só para mostrar na tela).
create function private.referral_usable(p_reward public.referral_rewards, p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_reward.status = 'pendente'
    and coalesce(p_reward.release_at <= now(), true)
    -- Atraso que começou na espera e ainda não foi pago.
    and not exists (
      select 1 from public.org_subscriptions s where s.org_id = p_reward.org_id and s.past_due_since <= p_reward.release_at
    )
    -- O documento da nota de quem usa não pode ser o da pessoa indicada.
    and not (p_reward.side = 'quem_indicou' and exists (
      select 1 from public.billing_invoices i join public.org_billing_details d on d.org_id = p_org_id
      where i.id = p_reward.invoice_id
        and private.document_key(i.customer ->> 'document_type', i.customer ->> 'document') = private.document_key(d.document_type::text, d.document)
    ))
$$;

-- Por que esta cobrança não vale como indicação; null = vale.
create function private.referral_refusal(p_referrer uuid, p_org_id uuid, p_invoice_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  select private.document_key(i.customer ->> 'document_type', i.customer ->> 'document') into v_key
  from public.billing_invoices i where i.id = p_invoice_id;
  if v_key is null then
    return 'cobrança sem CPF ou CNPJ';
  end if;
  if exists (select 1 from public.org_members m where m.org_id = p_org_id and m.user_id = p_referrer and m.role = 'owner')
    or exists (select 1 from public.profiles p where p.user_id = p_referrer and p.document is not null and private.document_key(p.document_type::text, p.document) = v_key)
    or exists (
      select 1 from public.org_members m join public.org_billing_details d on d.org_id = m.org_id
      where m.user_id = p_referrer and private.document_key(d.document_type::text, d.document) = v_key
    ) then
    return 'mesma pessoa ou empresa de quem indicou';
  end if;
  if exists (
    select 1 from public.billing_invoices i
    where i.livemode and i.id <> p_invoice_id and i.org_id is distinct from p_org_id
      and private.document_key(i.customer ->> 'document_type', i.customer ->> 'document') = v_key
  ) then
    return 'já era cliente';
  end if;
  return null;
end;
$$;

-- Crédito que já existisse (o programa nunca foi ligado) entra nas mesmas regras.
update public.referral_rewards set release_at = created_at + private.referral_wait(), cap_cents = 3000
where livemode and status = 'pendente';

drop function public.referral_mark_paid(uuid);
create function public.referral_mark_paid(p_user uuid, p_org_id uuid, p_invoice_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref public.referrals;
  v_set public.referral_settings;
  v_refusal text;
begin
  select * into v_ref from public.referrals r where r.referred_id = p_user for update;
  if v_ref.id is null then
    return 'sem_indicacao';
  end if;
  if v_ref.status <> 'cadastrado' then
    return v_ref.status;
  end if;
  v_refusal := case
    when v_ref.referrer_id is null or private.same_document(v_ref.referrer_id, p_user) then 'mesma pessoa ou quem indicou saiu'
    else private.referral_refusal(v_ref.referrer_id, p_org_id, p_invoice_id)
  end;
  if v_refusal is not null then
    update public.referrals set status = 'recusada', reason = v_refusal where id = v_ref.id;
    return 'recusada';
  end if;
  select * into v_set from public.referral_settings s where s.id;
  update public.referrals set status = 'pagou', paid_at = now() where id = v_ref.id;
  -- Dois indicados da mesma pessoa pagando ao mesmo tempo contam certo no limite.
  perform pg_advisory_xact_lock(hashtextextended('referral_limit:' || v_ref.referrer_id, 0));
  if v_set.enabled and v_set.referrer_value > 0 and v_set.year_limit > (
    select count(*) from public.referral_rewards w
    where w.user_id = v_ref.referrer_id and w.side = 'quem_indicou' and w.livemode and w.status <> 'cancelado' and w.created_at > now() - interval '1 year'
  ) then
    insert into public.referral_rewards (referral_id, user_id, side, kind, value, months, org_id, invoice_id, release_at, cap_cents)
    values (v_ref.id, v_ref.referrer_id, 'quem_indicou', v_set.referrer_kind, v_set.referrer_value, v_set.referrer_months,
            p_org_id, p_invoice_id, now() + private.referral_wait(), v_set.month_cap_cents)
    on conflict (referral_id, side) do nothing;
  end if;
  if v_set.enabled and v_set.referred_value > 0 then
    insert into public.referral_rewards (referral_id, user_id, side, kind, value, months, org_id, invoice_id, release_at, cap_cents)
    values (v_ref.id, p_user, 'indicado', v_set.referred_kind, v_set.referred_value, v_set.referred_months,
            p_org_id, p_invoice_id, now() + private.referral_wait(), v_set.month_cap_cents)
    on conflict (referral_id, side) do nothing;
  end if;
  return 'pagou';
end;
$$;

create or replace function private.tg_invoice_marks_referral()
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
    perform public.referral_mark_paid(v_payer, new.org_id, new.id);
  end if;
  return null;
end;
$$;

-- Vale a pena olhar esta fatura no Stripe? Sem crédito, a resposta é não e nada mais acontece.
create or replace function public.referral_credit_open(p_invoice_id text, p_org_id uuid, p_livemode boolean)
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
      where w.user_id = private.billing_payer(p_org_id) and w.livemode = p_livemode
        and private.referral_usable(w, p_org_id) and private.referral_months_left(w) > 0
    )
  end
$$;

-- Reserva o desconto desta fatura e devolve quanto é (em centavos; 0 = nenhum). Repetir devolve o mesmo valor.
-- p_base_cents: o valor do período, sem os ajustes proporcionais; p_months: quantas mensalidades ele cobre
-- (1 ou 12); p_cap_cents: o que falta pagar na fatura.
create or replace function public.referral_reserve(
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
    continue when not private.referral_usable(w, p_org_id);
    v_each := least(
      case when w.kind = 'percentual' then p_base_cents::numeric * w.value / (100 * p_months) else w.value::numeric end,
      p_base_cents::numeric / p_months,
      w.cap_cents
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

-- A assinatura terminou: o desconto reservado numa fatura em aberto volta, e o crédito que ela fez nascer é
-- cancelado se ainda estava em espera (ou se o atraso que a derrubou começou na espera).
create or replace function private.tg_subscription_releases_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.provider_subscription_id is distinct from old.provider_subscription_id or not private.provider_alive(new.provider_status) then
    update public.referral_uses u set state = 'solto'
    where u.subscription_id = old.provider_subscription_id and u.state = 'reservado';
    update public.referral_rewards w set status = 'cancelado'
    where w.org_id = old.org_id and w.status = 'pendente' and old.provider_livemode
      and (w.release_at > now() or old.past_due_since <= w.release_at);
  end if;
  return null;
end;
$$;

-- Pagamento devolvido por inteiro ou contestado: cancela o que aquela organização fez nascer e ainda não foi usado.
-- Só cobrança paga até o fim da espera: devolver a de um ano depois não desfaz uma indicação que valeu.
create function public.referral_refund(p_invoice_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.referral_rewards w set status = 'cancelado'
  from public.billing_invoices i
  where i.id = p_invoice_id and i.livemode and w.status = 'pendente'
    and (w.invoice_id = i.id or (w.org_id = i.org_id and i.paid_at <= w.release_at));
  return case when found then 'cancelado' else 'sem-credito' end;
end;
$$;

-- Cada um lê as suas linhas, mas não a organização nem a fatura da pessoa indicada, nem por que ela foi recusada.
revoke select on public.referral_rewards, public.referrals from authenticated;
grant select (id, referral_id, user_id, side, kind, value, months, status, created_at, applied_at, livemode, release_at)
  on public.referral_rewards to authenticated;
grant select (id, referrer_id, referred_id, code, status, created_at, paid_at) on public.referrals to authenticated;

revoke all on function private.referral_wait() from public, anon, authenticated;
revoke all on function private.document_key(text, text) from public, anon, authenticated;
revoke all on function private.referral_usable(public.referral_rewards, uuid) from public, anon, authenticated;
revoke all on function private.referral_refusal(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.referral_mark_paid(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.referral_refund(text) from public, anon, authenticated;
grant execute on function public.referral_mark_paid(uuid, uuid, text) to service_role;
grant execute on function public.referral_refund(text) to service_role;

-- Os descontos de quem chama. months_open: mensalidades numa fatura ainda não paga; paying: a pessoa paga
-- alguma organização agora (o desconto entra na renovação); waiting: ainda na espera, até release_at.
drop function public.my_referral_credits();
create function public.my_referral_credits()
returns table (id uuid, side text, kind text, value integer, months integer, months_used integer, months_open integer,
               status text, livemode boolean, paying boolean, created_at timestamptz,
               cap_cents integer, waiting boolean, release_at timestamptz)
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
    w.created_at, w.cap_cents,
    w.status = 'pendente' and not private.referral_usable(w, null), w.release_at
  from public.referral_rewards w
  where w.user_id = auth.uid()
  order by w.created_at desc, w.id
  limit 200
$$;
revoke all on function public.my_referral_credits() from public, anon;
grant execute on function public.my_referral_credits() to authenticated;

-- ---------------------------------------------------------------------------
-- Superadmin
-- ---------------------------------------------------------------------------

-- As regras, agora com o teto por mensalidade e o limite por ano (null = fica como está).
drop function public.platform_set_referral_settings(boolean, text, integer, integer, text, integer, integer);
create function public.platform_set_referral_settings(
  p_enabled boolean,
  p_referrer_kind text,
  p_referrer_value integer,
  p_referrer_months integer,
  p_referred_kind text,
  p_referred_value integer,
  p_referred_months integer,
  p_month_cap_cents integer default null,
  p_year_limit integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap integer;
  v_limit integer;
begin
  perform private.require_platform(true);
  select coalesce(p_month_cap_cents, s.month_cap_cents), coalesce(p_year_limit, s.year_limit) into v_cap, v_limit
  from public.referral_settings s where s.id for update;
  if p_referrer_kind is null or p_referred_kind is null or p_referrer_kind not in ('percentual', 'fixo') or p_referred_kind not in ('percentual', 'fixo') then
    raise exception 'Escolha percentual ou valor fixo.' using errcode = 'invalid_parameter_value';
  end if;
  if v_cap not between 100 and 100000 then
    raise exception 'O teto por mensalidade vai de R$ 1,00 a R$ 1.000,00.' using errcode = 'invalid_parameter_value';
  end if;
  if v_limit not between 1 and 100 then
    raise exception 'O limite vai de 1 a 100 indicações por ano.' using errcode = 'invalid_parameter_value';
  end if;
  if p_referrer_value is null or p_referred_value is null or p_referrer_value < 0 or p_referred_value < 0
    or (p_referrer_kind = 'percentual' and p_referrer_value > 100) or (p_referred_kind = 'percentual' and p_referred_value > 100) then
    raise exception 'Desconto fora do limite: até 100%%.' using errcode = 'invalid_parameter_value';
  end if;
  if (p_referrer_kind = 'fixo' and p_referrer_value > v_cap) or (p_referred_kind = 'fixo' and p_referred_value > v_cap) then
    raise exception 'O valor fixo passa do teto por mensalidade.' using errcode = 'invalid_parameter_value';
  end if;
  if p_referrer_months is null or p_referred_months is null or p_referrer_months not between 1 and 12 or p_referred_months not between 1 and 12 then
    raise exception 'O desconto vale de 1 a 12 mensalidades.' using errcode = 'invalid_parameter_value';
  end if;
  update public.referral_settings set
    enabled = coalesce(p_enabled, false),
    referrer_kind = p_referrer_kind, referrer_value = p_referrer_value, referrer_months = p_referrer_months,
    referred_kind = p_referred_kind, referred_value = p_referred_value, referred_months = p_referred_months,
    month_cap_cents = v_cap, year_limit = v_limit,
    updated_by = auth.uid(), updated_at = now()
  where id;
  perform private.platform_log('indicacao_regras', null, null, jsonb_build_object(
    'ligado', coalesce(p_enabled, false),
    'quem_indica', jsonb_build_array(p_referrer_kind, p_referrer_value, p_referrer_months),
    'indicado', jsonb_build_array(p_referred_kind, p_referred_value, p_referred_months),
    'teto', v_cap, 'por_ano', v_limit
  ));
end;
$$;
revoke all on function public.platform_set_referral_settings(boolean, text, integer, integer, text, integer, integer, integer, integer) from public, anon;
grant execute on function public.platform_set_referral_settings(boolean, text, integer, integer, text, integer, integer, integer, integer) to authenticated;

-- Os créditos de todo mundo (dono e suporte leem), os que ainda podem custar primeiro.
create function public.platform_referral_credits()
returns table (id uuid, email text, side text, kind text, value integer, months integer, months_used integer, months_open integer,
               status text, livemode boolean, created_at timestamptz, cap_cents integer, waiting boolean, release_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform(false);
  return query
    select w.id, a.email::text, w.side, w.kind, w.value, w.months,
      coalesce((select sum(u.months) from public.referral_uses u where u.reward_id = w.id and u.state = 'usado'), 0)::integer,
      coalesce((select sum(u.months) from public.referral_uses u where u.reward_id = w.id and u.state = 'reservado'), 0)::integer,
      w.status, w.livemode, w.created_at, w.cap_cents, w.status = 'pendente' and not private.referral_usable(w, null), w.release_at
    from public.referral_rewards w left join auth.users a on a.id = w.user_id
    order by w.status = 'pendente' desc, w.created_at desc, w.id
    limit 300;
end;
$$;
revoke all on function public.platform_referral_credits() from public, anon;
grant execute on function public.platform_referral_credits() to authenticated;

-- Cancela o que sobrou de um crédito suspeito. O desconto já posto numa fatura continua nela.
create function public.platform_cancel_referral_credit(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  perform private.require_platform(true);
  if char_length(v_reason) not between 3 and 200 then
    raise exception 'Escreva o motivo, com 3 a 200 letras.' using errcode = 'invalid_parameter_value';
  end if;
  update public.referral_rewards w set status = 'cancelado' where w.id = p_id and w.status = 'pendente';
  if not found then
    raise exception 'Este desconto já foi usado ou cancelado.' using errcode = 'invalid_parameter_value';
  end if;
  perform private.platform_log('indicacao_cancelada', null, null, jsonb_build_object('credito', p_id, 'motivo', v_reason));
end;
$$;
revoke all on function public.platform_cancel_referral_credit(uuid, text) from public, anon;
grant execute on function public.platform_cancel_referral_credit(uuid, text) to authenticated;
