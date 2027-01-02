-- Sartelia · Conector de IA: simular o custo da peça ("e se o tecido for a R$ 32?"). docs/24-plano-conector-ia.md.
--
-- As funções `*_values` e `tech_pack_*` continuam fechadas ao login de IA: elas devolvem a organização inteira, os
-- valores das remessas e os de Resultados. Aqui entra uma porta só da IA, que devolve os valores de um produto.
--   * ai_piece_cost_inputs confere, nesta ordem, o conector, a organização e o plano, e o acesso "Ver valores",
--     antes de olhar o produto: a recusa é a mesma com ou sem preço cadastrado.
--   * Só lê. Nada aqui grava.
--   * A lista da permissão ganha a versão 2, então quem já ligou uma IA autoriza de novo.

/*
 * O que a conta do custo da peça usa em reais. O tecido, a coleção e os aviamentos saem da linha do produto, nunca
 * de um id do pedido. Sem p_product_id, só confere o acesso e devolve null.
 *
 * Chave presente com null = não cadastrado. Da última ficha, só o consumo (metros), sem valor nenhum.
 */
create function public.ai_piece_cost_inputs(p_org_id uuid, p_product_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if private.app_login() or not private.ai_connector() then
    raise exception 'Este acesso só vale pelo conector de IA.' using errcode = '42501';
  end if;
  -- As mesmas portas de ai_tool_start. A mesma resposta para tudo: não diz se a organização existe.
  if not exists (
    select 1 from public.org_members m join public.orgs o on o.id = m.org_id
    where m.org_id = p_org_id and m.user_id = auth.uid() and m.role <> 'leitura' and o.ai_connector_enabled
  ) or not private.plan_allows(p_org_id, 'producao') then
    raise exception 'O conector de IA não está disponível para você nesta organização.' using errcode = '22023';
  end if;
  if not private.has_access(p_org_id, 'valores') then
    raise exception 'Esta consulta usa preços e custos, e o seu acesso não inclui "Ver valores". Fale com o dono da organização.' using errcode = '22023';
  end if;
  if p_product_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'fabric_id', p.fabric_id,
    'fabric_price_cents', f.price_cents,
    'sewing_cents', p.sewing_cents,
    'laundry_cents', p.laundry_cents,
    'target_price_cents', p.target_price_cents,
    'product_ceiling_cents', p.cost_ceiling_cents,
    'collection_ceiling_cents', c.cost_ceiling_cents,
    -- É da organização, não do produto: só sai quando a conta precisa dele (costura sem valor informado).
    'minute_cost_cents', case when p.sewing_cents is null then o.minute_cost_cents end,
    'trims', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'unit_price_cents', t.unit_price_cents) order by t.id), '[]'::jsonb)
      from public.product_trims t where t.org_id = p.org_id and t.product_id = p.id
    ),
    'last_pack', (
      select jsonb_build_object(
        'number', k.number,
        'size', k.data #>> '{pattern,baseSize}',
        'meters', k.data #> array['consumption', 'bySize', k.data #>> '{pattern,baseSize}', 'meters']
      )
      from public.tech_packs k where k.org_id = p.org_id and k.product_id = p.id
      order by k.number desc limit 1
    )
  ) into v_data
  from public.products p
  join public.orgs o on o.id = p.org_id
  left join public.fabrics f on f.id = p.fabric_id and f.org_id = p.org_id
  left join public.collections c on c.id = p.collection_id and c.org_id = p.org_id
  where p.org_id = p_org_id and p.id = p_product_id;
  if v_data is null then
    raise exception 'Produto não encontrado.' using errcode = '22023';
  end if;
  return v_data;
end;
$$;
revoke all on function public.ai_piece_cost_inputs(uuid, uuid) from public, anon;
grant execute on function public.ai_piece_cost_inputs(uuid, uuid) to authenticated;

create or replace function private.ai_functions()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['org_plan_status', 'ai_tool_start', 'ai_piece_cost_inputs'] $$;

-- O que a tela de permissão mostra a partir de agora. A linha da versão 1 fica como foi aceita.
insert into private.ai_permissions (version, can_see, cannot) values (
  2,
  array[
    'Ordens de produção, produtos, moldes, riscos, provas das peças, lacre e exceções, variantes de cor, tecidos em estoque, aviamentos, coleções e prazos, só o que você já vê na Sartelia',
    'Preços e custos dos produtos, se você tem o acesso "Ver valores": preço do tecido e dos aviamentos, costura, lavanderia, custo-minuto, teto de custo e preço-alvo',
    'Os dados do seu login: nome, e-mail, telefone e foto, se houver'
  ],
  array[
    'Criar, mudar ou apagar qualquer coisa: simular um custo não grava nada',
    'Ver a sua senha, os contatos e documentos das facções ou a cobrança da assinatura'
  ]
);
