/** As regras da indicação pelo código da tela e pelo banco de verdade (PGlite): o que o dono digita é o que vale. */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, createUser, type User } from "../../../../../../../supabase/tests-pglite/db";
import { restClient } from "../../../../../test/pglite-rest";

vi.setConfig({ testTimeout: 30_000 });
const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: "x" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
const { cancelReferralCredit, saveReferralSettings } = await import("./actions");

let db: PGlite;
let dono: User;
let comum: User;
beforeAll(async () => {
  db = await createDb();
  dono = await createUser(db, "dono@indica.com");
  comum = await createUser(db, "comum@indica.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [dono.id]);
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  const campos = { enabled: "on", referrer_kind: "fixo", referrer_value: "30,00", referrer_months: "1", referred_kind: "percentual", referred_value: "15", referred_months: "2", month_cap: "35,50", year_limit: "6" };
  for (const [k, v] of Object.entries({ ...campos, ...over })) f.set(k, v);
  return f;
};
const salva = (u: User, f: FormData) => {
  session.client = restClient(db, u, [], new Set());
  return saveReferralSettings(undefined, f);
};
const regras = async () =>
  (await db.query("select enabled, referrer_kind, referrer_value, referrer_months, referred_kind, referred_value, referred_months, month_cap_cents, year_limit from public.referral_settings")).rows[0];

describe("superadmin muda as regras da indicação", () => {
  it("o dono salva o que digitou; valor acima do teto e quem não é dono não mudam nada", async () => {
    expect(await salva(dono, form())).toEqual({ ok: "Regras salvas." });
    const salvas = { enabled: true, referrer_kind: "fixo", referrer_value: 3000, referrer_months: 1, referred_kind: "percentual", referred_value: 15, referred_months: 2, month_cap_cents: 3550, year_limit: 6 };
    expect(await regras()).toEqual(salvas);
    expect((await salva(dono, form({ referrer_value: "40,00" })))?.error).toMatch(/passa do teto/);
    expect(await salva(dono, form({ year_limit: "0" }))).toHaveProperty("error");
    expect(await salva(comum, form({ referrer_value: "10" }))).toHaveProperty("error");
    expect(await regras()).toEqual(salvas);
  });

  it("o dono cancela um desconto; sem motivo, não", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.referral_rewards (user_id, side, kind, value, months, livemode) values ($1, 'quem_indicou', 'fixo', 3000, 1, false) returning id",
      [comum.id],
    );
    const f = new FormData();
    f.set("id", rows[0]!.id);
    f.set("reason", "");
    session.client = restClient(db, dono, [], new Set());
    expect((await cancelReferralCredit(undefined, f))?.error).toMatch(/motivo/);
    f.set("reason", "conta repetida");
    expect(await cancelReferralCredit(undefined, f)).toEqual({ ok: "Desconto cancelado." });
    expect((await db.query("select status from public.referral_rewards")).rows).toEqual([{ status: "cancelado" }]);
  });
});
