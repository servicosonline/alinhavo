-- Sartelia · Conector de IA: as remessas que estão com as facções, para a pessoa cobrar. docs/24-plano-conector-ia.md.
--
-- contractors, product_subcontract_lots e contractor_payments continuam fechadas ao login de IA. Aqui entra uma porta
-- só da IA, com o que a cobrança precisa:
--   * ai_contractor_lots confere o conector, a organização, o papel e o plano, como ai_piece_cost_inputs. Não pede
--     outro acesso: a tela de Facções mostra as remessas a todo membro.
--   * Nunca devolve contato, CPF ou CNPJ, observações, o link da facção, valor por peça, a % da 2ª escolha nem
--     pagamentos.
--   * Só lê. Nada aqui grava nem envia.
--   * A lista da permissão ganha a versão 3, então quem já ligou uma IA autoriza de novo.

/*
 * Todas as facções (para saber se o nome existe) e as remessas ainda abertas. O que a facção informou (received_* e
 * declared_*) vem separado do que a confecção conferiu (returned_*, lost_qty); quem faz a conta é o app, com a das telas.
 * Um jsonb só, e não uma tabela: a API corta tabelas em 1000 linhas sem avisar.
 */
create function public.ai_contractor_lots(p_org_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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

  return jsonb_build_object(
    'contractors', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'active', c.active) order by c.name, c.id), '[]'::jsonb)
      from public.contractors c where c.org_id = p_org_id
    ),
    'lots', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'contractor_id', l.contractor_id,
        'number', l.number,
        'product_name', p.name,
        'product_reference', p.reference,
        'order_number', o.number,
        'colorway_name', l.colorway_name,
        'status', l.status,
        'sent_on', l.sent_on,
        'due_on', l.due_on,
        'sent_quantities', l.sent_quantities,
        'received_quantities', l.received_quantities,
        'returned_first_qty', l.returned_first_qty,
        'returned_second_qty', l.returned_second_qty,
        'lost_qty', l.lost_qty,
        'returned_by_size', l.returned_by_size,
        'declared_first_qty', l.declared_first_qty,
        'declared_second_qty', l.declared_second_qty,
        'declared_lost_qty', l.declared_lost_qty,
        'declared_by_size', l.declared_by_size,
        'declared_at', l.declared_at,
        'return_checked_at', l.return_checked_at
      ) order by l.sent_on, l.id), '[]'::jsonb)
      from public.product_subcontract_lots l
      join public.products p on p.id = l.product_id and p.org_id = l.org_id
      left join public.production_orders o on o.id = l.order_id and o.org_id = l.org_id
      where l.org_id = p_org_id and l.contractor_id is not null and l.status in ('enviado', 'parcial')
    )
  );
end;
$$;
revoke all on function public.ai_contractor_lots(uuid) from public, anon;
grant execute on function public.ai_contractor_lots(uuid) to authenticated;

create or replace function private.ai_functions()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['org_plan_status', 'ai_tool_start', 'ai_piece_cost_inputs', 'ai_contractor_lots'] $$;

-- O que a tela de permissão mostra a partir de agora. As linhas das versões 1 e 2 ficam como foram aceitas.
insert into private.ai_permissions (version, can_see, cannot) values (
  3,
  array[
    'Ordens de produção, produtos, moldes, riscos, provas das peças, lacre e exceções, variantes de cor, tecidos em estoque, aviamentos, coleções e prazos, só o que você já vê na Sartelia',
    'O nome das facções e as remessas com elas: produto, OP, cor, peças enviadas, recebidas, devolvidas e extraviadas, datas e o que a facção informou pelo link',
    'Preços e custos dos produtos, se você tem o acesso "Ver valores": preço do tecido e dos aviamentos, costura, lavanderia, custo-minuto, teto de custo e preço-alvo',
    'Os dados do seu login: nome, e-mail, telefone e foto, se houver'
  ],
  array[
    'Criar, mudar ou apagar qualquer coisa: simular um custo não grava nada',
    'Enviar mensagens pela Sartelia: ela só dá os dados, e quem confere e envia é você',
    'Ver a sua senha, os contatos e documentos das facções, o valor das remessas, os pagamentos a elas ou a cobrança da assinatura'
  ]
);
