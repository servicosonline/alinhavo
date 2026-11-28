-- ---------------------------------------------------------------------------
-- Fase 8.3 · Variantes de cor (colorways) e Ordem de Corte visual
-- Cada variante de cor do produto registra: nome da cor, hex opcional para a
-- amostra visual, tecido principal (especificação/cor do tecido), forro,
-- zíper, viés, linha de costura, avisos em destaque para corte/facção (ex.:
-- "Não passar a ferro", "Enfestar em sentido único") e quantidade a cortar por
-- tamanho (`quantities`, objeto JSON `{ "P": 10, "M": 20 }`).
-- Quando a peça-piloto está lacrada (`products.sealed_at is not null`), as
-- variantes ficam travadas junto com o restante da ficha definitiva.
-- ---------------------------------------------------------------------------

create table public.product_colorways (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  product_id uuid not null,
  name text not null,
  color_hex text,
  main_fabric text,
  lining text,
  zipper text,
  bias_tape text,
  thread text,
  care_warnings text,
  quantities jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint product_colorways_product_fk
    foreign key (product_id, org_id) references public.products(id, org_id) on delete cascade,
  constraint product_colorways_name_check
    check (char_length(btrim(name)) between 1 and 80),
  constraint product_colorways_hex_check
    check (color_hex is null or color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  constraint product_colorways_main_fabric_check
    check (main_fabric is null or char_length(main_fabric) <= 160),
  constraint product_colorways_lining_check
    check (lining is null or char_length(lining) <= 160),
  constraint product_colorways_zipper_check
    check (zipper is null or char_length(zipper) <= 160),
  constraint product_colorways_bias_tape_check
    check (bias_tape is null or char_length(bias_tape) <= 160),
  constraint product_colorways_thread_check
    check (thread is null or char_length(thread) <= 160),
  constraint product_colorways_warnings_check
    check (care_warnings is null or char_length(care_warnings) <= 400),
  constraint product_colorways_quantities_object_check
    check (jsonb_typeof(quantities) = 'object')
);

create index product_colorways_product_idx
  on public.product_colorways (product_id, position, created_at);

alter table public.product_colorways enable row level security;

create policy "Membros veem as variantes de cor da organização"
  on public.product_colorways for select to authenticated
  using (private.is_org_member(org_id));

create policy "Quem edita produtos cria variantes de cor"
  on public.product_colorways for insert to authenticated
  with check (private.can_edit_products(org_id));

create policy "Quem edita produtos altera variantes de cor"
  on public.product_colorways for update to authenticated
  using (private.can_edit_products(org_id))
  with check (private.can_edit_products(org_id));

create policy "Quem edita produtos apaga variantes de cor"
  on public.product_colorways for delete to authenticated
  using (private.can_edit_products(org_id));

-- Piloto lacrada: variantes de cor também ficam travadas (como aviamentos).
create function private.lock_sealed_colorways()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_product uuid := coalesce(new.product_id, old.product_id);
begin
  if exists (select 1 from public.products p where p.id = v_product and p.sealed_at is not null) then
    raise exception 'Piloto lacrada: destrave para mudar as variantes de cor.' using errcode = 'invalid_parameter_value';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger product_colorways_lacre_trava
  before insert or update or delete on public.product_colorways
  for each row execute function private.lock_sealed_colorways();
