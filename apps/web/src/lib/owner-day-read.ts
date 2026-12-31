/**
 * As leituras do dia do dono (Fase 20.1), com o login da pessoa: a RLS decide o que ela vê. Cada parte falha
 * sozinha, e a falha chega à tela como falha, nunca como "nada pendente".
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInBrazil } from "./collection";
import { CONTRACTOR_LOT_COLUMNS } from "./contractors";
import { readRates, withRates } from "./lot-values";
import { canSeeContractorMoney, type OrgMember } from "./member-access";
import { CHANGES_DAYS, ownerDay, type DayRead, type OwnerDay } from "./owner-day";
import { planAllows, type PlanId } from "./plans";
import { readAll, type ReadAll } from "./read-all";
import type { Database } from "./supabase/database.types";

type Db = SupabaseClient<Database>;
const EXACT = { count: "exact" } as const;

async function part<T>(what: string, read: PromiseLike<ReadAll<T>>): Promise<T[] | "falhou"> {
  const { data, error } = await read;
  if (error) console.error(`[dia do dono] ${what}:`, error.code || "sem código");
  return data ?? "falhou";
}

async function approvals(db: Db, orgId: string, now: Date) {
  // Um dia de folga: a conta dos dias é a de Brasília, feita em `ownerDay`.
  const since = new Date(now.getTime() - (CHANGES_DAYS + 1) * 86_400_000).toISOString();
  const [requests, versions] = await Promise.all([
    part("aprovações", readAll(() =>
      db
        .from("approvals")
        .select("id, pattern_id, status, created_at, decided_at, patterns(name, archived_at)", EXACT)
        .eq("org_id", orgId)
        .or(`decided_at.gte.${since},created_at.gte.${since}`),
    )),
    part("versões", readAll(() => db.from("pattern_versions").select("id, pattern_id, created_at", EXACT).eq("org_id", orgId).gte("created_at", since))),
  ]);
  if (requests === "falhou" || versions === "falhou") return "falhou";
  const answered = [...new Set(requests.filter((a) => a.decided_at).map((a) => a.pattern_id))];
  if (answered.length === 0) return { requests, versions, products: [] };
  const products = await part("produtos das aprovações", readAll(() =>
    db
      .from("products")
      .select("id, name, reference, pattern_id, sketch_board_decision, collections(name, archived_at)", EXACT)
      .eq("org_id", orgId)
      .in("pattern_id", answered),
  ));
  return products === "falhou" ? "falhou" : { requests, versions, products };
}

/**
 * Sem o plano com produção, só entram a resposta da cliente e os prazos. `member` e `plan` precisam ter sido lidos
 * de verdade: `getMember` dá null e `getOrgPlan` dá Grátis também quando a leitura falha, e aí a produção ou o
 * saldo sumiriam daqui sem entrar em `failed`. Quem chama trata essas duas falhas antes.
 */
export async function readOwnerDay(db: Db, orgId: string, member: OrgMember | null, plan: PlanId, now: Date = new Date()): Promise<OwnerDay> {
  const today = todayInBrazil(now);
  const production = planAllows(plan, "producao");
  const only = <T>(applies: boolean, read: () => Promise<DayRead<T>>) => (applies ? read() : Promise.resolve(null));
  const money = production && canSeeContractorMoney(member);
  const [lots, orders, reservations, answers, products, milestones, payments, rates] = await Promise.all([
    only(production, () =>
      part("remessas", readAll(() =>
        db
          .from("product_subcontract_lots")
          .select(
            `${CONTRACTOR_LOT_COLUMNS}, number, product_id, order_id, contractor_name, declared_at, return_checked_at, products(name, reference), contractors(name)`,
            EXACT,
          )
          .eq("org_id", orgId),
      )),
    ),
    only(production, () =>
      part("OPs", readAll(() =>
        db
          .from("production_orders")
          .select("id, number, stage, due_on, laundry_due_on, products(name, reference)", EXACT)
          .eq("org_id", orgId)
          .not("stage", "in", "(pronto,cancelada)")
          .or(`due_on.lt.${today},and(stage.eq.lavanderia,laundry_due_on.lt.${today})`),
      )),
    ),
    only(production, () =>
      part("rolos", readAll(() =>
        db
          .from("fabric_roll_reservations")
          .select("id, production_orders(id, number, stage, products(name, reference))", EXACT)
          .eq("org_id", orgId)
          .is("confirmed_at", null),
      )),
    ),
    approvals(db, orgId, now),
    part("produtos", readAll(() =>
      db
        .from("products")
        .select("id, name, reference, status, due_on, sketch_board_decision, collections(name, archived_at)", EXACT)
        .eq("org_id", orgId)
        .in("status", ["ideia", "modelagem", "prova"])
        .lt("due_on", today),
    )),
    part("cronograma", readAll(() =>
      db
        .from("milestones")
        .select("id, collection_id, title, due_on, done_at, collections(name, archived_at)", EXACT)
        .eq("org_id", orgId)
        .is("done_at", null)
        .lt("due_on", today),
    )),
    only(money, async () => {
      const rows = await part("pagamentos", readAll(() => db.from("contractor_payments").select("id, contractor_id, amount_cents", EXACT).eq("org_id", orgId)));
      return rows === "falhou" ? rows : rows.map((p) => ({ contractorId: p.contractor_id, amountCents: p.amount_cents }));
    }),
    // O valor por peça só entra no saldo: quem não o mostra não o lê.
    money ? readRates(db, orgId) : null,
  ]);
  // Sem os valores, só o saldo falha: os atrasos e o que há a conferir continuam.
  const priced = Array.isArray(lots) && rates !== null ? withRates(lots, rates) : null;
  if (rates === "falhou") console.error("[dia do dono] valores das remessas");
  const dayLots = Array.isArray(priced) ? priced : Array.isArray(lots) ? lots.map((l) => ({ ...l, rate_cents: null })) : lots;
  return ownerDay(
    orgId,
    { lots: dayLots, orders, reservations, approvals: answers, products, milestones, payments: priced === "falhou" || rates === "falhou" ? "falhou" : payments },
    today,
  );
}
