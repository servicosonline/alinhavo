-- ===========================================================================
-- Fase 14.7 · O produto vai para Produção com a OP (decisão 4 do docs/17)
--
-- Criar a OP de um produto que ainda não está em Produção passa o produto para
-- Produção na mesma transação. É o mesmo `update` de `set_product_status`, então
-- valem os gatilhos de sempre: trava da piloto, tempo de produção, atividade.
--
-- O motivo da piloto (`alinhavo.motivo_sem_piloto`) ainda vale durante o
-- update: o motivo dado na OP serve também para o status, e cada ação fica com
-- a sua linha em `process_overrides` (`op_sem_piloto` e `producao_sem_piloto`).
-- Produto já em Produção não muda. Quem cria OP também edita produtos (mesmos
-- papéis, plano Confecção nos dois), e a RLS continua valendo: a função roda
-- com a permissão de quem chama.
-- ===========================================================================

create or replace function public.create_production_order(
  p_org_id uuid,
  p_product_id uuid,
  p_quantities jsonb,
  p_colorway_id uuid default null,
  p_marker_id uuid default null,
  p_due_on date default null,
  p_notes text default null,
  p_reason text default null
)
returns public.production_orders
language plpgsql
set search_path = ''
as $$
declare
  v_order public.production_orders;
begin
  perform set_config('alinhavo.motivo_sem_piloto', coalesce(p_reason, ''), true);
  insert into public.production_orders (org_id, product_id, colorway_id, marker_id, quantities, due_on, notes)
  values (p_org_id, p_product_id, p_colorway_id, p_marker_id, p_quantities, p_due_on, p_notes)
  returning * into v_order;
  update public.products set status = 'producao'
   where id = v_order.product_id and org_id = v_order.org_id and status <> 'producao';
  perform set_config('alinhavo.motivo_sem_piloto', '', true);
  return v_order;
end;
$$;
