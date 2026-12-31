-- Sartelia · Valores em reais pelas funções (docs/04-modelo-de-dados.md, "Leitura por coluna").
--
-- Os valores são lidos pelas funções `*_values` e `tech_pack_*`, que conferem o acesso "Ver valores" a cada pedido.
-- A leitura destas tabelas passa a ser por coluna. Gravar não muda (os gatilhos `*_values_write` continuam conferindo).
-- Coluna nova nestas tabelas precisa do próprio `grant select (coluna)`; se levar valor em reais, sai por uma função.

do $$
declare
  -- Colunas que saem só pelas funções. As outras são contadas agora, no catálogo.
  v_closed constant jsonb := '{
    "fabrics": ["price_cents", "price_per_kg_cents"],
    "product_trims": ["unit_price_cents"],
    "products": ["sewing_cents", "laundry_cents", "target_price_cents", "cost_ceiling_cents"],
    "collections": ["cost_ceiling_cents"],
    "orgs": ["minute_cost_cents"],
    "roi_settings": ["price_per_meter_cents", "hour_rate_cents", "goal_monthly_cents"],
    "tech_packs": ["data"]
  }';
  v_table text;
  v_names text[];
  v_open text;
begin
  for v_table, v_names in
    select t.key, array(select jsonb_array_elements_text(t.value)) from jsonb_each(v_closed) t
  loop
    if (select count(*) from pg_catalog.pg_attribute a
         where a.attrelid = format('public.%I', v_table)::regclass and a.attnum > 0 and not a.attisdropped
           and a.attname = any (v_names)) <> cardinality(v_names) then
      raise exception 'Coluna que não existe na lista de %', v_table;
    end if;
    select string_agg(format('%I', a.attname), ', ' order by a.attnum) into strict v_open
      from pg_catalog.pg_attribute a
     where a.attrelid = format('public.%I', v_table)::regclass and a.attnum > 0 and not a.attisdropped
       and a.attname <> all (v_names);
    execute format('revoke select on public.%I from anon, authenticated', v_table);
    execute format('grant select (%s) on public.%I to authenticated', v_open, v_table);
  end loop;

  -- As remessas já são lidas por coluna.
  revoke select (rate_cents) on public.product_subcontract_lots from anon, authenticated;

  -- Se alguma permissão vier de outro lugar, a migração para aqui e nada muda.
  if exists (
    select 1
      from (select t.key as tab, c.col from jsonb_each(v_closed) t, jsonb_array_elements_text(t.value) c(col)
            union all select 'product_subcontract_lots', 'rate_cents') x,
           unnest(array['anon', 'authenticated']) r(papel)
     where has_column_privilege(r.papel, format('public.%I', x.tab), x.col, 'select')
  ) then
    raise exception 'A leitura por coluna não ficou como o esperado.';
  end if;
end;
$$;
