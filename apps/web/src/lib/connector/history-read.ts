/**
 * As leituras de `historia_da_peca`, com o login da pessoa. Colunas pelo nome: nada de documento do molde, observação,
 * motivo, valor ou autor. Toda falha interrompe, nunca vira "não aconteceu nada".
 */
import { todayInBrazil } from "../collection";
import { PAGE_ROWS, readAll } from "../read-all";
import { HISTORY_SHOW, historyText } from "./history";
import { DbFailure, must, mustAll, start, type ConnectorDb } from "./read";
import { findProduct } from "./request";
import type { Membership } from "./tools";

const NOT_FOUND = "Isso não quer dizer que não aconteceu nada";

export async function pieceHistory(db: ConnectorDb, list: Membership[], args: { produto: string; organizacao?: string }, origin: string): Promise<string> {
  const org = await start(db, list, args.organizacao, "historia_da_peca");
  const products = mustAll(
    await readAll(() =>
      db
        .from("products")
        .select("id, name, reference, status, sealed_at, sourcing_mode, sketch_board_decision, pattern_id, created_at", { count: "exact" })
        .eq("org_id", org.orgId),
    ),
  );
  const product = findProduct(products, args.produto, NOT_FOUND);

  // O molde ligado e o outro bloco: o plus aponta para o regular em `block_of`.
  const every = product.pattern_id
    ? mustAll(await readAll(() => db.from("patterns").select("id, block_of, block_label", { count: "exact" }).eq("org_id", org.orgId)))
    : [];
  const linked = every.find((p) => p.id === product.pattern_id);
  const regular = linked?.block_of ?? linked?.id;
  const patterns = every.filter((p) => p.id === regular || p.block_of === regular);

  const [statuses, versions, fittings, virtuals, seals, overrides, orders] = await Promise.all([
    // O id aqui é número, então não vale o `readAll`: os mais novos, um a mais que o mostrado, para saber do corte.
    db
      .from("product_status_events")
      .select("id, status, entered_at, backfilled")
      .eq("org_id", org.orgId)
      .eq("product_id", product.id)
      .order("entered_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(HISTORY_SHOW + 1)
      .then(must),
    patterns.length > 0
      ? readAll(() =>
          db
            .from("pattern_versions")
            .select("id, pattern_id, number, origin, created_at", { count: "exact" })
            .eq("org_id", org.orgId)
            .in("pattern_id", patterns.map((p) => p.id)),
        ).then(mustAll)
      : [],
    readAll(() =>
      db
        .from("product_fittings")
        .select("id, number, fitted_on, result, size, pattern_id, pattern_version, created_at", { count: "exact" })
        .eq("org_id", org.orgId)
        .eq("product_id", product.id),
    ).then(mustAll),
    readAll(() =>
      db
        .from("product_virtual_fittings")
        .select("id, number, size, pattern_id, pattern_version, created_at", { count: "exact" })
        .eq("org_id", org.orgId)
        .eq("product_id", product.id),
    ).then(mustAll),
    readAll(() =>
      db.from("product_seals").select("id, revision, action, pattern_version, created_at", { count: "exact" }).eq("org_id", org.orgId).eq("product_id", product.id),
    ).then(mustAll),
    readAll(() =>
      db.from("process_overrides").select("id, kind, order_id, created_at", { count: "exact" }).eq("org_id", org.orgId).eq("product_id", product.id),
    ).then(mustAll),
    readAll(() =>
      db.from("production_orders").select("id, number, stage, colorway_name, quantities, due_on, created_at", { count: "exact" }).eq("org_id", org.orgId).eq("product_id", product.id),
    ).then(mustAll),
  ]);
  const events = await orderEvents(db, org.orgId, orders.map((o) => o.id));

  return historyText(
    org.name,
    {
      product,
      statuses,
      patterns,
      versions,
      fittings,
      virtuals,
      seals,
      overrides,
      orders: orders.map((o) => ({ ...o, events: events.filter((e) => e.order_id === o.id) })),
    },
    `${origin}/painel/${org.orgId}/produtos/${product.id}`,
    todayInBrazil(),
  );
}

/** Filtros por consulta: cada id tem 36 letras, e o endereço tem limite. */
const CHUNK = 50;

async function orderEvents(db: ConnectorDb, orgId: string, ids: string[]) {
  const chunks = Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));
  const pages = await Promise.all(
    chunks.map(async (chunk) => {
      // Também com id numérico. Com tantas etapas que uma consulta não traz todas, é falha, nunca lista pela metade.
      const res = await db.from("production_order_events").select("order_id, stage, entered_at").eq("org_id", orgId).in("order_id", chunk).limit(PAGE_ROWS);
      const rows = must(res);
      if (rows.length >= PAGE_ROWS) throw new DbFailure("etapas-demais");
      return rows;
    }),
  );
  return pages.flat();
}
