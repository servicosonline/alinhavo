-- ===========================================================================
-- Fase 13.5 · Rolo estreito não passa
--
-- 1. `markers.used_width_mm`: a largura que as peças do risco ocupam no tecido
--    aberto. Quem mede é o app, que remonta e confere o risco antes de salvar
--    (`buildMarkerLayout`, campo `usedWidthMm` do layout); o gatilho a copia,
--    então vale para o risco salvo na tela e para o da fila. Risco de antes
--    desta migração não a tem: vale a largura nominal (`width_mm`).
-- 2. A trava é antes da tesoura: rolo mais estreito que o risco da OP não é
--    reservado, e a OP não troca para um risco que não cabe nos rolos já
--    reservados. As duas travam a linha da OP, então não se cruzam.
-- 3. A baixa nunca é recusada pela largura, porque registra um corte que já
--    aconteceu (reserva antiga, rolo medido de novo): pede o motivo, que vai
--    para `process_overrides` na mesma transação.
--
-- Sempre largura útil com largura útil, do tecido aberto: a do rolo é medida
-- sem a ourela, e o tubo já entra aberto. O risco de forro, contraste ou
-- entretela não diz nada do rolo, que é do tecido principal.
-- ===========================================================================

alter table public.markers add column used_width_mm integer
  check (used_width_mm between 1 and width_mm);

create function private.tg_marker_used_width()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_used numeric;
begin
  new.used_width_mm := null;
  if jsonb_typeof(new.layout -> 'usedWidthMm') = 'number' then
    v_used := ceil((new.layout ->> 'usedWidthMm')::numeric);
    -- Fora da faixa não é medida: fica a largura nominal.
    if v_used between 1 and new.width_mm then
      new.used_width_mm := v_used::integer;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_marker_used_width() from public, anon, authenticated;

create trigger markers_largura_ocupada
  before insert on public.markers
  for each row execute function private.tg_marker_used_width();

-- A largura útil que o rolo precisa ter para o risco; nulo quando o risco não é do tecido principal.
-- A mesma regra de `requiredWidthMm` no app (lib/fabric-rolls.ts).
create function private.marker_required_width(p_marker_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(used_width_mm, width_mm) from public.markers
   where id = p_marker_id and coalesce(layout ->> 'fabricRole', 'principal') in ('principal', 'all');
$$;

-- 1475 → "147,5"
create function private.cm_text(p_mm integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(trim_scale(p_mm / 10.0)::text, '.', ',');
$$;

revoke all on function private.marker_required_width(uuid) from public, anon, authenticated;
revoke all on function private.cm_text(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Na reserva
-- ---------------------------------------------------------------------------

create or replace function private.tg_fabric_roll_reservation_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  v_meters numeric;
  v_width integer;
  v_needed integer;
begin
  -- `for share`: o risco da OP não muda enquanto a reserva entra.
  select number, stage, marker_id into o from public.production_orders
    where id = new.order_id and org_id = new.org_id for share;
  if not found then
    raise exception 'Esta OP não é desta organização.' using errcode = '22023';
  end if;
  if o.stage in ('pronto', 'cancelada') then
    raise exception 'A OP nº % está %: não reserva rolo.', o.number,
      case o.stage when 'pronto' then 'pronta' else 'cancelada' end using errcode = '22023';
  end if;
  select meters, width_mm into v_meters, v_width from public.fabric_rolls
    where id = new.roll_id and org_id = new.org_id for update;
  if v_meters is null or v_meters <= 0 then
    raise exception 'Este rolo não tem metros para reservar.' using errcode = '22023';
  end if;
  if exists (select 1 from public.fabric_roll_reservations where roll_id = new.roll_id and confirmed_at is null) then
    raise exception 'Este rolo já está reservado numa OP.' using errcode = '22023';
  end if;
  v_needed := private.marker_required_width(o.marker_id);
  if v_width < v_needed then
    raise exception 'Este rolo tem % cm úteis e o risco da OP ocupa % cm: ele não cabe. Encaixe de novo na largura do rolo e troque o risco da OP.',
      private.cm_text(v_width), private.cm_text(v_needed) using errcode = '22023';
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

-- ---------------------------------------------------------------------------
-- Ao trocar o risco da OP
-- ---------------------------------------------------------------------------

create function private.tg_order_marker_fits_rolls()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_needed integer;
  v_narrowest integer;
begin
  if new.marker_id is null or new.marker_id is not distinct from old.marker_id then
    return new;
  end if;
  v_needed := private.marker_required_width(new.marker_id);
  select min(r.width_mm) into v_narrowest
    from public.fabric_roll_reservations v join public.fabric_rolls r on r.id = v.roll_id
   where v.order_id = new.id and v.confirmed_at is null;
  if v_narrowest < v_needed then
    raise exception 'Este risco ocupa % cm e há rolo reservado na OP com % cm úteis: solte o rolo ou escolha um risco mais estreito.',
      private.cm_text(v_needed), private.cm_text(v_narrowest) using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function private.tg_order_marker_fits_rolls() from public, anon, authenticated;

create trigger production_orders_rolo_estreito
  before update of marker_id on public.production_orders
  for each row execute function private.tg_order_marker_fits_rolls();

-- ---------------------------------------------------------------------------
-- Na baixa
-- ---------------------------------------------------------------------------

alter table public.process_overrides drop constraint process_overrides_kind_check;
alter table public.process_overrides add constraint process_overrides_kind_check
  check (kind in ('lacre_fora_tolerancia', 'op_sem_piloto', 'producao_sem_piloto', 'rolo_estreito'));

-- A assinatura ganha o motivo: a antiga sai, para não haver duas com o mesmo nome.
drop function public.confirm_roll_usage(uuid, numeric);

create function public.confirm_roll_usage(p_reservation_id uuid, p_used_m numeric, p_reason text default null)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  o record;
  v_meters numeric;
  v_width integer;
  v_lot text;
  v_needed integer;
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
  select meters, width_mm, lot_code into v_meters, v_width, v_lot from public.fabric_rolls
    where id = r.roll_id and org_id = r.org_id for update;
  if p_used_m > v_meters then
    raise exception 'O rolo tem % m: não dá para usar % m.', v_meters, p_used_m using errcode = '22023';
  end if;

  -- Rolo mais estreito que o risco: o corte já aconteceu, então a baixa entra, mas com o motivo.
  select d.product_id, d.number, d.marker_id, m.number as marker_number into o
    from public.production_orders d left join public.markers m on m.id = d.marker_id
   where d.id = r.order_id;
  v_needed := private.marker_required_width(o.marker_id);
  if v_width < v_needed then
    if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
      raise exception 'O rolo % tem % cm úteis e o risco da OP ocupa % cm: informe o motivo para dar a baixa (de 3 a 500 caracteres).',
        v_lot, private.cm_text(v_width), private.cm_text(v_needed) using errcode = '22023';
    end if;
    insert into public.process_overrides (org_id, kind, product_id, order_id, reason, details, created_by)
    values (r.org_id, 'rolo_estreito', o.product_id, r.order_id, btrim(p_reason),
      jsonb_build_object('numero', o.number, 'partida', v_lot, 'rolo_mm', v_width,
        'risco', o.marker_number, 'risco_mm', v_needed, 'metros', p_used_m), auth.uid());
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

revoke all on function public.confirm_roll_usage(uuid, numeric, text) from public, anon;
grant execute on function public.confirm_roll_usage(uuid, numeric, text) to authenticated;
