-- Sartelia · Fase 21.6 · Consertos do teste da prova que vira pedido.
--
--   * A prova no corpo guarda o molde, a versão provada e se a piloto já tinha sido lavada, também quando não tem
--     ajustes (antes só o envio guardava). As provas de antes ficam sem o dado: ninguém sabe qual versão foi.
--   * O pedido da Prova 3D aceita, por ajuste, o que ele é (`action`): a barra que sobe é "encurtar", não "apertar".
--     Quem sabe o nome da borda é o servidor do app. Sem o campo, vale a regra de antes, pelo sinal do valor.
--   * As três funções têm a mesma assinatura e as mesmas permissões de antes: o app que está no ar continua valendo.

-- ---------------------------------------------------------------------------
-- A prova guarda a versão provada
-- ---------------------------------------------------------------------------

alter table public.product_fittings
  -- Vazios nas provas de antes e no produto sem molde. Molde apagado: fica só a versão.
  add column pattern_id uuid,
  add column pattern_version integer check (pattern_version >= 1),
  -- A piloto já tinha sido lavada? Vazio = não se aplica ou não informado.
  add column pilot_washed boolean,
  add constraint product_fittings_pattern_id_org_id_fkey
    foreign key (pattern_id, org_id) references public.patterns (id, org_id) on delete set null (pattern_id);
create index product_fittings_pattern_id_idx on public.product_fittings (pattern_id) where pattern_id is not null;

-- Igual à da 21.1, gravando também o molde, a versão e a lavagem na prova.
create or replace function public.register_fitting(
  p_id uuid,
  p_product_id uuid,
  p_result text,
  p_size text default null,
  p_note text default null,
  p_criteria jsonb default '{}'::jsonb,
  p_photos text[] default '{}',
  p_pattern_id uuid default null,
  p_pattern_version integer default null,
  p_pilot_washed boolean default null,
  p_items jsonb default '[]'::jsonb,
  p_checks jsonb default '[]'::jsonb
)
returns public.product_fittings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_fitting public.product_fittings;
  v_request public.fitting_requests;
  v_criteria jsonb := coalesce(p_criteria, '{}'::jsonb);
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_checks jsonb := coalesce(p_checks, '[]'::jsonb);
  v_photos text[] := coalesce(p_photos, '{}');
  v_size text := nullif(btrim(p_size), '');
  v_note text := nullif(btrim(p_note), '');
  v_number integer;
  v_pattern uuid;
  v_version integer;
  v_repeat uuid[] := '{}';
  v_solved uuid[] := '{}';
  v_count integer;
  v_row record;
begin
  select * into v_product from public.products p where p.id = p_product_id for update;
  if v_product.id is null or not private.can_edit_products(v_product.org_id) then
    raise exception 'Produto não encontrado ou sem permissão para registrar a prova.' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    raise exception 'Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
  end if;

  -- O mesmo envio de novo: devolve o que já foi gravado, antes de conferir o limite e o lacre.
  select * into v_fitting from public.product_fittings f where f.id = p_id;
  if v_fitting.id is not null then
    if v_fitting.product_id <> v_product.id then
      raise exception 'Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end if;
    return v_fitting;
  end if;

  if p_result is null or p_result not in ('aprovada', 'ajustar', 'descartar') then
    raise exception 'Escolha o resultado da prova: aprovada, ajustar ou descartar.' using errcode = 'invalid_parameter_value';
  end if;
  if char_length(v_size) > 20 or char_length(v_note) > 1000 then
    raise exception 'O tamanho tem até 20 caracteres, e a observação, até 1000.' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(v_criteria) <> 'object' or jsonb_typeof(v_items) <> 'array' or jsonb_typeof(v_checks) <> 'array' then
    raise exception 'A prova veio num formato inválido. Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
  end if;
  for v_row in select key, value from jsonb_each(v_criteria) loop
    if v_row.key not in ('grain_note', 'hang_note', 'line_note', 'balance_note', 'ease_note', 'donning_note')
      or jsonb_typeof(v_row.value) not in ('string', 'null') then
      raise exception 'A prova veio num formato inválido. Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end if;
    if char_length(btrim(v_row.value #>> '{}')) > 300 then
      raise exception 'Cada nota de critério tem até 300 caracteres.' using errcode = 'invalid_parameter_value';
    end if;
  end loop;

  select coalesce(max(f.number), 0) + 1 into v_number from public.product_fittings f where f.product_id = v_product.id;
  if v_number > 3 then
    raise exception 'A terceira prova é o limite: descarte ou lacre a piloto.' using errcode = 'invalid_parameter_value';
  end if;
  if cardinality(v_photos) > 6 then
    raise exception 'Mande até 6 fotos por prova.' using errcode = 'invalid_parameter_value';
  end if;
  if exists (
    select 1 from unnest(v_photos) as f(path)
     where private.fitting_photo_org(f.path) is distinct from v_product.org_id
        or split_part(f.path, '/', 2) <> v_product.id::text
        or split_part(f.path, '/', 3) <> v_number::text
  ) then
    raise exception 'As fotos devem estar na pasta desta rodada.' using errcode = 'invalid_parameter_value';
  end if;

  if jsonb_array_length(v_checks) > 100 then
    raise exception 'A prova veio num formato inválido. Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
  end if;
  for v_row in select value from jsonb_array_elements(v_checks) loop
    if jsonb_typeof(v_row.value) <> 'object'
      or coalesce(v_row.value ->> 'item', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(v_row.value ->> 'result', '') not in ('resolveu', 'ainda_nao') then
      raise exception 'A prova veio num formato inválido. Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end if;
    if v_row.value ->> 'result' = 'resolveu' then
      v_solved := v_solved || (v_row.value ->> 'item')::uuid;
    else
      v_repeat := v_repeat || (v_row.value ->> 'item')::uuid;
    end if;
  end loop;

  if jsonb_array_length(v_items) > 0 then
    if p_result = 'descartar' then
      raise exception 'A prova descartada não manda ajustes para o molde.' using errcode = 'invalid_parameter_value';
    end if;
    if v_product.sealed_at is not null then
      raise exception 'Piloto lacrada: destrave para pedir ajustes.' using errcode = 'invalid_parameter_value';
    end if;
  elsif cardinality(v_repeat) > 0 and p_result <> 'descartar' then
    raise exception 'Anote o ajuste que falta em cada "Ainda não".' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_pattern, v_version from private.fitting_version(v_product, p_pattern_id, p_pattern_version);

  insert into public.product_fittings
    (id, org_id, product_id, number, result, size, note, photos, pattern_id, pattern_version, pilot_washed,
     grain_note, hang_note, line_note, balance_note, ease_note, donning_note)
  values (p_id, v_product.org_id, v_product.id, v_number, p_result, v_size, v_note, v_photos, v_pattern, v_version, p_pilot_washed,
    nullif(btrim(v_criteria ->> 'grain_note'), ''), nullif(btrim(v_criteria ->> 'hang_note'), ''),
    nullif(btrim(v_criteria ->> 'line_note'), ''), nullif(btrim(v_criteria ->> 'balance_note'), ''),
    nullif(btrim(v_criteria ->> 'ease_note'), ''), nullif(btrim(v_criteria ->> 'donning_note'), ''))
  returning * into v_fitting;

  if jsonb_array_length(v_items) > 0 then
    begin
      insert into public.fitting_requests
        (id, org_id, product_id, origin, fitting_id, pattern_id, pattern_version, size, pilot_washed, created_by)
      values (p_id, v_product.org_id, v_product.id, 'prova', v_fitting.id, v_pattern, v_version, v_size, p_pilot_washed, auth.uid())
      returning * into v_request;
    exception when unique_violation then
      raise exception 'Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end;
    v_count := private.add_fitting_items(v_request, v_items, v_photos, v_repeat);
  end if;

  if jsonb_array_length(v_checks) > 0 then
    update public.fitting_request_items i
       set check_result = case when i.id = any (v_repeat) then 'ainda_nao' else 'resolveu' end,
           checked_by = auth.uid(), checked_at = now()
     where i.id = any (v_repeat || v_solved) and i.product_id = v_product.id and i.status = 'feito' and i.check_result is null;
    get diagnostics v_number = row_count;
    -- Também pega o ajuste que veio duas vezes na lista.
    if v_number <> jsonb_array_length(v_checks) then
      raise exception 'Algum ajuste já foi conferido ou ainda não foi feito. Recarregue a página.' using errcode = 'invalid_parameter_value';
    end if;
    perform private.log_activity(v_product.org_id, 'ajustes_conferidos', 'product', v_product.id,
      jsonb_build_object('resolveu', cardinality(v_solved), 'ainda_nao', cardinality(v_repeat)));
  end if;
  if v_count > 0 then
    perform private.fitting_request_sent(v_request, v_count);
  end if;
  return v_fitting;
end;
$$;

-- ---------------------------------------------------------------------------
-- O pedido da Prova 3D diz o que é cada ajuste
-- ---------------------------------------------------------------------------

-- Igual à da 21.1, com o `action` opcional.
create or replace function private.valid_fitting_adjustments(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  a jsonb;
  e jsonb;
  w jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' then
    return false;
  end if;
  if jsonb_array_length(p) not between 1 and 30 then
    return false;
  end if;
  for a in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(a) is distinct from 'object' then
      return false;
    end if;
    if a - array['edges', 'mm', 'at', 'place', 'washed', 'label', 'action'] <> '{}'::jsonb
      or jsonb_typeof(a -> 'edges') is distinct from 'array'
      or jsonb_typeof(a -> 'mm') is distinct from 'number'
      or jsonb_typeof(a -> 'label') is distinct from 'string'
      or char_length(btrim(a ->> 'label')) not between 1 and 300
      or (a ? 'at' and jsonb_typeof(a -> 'at') <> 'array')
      or (a ? 'place' and (jsonb_typeof(a -> 'place') <> 'string' or char_length(a ->> 'place') not between 1 and 40))
      or (a ? 'washed' and jsonb_typeof(a -> 'washed') <> 'object')
    then
      return false;
    end if;
    if abs((a ->> 'mm')::numeric) not between 0.1 and 500 or jsonb_array_length(a -> 'edges') not between 1 and 60 then
      return false;
    end if;
    -- O nome do ajuste combina com o sentido do valor.
    if a ? 'action' and coalesce(a ->> 'action', '') <> all (
      case when (a ->> 'mm')::numeric > 0 then array['soltar', 'alongar'] else array['apertar', 'encurtar'] end
    ) then
      return false;
    end if;
    for e in select value from jsonb_array_elements(a -> 'edges') loop
      if jsonb_typeof(e) is distinct from 'object' then
        return false;
      end if;
      if e - array['piece', 'segment'] <> '{}'::jsonb
        or jsonb_typeof(e -> 'piece') is distinct from 'string'
        or char_length(e ->> 'piece') not between 1 and 120
        or jsonb_typeof(e -> 'segment') is distinct from 'number'
        or (e ->> 'segment') !~ '^[0-9]{1,4}$'
      then
        return false;
      end if;
    end loop;
    -- O trecho é sempre de uma das bordas do próprio ajuste.
    for e in select value from jsonb_array_elements(coalesce(a -> 'at', '[]'::jsonb)) loop
      if jsonb_typeof(e) is distinct from 'object' then
        return false;
      end if;
      if e - array['piece', 'segment', 'at'] <> '{}'::jsonb
        or jsonb_typeof(e -> 'at') is distinct from 'number'
        or not (a -> 'edges') @> jsonb_build_array(e - 'at')
        or not e ?& array['piece', 'segment']
      then
        return false;
      end if;
      if (e ->> 'at')::numeric not between 0 and 1 then
        return false;
      end if;
    end loop;
    if a ? 'washed' then
      w := a -> 'washed';
      if w - array['warpPct', 'weftPct', 'fabricId', 'appliedAt'] <> '{}'::jsonb
        or jsonb_typeof(w -> 'warpPct') is distinct from 'number'
        or jsonb_typeof(w -> 'weftPct') is distinct from 'number'
        or jsonb_typeof(w -> 'appliedAt') is distinct from 'string'
        or char_length(w ->> 'appliedAt') > 40
        or (w ? 'fabricId' and (jsonb_typeof(w -> 'fabricId') <> 'string' or char_length(w ->> 'fabricId') > 60))
      then
        return false;
      end if;
      if abs((w ->> 'warpPct')::numeric) > 50 or abs((w ->> 'weftPct')::numeric) > 50 then
        return false;
      end if;
    end if;
  end loop;
  return true;
end;
$$;

-- Igual à da 21.1; o item leva o `action` do ajuste, se veio. Em `adjustments` fica só o que refaz o desenho.
create or replace function public.request_pattern_adjustment(
  p_id uuid,
  p_pattern_id uuid,
  p_pattern_version integer,
  p_adjustments jsonb,
  p_size text default null,
  p_note text default null
)
returns public.fitting_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_product public.products;
  v_request public.fitting_requests;
  v_size text := nullif(btrim(p_size), '');
  v_note text := nullif(btrim(p_note), '');
  v_count integer;
begin
  select p.org_id into v_org from public.patterns p where p.id = p_pattern_id;
  if v_org is null or not private.can_edit_products(v_org) then
    raise exception 'Molde não encontrado ou sem permissão para pedir ajustes.' using errcode = 'insufficient_privilege';
  end if;
  -- O produto do próprio molde; sem ele, o do outro bloco.
  select * into v_product from public.products p
   where p.org_id = v_org and p.pattern_id in (p_pattern_id, private.pattern_other_block(p_pattern_id))
   order by (p.pattern_id = p_pattern_id) desc
   limit 1
   for update;
  if v_product.id is null then
    raise exception 'Ligue este molde a um produto para pedir ajustes.' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_request from public.fitting_requests r where r.id = p_id;
  if v_request.id is not null and v_request.product_id = v_product.id and v_request.origin = 'prova_3d' then
    return v_request;
  end if;
  if p_id is null or v_request.id is not null then
    raise exception 'Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
  end if;
  if v_product.sealed_at is not null then
    raise exception 'Piloto lacrada: destrave para pedir ajustes.' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (select 1 from public.pattern_versions v where v.pattern_id = p_pattern_id and v.number = p_pattern_version) then
    raise exception 'Esta versão do molde não existe.' using errcode = 'invalid_parameter_value';
  end if;
  if char_length(v_size) > 20 or char_length(v_note) > 500 then
    raise exception 'O tamanho tem até 20 caracteres, e o recado, até 500.' using errcode = 'invalid_parameter_value';
  end if;
  if not private.valid_fitting_adjustments(p_adjustments) then
    raise exception 'Os ajustes vieram num formato inválido. Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.fitting_requests (id, org_id, product_id, origin, pattern_id, pattern_version, size, note, adjustments, created_by)
  values (p_id, v_org, v_product.id, 'prova_3d', p_pattern_id, p_pattern_version, v_size, v_note,
    (select jsonb_agg(a.value - array['label', 'action'] order by a.n) from jsonb_array_elements(p_adjustments) with ordinality as a(value, n)), auth.uid())
  returning * into v_request;
  -- Um item por ajuste, na mesma ordem: a posição casa com a do adjustments.
  insert into public.fitting_request_items (org_id, request_id, product_id, position, label, action, mm, measure)
  select v_org, v_request.id, v_product.id, a.n, btrim(a.value ->> 'label'),
    coalesce(a.value ->> 'action', case when (a.value ->> 'mm')::numeric > 0 then 'soltar' else 'apertar' end), abs((a.value ->> 'mm')::numeric), 'borda'
    from jsonb_array_elements(p_adjustments) with ordinality as a(value, n);
  get diagnostics v_count = row_count;
  perform private.fitting_request_sent(v_request, v_count);
  return v_request;
end;
$$;
