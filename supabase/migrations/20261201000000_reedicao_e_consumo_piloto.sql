-- ===========================================================================
-- Fase 8.4 · Reedição de modelo (carryover) com prova obrigatória ao trocar
-- tecido e consumo medido na peça-piloto (texografia em 3 estágios)
--
-- 1. `products.reissued_from_product_id`: liga o produto ao modelo original
--    da mesma organização (chave composta `(reissued_from_product_id, org_id)`
--    referenciando `products(id, org_id)` on delete set null) e impede
--    auto-referência (`reissued_from_product_id <> id`).
-- 2. `products.pilot_consumption_m`: consumo linear medido no corte da peça-
--    piloto (em metros por peça, > 0 e <= 50), que entra no comparativo em 3
--    estágios (estimado, piloto e risco do encaixe). Fica travado pelo lacre
--    da piloto junto com os demais campos da ficha definitiva.
-- 3. `seal_product`: se o produto é reedição de outro e o `fabric_id` mudou em
--    relação ao produto original, exige ao menos 1 prova registrada em
--    `product_fittings` antes de permitir lacrar a piloto.
-- ===========================================================================

alter table public.products
  add column reissued_from_product_id uuid,
  add column pilot_consumption_m numeric(6, 3)
    check (pilot_consumption_m is null or (pilot_consumption_m > 0 and pilot_consumption_m <= 50)),
  add constraint products_reissued_not_self
    check (reissued_from_product_id is null or reissued_from_product_id <> id),
  add constraint products_reissued_same_org_fk
    foreign key (reissued_from_product_id, org_id)
    references public.products(id, org_id)
    on delete set null;

create index products_reissued_from_idx on public.products (org_id, reissued_from_product_id)
  where reissued_from_product_id is not null;

grant insert (reissued_from_product_id, pilot_consumption_m) on public.products to authenticated;
grant update (reissued_from_product_id, pilot_consumption_m) on public.products to authenticated;

-- Atualiza a trava do lacre para proteger também `reissued_from_product_id` e `pilot_consumption_m`.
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
  ) then
    raise exception 'Piloto lacrada: destrave para mudar a ficha.' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;

-- Atualiza `seal_product`: reedição com mesmo tecido herda a aprovação do modelo original;
-- reedição com troca de tecido ou modelo inédito exige a última prova aprovada.
create or replace function public.seal_product(p_product_id uuid, p_tech_pack_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sealed timestamptz;
  v_fabric uuid;
  v_reissued_from uuid;
  v_orig_fabric uuid;
  v_last text;
  v_rev integer;
begin
  select org_id, sealed_at, fabric_id, reissued_from_product_id
    into v_org, v_sealed, v_fabric, v_reissued_from
    from public.products
   where id = p_product_id;
  if v_org is null or not private.can_edit_products(v_org) then
    raise exception 'Sem permissão para lacrar este produto.' using errcode = 'insufficient_privilege';
  end if;
  if v_sealed is not null then
    raise exception 'A piloto já está lacrada.' using errcode = 'invalid_parameter_value';
  end if;
  select result into v_last from public.product_fittings where product_id = p_product_id order by number desc limit 1;
  if v_reissued_from is not null then
    select fabric_id into v_orig_fabric from public.products where id = v_reissued_from and org_id = v_org;
    if v_fabric is distinct from v_orig_fabric and v_last is distinct from 'aprovada' then
      raise exception 'Reedição com troca de tecido exige registrar ao menos 1 prova aprovada antes de lacrar a piloto.' using errcode = 'invalid_parameter_value';
    end if;
  elsif v_last is distinct from 'aprovada' then
    raise exception 'Só dá para lacrar com a última prova aprovada.' using errcode = 'invalid_parameter_value';
  end if;
  if p_tech_pack_id is not null and not exists (
    select 1 from public.tech_packs tp where tp.id = p_tech_pack_id and tp.product_id = p_product_id and tp.org_id = v_org
  ) then
    raise exception 'A ficha não é deste produto.' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(max(revision), 0) + 1 into v_rev from public.product_seals where product_id = p_product_id;
  insert into public.product_seals (org_id, product_id, revision, action, tech_pack_id, created_by)
  values (v_org, p_product_id, v_rev, 'lacre', p_tech_pack_id, auth.uid());
  update public.products set sealed_at = now() where id = p_product_id;
  return v_rev;
end;
$$;
