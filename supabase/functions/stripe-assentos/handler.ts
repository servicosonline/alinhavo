/**
 * Edge Function `stripe-assentos`: acerta no Stripe os assentos das assinaturas cuja equipe
 * mudou. Chamada a cada minuto pelo Supabase Cron com `Authorization: Bearer
 * <WEBHOOK_DISPATCH_SECRET>` (o mesmo segredo da webhooks-dispatch).
 *
 * O banco (claim_seat_syncs) diz quais não batem e quantas pessoas há; aqui a assinatura é
 * lida no Stripe, e plano e ciclo saem dos itens dela. Só a quantidade muda: o preço que a
 * pessoa contratou fica. Mandar de novo a mesma quantidade não cobra nada, então repetir
 * depois de uma falha é seguro.
 *
 * Proporcional aos dias: no mensal, a diferença entra na próxima fatura; no anual, é cobrada
 * na hora (na próxima fatura seria daqui a até um ano).
 *
 * Lógica pura (sem Deno nem Supabase), como nas outras funções.
 */
import { PLAN_PRODUCT, STYLIST_PRODUCT, toApplied, type Applied, type StripeSubscription } from "../stripe-webhook/handler.ts";
import { sameSecret } from "../webhooks-dispatch/handler.ts";

export const SYNC_BATCH = 20;

/** Preço do assento Estilista quando ele entra numa assinatura que não o tinha: o de tabela (os de lib/plans.ts, conferidos em teste). */
export const STYLIST_CENTS: Readonly<Record<"month" | "year", number>> = { month: 5900, year: 59000 };
/** O mesmo assento para quem tem o preço fundador garantido. */
export const FOUNDER_STYLIST_CENTS: typeof STYLIST_CENTS = { month: 5900, year: 59000 };

export type SeatClaim = { org_id: string; subscription_id: string; full_people: number; stylists: number; founder: boolean };
export type FormValue = string | number | boolean;

export type Deps = {
  /** Segredo do Cron; vazio = função desligada. */
  dispatchSecret: string;
  claim(limit: number): Promise<SeatClaim[]>;
  finish(orgId: string, ok: boolean): Promise<void>;
  /** Avisos de vencimento do ano pago no Pix (remind_pix_due): quantos saíram. */
  remind(): Promise<number>;
  subscription(id: string): Promise<StripeSubscription>;
  /** POST na assinatura; devolve como ela ficou. */
  update(id: string, params: Record<string, FormValue>): Promise<StripeSubscription>;
  apply(args: Applied): Promise<string>;
  now(): number;
  uuid(): string;
  log(message: string): void;
};

const productOf = (p: string | { id: string }) => (typeof p === "string" ? p : p.id);

/** O que mudar na assinatura para a equipe de agora; null = já está certa. */
export function seatChange(sub: StripeSubscription, team: Pick<SeatClaim, "full_people" | "stylists" | "founder">): Record<string, FormValue> | null {
  const main = sub.items.data.find((i) => PLAN_PRODUCT[productOf(i.price.product)]);
  if (!main) throw new Error("assinatura sem um plano conhecido");
  const stylist = sub.items.data.find((i) => productOf(i.price.product) === STYLIST_PRODUCT);
  const hasStylistSeat = PLAN_PRODUCT[productOf(main.price.product)] === "confeccao";
  // No Modelista, a estilista conta como usuário (a mesma regra de teamSeats e de private.team_seats).
  const full = Math.max(1, team.full_people + (hasStylistSeat ? 0 : team.stylists));
  const stylists = hasStylistSeat ? team.stylists : 0;
  const interval = main.price.recurring?.interval === "year" ? "year" : "month";

  const items: Record<string, FormValue>[] = [];
  if ((main.quantity ?? 1) !== full) items.push({ "[id]": main.id, "[quantity]": full });
  if (stylist && stylists === 0) items.push({ "[id]": stylist.id, "[deleted]": true });
  else if (stylist && stylist.quantity !== stylists) items.push({ "[id]": stylist.id, "[quantity]": stylists });
  else if (!stylist && stylists > 0) {
    items.push({
      "[quantity]": stylists,
      "[price_data][currency]": sub.currency,
      "[price_data][product]": STYLIST_PRODUCT,
      "[price_data][unit_amount]": Math.min(STYLIST_CENTS[interval], team.founder ? FOUNDER_STYLIST_CENTS[interval] : Infinity),
      "[price_data][recurring][interval]": interval,
    });
  }
  if (items.length === 0) return null;
  const params: Record<string, FormValue> = {
    proration_behavior: interval === "year" ? "always_invoice" : "create_prorations",
    // A pessoa já entrou na equipe: se o cartão falhar, a assinatura fica atrasada e vale a tolerância.
    payment_behavior: "allow_incomplete",
  };
  items.forEach((item, n) => {
    for (const [k, v] of Object.entries(item)) params[`items[${n}]${k}`] = v;
  });
  return params;
}

async function sync(c: SeatClaim, deps: Deps): Promise<void> {
  let readAt = deps.now();
  let sub = await deps.subscription(c.subscription_id);
  if (sub.metadata?.org_id !== c.org_id) throw new Error("a assinatura não é desta organização");
  // Atrasou ou terminou depois da última leitura: só o banco se atualiza.
  if (sub.status === "active" || sub.status === "trialing") {
    const change = seatChange(sub, c);
    if (change) {
      readAt = deps.now();
      sub = await deps.update(sub.id, change);
    }
  }
  // Grava já o que o Stripe respondeu, sem esperar o aviso (que pode atrasar ou se perder).
  await deps.apply(toApplied({ id: `assentos_${deps.uuid()}`, type: "alinhavo.assentos" }, sub, readAt));
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!deps.dispatchSecret || !sameSecret(token, deps.dispatchSecret)) return json(401, { error: "Não autorizado." });
  let certas = 0;
  let falhas = 0;
  for (const c of await deps.claim(SYNC_BATCH)) {
    let ok = true;
    try {
      await sync(c, deps);
    } catch (e) {
      ok = false;
      deps.log(`[assentos] ${c.subscription_id} falhou: ${e instanceof Error ? e.message : "erro"}`);
    }
    if (ok) certas++;
    else falhas++;
    await deps.finish(c.org_id, ok);
  }
  let avisos = 0;
  try {
    avisos = await deps.remind();
  } catch (e) {
    // A cobrança dos assentos não depende dos avisos; o próximo minuto tenta de novo.
    deps.log(`[assentos] avisos do Pix falharam: ${e instanceof Error ? e.message : "erro"}`);
  }
  return json(200, { certas, falhas, avisos });
}
