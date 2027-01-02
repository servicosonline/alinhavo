/**
 * As leituras do conector de IA, com o login da pessoa: a RLS decide o que ela vê. Erro de leitura nunca vira
 * "nada encontrado": sempre interrompe.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInBrazil } from "../collection";
import { MARKER_ROLE_COLUMN } from "../encaixe/marker-role";
import { freeOrderRolls, orderMarker, type OrderRolls } from "../new-order";
import { readSizeCounts } from "../production";
import { readAll, type ReadAll } from "../read-all";
import type { Database } from "../supabase/database.types";
import { checkAsk, findProduct, PAST_READ, requestText, type RequestAsk } from "./request";
import { lateText, orderText, pickOrg, READ, ToolError, type Membership } from "./tools";

export type ConnectorDb = SupabaseClient<Database>;
type DbError = { code?: string; message?: string };

/** Falha do banco: `code` decide o que a IA recebe. */
export class DbFailure extends Error {
  constructor(readonly code: string) {
    super(`banco: ${code}`);
  }
}

export function must<T>(res: { data: T; error: DbError | null }): NonNullable<T> {
  if (res.error) throw new DbFailure(res.error.code || "sem-codigo");
  if (res.data === null || res.data === undefined) throw new DbFailure("sem-dados");
  return res.data as NonNullable<T>;
}

/** As organizações da pessoa. É a primeira leitura de todo pedido: falha com 42501 se o aplicativo foi desligado. */
export async function memberships(db: ConnectorDb, userId: string): Promise<Membership[]> {
  const rows = must(
    await db.from("org_members").select("org_id, role, orgs(name, ai_connector_enabled)").eq("user_id", userId).order("created_at"),
  );
  return rows.map((m) => ({ orgId: m.org_id, role: m.role, name: m.orgs.name, enabled: m.orgs.ai_connector_enabled }));
}

/** Confere, limita e registra o pedido (no banco), e devolve a organização. */
export async function start(db: ConnectorDb, list: Membership[], asked: string | undefined, tool: string): Promise<Membership> {
  const org = pickOrg(list, asked);
  const { error } = await db.rpc("ai_tool_start", { p_org_id: org.orgId, p_tool: tool });
  // As mensagens da nossa função, escritas para a pessoa.
  if (error && (error.code === "22023" || error.code === "54000")) throw new ToolError(error.message);
  if (error) throw new DbFailure(error.code || "sem-codigo");
  return org;
}

export async function late(db: ConnectorDb, list: Membership[], args: { organizacao?: string }): Promise<string> {
  const org = await start(db, list, args.organizacao, "atrasos");
  const today = todayInBrazil();
  const [orders, products, milestones] = await Promise.all([
    db
      .from("production_orders")
      .select("number, stage, due_on, laundry_due_on, products(name, reference)")
      .eq("org_id", org.orgId)
      .not("stage", "in", "(pronto,cancelada)")
      .or(`due_on.lt.${today},and(stage.eq.lavanderia,laundry_due_on.lt.${today})`)
      .order("due_on")
      .limit(READ),
    db
      .from("products")
      .select("name, reference, status, due_on, sketch_board_decision, collections(name, archived_at)")
      .eq("org_id", org.orgId)
      .in("status", ["ideia", "modelagem", "prova"])
      .lt("due_on", today)
      .order("due_on")
      .limit(READ),
    db
      .from("milestones")
      .select("title, due_on, done_at, collections(name, archived_at)")
      .eq("org_id", org.orgId)
      .is("done_at", null)
      .lt("due_on", today)
      .order("due_on")
      .limit(READ),
  ]);
  return lateText(org.name, { orders: must(orders), products: must(products), milestones: must(milestones) }, today);
}

export async function order(db: ConnectorDb, list: Membership[], args: { numero: number; organizacao?: string }, origin: string): Promise<string> {
  const org = await start(db, list, args.organizacao, "situacao_da_op");
  const { data, error } = await db
    .from("production_orders")
    .select("id, number, stage, due_on, colorway_name, quantities, laundry_sent_on, laundry_due_on, products(name, reference)")
    .eq("org_id", org.orgId)
    .eq("number", args.numero)
    .maybeSingle();
  if (error) throw new DbFailure(error.code || "sem-codigo");
  if (!data) throw new ToolError(`Não achei a OP ${args.numero} em ${org.name}.`);
  const events = must(await db.from("production_order_events").select("stage, entered_at").eq("org_id", org.orgId).eq("order_id", data.id).order("entered_at"));
  return orderText(org.name, { ...data, events }, `${origin}/painel/${org.orgId}/producao/${data.id}`, todayInBrazil(), new Date());
}

export function mustAll<T>(res: ReadAll<T>): T[] {
  if (res.error) throw new DbFailure(res.error.code || "sem-codigo");
  return res.data;
}

export const MARKER_COLUMNS = `id, number, demand, width_mm, used_width_mm, length_mm, pattern_id, pattern_version, block_pattern_id, block_version, ${MARKER_ROLE_COLUMN}` as const;
/** Filtros por consulta: cada id tem 36 letras, e o endereço tem limite. */
const CHUNK = 50;

/** "Dá para aceitar esse pedido?": só lê o que a tela da Nova OP lê, sem valor nem observação. */
export async function assessRequest(db: ConnectorDb, list: Membership[], args: RequestAsk & { produto: string; organizacao?: string }, origin: string): Promise<string> {
  const org = await start(db, list, args.organizacao, "avaliar_pedido");
  const today = todayInBrazil();
  checkAsk(args, today);
  const products = mustAll(
    await readAll(() =>
      db.from("products").select("id, name, reference, pattern_id, fabric_id, sealed_at, sourcing_mode, sketch_board_decision", { count: "exact" }).eq("org_id", org.orgId),
    ),
  );
  const product = findProduct(products, args.produto);

  const done = () => db.from("production_orders").select("created_at, quantities, production_order_events(stage, entered_at)").eq("org_id", org.orgId).eq("stage", "pronto");
  const [patterns, markers, colorways, openOrders, ownPast, allPast, stock] = await Promise.all([
    readAll(() => db.from("patterns").select("id, current_version", { count: "exact" }).eq("org_id", org.orgId).is("archived_at", null)).then(mustAll),
    readAll(() => db.from("markers").select(MARKER_COLUMNS, { count: "exact" }).eq("org_id", org.orgId).eq("product_id", product.id)).then(mustAll),
    db.from("product_colorways").select("name, quantities").eq("org_id", org.orgId).eq("product_id", product.id).order("position").then(must),
    readAll(() =>
      db.from("production_orders").select("id, number, stage, product_id, marker_id, quantities", { count: "exact" }).eq("org_id", org.orgId).not("stage", "in", "(pronto,cancelada)"),
    ).then(mustAll),
    done().eq("product_id", product.id).order("created_at", { ascending: false }).limit(PAST_READ).then(must),
    done().order("created_at", { ascending: false }).limit(PAST_READ).then(must),
    fabricStock(db, org.orgId, product.fabric_id),
  ]);

  const sameFabric = new Set(product.fabric_id ? products.filter((p) => p.fabric_id === product.fabric_id).map((p) => p.id) : []);
  const rivals = openOrders.filter((o) => o.stage === "corte" && sameFabric.has(o.product_id) && !stock.orders.has(o.id)).sort((a, b) => a.number - b.number);
  const ids = [...new Set(rivals.flatMap((o) => o.marker_id ?? []))];
  const rivalMarkers = (
    await Promise.all(
      Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) =>
        db.from("markers").select(MARKER_COLUMNS).eq("org_id", org.orgId).in("id", ids.slice(i * CHUNK, (i + 1) * CHUNK)).then(must),
      ),
    )
  ).flat();

  const pattern = patterns.find((p) => p.id === product.pattern_id) ?? null;
  const past = (rows: typeof allPast) => rows.map((o) => ({ created_at: o.created_at, quantities: readSizeCounts(o.quantities), events: o.production_order_events }));
  return requestText(
    org.name,
    {
      product,
      ask: args,
      colorways: colorways.map((c) => ({ name: c.name, quantities: readSizeCounts(c.quantities) })),
      markers: markers.map((m) => orderMarker(m, pattern, patterns)),
      fabric: stock.name,
      rolls: stock.rolls,
      rivals: rivals.map((o) => {
        const m = rivalMarkers.find((x) => x.id === o.marker_id);
        return { number: o.number, quantities: readSizeCounts(o.quantities), marker: m ? orderMarker(m, null, patterns) : null };
      }),
      past: { product: past(ownPast), all: past(allPast) },
      openOrders: { total: openOrders.length, product: openOrders.filter((o) => o.product_id === product.id).map((o) => o.number).sort((a, b) => a - b) },
    },
    `${origin}/painel/${org.orgId}/producao/nova?produto=${product.id}`,
    today,
  );
}

/** O tecido, os rolos livres dele e as OPs que já têm algum rolo (reservado ou com a baixa feita). */
async function fabricStock(db: ConnectorDb, orgId: string, fabricId: string | null): Promise<{ name: string | null; rolls: OrderRolls; orders: Set<string> }> {
  if (!fabricId) return { name: null, rolls: { kind: "sem-tecido" }, orders: new Set() };
  const [fabric, rolls, reservations] = await Promise.all([
    db.from("fabrics").select("name").eq("org_id", orgId).eq("id", fabricId).limit(1).then(must),
    readAll(() => db.from("fabric_rolls").select("id, lot_code, width_mm, meters, color", { count: "exact" }).eq("org_id", orgId).eq("fabric_id", fabricId)).then(mustAll),
    readAll(() => db.from("fabric_roll_reservations").select("id, roll_id, order_id, confirmed_at", { count: "exact" }).eq("org_id", orgId)).then(mustAll),
  ]);
  return {
    name: fabric[0]?.name ?? null,
    rolls: freeOrderRolls(rolls, new Set(reservations.filter((r) => r.confirmed_at === null).map((r) => r.roll_id))),
    orders: new Set(reservations.flatMap((r) => r.order_id ?? [])),
  };
}
