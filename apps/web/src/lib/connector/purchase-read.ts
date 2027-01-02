/**
 * As leituras de `o_que_comprar`, com o login da pessoa. Colunas pelo nome: nada de preço, observação, contato ou
 * autor. Toda falha interrompe, nunca vira "nada a comprar".
 */
import { todayInBrazil } from "../collection";
import { orderMarker } from "../new-order";
import { readSizeCounts } from "../production";
import { readAll } from "../read-all";
import { purchaseText } from "./purchase";
import { DbFailure, MARKER_COLUMNS, must, mustAll, start, type ConnectorDb } from "./read";
import type { Membership } from "./tools";

/** Filtros por consulta: cada id tem 36 letras, e o endereço tem limite. */
const CHUNK = 50;

export async function shoppingList(db: ConnectorDb, list: Membership[], args: { organizacao?: string }, origin: string): Promise<string> {
  const org = await start(db, list, args.organizacao, "o_que_comprar");
  const orders = mustAll(
    await readAll(() =>
      db
        .from("production_orders")
        .select("id, number, stage, due_on, product_id, marker_id, colorway_id, colorway_name, quantities", { count: "exact" })
        .eq("org_id", org.orgId)
        .not("stage", "in", "(pronto,cancelada)"),
    ),
  );
  const links = { orders: `${origin}/painel/${org.orgId}/producao`, fabrics: `${origin}/painel/${org.orgId}/tecidos` };
  const markerIds = [...new Set(orders.flatMap((o) => (o.stage === "corte" && o.marker_id ? [o.marker_id] : [])))];

  const [products, patterns, markers, colorways, fabrics, rolls, reservations, trims] = await Promise.all([
    readAll(() => db.from("products").select("id, name, reference, fabric_id, sourcing_mode, pattern_id", { count: "exact" }).eq("org_id", org.orgId)).then(mustAll),
    readAll(() => db.from("patterns").select("id, current_version", { count: "exact" }).eq("org_id", org.orgId).is("archived_at", null)).then(mustAll),
    Promise.all(
      Array.from({ length: Math.ceil(markerIds.length / CHUNK) }, (_, i) =>
        db.from("markers").select(MARKER_COLUMNS).eq("org_id", org.orgId).in("id", markerIds.slice(i * CHUNK, (i + 1) * CHUNK)).then(must),
      ),
    ).then((pages) => pages.flat()),
    readAll(() => db.from("product_colorways").select("id, main_fabric", { count: "exact" }).eq("org_id", org.orgId)).then(mustAll),
    readAll(() => db.from("fabrics").select("id, name", { count: "exact" }).eq("org_id", org.orgId)).then(mustAll),
    readAll(() => db.from("fabric_rolls").select("id, fabric_id, lot_code, width_mm, meters, color", { count: "exact" }).eq("org_id", org.orgId)).then(mustAll),
    readAll(() => db.from("fabric_roll_reservations").select("id, roll_id, order_id, used_m, confirmed_at", { count: "exact" }).eq("org_id", org.orgId)).then(mustAll),
    readAll(() => db.from("product_trims").select("id, product_id, name, quantity, unit", { count: "exact" }).eq("org_id", org.orgId)).then(mustAll),
  ]);

  // O que a OP aponta e não veio é falha, nunca "sem risco" ou "sem produto".
  const found = <T>(row: T | undefined): T => {
    if (row === undefined) throw new DbFailure("linha-que-falta");
    return row;
  };
  const facts = orders.map((o) => {
    const product = found(products.find((p) => p.id === o.product_id));
    const row = o.stage === "corte" && o.marker_id ? found(markers.find((m) => m.id === o.marker_id)) : null;
    if (product.fabric_id) found(fabrics.find((f) => f.id === product.fabric_id));
    return {
      id: o.id,
      number: o.number,
      stage: o.stage,
      due_on: o.due_on,
      colorway_name: o.colorway_name,
      colorwayFabric: colorways.find((c) => c.id === o.colorway_id)?.main_fabric ?? null,
      quantities: readSizeCounts(o.quantities),
      product,
      marker: row ? orderMarker(row, patterns.find((p) => p.id === product.pattern_id) ?? null, patterns) : null,
    };
  });
  return purchaseText(org.name, { orders: facts, fabrics, rolls, reservations, trims }, links, todayInBrazil());
}
