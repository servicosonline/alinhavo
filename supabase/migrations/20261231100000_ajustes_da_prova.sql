-- Alinhavo · Fase 21.1 · Ajustes da prova: o que a prova pede chega ao molde como uma lista.
--
--   * fitting_requests: o envio (uma prova no corpo ou um pedido pela Prova 3D), com o molde, a versão e o
--     tamanho provados. fitting_request_items: cada ajuste dele, com a situação e a conferência.
--   * Ninguém escreve direto nas tabelas. Pedir, conferir e cancelar é de quem edita produtos; resolver
--     (save_pattern_version) e recusar é de quem edita moldes. Todo membro lê.
--   * A lista segue o produto. Com o molde em dois blocos, qualquer um dos dois resolve.
--   * O pedido nunca grava desenho: da Prova 3D ficam só as bordas e os valores.
--   * O id do envio vem da tela, então o mesmo pedido mandado de novo devolve o que já existe.
--   * Avisos no sino e Atividade levam só contagens e o nome do produto, nunca o recado nem o motivo.
--   * Ordem das travas: produto, molde, ajustes. save_pattern_version trava molde e ajustes, nunca o produto.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

alter table public.product_fittings add constraint product_fittings_id_org_id_key unique (id, org_id);

create table public.fitting_requests (
  id uuid primary key,
  org_id uuid not null,
  product_id uuid not null,
  origin text not null check (origin in ('prova', 'prova_3d')),
  -- A prova no corpo de onde veio (vazia na Prova 3D).
  fitting_id uuid,
  -- O molde e a versão provados; vazios quando o produto ainda não tem molde. Molde apagado: fica só a versão.
  pattern_id uuid,
  pattern_version integer check (pattern_version >= 1),
  size text check (char_length(size) between 1 and 20),
  -- A piloto já tinha sido lavada? Vazio = não se aplica ou não informado.
  pilot_washed boolean,
  note text check (char_length(note) between 1 and 500),
  -- Só na Prova 3D: [{ edges: [{ piece, segment }], mm, at?: [{ piece, segment, at }], place?, washed? }], na ordem.
  adjustments jsonb check (jsonb_typeof(adjustments) = 'array' and pg_column_size(adjustments) < 30000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((origin = 'prova_3d') = (adjustments is not null)),
  unique (id, product_id, org_id),
  foreign key (product_id, org_id) references public.products (id, org_id) on delete cascade,
  foreign key (fitting_id, org_id) references public.product_fittings (id, org_id) on delete set null (fitting_id),
  foreign key (pattern_id, org_id) references public.patterns (id, org_id) on delete set null (pattern_id)
);
create index fitting_requests_org_id_idx on public.fitting_requests (org_id);
create index fitting_requests_product_id_idx on public.fitting_requests (product_id, created_at);
create index fitting_requests_fitting_id_idx on public.fitting_requests (fitting_id) where fitting_id is not null;
create index fitting_requests_pattern_id_idx on public.fitting_requests (pattern_id) where pattern_id is not null;

create table public.fitting_request_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  request_id uuid not null,
  product_id uuid not null,
  position integer not null check (position >= 1),
  -- Vazios na Prova 3D, onde a borda escolhida já diz o lugar (label).
  region text check (region in ('cintura', 'quadril', 'gancho', 'coxa', 'joelho', 'boca', 'barra', 'lateral', 'busto',
    'ombro', 'decote', 'cava', 'manga', 'punho', 'outro')),
  side text check (side in ('ambos', 'frente', 'costas')),
  label text check (char_length(label) between 1 and 300),
  action text not null check (action in ('soltar', 'apertar', 'alongar', 'encurtar', 'subir', 'descer', 'outro')),
  -- Vazio = "não sei quanto". Sempre positivo: o sentido é o da ação.
  mm numeric(5, 1) check (mm > 0 and mm <= 500),
  -- Do que é o valor (private.fitting_measure): total na volta, total daquela parte, ou quanto a borda anda.
  measure text check (measure in ('volta', 'parte', 'borda')),
  note text check (char_length(note) between 1 and 300),
  -- Uma das fotos da prova e, nela, o ponto marcado (0 a 1, da esquerda e do alto).
  photo text,
  photo_x numeric(5, 4) check (photo_x between 0 and 1),
  photo_y numeric(5, 4) check (photo_y between 0 and 1),
  -- O ajuste que "ainda não" tinha resolvido e que este repete.
  previous_item_id uuid references public.fitting_request_items (id) on delete set null,
  status text not null default 'aberto' check (status in ('aberto', 'feito', 'nao_feito', 'cancelado', 'encerrado_no_lacre')),
  -- Quem e quando tirou o ajuste de aberto, seja qual for a situação.
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz,
  -- "feito": o molde e a versão que resolveram.
  resolved_pattern_id uuid,
  resolved_version integer check (resolved_version >= 1),
  -- "nao_feito": o motivo.
  decline_reason text check (char_length(btrim(decline_reason)) between 3 and 500),
  -- "encerrado_no_lacre": a revisão do lacre.
  seal_revision integer check (seal_revision >= 1),
  -- A conferência de um ajuste feito.
  check_result text check (check_result in ('resolveu', 'ainda_nao')),
  checked_by uuid references auth.users (id) on delete set null,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, position),
  check (label is not null or (region is not null and side is not null)),
  check ((mm is null and measure is null) or mm is not null),
  check ((photo_x is null) = (photo_y is null) and (photo_x is null or photo is not null)),
  check ((status = 'aberto') = (closed_at is null)),
  check ((status = 'feito') = (resolved_version is not null)),
  check ((status = 'nao_feito') = (decline_reason is not null)),
  check ((status = 'encerrado_no_lacre') = (seal_revision is not null)),
  check ((check_result is null) = (checked_at is null) and (check_result is null or status = 'feito')),
  foreign key (request_id, product_id, org_id) references public.fitting_requests (id, product_id, org_id) on delete cascade,
  foreign key (resolved_pattern_id, org_id) references public.patterns (id, org_id) on delete set null (resolved_pattern_id)
);
create index fitting_request_items_org_id_idx on public.fitting_request_items (org_id);
create index fitting_request_items_product_id_idx on public.fitting_request_items (product_id, status);
create index fitting_request_items_previous_idx on public.fitting_request_items (previous_item_id) where previous_item_id is not null;
create index fitting_request_items_pattern_idx on public.fitting_request_items (resolved_pattern_id) where resolved_pattern_id is not null;

alter table public.fitting_requests enable row level security;
alter table public.fitting_request_items enable row level security;
create policy fitting_requests_select on public.fitting_requests for select to authenticated
  using (private.is_org_member(org_id));
create policy fitting_request_items_select on public.fitting_request_items for select to authenticated
  using (private.is_org_member(org_id));

revoke all on public.fitting_requests, public.fitting_request_items from anon, authenticated;
grant select on public.fitting_requests, public.fitting_request_items to authenticated;

-- Fechadas para o login de IA.
select private.ai_guard('public.fitting_requests', false);
select private.ai_guard('public.fitting_request_items', false);

-- ---------------------------------------------------------------------------
-- Peças comuns
-- ---------------------------------------------------------------------------

-- Do que é o centímetro. A mesma regra está em apps/web/src/lib/fitting-requests.ts (o teste compara).
create function private.fitting_measure(p_action text, p_side text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_action in ('soltar', 'apertar') then case when p_side = 'ambos' then 'volta' else 'parte' end
    when p_action in ('alongar', 'encurtar', 'subir', 'descer') then 'borda'
  end
$$;

-- O molde e a versão que o envio cita: o do produto ou o outro bloco dele; sem versão, a atual.
create function private.fitting_version(p_product public.products, p_pattern_id uuid, p_version integer, out pattern_id uuid, out version integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current integer;
begin
  pattern_id := coalesce(p_pattern_id, p_product.pattern_id);
  version := p_version;
  if pattern_id is null then
    if version is not null then
      raise exception 'Este produto ainda não tem molde ligado.' using errcode = 'invalid_parameter_value';
    end if;
    return;
  end if;
  if p_product.pattern_id is null
    or (pattern_id <> p_product.pattern_id and pattern_id is distinct from private.pattern_other_block(p_product.pattern_id)) then
    raise exception 'O molde provado não é o molde ligado a este produto.' using errcode = 'invalid_parameter_value';
  end if;
  if version is null then
    select nullif(p.current_version, 0) into v_current from public.patterns p where p.id = fitting_version.pattern_id;
    version := v_current;
  elsif not exists (
    select 1 from public.pattern_versions v where v.pattern_id = fitting_version.pattern_id and v.number = p_version
  ) then
    raise exception 'Esta versão do molde não existe.' using errcode = 'invalid_parameter_value';
  end if;
end;
$$;

-- Grava os ajustes de um envio. p_photos: as fotos da prova. p_repeat: os ajustes que "ainda não" resolveram;
-- cada um precisa voltar num ajuste novo, e um ajuste novo só pode repetir um deles.
create function private.add_fitting_items(p_request public.fitting_requests, p_items jsonb, p_photos text[], p_repeat uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invalid constant text := 'Um dos ajustes veio num formato inválido. Recarregue a página e tente de novo.';
  v_item jsonb;
  v_position integer := 0;
  v_note text;
  v_photo text;
  v_previous uuid;
  v_mm numeric;
  v_seen uuid[] := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception '%', v_invalid using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Mande de 1 a 30 ajustes por vez.' using errcode = 'invalid_parameter_value';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_position := v_position + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception '%', v_invalid using errcode = 'invalid_parameter_value';
    end if;
    if v_item - array['region', 'side', 'action', 'mm', 'note', 'photo', 'x', 'y', 'previous'] <> '{}'::jsonb
      or coalesce(v_item ->> 'region', '') not in ('cintura', 'quadril', 'gancho', 'coxa', 'joelho', 'boca', 'barra',
        'lateral', 'busto', 'ombro', 'decote', 'cava', 'manga', 'punho', 'outro')
      or coalesce(v_item ->> 'side', '') not in ('ambos', 'frente', 'costas')
      or coalesce(v_item ->> 'action', '') not in ('soltar', 'apertar', 'alongar', 'encurtar', 'subir', 'descer', 'outro')
      or coalesce(jsonb_typeof(v_item -> 'mm'), 'null') not in ('null', 'number')
      or coalesce(jsonb_typeof(v_item -> 'note'), 'null') not in ('null', 'string')
      or coalesce(jsonb_typeof(v_item -> 'photo'), 'null') not in ('null', 'string')
      or coalesce(jsonb_typeof(v_item -> 'x'), 'null') not in ('null', 'number')
      or coalesce(jsonb_typeof(v_item -> 'y'), 'null') not in ('null', 'number')
      or coalesce(v_item ->> 'previous', '00000000-0000-0000-0000-000000000000')
        !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then
      raise exception '%', v_invalid using errcode = 'invalid_parameter_value';
    end if;

    v_mm := (v_item ->> 'mm')::numeric;
    if v_mm is not null and (v_mm < 0.1 or v_mm > 500) then
      raise exception 'O valor de cada ajuste vai até 50 cm.' using errcode = 'invalid_parameter_value';
    end if;
    v_note := nullif(btrim(v_item ->> 'note'), '');
    if char_length(v_note) > 300 then
      raise exception 'O recado de cada ajuste tem até 300 caracteres.' using errcode = 'invalid_parameter_value';
    end if;
    if v_note is null and 'outro' in (v_item ->> 'region', v_item ->> 'action') then
      raise exception 'Escreva o recado do ajuste marcado como "outro".' using errcode = 'invalid_parameter_value';
    end if;

    v_photo := v_item ->> 'photo';
    if v_photo is not null and not (v_photo = any (coalesce(p_photos, '{}'))) then
      raise exception 'A foto do ajuste precisa ser uma das fotos desta prova.' using errcode = 'invalid_parameter_value';
    end if;
    if ((v_item ->> 'x') is null) <> ((v_item ->> 'y') is null)
      or ((v_item ->> 'x') is not null and v_photo is null)
      or (v_item ->> 'x')::numeric not between 0 and 1
      or (v_item ->> 'y')::numeric not between 0 and 1
    then
      raise exception '%', v_invalid using errcode = 'invalid_parameter_value';
    end if;

    v_previous := (v_item ->> 'previous')::uuid;
    if v_previous is not null then
      if not (v_previous = any (coalesce(p_repeat, '{}'))) then
        raise exception 'Só dá para repetir um ajuste marcado como "Ainda não".' using errcode = 'invalid_parameter_value';
      end if;
      v_seen := v_seen || v_previous;
    end if;

    insert into public.fitting_request_items
      (org_id, request_id, product_id, position, region, side, action, mm, measure, note, photo, photo_x, photo_y, previous_item_id)
    values (p_request.org_id, p_request.id, p_request.product_id, v_position, v_item ->> 'region', v_item ->> 'side',
      v_item ->> 'action', v_mm, case when v_mm is not null then private.fitting_measure(v_item ->> 'action', v_item ->> 'side') end,
      v_note, v_photo, (v_item ->> 'x')::numeric, (v_item ->> 'y')::numeric, v_previous);
  end loop;
  if not (coalesce(p_repeat, '{}') <@ v_seen) then
    raise exception 'Anote o ajuste que falta em cada "Ainda não".' using errcode = 'invalid_parameter_value';
  end if;
  return v_position;
end;
$$;

-- Chegou um envio: registra na Atividade e avisa quem modela. As pessoas com papel Modelista; se a
-- organização não tem nenhuma, o dono e os admins. Quem pediu nunca recebe (e, sendo a única modelista, ninguém).
create function private.fitting_request_sent(p_request public.fitting_requests, p_count integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product text;
  v_body text := case when p_count = 1 then '1 ajuste pedido' else p_count || ' ajustes pedidos' end;
  v_round integer;
  v_roles public.org_role[] := array['modelista']::public.org_role[];
  r record;
begin
  perform private.log_activity(p_request.org_id, 'ajustes_pedidos', 'product', p_request.product_id,
    jsonb_strip_nulls(jsonb_build_object('quantidade', p_count, 'origem', p_request.origin, 'versao', p_request.pattern_version)));

  select p.name into v_product from public.products p where p.id = p_request.product_id;
  select f.number into v_round from public.product_fittings f where f.id = p_request.fitting_id;
  v_body := v_body || case when p_request.origin = 'prova_3d' then ' pela Prova 3D.'
    when v_round is not null then ' na prova ' || v_round || '.' else '.' end;
  if not exists (select 1 from public.org_members m where m.org_id = p_request.org_id and m.role = 'modelista') then
    v_roles := array['owner', 'admin']::public.org_role[];
  end if;
  for r in
    select m.user_id from public.org_members m
     where m.org_id = p_request.org_id and m.role = any (v_roles) and m.user_id is distinct from auth.uid()
  loop
    perform private.notify_user(r.user_id, 'Ajustes da prova: ' || v_product, v_body,
      '/painel/' || p_request.org_id || case when p_request.pattern_id is not null
        then '/moldes/' || p_request.pattern_id else '/produtos/' || p_request.product_id end);
  end loop;
end;
$$;

-- Avisa quem pediu, se a pessoa ainda está na equipe e não é quem está respondendo.
create function private.notify_fitting_requester(p_org_id uuid, p_user_id uuid, p_product_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_user_id is not distinct from auth.uid()
    or not exists (select 1 from public.org_members m where m.org_id = p_org_id and m.user_id = p_user_id) then
    return;
  end if;
  perform private.notify_user(p_user_id,
    'Ajustes da prova: ' || (select p.name from public.products p where p.id = p_product_id),
    p_body, '/painel/' || p_org_id || '/produtos/' || p_product_id);
end;
$$;

-- Os ajustes que a Prova 3D manda: bordas, valor (positivo = para fora), trecho, peça lavada e o texto de cada um.
-- Só o formato. Quem confere se a sequência se aplica à versão é o servidor do app, que sabe desenhar o molde.
create function private.valid_fitting_adjustments(p jsonb)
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
    if a - array['edges', 'mm', 'at', 'place', 'washed', 'label'] <> '{}'::jsonb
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

revoke all on function private.fitting_measure(text, text) from public, anon, authenticated;
revoke all on function private.fitting_version(public.products, uuid, integer) from public, anon, authenticated;
revoke all on function private.add_fitting_items(public.fitting_requests, jsonb, text[], uuid[]) from public, anon, authenticated;
revoke all on function private.fitting_request_sent(public.fitting_requests, integer) from public, anon, authenticated;
revoke all on function private.notify_fitting_requester(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.valid_fitting_adjustments(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Registrar a prova: a rodada, a conferência dos anteriores e os ajustes novos, juntos
-- ---------------------------------------------------------------------------

-- p_id é o id da prova e, havendo ajustes, também o do envio. p_criteria: as notas { grain_note: "…", … }.
-- p_checks: [{ item, result: "resolveu" | "ainda_nao" }]. p_items: ver private.add_fitting_items.
create function public.register_fitting(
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
    (id, org_id, product_id, number, result, size, note, photos, grain_note, hang_note, line_note, balance_note, ease_note, donning_note)
  values (p_id, v_product.org_id, v_product.id, v_number, p_result, v_size, v_note, v_photos,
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
-- Pedir pela Prova 3D
-- ---------------------------------------------------------------------------

create function public.request_pattern_adjustment(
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
    (select jsonb_agg(a.value - 'label' order by a.n) from jsonb_array_elements(p_adjustments) with ordinality as a(value, n)), auth.uid())
  returning * into v_request;
  -- Um item por ajuste, na mesma ordem: a posição casa com a do adjustments.
  insert into public.fitting_request_items (org_id, request_id, product_id, position, label, action, mm, measure)
  select v_org, v_request.id, v_product.id, a.n, btrim(a.value ->> 'label'),
    case when (a.value ->> 'mm')::numeric > 0 then 'soltar' else 'apertar' end, abs((a.value ->> 'mm')::numeric), 'borda'
    from jsonb_array_elements(p_adjustments) with ordinality as a(value, n);
  get diagnostics v_count = row_count;
  perform private.fitting_request_sent(v_request, v_count);
  return v_request;
end;
$$;

-- ---------------------------------------------------------------------------
-- Responder: não vou fazer, cancelar e conferir
-- ---------------------------------------------------------------------------

-- Sem o plano aqui, como ao salvar versão: responder ao que já existe nunca é bloqueado.
create function public.decline_fitting_item(p_item_id uuid, p_reason text)
returns public.fitting_request_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.fitting_request_items;
begin
  select * into v_item from public.fitting_request_items i where i.id = p_item_id for update;
  if v_item.id is null or not private.can_edit_patterns(v_item.org_id) then
    raise exception 'Ajuste não encontrado ou sem permissão para responder.' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 caracteres).' using errcode = 'invalid_parameter_value';
  end if;
  if v_item.status <> 'aberto' then
    raise exception 'Este ajuste já foi respondido. Recarregue a lista.' using errcode = 'invalid_parameter_value';
  end if;
  update public.fitting_request_items
     set status = 'nao_feito', decline_reason = btrim(p_reason), closed_by = auth.uid(), closed_at = now()
   where id = v_item.id
  returning * into v_item;
  perform private.log_activity(v_item.org_id, 'ajuste_recusado', 'product', v_item.product_id, '{}'::jsonb);
  perform private.notify_fitting_requester(v_item.org_id,
    (select r.created_by from public.fitting_requests r where r.id = v_item.request_id), v_item.product_id,
    'Um ajuste não vai ser feito. O motivo está no produto.');
  return v_item;
end;
$$;

create function public.cancel_fitting_item(p_item_id uuid)
returns public.fitting_request_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.fitting_request_items;
begin
  select * into v_item from public.fitting_request_items i where i.id = p_item_id for update;
  if v_item.id is null or not private.can_edit_products(v_item.org_id) then
    raise exception 'Ajuste não encontrado ou sem permissão para cancelar.' using errcode = 'insufficient_privilege';
  end if;
  if v_item.status = 'cancelado' then
    return v_item;
  end if;
  if v_item.status <> 'aberto' then
    raise exception 'Este ajuste já foi respondido. Recarregue a lista.' using errcode = 'invalid_parameter_value';
  end if;
  update public.fitting_request_items set status = 'cancelado', closed_by = auth.uid(), closed_at = now()
   where id = v_item.id
  returning * into v_item;
  perform private.log_activity(v_item.org_id, 'ajuste_cancelado', 'product', v_item.product_id, '{}'::jsonb);
  return v_item;
end;
$$;

-- Conferir fora de uma prova (depois da 3ª não há outra). "Ainda não" pede o ajuste novo (p_new_item) e o id do
-- envio dele (p_request_id): ele cita a última prova e a versão que tinha resolvido.
create function public.check_fitting_item(
  p_item_id uuid,
  p_result text,
  p_new_item jsonb default null,
  p_request_id uuid default null
)
returns public.fitting_request_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.fitting_request_items;
  v_product public.products;
  v_origin public.fitting_requests;
  v_request public.fitting_requests;
  v_fitting public.product_fittings;
  v_count integer;
begin
  select * into v_item from public.fitting_request_items i where i.id = p_item_id;
  if v_item.id is null or not private.can_edit_products(v_item.org_id) then
    raise exception 'Ajuste não encontrado ou sem permissão para conferir.' using errcode = 'insufficient_privilege';
  end if;
  if p_result is null or p_result not in ('resolveu', 'ainda_nao') or (p_result = 'resolveu' and p_new_item is not null) then
    raise exception 'Responda "Resolveu" ou "Ainda não".' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_product from public.products p where p.id = v_item.product_id for update;
  -- De novo, agora com o produto travado: outra pessoa pode ter respondido no meio.
  select * into v_item from public.fitting_request_items i where i.id = p_item_id;
  if v_item.check_result = p_result and (p_result = 'resolveu' or exists (
    select 1 from public.fitting_request_items n where n.request_id = p_request_id and n.previous_item_id = v_item.id
  )) then
    return v_item;
  end if;
  if v_item.id is null or v_item.status <> 'feito' or v_item.check_result is not null then
    raise exception 'Este ajuste já foi conferido ou ainda não foi feito. Recarregue a lista.' using errcode = 'invalid_parameter_value';
  end if;

  if p_result = 'ainda_nao' then
    if p_new_item is null or jsonb_typeof(p_new_item) <> 'object' then
      raise exception 'Anote o ajuste que falta em cada "Ainda não".' using errcode = 'invalid_parameter_value';
    end if;
    if v_product.sealed_at is not null then
      raise exception 'Piloto lacrada: destrave para pedir ajustes.' using errcode = 'invalid_parameter_value';
    end if;
    if p_request_id is null or exists (select 1 from public.fitting_requests r where r.id = p_request_id) then
      raise exception 'Recarregue a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end if;
    select * into v_origin from public.fitting_requests r where r.id = v_item.request_id;
    select * into v_fitting from public.product_fittings f where f.product_id = v_product.id order by f.number desc limit 1;
    insert into public.fitting_requests
      (id, org_id, product_id, origin, fitting_id, pattern_id, pattern_version, size, pilot_washed, created_by)
    values (p_request_id, v_item.org_id, v_product.id, 'prova', v_fitting.id, v_item.resolved_pattern_id, v_item.resolved_version,
      v_origin.size, v_origin.pilot_washed, auth.uid())
    returning * into v_request;
    v_count := private.add_fitting_items(v_request, jsonb_build_array(p_new_item || jsonb_build_object('previous', v_item.id)),
      v_fitting.photos, array[v_item.id]);
  end if;

  update public.fitting_request_items set check_result = p_result, checked_by = auth.uid(), checked_at = now()
   where id = v_item.id
  returning * into v_item;
  perform private.log_activity(v_item.org_id, 'ajustes_conferidos', 'product', v_item.product_id,
    jsonb_build_object('resolveu', (p_result = 'resolveu')::integer, 'ainda_nao', (p_result = 'ainda_nao')::integer));
  if v_count > 0 then
    perform private.fitting_request_sent(v_request, v_count);
  end if;
  return v_item;
end;
$$;

revoke all on function public.register_fitting(uuid, uuid, text, text, text, jsonb, text[], uuid, integer, boolean, jsonb, jsonb) from public, anon;
revoke all on function public.request_pattern_adjustment(uuid, uuid, integer, jsonb, text, text) from public, anon;
revoke all on function public.decline_fitting_item(uuid, text) from public, anon;
revoke all on function public.cancel_fitting_item(uuid) from public, anon;
revoke all on function public.check_fitting_item(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.register_fitting(uuid, uuid, text, text, text, jsonb, text[], uuid, integer, boolean, jsonb, jsonb) to authenticated;
grant execute on function public.request_pattern_adjustment(uuid, uuid, integer, jsonb, text, text) to authenticated;
grant execute on function public.decline_fitting_item(uuid, text) to authenticated;
grant execute on function public.cancel_fitting_item(uuid) to authenticated;
grant execute on function public.check_fitting_item(uuid, text, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Salvar versão marcando o que ela resolve
-- ---------------------------------------------------------------------------

-- Apagada e refeita: só acrescentar o parâmetro criaria uma segunda função com o mesmo nome, e a chamada de
-- hoje, com cinco argumentos, ficaria ambígua. Sem p_resolved_items, é igual à de antes.
drop function public.save_pattern_version(uuid, jsonb, public.pattern_origin, integer, text);

create function public.save_pattern_version(
  p_pattern_id uuid,
  p_document jsonb,
  p_origin public.pattern_origin,
  p_expected_version integer,
  p_message text default null,
  p_resolved_items uuid[] default null
)
returns public.pattern_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pattern public.patterns;
  v_version public.pattern_versions;
  v_items uuid[];
  v_done integer;
  r record;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_pattern from public.patterns p where p.id = p_pattern_id for update;

  -- Mesma mensagem para "não existe" e "sem acesso": não revela moldes alheios.
  if v_pattern.id is null or not private.can_edit_patterns(v_pattern.org_id) then
    raise exception 'Molde não encontrado ou sem permissão para editar.' using errcode = 'insufficient_privilege';
  end if;
  if v_pattern.current_version <> p_expected_version then
    raise exception 'O molde foi alterado por outra pessoa. Recarregue para ver a versão mais nova.'
      using errcode = 'serialization_failure';
  end if;

  insert into public.pattern_versions (org_id, pattern_id, number, document, origin, message, created_by)
  values (v_pattern.org_id, v_pattern.id, v_pattern.current_version + 1, p_document, p_origin,
          nullif(btrim(p_message), ''), auth.uid())
  returning * into v_version;

  update public.patterns set current_version = v_version.number where id = v_pattern.id;

  select array_agg(distinct x) into v_items from unnest(p_resolved_items) as x where x is not null;
  if v_items is null then
    return v_version;
  end if;

  -- Na ordem do id: os dois blocos podem salvar ao mesmo tempo com o mesmo ajuste.
  perform 1 from public.fitting_request_items i where i.id = any (v_items) order by i.id for update;
  update public.fitting_request_items i
     set status = 'feito', closed_by = auth.uid(), closed_at = now(),
         resolved_pattern_id = v_pattern.id, resolved_version = v_version.number
    from public.products p
   where i.id = any (v_items) and i.status = 'aberto'
     and p.id = i.product_id and p.org_id = v_pattern.org_id
     and p.pattern_id in (v_pattern.id, private.pattern_other_block(v_pattern.id));
  get diagnostics v_done = row_count;
  if v_done <> cardinality(v_items) then
    raise exception 'Algum ajuste marcado já foi respondido ou não é deste molde. Recarregue a lista e salve de novo.'
      using errcode = 'invalid_parameter_value';
  end if;

  for r in
    select i.product_id, count(*)::integer as done
      from public.fitting_request_items i where i.id = any (v_items) group by i.product_id
  loop
    perform private.log_activity(v_pattern.org_id, 'ajustes_feitos', 'product', r.product_id,
      jsonb_build_object('quantidade', r.done, 'versao', v_version.number));
  end loop;

  -- Um aviso por pessoa que pediu: quantos dos ajustes dela em aberto esta versão fez.
  for r in
    select q.created_by, (array_agg(i.product_id order by i.product_id))[1] as product_id,
      count(*) filter (where i.id = any (v_items)) as done, count(*) as total
      from public.fitting_request_items i
      join public.fitting_requests q on q.id = i.request_id
     where (i.id = any (v_items) or i.status = 'aberto')
       and i.product_id in (select x.product_id from public.fitting_request_items x where x.id = any (v_items))
     group by q.created_by
    having count(*) filter (where i.id = any (v_items)) > 0
  loop
    perform private.notify_fitting_requester(v_pattern.org_id, r.created_by, r.product_id,
      'Versão ' || v_version.number || ' do molde: ' || r.done || ' de ' || r.total
        || case when r.total = 1 then ' ajuste feito.' else ' ajustes feitos.' end);
  end loop;

  return v_version;
end;
$$;

revoke all on function public.save_pattern_version(uuid, jsonb, public.pattern_origin, integer, text, uuid[]) from public, anon;
grant execute on function public.save_pattern_version(uuid, jsonb, public.pattern_origin, integer, text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- O lacre encerra o que ficou em aberto
-- ---------------------------------------------------------------------------

-- Igual à da 13.3 (mesma assinatura e permissões), encerrando no fim os ajustes em aberto do produto.
create or replace function public.seal_product(p_product_id uuid, p_deviations jsonb default null, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sealed timestamptz;
  v_fabric uuid;
  v_pattern uuid;
  v_reissued_from uuid;
  v_orig_fabric uuid;
  v_last text;
  v_version integer;
  v_rev integer;
  v_open integer;
begin
  select org_id, sealed_at, fabric_id, pattern_id, reissued_from_product_id
    into v_org, v_sealed, v_fabric, v_pattern, v_reissued_from
    from public.products
   where id = p_product_id
     for update;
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
  if p_deviations is not null then
    if not private.valid_seal_deviations(p_deviations) then
      raise exception 'As medidas fora da tolerância vieram num formato inválido.' using errcode = 'invalid_parameter_value';
    end if;
    if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
      raise exception 'Há medida da piloto fora da tolerância: informe o motivo para lacrar (de 3 a 500 caracteres).' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  select nullif(current_version, 0) into v_version from public.patterns where id = v_pattern and org_id = v_org;
  select coalesce(max(revision), 0) + 1 into v_rev from public.product_seals where product_id = p_product_id;
  insert into public.product_seals (org_id, product_id, revision, action, pattern_version, created_by)
  values (v_org, p_product_id, v_rev, 'lacre', v_version, auth.uid());
  if p_deviations is not null then
    insert into public.process_overrides (org_id, kind, product_id, reason, details, created_by)
    values (v_org, 'lacre_fora_tolerancia', p_product_id, btrim(p_reason),
      p_deviations || jsonb_build_object('revisao', v_rev), auth.uid());
  end if;
  update public.products set sealed_at = now() where id = p_product_id;

  -- Ajuste em aberto depois do lacre convidaria a mudar o molde já aprovado. Quem avisa antes é a tela.
  perform 1 from public.fitting_request_items i where i.product_id = p_product_id and i.status = 'aberto' order by i.id for update;
  update public.fitting_request_items
     set status = 'encerrado_no_lacre', seal_revision = v_rev, closed_by = auth.uid(), closed_at = now()
   where product_id = p_product_id and status = 'aberto';
  get diagnostics v_open = row_count;
  if v_open > 0 then
    perform private.log_activity(v_org, 'ajustes_encerrados', 'product', p_product_id,
      jsonb_build_object('quantidade', v_open, 'revisao', v_rev));
  end if;
  return v_rev;
end;
$$;
