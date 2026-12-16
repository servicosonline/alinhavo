-- Fase 11.9: o link da facção no celular.
--
--   * contractor_links: um link ativo por facção (decisão 2 do plano 11), sem prazo por padrão; trocar o
--     link revoga o anterior. Quem cadastra facções cria e revoga; só essas pessoas leem o token.
--   * Sem conta, a facção só fala por public_contractor(token), contractor_confirm_receipt(...) e
--     contractor_report_return(...). Todas conferem o link (ativo, no prazo, facção ativa, plano com
--     produção) e só mexem nas remessas daquela facção.
--   * O que a facção informa fica "declarado" (decisão 3): colunas declared_* e received_*. As colunas
--     conferidas (returned_*, status) continuam só da confecção, e o saldo (11.7) usa só elas.
--   * return_checked_at: quando a confecção conferiu pela última vez (gatilho). Retorno a conferir =
--     declarado depois da última conferência.

-- ---------------------------------------------------------------------------
-- Colunas do romaneio
-- ---------------------------------------------------------------------------

alter table public.product_subcontract_lots
  -- Recebimento confirmado pela facção: quando e quanto chegou por tamanho (o que ela contou).
  add column received_at timestamptz,
  add column received_quantities jsonb check (received_quantities is null or jsonb_typeof(received_quantities) = 'object'),
  add column received_notes text check (received_notes is null or char_length(received_notes) <= 600),
  -- Retorno declarado pela facção: TOTAIS até agora (o mesmo sentido de returned_*), não acréscimos.
  add column declared_first_qty integer check (declared_first_qty is null or declared_first_qty between 0 and 1000000),
  add column declared_second_qty integer check (declared_second_qty is null or declared_second_qty between 0 and 1000000),
  add column declared_lost_qty integer check (declared_lost_qty is null or declared_lost_qty between 0 and 1000000),
  add column declared_notes text check (declared_notes is null or char_length(declared_notes) <= 600),
  add column declared_at timestamptz,
  -- Última conferência da confecção (gatilho).
  add column return_checked_at timestamptz;

create function private.tg_subcontract_lot_checked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Conferir com os mesmos números também vale (o gatilho é "update of" essas colunas):
  -- senão um retorno declarado igual ao já conferido ficaria a conferir para sempre.
  new.return_checked_at := now();
  return new;
end;
$$;

revoke all on function private.tg_subcontract_lot_checked() from public, anon, authenticated;

create trigger product_subcontract_lots_checked
  before update of returned_first_qty, returned_second_qty, lost_qty, status on public.product_subcontract_lots
  for each row execute function private.tg_subcontract_lot_checked();

-- O que é da facção não se escreve pelo app (só pelas funções do link): o update passa a ser por coluna,
-- só as que a confecção edita.
revoke update on public.product_subcontract_lots from anon, authenticated;
grant update (contractor_id, contractor_name, contractor_contact, colorway_name, sent_on, due_on, returned_on, status, sent_quantities, second_quality_pct,
  rate_cents, returned_first_qty, returned_second_qty, lost_qty, seam_notes, return_notes, order_id)
  on public.product_subcontract_lots to authenticated;

-- ---------------------------------------------------------------------------
-- Links
-- ---------------------------------------------------------------------------

create table public.contractor_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  contractor_id uuid not null,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz,
  revoked_at timestamptz,
  last_opened_at timestamptz,
  open_count integer not null default 0,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (contractor_id, org_id) references public.contractors (id, org_id) on delete cascade
);

create unique index contractor_links_one_active on public.contractor_links (contractor_id) where revoked_at is null;
create index contractor_links_org on public.contractor_links (org_id);

alter table public.contractor_links enable row level security;

-- O token é o segredo do link: só quem cadastra facções lê (para copiar de novo).
create policy contractor_links_select on public.contractor_links for select to authenticated
  using (private.can_manage_contractors(org_id));

revoke all on public.contractor_links from anon, authenticated;
grant select on public.contractor_links to authenticated;

create function public.create_contractor_link(p_contractor_id uuid, p_days integer default null)
returns table (id uuid, token uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_active boolean;
  v_link public.contractor_links;
begin
  select c.org_id, c.active into v_org, v_active from public.contractors c where c.id = p_contractor_id;
  if v_org is null or not private.can_manage_contractors(v_org) then
    raise exception 'Não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if not v_active then
    raise exception 'Reative a facção antes de mandar o link.' using errcode = '22023';
  end if;
  if p_days is not null and (p_days < 1 or p_days > 365) then
    raise exception 'A validade vai de 1 a 365 dias.' using errcode = '22023';
  end if;
  -- Um link ativo por facção: o novo substitui o anterior.
  update public.contractor_links l set revoked_at = now()
    where l.contractor_id = p_contractor_id and l.revoked_at is null;
  insert into public.contractor_links (org_id, contractor_id, expires_at)
    values (v_org, p_contractor_id, case when p_days is null then null else now() + make_interval(days => p_days) end)
    returning * into v_link;
  perform private.log_activity(v_org, 'faccao_link_criado', 'contractor', p_contractor_id, '{}'::jsonb);
  return query select v_link.id, v_link.token;
end;
$$;

revoke all on function public.create_contractor_link(uuid, integer) from public, anon;
grant execute on function public.create_contractor_link(uuid, integer) to authenticated;

create function public.revoke_contractor_link(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.contractor_links;
begin
  select * into v_link from public.contractor_links l where l.id = p_id;
  if v_link.id is null or not private.can_manage_contractors(v_link.org_id) then
    raise exception 'Não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if v_link.revoked_at is null then
    update public.contractor_links set revoked_at = now() where id = p_id;
    perform private.log_activity(v_link.org_id, 'faccao_link_revogado', 'contractor', v_link.contractor_id, '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.revoke_contractor_link(uuid) from public, anon;
grant execute on function public.revoke_contractor_link(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Parte pública (sem conta)
-- ---------------------------------------------------------------------------

-- O link que vale: ativo, no prazo, facção ativa e organização no plano com produção.
-- Qualquer outro caso devolve null (o mesmo "indisponível" para todos).
create function private.contractor_link_for(p_token uuid)
returns public.contractor_links
language sql
stable
security definer
set search_path = ''
as $$
  select l.* from public.contractor_links l
    join public.contractors c on c.id = l.contractor_id and c.org_id = l.org_id
  where l.token = p_token
    and l.revoked_at is null
    and (l.expires_at is null or l.expires_at > now())
    and c.active
    and private.plan_allows(l.org_id, 'producao');
$$;

revoke all on function private.contractor_link_for(uuid) from public, anon, authenticated;

-- Avisa o dono e os admins da organização pelo sino.
create function private.notify_org_managers(p_org_id uuid, p_title text, p_body text, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in select m.user_id from public.org_members m where m.org_id = p_org_id and m.role in ('owner', 'admin') loop
    perform private.notify_user(r.user_id, p_title, p_body, p_link);
  end loop;
end;
$$;

revoke all on function private.notify_org_managers(uuid, text, text, text) from public, anon, authenticated;

-- A facção vê as remessas dela: sem canceladas; concluídas só dos últimos 60 dias. Campo a campo:
-- nada de observação interna, documento, pagamentos, conferência escrita nem custo do produto.
create function public.public_contractor(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.contractor_links;
  v_out jsonb;
begin
  v_link := private.contractor_link_for(p_token);
  if v_link.id is null then
    return null;
  end if;
  update public.contractor_links set last_opened_at = now(), open_count = open_count + 1 where id = v_link.id;
  select jsonb_build_object(
    'org_name', o.name,
    'contractor_name', c.name,
    'second_quality_pct', c.second_quality_pct,
    'lots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'number', l.number,
        'product_name', p.name,
        'product_reference', p.reference,
        'colorway_name', l.colorway_name,
        'sent_on', l.sent_on,
        'due_on', l.due_on,
        'status', l.status,
        'rate_cents', l.rate_cents,
        'second_quality_pct', l.second_quality_pct,
        'sent_quantities', l.sent_quantities,
        'seam_notes', l.seam_notes,
        'received_at', l.received_at,
        'received_quantities', l.received_quantities,
        'declared_first_qty', l.declared_first_qty,
        'declared_second_qty', l.declared_second_qty,
        'declared_lost_qty', l.declared_lost_qty,
        'declared_at', l.declared_at,
        'returned_first_qty', l.returned_first_qty,
        'returned_second_qty', l.returned_second_qty,
        'lost_qty', l.lost_qty,
        'return_checked_at', l.return_checked_at
      ) order by l.sent_on desc, l.number desc)
      from public.product_subcontract_lots l
      join public.products p on p.id = l.product_id and p.org_id = l.org_id
      where l.org_id = v_link.org_id and l.contractor_id = v_link.contractor_id
        and l.status <> 'cancelado'
        and (l.status <> 'concluido' or coalesce(l.returned_on, l.sent_on) >= current_date - 60)
    ), '[]'::jsonb)
  ) into v_out
  from public.orgs o, public.contractors c
  where o.id = v_link.org_id and c.id = v_link.contractor_id;
  return v_out;
end;
$$;

revoke all on function public.public_contractor(uuid) from public;
grant execute on function public.public_contractor(uuid) to anon, authenticated;

-- A remessa da facção do link, travada para escrever. Erro igual para link ruim e remessa de outra.
create function private.contractor_lot_for(p_token uuid, p_lot_id uuid)
returns public.product_subcontract_lots
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.contractor_links;
  v_lot public.product_subcontract_lots;
begin
  v_link := private.contractor_link_for(p_token);
  if v_link.id is not null then
    select * into v_lot from public.product_subcontract_lots l
      where l.id = p_lot_id and l.org_id = v_link.org_id and l.contractor_id = v_link.contractor_id
      for update;
  end if;
  if v_lot.id is null then
    raise exception 'Este link não vale mais ou a remessa não é desta facção.' using errcode = '22023';
  end if;
  if v_lot.status in ('cancelado', 'concluido') then
    raise exception 'A remessa nº % já foi %.', v_lot.number,
      case v_lot.status when 'cancelado' then 'cancelada' else 'encerrada pela confecção' end using errcode = '22023';
  end if;
  return v_lot;
end;
$$;

revoke all on function private.contractor_lot_for(uuid, uuid) from public, anon, authenticated;

-- Confirmar o recebimento: o que chegou por tamanho (os tamanhos da remessa, 0 a 100 000).
create function public.contractor_confirm_receipt(p_token uuid, p_lot_id uuid, p_quantities jsonb, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lot public.product_subcontract_lots;
  v_key text;
  v_val jsonb;
  v_clean jsonb := '{}'::jsonb;
  v_diff boolean := false;
begin
  v_lot := private.contractor_lot_for(p_token, p_lot_id);
  if p_quantities is null or jsonb_typeof(p_quantities) <> 'object' then
    raise exception 'Informe quantas peças chegaram de cada tamanho.' using errcode = '22023';
  end if;
  for v_key, v_val in select key, value from jsonb_each(p_quantities) loop
    if not (v_lot.sent_quantities ? v_key) then
      raise exception 'O tamanho % não está nesta remessa.', v_key using errcode = '22023';
    end if;
    if jsonb_typeof(v_val) <> 'number' or (v_val::text)::numeric <> trunc((v_val::text)::numeric)
       or (v_val::text)::numeric < 0 or (v_val::text)::numeric > 100000 then
      raise exception 'A quantidade do % precisa ser um número inteiro de 0 a 100 000.', v_key using errcode = '22023';
    end if;
    v_clean := v_clean || jsonb_build_object(v_key, (v_val::text)::integer);
  end loop;
  -- Tamanho da remessa que não veio no pedido conta como o enviado.
  for v_key, v_val in select key, value from jsonb_each(v_lot.sent_quantities) loop
    if not (v_clean ? v_key) then
      v_clean := v_clean || jsonb_build_object(v_key, v_val);
    end if;
    if (v_clean ->> v_key)::numeric <> coalesce((v_val::text)::numeric, 0) then
      v_diff := true;
    end if;
  end loop;

  update public.product_subcontract_lots
    set received_at = now(), received_quantities = v_clean,
        received_notes = nullif(left(btrim(coalesce(p_notes, '')), 600), '')
    where id = v_lot.id;

  -- Avisa só quando muda (a primeira confirmação ou uma contagem diferente).
  if v_lot.received_at is null or v_lot.received_quantities is distinct from v_clean then
    perform private.log_activity(v_lot.org_id, 'faccao_confirmou_recebimento', 'contractor', v_lot.contractor_id,
      jsonb_build_object('remessa', v_lot.number, 'divergencia', v_diff));
    perform private.notify_org_managers(v_lot.org_id,
      case when v_diff then 'Facção recebeu com diferença' else 'Facção confirmou o recebimento' end,
      v_lot.contractor_name || ' · romaneio nº ' || v_lot.number
        || case when v_diff then ': a contagem não bate com o enviado.' else ': o pacote chegou certo.' end,
      '/painel/' || v_lot.org_id || '/faccoes/' || v_lot.contractor_id);
  end if;
end;
$$;

revoke all on function public.contractor_confirm_receipt(uuid, uuid, jsonb, text) from public;
grant execute on function public.contractor_confirm_receipt(uuid, uuid, jsonb, text) to anon, authenticated;

-- Informar o retorno: totais até agora de 1ª, 2ª e extravio (nunca mais que o enviado). Fica declarado.
create function public.contractor_report_return(p_token uuid, p_lot_id uuid, p_first integer, p_second integer, p_lost integer, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lot public.product_subcontract_lots;
  v_sent bigint;
begin
  v_lot := private.contractor_lot_for(p_token, p_lot_id);
  if p_first is null or p_second is null or p_lost is null or p_first < 0 or p_second < 0 or p_lost < 0 then
    raise exception 'Informe 1ª, 2ª e extravio (0 quando não houver).' using errcode = '22023';
  end if;
  select coalesce(sum((value::text)::numeric), 0)::bigint into v_sent from jsonb_each(v_lot.sent_quantities);
  if p_first::bigint + p_second + p_lost > v_sent then
    raise exception 'O retorno (%) passa das % peças enviadas.', p_first + p_second + p_lost, v_sent using errcode = '22023';
  end if;
  if p_first + p_second + p_lost = 0 then
    raise exception 'Informe pelo menos uma peça de volta (ou o extravio).' using errcode = '22023';
  end if;

  -- Mesmos números: só a observação muda (o retorno não volta a ficar a conferir).
  if v_lot.declared_at is not null and v_lot.declared_first_qty = p_first
     and v_lot.declared_second_qty = p_second and v_lot.declared_lost_qty = p_lost then
    update public.product_subcontract_lots
      set declared_notes = nullif(left(btrim(coalesce(p_notes, '')), 600), '')
      where id = v_lot.id;
  else
    update public.product_subcontract_lots
      set declared_first_qty = p_first, declared_second_qty = p_second, declared_lost_qty = p_lost,
          declared_notes = nullif(left(btrim(coalesce(p_notes, '')), 600), ''), declared_at = now()
      where id = v_lot.id;
    perform private.log_activity(v_lot.org_id, 'faccao_informou_retorno', 'contractor', v_lot.contractor_id,
      jsonb_build_object('remessa', v_lot.number));
    perform private.notify_org_managers(v_lot.org_id, 'Retorno da facção a conferir',
      v_lot.contractor_name || ' · romaneio nº ' || v_lot.number || ': ' || p_first || ' de 1ª, ' || p_second
        || ' de 2ª, ' || p_lost || ' extraviada(s).',
      '/painel/' || v_lot.org_id || '/faccoes/' || v_lot.contractor_id);
  end if;
end;
$$;

revoke all on function public.contractor_report_return(uuid, uuid, integer, integer, integer, text) from public;
grant execute on function public.contractor_report_return(uuid, uuid, integer, integer, integer, text) to anon, authenticated;
