-- Alinhavo · Fase 10.3 · Prova virtual no diário.
--
-- Uma rodada feita na Prova 3D vira uma entrada do diário do produto, marcada como virtual:
-- as capturas, o tamanho, o corpo e o tecido (em `setup`), a versão do molde e as notas dos
-- 6 critérios. Tabela própria, separada de `product_fittings`: a prova virtual não conta no
-- limite de 3 provas físicas e nunca serve para lacrar (seal_product só lê `product_fittings`).
--
-- Regras:
--   * Leitura: qualquer membro. Registrar e apagar: private.can_edit_products (owner, admin,
--     modelista, estilista; já confere o plano). Ninguém altera uma rodada registrada.
--   * O número (1, 2, 3…) é dado pelo banco, por produto. O molde tem que ser o ligado ao
--     produto e a versão tem que existir.
--   * Capturas: bucket privado `provas-virtuais`, caminho <org>/<produto>/<nome>.(jpg|png),
--     até 300 KB (a Prova manda até 4 de até 150 KB).

create table public.product_virtual_fittings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  product_id uuid not null,
  number integer not null check (number between 1 and 999),
  pattern_id uuid not null,
  pattern_version integer not null check (pattern_version >= 1),
  size text check (char_length(size) <= 20),
  -- Corpo, pose, tecido e o resto da configuração da Prova; só para mostrar (a tela lê com tolerância).
  setup jsonb not null default '{}'::jsonb check (jsonb_typeof(setup) = 'object' and pg_column_size(setup) < 4000),
  grain_note text check (char_length(grain_note) <= 300),
  hang_note text check (char_length(hang_note) <= 300),
  line_note text check (char_length(line_note) <= 300),
  balance_note text check (char_length(balance_note) <= 300),
  ease_note text check (char_length(ease_note) <= 300),
  donning_note text check (char_length(donning_note) <= 300),
  note text check (char_length(note) <= 1000),
  photos text[] not null check (cardinality(photos) between 1 and 4),
  fitted_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (product_id, number),
  foreign key (product_id, org_id) references public.products (id, org_id) on delete cascade
);
create index product_virtual_fittings_org_id_idx on public.product_virtual_fittings (org_id);
create index product_virtual_fittings_product_id_idx on public.product_virtual_fittings (product_id);

-- Número seguinte, molde do produto e versão existente; quem registrou é quem está logado.
create function private.prepare_virtual_fitting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.products p
     where p.id = new.product_id and p.org_id = new.org_id and p.pattern_id = new.pattern_id
  ) then
    raise exception 'O molde provado não é o molde ligado a este produto.' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (
    select 1 from public.pattern_versions v
     where v.pattern_id = new.pattern_id and v.org_id = new.org_id and v.number = new.pattern_version
  ) then
    raise exception 'Esta versão do molde não existe.' using errcode = 'invalid_parameter_value';
  end if;
  -- Trava por produto: duas rodadas ao mesmo tempo não pegam o mesmo número.
  perform 1 from public.products where id = new.product_id for update;
  select coalesce(max(number), 0) + 1 into new.number
    from public.product_virtual_fittings where product_id = new.product_id;
  new.fitted_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

revoke all on function private.prepare_virtual_fitting() from public, anon, authenticated;

create trigger product_virtual_fittings_prepare
  before insert on public.product_virtual_fittings
  for each row execute function private.prepare_virtual_fitting();

alter table public.product_virtual_fittings enable row level security;

create policy product_virtual_fittings_select on public.product_virtual_fittings for select to authenticated
  using (private.is_org_member(org_id));
create policy product_virtual_fittings_insert on public.product_virtual_fittings for insert to authenticated
  with check (private.can_edit_products(org_id));
create policy product_virtual_fittings_delete on public.product_virtual_fittings for delete to authenticated
  using (private.can_edit_products(org_id));

-- Sem update: a rodada registrada não muda (apaga e registra de novo).
revoke all on public.product_virtual_fittings from anon, authenticated;
grant select, insert, delete on public.product_virtual_fittings to authenticated;

-- ---------------------------------------------------------------------------
-- Capturas (Storage, bucket privado `provas-virtuais`)
-- Caminho: <org_id>/<product_id>/<nome>.(jpg|png). Quem edita produtos envia e apaga; todo membro lê.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provas-virtuais', 'provas-virtuais', false, 307200, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Organização do caminho, se ele tem o formato certo e o produto é dessa organização; null se não.
create function private.virtual_fitting_photo_org(p_name text)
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
  if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,64}\.(jpg|png)$' then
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

create function private.can_edit_virtual_fitting_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.can_edit_products(private.virtual_fitting_photo_org(p_name)), false) $$;

create function private.can_read_virtual_fitting_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.is_org_member(private.virtual_fitting_photo_org(p_name)), false) $$;

revoke all on function private.virtual_fitting_photo_org(text) from public, anon;
revoke all on function private.can_edit_virtual_fitting_photo(text) from public, anon;
revoke all on function private.can_read_virtual_fitting_photo(text) from public, anon;
grant execute on function private.virtual_fitting_photo_org(text) to authenticated;
grant execute on function private.can_edit_virtual_fitting_photo(text) to authenticated;
grant execute on function private.can_read_virtual_fitting_photo(text) to authenticated;

create policy provas_virtuais_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'provas-virtuais' and private.can_edit_virtual_fitting_photo(name));
create policy provas_virtuais_select on storage.objects for select to authenticated
  using (bucket_id = 'provas-virtuais' and private.can_read_virtual_fitting_photo(name));
create policy provas_virtuais_delete on storage.objects for delete to authenticated
  using (bucket_id = 'provas-virtuais' and private.can_edit_virtual_fitting_photo(name));

-- ---------------------------------------------------------------------------
-- Registro de atividade (só números no meta)
-- ---------------------------------------------------------------------------

create function private.tg_activity_virtual_fitting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.log_activity(new.org_id, 'prova_virtual_registrada', 'product', new.product_id,
    jsonb_build_object('rodada', new.number, 'versao', new.pattern_version));
  return new;
end;
$$;

revoke all on function private.tg_activity_virtual_fitting() from public, anon, authenticated;

create trigger product_virtual_fittings_activity after insert on public.product_virtual_fittings
  for each row execute function private.tg_activity_virtual_fitting();
