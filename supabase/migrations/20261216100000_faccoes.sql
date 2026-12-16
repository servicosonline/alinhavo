-- Alinhavo · Fase 11.7 · Facções cadastradas, painel e saldo.
--
-- Até aqui a facção era um texto livre dentro de cada romaneio. Agora:
--   * `contractors`: a facção cadastrada (nome único por organização, contato, CPF/CNPJ opcional,
--     porcentagem paga pela 2ª escolha, ativa).
--   * `product_subcontract_lots.contractor_id`: o romaneio aponta para a facção. Um gatilho copia
--     o nome, o contato e a % da 2ª escolha para o romaneio (foto do combinado na hora da remessa:
--     mudar a % da facção depois não muda o saldo das remessas que já saíram). Romaneio sem
--     `contractor_id` (o app antigo, a API) é ligado pelo nome, criando a facção se for nova.
--   * `contractor_payments`: o que a confecção registra que pagou a cada facção. Não move
--     dinheiro: é o controle de "quanto devo a cada facção".
--
-- Regras:
--   * Leitura: todo membro vê as facções e os romaneios; os pagamentos, só dono e admin.
--   * Cadastro de facção: quem edita produtos (owner, admin, modelista, estilista) no plano com
--     produção (Confecção). Pagamentos: dono e admin, no mesmo plano. Pagamento não se altera
--     (apaga e registra de novo).
--   * Ninguém apaga uma facção pelo app: desativa. As chaves estrangeiras seguem a organização
--     (apagar a organização leva tudo, em qualquer ordem dos gatilhos).
--   * Recurso novo de plano `producao` (Confecção), que vale também para as próximas etapas da Fase 11.

-- ---------------------------------------------------------------------------
-- Plano: recurso `producao` (só Confecção)
-- ---------------------------------------------------------------------------

create or replace function private.plan_allows(p_org_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_feature
    when 'moldes' then p.plan in ('modelista', 'estilista', 'confeccao')
    when 'equipe' then p.plan in ('modelista', 'estilista', 'confeccao')
    when 'aprovacao' then p.plan in ('modelista', 'estilista', 'confeccao')
    when 'scan' then p.plan in ('modelista', 'confeccao')
    when 'colecao' then p.plan in ('estilista', 'confeccao')
    when 'encaixe' then p.plan = 'confeccao'
    when 'api' then p.plan = 'confeccao'
    when 'producao' then p.plan = 'confeccao'
    else false
  end
  from (select private.org_plan(p_org_id) as plan) p;
$$;

create or replace function private.require_plan(p_org_id uuid, p_feature text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.plan_allows(p_org_id, p_feature) then
    raise exception '%', case p_feature
      when 'moldes' then 'O plano Grátis guarda 1 molde. Para criar e editar mais, assine o plano Modelista ou o Confecção.'
      when 'equipe' then 'O plano Grátis é para 1 pessoa. Para chamar a equipe, assine o plano Modelista ou o Confecção.'
      when 'aprovacao' then 'A aprovação por link é do plano Modelista ou do Confecção.'
      when 'scan' then 'O Scan de molde de papel é do plano Modelista ou do Confecção.'
      when 'colecao' then 'Coleção, produtos e ficha técnica são do plano Confecção.'
      when 'encaixe' then 'O encaixe e a fila de riscos são do plano Confecção.'
      when 'api' then 'A API e os webhooks são do plano Confecção.'
      when 'producao' then 'O controle de facções e da produção é do plano Confecção.'
      else 'O plano desta organização não inclui este recurso.'
    end using errcode = 'program_limit_exceeded';
  end if;
end;
$$;

-- Cadastro de facção: quem edita produtos, no plano com produção.
create function private.can_manage_contractors(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_org_role(p_org_id, array['owner', 'admin', 'modelista', 'estilista']::public.org_role[])
    and private.plan_allows(p_org_id, 'producao');
$$;

-- Pagamentos: dinheiro, só dono e admin.
create function private.can_pay_contractors(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_org_role(p_org_id, array['owner', 'admin']::public.org_role[])
    and private.plan_allows(p_org_id, 'producao');
$$;

revoke all on function private.can_manage_contractors(uuid) from public, anon;
revoke all on function private.can_pay_contractors(uuid) from public, anon;
grant execute on function private.can_manage_contractors(uuid) to authenticated;
grant execute on function private.can_pay_contractors(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Facções
-- ---------------------------------------------------------------------------

create table public.contractors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  contact text check (contact is null or char_length(contact) <= 120),
  -- Só dígitos; CPF ou CNPJ com dígito verificador.
  document text check (document is null or private.valid_cpf(document) or private.valid_cnpj(document)),
  -- Quanto do valor por peça a confecção paga pela 2ª escolha (decisão 4 do docs/14: começa em 0%).
  second_quality_pct numeric(5, 2) not null default 0 check (second_quality_pct between 0 and 100),
  active boolean not null default true,
  notes text check (notes is null or char_length(notes) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id)
);

create unique index contractors_org_name_idx on public.contractors (org_id, lower(btrim(name)));

create trigger contractors_updated_at
  before update on public.contractors
  for each row execute function private.set_updated_at();

alter table public.contractors enable row level security;

create policy contractors_select on public.contractors for select to authenticated
  using (private.is_org_member(org_id));
create policy contractors_insert on public.contractors for insert to authenticated
  with check (private.can_manage_contractors(org_id));
create policy contractors_update on public.contractors for update to authenticated
  using (private.can_manage_contractors(org_id))
  with check (private.can_manage_contractors(org_id));
revoke all on public.contractors from anon, authenticated;
grant select, insert on public.contractors to authenticated;
-- A organização de uma facção não muda.
revoke update on public.contractors from authenticated;
grant update (name, contact, document, second_quality_pct, active, notes) on public.contractors to authenticated;

-- Acha a facção pelo nome (sem diferença de maiúsculas e espaços nas pontas) ou cria.
-- Usada pelo gatilho do romaneio e pela ligação dos romaneios antigos.
create function private.contractor_for_name(p_org_id uuid, p_name text, p_contact text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_name is null or char_length(btrim(p_name)) = 0 then
    return null;
  end if;
  select id into v_id from public.contractors
   where org_id = p_org_id and lower(btrim(name)) = lower(btrim(p_name));
  if v_id is null then
    insert into public.contractors (org_id, name, contact)
    values (p_org_id, btrim(p_name), nullif(btrim(coalesce(p_contact, '')), ''))
    on conflict (org_id, lower(btrim(name))) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.contractors
       where org_id = p_org_id and lower(btrim(name)) = lower(btrim(p_name));
    end if;
  end if;
  return v_id;
end;
$$;

revoke all on function private.contractor_for_name(uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Romaneio → facção
-- ---------------------------------------------------------------------------

alter table public.product_subcontract_lots
  add column contractor_id uuid,
  -- Foto da % da 2ª escolha da facção na hora da remessa (o saldo usa esta, não a do cadastro).
  add column second_quality_pct numeric(5, 2) not null default 0 check (second_quality_pct between 0 and 100),
  add constraint product_subcontract_lots_id_org_key unique (id, org_id),
  add constraint product_subcontract_lots_contractor_fk
    foreign key (contractor_id, org_id) references public.contractors (id, org_id) on delete set null (contractor_id);

create index product_subcontract_lots_contractor_idx on public.product_subcontract_lots (contractor_id);

-- Liga o romaneio à facção e copia o nome, o contato e a % (o PDF e a tela continuam lendo o nome).
create function private.tg_subcontract_lot_contractor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  -- Cadastrar a facção pelo nome só no plano com produção (o romaneio também existe no Estilista).
  if new.contractor_id is null and private.plan_allows(new.org_id, 'producao') then
    new.contractor_id := private.contractor_for_name(new.org_id, new.contractor_name, new.contractor_contact);
  end if;
  -- Na troca de facção (ou na remessa nova), o combinado vem do cadastro.
  if tg_op = 'INSERT' or new.contractor_id is distinct from old.contractor_id then
    select name, contact, second_quality_pct into c
      from public.contractors where id = new.contractor_id and org_id = new.org_id;
    if found then
      new.contractor_name := c.name;
      new.contractor_contact := coalesce(c.contact, new.contractor_contact);
      new.second_quality_pct := c.second_quality_pct;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_subcontract_lot_contractor() from public, anon, authenticated;

create trigger product_subcontract_lots_contractor
  before insert or update of contractor_id, contractor_name on public.product_subcontract_lots
  for each row execute function private.tg_subcontract_lot_contractor();

-- Romaneios que já existem: uma facção por nome distinto em cada organização.
create function private.link_subcontract_lots(p_org_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select id, org_id, contractor_name, contractor_contact
      from public.product_subcontract_lots
     where contractor_id is null and (p_org_id is null or org_id = p_org_id)
     order by created_at, number
  loop
    update public.product_subcontract_lots
       set contractor_id = private.contractor_for_name(r.org_id, r.contractor_name, r.contractor_contact)
     where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function private.link_subcontract_lots(uuid) from public, anon, authenticated;

select private.link_subcontract_lots();

-- ---------------------------------------------------------------------------
-- Pagamentos registrados
-- ---------------------------------------------------------------------------

create table public.contractor_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  contractor_id uuid not null,
  paid_on date not null default current_date,
  amount_cents integer not null check (amount_cents > 0 and amount_cents < 100000000),
  -- A remessa a que o pagamento se refere (opcional); apagar a remessa deixa o pagamento sem ela.
  lot_id uuid,
  note text check (note is null or char_length(note) <= 600),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (contractor_id, org_id) references public.contractors (id, org_id) on delete cascade,
  foreign key (lot_id, org_id) references public.product_subcontract_lots (id, org_id) on delete set null (lot_id)
);

create index contractor_payments_org_idx on public.contractor_payments (org_id);
create index contractor_payments_contractor_idx on public.contractor_payments (contractor_id, paid_on desc);
create index contractor_payments_lot_idx on public.contractor_payments (lot_id);

-- A remessa citada tem que ser desta facção; quem registrou é quem está logado.
create function private.tg_contractor_payment_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lot_id is not null and not exists (
    select 1 from public.product_subcontract_lots l
     where l.id = new.lot_id and l.org_id = new.org_id and l.contractor_id = new.contractor_id
  ) then
    raise exception 'Esta remessa não é desta facção.' using errcode = 'invalid_parameter_value';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

revoke all on function private.tg_contractor_payment_prepare() from public, anon, authenticated;

create trigger contractor_payments_prepare
  before insert on public.contractor_payments
  for each row execute function private.tg_contractor_payment_prepare();

alter table public.contractor_payments enable row level security;

create policy contractor_payments_select on public.contractor_payments for select to authenticated
  using (private.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
create policy contractor_payments_insert on public.contractor_payments for insert to authenticated
  with check (private.can_pay_contractors(org_id));
create policy contractor_payments_delete on public.contractor_payments for delete to authenticated
  using (private.can_pay_contractors(org_id));

revoke all on public.contractor_payments from anon, authenticated;
grant select, insert, delete on public.contractor_payments to authenticated;

-- ---------------------------------------------------------------------------
-- Registro de atividade (sem nome, contato nem documento da facção: muitas são MEI)
-- ---------------------------------------------------------------------------

create function private.tg_activity_contractor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.org_id, 'faccao_cadastrada', 'contractor', new.id, '{}'::jsonb);
  elsif new.active is distinct from old.active then
    perform private.log_activity(new.org_id, case when new.active then 'faccao_reativada' else 'faccao_desativada' end,
      'contractor', new.id, '{}'::jsonb);
  else
    perform private.log_activity(new.org_id, 'faccao_editada', 'contractor', new.id, '{}'::jsonb);
  end if;
  return new;
end;
$$;

revoke all on function private.tg_activity_contractor() from public, anon, authenticated;

create trigger contractors_activity after insert or update on public.contractors
  for each row execute function private.tg_activity_contractor();

create function private.tg_activity_contractor_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.org_id, 'pagamento_faccao', 'contractor', new.contractor_id,
      jsonb_build_object('amount_cents', new.amount_cents));
    return new;
  end if;
  -- Apagado junto com a organização: não há onde registrar.
  if not exists (select 1 from public.orgs where id = old.org_id) then
    return old;
  end if;
  perform private.log_activity(old.org_id, 'pagamento_faccao_apagado', 'contractor', old.contractor_id,
    jsonb_build_object('amount_cents', old.amount_cents));
  return old;
end;
$$;

revoke all on function private.tg_activity_contractor_payment() from public, anon, authenticated;

create trigger contractor_payments_activity after insert or delete on public.contractor_payments
  for each row execute function private.tg_activity_contractor_payment();
