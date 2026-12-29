-- Alinhavo · Notas fiscais a emitir (Fase 16.6, docs/19-plano-meio-de-pagamento.md).
--
-- Regras:
--   * Toda fatura paga no Stripe (aviso invoice.paid) vira uma linha em billing_invoices, uma vez só
--     (a chave é o id da fatura). Ela fica "a emitir" até alguém anotar o número da nota, ou dizer
--     por que não precisa de nota (ex.: devolvida antes de emitir).
--   * Nenhuma cobrança some por falta de dado: sem organização ou sem os dados da nota, entra do mesmo
--     jeito, e a tela avisa.
--   * Os dados da nota (nome, documento, endereço) são copiados para a linha: a organização pode ser
--     apagada depois de cancelar. Enquanto a nota não sai, a correção feita pelo cliente chega aqui
--     (gatilho em org_billing_details). Resolvida, a cópia não muda mais.
--   * O valor é o que entrou de verdade (amount_paid): crédito usado já teve a nota dele.
--   * CPF e endereço são dados pessoais (LGPD): só o DONO da plataforma lê, pelas funções abaixo. Nada
--     deles vai para a auditoria nem para o sino.
--   * Cobrança da área de testes (livemode = false) fica separada e não avisa ninguém: não tem nota.

create table public.billing_invoices (
  id text primary key check (char_length(id) between 1 and 255),
  -- null = cobrança sem organização nossa, ou organização apagada depois.
  org_id uuid references public.orgs (id) on delete set null,
  org_name text,
  customer_id text,
  subscription_id text,
  -- O número do recibo do Stripe (não é o da nota fiscal).
  receipt_number text,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  reason text,
  livemode boolean not null,
  paid_at timestamptz not null,
  received_at timestamptz not null default now(),
  -- Cópia dos dados da nota; null = a organização não tinha.
  customer jsonb,
  nf_series text check (nf_series ~ '^\d{1,5}$'),
  nf_number text check (nf_number ~ '^[1-9]\d{0,14}$'),
  nf_issued_on date,
  skip_reason text check (char_length(btrim(skip_reason)) between 3 and 300),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  constraint billing_invoices_resolved_ok check (
    case
      when resolved_at is null then num_nonnulls(nf_series, nf_number, nf_issued_on, skip_reason) = 0
      when skip_reason is not null then num_nonnulls(nf_series, nf_number, nf_issued_on) = 0
      else num_nonnulls(nf_series, nf_number, nf_issued_on) = 3
    end
  )
);
create index billing_invoices_open on public.billing_invoices (paid_at) where resolved_at is null;
create index billing_invoices_org on public.billing_invoices (org_id);
-- Uma nota por cobrança: o mesmo número (na mesma série) em duas é erro de digitação.
create unique index billing_invoices_nf on public.billing_invoices (livemode, nf_series, nf_number) where nf_number is not null;

alter table public.billing_invoices enable row level security;
-- Sem política e sem grant: só as funções do banco.
revoke all on public.billing_invoices from anon, authenticated;

-- Os dados da nota da organização, no formato guardado na cobrança.
create function private.billing_customer(p_org_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'country', d.country, 'legal_name', d.legal_name, 'document_type', d.document_type, 'document', d.document,
    'postal_code', d.postal_code, 'street', d.street, 'number', d.number, 'complement', d.complement,
    'district', d.district, 'city', d.city, 'state', d.state
  ) from public.org_billing_details d where d.org_id = p_org_id
$$;
revoke all on function private.billing_customer(uuid) from public, anon, authenticated;

create function private.tg_billing_details_to_invoices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.billing_invoices i set customer = private.billing_customer(new.org_id)
  where i.org_id = new.org_id and i.resolved_at is null;
  return null;
end;
$$;
revoke all on function private.tg_billing_details_to_invoices() from public, anon, authenticated;
create trigger org_billing_details_to_invoices after insert or update on public.org_billing_details
  for each row execute function private.tg_billing_details_to_invoices();

-- ---------------------------------------------------------------------------
-- A cobrança paga chega (Edge Function stripe-webhook)
-- ---------------------------------------------------------------------------

create function public.record_billing_invoice(
  p_id text,
  p_org_id uuid,
  p_customer_id text,
  p_subscription_id text,
  p_receipt_number text,
  p_amount_cents integer,
  p_currency text,
  p_reason text,
  p_livemode boolean,
  p_paid_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.orgs;
begin
  select * into v_org from public.orgs o where o.id = p_org_id;
  if v_org.id is null then
    -- Sem a organização no aviso: pela assinatura ou pelo cliente que já conhecemos.
    select o.* into v_org
    from public.org_subscriptions s join public.orgs o on o.id = s.org_id
    where s.provider_livemode = p_livemode
      and (s.provider_subscription_id = p_subscription_id or s.provider_customer_id = p_customer_id)
    order by (s.provider_subscription_id = p_subscription_id) desc nulls last
    limit 1;
  end if;

  insert into public.billing_invoices
    (id, org_id, org_name, customer_id, subscription_id, receipt_number, amount_cents, currency, reason, livemode, paid_at, customer)
  values
    (p_id, v_org.id, v_org.name, p_customer_id, p_subscription_id, p_receipt_number, p_amount_cents, p_currency, p_reason, p_livemode, p_paid_at,
     private.billing_customer(v_org.id))
  on conflict (id) do nothing;
  if not found then
    return 'repetida';
  end if;

  if p_livemode then
    perform private.notify_user(
      a.user_id, 'Nota fiscal a emitir',
      case when v_org.id is null then 'Entrou um pagamento sem organização do Alinhavo. Confira no painel do Stripe.'
           else 'Entrou um pagamento de ' || v_org.name || '.' end,
      '/painel/admin/notas'
    ) from public.platform_admins a where a.role = 'dono';
  end if;
  return 'registrada';
end;
$$;
revoke all on function public.record_billing_invoice(text, uuid, text, text, text, integer, text, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.record_billing_invoice(text, uuid, text, text, text, integer, text, text, boolean, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- A lista (só o dono da plataforma)
-- ---------------------------------------------------------------------------

-- 'abertas' (da mais antiga para a mais nova, sem limite), 'resolvidas' e 'teste' (as 300 mais novas).
create function public.platform_invoices(p_filter text)
returns table (
  id text, org_id uuid, org_name text, receipt_number text, amount_cents integer, currency text, reason text, livemode boolean,
  paid_at timestamptz, customer jsonb, nf_series text, nf_number text, nf_issued_on date, skip_reason text, resolved_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform(true);
  if p_filter = 'abertas' then
    return query
      select i.id, i.org_id, i.org_name, i.receipt_number, i.amount_cents, i.currency, i.reason, i.livemode,
             i.paid_at, i.customer, i.nf_series, i.nf_number, i.nf_issued_on, i.skip_reason, i.resolved_at
      from public.billing_invoices i where i.livemode and i.resolved_at is null
      order by i.paid_at, i.id;
  else
    return query
      select i.id, i.org_id, i.org_name, i.receipt_number, i.amount_cents, i.currency, i.reason, i.livemode,
             i.paid_at, i.customer, i.nf_series, i.nf_number, i.nf_issued_on, i.skip_reason, i.resolved_at
      from public.billing_invoices i
      where case when p_filter = 'teste' then not i.livemode else i.livemode and i.resolved_at is not null end
      order by i.paid_at desc, i.id
      limit 300;
  end if;
end;
$$;

-- Anota a nota emitida (série, número e dia) ou o motivo de não ter nota. Resolvida, só reabrindo.
create function public.platform_resolve_invoice(p_id text, p_series text, p_number text, p_issued_on date, p_skip_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.billing_invoices;
  v_skip text := nullif(btrim(coalesce(p_skip_reason, '')), '');
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform private.require_platform(true);
  select * into v from public.billing_invoices i where i.id = p_id for update;
  if v.id is null then
    raise exception 'Não encontramos essa cobrança.' using errcode = 'invalid_parameter_value';
  end if;
  if v.resolved_at is not null then
    raise exception 'Essa cobrança já foi resolvida. Atualize a página.' using errcode = 'invalid_parameter_value';
  end if;
  if v_skip is not null then
    if char_length(v_skip) not between 3 and 300 then
      raise exception 'Escreva o motivo em 3 a 300 letras.' using errcode = 'invalid_parameter_value';
    end if;
    update public.billing_invoices i set skip_reason = v_skip, resolved_at = now(), resolved_by = auth.uid() where i.id = p_id;
    perform private.platform_log('nota_dispensada', v.org_id, null, jsonb_build_object('fatura', p_id));
    return;
  end if;
  if p_number is null or p_number !~ '^[1-9]\d{0,14}$' or p_series is null or p_series !~ '^\d{1,5}$' then
    raise exception 'Confira o número e a série da nota: só algarismos.' using errcode = 'invalid_parameter_value';
  end if;
  if p_issued_on is null or p_issued_on > v_today then
    raise exception 'O dia da nota não pode ser depois de hoje.' using errcode = 'invalid_parameter_value';
  end if;
  update public.billing_invoices i set
    nf_series = p_series, nf_number = p_number, nf_issued_on = p_issued_on, resolved_at = now(), resolved_by = auth.uid()
  where i.id = p_id;
  perform private.platform_log('nota_anotada', v.org_id, null, jsonb_build_object('fatura', p_id, 'serie', p_series, 'numero', p_number));
exception
  when unique_violation then
    raise exception 'A nota % da série % já está em outra cobrança.', p_number, p_series using errcode = 'invalid_parameter_value';
end;
$$;

-- Número errado ou nota cancelada: a cobrança volta para a lista. O que estava anotado fica na auditoria.
create function public.platform_reopen_invoice(p_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.billing_invoices;
begin
  perform private.require_platform(true);
  select * into v from public.billing_invoices i where i.id = p_id for update;
  if v.id is null or v.resolved_at is null then
    raise exception 'Essa cobrança já está na lista. Atualize a página.' using errcode = 'invalid_parameter_value';
  end if;
  update public.billing_invoices i set
    nf_series = null, nf_number = null, nf_issued_on = null, skip_reason = null, resolved_at = null, resolved_by = null,
    customer = coalesce(private.billing_customer(i.org_id), i.customer)
  where i.id = p_id;
  perform private.platform_log('nota_reaberta', v.org_id, null, jsonb_strip_nulls(jsonb_build_object('fatura', p_id, 'serie', v.nf_series, 'numero', v.nf_number)));
end;
$$;

revoke all on function public.platform_invoices(text) from public, anon;
revoke all on function public.platform_resolve_invoice(text, text, text, date, text) from public, anon;
revoke all on function public.platform_reopen_invoice(text) from public, anon;
grant execute on function public.platform_invoices(text) to authenticated;
grant execute on function public.platform_resolve_invoice(text, text, text, date, text) to authenticated;
grant execute on function public.platform_reopen_invoice(text) to authenticated;
