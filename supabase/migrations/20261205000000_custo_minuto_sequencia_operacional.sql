-- ---------------------------------------------------------------------------
-- Fase 10 · Fechamento Dono de Confecção / Facção:
--   1. Custo-minuto da organização (`orgs.minute_cost_cents`, em centavos/min)
--      para cálculo do custo industrial por minuto costurado e Poka-Yoke de
--      viabilidade de preço pago/cobrado por peça na facção.
--   2. Sequência operacional estruturada no produto (`products.operational_sequence`,
--      JSONB de etapas `{ order, operation, machine, timeMinutes, seamAllowanceCm, notes }`)
--      com soma automática do tempo padrão (min) e sugestão de custo de costura.
-- ---------------------------------------------------------------------------

alter table public.orgs
  add column minute_cost_cents integer
    check (minute_cost_cents is null or (minute_cost_cents >= 0 and minute_cost_cents <= 100000));

grant update (minute_cost_cents) on public.orgs to authenticated;

alter table public.products
  add column operational_sequence jsonb not null default '[]'::jsonb
    check (jsonb_typeof(operational_sequence) = 'array');

grant insert (operational_sequence) on public.products to authenticated;
grant update (operational_sequence) on public.products to authenticated;

-- 3. Protege a sequência operacional quando a peça-piloto estiver lacrada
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
  ) then
    raise exception 'Piloto lacrada: destrave para mudar a ficha.' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;

