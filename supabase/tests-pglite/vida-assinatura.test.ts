import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAYMENT_GRACE_DAYS } from "../../apps/web/src/lib/account";
import { teamSeats, type TeamRole } from "../../apps/web/src/lib/invite-price";
import { planById } from "../../apps/web/src/lib/plans";
import { handle, type Deps, type FormValue, type SeatClaim } from "../functions/stripe-assentos/handler";
import { toApplied, type Applied, type StripeSubscription } from "../functions/stripe-webhook/handler";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

let seq = 0;
const pessoa = () => createUser(db, `vida${++seq}@w.com`);

async function comoServico<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("set role service_role");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
const chama = async <T>(fn: string, args: Record<string, unknown>) =>
  comoServico(
    async () =>
      (
        await db.query<T>(
          `select * from public.${fn}(${Object.keys(args)
            .map((k, i) => `${k} => $${i + 1}`)
            .join(", ")})`,
          Object.values(args),
        )
      ).rows,
  );
const aplica = async (a: Applied) => (await chama<{ apply_billing_subscription: string }>("apply_billing_subscription", a))[0]!.apply_billing_subscription;

/** Uma assinatura no Stripe de mentira, que aceita as mudanças como o de verdade. */
class Falso {
  sub: StripeSubscription;
  mudancas: Record<string, FormValue>[] = [];
  relogio = Date.now();
  constructor(orgId: string, plano: "modelista" | "confeccao" = "confeccao", interval = "month", over: Partial<StripeSubscription> = {}) {
    this.sub = {
      id: `sub_${++seq}`,
      status: "active",
      livemode: true,
      currency: "brl",
      customer: `cus_${seq}`,
      cancel_at: null,
      cancel_at_period_end: false,
      metadata: { org_id: orgId },
      items: { data: [{ id: "si_1", quantity: 1, current_period_end: 1_800_000_000, price: { product: `alinhavo_${plano}`, recurring: { interval } } }] },
      ...over,
    };
  }
  /** O aviso do Stripe, com a assinatura como está agora. */
  avisa = (status?: string, quando = (this.relogio += 1000)) => {
    if (status) this.sub.status = status;
    return aplica(toApplied({ id: `evt_${++seq}`, type: "customer.subscription.updated" }, this.sub, quando));
  };
  atualiza = async (_id: string, p: Record<string, FormValue>) => {
    this.mudancas.push(p);
    const items = this.sub.items.data;
    for (let n = 0; `items[${n}][quantity]` in p || `items[${n}][deleted]` in p; n++) {
      const id = p[`items[${n}][id]`];
      if (p[`items[${n}][deleted]`]) items.splice(items.findIndex((i) => i.id === id), 1);
      else if (id) items.find((i) => i.id === id)!.quantity = Number(p[`items[${n}][quantity]`]);
      else
        items.push({
          id: `si_novo${++seq}`,
          quantity: Number(p[`items[${n}][quantity]`]),
          current_period_end: 1_800_000_000,
          price: { product: String(p[`items[${n}][price_data][product]`]), recurring: { interval: String(p[`items[${n}][price_data][recurring][interval]`]) } },
        });
    }
    return this.sub;
  };
  assentos = () => Object.fromEntries(this.sub.items.data.map((i) => [i.price.product as string, i.quantity]));
}

/** Uma chamada do Cron. Só a organização pedida entra (as dos outros testes ficam de fora). */
async function cron(f: Falso, over: Partial<Deps> = {}, live = true) {
  const log: string[] = [];
  const res = await handle(new Request("https://x", { method: "POST", headers: { authorization: "Bearer segredo" } }), {
    dispatchSecret: "segredo",
    claim: async (limit) => (await chama<SeatClaim>("claim_seat_syncs", { p_livemode: live, p_limit: limit })).filter((c) => c.subscription_id === f.sub.id),
    remind: async () => 0,
    finish: async (orgId, ok) => void (await chama("finish_seat_sync", { p_org_id: orgId, p_ok: ok })),
    subscription: async () => f.sub,
    update: f.atualiza,
    apply: aplica,
    now: () => (f.relogio += 1000),
    uuid: () => crypto.randomUUID(),
    log: (m) => log.push(m),
    ...over,
  });
  return { status: res.status, body: (await res.json()) as { certas?: number; falhas?: number }, log };
}

async function cenario(plano: "modelista" | "confeccao" = "confeccao", interval = "month") {
  const dono = await pessoa();
  const orgId = (await novaOrg(db, dono)).id;
  const f = new Falso(orgId, plano, interval);
  await f.avisa();
  return { dono, orgId, f };
}
const situacao = async (u: User, orgId: string) =>
  (await as(db, u, (q) => q.query<{ plan_id: string; status: string; payment_due_at: Date | null; billing: string }>("select plan_id, status, payment_due_at, billing from public.org_plan_status($1)", [orgId]))).rows[0]!;
const libera = async (u: User, orgId: string) => (await as(db, u, (q) => q.query<{ ok: boolean }>("select private.plan_allows($1, 'encaixe') as ok", [orgId]))).rows[0]!.ok;
const avisos = async (u: User) => (await as(db, u, (q) => q.query<{ title: string; link: string }>("select title, link from public.my_notifications()"))).rows;
const passaram = (orgId: string, dias: number) => db.query("update public.org_subscriptions set past_due_since = now() - make_interval(days => $2) where org_id = $1", [orgId, dias]);
const desde = async (orgId: string) => (await db.query<{ d: Date | null }>("select past_due_since as d from public.org_subscriptions where org_id = $1", [orgId])).rows[0]!.d;

describe("pagamento que falha", () => {
  it("15 dias com o plano, com aviso ao dono; depois o Grátis, sem apagar nada; pagou, volta", async () => {
    expect(PAYMENT_GRACE_DAYS).toBe(15);
    const { rows } = await db.query<{ d: number }>("select extract(day from private.payment_grace())::integer as d");
    expect(rows[0]!.d).toBe(PAYMENT_GRACE_DAYS);

    const { dono, orgId, f } = await cenario();
    expect(await situacao(dono, orgId)).toMatchObject({ status: "ativa", payment_due_at: null, billing: "mensal" });
    await f.avisa("past_due");
    expect(await libera(dono, orgId)).toBe(true);
    expect((await avisos(dono)).filter((a) => a.link === `/painel/${orgId}/assinar`)).toHaveLength(1);

    await passaram(orgId, 14);
    expect(await situacao(dono, orgId)).toMatchObject({ status: "ativa", plan_id: "confeccao" });
    expect(await libera(dono, orgId)).toBe(true);
    await passaram(orgId, 15);
    const fim = await situacao(dono, orgId);
    expect(fim.status).toBe("vencida");
    expect(fim.payment_due_at).not.toBeNull();
    expect(await libera(dono, orgId)).toBe(false);
    expect((await db.query("select 1 from public.orgs where id = $1", [orgId])).rows).toHaveLength(1);

    await f.avisa("active");
    expect(await situacao(dono, orgId)).toMatchObject({ status: "ativa", payment_due_at: null });
    expect(await libera(dono, orgId)).toBe(true);
  });

  it("o prazo conta do primeiro atraso; novo atraso conta de novo e avisa de novo", async () => {
    const { dono, orgId, f } = await cenario();
    await f.avisa("past_due");
    const primeiro = await desde(orgId);
    await f.avisa("past_due");
    expect(await desde(orgId)).toEqual(primeiro);
    // Leitura velha que chega depois não zera nem recomeça.
    expect(await f.avisa("active", primeiro!.getTime() - 5000)).toBe("antigo");
    expect(await desde(orgId)).toEqual(primeiro);
    await f.avisa("active");
    expect(await desde(orgId)).toBeNull();
    await f.avisa("past_due");
    expect((await desde(orgId))!.getTime()).toBeGreaterThan(primeiro!.getTime());
    expect((await avisos(dono)).filter((a) => a.title.includes("não passou"))).toHaveLength(2);
  });

  it("só o dono é avisado; cancelada zera o atraso", async () => {
    const { dono, orgId, f } = await cenario();
    const modelista = await pessoa();
    await entrarComo(db, dono, orgId, modelista, "modelista");
    await f.avisa("past_due");
    expect(await avisos(modelista)).toEqual([]);
    await f.avisa("canceled");
    expect(await situacao(dono, orgId)).toMatchObject({ status: "cancelada", payment_due_at: null });
  });

  it("o superadmin libera à mão e vê a situação de verdade", async () => {
    const { dono, orgId, f } = await cenario();
    await f.avisa("past_due");
    await passaram(orgId, 20);
    const admin = await pessoa();
    await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [admin.id]);
    const lista = async () => (await as(db, admin, (q) => q.query<{ status: string }>("select status from public.platform_clients() where id = $1", [orgId]))).rows[0]!.status;
    expect(await lista()).toBe("vencida");
    const ficha = (await as(db, admin, (q) => q.query<{ c: { plan: { payment_due_at: string } } }>("select public.platform_client($1) as c", [orgId]))).rows[0]!.c;
    expect(ficha.plan.payment_due_at).toBeTruthy();
    await as(db, admin, (q) => q.query("select public.platform_set_subscription($1, 'ativa')", [orgId]));
    expect(await lista()).toBe("ativa");
    expect(await libera(dono, orgId)).toBe(true);
  });
});

describe("assentos que acompanham a equipe", () => {
  it("o banco conta como o app, em qualquer equipe e plano", async () => {
    const papeis: TeamRole[] = ["owner", "admin", "modelista", "estilista", "estilista", "leitura"];
    const { dono, orgId } = await cenario();
    for (const p of papeis.slice(1)) await entrarComo(db, dono, orgId, await pessoa(), p);
    for (const plano of ["modelista", "confeccao"] as const) {
      const { rows } = await db.query("select * from private.team_seats($1, $2)", [orgId, plano]);
      const { full, stylists } = teamSeats(planById(plano), papeis);
      expect(rows).toEqual([{ full_seats: full, stylist_seats: stylists }]);
    }
  });

  it("aceitar convite, mudar papel e sair: cada um acerta a cobrança, na próxima fatura do mensal", async () => {
    const { dono, orgId, f } = await cenario();
    expect((await cron(f)).body).toMatchObject({ certas: 0, falhas: 0 });

    const ana = await pessoa();
    await entrarComo(db, dono, orgId, ana, "estilista");
    expect((await cron(f)).body).toMatchObject({ certas: 1, falhas: 0 });
    expect(f.assentos()).toEqual({ alinhavo_confeccao: 1, alinhavo_estilista: 1 });
    expect(f.mudancas[0]).toMatchObject({ proration_behavior: "create_prorations", "items[0][price_data][unit_amount]": 5900 });
    expect(Object.keys(f.mudancas[0]!).some((k) => k.startsWith("items[1]"))).toBe(false);
    // Gravou na hora, sem esperar o aviso do Stripe: a chamada seguinte não tem o que fazer.
    expect((await cron(f)).body).toMatchObject({ certas: 0, falhas: 0 });

    await as(db, dono, (q) => q.query("update public.org_members set role = 'modelista' where org_id = $1 and user_id = $2", [orgId, ana.id]));
    await cron(f);
    expect(f.assentos()).toEqual({ alinhavo_confeccao: 2 });

    await as(db, ana, (q) => q.query("delete from public.org_members where org_id = $1 and user_id = $2", [orgId, ana.id]));
    await cron(f);
    expect(f.assentos()).toEqual({ alinhavo_confeccao: 1 });
    expect(f.mudancas).toHaveLength(3);
  });

  it("no anual a diferença é cobrada na hora, com o preço do ano", async () => {
    const { dono, orgId, f } = await cenario("confeccao", "year");
    await entrarComo(db, dono, orgId, await pessoa(), "estilista");
    await cron(f);
    expect(f.mudancas[0]).toMatchObject({ proration_behavior: "always_invoice", payment_behavior: "allow_incomplete", "items[0][price_data][unit_amount]": 59000, "items[0][price_data][recurring][interval]": "year" });
  });

  it("no Modelista a estilista paga como usuário; quem só lê não paga", async () => {
    const { dono, orgId, f } = await cenario("modelista");
    await entrarComo(db, dono, orgId, await pessoa(), "leitura");
    expect((await cron(f)).body).toMatchObject({ certas: 0, falhas: 0 });
    await entrarComo(db, dono, orgId, await pessoa(), "estilista");
    await cron(f);
    expect(f.assentos()).toEqual({ alinhavo_modelista: 2 });
  });

  it("atrasada, cortesia ou do outro modo não muda; pagou, acerta tudo", async () => {
    const { dono, orgId, f } = await cenario();
    await f.avisa("past_due");
    await entrarComo(db, dono, orgId, await pessoa(), "admin");
    expect((await cron(f)).body).toMatchObject({ certas: 0, falhas: 0 });
    await f.avisa("active");
    expect((await cron(f, {}, false)).body).toMatchObject({ certas: 0, falhas: 0 });
    await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [orgId]);
    expect((await cron(f)).body).toMatchObject({ certas: 0, falhas: 0 });
    await db.query("update public.org_subscriptions set status = 'ativa' where org_id = $1", [orgId]);
    await cron(f);
    expect(f.assentos()).toEqual({ alinhavo_confeccao: 2 });
  });

  it("atrasou entre a última leitura e agora: não mexe nos assentos, só atualiza o banco", async () => {
    const { dono, orgId, f } = await cenario();
    await entrarComo(db, dono, orgId, await pessoa(), "admin");
    f.sub.status = "past_due";
    await cron(f);
    expect(f.mudancas).toEqual([]);
    expect(await desde(orgId)).not.toBeNull();
  });

  it("o Stripe falhou: espera, tenta de novo sem cobrar em dobro e avisa na quinta falha", async () => {
    const { dono, orgId, f } = await cenario();
    const admin = await pessoa();
    await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [admin.id]);
    await entrarComo(db, dono, orgId, await pessoa(), "admin");
    // O Stripe aplicou, mas a resposta se perdeu.
    const caiu = { update: async (id: string, p: Record<string, FormValue>) => (await f.atualiza(id, p), Promise.reject(new Error("o Stripe respondeu 500"))) };
    const r = await cron(f, caiu);
    expect(r.body).toMatchObject({ certas: 0, falhas: 1 });
    expect(r.log[0]).toMatch(/falhou: o Stripe respondeu 500/);
    expect((await cron(f)).body).toMatchObject({ certas: 0, falhas: 0 }); // ainda no prazo de espera
    const agora = () => db.query("update public.org_subscriptions set seat_sync_after = now() where org_id = $1", [orgId]);
    const nega = { subscription: async () => Promise.reject(new Error("403")) };
    for (let i = 0; i < 3; i++) (await agora(), await cron(f, nega));
    expect(await avisos(admin)).toEqual([]);
    await agora();
    await cron(f, nega);
    expect((await avisos(admin)).map((a) => a.title)).toEqual(["A cobrança não acompanhou a equipe"]);
    await agora();
    expect((await cron(f)).body).toMatchObject({ certas: 1, falhas: 0 });
    expect(f.assentos()).toEqual({ alinhavo_confeccao: 2 });
    expect(f.mudancas).toHaveLength(1);
  });

  it("assinatura de outra organização não é tocada; sem o segredo, nada roda", async () => {
    const { dono, orgId, f } = await cenario();
    await entrarComo(db, dono, orgId, await pessoa(), "admin");
    const outra = new Falso("11111111-1111-4111-8111-111111111111").sub;
    expect((await cron(f, { subscription: async () => outra })).body).toMatchObject({ certas: 0, falhas: 1 });
    expect(f.mudancas).toEqual([]);
    expect((await cron(f, { dispatchSecret: "" })).status).toBe(401);
    expect((await cron(f, { dispatchSecret: "outro" })).status).toBe(401);
  });
});

describe("quem vê e quem mexe", () => {
  it("os ids do Stripe, só o dono, no modo certo; a equipe e o app não chamam as funções do serviço", async () => {
    const { dono, orgId, f } = await cenario();
    const admin = await pessoa();
    await entrarComo(db, dono, orgId, admin, "admin");
    const conta = (u: User | null, real = true) => as(db, u, async (q) => (await q.query("select * from public.billing_account($1, $2)", [orgId, real])).rows);
    expect(await conta(dono)).toEqual([{ customer_id: f.sub.customer, subscription_id: f.sub.id, provider_status: "active", alive: true }]);
    expect(await conta(dono, false)).toEqual([]);
    await expect(conta(admin)).rejects.toThrow(/Só o dono/);
    await expect(conta(await pessoa())).rejects.toThrow(/Só o dono/);
    await expect(conta(null)).rejects.toThrow();
    await f.avisa("canceled");
    expect(await conta(dono)).toMatchObject([{ alive: false }]);

    for (const sql of ["select * from public.claim_seat_syncs(true)", `select public.finish_seat_sync('${orgId}', true)`, "select past_due_since from public.org_subscriptions"]) {
      await expect(as(db, dono, (q) => q.query(sql))).rejects.toThrow(/permission denied/);
    }
  });
});
