/**
 * As leituras do conector de IA, com o login da pessoa: a RLS decide o que ela vê. Erro de leitura nunca vira
 * "nada encontrado": sempre interrompe.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInBrazil } from "../collection";
import type { Database } from "../supabase/database.types";
import { lateText, orderText, pickOrg, READ, ToolError, type Membership } from "./tools";

export type ConnectorDb = SupabaseClient<Database>;
type DbError = { code?: string; message?: string };

/** Falha do banco: `code` decide o que a IA recebe. */
export class DbFailure extends Error {
  constructor(readonly code: string) {
    super(`banco: ${code}`);
  }
}

function must<T>(res: { data: T; error: DbError | null }): NonNullable<T> {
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
async function start(db: ConnectorDb, list: Membership[], asked: string | undefined, tool: string): Promise<Membership> {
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
