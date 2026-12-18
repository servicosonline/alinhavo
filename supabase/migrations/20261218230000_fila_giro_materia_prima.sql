-- Alinhavo · Fila de encaixes: o pedido guarda o giro e a matéria-prima.
--
-- A tela deixava pôr na fila um encaixe com 90° na contrafita ou de outra
-- matéria-prima (forro, contraste, entretela, todas), mas `nest_jobs` só tinha
-- `one_way`: o risco saía com o tecido principal e sem 90°, sem avisar.
--
-- `one_way` fica (quem já lê a tabela continua lendo) e acompanha `rotation_mode`.

alter table public.nest_jobs
  add column rotation_mode text not null default 'two_way' check (rotation_mode in ('two_way', 'one_way', 'cross_grain')),
  add column fabric_role text not null default 'principal' check (fabric_role in ('principal', 'forro', 'contraste', 'entretela', 'all'));

-- Pedidos de antes: só se sabe o sentido do tecido.
update public.nest_jobs set rotation_mode = 'one_way' where one_way;

alter table public.nest_jobs add constraint nest_jobs_one_way_ok check (one_way = (rotation_mode = 'one_way'));

-- Assinatura nova (com padrão nos dois parâmetros: a chamada antiga continua valendo).
drop function public.enqueue_nest_job(uuid, integer, jsonb, numeric, boolean);

create function public.enqueue_nest_job(
  p_product_id uuid,
  p_width_mm integer,
  p_demand jsonb,
  p_gap_mm numeric,
  p_one_way boolean,
  p_rotation_mode text default null,
  p_fabric_role text default 'principal'
)
returns public.nest_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_version integer;
  v_mode text := coalesce(p_rotation_mode, case when p_one_way then 'one_way' else 'two_way' end);
  v_role text := coalesce(p_fabric_role, 'principal');
  v_job public.nest_jobs;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_product from public.products p where p.id = p_product_id;
  if v_product.id is null or not private.can_nest(v_product.org_id) then
    raise exception 'Produto não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if v_product.pattern_id is null then
    raise exception 'Ligue um molde ao produto antes de encaixar.' using errcode = 'invalid_parameter_value';
  end if;
  select pt.current_version into v_version from public.patterns pt where pt.id = v_product.pattern_id;
  if coalesce(v_version, 0) < 1 then
    raise exception 'O molde ligado ainda não tem versão salva.' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(p_demand) is distinct from 'object' or p_demand = '{}'::jsonb or exists (
    select 1 from jsonb_each(p_demand) e
    where jsonb_typeof(e.value) <> 'number' or (e.value)::numeric <> trunc((e.value)::numeric)
      or (e.value)::numeric < 1 or (e.value)::numeric > 200 or char_length(e.key) not between 1 and 20
  ) then
    raise exception 'Demanda inválida: de 1 a 200 peças por tamanho.' using errcode = 'invalid_parameter_value';
  end if;
  if v_mode not in ('two_way', 'one_way', 'cross_grain') then
    raise exception 'Giro das peças inválido.' using errcode = 'invalid_parameter_value';
  end if;
  if v_role not in ('principal', 'forro', 'contraste', 'entretela', 'all') then
    raise exception 'Matéria-prima inválida.' using errcode = 'invalid_parameter_value';
  end if;
  if (select count(*) from public.nest_jobs j where j.org_id = v_product.org_id and j.status in ('fila', 'rodando')) >= private.nest_queue_limit() then
    raise exception 'A fila de encaixes está cheia (até 50 pedidos esperando).' using errcode = 'program_limit_exceeded';
  end if;

  insert into public.nest_jobs (org_id, product_id, pattern_id, pattern_version, width_mm, gap_mm, one_way, rotation_mode, fabric_role, demand, created_by)
  values (v_product.org_id, v_product.id, v_product.pattern_id, v_version, p_width_mm, coalesce(p_gap_mm, 0), v_mode = 'one_way', v_mode, v_role, p_demand, auth.uid())
  returning * into v_job;
  return v_job;
end;
$$;

revoke all on function public.enqueue_nest_job(uuid, integer, jsonb, numeric, boolean, text, text) from public, anon;
grant execute on function public.enqueue_nest_job(uuid, integer, jsonb, numeric, boolean, text, text) to authenticated;
