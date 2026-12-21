-- Alinhavo · Fase 14.3 · Encerrar o link de aprovação sem apagar (decisão 3 do Paulo, 20/12/2026).
--
-- Regras:
--   * Encerrar guarda a aprovação inteira (imagens, vídeo, resposta): a equipe
--     continua vendo na lista do molde e o aprovado continua contando em
--     Resultados (que lê status e decided_at, intocados).
--   * O link encerrado deixa de valer para quem não tem conta: public_approval
--     devolve só { closed: true, pattern_name } (sem imagens, configuração nem
--     vídeo), decide_approval recusa e approval_video_path devolve null (a Edge
--     Function aprovacao-video responde 404).
--   * Só por close_approval, para quem edita moldes. Sem trava de plano: a
--     organização que caiu para o Grátis ainda precisa conseguir fechar links.
--   * Encerrar de novo não muda nada (fica a primeira data e a primeira pessoa).
--   * Apagar continua (approvals_delete), agora só pelo menu, com confirmação.

alter table public.approvals
  add column closed_at timestamptz,
  add column closed_by uuid references auth.users (id) on delete set null,
  -- closed_by vira nulo quando a conta da pessoa é apagada; o contrário não.
  add constraint approvals_closed_check check (closed_by is null or closed_at is not null);

-- ---------------------------------------------------------------------------
-- Encerrar
-- ---------------------------------------------------------------------------

create function public.close_approval(p_approval_id uuid)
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
  if v_found.id is null or not private.can_edit_patterns(v_found.org_id) then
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

revoke all on function public.close_approval(uuid) from public, anon;
grant execute on function public.close_approval(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Parte pública
-- ---------------------------------------------------------------------------

-- Encerrado (mesmo que também vencido): só o aviso, com o nome do molde.
-- Vencido e não encerrado, ou token errado: null, como antes.
create or replace function public.public_approval(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when a.closed_at is not null then jsonb_build_object('closed', true, 'pattern_name', p.name)
    else jsonb_build_object(
      'closed', false,
      'pattern_name', p.name,
      'version', a.version_number,
      'settings', a.settings,
      'status', a.status,
      'reviewer_name', a.reviewer_name,
      'reviewer_comment', a.reviewer_comment,
      'decided_at', a.decided_at,
      'expires_at', a.expires_at,
      'has_video', a.video_path is not null,
      'images', coalesce((
        select jsonb_agg(
          jsonb_build_object('angle', i.angle, 'mime', i.mime, 'data', encode(i.data, 'base64'))
          order by i.position
        )
        from public.approval_images i where i.approval_id = a.id
      ), '[]'::jsonb)
    )
  end
  from public.approvals a
  join public.patterns p on p.id = a.pattern_id
  where a.token = p_token and (a.closed_at is not null or a.expires_at > now());
$$;

-- Resposta do cliente: link encerrado é recusado com a mensagem própria.
create or replace function public.decide_approval(
  p_token uuid,
  p_status public.approval_status,
  p_name text,
  p_comment text default null
)
returns public.approval_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_found public.approvals;
begin
  if p_status is null or p_status = 'pendente' then
    raise exception 'Escolha aprovar ou pedir ajustes.' using errcode = 'invalid_parameter_value';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'Digite seu nome (até 120 caracteres).' using errcode = 'invalid_parameter_value';
  end if;
  if p_status = 'ajustes' and v_comment is null then
    raise exception 'Conte o que precisa ser ajustado.' using errcode = 'invalid_parameter_value';
  end if;
  if char_length(v_comment) > 2000 then
    raise exception 'O comentário pode ter até 2000 caracteres.' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_found from public.approvals a where a.token = p_token for update;
  if v_found.id is not null and v_found.closed_at is not null then
    raise exception 'Este link foi encerrado pela confecção.' using errcode = 'invalid_parameter_value';
  end if;
  if v_found.id is null or v_found.expires_at <= now() then
    raise exception 'Link de aprovação inválido ou vencido.' using errcode = 'no_data_found';
  end if;
  if v_found.status <> 'pendente' then
    raise exception 'Esta aprovação já foi respondida.' using errcode = 'unique_violation';
  end if;

  update public.approvals
  set status = p_status, reviewer_name = v_name, reviewer_comment = v_comment, decided_at = now()
  where id = v_found.id;
  return p_status;
end;
$$;

-- Caminho do vídeo só de link que vale e não foi encerrado.
create or replace function public.approval_video_path(p_token uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.video_path from public.approvals a where a.token = p_token and a.expires_at > now() and a.closed_at is null
$$;
