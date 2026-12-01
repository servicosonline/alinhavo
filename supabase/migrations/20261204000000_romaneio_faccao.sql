-- ---------------------------------------------------------------------------
-- Frente 5 · Romaneio de remessa e retorno de facção (product_subcontract_lots)
-- Registra cada remessa de pacotes de corte enviada à facção externa e o
-- retorno conferido: primeira qualidade (1ª escolha), segunda qualidade
-- (2ª escolha / defeito recuperável), perdas/extravios, valor acordado por peça
-- (em centavos) e observações de auditoria.
--
-- Regras:
--   * Isolamento por organização (org_id) + RLS ativa.
--   * Leitura: qualquer membro da organização (private.is_org_member(org_id)).
--   * Escrita: quem edita produtos no plano Confecção (private.can_edit_products(org_id)).
--   * Remessa e retorno são operacionais (pós-corte), portanto NÃO são bloqueados
--     pelo lacre da peça-piloto.
-- ---------------------------------------------------------------------------

create table public.product_subcontract_lots (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  product_id uuid not null,
  number integer not null check (number >= 1),
  contractor_name text not null check (char_length(btrim(contractor_name)) between 1 and 120),
  contractor_contact text check (contractor_contact is null or char_length(contractor_contact) <= 120),
  colorway_name text check (colorway_name is null or char_length(colorway_name) <= 80),
  sent_on date not null default current_date,
  due_on date,
  returned_on date,
  status text not null default 'enviado'
    check (status in ('enviado', 'parcial', 'concluido', 'cancelado')),
  rate_cents integer not null default 0
    check (rate_cents >= 0 and rate_cents < 100000000),
  sent_quantities jsonb not null default '{}'::jsonb
    check (jsonb_typeof(sent_quantities) = 'object'),
  returned_first_qty integer not null default 0
    check (returned_first_qty >= 0 and returned_first_qty <= 1000000),
  returned_second_qty integer not null default 0
    check (returned_second_qty >= 0 and returned_second_qty <= 1000000),
  lost_qty integer not null default 0
    check (lost_qty >= 0 and lost_qty <= 1000000),
  seam_notes text
    check (seam_notes is null or char_length(seam_notes) <= 600),
  return_notes text
    check (return_notes is null or char_length(return_notes) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, number),
  constraint product_subcontract_lots_product_fk
    foreign key (product_id, org_id) references public.products(id, org_id) on delete cascade
);

create index product_subcontract_lots_product_idx
  on public.product_subcontract_lots (product_id, number desc);

create index product_subcontract_lots_org_idx
  on public.product_subcontract_lots (org_id);

create trigger product_subcontract_lots_updated_at
  before update on public.product_subcontract_lots
  for each row execute function private.set_updated_at();

alter table public.product_subcontract_lots enable row level security;

create policy "Membros veem os romaneios de facção da organização"
  on public.product_subcontract_lots for select to authenticated
  using (private.is_org_member(org_id));

create policy "Quem edita produtos cria romaneios de facção"
  on public.product_subcontract_lots for insert to authenticated
  with check (private.can_edit_products(org_id));

create policy "Quem edita produtos atualiza romaneios de facção"
  on public.product_subcontract_lots for update to authenticated
  using (private.can_edit_products(org_id))
  with check (private.can_edit_products(org_id));

create policy "Quem edita produtos apaga romaneios de facção"
  on public.product_subcontract_lots for delete to authenticated
  using (private.can_edit_products(org_id));
