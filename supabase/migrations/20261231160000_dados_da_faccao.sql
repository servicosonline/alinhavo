-- Sartelia · Leitura dos dados da facção pelas funções (docs/04-modelo-de-dados.md, "Acessos por pessoa").
--
-- Contato, documento e observações da facção, e o contato copiado na remessa, são lidos por contractor_details e
-- subcontract_lot_contacts, que pedem o acesso Produção. A leitura das duas tabelas passa a ser por coluna.
-- Gravar não muda. Coluna nova nestas tabelas precisa do próprio `grant select (coluna)`.

revoke select on public.contractors from anon, authenticated;
grant select (id, org_id, name, second_quality_pct, active, created_at, updated_at)
  on public.contractors to authenticated;

revoke select on public.product_subcontract_lots from anon, authenticated;
grant select (id, org_id, product_id, number, contractor_id, contractor_name, colorway_name, order_id, sent_on, due_on, returned_on, status,
  rate_cents, second_quality_pct, sent_quantities, returned_first_qty, returned_second_qty, lost_qty, returned_by_size, return_checked_at,
  received_at, received_quantities, received_notes, declared_first_qty, declared_second_qty, declared_lost_qty, declared_by_size,
  declared_notes, declared_at, seam_notes, return_notes, created_at, updated_at)
  on public.product_subcontract_lots to authenticated;
