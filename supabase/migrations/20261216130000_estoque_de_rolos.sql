-- Fase 11.11: estoque de rolos.
--
--   * fabric_rolls: rolo de um tecido cadastrado (partida, largura útil real medida no rolo, metros que
--     restam, cor). A situação não é gravada: sai das reservas (reservado), dos metros (usado, em 0 m)
--     e, fora isso, disponível. Assim ela nunca fica diferente do que aconteceu.
--   * fabric_roll_reservations: o rolo reservado numa OP. Uma reserva aberta por rolo (índice parcial).
--     A baixa dos metros é só por confirm_roll_usage, com os metros usados que a pessoa informa: nenhuma
--     troca de etapa da OP (nem a do gatilho da remessa à facção) mexe no estoque.
--   * OP cancelada ou apagada solta as reservas abertas; a reserva confirmada fica (histórico), sem a OP.
--   * Rolo com baixa confirmada não é apagado (só junto com o tecido ou a organização).
--   * Plano Confecção (recurso producao, o mesmo da OP); quem mexe é quem mexe nas OPs
--     (private.can_manage_production). Todo membro lê. Ler nunca é bloqueado pelo plano.

-- ---------------------------------------------------------------------------
-- Rolos
-- ---------------------------------------------------------------------------

create table public.fabric_rolls (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  fabric_id uuid not null,
  -- Partida (lote de tingimento do fornecedor): rolos da mesma partida têm o mesmo tom.
  lot_code text not null check (char_length(btrim(lot_code)) between 1 and 60),
  -- Largura útil real, medida ourela a ourela no rolo (mm).
  width_mm integer not null check (width_mm between 100 and 5000),
  -- Metros na entrada e metros que restam.
  initial_meters numeric(9, 2) not null check (initial_meters > 0 and initial_meters < 100000),
  meters numeric(9, 2) not null default 0 check (meters >= 0 and meters < 100000),
  color text check (color is null or char_length(color) <= 80),
  notes text check (notes is null or char_length(notes) <= 300),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (fabric_id, org_id) references public.fabrics (id, org_id) on delete cascade
);

create index fabric_rolls_org_idx on public.fabric_rolls (org_id);
create index fabric_rolls_fabric_idx on public.fabric_rolls (fabric_id);

create trigger fabric_rolls_updated_at
  before update on public.fabric_rolls
  for each row execute function private.set_updated_at();

create table public.fabric_roll_reservations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  roll_id uuid not null,
  -- Null depois que a OP é apagada (só fica a reserva confirmada).
  order_id uuid,
  -- Foto do número da OP (para o histórico do rolo sem a OP).
  order_number integer not null default 0,
  -- Metros usados, só pela confirmação.
  used_m numeric(9, 2) check (used_m is null or (used_m > 0 and used_m < 100000)),
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users (id) on delete set null,
  reserved_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((confirmed_at is null) = (used_m is null)),
  foreign key (roll_id, org_id) references public.fabric_rolls (id, org_id) on delete cascade,
  foreign key (order_id, org_id) references public.production_orders (id, org_id) on delete set null (order_id)
);

create index fabric_roll_reservations_org_idx on public.fabric_roll_reservations (org_id);
create index fabric_roll_reservations_order_idx on public.fabric_roll_reservations (order_id);
-- Um rolo fica reservado numa OP por vez.
create unique index fabric_roll_reservations_open_key on public.fabric_roll_reservations (roll_id) where confirmed_at is null;

-- Rolo novo começa com os metros da entrada; metros só mudam à mão com o rolo livre.
create function private.tg_fabric_roll_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.meters := new.initial_meters;
    new.created_at := now();
    new.created_by := auth.uid();
    return new;
  end if;
  new.org_id := old.org_id;
  new.fabric_id := old.fabric_id;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  -- A baixa (confirm_roll_usage) passa por aqui com a marca da transação.
  if new.meters is distinct from old.meters
     and coalesce(current_setting('alinhavo.roll_usage', true), '') <> 'on' then
    if exists (select 1 from public.fabric_roll_reservations where roll_id = old.id and confirmed_at is null) then
      raise exception 'Este rolo está reservado numa OP: confirme os metros usados ou solte a reserva antes de corrigir os metros.'
        using errcode = '22023';
    end if;
    if new.meters > new.initial_meters then
      new.initial_meters := new.meters;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_fabric_roll_prepare() from public, anon, authenticated;

create trigger fabric_rolls_prepare
  before insert or update on public.fabric_rolls
  for each row execute function private.tg_fabric_roll_prepare();

-- Rolo com baixa confirmada guarda o histórico: não sai (só com o tecido ou a organização).
create function private.tg_fabric_roll_keep_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.fabric_roll_reservations where roll_id = old.id and confirmed_at is not null)
     and exists (select 1 from public.fabrics where id = old.fabric_id)
     and exists (select 1 from public.orgs where id = old.org_id) then
    raise exception 'Este rolo já teve metros usados numa OP: ele fica no estoque para o histórico.' using errcode = '22023';
  end if;
  return old;
end;
$$;

revoke all on function private.tg_fabric_roll_keep_history() from public, anon, authenticated;

create trigger fabric_rolls_keep_history
  before delete on public.fabric_rolls
  for each row execute function private.tg_fabric_roll_keep_history();

alter table public.fabric_rolls enable row level security;

create policy fabric_rolls_select on public.fabric_rolls for select to authenticated
  using (private.is_org_member(org_id));
create policy fabric_rolls_insert on public.fabric_rolls for insert to authenticated
  with check (private.can_manage_production(org_id));
create policy fabric_rolls_update on public.fabric_rolls for update to authenticated
  using (private.can_manage_production(org_id))
  with check (private.can_manage_production(org_id));
create policy fabric_rolls_delete on public.fabric_rolls for delete to authenticated
  using (private.can_manage_production(org_id));

revoke all on public.fabric_rolls from anon, authenticated;
grant select, delete on public.fabric_rolls to authenticated;
grant insert (org_id, fabric_id, lot_code, width_mm, initial_meters, color, notes) on public.fabric_rolls to authenticated;
grant update (lot_code, width_mm, meters, color, notes) on public.fabric_rolls to authenticated;

-- ---------------------------------------------------------------------------
-- Reservas na OP
-- ---------------------------------------------------------------------------

create function private.tg_fabric_roll_reservation_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  v_meters numeric;
begin
  select number, stage into o from public.production_orders where id = new.order_id and org_id = new.org_id;
  if not found then
    raise exception 'Esta OP não é desta organização.' using errcode = '22023';
  end if;
  if o.stage in ('pronto', 'cancelada') then
    raise exception 'A OP nº % está %: não reserva rolo.', o.number,
      case o.stage when 'pronto' then 'pronta' else 'cancelada' end using errcode = '22023';
  end if;
  select meters into v_meters from public.fabric_rolls where id = new.roll_id and org_id = new.org_id for update;
  if v_meters is null or v_meters <= 0 then
    raise exception 'Este rolo não tem metros para reservar.' using errcode = '22023';
  end if;
  if exists (select 1 from public.fabric_roll_reservations where roll_id = new.roll_id and confirmed_at is null) then
    raise exception 'Este rolo já está reservado numa OP.' using errcode = '22023';
  end if;
  new.order_number := o.number;
  new.used_m := null;
  new.confirmed_at := null;
  new.confirmed_by := null;
  new.reserved_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

revoke all on function private.tg_fabric_roll_reservation_prepare() from public, anon, authenticated;

create trigger fabric_roll_reservations_prepare
  before insert on public.fabric_roll_reservations
  for each row execute function private.tg_fabric_roll_reservation_prepare();

alter table public.fabric_roll_reservations enable row level security;

create policy fabric_roll_reservations_select on public.fabric_roll_reservations for select to authenticated
  using (private.is_org_member(org_id));
create policy fabric_roll_reservations_insert on public.fabric_roll_reservations for insert to authenticated
  with check (private.can_manage_production(org_id));
-- Soltar a reserva: só a aberta. A confirmada é histórico.
create policy fabric_roll_reservations_delete on public.fabric_roll_reservations for delete to authenticated
  using (private.can_manage_production(org_id) and confirmed_at is null);

revoke all on public.fabric_roll_reservations from anon, authenticated;
grant select, delete on public.fabric_roll_reservations to authenticated;
grant insert (org_id, roll_id, order_id) on public.fabric_roll_reservations to authenticated;

-- OP cancelada ou apagada solta as reservas abertas (a confirmada fica, sem a OP).
create function private.tg_production_order_release_rolls()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.fabric_roll_reservations where order_id = old.id and confirmed_at is null;
    return old;
  end if;
  if new.stage = 'cancelada' and old.stage is distinct from 'cancelada' then
    delete from public.fabric_roll_reservations where order_id = new.id and confirmed_at is null;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_production_order_release_rolls() from public, anon, authenticated;

create trigger production_orders_release_rolls_update after update of stage on public.production_orders
  for each row execute function private.tg_production_order_release_rolls();
create trigger production_orders_release_rolls_delete before delete on public.production_orders
  for each row execute function private.tg_production_order_release_rolls();

-- ---------------------------------------------------------------------------
-- A baixa: os metros usados que a pessoa confirma
-- ---------------------------------------------------------------------------

create function public.confirm_roll_usage(p_reservation_id uuid, p_used_m numeric)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_meters numeric;
  v_left numeric;
begin
  select * into r from public.fabric_roll_reservations where id = p_reservation_id for update;
  if not found or not private.is_org_member(r.org_id) then
    raise exception 'Reserva não encontrada.' using errcode = '22023';
  end if;
  perform private.require_plan(r.org_id, 'producao');
  if not private.can_manage_production(r.org_id) then
    raise exception 'Só donos, admins, modelistas e estilistas confirmam os metros usados.' using errcode = '42501';
  end if;
  if r.confirmed_at is not null then
    raise exception 'Os metros deste rolo nesta OP já foram confirmados.' using errcode = '22023';
  end if;
  if p_used_m is null or p_used_m <= 0 or p_used_m <> round(p_used_m, 2) then
    raise exception 'Informe os metros usados (mais que zero, até 2 casas). Rolo que não foi usado: solte a reserva.'
      using errcode = '22023';
  end if;
  select meters into v_meters from public.fabric_rolls where id = r.roll_id and org_id = r.org_id for update;
  if p_used_m > v_meters then
    raise exception 'O rolo tem % m: não dá para usar % m.', v_meters, p_used_m using errcode = '22023';
  end if;
  v_left := v_meters - p_used_m;
  perform set_config('alinhavo.roll_usage', 'on', true);
  update public.fabric_rolls set meters = v_left where id = r.roll_id;
  perform set_config('alinhavo.roll_usage', 'off', true);
  update public.fabric_roll_reservations
    set used_m = p_used_m, confirmed_at = now(), confirmed_by = auth.uid()
    where id = r.id;
  return v_left;
end;
$$;

revoke all on function public.confirm_roll_usage(uuid, numeric) from public, anon;
grant execute on function public.confirm_roll_usage(uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Registro de atividade (só números; a partida e a cor ficam fora)
-- ---------------------------------------------------------------------------

create function private.tg_activity_fabric_roll()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.log_activity(new.org_id, 'rolo_cadastrado', 'fabric_roll', new.id,
    jsonb_build_object('metros', new.initial_meters, 'largura_mm', new.width_mm));
  return new;
end;
$$;

revoke all on function private.tg_activity_fabric_roll() from public, anon, authenticated;

create trigger fabric_rolls_activity after insert on public.fabric_rolls
  for each row execute function private.tg_activity_fabric_roll();

create function private.tg_activity_fabric_roll_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.org_id, 'rolo_reservado', 'fabric_roll', new.roll_id,
      jsonb_build_object('numero', new.order_number));
  elsif new.confirmed_at is not null and old.confirmed_at is null then
    perform private.log_activity(new.org_id, 'rolo_baixa', 'fabric_roll', new.roll_id,
      jsonb_build_object('numero', new.order_number, 'metros', new.used_m));
  end if;
  return new;
end;
$$;

revoke all on function private.tg_activity_fabric_roll_reservation() from public, anon, authenticated;

create trigger fabric_roll_reservations_activity after insert or update on public.fabric_roll_reservations
  for each row execute function private.tg_activity_fabric_roll_reservation();
