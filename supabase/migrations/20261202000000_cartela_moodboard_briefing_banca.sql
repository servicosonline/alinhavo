-- ---------------------------------------------------------------------------
-- Fase 8.5 · Cartela de cores e tecidos, moodboard (Gate 2), banca de croquis
-- (Gate 3: produção própria vs. private label) e briefing de superfície/lavanderia
-- ---------------------------------------------------------------------------

-- 1. Coleções: moodboard, cartela de cores (JSONB) e cartela de tecidos (UUID[])
alter table public.collections
  add column moodboard_notes text
    check (moodboard_notes is null or char_length(moodboard_notes) <= 4000),
  add column color_palette jsonb not null default '[]'::jsonb
    check (jsonb_typeof(color_palette) = 'array'),
  add column fabric_palette_ids uuid[] not null default '{}'::uuid[];

grant insert (moodboard_notes, color_palette, fabric_palette_ids) on public.collections to authenticated;
grant update (moodboard_notes, color_palette, fabric_palette_ids) on public.collections to authenticated;

-- 2. Produtos: banca de croquis (Gate 3) e briefings de superfície e lavanderia
alter table public.products
  add column sourcing_mode text not null default 'propria'
    check (sourcing_mode in ('propria', 'private_label')),
  add column sketch_board_decision text not null default 'pendente'
    check (sketch_board_decision in ('pendente', 'aprovado', 'descartado')),
  add column surface_briefing text
    check (surface_briefing is null or char_length(surface_briefing) <= 3000),
  add column laundry_briefing text
    check (laundry_briefing is null or char_length(laundry_briefing) <= 3000);

grant insert (sourcing_mode, sketch_board_decision, surface_briefing, laundry_briefing) on public.products to authenticated;
grant update (sourcing_mode, sketch_board_decision, surface_briefing, laundry_briefing) on public.products to authenticated;

-- 3. Atualiza a trava do lacre para proteger também os briefings técnicos e o modo de produção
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
  ) then
    raise exception 'Piloto lacrada: destrave para mudar a ficha.' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;
