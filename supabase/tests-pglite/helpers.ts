import type { PGlite } from "@electric-sql/pglite";
import type { CreditDeps } from "../functions/stripe-webhook/credit";
import type { PixDeps } from "../functions/stripe-webhook/pix";
import { as, type User } from "./db";

export type Org = { id: string; name: string };
export type Invite = { id: string; token: string };

export async function novaOrg(db: PGlite, owner: User, name = "Confecção Teste"): Promise<Org> {
  return as(db, owner, async (q) => {
    const { rows } = await q.query<Org>("select id, name from public.create_org($1)", [name]);
    return rows[0]!;
  });
}

export async function convidar(db: PGlite, by: User, orgId: string, email: string, role = "modelista"): Promise<Invite> {
  return as(db, by, async (q) => {
    const { rows } = await q.query<Invite>(
      "insert into public.invites (org_id, email, role) values ($1, $2, $3) returning id, token",
      [orgId, email, role],
    );
    return rows[0]!;
  });
}

export async function aceitar(db: PGlite, user: User, token: string) {
  return as(db, user, (q) => q.query("select * from public.accept_invite($1)", [token]));
}

/** Convida e já aceita: atalho para montar uma equipe nos testes. */
export async function entrarComo(db: PGlite, dono: User, orgId: string, user: User, role: string) {
  await aceitar(db, user, (await convidar(db, dono, orgId, user.email, role)).token);
}

export async function contar(db: PGlite, user: User | null, sql: string, params: unknown[] = []): Promise<number> {
  return as(db, user, async (q) => (await q.query(sql, params)).rows.length);
}

/** A pessoa liga uma IA: a permissão que o Supabase grava e o aceite da lista de agora, pela função do app. */
export async function ligarIA(db: PGlite, user: User, clientId: string) {
  await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [user.id, clientId]);
  await aceitarIA(db, user, clientId);
}

export async function aceitarIA(db: PGlite, user: User, clientId: string) {
  await as(db, user, (q) => q.query("select public.accept_ai_permission($1, (select version from public.ai_permission()))", [clientId]));
}

/** Deixa a piloto lacrada direto no banco (sem prova nem histórico), para os testes em que o lacre não é o assunto. */
export async function lacrarPiloto(db: PGlite, productId: string) {
  await db.query("update public.products set sealed_at = now() where id = $1", [productId]);
}

/** Um CPF válido, diferente para cada número. */
export function cpfDe(n: number): string {
  const d = String(100_000_000 + n).split("").map(Number);
  for (const size of [10, 11]) {
    const rest = d.reduce((s, x, i) => s + x * (size - i), 0) % 11;
    d.push(rest < 2 ? 0 : 11 - rest);
  }
  return d.join("");
}

/** A stripe-webhook sem crédito de indicação: qualquer chamada ao Stripe por causa dele é erro. */
export const semCredito = (): CreditDeps => {
  const nunca = async () => {
    throw new Error("sem crédito, não deveria mexer na fatura");
  };
  return { creditOpen: async () => false, invoiceOpen: async () => false, settle: async () => "nada", refund: nunca, invoicesOf: nunca, reserve: nunca, invoice: nunca, lines: nunca, items: nunca, addItem: nunca, yearly: nunca };
};

/** A stripe-webhook sem Pix: a devolução de cartão pergunta ao banco e segue o caminho dela. */
export const semPix = (): PixDeps => ({
  apply: async () => {
    throw new Error("não deveria gravar Pix");
  },
  refund: async () => "outro",
});
