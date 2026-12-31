-- Registro de acesso ao painel (art. 15 do Marco Civil da Internet): conta, IP, data e hora, por 6 meses.
-- Ninguém lê pelo app, nem o superadmin: só pelo SQL Editor, para atender ordem judicial.

create table public.access_log (
  id bigint generated always as identity primary key,
  -- Sem ligação com auth.users: o prazo vale também depois que a conta é excluída.
  user_id uuid not null,
  ip inet not null,
  accessed_at timestamptz not null default now()
);
create index access_log_user on public.access_log (user_id, accessed_at desc);
create index access_log_when on public.access_log (accessed_at);
alter table public.access_log enable row level security;
revoke all on public.access_log from anon, authenticated;
select private.ai_guard('public.access_log', false);

/*
 * Chamada pelo proxy do app, que conhece o IP da pessoa (o banco só vê o do servidor). Uma linha por conta e IP a
 * cada hora, no máximo 30 por conta por hora, e apaga o que passou de 6 meses.
 */
create function public.log_access(p_ip inet)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or p_ip is null then
    raise exception 'Sem acesso para registrar.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.access_log where accessed_at < now() - interval '6 months';
  if exists (select 1 from public.access_log a where a.user_id = v_user and a.ip = p_ip and a.accessed_at > now() - interval '1 hour')
     or (select count(*) from public.access_log a where a.user_id = v_user and a.accessed_at > now() - interval '1 hour') >= 30 then
    return;
  end if;
  insert into public.access_log (user_id, ip) values (v_user, p_ip);
end;
$$;
revoke all on function public.log_access(inet) from public, anon;
grant execute on function public.log_access(inet) to authenticated;
