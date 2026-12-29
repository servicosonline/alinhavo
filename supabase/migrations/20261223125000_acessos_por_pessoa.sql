-- Alinhavo · Fase 18.1: acessos por pessoa (docs/21-plano-acessos-por-pessoa.md).
--
-- O papel continua mandando no preço e no mínimo; dentro dele, quem convida liga e desliga o resto.
--   * private.access_rule(papel, acesso) é a tabela: minimo, ligado, desligado ou bloqueado. O app tem a mesma
--     em apps/web/src/lib/member-access.ts (mudou uma, mude a outra; acessos.test.ts compara).
--   * Guarda-se só a diferença em relação ao papel (access em invites e org_members): {} = igual ao papel, então
--     ninguém que já está na equipe muda.
--   * Dono e admin têm tudo, sem personalizar. Leitura não ganha escrita (o assento dela é grátis).
--   * Produção pede coleções (criar a OP muda o status do produto) e pagamentos pede produção.
--   * O plano continua por cima (private.plan_allows), e os assentos (private.team_seats) seguem só o papel.

-- ---------------------------------------------------------------------------
-- A tabela dos acessos
-- ---------------------------------------------------------------------------

create function private.access_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['moldes', 'colecao', 'aprovacao', 'encaixe', 'producao', 'pagamentos'] $$;

create function private.access_rule(p_role public.org_role, p_access text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_access is null or not (p_access = any (private.access_keys())) then null
    when p_role in ('owner', 'admin') then 'minimo'
    when p_role = 'modelista' then case p_access when 'moldes' then 'minimo' when 'pagamentos' then 'desligado' else 'ligado' end
    when p_role = 'estilista' then case p_access when 'moldes' then 'bloqueado' when 'colecao' then 'minimo' when 'producao' then 'ligado' else 'desligado' end
    else 'bloqueado'
  end
$$;

-- O acesso de que este depende (null = nenhum).
create function private.access_requires(p_access text)
returns text
language sql
immutable
set search_path = ''
as $$ select case p_access when 'producao' then 'colecao' when 'pagamentos' then 'producao' end $$;

-- Papel + diferença. A diferença só vale onde o papel deixa escolher, e a dependência é conferida aqui: um
-- "true" antigo não vale se a regra mudar depois.
create function private.role_can(p_role public.org_role, p_diff jsonb, p_access text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_access text := p_access;
  v_rule text;
begin
  if p_role is null or p_access is null then
    return false;
  end if;
  while v_access is not null loop
    v_rule := private.access_rule(p_role, v_access);
    if v_rule is null or v_rule = 'bloqueado' then
      return false;
    end if;
    if v_rule <> 'minimo' and not (case p_diff -> v_access
      when 'true'::jsonb then true
      when 'false'::jsonb then false
      else v_rule = 'ligado'
    end) then
      return false;
    end if;
    v_access := private.access_requires(v_access);
  end loop;
  return true;
end;
$$;

-- A diferença limpa: só o que foge do padrão do papel, já com as dependências resolvidas. Descarta o resto.
create function private.access_diff(p_role public.org_role, p_diff jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.k, x.can) filter (where x.can <> (x.rule in ('minimo', 'ligado'))), '{}'::jsonb)
  from (
    select k, private.access_rule(p_role, k) as rule, private.role_can(p_role, p_diff, k) as can
    from unnest(private.access_keys()) as k
  ) x
$$;

create function private.access_name(p_access text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_access
    when 'moldes' then 'Moldes e medidas'
    when 'colecao' then 'Coleções e produtos'
    when 'aprovacao' then 'Aprovação da cliente'
    when 'encaixe' then 'Encaixe'
    when 'producao' then 'Produção e facções'
    when 'pagamentos' then 'Pagamentos às facções'
  end
$$;

-- Confere uma escolha e devolve a diferença limpa; recusa o que o papel não permite.
create function private.check_access(p_role public.org_role, p_diff jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_value jsonb;
  v_rule text;
  v_need text;
begin
  if p_diff is null or p_diff = 'null'::jsonb then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_diff) <> 'object' then
    raise exception 'Lista de acessos inválida.' using errcode = 'invalid_parameter_value';
  end if;
  for v_key, v_value in select * from jsonb_each(p_diff) loop
    v_rule := private.access_rule(p_role, v_key);
    if v_rule is null or jsonb_typeof(v_value) <> 'boolean' then
      raise exception 'Acesso desconhecido. Atualize a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end if;
    if v_rule = 'minimo' and v_value = 'false'::jsonb then
      raise exception '"%" faz parte deste papel e não pode ser desligado.', private.access_name(v_key) using errcode = 'invalid_parameter_value';
    end if;
    if v_rule = 'bloqueado' and v_value = 'true'::jsonb then
      raise exception '"%" pede outro papel.', private.access_name(v_key) using errcode = 'invalid_parameter_value';
    end if;
    v_need := private.access_requires(v_key);
    if v_value = 'true'::jsonb and v_need is not null and not private.role_can(p_role, p_diff, v_need) then
      raise exception '"%" pede também "%".', private.access_name(v_key), private.access_name(v_need) using errcode = 'invalid_parameter_value';
    end if;
  end loop;
  return private.access_diff(p_role, p_diff);
end;
$$;

revoke all on function private.access_keys() from public, anon, authenticated;
revoke all on function private.access_rule(public.org_role, text) from public, anon, authenticated;
revoke all on function private.access_requires(text) from public, anon, authenticated;
revoke all on function private.role_can(public.org_role, jsonb, text) from public, anon, authenticated;
revoke all on function private.access_diff(public.org_role, jsonb) from public, anon, authenticated;
revoke all on function private.access_name(text) from public, anon, authenticated;
revoke all on function private.check_access(public.org_role, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Onde fica guardado
-- ---------------------------------------------------------------------------

alter table public.invites add column access jsonb not null default '{}'::jsonb check (jsonb_typeof(access) = 'object');
alter table public.org_members add column access jsonb not null default '{}'::jsonb check (jsonb_typeof(access) = 'object');

-- O convite leva os acessos (o gatilho confere). Em org_members só set_member_access escreve: sem grant.
grant insert (access) on public.invites to authenticated;

create function private.tg_invite_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.access := private.check_access(new.role, new.access);
  return new;
end;
$$;

revoke all on function private.tg_invite_access() from public, anon, authenticated;

create trigger invites_access before insert or update of role, access on public.invites
  for each row execute function private.tg_invite_access();

-- Trocou o papel (por aqui ou pelo superadmin): volta ao padrão do papel novo.
create function private.tg_member_role_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    new.access := '{}'::jsonb;
  end if;
  return new;
end;
$$;

revoke all on function private.tg_member_role_access() from public, anon, authenticated;

create trigger org_members_role_access before update of role on public.org_members
  for each row execute function private.tg_member_role_access();

-- ---------------------------------------------------------------------------
-- Quem pode o quê (as funções que as políticas já usam)
-- ---------------------------------------------------------------------------

create function private.has_access(p_org_id uuid, p_access text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = p_org_id and m.user_id = auth.uid() and private.role_can(m.role, m.access, p_access)
  );
$$;

revoke all on function private.has_access(uuid, text) from public, anon;
grant execute on function private.has_access(uuid, text) to authenticated;

create or replace function private.can_edit_patterns(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'moldes');
$$;

create or replace function private.can_edit_products(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'colecao') and private.plan_allows(p_org_id, 'colecao');
$$;

-- Encaixe não depende mais de editar moldes: a estilista pode ganhar.
create or replace function private.can_nest(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'encaixe') and private.plan_allows(p_org_id, 'encaixe');
$$;

create or replace function private.can_manage_contractors(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'producao') and private.plan_allows(p_org_id, 'producao');
$$;

create or replace function private.can_manage_production(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'producao') and private.plan_allows(p_org_id, 'producao');
$$;

create or replace function private.can_pay_contractors(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'pagamentos') and private.plan_allows(p_org_id, 'producao');
$$;

-- Sem o plano aqui, como antes: quem caiu para o Grátis ainda encerra e apaga; criar é barrado por approvals_plano.
create function private.can_request_approval(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_access(p_org_id, 'aprovacao');
$$;

revoke all on function private.can_request_approval(uuid) from public, anon;
grant execute on function private.can_request_approval(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Pagamentos: ver segue o mesmo acesso de registrar (sem o plano, como antes)
-- ---------------------------------------------------------------------------

drop policy contractor_payments_select on public.contractor_payments;
create policy contractor_payments_select on public.contractor_payments for select to authenticated
  using (private.has_access(org_id, 'pagamentos'));

-- ---------------------------------------------------------------------------
-- Romaneio: é de Produção e facções, não de Coleções e produtos
-- ---------------------------------------------------------------------------

-- O plano do romaneio continua o de Coleções (o plano Estilista também tem romaneio), e não o de Produção.
drop policy "Quem edita produtos cria romaneios de facção" on public.product_subcontract_lots;
drop policy "Quem edita produtos atualiza romaneios de facção" on public.product_subcontract_lots;
drop policy "Quem edita produtos apaga romaneios de facção" on public.product_subcontract_lots;
create policy "Quem cuida da produção cria romaneios de facção"
  on public.product_subcontract_lots for insert to authenticated
  with check (private.can_edit_products(org_id) and private.has_access(org_id, 'producao'));
create policy "Quem cuida da produção atualiza romaneios de facção"
  on public.product_subcontract_lots for update to authenticated
  using (private.can_edit_products(org_id) and private.has_access(org_id, 'producao'))
  with check (private.can_edit_products(org_id) and private.has_access(org_id, 'producao'));
create policy "Quem cuida da produção apaga romaneios de facção"
  on public.product_subcontract_lots for delete to authenticated
  using (private.can_edit_products(org_id) and private.has_access(org_id, 'producao'));

-- ---------------------------------------------------------------------------
-- Aprovação da cliente: acesso próprio (as funções são as de antes, trocando quem pode)
-- ---------------------------------------------------------------------------

drop policy approvals_delete on public.approvals;
create policy approvals_delete on public.approvals for delete to authenticated
  using (private.can_request_approval(org_id));

create or replace function public.create_approval(
  p_pattern_id uuid,
  p_version integer,
  p_settings jsonb,
  p_images jsonb,
  p_days integer default 14
)
returns table (id uuid, token uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pattern public.patterns;
  v_approval public.approvals;
  v_image jsonb;
  v_data bytea;
  v_mime text;
  v_pos integer := 0;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_pattern from public.patterns p where p.id = p_pattern_id;
  if v_pattern.id is null or not private.can_request_approval(v_pattern.org_id) then
    raise exception 'Molde não encontrado ou sem permissão para pedir aprovação.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.pattern_versions v where v.pattern_id = v_pattern.id and v.number = p_version) then
    raise exception 'Essa versão do molde não existe.' using errcode = 'invalid_parameter_value';
  end if;
  if p_days is null or p_days not between 1 and 60 then
    raise exception 'O prazo precisa ser de 1 a 60 dias.' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(p_images) is distinct from 'array' or jsonb_array_length(p_images) not between 1 and 4 then
    raise exception 'Mande de 1 a 4 imagens.' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.approvals (org_id, pattern_id, version_number, settings, expires_at)
  values (v_pattern.org_id, v_pattern.id, p_version, coalesce(p_settings, '{}'), now() + make_interval(days => p_days))
  returning * into v_approval;

  for v_image in select * from jsonb_array_elements(p_images) loop
    begin
      v_data := decode(v_image ->> 'data', 'base64');
    exception when others then
      raise exception 'Imagem inválida.' using errcode = 'invalid_parameter_value';
    end;
    if v_data is null then
      raise exception 'Imagem inválida.' using errcode = 'invalid_parameter_value';
    end if;
    v_mime := case
      when substring(v_data from 1 for 3) = '\xffd8ff'::bytea then 'image/jpeg'
      when substring(v_data from 1 for 8) = '\x89504e470d0a1a0a'::bytea then 'image/png'
    end;
    if v_mime is null then
      raise exception 'A imagem precisa ser JPEG ou PNG.' using errcode = 'invalid_parameter_value';
    end if;
    insert into public.approval_images (org_id, approval_id, position, angle, mime, data)
    values (v_pattern.org_id, v_approval.id, v_pos, v_image ->> 'angle', v_mime, v_data);
    v_pos := v_pos + 1;
  end loop;

  return query select v_approval.id, v_approval.token, v_approval.expires_at;
end;
$$;

create or replace function private.can_edit_approval_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.can_request_approval(a.org_id) from private.approval_of_media(p_name) a where a.id is not null), false)
$$;

create or replace function public.attach_approval_video(p_approval_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found public.approvals;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_found from public.approvals a where a.id = p_approval_id;
  if v_found.id is null or not private.can_request_approval(v_found.org_id) then
    raise exception 'Aprovação não encontrada ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if p_path is not null then
    if p_path not in (
      v_found.org_id::text || '/' || v_found.id::text || '/video.mp4',
      v_found.org_id::text || '/' || v_found.id::text || '/video.webm'
    ) then
      raise exception 'Caminho do vídeo inválido.' using errcode = 'invalid_parameter_value';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'aprovacoes' and o.name = p_path) then
      raise exception 'O vídeo não foi enviado.' using errcode = 'invalid_parameter_value';
    end if;
  end if;
  update public.approvals set video_path = p_path where id = v_found.id;
end;
$$;

create or replace function public.close_approval(p_approval_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found public.approvals;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_found from public.approvals a where a.id = p_approval_id for update;
  if v_found.id is null or not private.can_request_approval(v_found.org_id) then
    raise exception 'Aprovação não encontrada ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if v_found.closed_at is not null then
    return v_found.closed_at;
  end if;
  update public.approvals set closed_at = now(), closed_by = auth.uid() where id = v_found.id
  returning closed_at into v_found.closed_at;
  return v_found.closed_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Atividade
-- ---------------------------------------------------------------------------

-- Igual ao de antes; o convite personalizado leva os acessos.
create or replace function private.tg_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  case tg_table_name
    when 'patterns' then
      perform private.log_activity(r.org_id, 'molde_criado', 'pattern', r.id, jsonb_build_object('nome', r.name));
    when 'pattern_versions' then
      perform private.log_activity(r.org_id, 'versao_salva', 'pattern', r.pattern_id,
        jsonb_build_object('versao', r.number, 'origem', r.origin));
    when 'collections' then
      perform private.log_activity(r.org_id, 'colecao_criada', 'collection', r.id, jsonb_build_object('nome', r.name));
    when 'products' then
      if tg_op = 'INSERT' then
        perform private.log_activity(r.org_id, 'produto_criado', 'product', r.id, jsonb_build_object('nome', r.name));
      elsif new.status is distinct from old.status then
        perform private.log_activity(r.org_id, 'produto_status', 'product', r.id,
          jsonb_build_object('de', old.status, 'para', new.status));
      end if;
    when 'approvals' then
      if tg_op = 'INSERT' then
        perform private.log_activity(r.org_id, 'aprovacao_pedida', 'approval', r.id, jsonb_build_object('molde', r.pattern_id));
      elsif new.status is distinct from old.status and new.status <> 'pendente' then
        perform private.log_activity(r.org_id, 'aprovacao_decidida', 'approval', r.id, jsonb_build_object('status', new.status));
      end if;
    when 'markers' then
      perform private.log_activity(r.org_id, 'risco_salvo', 'product', r.product_id, jsonb_build_object('risco', r.number));
    when 'tech_packs' then
      perform private.log_activity(r.org_id, 'ficha_gerada', 'product', r.product_id, jsonb_build_object('ficha', r.number));
    when 'org_members' then
      if tg_op = 'INSERT' then
        perform private.log_activity(r.org_id, 'membro_entrou', 'member', r.user_id, jsonb_build_object('papel', r.role));
      elsif tg_op = 'DELETE' then
        -- Organização apagada: os membros saem junto, e não há onde registrar.
        if exists (select 1 from public.orgs o where o.id = r.org_id) then
          perform private.log_activity(r.org_id, 'membro_saiu', 'member', r.user_id, '{}'::jsonb);
        end if;
      elsif new.role is distinct from old.role then
        perform private.log_activity(r.org_id, 'papel_mudou', 'member', r.user_id, jsonb_build_object('de', old.role, 'para', new.role));
      end if;
    when 'invites' then
      perform private.log_activity(r.org_id, 'convite_criado', 'invite', r.id,
        jsonb_build_object('papel', r.role) || case when r.access = '{}'::jsonb then '{}'::jsonb else jsonb_build_object('acessos', r.access) end);
    else
      null;
  end case;
  return null;
end;
$$;

create function private.tg_member_access_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.log_activity(new.org_id, 'acessos_mudaram', 'member', new.user_id,
    jsonb_build_object('papel', new.role, 'de', old.access, 'para', new.access));
  return null;
end;
$$;

revoke all on function private.tg_member_access_activity() from public, anon, authenticated;

create trigger org_members_access_activity after update on public.org_members
  for each row when (old.access is distinct from new.access)
  execute function private.tg_member_access_activity();

-- ---------------------------------------------------------------------------
-- Mudar o papel e os acessos de uma pessoa, de uma vez
-- ---------------------------------------------------------------------------

-- As regras da política org_members_update: o dono muda qualquer um; o admin não mexe no dono nem promove a dono.
-- p_can_create_orgs null = não muda (ninguém muda a própria: gatilho org_members_creation_guard).
create function public.set_member_access(
  p_org_id uuid,
  p_user_id uuid,
  p_role public.org_role,
  p_access jsonb default '{}'::jsonb,
  p_can_create_orgs boolean default null
)
returns public.org_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner boolean := private.has_org_role(p_org_id, array['owner']::public.org_role[]);
  v_member public.org_members;
  v_access jsonb;
begin
  if not v_owner and not private.has_org_role(p_org_id, array['admin']::public.org_role[]) then
    raise exception 'Só o dono e os admins mudam os acessos da equipe.' using errcode = 'insufficient_privilege';
  end if;
  if p_role is null then
    raise exception 'Escolha o papel da pessoa.' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_member from public.org_members m where m.org_id = p_org_id and m.user_id = p_user_id for update;
  if v_member.user_id is null then
    raise exception 'Pessoa não encontrada nesta organização.' using errcode = 'invalid_parameter_value';
  end if;
  if not v_owner and (v_member.role = 'owner' or p_role = 'owner') then
    raise exception 'Só o dono muda ou nomeia um dono.' using errcode = 'invalid_parameter_value';
  end if;
  v_access := private.check_access(p_role, p_access);

  -- Primeiro o papel (o gatilho limpa os acessos), depois os acessos: num comando só, a escolha se perderia.
  if v_member.role is distinct from p_role then
    update public.org_members set role = p_role where org_id = p_org_id and user_id = p_user_id;
  end if;
  update public.org_members
  set access = v_access, can_create_orgs = coalesce(p_can_create_orgs, can_create_orgs)
  where org_id = p_org_id and user_id = p_user_id
  returning * into v_member;
  return v_member;
end;
$$;

revoke all on function public.set_member_access(uuid, uuid, public.org_role, jsonb, boolean) from public, anon;
grant execute on function public.set_member_access(uuid, uuid, public.org_role, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Convite
-- ---------------------------------------------------------------------------

-- Igual ao de antes, levando os acessos. O que a regra deixou de permitir depois do convite é descartado.
create or replace function public.accept_invite(p_token uuid)
returns public.org_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text := lower(auth.jwt() ->> 'email');
  v_invite public.invites;
  v_member public.org_members;
begin
  if v_user is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_invite
  from public.invites i
  where i.token = p_token
  for update;

  -- Mesma mensagem para "não existe" e "é de outra pessoa": não revela convites alheios.
  if v_invite.id is null or v_invite.email is distinct from v_email then
    raise exception 'Convite inválido.' using errcode = 'no_data_found';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'Convite já usado.' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'Convite expirado.' using errcode = 'check_violation';
  end if;

  insert into public.org_members (org_id, user_id, role, can_create_orgs, access)
  values (v_invite.org_id, v_user, v_invite.role, v_invite.can_create_orgs,
    private.access_diff(v_invite.role, v_invite.access))
  on conflict (org_id, user_id) do nothing
  returning * into v_member;

  if v_member.org_id is null then
    raise exception 'Você já faz parte desta organização.' using errcode = 'unique_violation';
  end if;

  update public.invites
  set accepted_at = now(), accepted_by = v_user
  where id = v_invite.id;

  return v_member;
end;
$$;

-- A tela do convite mostra o que a pessoa vai poder fazer (o retorno muda, então a função é refeita).
drop function public.public_invite(uuid);
create function public.public_invite(p_token uuid)
returns table (state text, org_name text, email text, role public.org_role, has_account boolean, access jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.state,
    case when v.state = 'aberto' then o.name end,
    case when v.state = 'aberto' then i.email end,
    case when v.state = 'aberto' then i.role end,
    case when v.state = 'aberto' then exists (select 1 from auth.users u where lower(u.email) = i.email) end,
    case when v.state = 'aberto' then private.access_diff(i.role, i.access) end
  from public.invites i
  join public.orgs o on o.id = i.org_id
  cross join lateral (
    select case
      when i.accepted_at is not null then 'usado'
      when i.expires_at < now() then 'vencido'
      else 'aberto'
    end as state
  ) v
  where i.token = p_token;
$$;

revoke all on function public.public_invite(uuid) from public;
grant execute on function public.public_invite(uuid) to anon, authenticated;
