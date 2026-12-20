-- Fase 13.13: o motivo da falha da IA fica no registro.
--
--   * ai_generations.error_reason: quem falhou e por quê, num formato fechado, um por provedor, separados por
--     espaço: "claude:cortado openai:credito:429" (provedor:motivo[:status HTTP]). Nunca a mensagem do provedor.
--     Fica também na geração que deu certo pela reserva: é o motivo de o Claude ter falhado.
--   * finish_ai_generation ganha p_error_reason (opcional). A versão de 5 argumentos sai: com as duas, a chamada
--     por nome ficaria ambígua.
--   * platform_ai_failures(n): as últimas falhas para o superadmin, com as que nunca terminaram (reservada há
--     mais de 10 min: a função foi interrompida antes de encerrar).

alter table public.ai_generations
  add column error_reason text
    check (char_length(error_reason) <= 120 and error_reason ~ '^(claude|openai):[a-z_]+(:[0-9]{3})?( (claude|openai):[a-z_]+(:[0-9]{3})?)*$');

drop function public.finish_ai_generation(uuid, boolean, text, integer, integer);

create function public.finish_ai_generation(
  p_id uuid,
  p_ok boolean,
  p_model text default null,
  p_input_tokens integer default null,
  p_output_tokens integer default null,
  p_error_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  update public.ai_generations g
  set status = case when p_ok then 'pronta'::public.ai_generation_status else 'erro'::public.ai_generation_status end,
      model = left(p_model, 80),
      input_tokens = greatest(0, p_input_tokens),
      output_tokens = greatest(0, p_output_tokens),
      error_reason = p_error_reason,
      finished_at = now()
  where g.id = p_id and g.created_by = auth.uid() and g.status = 'reservada';
  if not found then
    raise exception 'Geração não encontrada ou já encerrada.' using errcode = 'invalid_parameter_value';
  end if;
end;
$$;

revoke all on function public.finish_ai_generation(uuid, boolean, text, integer, integer, text) from public, anon;
grant execute on function public.finish_ai_generation(uuid, boolean, text, integer, integer, text) to authenticated;

create function public.platform_ai_failures(p_limit integer default 30)
returns table (
  id uuid, org_id uuid, org_name text, kind text, from_collection boolean, status public.ai_generation_status,
  model text, error_reason text, output_tokens integer, created_at timestamptz, finished_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform();
  return query
  select g.id, g.org_id, o.name, g.kind, g.product_id is null, g.status, g.model, g.error_reason, g.output_tokens, g.created_at, g.finished_at
  from public.ai_generations g
  join public.orgs o on o.id = g.org_id
  where g.status = 'erro'
    or g.error_reason is not null
    or (g.status = 'reservada' and g.created_at < now() - interval '10 minutes')
  order by g.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 200);
end;
$$;

revoke all on function public.platform_ai_failures(integer) from public, anon;
grant execute on function public.platform_ai_failures(integer) to authenticated;
