-- Exclusão de conta pedida pela própria pessoa, com 7 dias para desistir.
--   * Sai a pessoa: login, perfil, foto, avisos e conversas de suporte. O que ela fez numa organização que continua
--     fica com a organização, sem o autor.
--   * Organização em que ela é a única pessoa é apagada junto, com os arquivos.
--   * Única dona com mais gente na equipe, assinatura viva ou equipe da plataforma: não exclui, e diz por quê.
--   * Quem executa é a Edge Function `excluir-contas` (Cron), com a chave de serviço.

-- ---------------------------------------------------------------------------
-- Parte 1 · Apagar a pessoa só tira o autor das linhas que não mudam
-- ---------------------------------------------------------------------------

-- Versões, fichas e riscos recusavam qualquer update, até o "on delete set null" do autor: a conta não saía.
create or replace function private.block_version_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- cross_grain_pieces é coluna gerada: num gatilho "before" ela ainda vem vazia em new.
  if new.created_by is null and old.created_by is not null
     and (to_jsonb(new) - array['created_by', 'cross_grain_pieces']) = (to_jsonb(old) - array['created_by', 'cross_grain_pieces']) then
    return new;
  end if;
  raise exception 'Versões de molde não podem ser alteradas.' using errcode = 'insufficient_privilege';
end;
$$;

-- A OP e o rolo devolviam o autor antigo, que ficaria apontando para uma conta que não existe.
create or replace function private.tg_production_order_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_val jsonb;
  v_total bigint := 0;
  v_name text;
begin
  if tg_op = 'INSERT' then
    -- Um número por vez em cada organização.
    perform pg_advisory_xact_lock(hashtextextended('production_orders:' || new.org_id::text, 0));
    select coalesce(max(number), 0) + 1 into new.number from public.production_orders where org_id = new.org_id;
    new.created_at := now();
    new.created_by := auth.uid();
  else
    new.number := old.number;
    new.product_id := old.product_id;
    new.org_id := old.org_id;
    new.created_at := old.created_at;
    new.created_by := case when new.created_by is null then null else old.created_by end;
  end if;

  for v_key, v_val in select key, value from jsonb_each(new.quantities) loop
    if char_length(btrim(v_key)) not between 1 and 20 or jsonb_typeof(v_val) <> 'number'
       or (v_val::text)::numeric <> trunc((v_val::text)::numeric)
       or (v_val::text)::numeric < 0 or (v_val::text)::numeric > 100000 then
      raise exception 'Cada tamanho da OP precisa de uma quantidade inteira de 0 a 100 000.' using errcode = '22023';
    end if;
    v_total := v_total + (v_val::text)::bigint;
  end loop;
  if v_total < 1 then
    raise exception 'A OP precisa de pelo menos uma peça.' using errcode = '22023';
  end if;

  if new.colorway_id is not null and (tg_op = 'INSERT' or new.colorway_id is distinct from old.colorway_id) then
    select name into v_name from public.product_colorways
      where id = new.colorway_id and org_id = new.org_id and product_id = new.product_id;
    if not found then
      raise exception 'Esta cor não é deste produto.' using errcode = '22023';
    end if;
    new.colorway_name := v_name;
  end if;

  if new.marker_id is not null and (tg_op = 'INSERT' or new.marker_id is distinct from old.marker_id) then
    if not exists (select 1 from public.markers
                   where id = new.marker_id and org_id = new.org_id and product_id = new.product_id) then
      raise exception 'Este risco não é deste produto.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.tg_fabric_roll_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.meters := new.initial_meters;
    new.created_at := now();
    new.created_by := auth.uid();
    return new;
  end if;
  new.org_id := old.org_id;
  new.fabric_id := old.fabric_id;
  new.created_at := old.created_at;
  new.created_by := case when new.created_by is null then null else old.created_by end;
  -- A baixa (confirm_roll_usage) passa por aqui com a marca da transação.
  if new.meters is distinct from old.meters
     and coalesce(current_setting('alinhavo.roll_usage', true), '') <> 'on' then
    if exists (select 1 from public.fabric_roll_reservations where roll_id = old.id and confirmed_at is null) then
      raise exception 'Este rolo está reservado numa OP: confirme os metros usados ou solte a reserva antes de corrigir os metros.'
        using errcode = '22023';
    end if;
    if new.meters > new.initial_meters then
      new.initial_meters := new.meters;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Parte 2 · O pedido
-- ---------------------------------------------------------------------------

create table public.account_deletions (
  -- Sem ligação com auth.users: o registro de que a exclusão foi feita continua depois dela.
  user_id uuid primary key,
  status text not null default 'pendente' check (status in ('pendente', 'parada', 'feita')),
  requested_at timestamptz not null default now(),
  run_at timestamptz not null,
  -- As organizações que a tela disse que sairiam junto. Outra que passe a ser só dela na espera não sai sem ela saber.
  orgs uuid[] not null,
  -- Por que parou (private.account_deletion_block ou 'mudou') ou o código do último erro. Nunca dado pessoal.
  reason text,
  finished_at timestamptz
);
create index account_deletions_due on public.account_deletions (run_at) where status = 'pendente';
alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;
select private.ai_guard('public.account_deletions', false);

-- Pastas do Storage a esvaziar depois que a conta ou a organização saiu do banco.
create table public.storage_purges (
  bucket text not null,
  folder uuid not null,
  created_at timestamptz not null default now(),
  primary key (bucket, folder)
);
alter table public.storage_purges enable row level security;
revoke all on public.storage_purges from anon, authenticated;
select private.ai_guard('public.storage_purges', false);

-- As organizações que saem junto: só ela na equipe.
create function private.account_solo_orgs(p_user uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.org_id from public.org_members m
  where m.user_id = p_user
    and not exists (select 1 from public.org_members o where o.org_id = m.org_id and o.user_id <> p_user)
$$;

-- O que impede a exclusão agora; null = nada.
create function private.account_deletion_block(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.platform_admins a where a.user_id = p_user) then 'plataforma'
    when exists (
      select 1 from public.org_members m
      where m.user_id = p_user and m.role = 'owner'
        and exists (select 1 from public.org_members o where o.org_id = m.org_id and o.user_id <> p_user)
        and not exists (select 1 from public.org_members o where o.org_id = m.org_id and o.user_id <> p_user and o.role = 'owner')
    ) then 'equipe'
    when exists (
      select 1 from public.org_subscriptions s
      where s.org_id in (select private.account_solo_orgs(p_user)) and private.provider_alive(s.provider_status)
    ) then 'assinatura'
  end
$$;
revoke all on function private.account_solo_orgs(uuid) from public, anon, authenticated;
revoke all on function private.account_deletion_block(uuid) from public, anon, authenticated;

-- O que a tela mostra antes e depois do pedido.
create function public.my_account_deletion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', (select d.status from public.account_deletions d where d.user_id = auth.uid()),
    'run_at', (select d.run_at from public.account_deletions d where d.user_id = auth.uid()),
    'block', private.account_deletion_block(auth.uid()),
    'orgs_deleted', coalesce((
      select jsonb_agg(o.name order by o.name) from public.orgs o where o.id in (select private.account_solo_orgs(auth.uid()))
    ), '[]'::jsonb),
    'orgs_kept', coalesce((
      select jsonb_agg(o.name order by o.name) from public.orgs o
      join public.org_members m on m.org_id = o.id and m.user_id = auth.uid()
      where o.id not in (select private.account_solo_orgs(auth.uid()))
    ), '[]'::jsonb)
  )
  where auth.uid() is not null
$$;

create function public.request_account_deletion(p_email text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_run timestamptz := now() + interval '7 days';
begin
  if v_user is null then
    raise exception 'Entre na sua conta para pedir a exclusão.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from auth.users u where u.id = v_user and lower(u.email) = lower(btrim(coalesce(p_email, '')))
  ) then
    raise exception 'O e-mail digitado não é o desta conta.' using errcode = '22023';
  end if;
  case private.account_deletion_block(v_user)
    when 'plataforma' then
      raise exception 'Esta conta cuida da plataforma: tire o acesso de superadmin antes de excluir.' using errcode = '22023';
    when 'equipe' then
      raise exception 'Você é a única pessoa dona de uma organização com mais gente. Passe a posse para alguém ou tire as pessoas da equipe antes.' using errcode = '22023';
    when 'assinatura' then
      raise exception 'Uma organização sua tem assinatura ativa. Cancele e espere o fim do período pago antes de excluir a conta.' using errcode = '22023';
    else null;
  end case;
  -- Pedir de novo não adianta nem atrasa um pedido que já está correndo.
  insert into public.account_deletions as d (user_id, run_at, orgs)
  values (v_user, v_run, array(select private.account_solo_orgs(v_user)))
  on conflict (user_id) do update
    set status = 'pendente', reason = null, requested_at = now(), run_at = excluded.run_at, orgs = excluded.orgs
    where d.status = 'parada'
  returning d.run_at into v_run;
  if v_run is null then
    return (select d.run_at from public.account_deletions d where d.user_id = v_user);
  end if;
  perform private.notify_user(v_user, 'Exclusão da conta marcada',
    'A sua conta será excluída em ' || to_char(v_run at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '. Se não foi você, ou se mudou de ideia, desista em Minha conta e troque a senha.',
    '/painel/conta');
  return v_run;
end;
$$;

create function public.cancel_account_deletion()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.account_deletions where user_id = auth.uid() and status <> 'feita'
$$;

revoke all on function public.my_account_deletion() from public, anon;
revoke all on function public.request_account_deletion(text) from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.my_account_deletion() to authenticated;
grant execute on function public.request_account_deletion(text) to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- Parte 3 · A execução (só a chave de serviço)
-- ---------------------------------------------------------------------------

-- Uma conta inteira, ou nada. Devolve o motivo se parou.
create function private.delete_account(p_user uuid, p_orgs uuid[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_block text;
  v_email text;
  v_orgs uuid[];
begin
  -- Ninguém entra na equipe nem assina no meio: as organizações ficam presas até o fim.
  perform 1 from public.orgs o where o.id in (select m.org_id from public.org_members m where m.user_id = p_user) order by o.id for update;
  perform 1 from public.org_subscriptions s where s.org_id in (select m.org_id from public.org_members m where m.user_id = p_user) order by s.org_id for update;
  v_block := private.account_deletion_block(p_user);
  if v_block is not null then
    return v_block;
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = p_user for update;
  v_orgs := array(select private.account_solo_orgs(p_user));
  if not v_orgs <@ p_orgs then
    return 'mudou';
  end if;

  insert into public.storage_purges (bucket, folder)
  select b.bucket, o.id from unnest(v_orgs) as o (id)
  cross join unnest(array['org-capas', 'aprovacoes', 'catalogo', 'produtos', 'provas', 'provas-virtuais', 'provas-virtuais-video']) as b (bucket)
  union all
  select 'avatars', p_user
  on conflict do nothing;

  -- As organizações primeiro: a última pessoa dona não sai de uma organização que ainda existe.
  -- Os produtos antes dos moldes: riscos, fichas e a piloto lacrada recusam perder o molde e só saem com o produto.
  delete from public.products where org_id = any (v_orgs);
  delete from public.orgs where id = any (v_orgs);
  -- O que guarda a pessoa sem chave estrangeira.
  delete from public.invites where lower(email) = v_email;
  delete from public.notifications where audience = 'pessoa' and audience_value = p_user::text;
  delete from auth.users where id = p_user;
  return null;
end;
$$;
revoke all on function private.delete_account(uuid, uuid[]) from public, anon, authenticated;

-- Os pedidos vencidos. Um que falha não segura os outros, e tenta de novo em uma hora.
create function public.run_account_deletions(p_limit integer default 10)
returns table (done integer, held integer, failed integer)
language plpgsql
security definer
set search_path = ''
-- A API do Supabase corta em poucos segundos, e um corte desfaz tudo sem deixar o motivo.
set statement_timeout = '50s'
as $$
declare
  d record;
  v_block text;
begin
  done := 0; held := 0; failed := 0;
  for d in
    select a.user_id, a.reason, a.orgs from public.account_deletions a
    where a.status = 'pendente' and a.run_at <= now()
    order by a.run_at limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update skip locked
  loop
    begin
      v_block := private.delete_account(d.user_id, d.orgs);
      if v_block is null then
        update public.account_deletions set status = 'feita', reason = null, finished_at = now() where user_id = d.user_id;
        done := done + 1;
      else
        update public.account_deletions set status = 'parada', reason = v_block where user_id = d.user_id;
        perform private.notify_user(d.user_id, 'A exclusão da conta parou',
          'Algo mudou desde o pedido. Veja em Minha conta o que falta e peça de novo.', '/painel/conta');
        held := held + 1;
      end if;
    exception when others then
      update public.account_deletions set reason = 'erro:' || sqlstate, run_at = now() + interval '1 hour' where user_id = d.user_id;
      if d.reason is null then
        perform private.notify_user(a.user_id, 'Uma exclusão de conta falhou',
          'Conta ' || d.user_id || ', erro ' || sqlstate || '. Tenta de novo a cada hora.', '/painel/admin')
        from public.platform_admins a where a.role = 'dono';
      end if;
      failed := failed + 1;
    end;
  end loop;
  return next;
end;
$$;

-- Os próximos arquivos a apagar. Quem apaga é a API do Storage: apagar a linha aqui deixaria o arquivo.
create function public.storage_purge_files(p_limit integer default 500)
returns table (bucket text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name from public.storage_purges p
  join storage.objects o on o.bucket_id = p.bucket and o.name like p.folder::text || '/%'
  order by p.created_at, o.bucket_id, o.name
  limit greatest(1, least(coalesce(p_limit, 500), 1000))
$$;

-- Tira da fila as pastas que já ficaram vazias; devolve quantas faltam.
create function public.finish_storage_purges()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.storage_purges p
  where not exists (select 1 from storage.objects o where o.bucket_id = p.bucket and o.name like p.folder::text || '/%');
  return (select count(*)::integer from public.storage_purges);
end;
$$;

revoke all on function public.run_account_deletions(integer) from public, anon, authenticated;
revoke all on function public.storage_purge_files(integer) from public, anon, authenticated;
revoke all on function public.finish_storage_purges() from public, anon, authenticated;
grant execute on function public.run_account_deletions(integer) to service_role;
grant execute on function public.storage_purge_files(integer) to service_role;
grant execute on function public.finish_storage_purges() to service_role;
