"use server";

import { otherBlockDocument } from "@/lib/pattern-blocks";
import { readPilotForm } from "@/lib/pilot-measurements";
import { buildTechPack, readPilotMeasurements } from "@alinhavo/export/tech-pack";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { generateProductTexts } from "@/lib/ai/generate-texts";
import { getAiClient } from "@/lib/ai/client";
import { getOpenAiTextProvider } from "@/lib/ai/openai-client";
import { productFacts, SALES_MAX, TECHNICAL_MAX } from "@/lib/ai/product-text";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { MARKER_ROLE_COLUMN, techPackMarker } from "@/lib/encaixe/marker-role";
import { isHomologationStatus, isSketchBoardDecision, isSourcingMode } from "@/lib/collection";
import { canSeeValues, getMember } from "@/lib/org-access";
import { loadProductSources, loadTechPackSources } from "@/lib/product-sources";
import { mixPricingUpdate, operationsUpdate, sequenceUpdate, trimInsert, trimPriceUpdate } from "@/lib/product-writes";
import { isUuid } from "@/lib/ids";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { noAccessText, TECH_PACK_NEEDS_VALUES } from "@/lib/member-access";

// Permissão de verdade: RLS e create_tech_pack (owner, admin, modelista e estilista).

const NO_PERMISSION = noAccessText("colecao");

async function ctx(orgId: unknown, productId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(productId)) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  return { supabase: await createClient(), userId: user.id, orgId, productId, path: `/painel/${orgId}/produtos/${productId}` };
}

/** O banco confere de novo; aqui decide quais colunas vão no pedido. */
const seesValues = async (c: NonNullable<Awaited<ReturnType<typeof ctx>>>) => canSeeValues(await getMember(c.supabase, c.orgId, c.userId));

export async function setProductFabric(formData: FormData) {
  const c = await ctx(formData.get("orgId"), formData.get("productId"));
  const raw = formData.get("fabricId");
  const fabricId = raw === "" || raw === null ? null : isUuid(raw) ? raw : undefined;
  if (!c || fabricId === undefined) return;
  await c.supabase.from("products").update({ fabric_id: fabricId }).eq("id", c.productId).eq("org_id", c.orgId);
  revalidatePath(c.path);
}

export async function updateProductOperations(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const read = operationsUpdate(formData, await seesValues(c));
  if ("error" in read) return read;
  const { error } = await c.supabase.from("products").update(read.values).eq("id", productId).eq("org_id", orgId);
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar os custos operacionais." }) };
  revalidatePath(c.path);
  return { ok: `${"sewing_cents" in read.values ? "Custos operacionais salvos" : "Perda de corte salva"} para a próxima ficha técnica.` };
}

export async function updateProductMixPricing(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const read = mixPricingUpdate(formData, await seesValues(c));
  if ("error" in read) return read;
  const { error } = await c.supabase.from("products").update(read.values).eq("id", productId).eq("org_id", orgId);
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar o mix e o preço-alvo." }) };
  revalidatePath(c.path);
  return { ok: "target_price_cents" in read.values ? "Mix, preço-alvo e teto de custo salvos." : "Categoria no mix salva." };
}

export async function updateProductReissueAndPilot(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const reissuedRaw = String(formData.get("reissued_from_product_id") ?? "").trim();
  const reissuedFromProductId = reissuedRaw === "" ? null : isUuid(reissuedRaw) ? reissuedRaw : undefined;
  if (reissuedFromProductId === undefined || reissuedFromProductId === productId) {
    return { error: "Modelo de origem inválido." };
  }
  const pilotRaw = String(formData.get("pilot_consumption_m") ?? "").trim().replace(",", ".");
  const pilotConsumptionM = pilotRaw === "" ? null : /^\d+(\.\d+)?$/.test(pilotRaw) ? Number(pilotRaw) : Number.NaN;
  if (pilotConsumptionM !== null && (!Number.isFinite(pilotConsumptionM) || pilotConsumptionM <= 0 || pilotConsumptionM > 50)) {
    return { error: "Consumo da piloto inválido (informe metros entre 0,01 e 50, ex.: 1,35)." };
  }
  const inheritBox = formData.get("inherit_box") === "1" && reissuedFromProductId !== null;
  const { error } = await c.supabase
    .from("products")
    .update({
      reissued_from_product_id: reissuedFromProductId,
      pilot_consumption_m: pilotConsumptionM === null ? null : Math.round(pilotConsumptionM * 1000) / 1000,
    })
    .eq("id", productId)
    .eq("org_id", orgId);
  if (error) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a reedição e o consumo da piloto." }) };
  }
  // A cópia é do banco (Fase 18.5): leva os custos e os preços também quando quem pede não os vê.
  let inheritedNote = "";
  if (inheritBox && reissuedFromProductId) {
    const { data: trims, error: boxError } = await c.supabase.rpc("inherit_product_box", { p_product_id: productId, p_from_product_id: reissuedFromProductId });
    if (boxError) {
      revalidatePath(c.path);
      const why = dbErrorMessage(boxError, { noPermission: NO_PERMISSION, fallback: "Tente de novo." });
      return { error: `A reedição e o consumo da piloto foram salvos, mas não foi possível herdar da caixa. ${why}` };
    }
    inheritedNote = ` Herdados da caixa: custos operacionais${trims ? ` e ${trims} aviamento(s)` : ""}.`;
  }
  revalidatePath(c.path);
  return { ok: `Reedição e consumo medido na piloto salvos.${inheritedNote}` };
}

export async function updateProductBriefingAndBanca(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const sourcingRaw = String(formData.get("sourcing_mode") ?? "propria").trim();
  const decisionRaw = String(formData.get("sketch_board_decision") ?? "pendente").trim();
  const surfaceBriefing = String(formData.get("surface_briefing") ?? "").trim();
  const laundryBriefing = String(formData.get("laundry_briefing") ?? "").trim();
  if (!isSourcingMode(sourcingRaw)) return { error: "Escolha a origem de produção (própria ou private label)." };
  if (!isSketchBoardDecision(decisionRaw)) return { error: "Escolha a situação na banca de croquis." };
  if (surfaceBriefing.length > 3000) return { error: "O briefing de superfície/estampa pode ter até 3000 caracteres." };
  if (laundryBriefing.length > 3000) return { error: "O briefing de lavanderia pode ter até 3000 caracteres." };
  const { error } = await c.supabase
    .from("products")
    .update({
      sourcing_mode: sourcingRaw,
      sketch_board_decision: decisionRaw,
      surface_briefing: surfaceBriefing || null,
      laundry_briefing: laundryBriefing || null,
    })
    .eq("id", productId)
    .eq("org_id", orgId);
  if (error) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a banca de croquis e os briefings." }) };
  }
    revalidatePath(c.path);
    return { ok: "Banca de croquis e briefings de superfície/lavanderia salvos." };
}

export async function updateOperationalSequence(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const read = sequenceUpdate(formData, await seesValues(c));
  if ("error" in read) return read;
  const { operational_sequence: steps, ...sewing } = read.values;
  const { error } = await c.supabase
    .from("products")
    .update({ operational_sequence: steps as unknown as Json, ...sewing })
    .eq("id", productId)
    .eq("org_id", orgId);
  if (error) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a sequência operacional." }) };
  }
  revalidatePath(c.path);
  return {
    ok: `Sequência operacional salva (${steps.length} ${steps.length === 1 ? "etapa" : "etapas"})${sewing.sewing_cents !== undefined ? " e custo de costura atualizado pelo minuto costurado" : ""}.`,
  };
}

export async function addTrim(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const read = trimInsert(formData, await seesValues(c));
  if ("error" in read) return read;
  const { error } = await c.supabase.from("product_trims").insert({ org_id: orgId, product_id: productId, ...read.values });
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível adicionar o aviamento." }) };
  revalidatePath(c.path);
  return { ok: `"${read.values.name}" adicionado.` };
}

/** A piloto lacrada trava pelo gatilho do banco, que manda a mensagem. */
export async function updateTrimPrice(orgId: string, productId: string, trimId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c || !isUuid(trimId)) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const read = trimPriceUpdate(formData, await seesValues(c));
  if ("error" in read) return read;
  const { data, error } = await c.supabase.from("product_trims").update(read.values).eq("id", trimId).eq("product_id", productId).eq("org_id", orgId).select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar o preço." }) };
  // Sem permissão, a RLS não acha a linha e não dá erro; o aviamento tirado por outra pessoa também não.
  if (data.length === 0) return { error: `O preço não foi salvo. Recarregue a página para ver se o aviamento ainda existe. ${NO_PERMISSION}` };
  revalidatePath(c.path);
  return { ok: read.values.unit_price_cents === null ? "Aviamento sem preço." : "Preço salvo." };
}

export async function deleteTrim(formData: FormData) {
  const c = await ctx(formData.get("orgId"), formData.get("productId"));
  const trimId = formData.get("trimId");
  if (!c || !isUuid(trimId)) return;
  await c.supabase.from("product_trims").delete().eq("id", trimId).eq("org_id", c.orgId);
  revalidatePath(c.path);
}

export async function saveColorway(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const colorwayId = String(formData.get("colorwayId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 80) return { error: "Informe o nome da cor (até 80 caracteres)." };
  const rawHex = String(formData.get("colorHex") ?? "").trim();
  const colorHex = rawHex ? rawHex.toUpperCase() : null;
  if (colorHex && !/^#[0-9A-F]{6}$/.test(colorHex)) return { error: "Cor inválida (use formato #RRGGBB)." };

  const clean = (key: string, max = 160) => {
    const v = String(formData.get(key) ?? "").trim();
    return v ? v.slice(0, max) : null;
  };
  const mainFabric = clean("mainFabric");
  const lining = clean("lining");
  const zipper = clean("zipper");
  const biasTape = clean("biasTape");
  const thread = clean("thread");
  const careWarnings = clean("careWarnings", 400);
  const labDipRaw = String(formData.get("labDipStatus") ?? "pendente").trim();
  const strikeOffRaw = String(formData.get("strikeOffStatus") ?? "dispensado").trim();
  const homologationNotes = clean("homologationNotes", 1000);
  if (!isHomologationStatus(labDipRaw) || !isHomologationStatus(strikeOffRaw)) {
    return { error: "Situação de homologação (lab-dip / strike-off) inválida." };
  }

  const quantities: Record<string, number> = {};
  for (const [key, val] of formData.entries()) {
    if (!key.startsWith("qty_")) continue;
    const size = key.slice(4).trim();
    if (!size) continue;
    const n = Math.trunc(Number(String(val).trim()) || 0);
    if (n < 0 || n > 100000) return { error: `Quantidade inválida para o tamanho ${size}.` };
    quantities[size] = n;
  }

  const payload = {
    name,
    color_hex: colorHex,
    main_fabric: mainFabric,
    lining,
    zipper,
    bias_tape: biasTape,
    thread,
    care_warnings: careWarnings,
    lab_dip_status: labDipRaw,
    strike_off_status: strikeOffRaw,
    homologation_notes: homologationNotes,
    quantities: quantities as unknown as Json,
  };

  const { error } = isUuid(colorwayId)
    ? await c.supabase.from("product_colorways").update(payload).eq("id", colorwayId).eq("org_id", orgId).eq("product_id", productId)
    : await c.supabase.from("product_colorways").insert({ org_id: orgId, product_id: productId, ...payload });

  if (error) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a variante de cor." }) };
  }
  revalidatePath(c.path);
  return { ok: `Variante "${name}" salva.` };
}

export async function deleteColorway(formData: FormData) {
  const c = await ctx(formData.get("orgId"), formData.get("productId"));
  const colorwayId = formData.get("colorwayId");
  if (!c || !isUuid(colorwayId)) return;
  await c.supabase.from("product_colorways").delete().eq("id", colorwayId).eq("org_id", c.orgId);
  revalidatePath(c.path);
}

/** Guarda o que foi medido na piloto (Fase 12.11). Tudo em branco apaga. */
export async function updatePilotMeasurements(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const read = readPilotForm((name) => formData.get(name));
  if ("error" in read) return { error: read.error };
  const { data, error } = await c.supabase
    .from("products")
    .update({ pilot_measurements: read.pilot as unknown as Json })
    .eq("id", productId)
    .eq("org_id", orgId)
    .select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar as medidas da piloto." }) };
  if (!data?.length) return { error: NO_PERMISSION };
  revalidatePath(c.path);
  return { ok: read.pilot ? "Medidas da piloto salvas. Elas entram na próxima ficha." : "Medidas da piloto apagadas." };
}

/**
 * Gera a ficha técnica com a versão atual do molde ligado, o tecido, os
 * aviamentos e, se houver, o último risco do tecido principal no Encaixe,
 * nessa versão e na largura do tecido, ou o de uma OP (consumo medido; sem ele, o da piloto ou o estimado). A conta é a de
 * buildTechPack; o banco numera e guarda (create_tech_pack). Com a piloto
 * lacrada e o lacre ainda sem ficha, a ficha gerada é ligada a ele (Fase 13.3).
 */
export async function generateTechPack(orgId: string, productId: string): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  // A ficha guarda o custo e não se reescreve: quem não vê valores não a gera (o banco também recusa).
  if (!(await seesValues(c))) return { error: TECH_PACK_NEEDS_VALUES };
  const src = await loadTechPackSources(c.supabase, orgId, productId);
  if (!src) return { error: "Produto não encontrado." };
  if (src === "falhou") return { error: "Não foi possível ler os custos do produto, e a ficha não foi gerada. Tente de novo." };
  const { product, pattern, doc } = src;
  if (!product.pattern_id) return { error: "Ligue um molde ao produto antes de gerar a ficha." };
  if (!pattern) return { error: "O molde ligado ainda não tem versão salva." };
  if (!doc) return { error: "A versão atual do molde não pôde ser lida." };

  const f = src.fabric;
  // Consumo medido: o último risco do tecido principal desta versão do molde, na largura do tecido ou ligado a uma OP
  // (`techPackMarker`; risco de forro, contraste, entretela ou de tudo junto não conta: `lib/encaixe/marker-role.ts`).
  const [{ data: markerRows, error: markerError }, { data: orderRows, error: orderError }] = await Promise.all([
    c.supabase
      .from("markers")
      .select(`id, number, pattern_version, width_mm, length_mm, efficiency, cross_grain_pieces, ${MARKER_ROLE_COLUMN}`)
      .eq("product_id", productId)
      .eq("org_id", orgId)
      .eq("pattern_version", pattern.current_version),
    c.supabase.from("production_orders").select("number, stage, marker_id").eq("product_id", productId).eq("org_id", orgId).not("marker_id", "is", null),
  ]);
  if (markerError || orderError) return { error: "Não foi possível ler os riscos do encaixe. Tente de novo." };
  const chosen = f?.width_mm ? techPackMarker(markerRows ?? [], orderRows ?? [], { version: pattern.current_version, widthMm: f.width_mm }) : null;
  const markerRow = chosen?.marker;
  // Fase 12.10: o molde separado em dois blocos entra com as duas grades.
  const block = await otherBlockDocument(c.supabase, orgId, product.pattern_id);
  const data = buildTechPack({
    generatedAt: new Date().toISOString(),
    product: {
      reference: product.reference,
      name: product.name,
      status: product.status,
      collection: src.collection,
      mixTier: product.mix_tier,
      targetPriceCents: product.target_price_cents,
      costCeilingCents: product.cost_ceiling_cents ?? src.collectionCeilingCents,
      sealedAt: product.sealed_at,
      reissuedFrom: src.reissuedFrom,
      pilotConsumptionM: product.pilot_consumption_m != null ? Number(product.pilot_consumption_m) : null,
      sourcingMode: product.sourcing_mode,
      surfaceBriefing: product.surface_briefing,
      laundryBriefing: product.laundry_briefing,
    },
    pattern: { name: pattern.name, version: pattern.current_version, document: doc },
    block: block ? { label: block.block_label, name: block.name, version: block.current_version, document: block.doc } : null,
    fabric: f
      ? {
          id: product.fabric_id,
          name: f.name,
          composition: f.composition,
          widthMm: f.width_mm,
          weightGsm: f.weight_gsm ? Number(f.weight_gsm) : null,
          priceCents: f.price_cents,
          pricePerKgCents: f.price_per_kg_cents,
          shrinkageWarpPct: f.shrinkage_warp_pct != null ? Number(f.shrinkage_warp_pct) : null,
          shrinkageWeftPct: f.shrinkage_weft_pct != null ? Number(f.shrinkage_weft_pct) : null,
        }
      : null,
    trims: src.trims,
    operations: {
      sewingCents: product.sewing_cents,
      laundryCents: product.laundry_cents,
      wastePct: product.waste_pct != null ? Number(product.waste_pct) : null,
    },
    sizeChart: src.sizeChart,
    pilotMeasurements: readPilotMeasurements(product.pilot_measurements),
    marker: markerRow
      ? {
          number: markerRow.number,
          widthMm: markerRow.width_mm,
          lengthMm: Number(markerRow.length_mm),
          efficiency: Number(markerRow.efficiency),
          orderNumber: chosen?.orderNumber,
          crossGrainPieces: markerRow.cross_grain_pieces,
        }
      : null,
    technicalDescription: product.technical_description,
    fittings: src.fittings.map((ft) => ({
      number: ft.number,
      fittedOn: ft.fitted_on,
      size: ft.size,
      result: ft.result,
      notes: [
        ["Fio", ft.grain_note],
        ["Assentamento", ft.hang_note],
        ["Linha", ft.line_note],
        ["Equilíbrio", ft.balance_note],
        ["Folga", ft.ease_note],
        ["Vestir", ft.donning_note],
      ]
        .filter((x): x is [string, string] => Boolean(x[1]))
        .map(([label, text]) => ({ label, text })),
      note: ft.note,
    })),
    seals: src.seals.map((s) => ({
      revision: s.revision,
      action: s.action,
      reason: s.reason,
      createdAt: s.created_at,
    })),
    colorways: src.colorways,
    operationalSequence: src.operationalSequence,
    minuteCostCents: src.minuteCostCents,
    referenceEfficiencyPct: src.referenceEfficiencyPct,
  });

  const { data: pack, error } = await c.supabase.rpc("create_tech_pack", {
    p_product_id: productId,
    p_pattern_version: pattern.current_version,
    p_data: data as unknown as Json,
  });
  if (error || !pack) return { error: error?.code === "42501" ? NO_PERMISSION : (error?.message ?? "Não foi possível gerar a ficha.") };
  revalidatePath(c.path);
  let sealed = false;
  if (product.sealed_at) {
    const { data: attached, error: attachError } = await c.supabase.rpc("attach_seal_tech_pack", { p_product_id: productId, p_tech_pack_id: pack.id });
    if (attachError) {
      const why = dbErrorMessage(attachError, { noPermission: NO_PERMISSION, fallback: "Tente gerar de novo." });
      return { error: `A ficha nº ${pack.number} foi gerada, mas não entrou no lacre. ${why}` };
    }
    sealed = attached === true;
  }
  const { method, marker } = data.consumption;
  const source = method === "nesting" ? `consumo pelo risco nº ${marker!.number}` : method === "pilot" ? "consumo medido na piloto" : "consumo estimado";
  return { ok: `Ficha técnica nº ${pack.number} gerada (molde versão ${pattern.current_version}, ${source})${sealed ? ", ligada ao lacre" : ""}.` };
}

export type ProductTextsResult = { ok: true; sales: string; technical: string } | { ok: false; error: string };

/**
 * Sugere os textos do produto pela IA (não grava no produto: a pessoa revisa
 * e salva). Reserva a geração no banco (permissão e limite do mês) antes de
 * chamar e registra modelo e tokens depois, dando certo ou não.
 */
export async function suggestProductTexts(orgId: string, productId: string): Promise<ProductTextsResult> {
  const c = await ctx(orgId, productId);
  if (!c) return { ok: false, error: "Sua sessão expirou ou o pedido é inválido." };
  // Claude direto ou pelo gateway; a OpenAI é a reserva (ver lib/ai/generate-texts.ts).
  const providers = { claude: getAiClient(), openai: getOpenAiTextProvider() };
  if (!providers.claude && !providers.openai) return { ok: false, error: "A IA ainda não foi configurada neste ambiente (ANTHROPIC_API_KEY ou o gateway)." };
  const src = await loadProductSources(c.supabase, orgId, productId);
  if (!src) return { ok: false, error: "Produto não encontrado." };

  const { data: generationId, error: reserveError } = await c.supabase.rpc("reserve_ai_generation", { p_product_id: productId, p_kind: "textos_produto" });
  if (reserveError || !generationId) {
    return { ok: false, error: dbErrorMessage(reserveError, { noPermission: NO_PERMISSION, fallback: "Não foi possível pedir a geração agora." }) };
  }

  const facts = productFacts({
    product: { name: src.product.name, reference: src.product.reference, collection: src.collection },
    fabric: src.fabric ? { name: src.fabric.name, composition: src.fabric.composition, weightGsm: src.fabric.weight_gsm, widthMm: src.fabric.width_mm } : null,
    trims: src.trims,
    doc: src.doc,
  });
  const result = await generateProductTexts(providers, facts);
  if (result.usedFallback) console.warn("[ia] textos pela reserva (OpenAI): o Claude falhou.");
  const { error: finishError } = await c.supabase.rpc("finish_ai_generation", {
    p_id: generationId,
    p_ok: result.ok,
    p_model: result.model,
    p_input_tokens: result.inputTokens,
    p_output_tokens: result.outputTokens,
    p_error_reason: result.failures,
  });
  if (finishError) console.error("[ia] não encerrou a geração", finishError.code);
  revalidatePath(c.path);
  return result.ok ? { ok: true, sales: result.texts.sales, technical: result.texts.technical } : { ok: false, error: result.error };
}

/** Grava os textos revisados no produto. A RLS só deixa quem edita produtos. */
export async function saveProductTexts(orgId: string, productId: string, sales: string, technical: string): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  if (typeof sales !== "string" || typeof technical !== "string") return { error: "Pedido inválido." };
  const s = sales.trim();
  const t = technical.trim();
  if (s.length > SALES_MAX || t.length > TECHNICAL_MAX) return { error: `Textos até ${SALES_MAX} (venda) e ${TECHNICAL_MAX} (técnico) caracteres.` };
  const { data, error } = await c.supabase
    .from("products")
    .update({ sales_description: s || null, technical_description: t || null })
    .eq("id", productId)
    .eq("org_id", orgId)
    .select("id");
  if (error) return { error: "Não foi possível salvar os textos." };
  if (!data?.length) return { error: NO_PERMISSION };
  revalidatePath(c.path);
  return { ok: "Textos salvos. O técnico entra na próxima ficha gerada." };
}
