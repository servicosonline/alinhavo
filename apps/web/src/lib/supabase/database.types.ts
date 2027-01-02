/**
 * Tipos do banco, no formato do `supabase gen types typescript`.
 *
 * PROVISÓRIO: escrito à mão a partir de supabase/migrations/ enquanto não há
 * projeto Supabase para gerar. Assim que houver, substitua por:
 *   npx supabase gen types typescript --project-id <id> > apps/web/src/lib/supabase/database.types.ts
 * Até lá, toda migração nova precisa atualizar este arquivo.
 */
import type { InvoiceCustomer, InvoiceFilter } from "../billing/invoices";

import type { AccessDiff } from "../member-access";

export type OrgRole = "owner" | "admin" | "modelista" | "estilista" | "leitura";

/** O custo-minuto: `org_values`. */
type OrgRow = {
  id: string;
  name: string;
  plan: string;
  /** Capa (bucket público org-capas, caminho <org_id>/...). */
  thumbnail_path: string | null;
  /** O dono ligou o conector de IA (só por set_ai_connector). */
  ai_connector_enabled: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type DocumentType = "cpf" | "cnpj";
export type SubscriptionStatus = "trial" | "ativa" | "vencida" | "cancelada" | "cortesia";

type ProfileRow = {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  document_type: DocumentType | null;
  document: string | null;
  avatar_path: string | null;
  welcome_seen_at: string | null;
  onboarding_closed_at: string | null;
  created_at: string;
  updated_at: string;
};

type ProfileWrite = {
  first_name?: string | null;
  last_name?: string | null;
  document_type?: DocumentType | null;
  document?: string | null;
  avatar_path?: string | null;
  welcome_seen_at?: string | null;
  onboarding_closed_at?: string | null;
};

type OrgSubscriptionRow = {
  org_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  /** Assentos cheios. */
  seats: number;
  stylist_seats: number;
  billing: "mensal" | "anual" | null;
  currency: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  // As colunas do provedor (provider_*, past_due_since, seat_sync_*) existem no banco, mas o app não pode ler.
  created_at: string;
  updated_at: string;
};

type ActivityLogRow = {
  id: number;
  org_id: string;
  user_id: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  meta: Record<string, unknown>;
  created_at: string;
};

export type TrackingShow = { status?: boolean; prazos?: boolean; cronograma?: boolean; imagens?: boolean; molde?: boolean };

type TrackingLinkRow = {
  id: string;
  org_id: string;
  kind: "produto" | "colecao";
  product_id: string | null;
  collection_id: string | null;
  token: string;
  show: TrackingShow;
  expires_at: string | null;
  revoked_at: string | null;
  last_opened_at: string | null;
  open_count: number;
  created_by: string | null;
  created_at: string;
};

/** O preço por metro, a hora e a meta: `roi_values`; gravar, `save_roi_settings`. */
type RoiSettingsRow = {
  org_id: string;
  pilots_per_month: number;
  fabric_per_pilot_mm: number;
  hours_per_pilot: number;
  monthly_fabric_mm: number;
  efficiency_pct: number | null;
  created_at: string;
  updated_at: string;
};

type RoiSettingsWrite = Partial<Omit<RoiSettingsRow, "org_id" | "created_at" | "updated_at">> & {
  price_per_meter_cents?: number;
  hour_rate_cents?: number;
  goal_monthly_cents?: number | null;
};

type RoiMonthRow = { org_id: string; month: string; pilots_cut: number; updated_at: string };

type OrgMemberRow = {
  org_id: string;
  user_id: string;
  role: OrgRole;
  /** Pode criar organizações próprias (vem do convite; dono e admin mudam). */
  can_create_orgs: boolean;
  /** Acessos que fogem do padrão do papel (`lib/member-access.ts`); só `set_member_access` escreve. */
  access: AccessDiff;
  created_at: string;
  updated_at: string;
};

type InviteRow = {
  id: string;
  org_id: string;
  email: string;
  role: OrgRole;
  token: string;
  created_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  /** A pessoa convidada pode criar organizações próprias. */
  can_create_orgs: boolean;
  /** Acessos que fogem do padrão do papel (`lib/member-access.ts`). */
  access: AccessDiff;
  created_at: string;
  updated_at: string;
};

/** Uma cobrança paga na lista de notas fiscais (platform_invoices). */
export type PlatformInvoiceRow = {
  id: string;
  org_id: string | null;
  org_name: string | null;
  receipt_number: string | null;
  amount_cents: number;
  currency: string;
  reason: string | null;
  livemode: boolean;
  paid_at: string;
  customer: InvoiceCustomer | null;
  nf_series: string | null;
  nf_number: string | null;
  nf_issued_on: string | null;
  skip_reason: string | null;
  resolved_at: string | null;
};

/** Desconto da indicação: percentual (0–100) ou valor fixo em centavos. */
export type DiscountKind = "percentual" | "fixo";
export type ReferralStatus = "cadastrado" | "pagou" | "recusada";
export type ReferralCreditRow = {
  id: string;
  side: "quem_indicou" | "indicado";
  kind: DiscountKind;
  value: number;
  months: number;
  months_used: number;
  /** Mensalidades numa fatura ainda não paga. */
  months_open: number;
  status: "pendente" | "aplicado" | "cancelado";
  livemode: boolean;
  /** Paga alguma organização agora? */
  paying: boolean;
  created_at: string;
  /** Teto por mensalidade do dia em que nasceu; null só no de teste. */
  cap_cents: number | null;
  /** Ainda não pode ser usado: na espera, ou a pessoa indicada está com pagamento atrasado. */
  waiting: boolean;
  release_at: string | null;
};
export type ReferralSettingsRow = {
  id: boolean;
  enabled: boolean;
  referrer_kind: DiscountKind;
  referrer_value: number;
  referrer_months: number;
  referred_kind: DiscountKind;
  referred_value: number;
  referred_months: number;
  month_cap_cents: number;
  year_limit: number;
  updated_by: string | null;
  updated_at: string;
};

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type PatternOrigin = "editor" | "prova" | "scan" | "importacao";

type Timestamps = { created_at: string; updated_at: string };
type ClientRow = { id: string; org_id: string; name: string } & Timestamps;
type SizeChartRow = { id: string; org_id: string; client_id: string | null; name: string; template: string | null } & Timestamps;
type SizeRow = {
  id: string;
  org_id: string;
  size_chart_id: string;
  label: string;
  position: number;
  is_base: boolean;
} & Timestamps;
type MeasurementRow = { id: string; org_id: string; size_id: string; name: string; value_mm: number; estimated: boolean } & Timestamps;
type PatternRow = {
  id: string;
  org_id: string;
  name: string;
  size_chart_id: string | null;
  current_version: number;
  created_by: string | null;
  archived_at: string | null;
  /** Fase 12.10: o bloco regular deste molde (só no bloco plus). */
  block_of: string | null;
  /** Fase 12.10: "regular" ou "plus" depois de separar em dois blocos. */
  block_label: "regular" | "plus" | null;
  /** Fase 12.13: base da biblioteca (aparece no "Começar de"). */
  is_base: boolean;
} & Timestamps;
type PatternVersionRow = {
  id: string;
  org_id: string;
  pattern_id: string;
  number: number;
  /** PatternDocument de @alinhavo/geometry; valide com validatePattern antes de usar. */
  document: Json;
  origin: PatternOrigin;
  message: string | null;
  created_by: string | null;
  created_at: string;
};

type ApprovalStatus = "pendente" | "aprovado" | "ajustes";
type ApprovalAngle = "atual" | "frente" | "costas" | "lado";
type ApprovalRow = {
  id: string;
  org_id: string;
  pattern_id: string;
  version_number: number;
  token: string;
  /** Como a Prova estava (tamanho, tecido, pose). */
  settings: Json;
  expires_at: string;
  status: ApprovalStatus;
  reviewer_name: string | null;
  reviewer_comment: string | null;
  decided_at: string | null;
  created_by: string | null;
  created_at: string;
  /** Vídeo 360° no Storage (bucket aprovacoes), ligado por attach_approval_video. */
  video_path: string | null;
  /** Link encerrado pela confecção (close_approval, Fase 14.3); a aprovação fica. */
  closed_at: string | null;
  closed_by: string | null;
};
type ApprovalImageRow = {
  id: string;
  org_id: string;
  approval_id: string;
  position: number;
  angle: ApprovalAngle;
  mime: "image/jpeg" | "image/png";
  /** bytea: o PostgREST devolve como texto hexadecimal ("\x..."). */
  data: string;
};
/** O que public_approval devolve (null se o token não vale); encerrado só diz que foi encerrado. */
export type PublicApproval = PublicApprovalOpen | PublicApprovalClosed;
export type PublicApprovalClosed = { closed: true; pattern_name: string };
export type PublicApprovalOpen = {
  closed: false;
  pattern_name: string;
  version: number;
  settings: Json;
  status: ApprovalStatus;
  reviewer_name: string | null;
  reviewer_comment: string | null;
  decided_at: string | null;
  expires_at: string;
  /** Há vídeo 360°: o endereço vem da Edge Function aprovacao-video. */
  has_video: boolean;
  images: { angle: ApprovalAngle; mime: "image/jpeg" | "image/png"; data: string }[];
};

export type ProductStatus = "ideia" | "modelagem" | "prova" | "aprovado" | "producao";
export type ProductMixTier = "basico" | "elaborado" | "fashion";
export type ProductSourcingMode = "propria" | "private_label";
export type SketchBoardDecision = "pendente" | "aprovado" | "descartado";
/** Entrada do produto num estágio (só o banco escreve). */
type ProductStatusEventRow = { id: number; org_id: string; product_id: string; status: ProductStatus; entered_at: string; backfilled: boolean };
/** Tempo por estágio (production_stage_times): `stage` é um ProductStatus ou "total". Segundos. */
export type StageTimeRow = {
  stage: string;
  done_count: number;
  done_avg_seconds: number | null;
  done_median_seconds: number | null;
  current_count: number;
  current_avg_seconds: number | null;
};
/** O teto de custo: `collection_values`. */
type CollectionRow = {
  id: string;
  org_id: string;
  name: string;
  season: string | null;
  starts_on: string | null;
  launch_on: string | null;
  archived_at: string | null;
  mix_basic_pct: number | null;
  mix_elaborate_pct: number | null;
  mix_fashion_pct: number | null;
  moodboard_notes: string | null;
  color_palette: Json;
  fabric_palette_ids: string[];
} & Timestamps;
/** Costura, lavanderia, preço-alvo e teto: `product_values`. */
type ProductRow = {
  id: string;
  org_id: string;
  collection_id: string | null;
  reference: string | null;
  name: string;
  status: ProductStatus;
  size_chart_id: string | null;
  pattern_id: string | null;
  fabric_id: string | null;
  /** Texto de venda (loja, catálogo); até 2000 caracteres. */
  sales_description: string | null;
  /** Texto técnico (entra na ficha); até 4000 caracteres. */
  technical_description: string | null;
  /** Data de entrega do produto (AAAA-MM-DD). */
  due_on: string | null;
  /** Foto enviada pela equipe, bucket privado `produtos` (`<org>/<produto>/<nome>`). */
  photo_path: string | null;
  /** Perda operacional/corte sobre o tecido (0 a 50%). */
  waste_pct: number | null;
  /** Piloto lacrada em (só seal_product preenche e unseal_product limpa); com valor, a ficha fica travada. */
  sealed_at: string | null;
  /** Categoria na pirâmide de mix da coleção (basico | elaborado | fashion). */
  mix_tier: ProductMixTier | null;
  /** Produto original do qual este modelo é uma reedição (carryover). */
  reissued_from_product_id: string | null;
  /** Consumo linear de tecido medido no corte da peça-piloto (metros por peça). */
  pilot_consumption_m: number | null;
  /** Fase 12.11: medidas tiradas na piloto ({ size, washed, values em mm }); leia com readPilotMeasurements. */
  pilot_measurements: Json | null;
  /** Origem de produção na banca de croquis (propria = insourcing | private_label = outsourcing). */
  sourcing_mode: ProductSourcingMode;
  /** Decisão na banca de croquis (pendente | aprovado | descartado). */
  sketch_board_decision: SketchBoardDecision;
  /** Briefing de estampa, superfície ou bordado para o fornecedor. */
  surface_briefing: string | null;
  /** Briefing de lavanderia e beneficiamento para o fornecedor. */
  laundry_briefing: string | null;
  /** Sequência operacional de costura estruturada (etapas com operação, máquina, tempo padrão e margem). */
  operational_sequence: Json;
} & Timestamps;
type ApiKeyRow = {
  id: string;
  org_id: string;
  name: string;
  /** Começo do segredo (alv_ + 8), para reconhecer a chave. O hash não é legível. */
  prefix: string;
  created_by: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};
/** Endpoint de webhook (sem o segredo, que não é legível pelo app). */
type WebhookEndpointRow = {
  id: string;
  org_id: string;
  url: string;
  events: string[];
  active: boolean;
  created_by: string | null;
  created_at: string;
};
export type WebhookStatus = "pendente" | "enviando" | "entregue" | "falhou";
/** Entrega de webhook (sem o corpo, que não é legível pelo app). */
type WebhookDeliveryRow = {
  id: string;
  org_id: string;
  endpoint_id: string;
  event: string;
  status: WebhookStatus;
  attempts: number;
  next_attempt_at: string;
  last_status_code: number | null;
  last_error: string | null;
  created_at: string;
  delivered_at: string | null;
};
export type AiGenerationStatus = "reservada" | "pronta" | "erro";
export type AiGenerationKind = "textos_produto" | "foto_catalogo";
/** Foto de catálogo por IA; o id é o da geração (ai_generations). Arquivo no bucket `catalogo`. */
type CatalogPhotoRow = {
  id: string;
  org_id: string;
  product_id: string;
  path: string;
  settings: Json;
  model: string | null;
  created_by: string | null;
  created_at: string;
};
type AiGenerationRow = {
  id: string;
  org_id: string;
  product_id: string | null;
  kind: AiGenerationKind;
  status: AiGenerationStatus;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** Quem falhou e por quê: "claude:cortado openai:credito:429" (lib/ai/failure.ts). */
  error_reason: string | null;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
};
type MilestoneRow = {
  id: string;
  org_id: string;
  collection_id: string;
  title: string;
  /** AAAA-MM-DD */
  due_on: string;
  assignee: string | null;
  done_at: string | null;
  position: number;
} & Timestamps;

/** Presets da Prova (os mesmos de packages/cloth/src/fabrics.ts; a trava do banco lista os mesmos). */
export type FabricPreset =
  | "malha"
  | "planoLeve"
  | "jeans"
  | "tricoline"
  | "viscose"
  | "linho"
  | "crepe"
  | "chiffon"
  | "sarja"
  | "jeansElastano"
  | "ribana"
  | "moletom";
/** Propriedades do tecido na Prova (todas opcionais). */
type FabricProvaColumns = {
  stretch_pct: number | null;
  drape: number | null;
  thickness_mm: number | null;
  /** Foto do tecido, data URL até 200 000 caracteres. */
  texture: string | null;
  /** Largura real que a foto mostra, em cm. */
  texture_cm: number | null;
  /** Teste da régua (as cinco juntas ou nenhuma): tira para fora da mesa e queda da ponta, mm. */
  ruler_overhang_mm: number | null;
  ruler_drop_warp_mm: number | null;
  ruler_drop_weft_mm: number | null;
  /** AAAA-MM-DD */
  ruler_measured_on: string | null;
  /** Comprimento de flexão calculado, mm: vale na Prova no lugar de `drape`. */
  bending_length_mm: number | null;
};
/** O tecido no Encaixe (Fase 12.17), mm. */
type FabricEncaixeColumns = {
  /** Repetição da listra ou do xadrez no fio (comprimento). */
  rapport_warp_mm: number | null;
  /** Repetição na trama (largura). */
  rapport_weft_mm: number | null;
  /** Ourela de cada lado, fora da largura útil. */
  selvage_mm: number | null;
  /** Malha em tubo; width_mm continua a do tecido aberto. */
  tubular: boolean;
};
/** Os preços: `fabric_values`. */
type FabricRow = {
  id: string;
  org_id: string;
  name: string;
  composition: string | null;
  width_mm: number | null;
  weight_gsm: number | null;
  /** encolhimento no urdume/comprimento (%) */
  shrinkage_warp_pct: number | null;
  /** encolhimento na trama/largura (%) */
  shrinkage_weft_pct: number | null;
  preset: FabricPreset | null;
} & FabricProvaColumns &
  FabricEncaixeColumns &
  Timestamps;
export type TrimUnit = "un" | "par" | "m" | "cm";
/** Uma remessa aberta para o conector de IA: sem valor, contato nem observação. `declared_*` e `received_*` são da facção. */
export type AiContractorLot = {
  contractor_id: string;
  /** O número do romaneio, que se repete entre produtos. */
  number: number;
  product_name: string;
  product_reference: string | null;
  order_number: number | null;
  colorway_name: string | null;
  status: SubcontractLotStatus;
  sent_on: string;
  due_on: string | null;
  sent_quantities: Json;
  received_quantities: Json | null;
  returned_first_qty: number;
  returned_second_qty: number;
  lost_qty: number;
  returned_by_size: Json | null;
  declared_first_qty: number | null;
  declared_second_qty: number | null;
  declared_lost_qty: number | null;
  declared_by_size: Json | null;
  declared_at: string | null;
  return_checked_at: string | null;
};
/** O que `ai_contractor_lots` devolve: todas as facções e só as remessas abertas. */
export type AiContractorLots = { contractors: { id: string; name: string; active: boolean }[]; lots: AiContractorLot[] };
/** O que `ai_piece_cost_inputs` devolve: null = não cadastrado. */
export type AiPieceCostInputs = {
  fabric_id: string | null;
  fabric_price_cents: number | null;
  sewing_cents: number | null;
  laundry_cents: number | null;
  target_price_cents: number | null;
  product_ceiling_cents: number | null;
  collection_ceiling_cents: number | null;
  /** Só vem quando a costura não tem valor informado. */
  minute_cost_cents: number | null;
  trims: { id: string; unit_price_cents: number | null }[];
  /** Da última ficha, só o consumo. */
  last_pack: { number: number; size: string | null; meters: number | null } | null;
};
/** O preço: `trim_values`. */
type ProductTrimRow = {
  id: string;
  org_id: string;
  product_id: string;
  name: string;
  quantity: number;
  unit: TrimUnit;
  position: number;
} & Timestamps;
export type HomologationStatus = "pendente" | "aprovado" | "reprovado" | "dispensado";
export type ProductColorwayRow = {
  id: string;
  org_id: string;
  product_id: string;
  name: string;
  color_hex: string | null;
  main_fabric: string | null;
  lining: string | null;
  zipper: string | null;
  bias_tape: string | null;
  thread: string | null;
  care_warnings: string | null;
  quantities: Json;
  lab_dip_status: HomologationStatus;
  strike_off_status: HomologationStatus;
  homologation_notes: string | null;
  position: number;
  created_at: string;
};

export type SubcontractLotStatus = "enviado" | "parcial" | "concluido" | "cancelado";

/** Romaneio. O valor por peça: `subcontract_lot_values`; o contato: `subcontract_lot_contacts`. */
export type ProductSubcontractLotRow = {
  id: string;
  org_id: string;
  product_id: string;
  number: number;
  contractor_name: string;
  colorway_name: string | null;
  sent_on: string;
  due_on: string | null;
  returned_on: string | null;
  status: SubcontractLotStatus;
  /** Objeto JSON `{ "P": 20, "M": 40 }` com peças enviadas por tamanho. */
  sent_quantities: Json;
  returned_first_qty: number;
  returned_second_qty: number;
  lost_qty: number;
  seam_notes: string | null;
  return_notes: string | null;
  /** Facção cadastrada (Fase 11.7); o banco liga pelo nome quando vem vazio. */
  contractor_id: string | null;
  /** % da 2ª escolha combinada na remessa (copiada da facção). */
  second_quality_pct: number;
  /** OP de onde a remessa saiu (Fase 11.8). */
  order_id: string | null;
  /** O que a facção informou pelo link (Fase 11.9): declarado até a confecção conferir. */
  received_at: string | null;
  received_quantities: Json | null;
  received_notes: string | null;
  /** Totais declarados até agora (o mesmo sentido de returned_*). */
  declared_first_qty: number | null;
  declared_second_qty: number | null;
  declared_lost_qty: number | null;
  declared_notes: string | null;
  declared_at: string | null;
  /** Retorno por tamanho `{ "M": { first, second, lost } }` (Fase 13.8): o declarado e o conferido; null = só os totais. */
  declared_by_size: Json | null;
  returned_by_size: Json | null;
  /** Última conferência da confecção (gatilho). */
  return_checked_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Link da facção (Fase 11.9): um ativo por facção; o token é o segredo. */
export type ContractorLinkRow = {
  id: string;
  org_id: string;
  contractor_id: string;
  token: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_opened_at: string | null;
  open_count: number;
  created_by: string | null;
  created_at: string;
};

/** Etapa da OP (Fase 11.8). */
export type ProductionStage = "corte" | "costura" | "faccao" | "lavanderia" | "acabamento" | "pronto" | "cancelada";

/** Ordem de Produção (Fase 11.8): o número é do banco, por organização. */
export type ProductionOrderRow = {
  id: string;
  org_id: string;
  number: number;
  product_id: string;
  colorway_id: string | null;
  colorway_name: string | null;
  /** Objeto JSON `{ "P": 10, "M": 20 }`: peças a produzir por tamanho. */
  quantities: Json;
  due_on: string | null;
  stage: ProductionStage;
  marker_id: string | null;
  notes: string | null;
  /** Lavanderia (Fase 13.9): nome, saída (o banco preenche ao entrar na etapa) e retorno previsto. */
  laundry_name: string | null;
  laundry_sent_on: string | null;
  laundry_due_on: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Entrada numa etapa da OP, gravada só pelo banco. */
export type ProductionOrderEventRow = {
  id: number;
  org_id: string;
  order_id: string;
  stage: ProductionStage;
  entered_at: string;
  changed_by: string | null;
};

/** Rolo de tecido em estoque (Fase 11.11). A situação sai das reservas e dos metros (`rollStatus`). */
export type FabricRollRow = {
  id: string;
  org_id: string;
  fabric_id: string;
  /** Partida (lote de tingimento). */
  lot_code: string;
  /** Largura útil real do rolo, em mm. */
  width_mm: number;
  initial_meters: number;
  /** Metros que restam. */
  meters: number;
  color: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Rolo reservado numa OP (Fase 11.11); a baixa só por `confirm_roll_usage`. */
export type FabricRollReservationRow = {
  id: string;
  org_id: string;
  roll_id: string;
  order_id: string | null;
  order_number: number;
  used_m: number | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  reserved_by: string | null;
  created_at: string;
};

/** Facção cadastrada (Fase 11.7). Contato, documento e observações: `contractor_details`. */
export type ContractorRow = {
  id: string;
  org_id: string;
  name: string;
  second_quality_pct: number;
  active: boolean;
  created_at: string;
  updated_at: string;
};

/** Pagamento registrado a uma facção (Fase 11.7): só dono e admin leem. */
export type ContractorPaymentRow = {
  id: string;
  org_id: string;
  contractor_id: string;
  paid_on: string;
  amount_cents: number;
  lot_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};
/** Os dados da ficha (TechPackData de @alinhavo/export/tech-pack, formato 1): `tech_pack_data`. */
type TechPackRow = {
  id: string;
  org_id: string;
  product_id: string;
  number: number;
  pattern_id: string | null;
  pattern_version: number | null;
  created_by: string | null;
  created_at: string;
};

export type FittingResult = "aprovada" | "ajustar" | "descartar";
/** Rodada de prova de caimento (1 a 3 por produto). Notas curtas por critério, até 300 caracteres. */
export type ProductFittingRow = {
  id: string;
  org_id: string;
  product_id: string;
  number: number;
  fitted_on: string;
  fitted_by: string | null;
  size: string | null;
  grain_note: string | null;
  hang_note: string | null;
  line_note: string | null;
  balance_note: string | null;
  ease_note: string | null;
  donning_note: string | null;
  note: string | null;
  result: FittingResult;
  /** Caminhos no bucket privado `provas` (`<org>/<produto>/<rodada>/<nome>`), até 6. */
  photos: string[];
  /** O molde e a versão provados; null no produto sem molde e nas provas anteriores à migração `prova_guarda_versao`. */
  pattern_id: string | null;
  pattern_version: number | null;
  /** A piloto já tinha sido lavada? null = não se aplica ou não informado. */
  pilot_washed: boolean | null;
} & Timestamps;
/** Ajustes da prova (Fase 21.1): as listas estão em `lib/fitting-requests.ts`. */
export type FittingItemRegion =
  | "cintura" | "quadril" | "gancho" | "coxa" | "joelho" | "boca" | "barra" | "lateral" | "busto"
  | "ombro" | "decote" | "cava" | "manga" | "punho" | "outro";
export type FittingItemSide = "ambos" | "frente" | "costas";
export type FittingItemAction = "soltar" | "apertar" | "alongar" | "encurtar" | "subir" | "descer" | "outro";
/** Do que é o valor: total na volta, total daquela parte ou quanto a borda anda. */
export type FittingItemMeasure = "volta" | "parte" | "borda";
export type FittingItemStatus = "aberto" | "feito" | "nao_feito" | "cancelado" | "encerrado_no_lacre";
export type FittingCheckResult = "resolveu" | "ainda_nao";
/** Um ajuste novo, como as funções recebem. */
export type FittingItemInput = {
  region: FittingItemRegion;
  side: FittingItemSide;
  action: FittingItemAction;
  /** Ausente = "não sei quanto". */
  mm?: number;
  note?: string;
  /** Uma das fotos da prova e, nela, o ponto (0 a 1, da esquerda e do alto). */
  photo?: string;
  x?: number;
  y?: number;
  /** O ajuste que "Ainda não" resolveu e que este repete. */
  previous?: string;
};
export type FittingItemCheck = { item: string; result: FittingCheckResult };
/** Um ajuste da Prova 3D, na ordem em que foi feito; `mm` positivo = para fora. */
export type FittingAdjustment = {
  edges: { piece: string; segment: number }[];
  mm: number;
  /** Só um trecho da borda (fração do comprimento). */
  at?: { piece: string; segment: number; at: number }[];
  place?: string;
  /** O valor é o da peça lavada. */
  washed?: { warpPct: number; weftPct: number; fabricId?: string; appliedAt: string };
};
/** O envio: uma prova no corpo (o mesmo id dela, com ajustes) ou um pedido pela Prova 3D. */
export type FittingRequestRow = {
  id: string;
  org_id: string;
  product_id: string;
  origin: "prova" | "prova_3d";
  fitting_id: string | null;
  pattern_id: string | null;
  pattern_version: number | null;
  size: string | null;
  /** A piloto já tinha sido lavada? null = não se aplica ou não informado. */
  pilot_washed: boolean | null;
  note: string | null;
  /** Só na Prova 3D: `FittingAdjustment[]`; a posição casa com a do item. */
  adjustments: Json | null;
  created_by: string | null;
  created_at: string;
};
export type FittingItemRow = {
  id: string;
  org_id: string;
  request_id: string;
  product_id: string;
  position: number;
  /** Vazios na Prova 3D, onde `label` diz as bordas. */
  region: FittingItemRegion | null;
  side: FittingItemSide | null;
  label: string | null;
  action: FittingItemAction;
  mm: number | null;
  measure: FittingItemMeasure | null;
  note: string | null;
  photo: string | null;
  photo_x: number | null;
  photo_y: number | null;
  previous_item_id: string | null;
  status: FittingItemStatus;
  closed_by: string | null;
  closed_at: string | null;
  resolved_pattern_id: string | null;
  resolved_version: number | null;
  decline_reason: string | null;
  seal_revision: number | null;
  check_result: FittingCheckResult | null;
  checked_by: string | null;
  checked_at: string | null;
  created_at: string;
};
/**
 * Prova virtual (Fase 10.3): rodada feita na Prova 3D, no diário do produto. Não conta no limite de
 * 3 provas físicas e não serve para lacrar. `number` e `fitted_by` vêm do banco; não muda depois de gravada.
 */
export type ProductVirtualFittingRow = {
  id: string;
  org_id: string;
  product_id: string;
  number: number;
  pattern_id: string;
  pattern_version: number;
  size: string | null;
  /** Corpo, pose, tecido… da Prova (`VirtualFittingSetup`, lido por `readVirtualSetup`). */
  setup: Json;
  grain_note: string | null;
  hang_note: string | null;
  line_note: string | null;
  balance_note: string | null;
  ease_note: string | null;
  donning_note: string | null;
  note: string | null;
  /** Caminhos no bucket privado `provas-virtuais` (`<org>/<produto>/<nome>.jpg|png`), de 1 a 4. */
  photos: string[];
  /** Vídeo 360° no bucket privado `provas-virtuais-video` (`<org>/<produto>/<rodada>/video.mp4|webm`), ligado por attach_virtual_fitting_video (Fase 10.5). */
  video_path: string | null;
  fitted_by: string | null;
  created_at: string;
};
export type SealAction = "lacre" | "destrave";
/** Histórico imutável do lacre da piloto. */
export type ProductSealRow = {
  id: string;
  org_id: string;
  product_id: string;
  revision: number;
  action: SealAction;
  reason: string | null;
  /** A ficha do lacre: entra depois dele, por attach_seal_tech_pack (Fase 13.3). */
  tech_pack_id: string | null;
  /** Versão do molde no lacre (Fase 13.3; vazia nos lacres de antes e no destrave). */
  pattern_version: number | null;
  created_by: string | null;
  created_at: string;
};

/** Registro único de exceções (Fase 13.3): quem seguiu mesmo assim, por que e quando. */
export type ProcessOverrideKind = "lacre_fora_tolerancia" | "op_sem_piloto" | "producao_sem_piloto" | "rolo_estreito";
export type ProcessOverrideRow = {
  id: string;
  org_id: string;
  kind: ProcessOverrideKind;
  product_id: string;
  order_id: string | null;
  reason: string;
  /** No lacre: { revisao, tamanho, lavada, medidas } (readSealOverride); sem a piloto: { numero?, falta } (readPilotOverride); no rolo estreito: { numero, partida, rolo_mm, risco, risco_mm, metros } (readNarrowRollOverride). */
  details: Json;
  created_by: string | null;
  created_at: string;
};

type MarkerRow = {
  id: string;
  org_id: string;
  product_id: string;
  number: number;
  pattern_id: string | null;
  pattern_version: number;
  fabric_id: string | null;
  width_mm: number;
  /** Largura que as peças ocupam no tecido aberto (Fase 13.5); nula nos riscos antigos (vale a nominal). */
  used_width_mm: number | null;
  /** Peças a 90° ou 270° no layout (Fase 14.8; coluna gerada, nunca escrita pelo app). */
  cross_grain_pieces: number;
  /** Tamanho → peças prontas. */
  demand: Json;
  length_mm: number;
  efficiency: number;
  /** MarkerLayout de @alinhavo/nesting (formato 1). */
  layout: Json;
  created_by: string | null;
  created_at: string;
  /** Fase 12.10: o outro bloco cujas peças entraram no risco, e a versão dele. */
  block_pattern_id: string | null;
  block_version: number | null;
};

export type NestJobStatus = "fila" | "rodando" | "pronto" | "erro";

export type NestJobRotationMode = "two_way" | "one_way" | "cross_grain";
export type NestJobFabricRole = "principal" | "forro" | "contraste" | "entretela" | "all";

export type NestJobRow = {
  id: string;
  org_id: string;
  product_id: string;
  pattern_id: string | null;
  pattern_version: number;
  width_mm: number;
  gap_mm: number;
  /** Igual a `rotation_mode = 'one_way'`. */
  one_way: boolean;
  rotation_mode: NestJobRotationMode;
  fabric_role: NestJobFabricRole;
  /** Tamanho → peças prontas. */
  demand: Json;
  status: NestJobStatus;
  /** 0 a 1. */
  progress: number;
  attempts: number;
  claimed_by: string | null;
  claimed_at: string | null;
  lease_until: string | null;
  marker_id: string | null;
  error: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

/** Manequim salvo na Prova (medidas em mm e condições; formato lido por lib/prova/saved-bodies.ts). */
export type BodyPresetRow = {
  id: string;
  org_id: string;
  name: string;
  measurements: Json;
  conditions: Json;
  /** Fase 12.15: medidas que eram estimativa ao salvar. */
  estimated: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CommentRow = {
  id: string;
  org_id: string;
  product_id: string;
  author: string | null;
  body: string;
  pattern_version: number | null;
  created_at: string;
};

/** Chave estrangeira simples (col → ref.id). */
type Fk<Name extends string, Col extends string, Ref extends string> = {
  foreignKeyName: Name;
  columns: [Col];
  isOneToOne: false;
  referencedRelation: Ref;
  referencedColumns: ["id"];
};

/** Chave composta que carrega org_id ((col, org_id) → ref(id, org_id)). */
type OrgFk<Name extends string, Col extends string, Ref extends string> = {
  foreignKeyName: Name;
  columns: [Col, "org_id"];
  isOneToOne: false;
  referencedRelation: Ref;
  referencedColumns: ["id", "org_id"];
};

/** Um artigo do blog (Fase 22.1). */
type BlogPostRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  author: string;
  reviewed_by: string | null;
  cover_path: string | null;
  cover_caption: string | null;
  file_path: string | null;
  file_name: string | null;
  published: boolean;
  search_allowed: boolean;
  ai_allowed: boolean;
  created_at: string;
  published_at: string | null;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      orgs: {
        Row: OrgRow;
        Insert: never;
        Update: { name?: string; thumbnail_path?: string | null; minute_cost_cents?: number | null };
        Relationships: [];
      };
      org_members: {
        Row: OrgMemberRow;
        Insert: never;
        Update: { role?: OrgRole; can_create_orgs?: boolean };
        Relationships: [
          {
            foreignKeyName: "org_members_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "orgs";
            referencedColumns: ["id"];
          },
        ];
      };
      invites: {
        Row: InviteRow;
        Insert: { org_id: string; email: string; role: OrgRole; created_by?: string; expires_at?: string; can_create_orgs?: boolean; access?: AccessDiff };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "invites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "orgs";
            referencedColumns: ["id"];
          },
        ];
      };
      clients: {
        Row: ClientRow;
        Insert: { org_id: string; name: string };
        Update: { name?: string };
        Relationships: [Fk<"clients_org_id_fkey", "org_id", "orgs">];
      };
      size_charts: {
        Row: SizeChartRow;
        Insert: { org_id: string; name: string; client_id?: string | null; template?: string | null };
        Update: { name?: string; client_id?: string | null };
        Relationships: [
          Fk<"size_charts_org_id_fkey", "org_id", "orgs">,
          OrgFk<"size_charts_client_id_org_id_fkey", "client_id", "clients">,
        ];
      };
      sizes: {
        Row: SizeRow;
        Insert: { org_id: string; size_chart_id: string; label: string; position: number; is_base?: boolean };
        Update: { label?: string; position?: number; is_base?: boolean };
        Relationships: [OrgFk<"sizes_size_chart_id_org_id_fkey", "size_chart_id", "size_charts">];
      };
      measurements: {
        Row: MeasurementRow;
        Insert: { org_id: string; size_id: string; name: string; value_mm: number; estimated?: boolean };
        Update: { value_mm?: number; estimated?: boolean };
        Relationships: [OrgFk<"measurements_size_id_org_id_fkey", "size_id", "sizes">];
      };
      patterns: {
        Row: PatternRow;
        Insert: { org_id: string; name: string; size_chart_id?: string | null };
        Update: { name?: string; size_chart_id?: string | null; archived_at?: string | null; is_base?: boolean };
        Relationships: [
          Fk<"patterns_org_id_fkey", "org_id", "orgs">,
          OrgFk<"patterns_size_chart_id_org_id_fkey", "size_chart_id", "size_charts">,
        ];
      };
      pattern_versions: {
        Row: PatternVersionRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"pattern_versions_pattern_id_org_id_fkey", "pattern_id", "patterns">];
      };
      collections: {
        Row: CollectionRow;
        Insert: {
          org_id: string;
          name: string;
          season?: string | null;
          starts_on?: string | null;
          launch_on?: string | null;
          mix_basic_pct?: number | null;
          mix_elaborate_pct?: number | null;
          mix_fashion_pct?: number | null;
          cost_ceiling_cents?: number | null;
          moodboard_notes?: string | null;
          color_palette?: Json;
          fabric_palette_ids?: string[];
        };
        Update: {
          name?: string;
          season?: string | null;
          starts_on?: string | null;
          launch_on?: string | null;
          archived_at?: string | null;
          mix_basic_pct?: number | null;
          mix_elaborate_pct?: number | null;
          mix_fashion_pct?: number | null;
          cost_ceiling_cents?: number | null;
          moodboard_notes?: string | null;
          color_palette?: Json;
          fabric_palette_ids?: string[];
        };
        Relationships: [Fk<"collections_org_id_fkey", "org_id", "orgs">];
      };
      product_status_events: {
        Row: ProductStatusEventRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"product_status_events_product_id_org_id_fkey", "product_id", "products">];
      };
      products: {
        Row: ProductRow;
        Insert: {
          org_id: string;
          name: string;
          collection_id?: string | null;
          reference?: string | null;
          status?: ProductStatus;
          size_chart_id?: string | null;
          pattern_id?: string | null;
          fabric_id?: string | null;
          due_on?: string | null;
          sewing_cents?: number | null;
          laundry_cents?: number | null;
          waste_pct?: number | null;
          mix_tier?: ProductMixTier | null;
          target_price_cents?: number | null;
          cost_ceiling_cents?: number | null;
          reissued_from_product_id?: string | null;
          pilot_consumption_m?: number | null;
          pilot_measurements?: Json | null;
          sourcing_mode?: ProductSourcingMode;
          sketch_board_decision?: SketchBoardDecision;
          surface_briefing?: string | null;
          laundry_briefing?: string | null;
          operational_sequence?: Json;
        };
        Update: {
          due_on?: string | null;
          photo_path?: string | null;
          collection_id?: string | null;
          reference?: string | null;
          name?: string;
          status?: ProductStatus;
          size_chart_id?: string | null;
          pattern_id?: string | null;
          fabric_id?: string | null;
          sales_description?: string | null;
          technical_description?: string | null;
          sewing_cents?: number | null;
          laundry_cents?: number | null;
          waste_pct?: number | null;
          mix_tier?: ProductMixTier | null;
          target_price_cents?: number | null;
          cost_ceiling_cents?: number | null;
          reissued_from_product_id?: string | null;
          pilot_consumption_m?: number | null;
          pilot_measurements?: Json | null;
          sourcing_mode?: ProductSourcingMode;
          sketch_board_decision?: SketchBoardDecision;
          surface_briefing?: string | null;
          laundry_briefing?: string | null;
          operational_sequence?: Json;
        };
        Relationships: [
          Fk<"products_org_id_fkey", "org_id", "orgs">,
          OrgFk<"products_fabric_id_org_id_fkey", "fabric_id", "fabrics">,
          OrgFk<"products_collection_id_org_id_fkey", "collection_id", "collections">,
          OrgFk<"products_size_chart_id_org_id_fkey", "size_chart_id", "size_charts">,
          OrgFk<"products_pattern_id_org_id_fkey", "pattern_id", "patterns">,
        ];
      };
      api_keys: {
        Row: ApiKeyRow;
        Insert: never;
        Update: never;
        Relationships: [Fk<"api_keys_org_id_fkey", "org_id", "orgs">];
      };
      webhook_endpoints: {
        Row: WebhookEndpointRow;
        Insert: never;
        Update: never;
        Relationships: [Fk<"webhook_endpoints_org_id_fkey", "org_id", "orgs">];
      };
      webhook_deliveries: {
        Row: WebhookDeliveryRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"webhook_deliveries_endpoint_id_org_id_fkey", "endpoint_id", "webhook_endpoints">];
      };
      ai_generations: {
        Row: AiGenerationRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"ai_generations_product_id_org_id_fkey", "product_id", "products">];
      };
      catalog_photos: {
        Row: CatalogPhotoRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"catalog_photos_product_id_org_id_fkey", "product_id", "products">];
      };
      profiles: {
        Row: ProfileRow;
        Insert: ProfileWrite & { user_id?: string };
        Update: ProfileWrite;
        Relationships: [];
      };
      org_subscriptions: {
        Row: OrgSubscriptionRow;
        Insert: never;
        Update: never;
        Relationships: [Fk<"org_subscriptions_org_id_fkey", "org_id", "orgs">];
      };
      org_billing_details: {
        Row: {
          org_id: string;
          country: string;
          legal_name: string;
          document_type: "cpf" | "cnpj";
          document: string;
          postal_code: string;
          street: string;
          number: string;
          complement: string | null;
          district: string;
          city: string;
          state: string;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [Fk<"org_billing_details_org_id_fkey", "org_id", "orgs">];
      };
      activity_log: {
        Row: ActivityLogRow;
        Insert: never;
        Update: never;
        Relationships: [Fk<"activity_log_org_id_fkey", "org_id", "orgs">];
      };
      support_threads: {
        Row: {
          id: string;
          org_id: string | null;
          user_id: string;
          subject: string;
          status: "aberta" | "respondida" | "fechada";
          last_message_at: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      support_messages: {
        Row: { id: string; thread_id: string; org_id: string | null; author: string | null; from_admin: boolean; body: string; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          title: string;
          body: string;
          link: string | null;
          audience: string;
          audience_value: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      referral_settings: {
        Row: ReferralSettingsRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      legal_acceptances: {
        Row: { user_id: string; email: string; version: string; accepted_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      referral_codes: {
        Row: { user_id: string; code: string; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      referrals: {
        Row: { id: string; referrer_id: string | null; referred_id: string; code: string; status: ReferralStatus; created_at: string; paid_at: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      referral_rewards: {
        Row: {
          id: string;
          /** null só no crédito de teste (livemode = false). */
          referral_id: string | null;
          livemode: boolean;
          user_id: string | null;
          side: "quem_indicou" | "indicado";
          kind: DiscountKind;
          value: number;
          months: number;
          status: "pendente" | "aplicado" | "cancelado";
          created_at: string;
          applied_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Ninguém lê nem grava direto: só pelas funções blog_* e platform_*blog*. */
      blog_posts: { Row: BlogPostRow; Insert: never; Update: never; Relationships: [] };
      announcements: {
        Row: {
          id: string;
          title: string;
          body: string;
          image_path: string | null;
          video_url: string | null;
          published: boolean;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      tracking_links: {
        Row: TrackingLinkRow;
        Insert: never;
        Update: never;
        Relationships: [Fk<"tracking_links_org_id_fkey", "org_id", "orgs">];
      };
      roi_settings: {
        Row: RoiSettingsRow;
        Insert: RoiSettingsWrite & { org_id: string };
        Update: RoiSettingsWrite;
        Relationships: [Fk<"roi_settings_org_id_fkey", "org_id", "orgs">];
      };
      roi_months: {
        Row: RoiMonthRow;
        Insert: { org_id: string; month: string; pilots_cut: number };
        Update: { pilots_cut?: number };
        Relationships: [Fk<"roi_months_org_id_fkey", "org_id", "orgs">];
      };
      body_presets: {
        Row: BodyPresetRow;
        Insert: { org_id: string; name: string; measurements: Json; conditions?: Json; estimated?: string[] };
        Update: { name?: string; measurements?: Json; conditions?: Json; estimated?: string[] };
        Relationships: [Fk<"body_presets_org_id_fkey", "org_id", "orgs">];
      };
      fabrics: {
        Row: FabricRow;
        Insert: {
          org_id: string;
          name: string;
          composition?: string | null;
          width_mm?: number | null;
          weight_gsm?: number | null;
          price_cents?: number | null;
          price_per_kg_cents?: number | null;
          shrinkage_warp_pct?: number | null;
          shrinkage_weft_pct?: number | null;
          preset?: FabricPreset | null;
        } & Partial<FabricProvaColumns & FabricEncaixeColumns>;
        Update: {
          name?: string;
          composition?: string | null;
          width_mm?: number | null;
          weight_gsm?: number | null;
          price_cents?: number | null;
          price_per_kg_cents?: number | null;
          shrinkage_warp_pct?: number | null;
          shrinkage_weft_pct?: number | null;
          preset?: FabricPreset | null;
        } & Partial<FabricProvaColumns & FabricEncaixeColumns>;
        Relationships: [Fk<"fabrics_org_id_fkey", "org_id", "orgs">];
      };
      product_trims: {
        Row: ProductTrimRow;
        Insert: {
          org_id: string;
          product_id: string;
          name: string;
          quantity: number;
          unit: TrimUnit;
          unit_price_cents?: number | null;
          position?: number;
        };
        Update: { name?: string; quantity?: number; unit?: TrimUnit; unit_price_cents?: number | null; position?: number };
        Relationships: [OrgFk<"product_trims_product_id_org_id_fkey", "product_id", "products">];
      };
      product_colorways: {
        Row: ProductColorwayRow;
        Insert: {
          org_id: string;
          product_id: string;
          name: string;
          color_hex?: string | null;
          main_fabric?: string | null;
          lining?: string | null;
          zipper?: string | null;
          bias_tape?: string | null;
          thread?: string | null;
          care_warnings?: string | null;
          quantities?: Json;
          lab_dip_status?: HomologationStatus;
          strike_off_status?: HomologationStatus;
          homologation_notes?: string | null;
          position?: number;
        };
        Update: {
          name?: string;
          color_hex?: string | null;
          main_fabric?: string | null;
          lining?: string | null;
          zipper?: string | null;
          bias_tape?: string | null;
          thread?: string | null;
          care_warnings?: string | null;
          quantities?: Json;
          lab_dip_status?: HomologationStatus;
          strike_off_status?: HomologationStatus;
          homologation_notes?: string | null;
          position?: number;
        };
        Relationships: [OrgFk<"product_colorways_product_fk", "product_id", "products">];
      };
      product_subcontract_lots: {
        Row: ProductSubcontractLotRow;
        Insert: {
          org_id: string;
          product_id: string;
          number: number;
          contractor_name: string;
          contractor_contact?: string | null;
          colorway_name?: string | null;
          sent_on?: string;
          due_on?: string | null;
          rate_cents?: number | null;
          sent_quantities?: Json;
          seam_notes?: string | null;
          contractor_id?: string | null;
          order_id?: string | null;
        };
        Update: {
          contractor_id?: string | null;
          contractor_name?: string;
          contractor_contact?: string | null;
          colorway_name?: string | null;
          due_on?: string | null;
          returned_on?: string | null;
          status?: SubcontractLotStatus;
          rate_cents?: number | null;
          returned_first_qty?: number;
          returned_second_qty?: number;
          lost_qty?: number;
          returned_by_size?: Json | null;
          seam_notes?: string | null;
          return_notes?: string | null;
        };
        Relationships: [
          OrgFk<"product_subcontract_lots_product_fk", "product_id", "products">,
          OrgFk<"product_subcontract_lots_contractor_fk", "contractor_id", "contractors">,
          OrgFk<"product_subcontract_lots_order_fk", "order_id", "production_orders">,
        ];
      };
      production_orders: {
        Row: ProductionOrderRow;
        Insert: {
          org_id: string;
          product_id: string;
          quantities: Json;
          colorway_id?: string | null;
          due_on?: string | null;
          stage?: ProductionStage;
          marker_id?: string | null;
          notes?: string | null;
        };
        Update: {
          colorway_id?: string | null;
          quantities?: Json;
          due_on?: string | null;
          stage?: ProductionStage;
          marker_id?: string | null;
          notes?: string | null;
          laundry_name?: string | null;
          laundry_sent_on?: string | null;
          laundry_due_on?: string | null;
        };
        Relationships: [
          OrgFk<"production_orders_product_id_org_id_fkey", "product_id", "products">,
          OrgFk<"production_orders_colorway_id_org_id_fkey", "colorway_id", "product_colorways">,
          OrgFk<"production_orders_marker_id_org_id_fkey", "marker_id", "markers">,
        ];
      };
      ai_connector_calls: {
        Row: { id: number; org_id: string; user_id: string; client_id: string; tool: string; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      contractor_links: {
        Row: ContractorLinkRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"contractor_links_contractor_id_org_id_fkey", "contractor_id", "contractors">];
      };
      fabric_rolls: {
        Row: FabricRollRow;
        Insert: {
          org_id: string;
          fabric_id: string;
          lot_code: string;
          width_mm: number;
          initial_meters: number;
          color?: string | null;
          notes?: string | null;
        };
        Update: {
          lot_code?: string;
          width_mm?: number;
          meters?: number;
          color?: string | null;
          notes?: string | null;
        };
        Relationships: [OrgFk<"fabric_rolls_fabric_id_org_id_fkey", "fabric_id", "fabrics">];
      };
      fabric_roll_reservations: {
        Row: FabricRollReservationRow;
        Insert: { org_id: string; roll_id: string; order_id: string };
        Update: never;
        Relationships: [
          OrgFk<"fabric_roll_reservations_roll_id_org_id_fkey", "roll_id", "fabric_rolls">,
          OrgFk<"fabric_roll_reservations_order_id_org_id_fkey", "order_id", "production_orders">,
        ];
      };
      production_order_events: {
        Row: ProductionOrderEventRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"production_order_events_order_id_org_id_fkey", "order_id", "production_orders">];
      };
      contractors: {
        Row: ContractorRow;
        Insert: {
          org_id: string;
          name: string;
          contact?: string | null;
          document?: string | null;
          second_quality_pct?: number;
          active?: boolean;
          notes?: string | null;
        };
        Update: {
          name?: string;
          contact?: string | null;
          document?: string | null;
          second_quality_pct?: number;
          active?: boolean;
          notes?: string | null;
        };
        Relationships: [];
      };
      contractor_payments: {
        Row: ContractorPaymentRow;
        Insert: {
          org_id: string;
          contractor_id: string;
          amount_cents: number;
          paid_on?: string;
          lot_id?: string | null;
          note?: string | null;
        };
        Update: never;
        Relationships: [
          OrgFk<"contractor_payments_contractor_id_org_id_fkey", "contractor_id", "contractors">,
          OrgFk<"contractor_payments_lot_id_org_id_fkey", "lot_id", "product_subcontract_lots">,
        ];
      };
      tech_packs: {
        Row: TechPackRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"tech_packs_product_id_org_id_fkey", "product_id", "products">];
      };
      product_fittings: {
        Row: ProductFittingRow;
        Insert: {
          org_id: string;
          product_id: string;
          number: number;
          result: FittingResult;
          fitted_on?: string;
          size?: string | null;
          grain_note?: string | null;
          hang_note?: string | null;
          line_note?: string | null;
          balance_note?: string | null;
          ease_note?: string | null;
          donning_note?: string | null;
          note?: string | null;
          photos?: string[];
        };
        Update: {
          result?: FittingResult;
          fitted_on?: string;
          size?: string | null;
          grain_note?: string | null;
          hang_note?: string | null;
          line_note?: string | null;
          balance_note?: string | null;
          ease_note?: string | null;
          donning_note?: string | null;
          note?: string | null;
          photos?: string[];
        };
        Relationships: [
          OrgFk<"product_fittings_product_id_org_id_fkey", "product_id", "products">,
          OrgFk<"product_fittings_pattern_id_org_id_fkey", "pattern_id", "patterns">,
        ];
      };
      product_virtual_fittings: {
        Row: ProductVirtualFittingRow;
        Insert: {
          org_id: string;
          product_id: string;
          pattern_id: string;
          pattern_version: number;
          photos: string[];
          size?: string | null;
          setup?: Json;
          grain_note?: string | null;
          hang_note?: string | null;
          line_note?: string | null;
          balance_note?: string | null;
          ease_note?: string | null;
          donning_note?: string | null;
          note?: string | null;
        };
        Update: never;
        Relationships: [OrgFk<"product_virtual_fittings_product_id_org_id_fkey", "product_id", "products">];
      };
      fitting_requests: {
        Row: FittingRequestRow;
        Insert: never;
        Update: never;
        Relationships: [
          OrgFk<"fitting_requests_product_id_org_id_fkey", "product_id", "products">,
          OrgFk<"fitting_requests_fitting_id_org_id_fkey", "fitting_id", "product_fittings">,
          OrgFk<"fitting_requests_pattern_id_org_id_fkey", "pattern_id", "patterns">,
        ];
      };
      fitting_request_items: {
        Row: FittingItemRow;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "fitting_request_items_request_id_product_id_org_id_fkey";
            columns: ["request_id", "product_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "fitting_requests";
            referencedColumns: ["id", "product_id", "org_id"];
          },
          OrgFk<"fitting_request_items_resolved_pattern_id_org_id_fkey", "resolved_pattern_id", "patterns">,
        ];
      };
      product_seals: {
        Row: ProductSealRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"product_seals_product_id_org_id_fkey", "product_id", "products">];
      };
      process_overrides: {
        Row: ProcessOverrideRow;
        Insert: never;
        Update: never;
        Relationships: [
          OrgFk<"process_overrides_product_id_org_id_fkey", "product_id", "products">,
          OrgFk<"process_overrides_order_id_org_id_fkey", "order_id", "production_orders">,
        ];
      };
      markers: {
        Row: MarkerRow;
        Insert: never;
        Update: never;
        Relationships: [
          OrgFk<"markers_product_id_org_id_fkey", "product_id", "products">,
          OrgFk<"markers_fabric_id_org_id_fkey", "fabric_id", "fabrics">,
        ];
      };
      nest_jobs: {
        Row: NestJobRow;
        Insert: never;
        Update: never;
        Relationships: [
          OrgFk<"nest_jobs_product_id_org_id_fkey", "product_id", "products">,
          OrgFk<"nest_jobs_marker_id_org_id_fkey", "marker_id", "markers">,
        ];
      };
      comments: {
        Row: CommentRow;
        Insert: { org_id: string; product_id: string; body: string; pattern_version?: number | null };
        Update: never;
        Relationships: [OrgFk<"comments_product_id_org_id_fkey", "product_id", "products">];
      };
      milestones: {
        Row: MilestoneRow;
        Insert: {
          org_id: string;
          collection_id: string;
          title: string;
          due_on: string;
          assignee?: string | null;
          done_at?: string | null;
          position?: number;
        };
        Update: { title?: string; due_on?: string; assignee?: string | null; done_at?: string | null; position?: number };
        Relationships: [OrgFk<"milestones_collection_id_org_id_fkey", "collection_id", "collections">];
      };
      approvals: {
        Row: ApprovalRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"approvals_pattern_id_org_id_fkey", "pattern_id", "patterns">];
      };
      approval_images: {
        Row: ApprovalImageRow;
        Insert: never;
        Update: never;
        Relationships: [OrgFk<"approval_images_approval_id_org_id_fkey", "approval_id", "approvals">];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      /** A API chama antes de cada pedido (trava dos logins de IA); o app não chama. */
      check_api_request: { Args: Record<string, never>; Returns: undefined };
      create_org: { Args: { p_name: string }; Returns: OrgRow & { minute_cost_cents: number | null } };
      accept_invite: { Args: { p_token: string }; Returns: OrgMemberRow };
      public_invite: {
        Args: { p_token: string };
        Returns: { state: "aberto" | "usado" | "vencido"; org_name: string | null; email: string | null; role: OrgMemberRow["role"] | null; has_account: boolean | null; access: AccessDiff | null }[];
      };
      set_member_access: {
        Args: { p_org_id: string; p_user_id: string; p_role: OrgRole; p_access?: AccessDiff; p_can_create_orgs?: boolean | null };
        Returns: OrgMemberRow;
      };
      set_ai_connector: { Args: { p_org_id: string; p_enabled: boolean }; Returns: undefined };
      /** Só pelo conector (/api/mcp): confere, limita e registra o pedido da IA. */
      ai_tool_start: { Args: { p_org_id: string; p_tool: string }; Returns: undefined };
      /** A lista de agora do que a IA pode consultar, com a versão (tela de permissão). */
      ai_permission: { Args: Record<string, never>; Returns: { version: number; can_see: string[]; cannot: string[] }[] };
      accept_ai_permission: { Args: { p_client_id: string; p_version: number }; Returns: undefined };
      /** As IAs ligadas com uma lista antiga: precisam de nova autorização. */
      my_outdated_ai_apps: { Args: Record<string, never>; Returns: { client_id: string; live: boolean }[] };
      /** Os valores de um produto para o conector de IA; sem o produto, só confere o acesso. O app não chama. */
      ai_piece_cost_inputs: { Args: { p_org_id: string; p_product_id?: string }; Returns: AiPieceCostInputs | null };
      /** As facções e as remessas abertas para o conector de IA. O app não chama. */
      ai_contractor_lots: { Args: { p_org_id: string }; Returns: AiContractorLots };
      org_plan_status: {
        Args: { p_org_id: string };
        Returns: { plan_id: string; status: SubscriptionStatus; trial_ends_at: string | null; days_left: number | null; seats: number; payment_due_at: string | null; billing: "mensal" | "anual" | null; paid_until: string | null }[];
      };
      save_billing_details: {
        Args: {
          p_org_id: string;
          p_country: string;
          p_legal_name: string;
          p_document: string;
          p_postal_code: string;
          p_street: string;
          p_number: string;
          p_complement: string | null;
          p_district: string;
          p_city: string;
          p_state: string;
        };
        Returns: undefined;
      };
      begin_checkout: { Args: { p_org_id: string; p_livemode: boolean; p_method?: "cartao" | "pix" | "pix-assentos" }; Returns: { customer_id: string | null; session_id: string | null }[] };
      billing_account: {
        Args: { p_org_id: string; p_livemode: boolean };
        Returns: { customer_id: string; subscription_id: string; provider_status: string; alive: boolean }[];
      };
      billing_founder: {
        Args: { p_org_id: string; p_livemode: boolean };
        Returns: { founder_number: number | null; founder_until: string | null; founder_price: boolean }[];
      };
      billing_pix: {
        Args: { p_org_id: string; p_livemode: boolean };
        Returns: { starts_on: string; ends_on: string; plan_id: string; seats: number; stylist_seats: number }[];
      };
      platform_founders: { Args: Record<never, never>; Returns: { founder_number: number; org_id: string | null; founder_until: string }[] };
      swap_checkout: { Args: { p_org_id: string; p_session_id: string }; Returns: string | null };
      create_tracking_link: {
        Args: { p_kind: "produto" | "colecao"; p_target: string; p_show: TrackingShow; p_days?: number | null };
        Returns: { id: string; token: string }[];
      };
      revoke_tracking_link: { Args: { p_id: string }; Returns: undefined };
      public_tracking: { Args: { p_token: string }; Returns: unknown };
      my_account_deletion: { Args: never; Returns: unknown };
      request_account_deletion: { Args: { p_email: string }; Returns: string };
      cancel_account_deletion: { Args: never; Returns: undefined };
      accept_legal: { Args: { p_version: string }; Returns: undefined };
      touch_tracking: { Args: { p_token: string }; Returns: undefined };
      create_contractor_link: { Args: { p_contractor_id: string; p_days?: number | null }; Returns: { id: string; token: string }[] };
      revoke_contractor_link: { Args: { p_id: string }; Returns: undefined };
      public_contractor: { Args: { p_token: string }; Returns: unknown };
      contractor_confirm_receipt: { Args: { p_token: string; p_lot_id: string; p_quantities: Json; p_notes?: string | null }; Returns: undefined };
      contractor_report_return: {
        Args: { p_token: string; p_lot_id: string; p_first?: number | null; p_second?: number | null; p_lost?: number | null; p_notes?: string | null; p_sizes?: Json | null };
        Returns: undefined;
      };
      confirm_roll_usage: { Args: { p_reservation_id: string; p_used_m: number; p_reason?: string | null }; Returns: number };
      log_event: { Args: { p_org_id: string; p_action: string; p_entity_id?: string | null }; Returns: undefined };
      onboarding_progress: {
        Args: Record<string, never>;
        Returns: {
          has_profile: boolean;
          has_org: boolean;
          has_pattern: boolean;
          has_prova: boolean;
          has_approval: boolean;
          has_invite: boolean;
          has_minute_cost: boolean;
          has_collection: boolean;
          has_colorway: boolean;
          has_fitting: boolean;
          has_cut_order: boolean;
        }[];
      };
      org_team: {
        Args: { p_org_id: string };
        Returns: { user_id: string; email: string; role: OrgRole; joined_at: string; first_name: string | null; last_name: string | null }[];
      };
      save_pattern_version: {
        Args: {
          p_pattern_id: string;
          p_document: Json;
          p_origin: PatternOrigin;
          p_expected_version: number;
          p_message?: string | null;
          /** Os ajustes da prova que esta versão resolve (Fase 21.1). */
          p_resolved_items?: string[] | null;
        };
        Returns: PatternVersionRow;
      };
      /** Registra a prova no corpo, a conferência dos ajustes anteriores e os novos, tudo ou nada. Repetir o `p_id` devolve a mesma. */
      register_fitting: {
        Args: {
          p_id: string;
          p_product_id: string;
          p_result: FittingResult;
          p_size?: string | null;
          p_note?: string | null;
          p_criteria?: Partial<Record<"grain_note" | "hang_note" | "line_note" | "balance_note" | "ease_note" | "donning_note", string | null>>;
          p_photos?: string[];
          p_pattern_id?: string | null;
          p_pattern_version?: number | null;
          p_pilot_washed?: boolean | null;
          p_items?: FittingItemInput[];
          p_checks?: FittingItemCheck[];
        };
        Returns: ProductFittingRow;
      };
      /** Pedido pela Prova 3D: não grava versão nem conta como prova. */
      request_pattern_adjustment: {
        Args: {
          p_id: string;
          p_pattern_id: string;
          p_pattern_version: number;
          p_adjustments: (FittingAdjustment & { label: string; action?: FittingItemAction })[];
          p_size?: string | null;
          p_note?: string | null;
        };
        Returns: FittingRequestRow;
      };
      decline_fitting_item: { Args: { p_item_id: string; p_reason: string }; Returns: FittingItemRow };
      cancel_fitting_item: { Args: { p_item_id: string }; Returns: FittingItemRow };
      /** "ainda_nao" exige o ajuste novo e o id do envio dele. */
      check_fitting_item: {
        Args: { p_item_id: string; p_result: FittingCheckResult; p_new_item?: Omit<FittingItemInput, "previous"> | null; p_request_id?: string | null };
        Returns: FittingItemRow;
      };
      extend_size_chart: { Args: { p_chart_id: string; p_last_size_id: string; p_sizes: Json }; Returns: number };
      set_base_size: { Args: { p_size_id: string }; Returns: undefined };
      split_pattern_blocks: {
        Args: {
          p_pattern_id: string;
          p_expected_version: number;
          p_regular: Json;
          p_plus: Json;
          p_plus_name: string;
          p_regular_message: string;
          p_plus_message: string;
        };
        Returns: string;
      };
      create_approval: {
        Args: {
          p_pattern_id: string;
          p_version: number;
          p_settings: Json;
          /** [{ angle, data: base64 }], de 1 a 4. */
          p_images: Json;
          p_days?: number;
        };
        Returns: { id: string; token: string; expires_at: string }[];
      };
      /** Ver valores (Fase 18.5): cada uma confere o acesso e, sem ele, volta vazia. Com `id`, dá para ler tudo por `readAll`. */
      fabric_values: { Args: { p_org_id: string; p_ids?: string[] | null }; Returns: { id: string; price_cents: number | null; price_per_kg_cents: number | null }[] };
      trim_values: { Args: { p_org_id: string; p_product_id?: string | null }; Returns: { id: string; product_id: string; unit_price_cents: number | null }[] };
      product_values: {
        Args: { p_org_id: string; p_ids?: string[] | null };
        Returns: { id: string; sewing_cents: number | null; laundry_cents: number | null; target_price_cents: number | null; cost_ceiling_cents: number | null }[];
      };
      collection_values: { Args: { p_org_id: string; p_ids?: string[] | null }; Returns: { id: string; cost_ceiling_cents: number | null }[] };
      org_values: { Args: { p_org_id: string }; Returns: { id: string; minute_cost_cents: number | null }[] };
      roi_values: {
        Args: { p_org_id: string };
        Returns: { org_id: string; price_per_meter_cents: number; hour_rate_cents: number; goal_monthly_cents: number | null }[];
      };
      /** `rate_cents` nulo = valor a combinar. */
      subcontract_lot_values: { Args: { p_org_id: string; p_product_id?: string | null }; Returns: { id: string; product_id: string; rate_cents: number | null }[] };
      /** Contato, documento e observações das facções: pedem o acesso de Produção. */
      contractor_details: { Args: { p_org_id: string; p_ids?: string[] | null }; Returns: { id: string; contact: string | null; document: string | null; notes: string | null }[] };
      subcontract_lot_contacts: { Args: { p_org_id: string; p_product_id?: string | null }; Returns: { id: string; product_id: string; contractor_contact: string | null }[] };
      /** A ficha para todo membro; sem Ver valores, `values_hidden` e os campos `...Cents` vazios. */
      tech_pack_data: { Args: { p_org_id: string; p_ids: string[] }; Returns: { id: string; data: Json; values_hidden: boolean }[] };
      /** A última ficha de cada produto, só com pattern, consumption, trims, materialCentsBySize e operations. */
      tech_pack_summaries: {
        Args: { p_org_id: string; p_product_ids: string[] };
        Returns: { id: string; product_id: string; number: number; data: Json; values_hidden: boolean }[];
      };
      tech_pack_sketch: { Args: { p_org_id: string; p_product_id: string }; Returns: Json | null };
      products_laundry: { Args: { p_org_id: string; p_ids?: string[] | null }; Returns: { id: string; has_laundry: boolean }[] };
      /** Herdar da caixa (reedição): copia custos e aviamentos do modelo de origem; devolve quantos aviamentos entraram. */
      inherit_product_box: { Args: { p_product_id: string; p_from_product_id: string }; Returns: number };
      save_roi_settings: {
        Args: {
          p_org_id: string;
          p_pilots_per_month: number;
          p_fabric_per_pilot_mm: number;
          p_price_per_meter_cents: number;
          p_hours_per_pilot: number;
          p_hour_rate_cents: number;
          p_monthly_fabric_mm: number;
          p_efficiency_pct?: number | null;
          p_goal_monthly_cents?: number | null;
        };
        Returns: undefined;
      };
      /** Gera a ficha; pede também o acesso Ver valores (Fase 18.5). */
      create_tech_pack: { Args: { p_product_id: string; p_pattern_version: number; p_data: Json }; Returns: TechPackRow & { data: Json } };
      /** Lacra a piloto (exige a última prova aprovada e, com medida fora da tolerância, o motivo); devolve a revisão. */
      seal_product: { Args: { p_product_id: string; p_deviations?: Json | null; p_reason?: string | null }; Returns: number };
      /** Muda o status; entrar em produção sem a piloto lacrada exige `p_reason` (Fase 13.4). */
      set_product_status: { Args: { p_product_id: string; p_status: ProductStatus; p_reason?: string | null }; Returns: undefined };
      /** Cria a OP; sem a piloto lacrada exige `p_reason` (Fase 13.4). */
      create_production_order: {
        Args: {
          p_org_id: string;
          p_product_id: string;
          p_quantities: Json;
          p_colorway_id?: string | null;
          p_marker_id?: string | null;
          p_due_on?: string | null;
          p_notes?: string | null;
          p_reason?: string | null;
        };
        Returns: ProductionOrderRow;
      };
      /** Liga ao lacre a ficha gerada depois dele; `false` se o lacre já tem a sua. */
      attach_seal_tech_pack: { Args: { p_product_id: string; p_tech_pack_id: string }; Returns: boolean };
      /** Destrava com motivo; devolve a revisão. */
      unseal_product: { Args: { p_product_id: string; p_reason: string }; Returns: number };
      reserve_ai_generation: { Args: { p_product_id: string; p_kind?: AiGenerationKind }; Returns: string };
      reserve_collection_ai_generation: { Args: { p_collection_id: string }; Returns: string };
      create_catalog_photo: {
        Args: { p_generation_id: string; p_ext: "jpg" | "png" | "webp"; p_settings?: Json; p_model?: string | null };
        Returns: CatalogPhotoRow;
      };
      finish_ai_generation: {
        Args: { p_id: string; p_ok: boolean; p_model?: string | null; p_input_tokens?: number | null; p_output_tokens?: number | null; p_error_reason?: string | null };
        Returns: undefined;
      };
      platform_ai_failures: {
        Args: { p_limit?: number };
        Returns: {
          id: string;
          org_id: string;
          org_name: string;
          kind: AiGenerationKind;
          from_collection: boolean;
          status: AiGenerationStatus;
          model: string | null;
          error_reason: string | null;
          output_tokens: number | null;
          created_at: string;
          finished_at: string | null;
        }[];
      };
      production_stage_times: { Args: { p_org_id: string | null }; Returns: StageTimeRow[] };
      platform_orgs: { Args: Record<string, never>; Returns: { id: string; name: string; created_at: string; members: number; products: number }[] };
      am_platform_admin: { Args: Record<string, never>; Returns: boolean };
      my_platform_role: { Args: Record<string, never>; Returns: "dono" | "suporte" | null };
      my_org_creation: { Args: Record<string, never>; Returns: { allowed: boolean; blocked_by: string | null; trial_available: boolean }[] };
      my_notifications: {
        Args: { p_limit?: number };
        Returns: { id: string; title: string; body: string; link: string | null; created_at: string; read: boolean }[];
      };
      mark_notifications_read: { Args: { p_ids?: string[] | null }; Returns: undefined };
      ai_limit_for: { Args: { p_org_id: string; p_kind?: string }; Returns: number | null };
      platform_set_ai_limit: { Args: { p_org_id: string; p_kind: string; p_limit: number | null }; Returns: undefined };
      platform_ai_usage: {
        Args: { p_org_id?: string | null };
        Returns: {
          org_id: string;
          org_name: string;
          kind: "textos_produto" | "foto_catalogo";
          used: number;
          monthly_limit: number;
          custom_limit: boolean;
          errors: number;
          by_claude: number;
          by_openai: number;
          input_tokens: number;
          output_tokens: number;
        }[];
      };
      open_support_thread: { Args: { p_subject: string; p_body: string; p_org_id?: string | null }; Returns: string };
      send_support_message: { Args: { p_thread_id: string; p_body: string }; Returns: string };
      close_support_thread: { Args: { p_thread_id: string }; Returns: undefined };
      platform_support_threads: {
        Args: { p_status?: string | null };
        Returns: {
          id: string;
          subject: string;
          status: "aberta" | "respondida" | "fechada";
          last_message_at: string;
          user_email: string;
          org_id: string | null;
          org_name: string | null;
          last_body: string | null;
          messages: number;
        }[];
      };
      platform_send_notification: {
        Args: { p_title: string; p_body: string; p_link: string | null; p_audience: string; p_value?: string | null };
        Returns: string;
      };
      platform_notifications: {
        Args: { p_limit?: number };
        Returns: {
          id: string;
          title: string;
          body: string;
          link: string | null;
          audience: string;
          audience_value: string | null;
          created_at: string;
          reads: number;
        }[];
      };
      platform_save_announcement: {
        Args: { p_id: string | null; p_title: string; p_body: string; p_image_path: string | null; p_video_url: string | null; p_published: boolean };
        Returns: string;
      };
      platform_delete_announcement: { Args: { p_id: string }; Returns: string | null };
      /** Uma linha, ou nenhuma: rascunho e endereço que não existe respondem igual. */
      blog_post: { Args: { p_slug: string }; Returns: Omit<BlogPostRow, "id" | "published" | "created_at">[] };
      blog_posts_listed: {
        Args: Record<string, never>;
        Returns: Pick<BlogPostRow, "slug" | "title" | "summary" | "author" | "cover_path" | "cover_caption" | "published_at" | "updated_at">[];
      };
      blog_ai_slugs: { Args: Record<string, never>; Returns: { slug: string }[] };
      platform_blog_posts: {
        Args: Record<string, never>;
        Returns: Pick<BlogPostRow, "id" | "slug" | "title" | "published" | "search_allowed" | "ai_allowed" | "created_at" | "published_at" | "updated_at">[];
      };
      platform_blog_post: { Args: { p_id: string }; Returns: BlogPostRow[] };
      platform_save_blog_post: {
        Args: {
          p_id: string | null;
          p_slug: string;
          p_title: string;
          p_summary: string;
          p_body: string;
          p_author: string;
          p_reviewed_by?: string | null;
          p_cover_path?: string | null;
          p_cover_caption?: string | null;
          p_file_path?: string | null;
          p_file_name?: string | null;
        };
        Returns: string;
      };
      platform_set_blog_key: { Args: { p_id: string; p_key: "publicado" | "buscadores" | "ias"; p_on: boolean }; Returns: undefined };
      platform_delete_blog_post: { Args: { p_id: string }; Returns: undefined };
      platform_clients: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          name: string;
          created_at: string;
          thumbnail_path: string | null;
          plan_id: string | null;
          status: SubscriptionStatus | null;
          trial_ends_at: string | null;
          full_seats: number;
          stylist_seats: number;
          reader_seats: number;
          last_activity: string | null;
          actions_30d: number;
        }[];
      };
      platform_client: { Args: { p_org_id: string }; Returns: unknown };
      platform_create_invite: { Args: { p_org_id: string; p_email: string; p_role: OrgRole }; Returns: string };
      platform_set_member_role: { Args: { p_org_id: string; p_user_id: string; p_role: OrgRole }; Returns: undefined };
      platform_remove_member: { Args: { p_org_id: string; p_user_id: string }; Returns: undefined };
      platform_set_subscription: {
        Args: { p_org_id: string; p_status: SubscriptionStatus; p_trial_days?: number | null; p_plan_id?: string | null };
        Returns: undefined;
      };
      platform_admins_list: { Args: Record<string, never>; Returns: { user_id: string; email: string; role: "dono" | "suporte"; created_at: string }[] };
      platform_add_admin: { Args: { p_email: string; p_role: "dono" | "suporte" }; Returns: undefined };
      platform_remove_admin: { Args: { p_user_id: string }; Returns: undefined };
      platform_audit_list: {
        Args: { p_limit?: number };
        Returns: {
          id: number;
          admin_email: string | null;
          action: string;
          org_id: string | null;
          org_name: string | null;
          target_email: string | null;
          meta: Record<string, unknown>;
          created_at: string;
        }[];
      };
      my_referral_code: { Args: Record<string, never>; Returns: string };
      claim_referral: { Args: { p_code: string }; Returns: string };
      my_referrals: {
        Args: Record<string, never>;
        Returns: { id: string; email_hint: string; status: ReferralStatus; created_at: string; paid_at: string | null; reward_status: string | null }[];
      };
      my_referral_credits: { Args: Record<string, never>; Returns: ReferralCreditRow[] };
      platform_invoices: { Args: { p_filter: InvoiceFilter }; Returns: PlatformInvoiceRow[] };
      platform_resolve_invoice: {
        Args: { p_id: string; p_series: string | null; p_number: string | null; p_issued_on: string | null; p_skip_reason: string | null };
        Returns: undefined;
      };
      platform_reopen_invoice: { Args: { p_id: string }; Returns: undefined };
      platform_set_referral_settings: {
        Args: {
          p_enabled: boolean;
          p_referrer_kind: DiscountKind;
          p_referrer_value: number;
          p_referrer_months: number;
          p_referred_kind: DiscountKind;
          p_referred_value: number;
          p_referred_months: number;
          p_month_cap_cents?: number | null;
          p_year_limit?: number | null;
        };
        Returns: undefined;
      };
      platform_referral_credits: { Args: Record<string, never>; Returns: (Omit<ReferralCreditRow, "paying"> & { email: string | null })[] };
      platform_cancel_referral_credit: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      platform_referrals: {
        Args: { p_limit?: number };
        Returns: {
          id: string;
          referrer_email: string | null;
          referred_email: string | null;
          status: ReferralStatus;
          reason: string | null;
          created_at: string;
          paid_at: string | null;
          rewards: number;
        }[];
      };
      log_client_error: { Args: { p_path: string; p_message: string; p_digest?: string | null; p_org_id?: string | null }; Returns: undefined };
      platform_errors: {
        Args: { p_org_id?: string | null; p_limit?: number };
        Returns: {
          id: number;
          user_email: string | null;
          org_id: string | null;
          org_name: string | null;
          path: string;
          message: string;
          digest: string | null;
          created_at: string;
        }[];
      };
      ai_generations_this_month: { Args: { p_org_id: string; p_kind?: AiGenerationKind }; Returns: number };
      create_api_key: { Args: { p_org_id: string; p_name: string }; Returns: { id: string; secret: string; prefix: string }[] };
      revoke_api_key: { Args: { p_id: string }; Returns: undefined };
      create_webhook_endpoint: { Args: { p_org_id: string; p_url: string; p_events: string[] }; Returns: { id: string; secret: string }[] };
      set_webhook_endpoint_active: { Args: { p_id: string; p_active: boolean }; Returns: undefined };
      delete_webhook_endpoint: { Args: { p_id: string }; Returns: undefined };
      send_test_webhook: { Args: { p_id: string }; Returns: string };
      create_marker: {
        Args: {
          p_product_id: string;
          p_pattern_version: number;
          p_fabric_id: string | null;
          p_width_mm: number;
          p_demand: Json;
          p_length_mm: number;
          p_efficiency: number;
          p_layout: Json;
          p_block_version?: number | null;
        };
        Returns: MarkerRow;
      };
      enqueue_nest_job: {
        Args: {
          p_product_id: string;
          p_width_mm: number;
          p_demand: Json;
          p_gap_mm: number;
          p_one_way: boolean;
          p_rotation_mode?: NestJobRotationMode | null;
          p_fabric_role?: NestJobFabricRole;
        };
        Returns: NestJobRow;
      };
      /** Nada para pegar: null (ou a linha com id nulo). */
      claim_nest_job: { Args: { p_org_id: string }; Returns: NestJobRow | null };
      nest_job_progress: { Args: { p_job_id: string; p_progress: number }; Returns: boolean };
      finish_nest_job: { Args: { p_job_id: string; p_length_mm: number; p_efficiency: number; p_layout: Json }; Returns: MarkerRow };
      fail_nest_job: { Args: { p_job_id: string; p_error: string }; Returns: boolean };
      release_nest_job: { Args: { p_job_id: string }; Returns: boolean };
      retry_nest_job: { Args: { p_job_id: string }; Returns: NestJobRow };
      public_approval: { Args: { p_token: string }; Returns: PublicApproval | null };
      close_approval: { Args: { p_approval_id: string }; Returns: string };
      attach_approval_video: { Args: { p_approval_id: string; p_path: string | null }; Returns: undefined };
      attach_virtual_fitting_video: { Args: { p_fitting_id: string; p_path: string | null }; Returns: undefined };
      decide_approval: {
        Args: { p_token: string; p_status: ApprovalStatus; p_name: string; p_comment?: string | null };
        Returns: ApprovalStatus;
      };
    };
    Enums: {
      org_role: OrgRole;
      pattern_origin: PatternOrigin;
      approval_status: ApprovalStatus;
      product_status: ProductStatus;
      document_type: DocumentType;
      subscription_status: SubscriptionStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
