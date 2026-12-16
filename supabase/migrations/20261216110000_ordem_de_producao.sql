-- Fase 11.8: Ordem de Produção (OP) e o quadro de OPs.
--
--   * production_orders: a OP (número por organização, produto, cor, grade, entrega, etapa, risco).
--     Etapas: corte → costura (interna) → faccao → acabamento → pronto, e cancelada.
--   * production_order_events: cada entrada numa etapa, gravada só pelo gatilho (tempo por etapa).
--   * product_subcontract_lots.order_id: a remessa à facção sai da OP; a OP em corte ou costura
--     passa para facção na mesma transação. Remessa nova em OP pronta ou cancelada é recusada.
--   * Plano Confecção (recurso producao, da 11.7). Quem edita produtos cria, move e apaga.
--   * Chaves seguem a organização (cascade / set null): apagar a organização leva tudo.

-- ---------------------------------------------------------------------------
-- Pré-requisitos das chaves compostas
-- ---------------------------------------------------------------------------

alter table public.product_colorways add constraint product_colorways_id_org_key unique (id, org_id);
alter table public.markers add constraint markers_id_org_key unique (id, org_id);

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------

create function private.can_manage_production(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_org_role(p_org_id, array['owner', 'admin', 'modelista', 'estilista']::public.org_role[])
    and private.plan_allows(p_org_id, 'producao');
$$;

revoke all on function private.can_manage_production(uuid) from public, anon;
grant execute on function private.can_manage_production(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- OP
-- ---------------------------------------------------------------------------

create table public.production_orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  -- Numerado pelo banco (gatilho), 1, 2, 3… por organização.
  number integer not null default 0,
  product_id uuid not null,
  colorway_id uuid,
  -- Foto do nome da cor (a variante pode ser apagada depois).
  colorway_name text check (colorway_name is null or char_length(colorway_name) <= 80),
  -- tamanho → peças a produzir
  quantities jsonb not null check (jsonb_typeof(quantities) = 'object' and pg_column_size(quantities) < 4000),
  due_on date,
  stage text not null default 'corte'
    check (stage in ('corte', 'costura', 'faccao', 'acabamento', 'pronto', 'cancelada')),
  marker_id uuid,
  notes text check (notes is null or char_length(notes) <= 600),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, number),
  foreign key (product_id, org_id) references public.products (id, org_id) on delete cascade,
  foreign key (colorway_id, org_id) references public.product_colorways (id, org_id) on delete set null (colorway_id),
  foreign key (marker_id, org_id) references public.markers (id, org_id) on delete set null (marker_id)
);

create index production_orders_org_stage_idx on public.production_orders (org_id, stage);
create index production_orders_product_idx on public.production_orders (product_id);

create trigger production_orders_updated_at
  before update on public.production_orders
  for each row execute function private.set_updated_at();

-- Número, grade, e cor e risco do mesmo produto.
create function private.tg_production_order_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_val jsonb;
  v_total bigint := 0;
  v_name text;
begin
  if tg_op = 'INSERT' then
    -- Um número por vez em cada organização.
    perform pg_advisory_xact_lock(hashtextextended('production_orders:' || new.org_id::text, 0));
    select coalesce(max(number), 0) + 1 into new.number from public.production_orders where org_id = new.org_id;
    new.created_at := now();
    new.created_by := auth.uid();
  else
    new.number := old.number;
    new.product_id := old.product_id;
    new.org_id := old.org_id;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;

  for v_key, v_val in select key, value from jsonb_each(new.quantities) loop
    if char_length(btrim(v_key)) not between 1 and 20 or jsonb_typeof(v_val) <> 'number'
       or (v_val::text)::numeric <> trunc((v_val::text)::numeric)
       or (v_val::text)::numeric < 0 or (v_val::text)::numeric > 100000 then
      raise exception 'Cada tamanho da OP precisa de uma quantidade inteira de 0 a 100 000.' using errcode = '22023';
    end if;
    v_total := v_total + (v_val::text)::bigint;
  end loop;
  if v_total < 1 then
    raise exception 'A OP precisa de pelo menos uma peça.' using errcode = '22023';
  end if;

  if new.colorway_id is not null and (tg_op = 'INSERT' or new.colorway_id is distinct from old.colorway_id) then
    select name into v_name from public.product_colorways
      where id = new.colorway_id and org_id = new.org_id and product_id = new.product_id;
    if not found then
      raise exception 'Esta cor não é deste produto.' using errcode = '22023';
    end if;
    new.colorway_name := v_name;
  end if;

  if new.marker_id is not null and (tg_op = 'INSERT' or new.marker_id is distinct from old.marker_id) then
    if not exists (select 1 from public.markers
                   where id = new.marker_id and org_id = new.org_id and product_id = new.product_id) then
      raise exception 'Este risco não é deste produto.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_production_order_prepare() from public, anon, authenticated;

create trigger production_orders_prepare
  before insert or update on public.production_orders
  for each row execute function private.tg_production_order_prepare();

alter table public.production_orders enable row level security;

create policy production_orders_select on public.production_orders for select to authenticated
  using (private.is_org_member(org_id));
create policy production_orders_insert on public.production_orders for insert to authenticated
  with check (private.can_manage_production(org_id));
create policy production_orders_update on public.production_orders for update to authenticated
  using (private.can_manage_production(org_id))
  with check (private.can_manage_production(org_id));
create policy production_orders_delete on public.production_orders for delete to authenticated
  using (private.can_manage_production(org_id));

revoke all on public.production_orders from anon, authenticated;
grant select, delete on public.production_orders to authenticated;
grant insert (org_id, product_id, colorway_id, quantities, due_on, stage, marker_id, notes)
  on public.production_orders to authenticated;
grant update (colorway_id, quantities, due_on, stage, marker_id, notes) on public.production_orders to authenticated;

-- ---------------------------------------------------------------------------
-- Etapas (tempo por etapa)
-- ---------------------------------------------------------------------------

create table public.production_order_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  order_id uuid not null,
  stage text not null,
  entered_at timestamptz not null default now(),
  changed_by uuid default auth.uid() references auth.users (id) on delete set null,
  foreign key (order_id, org_id) references public.production_orders (id, org_id) on delete cascade
);
create index production_order_events_org_idx on public.production_order_events (org_id);
create index production_order_events_order_idx on public.production_order_events (order_id, entered_at);

alter table public.production_order_events enable row level security;
create policy production_order_events_select on public.production_order_events for select to authenticated
  using (private.is_org_member(org_id));
revoke all on public.production_order_events from anon, authenticated;
grant select on public.production_order_events to authenticated;

create function private.tg_production_order_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    insert into public.production_order_events (org_id, order_id, stage) values (new.org_id, new.id, new.stage);
  end if;
  return null;
end;
$$;

revoke all on function private.tg_production_order_event() from public, anon, authenticated;

create trigger production_orders_stage_event after insert or update of stage on public.production_orders
  for each row execute function private.tg_production_order_event();

-- ---------------------------------------------------------------------------
-- Remessa à facção a partir da OP
-- ---------------------------------------------------------------------------

alter table public.product_subcontract_lots
  add column order_id uuid,
  add constraint product_subcontract_lots_order_fk
    foreign key (order_id, org_id) references public.production_orders (id, org_id) on delete set null (order_id);
create index product_subcontract_lots_order_idx on public.product_subcontract_lots (order_id);

create function private.tg_subcontract_lot_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
begin
  if new.order_id is null or (tg_op = 'UPDATE' and new.order_id is not distinct from old.order_id) then
    return new;
  end if;
  -- A remessa ligada a uma OP é do plano com produção (o romaneio também existe no Estilista).
  if not private.plan_allows(new.org_id, 'producao') then
    perform private.require_plan(new.org_id, 'producao');
  end if;
  select * into o from public.production_orders where id = new.order_id and org_id = new.org_id for update;
  if not found or o.product_id <> new.product_id then
    raise exception 'Esta OP não é deste produto.' using errcode = '22023';
  end if;
  if o.stage in ('pronto', 'cancelada') then
    raise exception 'A OP nº % está %: não recebe remessa nova.', o.number,
      case o.stage when 'pronto' then 'pronta' else 'cancelada' end using errcode = '22023';
  end if;
  if new.colorway_name is null then
    new.colorway_name := o.colorway_name;
  end if;
  -- Mandou para a facção: a OP em corte ou costura passa para facção (nunca volta de acabamento).
  if o.stage in ('corte', 'costura') then
    update public.production_orders set stage = 'faccao' where id = o.id;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_subcontract_lot_order() from public, anon, authenticated;

create trigger product_subcontract_lots_order
  before insert or update of order_id on public.product_subcontract_lots
  for each row execute function private.tg_subcontract_lot_order();

-- ---------------------------------------------------------------------------
-- Registro de atividade (número e etapa; nada pessoal)
-- ---------------------------------------------------------------------------

create function private.tg_activity_production_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.org_id, 'op_criada', 'production_order', new.id,
      jsonb_build_object('numero', new.number));
    return new;
  elsif tg_op = 'UPDATE' then
    if new.stage is distinct from old.stage then
      perform private.log_activity(new.org_id, 'op_etapa', 'production_order', new.id,
        jsonb_build_object('numero', new.number, 'etapa', new.stage));
    end if;
    return new;
  end if;
  -- Apagada junto com a organização (ou com o produto da organização apagada): não há onde registrar.
  if not exists (select 1 from public.orgs where id = old.org_id) then
    return old;
  end if;
  perform private.log_activity(old.org_id, 'op_apagada', 'production_order', old.id,
    jsonb_build_object('numero', old.number));
  return old;
end;
$$;

revoke all on function private.tg_activity_production_order() from public, anon, authenticated;

create trigger production_orders_activity after insert or update or delete on public.production_orders
  for each row execute function private.tg_activity_production_order();
