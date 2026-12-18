-- Alinhavo · Fase 12.10 · Duas bases na mesma grade (quebra de bloco, caminho (a) da decisão 1).
--
-- "Separar em dois blocos" duplica o molde: o original fica com a faixa
-- regular e o novo com a faixa plus, cada um com o seu tamanho base. O bloco
-- plus aponta para o regular (`block_of`); os dois levam o rótulo
-- (`block_label`). A ficha e o encaixe do produto ligado a um deles juntam os
-- dois. O risco que usa peças dos dois guarda a versão do outro bloco
-- (`markers.block_pattern_id`/`block_version`), para o servidor remontar as peças.

alter table public.patterns
  add column block_of uuid,
  add column block_label text check (block_label in ('regular', 'plus')),
  add constraint patterns_block_of_fk foreign key (block_of, org_id)
    references public.patterns (id, org_id) on delete set null (block_of),
  add constraint patterns_block_not_self check (block_of is distinct from id),
  -- Quem aponta é sempre o plus; o regular não aponta para ninguém.
  add constraint patterns_block_label_ok check (
    (block_of is null or block_label = 'plus')
  );

-- Um plus por regular.
create unique index patterns_block_of_key on public.patterns (block_of) where block_of is not null;

-- Sem corrente: o bloco apontado não aponta para outro e é o "regular".
create function private.check_pattern_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.block_of is not null and exists (
    select 1 from public.patterns p where p.id = new.block_of and (p.block_of is not null or p.block_label is distinct from 'regular')
  ) then
    raise exception 'O outro bloco precisa ser o regular.' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;
revoke all on function private.check_pattern_block() from public, anon, authenticated;
create trigger patterns_block_check before insert or update of block_of on public.patterns
  for each row execute function private.check_pattern_block();

-- O outro bloco do molde (o plus de um regular ou o regular de um plus), ou null.
create function private.pattern_other_block(p_pattern_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.block_of from public.patterns p where p.id = p_pattern_id),
    (select p.id from public.patterns p where p.block_of = p_pattern_id)
  );
$$;
revoke all on function private.pattern_other_block(uuid) from public, anon;
grant execute on function private.pattern_other_block(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Separar em dois blocos
-- ---------------------------------------------------------------------------

-- O app monta os dois documentos (splitBlocks, no servidor, a partir da versão
-- atual) e chama esta função, que faz tudo de uma vez: confere a versão, grava
-- a versão nova do regular, cria o molde plus com a versão 1 e liga os dois.
create function public.split_pattern_blocks(
  p_pattern_id uuid,
  p_expected_version integer,
  p_regular jsonb,
  p_plus jsonb,
  p_plus_name text,
  p_regular_message text,
  p_plus_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pattern public.patterns;
  v_plus uuid;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_pattern from public.patterns p where p.id = p_pattern_id for update;
  if v_pattern.id is null or not private.can_edit_patterns(v_pattern.org_id) then
    raise exception 'Molde não encontrado ou sem permissão para editar.' using errcode = 'insufficient_privilege';
  end if;
  if v_pattern.current_version <> p_expected_version or p_expected_version < 1 then
    raise exception 'O molde foi alterado por outra pessoa. Recarregue para ver a versão mais nova.'
      using errcode = 'serialization_failure';
  end if;
  if v_pattern.archived_at is not null then
    raise exception 'O molde está arquivado.' using errcode = 'invalid_parameter_value';
  end if;
  if v_pattern.block_of is not null or v_pattern.block_label is not null
    or exists (select 1 from public.patterns p where p.block_of = v_pattern.id) then
    raise exception 'Este molde já foi separado em dois blocos.' using errcode = 'invalid_parameter_value';
  end if;
  if char_length(btrim(coalesce(p_plus_name, ''))) not between 1 and 120 then
    raise exception 'Nome do bloco plus inválido.' using errcode = 'invalid_parameter_value';
  end if;

  update public.patterns set block_label = 'regular' where id = v_pattern.id;
  insert into public.pattern_versions (org_id, pattern_id, number, document, origin, message, created_by)
  values (v_pattern.org_id, v_pattern.id, v_pattern.current_version + 1, p_regular, 'editor',
          nullif(btrim(p_regular_message), ''), auth.uid());
  update public.patterns set current_version = v_pattern.current_version + 1 where id = v_pattern.id;

  insert into public.patterns (org_id, name, size_chart_id, created_by, block_of, block_label)
  values (v_pattern.org_id, btrim(p_plus_name), v_pattern.size_chart_id, auth.uid(), v_pattern.id, 'plus')
  returning id into v_plus;
  insert into public.pattern_versions (org_id, pattern_id, number, document, origin, message, created_by)
  values (v_pattern.org_id, v_plus, 1, p_plus, 'editor', nullif(btrim(p_plus_message), ''), auth.uid());
  update public.patterns set current_version = 1 where id = v_plus;

  perform private.log_activity(v_pattern.org_id, 'molde_blocos', 'pattern', v_pattern.id,
    jsonb_build_object('plus', v_plus));
  return v_plus;
end;
$$;
revoke all on function public.split_pattern_blocks(uuid, integer, jsonb, jsonb, text, text, text) from public, anon;
grant execute on function public.split_pattern_blocks(uuid, integer, jsonb, jsonb, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Risco com peças dos dois blocos
-- ---------------------------------------------------------------------------

alter table public.markers
  add column block_pattern_id uuid,
  add column block_version integer check (block_version >= 1),
  add constraint markers_block_fk foreign key (block_pattern_id, org_id)
    references public.patterns (id, org_id) on delete set null (block_pattern_id),
  -- O outro bloco pode ser apagado depois (fica a versão, sem o molde).
  add constraint markers_block_pair check (block_pattern_id is null or block_version is not null);

drop function public.create_marker(uuid, integer, uuid, integer, jsonb, numeric, numeric, jsonb);
create function public.create_marker(
  p_product_id uuid,
  p_pattern_version integer,
  p_fabric_id uuid,
  p_width_mm integer,
  p_demand jsonb,
  p_length_mm numeric,
  p_efficiency numeric,
  p_layout jsonb,
  p_block_version integer default null
)
returns public.markers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_marker public.markers;
  v_block uuid;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_product from public.products p where p.id = p_product_id for update;
  if v_product.id is null or not private.can_nest(v_product.org_id) then
    raise exception 'Produto não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if v_product.pattern_id is null then
    raise exception 'Ligue um molde ao produto antes de encaixar.' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (
    select 1 from public.pattern_versions v where v.pattern_id = v_product.pattern_id and v.number = p_pattern_version
  ) then
    raise exception 'Essa versão do molde não existe.' using errcode = 'invalid_parameter_value';
  end if;
  if p_block_version is not null then
    v_block := private.pattern_other_block(v_product.pattern_id);
    if v_block is null or not exists (
      select 1 from public.pattern_versions v where v.pattern_id = v_block and v.number = p_block_version
    ) then
      raise exception 'Essa versão do outro bloco não existe.' using errcode = 'invalid_parameter_value';
    end if;
  end if;
  if p_fabric_id is not null and not exists (
    select 1 from public.fabrics f where f.id = p_fabric_id and f.org_id = v_product.org_id
  ) then
    raise exception 'Tecido não encontrado.' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.markers (
    org_id, product_id, number, pattern_id, pattern_version, fabric_id,
    width_mm, demand, length_mm, efficiency, layout, created_by, block_pattern_id, block_version
  )
  values (
    v_product.org_id,
    v_product.id,
    coalesce((select max(m.number) from public.markers m where m.product_id = v_product.id), 0) + 1,
    v_product.pattern_id,
    p_pattern_version,
    p_fabric_id,
    p_width_mm,
    p_demand,
    p_length_mm,
    p_efficiency,
    p_layout,
    auth.uid(),
    v_block,
    p_block_version
  )
  returning * into v_marker;
  return v_marker;
end;
$$;
revoke all on function public.create_marker(uuid, integer, uuid, integer, jsonb, numeric, numeric, jsonb, integer) from public, anon;
grant execute on function public.create_marker(uuid, integer, uuid, integer, jsonb, numeric, numeric, jsonb, integer) to authenticated;
