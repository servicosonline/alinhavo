/**
 * As leituras de `simular_custo`, com o login da pessoa. Os valores em reais vêm só de `ai_piece_cost_inputs`, que
 * confere no banco o acesso "Ver valores"; o resto, das tabelas liberadas, com as colunas pelo nome. Toda falha
 * interrompe, nunca vira "sem preço".
 */
import { MARKER_ROLE_COLUMN } from "../encaixe/marker-role";
import { readPatternDocument } from "../pattern-document";
import { productPackMarker, type CostPackData } from "../product-piece-cost";
import { withPrices } from "../product-values";
import { readAll } from "../read-all";
import type { AiPieceCostInputs } from "../supabase/database.types";
import { DbFailure, must, mustAll, start, type ConnectorDb } from "./read";
import { findProduct } from "./request";
import { checkWhatIf, simulationText, type WhatIf } from "./simulate";
import { ToolError, type Membership } from "./tools";

/** Sem produto, só confere o acesso. A recusa é um texto nosso, igual para qualquer produto. */
async function costInputs(db: ConnectorDb, orgId: string, productId?: string): Promise<AiPieceCostInputs | null> {
  const { data, error } = await db.rpc("ai_piece_cost_inputs", { p_org_id: orgId, ...(productId && { p_product_id: productId }) });
  if (error?.code === "22023") throw new ToolError(error.message);
  if (error) throw new DbFailure(error.code || "sem-codigo");
  return data;
}

export async function simulateCost(db: ConnectorDb, list: Membership[], args: WhatIf & { produto: string; organizacao?: string }, origin: string): Promise<string> {
  const org = await start(db, list, args.organizacao, "simular_custo");
  // Antes de procurar o produto: quem não vê valores recebe a mesma resposta, exista ele ou não.
  await costInputs(db, org.orgId);
  checkWhatIf(args);
  const products = mustAll(await readAll(() => db.from("products").select("id, name, reference", { count: "exact" }).eq("org_id", org.orgId)));
  const { id } = findProduct(products, args.produto, "Isso não quer dizer que ele não existe");

  const [product, values, trims, markers, orders] = await Promise.all([
    db
      .from("products")
      .select("name, reference, pattern_id, fabric_id, sourcing_mode, sketch_board_decision, pilot_consumption_m, waste_pct, operational_sequence")
      .eq("org_id", org.orgId)
      .eq("id", id)
      .single()
      .then(must),
    costInputs(db, org.orgId, id),
    readAll(() => db.from("product_trims").select("id, name, quantity, unit", { count: "exact" }).eq("org_id", org.orgId).eq("product_id", id)).then(mustAll),
    readAll(() =>
      db.from("markers").select(`id, number, pattern_version, width_mm, length_mm, efficiency, ${MARKER_ROLE_COLUMN}`, { count: "exact" }).eq("org_id", org.orgId).eq("product_id", id),
    ).then(mustAll),
    readAll(() => db.from("production_orders").select("id, number, stage, marker_id", { count: "exact" }).eq("org_id", org.orgId).eq("product_id", id)).then(mustAll),
  ]);
  if (!values) throw new DbFailure("sem-dados");
  // O tecido trocou entre as duas leituras: o preço seria de outro.
  if (values.fabric_id !== product.fabric_id) throw new DbFailure("leitura-desencontrada");
  const priced = withPrices(trims, new Map(values.trims.map((t) => [t.id, t.unit_price_cents])));
  if (priced === "falhou") throw new DbFailure("linha-que-falta");

  const [fabric, pattern] = await Promise.all([
    product.fabric_id ? db.from("fabrics").select("name, width_mm").eq("org_id", org.orgId).eq("id", product.fabric_id).single().then(must) : null,
    // Molde arquivado não entra, como na tela: aí a lista vem vazia.
    product.pattern_id
      ? db.from("patterns").select("id, current_version").eq("org_id", org.orgId).eq("id", product.pattern_id).is("archived_at", null).limit(1).then(must).then((rows) => rows[0] ?? null)
      : null,
  ]);
  const read = pattern ? await readPatternDocument(db, pattern) : { doc: null, failed: false };
  if (read.failed) throw new DbFailure("molde-nao-lido");

  const pack = values.last_pack;
  return simulationText(
    org.name,
    {
      product: { ...product, sewing_cents: values.sewing_cents, laundry_cents: values.laundry_cents },
      fabric: fabric && { ...fabric, price_cents: values.fabric_price_cents },
      doc: read.doc,
      packMarker: productPackMarker(pattern, fabric, markers, orders),
      // Só o consumo da última ficha: os valores dela não entram na conta.
      lastPack: pack && {
        number: pack.number,
        data: pack.size ? ({ pattern: { baseSize: pack.size }, consumption: { bySize: { [pack.size]: { meters: pack.meters } } } } as unknown as CostPackData) : null,
      },
      trims: priced,
      minuteCostCents: values.minute_cost_cents,
      productCeilingCents: values.product_ceiling_cents,
      collectionCeilingCents: values.collection_ceiling_cents,
      targetPriceCents: values.target_price_cents,
    },
    args,
    `${origin}/painel/${org.orgId}/produtos/${id}?aba=materiais`,
  );
}
