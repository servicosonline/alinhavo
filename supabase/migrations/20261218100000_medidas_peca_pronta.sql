-- ===========================================================================
-- Fase 12.11 · Tabela da peça pronta: medidas da piloto
--
-- `products.pilot_measurements`: o que a modelista mediu na peça-piloto, para
-- sair na ficha ao lado da medida do molde. A piloto é de um tamanho só:
--   { "size": "40", "washed": true, "values": { "cintura": 842.5, ... } }
-- `washed` diz se a medida foi tirada depois da lavanderia. Valores em mm.
-- Trava com o lacre da piloto, como os outros campos da ficha.
-- ===========================================================================

create function private.valid_pilot_measurements(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_value jsonb;
  v_count integer := 0;
begin
  if jsonb_typeof(p) is distinct from 'object'
    or p - array['size', 'washed', 'values'] <> '{}'::jsonb
    or jsonb_typeof(p -> 'size') is distinct from 'string'
    or char_length(p ->> 'size') not between 1 and 40
    or jsonb_typeof(p -> 'washed') is distinct from 'boolean'
    or jsonb_typeof(p -> 'values') is distinct from 'object'
  then
    return false;
  end if;
  for v_key, v_value in select key, value from jsonb_each(p -> 'values') loop
    v_count := v_count + 1;
    if v_count > 30 or v_key !~ '^[a-z_]{3,30}$' or jsonb_typeof(v_value) <> 'number' then
      return false;
    end if;
    if (v_value #>> '{}')::numeric not between 1 and 5000 then
      return false;
    end if;
  end loop;
  return v_count > 0;
end;
$$;

revoke all on function private.valid_pilot_measurements(jsonb) from public, anon;
grant execute on function private.valid_pilot_measurements(jsonb) to authenticated, service_role;

alter table public.products
  add column pilot_measurements jsonb
    constraint products_pilot_measurements_valid
    check (pilot_measurements is null or private.valid_pilot_measurements(pilot_measurements));

grant insert (pilot_measurements) on public.products to authenticated;
grant update (pilot_measurements) on public.products to authenticated;

-- A trava do lacre passa a proteger também `pilot_measurements` (a lista de antes, inteira, e ele).
create or replace function private.lock_sealed_product()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.sealed_at is not null and new.sealed_at is not distinct from old.sealed_at and (
    new.size_chart_id is distinct from old.size_chart_id
    or new.pattern_id is distinct from old.pattern_id
    or new.fabric_id is distinct from old.fabric_id
    or new.technical_description is distinct from old.technical_description
    or new.sewing_cents is distinct from old.sewing_cents
    or new.laundry_cents is distinct from old.laundry_cents
    or new.waste_pct is distinct from old.waste_pct
    or new.reissued_from_product_id is distinct from old.reissued_from_product_id
    or new.pilot_consumption_m is distinct from old.pilot_consumption_m
    or new.sourcing_mode is distinct from old.sourcing_mode
    or new.surface_briefing is distinct from old.surface_briefing
    or new.laundry_briefing is distinct from old.laundry_briefing
    or new.operational_sequence is distinct from old.operational_sequence
    or new.pilot_measurements is distinct from old.pilot_measurements
  ) then
    raise exception 'Piloto lacrada: destrave para mudar a ficha.' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;
