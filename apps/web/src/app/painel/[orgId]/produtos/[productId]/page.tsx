import { aiTextRoute } from "@/lib/ai/client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PageTabs } from "@/components/page-tabs";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import {
  costCeilingExcessCents,
  formatDay,
  isStatusBehindFitting,
  PRODUCT_MIX_LABEL,
  PRODUCT_STATUS_LABEL,
  isDiscarded,
  productDueState,
  SKETCH_BOARD_DECISION_LABEL,
  SOURCING_MODE_LABEL,
  suggestedStatus,
  todayInBrazil,
} from "@/lib/collection";
import { isUuid } from "@/lib/ids";
import {
  canEditPatterns,
  canEditProducts,
  canManageLots,
  canManageProduction,
  canNest,
  canRequestApproval,
  canSeeValues,
  getMember,
  getOrgPlan,
} from "@/lib/org-access";
import { PLAN_LOCK_TEXT, planAllows } from "@/lib/plans";
import { sortSizeCounts } from "@alinhavo/export/sizes";
import { isPilotMissing, orderGrade, readSizeCounts, statusGate } from "@/lib/production";
import { readLotContacts, readRates, withRates } from "@/lib/lot-values";
import { productFileBase, subcontractLotItem } from "@/lib/subcontract-item";
import { loadPatternSizes } from "@/lib/pattern-sizes";
import { PlanLock } from "@/components/plan-lock";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  acceptSuggestedStatus,
  linkProductPattern,
  setProductDue,
} from "../../colecoes/actions";
import { ProductStatusForm } from "../../colecoes/product-forms";
import { NarrowRollOverrides, PilotOverrides } from "../../producao/pilot-overrides";
import { DueChip } from "../../colecoes/[collectionId]/products-view";
import { deleteTrim, setProductFabric } from "../actions";
import { readGarmentChart } from "@/lib/garment-chart-server";
import { GarmentChartView } from "./garment-chart-view";
import {
  BriefingAndBancaForm,
  DownloadTechPack,
  GenerateTechPack,
  MixPricingForm,
  OperationalSequenceForm,
  OperationsForm,
  PilotMeasurementsForm,
  ReissueAndPilotForm,
  TechPackAccess,
  TrimForm,
} from "./tech-pack-parts";
import { Comments } from "./comments";
import { ProductTexts } from "./product-texts";
import { CatalogPhotos } from "./catalog-photos";
import { FlatSketchView } from "@/components/flat-sketch-view";
import { ProductPhoto } from "./product-photo";
import { readFlatSketch } from "@alinhavo/export/flat-sketch";
import {
  consumptionSource,
  crossGrainNote,
  otherRolesNote,
  meters,
  money,
  readOperationalSequence,
  readPilotMeasurements,
  summarizeOperationalCost,
  techPackStageLabel,
  hasCutGrade,
  stageMissingText,
  patternShrinkageText,
  pilotFields,
  techPackStageInfo,
  wasteAlertText,
} from "@alinhavo/export/tech-pack";
import { formatMoney } from "@/lib/money";
import {
  formatEfficiency,
  formatMeters,
  formatPerGarment,
} from "@/lib/encaixe/marker";
import { isMainFabricMarker, lastMainFabricMarker, MARKER_ROLE_COLUMN, markerRoleLabel } from "@/lib/encaixe/marker-role";
import { formatCm } from "@/lib/units";
import { formatDate } from "@/lib/prova/approval";
import { ApprovalsList } from "../../moldes/[patternId]/approvals-list";
import { TrackingShare } from "@/components/tracking-share";
import { activeTrackingLinks } from "../../tracking-links";
import { shrinkageWarning } from "@/lib/fittings";
import { openItemsText } from "@/lib/fitting-requests";
import { sealCheck } from "@/lib/seal-check";
import { FittingsView } from "./fittings-view";
import { NO_ADJUSTMENTS } from "@/lib/fitting-diary";
import { loadDiaryAdjustments, loadFittingBlocks } from "@/lib/fitting-proofs-read";
import { ColorwaysSection } from "./colorways-view";
import { MinuteCostForm } from "@/app/painel/[orgId]/configuracoes/settings-forms";
import { SubcontractLotsSection } from "./subcontract-view";
import { ProductionOrdersSection } from "./production-orders-section";
import { HiddenPieceCostCard, PieceCostCard } from "./piece-cost-card";
import { RememberedDetails } from "@/components/remembered-details";
import { packCost } from "@/lib/pack-cost";
import { productConsumption, productPackMarker, productPieceCost } from "@/lib/product-piece-cost";
import { readLastPack, readProductValues, readTechPacks, withPrices } from "@/lib/product-values";
import { HIDDEN_VALUE } from "@/lib/member-access";

/** A IA roda numa ação desta página: até 4 min no pior caso (AI_TEXT_REQUEST, com a reserva). */
export const maxDuration = 300;

type Props = PageProps<"/painel/[orgId]/produtos/[productId]">;

/** Abas do produto: cada uma com endereço próprio (`?aba=`). */
const TABS = [
  { id: "resumo", label: "Resumo" },
  { id: "provas", label: "Provas" },
  { id: "materiais", label: "Materiais" },
  { id: "producao", label: "Produção" },
  { id: "aprovacoes", label: "Aprovações" },
  { id: "comentarios", label: "Comentários" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const NO_VALUES = { sewing_cents: null, laundry_cents: null, target_price_cents: null, cost_ceiling_cents: null };

export default function ProdutoPage({ params, searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo produto…" />}>
      <Produto params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Produto em abas: Resumo (foto, estágio, prazo, molde, textos e fotos de catálogo), Materiais (custo da peça
 * no topo; o básico para custear: tecido, aviamentos, custos e sequência operacional; o avançado recolhido:
 * mix e preço-alvo, reedição, banca e briefings), Produção (variantes de cor, OPs, facção, encaixe e ficha
 * técnica), Aprovações do molde e Comentários.
 */
async function Produto({
  params,
  searchParams,
}: Pick<Props, "params" | "searchParams">) {
  const { orgId, productId } = await params;
  if (!isUuid(orgId) || !isUuid(productId)) notFound();
  const aba = (await searchParams).aba;
  const tab: Tab = TABS.some((t) => t.id === aba) ? (aba as Tab) : "resumo";
  const back = `/painel/${orgId}/produtos/${productId}`;
  const user = await requireUser(back);
  const supabase = await createClient();

  const [prodRes, member, plan, patRes] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, reference, name, status, pattern_id, fabric_id, collection_id, sales_description, technical_description, due_on, photo_path, waste_pct, sealed_at, mix_tier, reissued_from_product_id, pilot_consumption_m, pilot_measurements, sourcing_mode, sketch_board_decision, surface_briefing, laundry_briefing, operational_sequence, updated_at, collections(name)",
      )
      .eq("id", productId)
      .eq("org_id", orgId)
      .maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    supabase
      .from("patterns")
      .select("id, name, current_version, block_of")
      .eq("org_id", orgId)
      .is("archived_at", null)
      .order("name"),
  ]);
  const p = prodRes.data;
  if (!p) notFound();
  const patterns = patRes.data ?? [];
  const pattern = patterns.find((m) => m.id === p.pattern_id) ?? null;
  const canEdit = canEditProducts(member, plan);
  const collection = p.collections as unknown as { name: string } | null;
  // Valores em reais só pelas funções do banco (Fase 18.5); sem "Ver valores" nada é lido (`values` null).
  const seeValues = canSeeValues(member);
  const values = seeValues ? await readProductValues(supabase, orgId, p) : null;
  // Formulário aberto com o valor em branco por falha apagaria o que está gravado: a página inteira para.
  if (values === "falhou") throw new Error("Produto: a leitura dos valores falhou.");
  const { sewing_cents: sewingCents, laundry_cents: laundryCents, target_price_cents: targetPriceCents, cost_ceiling_cents: costCeilingCents } = values?.product ?? NO_VALUES;
  const collectionCeilingCents = values?.collectionCeilingCents ?? null;
  const minuteCostCents = values?.minuteCostCents ?? null;

  const { data: allLinks } = await supabase
    .from("products")
    .select("id, reference, name, pattern_id, fabric_id")
    .eq("org_id", orgId);
  const takenBy = new Map(
    (allLinks ?? [])
      .filter((x) => x.pattern_id !== null)
      .map((x) => [x.pattern_id!, x.id]),
  );
  const candidateReissueProducts = (allLinks ?? []).filter((x) => x.id !== p.id);
  const originalProduct = p.reissued_from_product_id
    ? (allLinks ?? []).find((x) => x.id === p.reissued_from_product_id) ?? null
    : null;
  const reissuedFabricChanged = Boolean(originalProduct && originalProduct.fabric_id !== p.fabric_id);
  const { data: last } = pattern
    ? await supabase
        .from("approvals")
        .select("status")
        .eq("pattern_id", pattern.id)
        .eq("org_id", orgId)
        .order("created_at", { ascending: false })
        .limit(1)
    : { data: [] as { status: "pendente" | "aprovado" | "ajustes" }[] };
  const latest = last?.[0]?.status ?? null;
  const [tracking, { data: orgRow }] = await Promise.all([
    canEdit
      ? activeTrackingLinks(supabase, "produto", p.id)
      : Promise.resolve([]),
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
  ]);
  const orgName = orgRow?.name ?? "";
  const operationalSequence = readOperationalSequence(p.operational_sequence);
  const opSummary = summarizeOperationalCost(operationalSequence, minuteCostCents, sewingCents);

  const [
    fabRes,
    trimRes,
    packRes,
    commentRes,
    teamRes,
    aiRes,
    photoUseRes,
    textLimitRes,
    photoLimitRes,
    fittingsRes,
    sealsRes,
    colorwaysRes,
    subcontractRes,
    virtualRes,
    contractorsRes,
    ordersRes,
    markerListRes,
    overridesRes,
    openAdjustments,
  ] = await Promise.all([
    supabase
      .from("fabrics")
      .select("id, name, composition, width_mm, weight_gsm, shrinkage_warp_pct, shrinkage_weft_pct, selvage_mm, tubular")
      .eq("org_id", orgId)
      .order("name"),
    supabase
      .from("product_trims")
      .select("id, name, quantity, unit")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("position")
      .order("created_at"),
    supabase
      .from("tech_packs")
      .select("id, number, pattern_version, created_at")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("number", { ascending: false })
      .limit(10),
    supabase
      .from("comments")
      .select("id, author, body, created_at")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("created_at")
      .limit(200),
    supabase.rpc("org_team", { p_org_id: orgId }),
    supabase.rpc("ai_generations_this_month", { p_org_id: orgId }),
    supabase.rpc("ai_generations_this_month", {
      p_org_id: orgId,
      p_kind: "foto_catalogo",
    }),
    supabase.rpc("ai_limit_for", { p_org_id: orgId, p_kind: "textos_produto" }),
    supabase.rpc("ai_limit_for", { p_org_id: orgId, p_kind: "foto_catalogo" }),
    supabase
      .from("product_fittings")
      .select("id, org_id, product_id, number, fitted_on, fitted_by, size, grain_note, hang_note, line_note, balance_note, ease_note, donning_note, note, result, photos, created_at, updated_at")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("number"),
    supabase
      .from("product_seals")
      .select("id, org_id, product_id, revision, action, reason, tech_pack_id, pattern_version, created_by, created_at")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("revision"),
    supabase
      .from("product_colorways")
      .select("id, name, color_hex, main_fabric, lining, zipper, bias_tape, thread, care_warnings, quantities, lab_dip_status, strike_off_status, homologation_notes")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("position")
      .order("created_at"),
    supabase
      .from("product_subcontract_lots")
      .select("id, number, contractor_id, second_quality_pct, contractor_name, colorway_name, sent_on, due_on, returned_on, status, sent_quantities, returned_first_qty, returned_second_qty, lost_qty, received_quantities, returned_by_size, declared_at, return_checked_at, seam_notes, return_notes")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("number", { ascending: false }),
    // Provas virtuais (Fase 10.3): rodadas da Prova 3D, fora do limite de 3 e do lacre.
    supabase
      .from("product_virtual_fittings")
      .select("id, org_id, product_id, number, pattern_id, pattern_version, size, setup, grain_note, hang_note, line_note, balance_note, ease_note, donning_note, note, photos, video_path, fitted_by, created_at")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("number"),
    // Facções ativas para a remessa nova (Fase 11.7).
    supabase.from("contractors").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    // Ordens de produção do produto (Fase 11.8).
    supabase
      .from("production_orders")
      .select("id, number, stage, colorway_name, quantities, due_on, marker_id")
      .eq("org_id", orgId)
      .eq("product_id", p.id)
      .order("number", { ascending: false }),
    supabase
      .from("markers")
      .select(`id, product_id, number, pattern_version, width_mm, used_width_mm, length_mm, efficiency, demand, cross_grain_pieces, ${MARKER_ROLE_COLUMN}`)
      .eq("org_id", orgId)
      .eq("product_id", p.id)
      .order("number", { ascending: false }),
    // Exceções registradas: no lacre (Fase 13.3), na produção sem a piloto (Fase 13.4) e na baixa de rolo estreito (Fase 13.5).
    supabase
      .from("process_overrides")
      .select("id, org_id, kind, product_id, order_id, reason, details, created_by, created_at")
      .eq("org_id", orgId)
      .eq("product_id", p.id)
      .order("created_at"),
    // Ajustes da prova em aberto (Fase 21.2): só o número.
    supabase.from("fitting_request_items").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("product_id", p.id).eq("status", "aberto"),
  ]);
  // Medidas da peça pronta (Fase 12.11): a tabela ao vivo, pela versão atual do molde.
  const chartFabric = (fabRes.data ?? []).find((f) => f.id === p.fabric_id) ?? null;
  const pilot = readPilotMeasurements(p.pilot_measurements);
  // Na aba Provas, o lacre compara a piloto com o molde (Fase 13.3).
  const needsChart = tab === "materiais" || (tab === "provas" && pilot !== null && !p.sealed_at);
  const chartRead = needsChart && pattern ? await readGarmentChart(supabase, orgId, pattern, chartFabric, p.pilot_measurements) : null;
  const garmentChart = chartRead?.chart ?? null;
  const productOrders = ordersRes.data ?? [];
  const markerList = markerListRes.data ?? [];
  const contractorOptions = contractorsRes.data ?? [];
  // Só a informação de que há chave (nunca a chave) vai para a tela.
  const route = aiTextRoute();
  const aiReady = (route.claude !== null && route.claude !== "endereco-invalido") || route.openai;
  // O cartão do Encaixe mostra o último de qualquer matéria-prima; a Ordem de Corte usa o do tecido principal.
  const lastMarker = markerList[0] ?? null;
  const cutMarker = lastMainFabricMarker(markerList);
  const names = Object.fromEntries(
    (teamRes.data ?? []).map((m) => [
      m.user_id,
      [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email,
    ]),
  );
  const fabrics = fabRes.data ?? [];
  const trims = trimRes.data ?? [];
  const pricedTrims = values ? withPrices(trims, values.trimPrices) : null;
  if (tab === "materiais" && (fabRes.error || trimRes.error || pricedTrims === "falhou")) throw new Error("Produto: a leitura dos materiais falhou.");
  // Sem "Ver valores" a ficha chega sem eles, com `valuesHidden`. Só na aba que a mostra: o desenho pesa.
  const packs = packRes.data ?? [];
  const [packData, lastPack] = await Promise.all([
    tab === "producao" ? readTechPacks(supabase, orgId, packs.map((t) => t.id)) : null,
    tab === "materiais" ? readLastPack(supabase, orgId, p.id) : null,
  ]);
  if (packData === "falhou" || lastPack === "falhou" || (packData && packRes.error)) throw new Error("Produto: a leitura das fichas falhou.");
  const latestPack = packs[0] ? (packData?.get(packs[0].id) ?? null) : null;
  const fittingsRaw = fittingsRes.data ?? [];
  const openAdjustmentsCount = openAdjustments.count ?? 0;
  const virtualRaw = virtualRes.data ?? [];
  const seals = sealsRes.data ?? [];
  // Valor e contato das remessas pelas funções do banco (Fase 18.5); sem "Ver valores" o valor nem é lido.
  const [lotRates, lotContacts] = await Promise.all([
    seeValues ? readRates(supabase, orgId, p.id) : null,
    readLotContacts(supabase, orgId, p.id),
  ]);
  const lotRows = subcontractRes.data ?? [];
  const pricedLots = lotRates === null ? null : withRates(lotRows, lotRates);
  if (pricedLots === "falhou" || lotContacts === "falhou") throw new Error("Produto: a leitura das remessas falhou.");
  const subcontractLots = lotRows.map((l, i) =>
    subcontractLotItem(l, { contact: lotContacts.get(l.id) ?? null, rateCents: pricedLots?.[i]!.rate_cents ?? null, rateHidden: pricedLots === null }),
  );
  const colorways = (colorwaysRes.data ?? []).map((cw) => ({
    id: cw.id,
    name: cw.name,
    colorHex: cw.color_hex,
    mainFabric: cw.main_fabric,
    lining: cw.lining,
    zipper: cw.zipper,
    biasTape: cw.bias_tape,
    thread: cw.thread,
    careWarnings: cw.care_warnings,
    labDipStatus: cw.lab_dip_status,
    strikeOffStatus: cw.strike_off_status,
    homologationNotes: cw.homologation_notes,
    quantities:
      typeof cw.quantities === "object" && cw.quantities && !Array.isArray(cw.quantities)
        ? sortSizeCounts(Object.fromEntries(Object.entries(cw.quantities as Record<string, unknown>).map(([k, v]) => [k, Math.max(0, Math.trunc(Number(v) || 0))])))
        : {},
  }));
  const fabric = fabrics.find((x) => x.id === p.fabric_id) ?? null;
  // O mesmo risco que a ficha usaria (generateTechPack): tecido principal, versão atual do molde, na largura do tecido ou de uma OP.
  const packMarker = productPackMarker(pattern, fabric, markerList, productOrders);
  // Custo da peça no topo de Materiais: a conta da ficha que sairia agora (Fase 13.11). O molde vem da tabela da peça pronta.
  const costSources = { doc: chartRead?.doc ?? null, packMarker, lastPack };
  const cost =
    values && pricedTrims && pricedTrims !== "falhou"
      ? productPieceCost({
          ...costSources,
          product: { ...p, ...values.product },
          fabric: fabric && values.fabric ? { ...fabric, ...values.fabric } : null,
          trims: pricedTrims,
          minuteCostCents,
        })
      : null;
  const shrinkWarn = shrinkageWarning(fabric);
  const sealed = Boolean(p.sealed_at);
  const cutGrade = hasCutGrade(colorways);
  const stageFacts = { status: p.status, markerUsable: packMarker !== null, cutGrade, fitted: fittingsRaw.length > 0 };
  const stageInfo = techPackStageInfo({ ...stageFacts, sealedAt: p.sealed_at });
  const lastSeal = seals.filter((s) => s.action === "lacre").at(-1);
  // Lacres de antes da Fase 13.3 não guardam a versão do molde: vale a da ficha.
  const sealedPackVer = lastSeal?.pattern_version ?? packs.find((pk) => pk.id === lastSeal?.tech_pack_id)?.pattern_version ?? null;
  // O que sai se lacrar agora: a mesma conta da ficha, já com o lacre.
  const sealOutcome = {
    hasPattern: Boolean(pattern && pattern.current_version > 0),
    missing: stageMissingText(techPackStageInfo({ ...stageFacts, sealedAt: "agora" }).missing),
    gradeMissing: !cutGrade,
  };
  const patternChangedAfterSeal = Boolean(sealed && pattern && sealedPackVer !== null && pattern.current_version > sealedPackVer);
  const virtualFittings = await Promise.all(
    virtualRaw.map(async (f) => ({
      ...f,
      photoUrls:
        tab === "provas" && f.photos.length > 0
          ? await Promise.all(
              f.photos.map(async (path) => {
                const { data } = await supabase.storage.from("provas-virtuais").createSignedUrl(path, 3600);
                return { path, url: data?.signedUrl ?? null };
              }),
            )
          : [],
      // Vídeo 360° da rodada (Fase 10.5): endereço assinado de 1 h, como as capturas.
      videoUrl:
        tab === "provas" && f.video_path
          ? ((await supabase.storage.from("provas-virtuais-video").createSignedUrl(f.video_path, 3600)).data?.signedUrl ?? null)
          : null,
    })),
  );
  const fittings = await Promise.all(
    fittingsRaw.map(async (f) => ({
      ...f,
      photoUrls:
        tab === "provas" && f.photos.length > 0
          ? await Promise.all(
              f.photos.map(async (path) => {
                const { data } = await supabase.storage.from("provas").createSignedUrl(path, 3600);
                return { path, url: data?.signedUrl ?? null };
              }),
            )
          : [],
    })),
  );
  // Aba Provas (Fase 21.3): o que o formulário precisa do molde e os ajustes de cada rodada.
  const [fittingBlocks, fittingAdjustments] =
    tab === "provas"
      ? await Promise.all([
          canEdit ? loadFittingBlocks(supabase, orgId, pattern, patterns) : [],
          loadDiaryAdjustments(supabase, orgId, p.id),
        ])
      : [[], NO_ADJUSTMENTS];
  const fileBase = productFileBase(p);
  const lastPackSizes = latestPack?.data.pattern?.sizes;
  const packSizes = lastPackSizes?.length ? lastPackSizes : null;
  const sizesMarker = cutMarker ?? lastMarker;
  // A grade é a do molde de agora (Fase 20.3); sem ele, a da última ficha ou a do risco.
  const patternRead = tab === "producao" && pattern ? await loadPatternSizes(supabase, orgId, [pattern.id], patterns) : null;
  const patternSizes = (pattern && patternRead?.sizes.get(pattern.id)) || null;
  const baseSizes = patternSizes ?? packSizes ?? Object.keys(readSizeCounts(sizesMarker?.demand));
  // Mais o que já tem peça nas cores e nas remessas: um tamanho fora da lista sumiria da tela e do total.
  const variantSizes = orderGrade(baseSizes, ...colorways.map((c) => c.quantities), ...subcontractLots.map((l) => l.sentQuantities));
  // O que falta para produzir (Fase 13.4): confirma antes de mudar e, sem a piloto lacrada, pede o motivo.
  const pilotMissing = isPilotMissing(p);
  const gate = statusGate({ ...p, orders: productOrders.length, colorways: colorways.length, markers: markerList.filter(isMainFabricMarker).length });
  const readiness = gate.missing;
  // Com prova física registrada, o status atrasado tem o seu próprio aviso (Fase 13.6).
  const behindFitting = isStatusBehindFitting(p.status, fittingsRaw.length);
  const suggested = canEdit ? (suggestedStatus(p.status, latest, pilotMissing) ?? (behindFitting ? "prova" : null)) : null;
  const overrides = overridesRes.data ?? [];
  const colorwaySharedProps = {
    orgId,
    productId: p.id,
    canEdit,
    sealed,
    sizes: variantSizes,
    colorways,
    productMeta: {
      reference: p.reference,
      name: p.name,
      collection: collection?.name ?? null,
      sealedAt: p.sealed_at,
      boughtReady: p.sourcing_mode === "private_label",
      fileBase,
    },
    patternMeta: pattern ? { name: pattern.name, version: pattern.current_version, sizes: variantSizes } : null,
    fabricMeta: fabric
      ? {
          name: fabric.name,
          composition: fabric.composition ?? null,
          widthMm: fabric.width_mm,
          weightGsm: fabric.weight_gsm ?? null,
          selvageMm: fabric.selvage_mm != null && !fabric.tubular ? Number(fabric.selvage_mm) : null,
          shrinkageWarpPct: fabric.shrinkage_warp_pct != null ? Number(fabric.shrinkage_warp_pct) : null,
          shrinkageWeftPct: fabric.shrinkage_weft_pct != null ? Number(fabric.shrinkage_weft_pct) : null,
        }
      : null,
    markerMeta: cutMarker
      ? {
          number: cutMarker.number,
          widthMm: cutMarker.width_mm,
          usedWidthMm: cutMarker.used_width_mm,
          lengthMm: Number(cutMarker.length_mm),
          efficiency: Number(cutMarker.efficiency),
          crossGrainPieces: cutMarker.cross_grain_pieces,
        }
      : null,
    markerDemand: cutMarker ? readSizeCounts(cutMarker.demand) : null,
  };

  return (
    <div className="space-y-8">
      <PageHeader
        trail={[
          { label: "Coleções", href: `/painel/${orgId}/colecoes` },
          ...(p.collection_id
            ? [
                {
                  label: collection?.name ?? "Coleção",
                  href: `/painel/${orgId}/colecoes/${p.collection_id}`,
                },
              ]
            : []),
          { label: p.name },
        ]}
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            {p.reference && <span>{p.reference}</span>}
            <span className={ui.tag} data-product-status={p.status}>
              {PRODUCT_STATUS_LABEL[p.status]}
            </span>
            {sealed && (
              <span className={ui.tag} data-product-sealed>
                Piloto lacrada
              </span>
            )}
            {openAdjustmentsCount > 0 &&
              (pattern ? (
                <Link href={`/painel/${orgId}/moldes/${pattern.id}#ajustes-da-prova`} className={ui.tagAlert} data-open-adjustments>
                  {openItemsText(openAdjustmentsCount)}
                </Link>
              ) : (
                <span className={ui.tagAlert} data-open-adjustments>
                  {openItemsText(openAdjustmentsCount)}
                </span>
              ))}
            {openAdjustments.error && <span className={ui.tag}>Não deu para ler os ajustes da prova</span>}
            {p.mix_tier && (
              <span className={ui.tag} data-product-mix={p.mix_tier}>
                {PRODUCT_MIX_LABEL[p.mix_tier]}
              </span>
            )}
            {targetPriceCents != null && (
              <span className="font-mono text-xs text-tinta-suave" data-product-target-price>
                alvo {formatMoney(targetPriceCents)}
              </span>
            )}
            {p.due_on && (
              <DueChip
                due={{
                  label: formatDay(p.due_on),
                  state:
                    (isDiscarded(p) ? null : productDueState(p.due_on, p.status, todayInBrazil())) ??
                    "futura",
                }}
              />
            )}
          </span>
        }
        title={p.name}
        actions={
          canEdit ? (
            <TrackingShare
              orgId={orgId}
              kind="produto"
              targetId={p.id}
              title={p.name}
              orgName={orgName}
              back={back}
              links={tracking}
            />
          ) : undefined
        }
      />

      {!planAllows(plan, "colecao") && <PlanLock feature="colecao" />}

      {suggested && (
        <form
          action={acceptSuggestedStatus}
          className={`${ui.success} flex flex-wrap items-center justify-between gap-2 text-sm`}
          data-suggest={suggested}
        >
          <input type="hidden" name="orgId" value={orgId} />
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="productId" value={p.id} />
          <input type="hidden" name="status" value={suggested} />
          <span>
            {suggested === "prova"
              ? behindFitting
                ? `Já há prova registrada no diário, mas o produto ainda está em ${PRODUCT_STATUS_LABEL[p.status]}.`
                : "A cliente aprovou o molde no 3D. Falta provar e lacrar a piloto."
              : "A cliente aprovou o molde. Marcar o produto como aprovado?"}
          </span>
          <SubmitButton variant="ghost" pendingText={suggested === "prova" ? "Mandando…" : "Marcando…"}>
            {suggested === "prova" ? (behindFitting ? "Mudar para Prova" : "Mandar para a prova") : "Marcar como aprovado"}
          </SubmitButton>
        </form>
      )}

      <PageTabs
        label="Seções do produto"
        current={tab}
        tabs={TABS.map((t) => ({
          id: t.id,
          label: t.label,
          href: t.id === "resumo" ? back : `${back}?aba=${t.id}`,
          count:
            t.id === "comentarios"
              ? (commentRes.data ?? []).length
              : t.id === "provas"
                ? fittingsRaw.length + virtualRaw.length || null
                : t.id === "materiais"
                  ? trims.length + (fabric ? 1 : 0) || null
                  : null,
        }))}
      />

      {tab === "resumo" && (
        <>
          <ProductPhoto
            orgId={orgId}
            productId={p.id}
            photoPath={p.photo_path}
            version={`${p.photo_path ?? ""}|${p.updated_at}`}
            canEdit={canEdit}
          />

          <section
            className={`${ui.card} space-y-4`}
            aria-label="Status e molde"
          >
            {canEdit && (
              <ProductStatusForm
                key={`status-${p.status}`}
                orgId={orgId}
                productId={p.id}
                back={back}
                status={p.status}
                gate={gate}
                label="Status"
              />
            )}
            {(p.status === "aprovado" || p.status === "producao") && readiness.length > 0 && (
              <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status" data-production-readiness>
                {p.status === "producao" ? "Em produção sem " : "Para produzir, ainda falta "}
                {readiness.join(", ")}. Está na{" "}
                <Link href={`${back}?aba=producao`} className={ui.link}>
                  aba Produção
                </Link>
                {pilotMissing && (
                  <>
                    ; a piloto se lacra na{" "}
                    <Link href={`${back}?aba=provas`} className={ui.link}>
                      aba Provas
                    </Link>
                  </>
                )}
                .
              </p>
            )}
            {canEdit && (
              <form
                key={`entrega-${p.due_on ?? ""}`}
                action={setProductDue}
                className="flex flex-wrap items-end gap-2"
              >
                <input type="hidden" name="orgId" value={orgId} />
                <input type="hidden" name="back" value={back} />
                <input type="hidden" name="productId" value={p.id} />
                <label className="block">
                  <span className={ui.label}>Data de entrega</span>
                  <input
                    name="due_on"
                    type="date"
                    defaultValue={p.due_on ?? ""}
                    className={ui.input}
                  />
                </label>
                <SubmitButton variant="ghost" pendingText="…">
                  Salvar prazo
                </SubmitButton>
              </form>
            )}
            <div className="space-y-2">
              <p className="text-sm">
                {pattern ? (
                  <>
                    Molde:{" "}
                    <Link
                      href={`/painel/${orgId}/moldes/${pattern.id}`}
                      className="underline"
                    >
                      {pattern.name}
                    </Link>{" "}
                    (versão {pattern.current_version})
                  </>
                ) : (
                  <span className="text-tinta-suave">
                    Nenhum molde ligado a este produto.
                  </span>
                )}
              </p>
              {canEdit && !sealed && (
                <form
                  key={`molde-${p.pattern_id ?? ""}`}
                  action={linkProductPattern}
                  className="flex flex-wrap items-end gap-2"
                >
                  <input type="hidden" name="orgId" value={orgId} />
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="productId" value={p.id} />
                  <label className="block">
                    <span className={ui.label}>Ligar a um molde</span>
                    <select
                      name="patternId"
                      defaultValue={p.pattern_id ?? ""}
                      className={ui.input}
                    >
                      <option value="">Sem molde</option>
                      {patterns
                        .filter(
                          (m) =>
                            !takenBy.has(m.id) || takenBy.get(m.id) === p.id,
                        )
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <SubmitButton variant="ghost" pendingText="…">
                    Ligar
                  </SubmitButton>
                </form>
              )}
              {!pattern && canEditPatterns(member) && (
                <p className="text-xs text-tinta-suave">
                  Para começar um molde novo, crie em{" "}
                  <Link href={`/painel/${orgId}/moldes`} className="underline">
                    Moldes
                  </Link>{" "}
                  e ligue aqui.
                </p>
              )}
            </div>
          </section>

          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="textos"
            data-section="textos"
          >
            <h2 id="textos" className={ui.h2}>
              Textos do produto
            </h2>
            <ProductTexts
              orgId={orgId}
              productId={p.id}
              sales={p.sales_description}
              technical={p.technical_description}
              canEdit={canEdit}
              sealed={sealed}
              aiReady={aiReady}
              usedThisMonth={aiRes.data ?? 0}
              monthlyLimit={textLimitRes.data ?? undefined}
            />
          </section>

          <CatalogPhotos
            supabase={supabase}
            orgId={orgId}
            productId={p.id}
            provaHref={
              pattern && pattern.current_version > 0
                ? `/painel/${orgId}/moldes/${pattern.id}/prova`
                : null
            }
            canEdit={canEdit}
            usedThisMonth={photoUseRes.data ?? 0}
            monthlyLimit={photoLimitRes.data ?? undefined}
          />
        </>
      )}

      {tab === "provas" && (
        <TechPackAccess canSeeValues={seeValues}>
          <FittingsView
            orgId={orgId}
            productId={p.id}
            sealedAt={p.sealed_at}
            fittings={fittings}
            virtualFittings={virtualFittings}
            patternHref={p.pattern_id ? `/painel/${orgId}/moldes/${p.pattern_id}/prova` : null}
            seals={seals}
            names={names}
            userId={user.id}
            blocks={fittingBlocks}
            adjustments={fittingAdjustments}
            canEdit={canEdit}
            patternChangedAfterSeal={patternChangedAfterSeal}
            check={sealCheck(garmentChart, pilot)}
            outcome={sealOutcome}
            overrides={overrides.filter((o) => o.kind === "lacre_fora_tolerancia")}
          />
        </TechPackAccess>
      )}

      {tab === "materiais" && (
        <>
          {sealed && (
            <p className={`${ui.muted} text-xs`} data-sealed-notice>
              Piloto lacrada: tecido, aviamentos e custos operacionais estão congelados. Para alterar, destrave na aba Provas.
            </p>
          )}
          {shrinkWarn && (
            <p className={`${ui.error} text-xs`} role="status" data-shrinkage-warning>
              {shrinkWarn}
            </p>
          )}
          {cost ? (
            <PieceCostCard
              cost={cost}
              targetPriceCents={targetPriceCents}
              productCeilingCents={costCeilingCents}
              collectionCeilingCents={collectionCeilingCents}
            />
          ) : (
            <HiddenPieceCostCard consumption={productConsumption({ ...costSources, product: p, fabric })} />
          )}
          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="tecido"
            data-section="tecido"
          >
            <h2 id="tecido" className={ui.h2}>
              Tecido
            </h2>
            <p className="text-sm">
              {fabric ? (
                <>
                  <strong>{fabric.name}</strong>
                  {!fabric.width_mm && (
                    <span className="text-tinta-suave">
                      {" "}
                      · sem largura útil: a ficha não calcula metros
                    </span>
                  )}
                </>
              ) : (
                <span className="text-tinta-suave">Nenhum tecido ligado.</span>
              )}
            </p>
            {canEdit && !sealed && (
              <form
                key={`tecido-${p.fabric_id ?? ""}`}
                action={setProductFabric}
                className="flex flex-wrap items-end gap-2"
              >
                <input type="hidden" name="orgId" value={orgId} />
                <input type="hidden" name="productId" value={p.id} />
                <label className="block">
                  <span className={ui.label}>Tecido principal</span>
                  <select
                    name="fabricId"
                    defaultValue={p.fabric_id ?? ""}
                    className={ui.input}
                  >
                    <option value="">Nenhum</option>
                    {fabrics.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                <SubmitButton variant="ghost" pendingText="…">
                  Ligar tecido
                </SubmitButton>
                <Link
                  href={`/painel/${orgId}/tecidos`}
                  className="pb-2 text-xs text-tinta-suave underline"
                >
                  Cadastrar tecidos
                </Link>
              </form>
            )}
          </section>

          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="aviamentos"
            data-section="aviamentos"
          >
            <h2 id="aviamentos" className={ui.h2}>
              Aviamentos
            </h2>
            {trims.length === 0 ? (
              <p className={ui.muted}>Nenhum aviamento ainda.</p>
            ) : (
              <ul className="divide-y divide-tinta/10 text-sm" data-trims>
                {trims.map((t) => {
                  const price = values?.trimPrices.get(t.id);
                  return (
                    <li
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span>
                        {t.name} · {String(t.quantity).replace(".", ",")} {t.unit}
                        {price != null && (
                          <span className="text-tinta-suave">
                            {" "}
                            · {formatMoney(price)} cada
                          </span>
                        )}
                      </span>
                      {canEdit && !sealed && (
                        <form action={deleteTrim}>
                          <input type="hidden" name="orgId" value={orgId} />
                          <input type="hidden" name="productId" value={p.id} />
                          <input type="hidden" name="trimId" value={t.id} />
                          <SubmitButton variant="ghost" pendingText="…">
                            Tirar
                          </SubmitButton>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {!seeValues && trims.length > 0 && (
              <p className="text-xs text-tinta-suave" data-value-hidden>
                Preços: {HIDDEN_VALUE.toLowerCase()}.
              </p>
            )}
            {canEdit && !sealed && <TrimForm orgId={orgId} productId={p.id} canSeeValues={seeValues} />}
          </section>

          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="custos-operacionais"
            data-section="custos-operacionais"
          >
            <h2 id="custos-operacionais" className={ui.h2}>
              Custos operacionais (por peça)
            </h2>
            <p className="text-xs text-tinta-suave">
              Costura/facção, lavanderia/beneficiamento e perda de corte sobre o
              tecido entram no cálculo do custo industrial total na ficha
              técnica.
            </p>
            {canEdit && !sealed ? (
              <OperationsForm
                orgId={orgId}
                productId={p.id}
                canSeeValues={seeValues}
                sewingCents={sewingCents}
                laundryCents={laundryCents}
                wastePct={p.waste_pct}
              />
            ) : (
              <p className="text-sm text-tinta-suave">
                {[
                  !seeValues && `Costura e lavanderia: ${HIDDEN_VALUE.toLowerCase()}`,
                  sewingCents != null &&
                    `Costura: ${formatMoney(sewingCents)}`,
                  laundryCents != null &&
                    `Lavanderia: ${formatMoney(laundryCents)}`,
                  p.waste_pct != null &&
                    `Perda de corte: ${String(p.waste_pct).replace(".", ",")}%`,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Nenhum custo operacional informado."}
              </p>
            )}
          </section>

          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="sequencia-operacional"
            data-section="sequencia-operacional"
          >
            <h2 id="sequencia-operacional" className={ui.h2}>
              Sequência operacional de costura e minuto costurado
            </h2>
            <p className="text-xs text-tinta-suave">
              Cadastre a ordem das operações, a máquina (overloque, galoneira, reta, travete…), a margem de costura e o tempo padrão em minutos. A Sartelia soma o tempo total, calcula o custo de mão de obra pelo custo-minuto da fábrica e alerta quando o valor pago na facção está abaixo do custo-minuto.
            </p>
            {canEdit && !sealed ? (
              <OperationalSequenceForm
                orgId={orgId}
                productId={p.id}
                initialSteps={operationalSequence}
                canSeeValues={seeValues}
                minuteCostCents={minuteCostCents}
                sewingCents={sewingCents}
              />
            ) : operationalSequence.length === 0 ? (
              <p className={ui.muted}>Nenhuma etapa operacional cadastrada.</p>
            ) : (
              <div className="space-y-2 text-xs">
                <p className="text-tinta-suave">
                  Tempo padrão total: <strong>{String(opSummary.totalMinutes).replace(".", ",")} min</strong>
                  {!seeValues && ` · Custo pelo minuto costurado: ${HIDDEN_VALUE.toLowerCase()}`}
                  {opSummary.calculatedSewingCents != null && (
                    <>
                      {" · "}Custo pelo minuto costurado: <strong>{formatMoney(opSummary.calculatedSewingCents)}/peça</strong>
                    </>
                  )}
                </p>
                <ul className="divide-y divide-tinta/10 rounded border border-tinta/10 bg-papel/40">
                  {operationalSequence.map((st) => (
                    <li key={st.order} className="px-3 py-1.5">
                      <strong>{st.order}.</strong> {st.operation} · {st.machine}
                      {st.seamAllowanceCm != null ? ` · margem ${String(st.seamAllowanceCm).replace(".", ",")} cm` : ""} · <strong>{String(st.timeMinutes).replace(".", ",")} min</strong>
                      {st.notes ? ` (${st.notes})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {reissuedFabricChanged && fittingsRaw.length === 0 && !sealed && (
            <p className={`${ui.error} text-xs`} role="status">
              Reedição com troca de tecido: registre ao menos 1 prova de caimento na aba Provas antes de lacrar a piloto
              (detalhes no grupo Avançado).
            </p>
          )}
          <RememberedDetails
            storageKey="produto-materiais-avancado"
            summary="Avançado: mix e preço-alvo, reedição e consumo da piloto, banca e briefings"
          >
          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="mix-preco-alvo"
            data-section="mix-preco-alvo"
          >
            <h2 id="mix-preco-alvo" className={ui.h2}>
              Mix, preço-alvo e teto de custo
            </h2>
            <p className="text-xs text-tinta-suave">
              Classifique a peça na pirâmide da coleção (básico, elaborado ou
              fashion) e defina o preço-alvo de venda e o teto de custo
              industrial. Se deixar o teto em branco, vale o teto da coleção.
            </p>
            {canEdit ? (
              <MixPricingForm
                orgId={orgId}
                productId={p.id}
                canSeeValues={seeValues}
                mixTier={p.mix_tier}
                targetPriceCents={targetPriceCents}
                costCeilingCents={costCeilingCents}
                collectionCeilingCents={collectionCeilingCents}
              />
            ) : (
              <p className="text-sm text-tinta-suave">
                {[
                  p.mix_tier && `Categoria: ${PRODUCT_MIX_LABEL[p.mix_tier]}`,
                  !seeValues && `Preço-alvo e teto de custo: ${HIDDEN_VALUE.toLowerCase()}`,
                  targetPriceCents != null &&
                    `Preço-alvo: ${formatMoney(targetPriceCents)}`,
                  (costCeilingCents ?? collectionCeilingCents) != null &&
                    `Teto de custo: ${formatMoney((costCeilingCents ?? collectionCeilingCents)!)}`,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Nenhuma meta de mix ou preço-alvo informada."}
              </p>
            )}
          </section>
          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="reedicao-piloto"
            data-section="reedicao-piloto"
          >
            <h2 id="reedicao-piloto" className={ui.h2}>
              Reedição de modelo (carryover) e consumo da piloto
            </h2>
            <p className="text-xs text-tinta-suave">
              Vincule este modelo ao produto original quando for uma reedição de
              coleção anterior e informe o consumo linear medido no corte da
              peça-piloto para o comparativo em 3 estágios (estimado, piloto e
              encaixe). Se o tecido mudar em relação ao modelo original, o
              sistema exige ao menos 1 prova registrada antes de lacrar a piloto.
            </p>
            {reissuedFabricChanged && fittingsRaw.length === 0 && !sealed && (
              <p className={`${ui.error} text-xs`} role="status" data-reissue-fabric-warning>
                Este modelo é reedição de{" "}
                <strong>
                  {originalProduct?.reference ? `${originalProduct.reference} · ` : ""}
                  {originalProduct?.name}
                </strong>{" "}
                com troca de tecido: registre ao menos 1 prova de caimento na aba
                Provas antes de lacrar a piloto.
              </p>
            )}
            {canEdit && !sealed ? (
              <ReissueAndPilotForm
                orgId={orgId}
                productId={p.id}
                reissuedFromProductId={p.reissued_from_product_id}
                pilotConsumptionM={p.pilot_consumption_m != null ? Number(p.pilot_consumption_m) : null}
                candidateProducts={candidateReissueProducts}
              />
            ) : (
              <p className="text-sm text-tinta-suave">
                {[
                  originalProduct
                    ? `Reedição de: ${originalProduct.reference ? `${originalProduct.reference} · ` : ""}${originalProduct.name}${reissuedFabricChanged ? " (troca de tecido)" : ""}`
                    : "Modelo inédito",
                  p.pilot_consumption_m != null &&
                    `Consumo medido na piloto: ${String(Number(p.pilot_consumption_m)).replace(".", ",")} m/peça`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </section>

          <section className={`${ui.card} space-y-3`} aria-labelledby="peca-pronta" data-section="peca-pronta">
            <h2 id="peca-pronta" className={ui.h2}>
              Medidas da peça pronta
            </h2>
            <p className="text-xs text-tinta-suave">
              Saem do molde, na linha de costura e com as pences fechadas. São as medidas que a facção e o controle de qualidade
              conferem, e entram na próxima ficha técnica.
            </p>
            {garmentChart ? (
              <>
                <GarmentChartView chart={garmentChart} />
                {canEdit && !sealed && (
                  <PilotMeasurementsForm
                    orgId={orgId}
                    productId={p.id}
                    sizes={garmentChart.sizes}
                    rows={pilotFields(garmentChart)}
                    pilot={garmentChart.pilot ?? null}
                  />
                )}
              </>
            ) : (
              <p className={ui.muted}>
                {pattern && pattern.current_version > 0
                  ? "Nenhuma medida saiu deste molde: confira a posição das partes no corpo e as costuras no editor."
                  : "Ligue um molde com versão salva ao produto para ver a tabela."}
              </p>
            )}
          </section>

          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="briefing-banca"
            data-section="briefing-banca"
          >
            <h2 id="briefing-banca" className={ui.h2}>
              Banca de croquis e briefings para fornecedor
            </h2>
            <p className="text-xs text-tinta-suave">
              Registre a decisão da banca de croquis, se o modelo terá produção
              própria ou compra pronta (private label),
              e os briefings técnicos de superfície/estamparia e lavanderia que
              entram na ficha técnica.
            </p>
            {canEdit && !sealed ? (
              <BriefingAndBancaForm
                orgId={orgId}
                productId={p.id}
                sourcingMode={p.sourcing_mode}
                sketchBoardDecision={p.sketch_board_decision}
                surfaceBriefing={p.surface_briefing}
                laundryBriefing={p.laundry_briefing}
              />
            ) : (
              <div className="space-y-1 text-sm text-tinta-suave">
                <p>
                  <strong>{SKETCH_BOARD_DECISION_LABEL[p.sketch_board_decision]}</strong>
                  {" · "}
                  {SOURCING_MODE_LABEL[p.sourcing_mode]}
                </p>
                {p.surface_briefing && (
                  <p>
                    <strong className="text-tinta">Estampa / superfície:</strong>{" "}
                    {p.surface_briefing}
                  </p>
                )}
                {p.laundry_briefing && (
                  <p>
                    <strong className="text-tinta">Lavanderia:</strong>{" "}
                    {p.laundry_briefing}
                  </p>
                )}
              </div>
            )}
          </section>
          </RememberedDetails>
          <p className="text-xs text-tinta-suave" data-colorways-moved>
            As variantes de cor ficam na{" "}
            <Link href={`${back}?aba=producao`} className={ui.link}>
              aba Produção
            </Link>
            , junto das ordens de produção.
          </p>
        </>
      )}

      {tab === "producao" && (
        <>
          {shrinkWarn && (
            <p className={`${ui.error} text-xs`} role="status" data-shrinkage-warning>
              {shrinkWarn}
            </p>
          )}
          <ColorwaysSection {...colorwaySharedProps} />
          <ProductionOrdersSection
            orgId={orgId}
            orders={productOrders}
            productId={p.id}
            sizes={variantSizes}
            canCreate={canManageProduction(member, plan)}
            today={todayInBrazil()}
          />
          <PilotOverrides overrides={overrides} names={names} />
          <NarrowRollOverrides overrides={overrides} names={names} />
          {seeValues && minuteCostCents === null && (
            <section className={`${ui.card} space-y-3 border-linha/40`} aria-labelledby="falta-custo-minuto" data-missing-minute-cost>
              <h2 id="falta-custo-minuto" className={ui.h2}>
                Falta o custo-minuto da fábrica
              </h2>
              <p className="text-sm text-tinta-suave">
                Sem ele, o romaneio não avisa quando o valor pago à facção fica abaixo do custo da costura. A conta usa quatro números: despesas do mês
                (folha e fixos), costureiras, horas por mês e eficiência.
              </p>
              {member?.role === "owner" || member?.role === "admin" ? (
                <MinuteCostForm orgId={orgId} minuteCostCents={null} openCalculator />
              ) : (
                <p className={ui.muted}>Quem salva o custo-minuto é o dono ou um admin, em Configurações.</p>
              )}
            </section>
          )}
          <SubcontractLotsSection
            orgId={orgId}
            productId={p.id}
            canEdit={canManageLots(member, plan)}
            sizes={variantSizes}
            colorwayNames={colorways.map((c) => c.name)}
            canSeeValues={seeValues}
            defaultRateCents={sewingCents}
            totalSewingMinutes={opSummary.totalMinutes > 0 ? opSummary.totalMinutes : null}
            minuteCostCents={minuteCostCents}
            lots={subcontractLots}
            contractors={contractorOptions}
            orders={productOrders.filter((o) => o.stage !== "pronto" && o.stage !== "cancelada")}
            productMeta={{
              reference: p.reference,
              name: p.name,
              collection: collection?.name ?? null,
              fileBase,
            }}
          />
          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="encaixe"
            data-section="encaixe"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="encaixe" className={ui.h2}>
                Encaixe
              </h2>
              <Link href={`${back}/encaixe`} className={ui.buttonGhost}>
                {lastMarker || !canNest(member, plan)
                  ? "Abrir encaixe"
                  : "Encaixar"}
              </Link>
            </div>
            {lastMarker ? (
              <p className="text-sm" data-last-marker={lastMarker.number}>
                Último risco: <strong>nº {lastMarker.number}</strong>
                {markerRoleLabel(lastMarker) ? ` (${markerRoleLabel(lastMarker)})` : ""} ·{" "}
                {formatMeters(Number(lastMarker.length_mm))} em{" "}
                {formatCm(lastMarker.width_mm)} cm ·{" "}
                {formatEfficiency(Number(lastMarker.efficiency))} de
                aproveitamento ·{" "}
                {formatPerGarment(
                  Number(lastMarker.length_mm),
                  lastMarker.demand as Record<string, number>,
                )}{" "}
                por peça
                {pattern &&
                  lastMarker.pattern_version !== pattern.current_version && (
                    <span className="text-tinta-suave">
                      {" "}
                      · feito na versão {lastMarker.pattern_version} do molde
                    </span>
                  )}
              </p>
            ) : (
              <p className={ui.muted}>
                Nenhum risco salvo. O encaixe distribui as peças da grade na
                largura do tecido e mede o consumo real.
              </p>
            )}
          </section>

          <section
            className={`${ui.card} space-y-3`}
            aria-labelledby="ficha"
            data-section="ficha"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="ficha" className={ui.h2}>
                Ficha técnica
              </h2>
              <span className="rounded bg-tinta/10 px-2 py-0.5 text-xs font-medium" data-tech-pack-stage={stageInfo.stage}>
                {techPackStageLabel(stageInfo.stage, stageInfo.unfitted)}
              </span>
            </div>
            <p className="text-xs text-tinta-suave">
              Ficha técnica progressiva em 3 estágios: <strong>Desenvolvimento</strong> (molde, tecido e consumo estimado), <strong>Piloto</strong> (diário de provas e consumo medido na piloto) e <strong>Definitiva</strong> (piloto lacrada, risco do encaixe e grade de corte).
            </p>
            {stageInfo.stage === "piloto" && (
              <p className="text-sm font-medium" data-tech-pack-missing>
                {stageMissingText(stageInfo.missing)}
              </p>
            )}
            {canEdit && (
              <TechPackAccess canSeeValues={seeValues}>
                <GenerateTechPack
                  orgId={orgId}
                  productId={p.id}
                  disabledReason={
                    !pattern
                      ? "Ligue um molde para gerar a ficha."
                      : pattern.current_version === 0
                        ? "Salve uma versão do molde para gerar a ficha."
                        : null
                  }
                />
              </TechPackAccess>
            )}
            {(() => {
              const latestData = latestPack?.data ?? null;
              const baseSize = latestData?.pattern?.baseSize;
              const baseCost = packCost(latestData);
              // Sem os valores a ficha não diz o custo, e o teto não é conferido.
              const excess = latestPack?.valuesHidden ? null : costCeilingExcessCents(baseCost.cents, costCeilingCents, collectionCeilingCents);
              const cs = latestData?.consumptionStages;
              return (
                <>
                  {excess && (
                    <p
                      className={`${ui.error} text-xs`}
                      role="alert"
                      data-cost-ceiling-alert
                    >
                      {baseCost.complete ? "Custo industrial" : "Custo ainda parcial"} no tamanho-base ({baseSize}:{" "}
                      {formatMoney(baseCost.cents)}) estourou o teto de custo ({" "}
                      {formatMoney(excess.ceilingCents)}) em{" "}
                      <strong>{formatMoney(excess.excessCents)}</strong>.
                    </p>
                  )}
                  {cs && (cs.estimatedBaseMeters != null || cs.pilotMeters != null || cs.nestingBaseMeters != null) && (
                    <div
                      className="rounded-md border border-tinta/10 bg-papel/40 p-3 text-xs space-y-1"
                      data-consumption-stages
                    >
                      <p className="font-medium">
                        Consumo em 3 estágios (tamanho-base {baseSize})
                      </p>
                      <p className="text-tinta-suave">
                        1. Estimado (80%): <strong>{meters(cs.estimatedBaseMeters)}</strong> · 2. Corte da piloto: <strong>{meters(cs.pilotMeters)}</strong> · 3. Encaixe real: <strong>{meters(cs.nestingBaseMeters)}</strong>
                        {cs.nestingWastePct != null ? ` (desperdício no encaixe: ${String(cs.nestingWastePct).replace(".", ",")}% )` : ""}
                      </p>
                      {cs.highWasteAlert && (
                        <p className={`${ui.error} text-xs`} role="alert" data-high-waste-alert>
                          Alerta de desperdício: {wasteAlertText(cs)}. Avalie revisar o encaixe ou a largura do tecido.
                        </p>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
            {(() => {
              // Desenho técnico da ficha mais recente (fichas antigas não têm).
              const latestSketch = latestPack ? readFlatSketch(latestPack.data.sketch) : null;
              return latestSketch && latestSketch.views.length > 0 ? (
                <div className="rounded-md border border-tinta/10 bg-papel/40 p-3">
                  <p className="mb-2 text-xs font-medium">
                    Desenho técnico (ficha nº {packs[0]!.number})
                  </p>
                  <FlatSketchView sketch={latestSketch} />
                </div>
              ) : null;
            })()}
            {packs.length === 0 ? (
              <p className={ui.muted}>Nenhuma ficha gerada ainda.</p>
            ) : (
              <ul className="divide-y divide-tinta/10 text-sm" data-packs>
                {packs.map((pk) => {
                  const { data: d, valuesHidden } = packData!.get(pk.id)!;
                  const base = d.pattern?.baseSize;
                  const c = base ? d.consumption?.bySize?.[base] : undefined;
                  return (
                    <li
                      key={pk.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                      data-pack={pk.number}
                    >
                      <span>
                        <strong>Nº {pk.number}</strong> · molde versão{" "}
                        {pk.pattern_version} · {formatDate(pk.created_at)}
                        {c && (
                          <span className="block text-xs text-tinta-suave">
                            Tamanho {base}: {meters(c.meters)} de tecido (
                            {consumptionSource(d.consumption)}) ·{" "}
                            {valuesHidden ? `custo: ${HIDDEN_VALUE.toLowerCase()}` : `material ${money(d.materialCentsBySize?.[base!] ?? null)}`}
                            {d.operations?.totalCentsBySize?.[base!] !=
                              null && (
                              <>
                                {" "}
                                · custo industrial{" "}
                                {money(d.operations.totalCentsBySize[base!]!)}
                              </>
                            )}
                          </span>
                        )}
                        {d.consumption?.method === "nesting" && crossGrainNote(d.consumption.marker) && (
                          <span className="block text-xs text-linha" data-pack-cross-grain>
                            {crossGrainNote(d.consumption.marker)}
                          </span>
                        )}
                        {d.consumption && otherRolesNote(d.consumption) && (
                          <span className="block text-xs text-tinta-suave">{otherRolesNote(d.consumption)}</span>
                        )}
                        {patternShrinkageText(d) && (
                          <span
                            className={`block text-xs ${d.patternShrinkage?.matchesFabric === false ? "text-linha" : "text-tinta-suave"}`}
                            data-pack-shrinkage={d.patternShrinkage?.applied ? "compensado" : "sem"}
                          >
                            {patternShrinkageText(d)}
                          </span>
                        )}
                      </span>
                      <DownloadTechPack
                        data={d}
                        valuesHidden={valuesHidden}
                        number={pk.number}
                        fileName={`ficha-${fileBase}-${pk.number}.pdf`}
                      />
                      {d.garmentChart && (
                        <details className="w-full" data-pack-peca-pronta>
                          <summary className="cursor-pointer text-xs text-costura">Medidas da peça pronta</summary>
                          <div className="pt-2">
                            <GarmentChartView chart={d.garmentChart} />
                          </div>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {tab === "comentarios" && (
        <Comments
          orgId={orgId}
          productId={p.id}
          me={user.id}
          moderator={member?.role === "owner" || member?.role === "admin"}
          names={names}
          initial={commentRes.data ?? []}
          locked={planAllows(plan, "colecao") ? null : PLAN_LOCK_TEXT.colecao}
        />
      )}

      {tab === "aprovacoes" &&
        (pattern ? (
          <ApprovalsList
            supabase={supabase}
            orgId={orgId}
            patternId={pattern.id}
            canEdit={canRequestApproval(member) && planAllows(plan, "aprovacao")}
          />
        ) : (
          <p className={ui.muted} data-section="aprovacoes">
            Ligue um molde na aba Resumo para pedir aprovação à cliente pela
            Prova 3D.
          </p>
        ))}
    </div>
  );
}
