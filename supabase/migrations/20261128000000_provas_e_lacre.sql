-- Alinhavo · Fase 8.1 · Diário de provas de caimento e lacre da piloto.
--
-- Regras:
--   * Provas (product_fittings): de 1 a 3 rodadas por produto (a terceira é o limite antes do descarte).
--     Cada rodada tem uma nota curta por critério da estilista (fio, assentamento, linha, equilíbrio,
--     folga e tempo de vestir), uma observação geral, o tamanho provado e o resultado.
--     Leitura: qualquer membro. Escrita: private.can_edit_products (owner, admin, modelista, estilista).
--   * Lacre (product_seals): histórico imutável. Cada linha é um lacre ou um destrave, com número de
--     revisão, quem fez, quando, o motivo (obrigatório no destrave) e a ficha gerada no lacre.
--     Ninguém escreve direto: só seal_product e unseal_product (parte 2 desta migração).
--   * products.sealed_at: preenchido só por seal_product e limpo só por unseal_product.
--   * Fotos das provas: bucket privado `provas` (parte 3 desta migração).

create table public.product_fittings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  product_id uuid not null,
  number integer not null check (number between 1 and 3),
  fitted_on date not null default current_date,
  fitted_by uuid references auth.users (id) on delete set null,
  size text check (char_length(size) <= 20),
  grain_note text check (char_length(grain_note) <= 300),
  hang_note text check (char_length(hang_note) <= 300),
  line_note text check (char_length(line_note) <= 300),
  balance_note text check (char_length(balance_note) <= 300),
  ease_note text check (char_length(ease_note) <= 300),
  donning_note text check (char_length(donning_note) <= 300),
  note text check (char_length(note) <= 1000),
  result text not null check (result in ('aprovada', 'ajustar', 'descartar')),
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, number),
  foreign key (product_id, org_id) references public.products (id, org_id) on delete cascade
);
create index product_fittings_org_id_idx on public.product_fittings (org_id);
create index product_fittings_product_id_idx on public.product_fittings (product_id);

create trigger product_fittings_updated_at before update on public.product_fittings
  for each row execute function private.set_updated_at();

create table public.product_seals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  product_id uuid not null,
  revision integer not null check (revision >= 1),
  action text not null check (action in ('lacre', 'destrave')),
  reason text check (char_length(btrim(reason)) between 3 and 500),
  tech_pack_id uuid references public.tech_packs (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (action = 'lacre' or reason is not null),
  unique (product_id, revision),
  foreign key (product_id, org_id) references public.products (id, org_id) on delete cascade
);
create index product_seals_org_id_idx on public.product_seals (org_id);

-- O histórico do lacre não muda nunca (mesmo gatilho das versões e das fichas).
create trigger product_seals_imutavel
  before update on public.product_seals
  for each row execute function private.block_version_update();

alter table public.products add column sealed_at timestamptz;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.product_fittings enable row level security;
alter table public.product_seals enable row level security;

create policy product_fittings_select on public.product_fittings for select to authenticated
  using (private.is_org_member(org_id));
create policy product_fittings_insert on public.product_fittings for insert to authenticated
  with check (private.can_edit_products(org_id));
create policy product_fittings_update on public.product_fittings for update to authenticated
  using (private.can_edit_products(org_id)) with check (private.can_edit_products(org_id));
create policy product_fittings_delete on public.product_fittings for delete to authenticated
  using (private.can_edit_products(org_id));

create policy product_seals_select on public.product_seals for select to authenticated
  using (private.is_org_member(org_id));

-- Lacre: só leitura direta; escrita pelas funções da parte 2.
revoke all on public.product_seals from anon, authenticated;
grant select on public.product_seals to authenticated;

-- sealed_at nunca é gravado direto pela tela (só pelas funções).
revoke update (sealed_at) on public.products from authenticated;

-- ---------------------------------------------------------------------------
-- Parte 2 · Lacrar, destravar e travar a ficha definitiva
-- ---------------------------------------------------------------------------

-- Lacra a piloto. A ficha (tech_packs) é gerada antes pelo app, com create_tech_pack, e vem em
-- p_tech_pack_id. Só lacra se a última prova estiver aprovada.
create function public.seal_product(p_product_id uuid, p_tech_pack_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sealed timestamptz;
  v_last text;
  v_rev integer;
begin
  select org_id, sealed_at into v_org, v_sealed from public.products where id = p_product_id;
  if v_org is null or not private.can_edit_products(v_org) then
    raise exception 'Sem permissão para lacrar este produto.' using errcode = 'insufficient_privilege';
  end if;
  if v_sealed is not null then
    raise exception 'A piloto já está lacrada.' using errcode = 'invalid_parameter_value';
  end if;
  select result into v_last from public.product_fittings where product_id = p_product_id order by number desc limit 1;
  if v_last is distinct from 'aprovada' then
    raise exception 'Só dá para lacrar com a última prova aprovada.' using errcode = 'invalid_parameter_value';
  end if;
  if p_tech_pack_id is not null and not exists (
    select 1 from public.tech_packs t where t.id = p_tech_pack_id and t.product_id = p_product_id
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

-- Destrava com motivo obrigatório; a própria pessoa que edita produtos faz, sem aprovação de terceiros.
create function public.unseal_product(p_product_id uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sealed timestamptz;
  v_rev integer;
begin
  select org_id, sealed_at into v_org, v_sealed from public.products where id = p_product_id;
  if v_org is null or not private.can_edit_products(v_org) then
    raise exception 'Sem permissão para destravar este produto.' using errcode = 'insufficient_privilege';
  end if;
  if v_sealed is null then
    raise exception 'A piloto não está lacrada.' using errcode = 'invalid_parameter_value';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Informe o motivo do destrave.' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(max(revision), 0) + 1 into v_rev from public.product_seals where product_id = p_product_id;
  insert into public.product_seals (org_id, product_id, revision, action, reason, created_by)
  values (v_org, p_product_id, v_rev, 'destrave', btrim(p_reason), auth.uid());
  update public.products set sealed_at = null where id = p_product_id;
  return v_rev;
end;
$$;

revoke all on function public.seal_product(uuid, uuid) from public, anon;
revoke all on function public.unseal_product(uuid, text) from public, anon;
grant execute on function public.seal_product(uuid, uuid) to authenticated;
grant execute on function public.unseal_product(uuid, text) to authenticated;

-- Produto lacrado: medidas, molde, tecido, descrição técnica e custos não mudam.
-- Status, prazo, foto, nome, referência e textos de venda continuam livres.
create function private.lock_sealed_product()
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
  ) then
    raise exception 'Piloto lacrada: destrave para mudar a ficha.' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;

create trigger products_lacre_trava
  before update on public.products
  for each row execute function private.lock_sealed_product();

-- Aviamentos também ficam travados com o produto lacrado.
create function private.lock_sealed_trims()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_product uuid := coalesce(new.product_id, old.product_id);
begin
  if exists (select 1 from public.products p where p.id = v_product and p.sealed_at is not null) then
    raise exception 'Piloto lacrada: destrave para mudar os aviamentos.' using errcode = 'invalid_parameter_value';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger product_trims_lacre_trava
  before insert or update or delete on public.product_trims
  for each row execute function private.lock_sealed_trims();
-- ---------------------------------------------------------------------------
-- Parte 3 · Fotos das provas (Storage, bucket privado `provas`)
-- Caminho: <org_id>/<product_id>/<rodada 1-3>/<nome>.(webp|jpg|png), até 300 KB.
-- Quem edita produtos envia e apaga; todo membro da organização lê.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provas', 'provas', false, 307200, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Organização do caminho, se ele tem o formato certo e o produto é dessa organização; null se não.
create function private.fitting_photo_org(p_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_product uuid;
begin
  if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[1-3]/[A-Za-z0-9_-]{1,64}\.(webp|jpg|png)$' then
    return null;
  end if;
  v_org := split_part(p_name, '/', 1)::uuid;
  v_product := split_part(p_name, '/', 2)::uuid;
  if not exists (select 1 from public.products p where p.id = v_product and p.org_id = v_org) then
    return null;
  end if;
  return v_org;
end;
$$;

create function private.can_edit_fitting_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.can_edit_products(private.fitting_photo_org(p_name)), false) $$;

create function private.can_read_fitting_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.is_org_member(private.fitting_photo_org(p_name)), false) $$;

revoke all on function private.fitting_photo_org(text) from public, anon;
revoke all on function private.can_edit_fitting_photo(text) from public, anon;
revoke all on function private.can_read_fitting_photo(text) from public, anon;
grant execute on function private.fitting_photo_org(text) to authenticated;
grant execute on function private.can_edit_fitting_photo(text) to authenticated;
grant execute on function private.can_read_fitting_photo(text) to authenticated;

create policy provas_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'provas' and private.can_edit_fitting_photo(name));
create policy provas_select on storage.objects for select to authenticated
  using (bucket_id = 'provas' and private.can_read_fitting_photo(name));
create policy provas_delete on storage.objects for delete to authenticated
  using (bucket_id = 'provas' and private.can_edit_fitting_photo(name));

-- ---------------------------------------------------------------------------
-- Parte 4 · Registro de atividade (sem texto livre no meta: só números)
-- ---------------------------------------------------------------------------

create function private.tg_activity_fitting_seal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'product_fittings' then
    perform private.log_activity(new.org_id, 'prova_registrada', 'product', new.product_id,
      jsonb_build_object('rodada', new.number, 'resultado', new.result));
  elsif tg_table_name = 'product_seals' then
    perform private.log_activity(new.org_id,
      case when new.action = 'lacre' then 'piloto_lacrada' else 'piloto_destravada' end,
      'product', new.product_id, jsonb_build_object('revisao', new.revision));
  end if;
  return new;
end;
$$;

revoke all on function private.tg_activity_fitting_seal() from public, anon, authenticated;

create trigger product_fittings_activity after insert on public.product_fittings
  for each row execute function private.tg_activity_fitting_seal();
create trigger product_seals_activity after insert on public.product_seals
  for each row execute function private.tg_activity_fitting_seal();