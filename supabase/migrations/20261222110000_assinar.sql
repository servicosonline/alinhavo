-- Alinhavo · Assinar (Fase 16.2, docs/19-plano-meio-de-pagamento.md).
--
-- Regras:
--   * org_billing_details: os dados da nota fiscal de cada organização (nome ou razão social,
--     CPF ou CNPJ, endereço, país). CPF é dado pessoal (LGPD): só o dono da organização lê e
--     escreve, por save_billing_details, e nada disso vai para o registro de atividade.
--   * País: só os da lista de private.billing_country_open. Hoje, só o Brasil (16.5 abre outros).
--   * begin_checkout é a trava antes do pagamento: só o dono, com os dados da nota completos,
--     sem plano ativo e sem cortesia. O app chama antes de abrir a página do Stripe. Ela não
--     recebe valor nem plano: quem calcula o preço é o servidor do app, por lib/plans.ts.
--   * org_checkouts: a página de pagamento aberta agora. Uma por organização: abrir outra
--     encerra a anterior, para ninguém pagar duas vezes. O id gravado vem do servidor do app,
--     mas o dono poderia chamar a função direto; por isso o app confere no Stripe que a página
--     é da mesma organização antes de mexer nela, e o plano só muda pelo aviso assinado.

create function private.billing_country_open(p_country text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select coalesce(p_country in ('BR'), false) $$;

revoke all on function private.billing_country_open(text) from public, anon, authenticated;

create table public.org_billing_details (
  org_id uuid primary key references public.orgs (id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),
  legal_name text not null check (char_length(btrim(legal_name)) between 3 and 150),
  document_type public.document_type not null,
  document text not null,
  postal_code text not null check (postal_code ~ '^\d{8}$'),
  street text not null check (char_length(btrim(street)) between 2 and 150),
  number text not null check (char_length(btrim(number)) between 1 and 20),
  complement text check (char_length(btrim(complement)) between 1 and 80),
  district text not null check (char_length(btrim(district)) between 2 and 80),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  state text not null check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint org_billing_details_document_ok check (
    (document_type = 'cpf' and private.valid_cpf(document)) or (document_type = 'cnpj' and private.valid_cnpj(document))
  )
);

create trigger org_billing_details_updated_at before update on public.org_billing_details
  for each row execute function private.set_updated_at();

alter table public.org_billing_details enable row level security;
create policy org_billing_details_select on public.org_billing_details for select to authenticated
  using (private.has_org_role(org_id, array['owner']::public.org_role[]));

revoke all on public.org_billing_details from anon, authenticated;
grant select on public.org_billing_details to authenticated;

create function public.save_billing_details(
  p_org_id uuid,
  p_country text,
  p_legal_name text,
  p_document text,
  p_postal_code text,
  p_street text,
  p_number text,
  p_complement text,
  p_district text,
  p_city text,
  p_state text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização assina o plano.' using errcode = 'insufficient_privilege';
  end if;
  if not private.billing_country_open(p_country) then
    raise exception 'Ainda não vendemos nesse país. Por enquanto, só no Brasil.' using errcode = 'invalid_parameter_value';
  end if;
  insert into public.org_billing_details as d
    (org_id, country, legal_name, document_type, document, postal_code, street, number, complement, district, city, state, updated_by)
  values (
    p_org_id, p_country, btrim(p_legal_name),
    (case when char_length(p_document) = 14 then 'cnpj' else 'cpf' end)::public.document_type, p_document,
    p_postal_code, btrim(p_street), btrim(p_number), nullif(btrim(coalesce(p_complement, '')), ''), btrim(p_district), btrim(p_city), p_state, auth.uid()
  )
  on conflict (org_id) do update set
    country = excluded.country, legal_name = excluded.legal_name, document_type = excluded.document_type, document = excluded.document,
    postal_code = excluded.postal_code, street = excluded.street, number = excluded.number, complement = excluded.complement,
    district = excluded.district, city = excluded.city, state = excluded.state, updated_by = excluded.updated_by;
exception
  when check_violation or not_null_violation then
    raise exception 'Os dados da nota estão incompletos ou o documento não confere.' using errcode = 'invalid_parameter_value';
end;
$$;

revoke all on function public.save_billing_details(uuid, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.save_billing_details(uuid, text, text, text, text, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A página de pagamento aberta
-- ---------------------------------------------------------------------------

create table public.org_checkouts (
  org_id uuid primary key references public.orgs (id) on delete cascade,
  session_id text not null check (session_id ~ '^cs_[A-Za-z0-9_]{1,250}$'),
  created_at timestamptz not null default now()
);
alter table public.org_checkouts enable row level security;
revoke all on public.org_checkouts from anon, authenticated;

-- Pode assinar? Recusa com o motivo; se pode, devolve o cliente no Stripe (se já houver) e a página aberta.
create function public.begin_checkout(p_org_id uuid, p_livemode boolean)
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
    raise exception 'Esta organização já tem uma assinatura. Para mudar o plano, fale com o suporte.' using errcode = 'invalid_parameter_value';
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

-- Guarda a página nova e devolve a que estava no lugar (o app encerra a antiga).
create function public.swap_checkout(p_org_id uuid, p_session_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  if auth.uid() is null or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização assina o plano.' using errcode = 'insufficient_privilege';
  end if;
  -- A linha da assinatura serve de trava: duas abas ao mesmo tempo entram em fila.
  perform 1 from public.org_subscriptions s where s.org_id = p_org_id for update;
  select c.session_id into v_old from public.org_checkouts c where c.org_id = p_org_id;
  insert into public.org_checkouts (org_id, session_id) values (p_org_id, p_session_id)
  on conflict (org_id) do update set session_id = excluded.session_id, created_at = now();
  return v_old;
end;
$$;

revoke all on function public.begin_checkout(uuid, boolean) from public, anon;
revoke all on function public.swap_checkout(uuid, text) from public, anon;
grant execute on function public.begin_checkout(uuid, boolean) to authenticated;
grant execute on function public.swap_checkout(uuid, text) to authenticated;

-- O plano entrou: a página de pagamento cumpriu o papel dela. Sem isto, quem cancelasse e voltasse
-- encontraria a página antiga, já paga, e não conseguiria assinar de novo.
create function private.tg_subscription_clears_checkout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.org_checkouts c where c.org_id = new.org_id;
  return null;
end;
$$;
revoke all on function private.tg_subscription_clears_checkout() from public, anon, authenticated;
create trigger org_subscriptions_clears_checkout after update on public.org_subscriptions
  for each row when (new.status = 'ativa' and new.provider_subscription_id is distinct from old.provider_subscription_id)
  execute function private.tg_subscription_clears_checkout();
