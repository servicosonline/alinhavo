import "server-only";
import { migratePattern, validatePattern, type PatternDocument } from "@alinhavo/geometry";
import { readOperationalSequence } from "@alinhavo/export/tech-pack";
import { readProductValues, withPrices } from "./product-values";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * O que a ficha técnica e os textos por IA precisam do produto, lido com a
 * sessão do usuário (pela RLS): o produto, o tecido, os aviamentos e a versão
 * atual do molde. `pattern` é null sem molde ligado ou sem versão salva;
 * `doc` é null também quando a versão não lê ou não valida.
 *
 * Sem valores em reais: os textos por IA não os usam, e a ficha os junta por `loadTechPackSources` (Fase 18.5).
 */
export async function loadProductSources(supabase: Supabase, orgId: string, productId: string) {
  const [{ data: product }, { data: roiRow }] = await Promise.all([
    supabase
      .from("products")
      .select("reference, name, status, pattern_id, fabric_id, size_chart_id, technical_description, collection_id, waste_pct, mix_tier, sealed_at, reissued_from_product_id, pilot_consumption_m, pilot_measurements, sourcing_mode, sketch_board_decision, surface_briefing, laundry_briefing, operational_sequence, collections(name)")
      .eq("id", productId)
      .eq("org_id", orgId)
      .maybeSingle(),
    // Aproveitamento de antes (Resultados): a referência do alerta de desperdício, a mesma do Encaixe.
    supabase.from("roi_settings").select("efficiency_pct").eq("org_id", orgId).maybeSingle(),
  ]);
  if (!product) return null;

  const [patternRes, fabricRes, trimsRes, fittingsRes, sealsRes, colorwaysRes, origProdRes] = await Promise.all([
    product.pattern_id
      ? supabase.from("patterns").select("name, current_version, size_chart_id").eq("id", product.pattern_id).eq("org_id", orgId).maybeSingle()
      : Promise.resolve({ data: null }),
    product.fabric_id
      ? supabase
          .from("fabrics")
          .select("name, composition, width_mm, weight_gsm, shrinkage_warp_pct, shrinkage_weft_pct")
          .eq("id", product.fabric_id)
          .eq("org_id", orgId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("product_trims")
      .select("id, name, quantity, unit")
      .eq("product_id", productId)
      .eq("org_id", orgId)
      .order("position")
      .order("created_at"),
    supabase
      .from("product_fittings")
      .select("number, fitted_on, size, result, grain_note, hang_note, line_note, balance_note, ease_note, donning_note, note")
      .eq("product_id", productId)
      .eq("org_id", orgId)
      .order("number"),
    supabase
      .from("product_seals")
      .select("revision, action, reason, created_at")
      .eq("product_id", productId)
      .eq("org_id", orgId)
      .order("revision"),
    supabase
      .from("product_colorways")
      .select("name, color_hex, main_fabric, lining, zipper, bias_tape, thread, care_warnings, quantities, lab_dip_status, strike_off_status, homologation_notes")
      .eq("product_id", productId)
      .eq("org_id", orgId)
      .order("position")
      .order("created_at"),
    product.reissued_from_product_id
      ? supabase
          .from("products")
          .select("id, reference, name, fabric_id")
          .eq("id", product.reissued_from_product_id)
          .eq("org_id", orgId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const pattern = patternRes.data && patternRes.data.current_version > 0 ? patternRes.data : null;

  let doc: PatternDocument | null = null;
  if (pattern && product.pattern_id) {
    const { data: version } = await supabase
      .from("pattern_versions")
      .select("document")
      .eq("pattern_id", product.pattern_id)
      .eq("number", pattern.current_version)
      .maybeSingle();
    const read = migratePattern(version?.document);
    doc = read && validatePattern(read).length === 0 ? read : null;
  }

  const chartId = product.size_chart_id ?? patternRes.data?.size_chart_id ?? null;
  let sizeChart: { name: string; sizes: string[]; rows: { name: string; bySizeMm: Record<string, number>; estimatedSizes?: string[] }[] } | null = null;
  if (chartId) {
    const [chartRes, sizesRes] = await Promise.all([
      supabase.from("size_charts").select("name").eq("id", chartId).eq("org_id", orgId).maybeSingle(),
      supabase.from("sizes").select("id, label").eq("size_chart_id", chartId).eq("org_id", orgId).order("position"),
    ]);
    const sizeList = sizesRes.data ?? [];
    if (chartRes.data && sizeList.length > 0) {
      const { data: meas } = await supabase
        .from("measurements")
        .select("size_id, name, value_mm, estimated")
        .eq("org_id", orgId)
        .in(
          "size_id",
          sizeList.map((s) => s.id),
        );
      const labelById = new Map(sizeList.map((s) => [s.id, s.label]));
      const byName = new Map<string, Record<string, number>>();
      const guessed = new Map<string, string[]>();
      for (const m of meas ?? []) {
        const label = labelById.get(m.size_id);
        if (!label) continue;
        const row = byName.get(m.name) ?? {};
        row[label] = Number(m.value_mm);
        byName.set(m.name, row);
        if (m.estimated) guessed.set(m.name, [...(guessed.get(m.name) ?? []), label]);
      }
      sizeChart = {
        name: chartRes.data.name,
        sizes: sizeList.map((s) => s.label),
        rows: [...byName.entries()].map(([name, bySizeMm]) => ({ name, bySizeMm, ...(guessed.has(name) ? { estimatedSizes: guessed.get(name)! } : {}) })),
      };
    }
  }

  const coll = product.collections as unknown as { name: string } | null;
  const orig = origProdRes.data;
  const reissuedFrom = orig
    ? {
        id: orig.id,
        reference: orig.reference,
        name: orig.name,
        fabricChanged: orig.fabric_id !== product.fabric_id,
      }
    : null;
    return {
      product,
      reissuedFrom,
      collection: coll?.name ?? null,
      referenceEfficiencyPct: roiRow?.efficiency_pct == null ? null : Number(roiRow.efficiency_pct),
      operationalSequence: readOperationalSequence(product.operational_sequence),
      pattern,
    doc,
    fabric: fabricRes.data,
    trims: (trimsRes.data ?? []).map((t) => ({ id: t.id, name: t.name, quantity: Number(t.quantity), unit: t.unit })),
    /** O tecido ou os aviamentos não puderam ser lidos: a ficha não sai sem eles. */
    materialsFailed: Boolean(("error" in fabricRes && fabricRes.error) || trimsRes.error),
    sizeChart,
    fittings: fittingsRes.data ?? [],
    seals: sealsRes.data ?? [],
    colorways: (colorwaysRes.data ?? []).map((cw) => ({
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
      quantities: typeof cw.quantities === "object" && cw.quantities && !Array.isArray(cw.quantities)
        ? Object.fromEntries(Object.entries(cw.quantities as Record<string, unknown>).map(([k, v]) => [k, Math.max(0, Math.trunc(Number(v) || 0))]))
        : {},
    })),
  };
}

/**
 * O mesmo, com os valores que a ficha técnica guarda. Só para quem tem "Ver valores". A ficha não se reescreve: qualquer
 * falha nos valores ou nos materiais volta `"falhou"`, e a ficha não é gerada.
 */
export async function loadTechPackSources(supabase: Supabase, orgId: string, productId: string) {
  const src = await loadProductSources(supabase, orgId, productId);
  if (!src) return null;
  const { product, fabric } = src;
  if (src.materialsFailed || (product.fabric_id && !fabric)) return "falhou";
  const values = await readProductValues(supabase, orgId, { id: productId, fabric_id: product.fabric_id, collection_id: product.collection_id });
  if (values === "falhou") return "falhou";
  const priced = withPrices(src.trims, values.trimPrices);
  if (priced === "falhou") return "falhou";
  return {
    ...src,
    product: { ...product, ...values.product },
    fabric: fabric && values.fabric ? { ...fabric, ...values.fabric } : null,
    // Sem o id: a linha do aviamento vai inteira para a ficha.
    trims: priced.map((t) => ({ name: t.name, quantity: t.quantity, unit: t.unit, unitPriceCents: t.unit_price_cents })),
    collectionCeilingCents: values.collectionCeilingCents,
    minuteCostCents: values.minuteCostCents,
  };
}
