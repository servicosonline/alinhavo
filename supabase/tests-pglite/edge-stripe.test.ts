import { createHmac } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handle, validSignature, type Applied, type Deps, type StripeSubscription } from "../functions/stripe-webhook/handler";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg, semCredito, semPix } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const SECRET = "whsec_teste";
let agora = Date.parse("2026-12-22T12:00:00Z");
let seq = 0;

const assina = (corpo: string, segredo = SECRET, t = Math.floor(agora / 1000)) =>
  `t=${t},v1=${createHmac("sha256", segredo).update(`${t}.${corpo}`).digest("hex")}`;

function sub(orgId: string | null, over: Partial<StripeSubscription> = {}, plano = "alinhavo_confeccao", cheios = 1, estilistas = 0): StripeSubscription {
  const fim = Date.parse("2027-01-22T12:00:00Z") / 1000;
  const item = (product: string, quantity: number) => ({ id: `si_${product}`, quantity, current_period_end: fim, price: { product, recurring: { interval: "month" } } });
  return {
    id: `sub_${++seq}`,
    status: "active",
    livemode: true,
    currency: "brl",
    customer: "cus_1",
    cancel_at: null,
    cancel_at_period_end: false,
    metadata: orgId ? { org_id: orgId } : {},
    items: { data: [item(plano, cheios), ...(estilistas ? [item("alinhavo_estilista", estilistas)] : [])] },
    ...over,
  };
}

/** O banco de verdade (PGlite), com a chave de serviço, como na Edge Function. */
async function apply(a: Applied): Promise<string> {
  await db.exec("set role service_role");
  try {
    const args = Object.entries(a);
    const { rows } = await db.query<{ r: string }>(
      `select public.apply_billing_subscription(${args.map(([k], i) => `${k} => $${i + 1}`).join(", ")}) as r`,
      args.map(([, v]) => v),
    );
    return rows[0]!.r;
  } finally {
    await db.exec("reset role");
  }
}

const deps = (atual: StripeSubscription, over: Partial<Deps> = {}): Deps => ({
  webhookSecret: SECRET,
  subscription: async () => atual,
  apply,
  recordInvoice: async () => "registrada",
  credit: semCredito(),
    pix: semPix(),
  now: () => (agora += 1000),
  log: () => {},
  ...over,
});

/** Manda um aviso assinado sobre a assinatura, no estado em que ela está no Stripe. */
async function avisa(atual: StripeSubscription, opts: { id?: string; type?: string; header?: string; deps?: Partial<Deps> } = {}) {
  const body = JSON.stringify({ id: opts.id ?? `evt_${++seq}`, type: opts.type ?? "customer.subscription.updated", data: { object: { id: atual.id } } });
  const res = await handle(
    new Request("https://x/functions/v1/stripe-webhook", { method: "POST", body, headers: { "stripe-signature": opts.header ?? assina(body) } }),
    deps(atual, opts.deps),
  );
  return { status: res.status, body: (await res.json()) as { resultado?: string; error?: string } };
}

async function cenario(): Promise<{ dono: User; orgId: string }> {
  const dono = await createUser(db, `stripe${++seq}@w.com`);
  return { dono, orgId: (await novaOrg(db, dono)).id };
}
const linha = async (orgId: string) =>
  (
    await db.query<{ status: string; plan_id: string; seats: number; stylist_seats: number; billing: string; provider_subscription_id: string | null; cancel_at_period_end: boolean }>(
      "select status, plan_id, seats, stylist_seats, billing, provider_subscription_id, cancel_at_period_end from public.org_subscriptions where org_id = $1",
      [orgId],
    )
  ).rows[0]!;
const vence = (orgId: string) => db.query("update public.org_subscriptions set trial_ends_at = now() - interval '1 day' where org_id = $1", [orgId]);
const libera = async (dono: User, orgId: string, recurso: string) =>
  (await as(db, dono, (q) => q.query<{ ok: boolean }>("select private.plan_allows($1, $2) as ok", [orgId, recurso]))).rows[0]!.ok;

describe("assinatura do aviso", () => {
  const body = '{"a":1}';
  it("aceita a certa, e qualquer v1 entre várias", async () => {
    expect(await validSignature(assina(body), body, SECRET, agora)).toBe(true);
    const [t, v1] = assina(body).split(",");
    expect(await validSignature(`${t},v1=${"0".repeat(64)},${v1},v0=abc,destination=we_1`, body, SECRET, agora)).toBe(true);
  });

  it("recusa segredo errado, corpo trocado, só v0, vencida, vazia e função sem segredo", async () => {
    expect(await validSignature(assina(body, "whsec_outro"), body, SECRET, agora)).toBe(false);
    expect(await validSignature(assina(body), '{"a":2}', SECRET, agora)).toBe(false);
    expect(await validSignature(assina(body).replace("v1=", "v0="), body, SECRET, agora)).toBe(false);
    expect(await validSignature(assina(body, SECRET, Math.floor(agora / 1000) - 301), body, SECRET, agora)).toBe(false);
    expect(await validSignature(assina(body, SECRET, Math.floor(agora / 1000) + 301), body, SECRET, agora)).toBe(false);
    for (const h of [null, "", "t=,v1=", "lixo"]) expect(await validSignature(h, body, SECRET, agora)).toBe(false);
    expect(await validSignature(assina(body, ""), body, "", agora)).toBe(false);
  });
});

describe("aviso → plano", () => {
  it("pagar libera o plano: do Grátis (teste vencido) para o Confecção, com os assentos", async () => {
    const { dono, orgId } = await cenario();
    await vence(orgId);
    expect(await libera(dono, orgId, "encaixe")).toBe(false);
    expect(await avisa(sub(orgId, {}, "alinhavo_confeccao", 2, 3))).toEqual({ status: 200, body: { resultado: "aplicado" } });
    expect(await libera(dono, orgId, "encaixe")).toBe(true);
    expect(await linha(orgId)).toMatchObject({ status: "ativa", plan_id: "confeccao", seats: 2, stylist_seats: 3, billing: "mensal" });
    const { rows } = await as(db, dono, (q) => q.query("select plan_id, status from public.org_plan_status($1)", [orgId]));
    expect(rows).toEqual([{ plan_id: "confeccao", status: "ativa" }]);
  });

  it("o Modelista libera só o que é dele", async () => {
    const { dono, orgId } = await cenario();
    await avisa(sub(orgId, {}, "alinhavo_modelista"));
    expect(await libera(dono, orgId, "scan")).toBe(true);
    expect(await libera(dono, orgId, "encaixe")).toBe(false);
  });

  it("aviso falso é recusado e não busca nem grava nada", async () => {
    const { orgId } = await cenario();
    let tocou = false;
    const espia = { subscription: async () => ((tocou = true), sub(orgId)), apply: async () => ((tocou = true), "") };
    const r = await avisa(sub(orgId), { header: `t=${Math.floor(agora / 1000)},v1=${"a".repeat(64)}`, deps: espia });
    expect(r.status).toBe(400);
    expect(tocou).toBe(false);
    expect((await linha(orgId)).status).toBe("trial");
  });

  it("repetido não faz nada; leitura mais velha que a aplicada também não", async () => {
    const { orgId } = await cenario();
    const s = sub(orgId);
    await avisa(s, { id: "evt_unico" });
    expect((await avisa({ ...s, status: "canceled" }, { id: "evt_unico" })).body.resultado).toBe("repetido");
    const velha = await avisa({ ...s, status: "canceled" }, { deps: { now: () => agora - 60_000 } });
    expect(velha.body.resultado).toBe("antigo");
    expect((await linha(orgId)).status).toBe("ativa");
  });

  it("cortesia nunca muda, e o dono da plataforma é avisado uma vez", async () => {
    const { orgId } = await cenario();
    const chefe = await createUser(db, `chefe${++seq}@w.com`);
    await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [chefe.id]);
    await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [orgId]);
    const antes = await linha(orgId);
    const s = sub(orgId, {}, "alinhavo_modelista");
    expect((await avisa(s)).body.resultado).toBe("cortesia");
    await avisa(s);
    await avisa({ ...s, status: "canceled" });
    expect(await linha(orgId)).toEqual(antes);
    const { rows } = await db.query("select 1 from public.notifications where audience_value = $1", [chefe.id]);
    expect(rows).toHaveLength(1);
  });

  it("quem assinava e virou cortesia: o plano fica, e a assinatura encerrada não prende a organização", async () => {
    const { dono, orgId } = await cenario();
    const s = sub(orgId, {}, "alinhavo_modelista");
    await avisa(s);
    await db.query("update public.org_subscriptions set status = 'cortesia', plan_id = 'confeccao' where org_id = $1", [orgId]);
    const apaga = () => as(db, dono, (q) => q.query("delete from public.orgs where id = $1", [orgId]));
    expect((await avisa({ ...s, status: "canceled" }, { deps: { now: () => agora - 60_000 } })).body.resultado).toBe("cortesia");
    await expect(apaga()).rejects.toThrow(/Cancele a assinatura/);
    expect((await avisa({ ...s, status: "canceled" })).body.resultado).toBe("cortesia");
    expect(await linha(orgId)).toMatchObject({ status: "cortesia", plan_id: "confeccao" });
    await apaga();
  });

  it("cartão recusado (incomplete) não derruba o teste grátis", async () => {
    const { orgId } = await cenario();
    const s = sub(orgId, { status: "incomplete" });
    expect((await avisa(s)).body.resultado).toBe("aguardando");
    expect((await avisa({ ...s, status: "incomplete_expired" })).body.resultado).toBe("outra");
    expect(await linha(orgId)).toMatchObject({ status: "trial", provider_subscription_id: null });
  });

  it("pagamento atrasado mantém; cancelada ou não paga cai no Grátis; assinar de novo volta", async () => {
    const { dono, orgId } = await cenario();
    const s = sub(orgId);
    await avisa(s);
    await avisa({ ...s, status: "past_due" });
    expect((await linha(orgId)).status).toBe("ativa");
    await avisa({ ...s, status: "unpaid" });
    expect((await linha(orgId)).status).toBe("cancelada");
    await avisa({ ...s, status: "canceled" }, { type: "customer.subscription.deleted" });
    expect(await libera(dono, orgId, "moldes")).toBe(false);
    expect((await avisa(sub(orgId))).body.resultado).toBe("aplicado");
    // O aviso atrasado da assinatura antiga não derruba a nova.
    expect((await avisa({ ...s, status: "canceled" })).body.resultado).toBe("outra");
    expect((await linha(orgId)).status).toBe("ativa");
  });

  it("cancelamento marcado fica escrito, pelos dois jeitos do Stripe", async () => {
    const { orgId } = await cenario();
    const s = sub(orgId);
    await avisa({ ...s, cancel_at_period_end: true });
    expect(await linha(orgId)).toMatchObject({ status: "ativa", cancel_at_period_end: true });
    await avisa(s);
    expect((await linha(orgId)).cancel_at_period_end).toBe(false);
    await avisa({ ...s, cancel_at: 1_800_000_000 });
    expect((await linha(orgId)).cancel_at_period_end).toBe(true);
  });

  it("segunda assinatura viva não toma o lugar da primeira; a de teste nunca substitui a real, a real substitui a de teste", async () => {
    const { orgId } = await cenario();
    const teste = sub(orgId, { livemode: false });
    await avisa(teste);
    const real = sub(orgId);
    expect((await avisa(real)).body.resultado).toBe("aplicado");
    expect((await avisa(sub(orgId))).body.resultado).toBe("duplicada");
    expect((await avisa(sub(orgId, { livemode: false }))).body.resultado).toBe("duplicada");
    await avisa({ ...real, status: "canceled" });
    expect((await avisa(sub(orgId, { livemode: false }))).body.resultado).toBe("outra");
    expect((await linha(orgId)).provider_subscription_id).toBe(real.id);
  });

  it("sem organização nossa: 200, para o Stripe não insistir", async () => {
    for (const s of [sub(null), sub("nao-e-uuid"), sub("00000000-0000-4000-8000-000000000000")]) {
      expect(await avisa(s)).toEqual({ status: 200, body: { resultado: "sem-organizacao" } });
    }
  });

  it("falha na busca ou no banco: 500, e o mesmo aviso funciona na nova tentativa", async () => {
    const { orgId } = await cenario();
    const s = sub(orgId);
    const cai = async () => {
      throw new Error("fora do ar");
    };
    expect((await avisa(s, { id: "evt_volta", deps: { subscription: cai } })).status).toBe(500);
    // Produto desconhecido: o banco recusa e nem o registro do aviso fica.
    expect((await avisa({ ...s, items: sub(orgId, {}, "outro_produto").items }, { id: "evt_volta" })).status).toBe(500);
    expect((await avisa(s, { id: "evt_volta" })).body.resultado).toBe("aplicado");
  });

  it("outros avisos e outros métodos", async () => {
    const { orgId } = await cenario();
    expect((await avisa(sub(orgId), { type: "invoice.payment_succeeded" })).body.resultado).toBe("ignorado");
    expect((await handle(new Request("https://x"), deps(sub(orgId)))).status).toBe(405);
  });
});

describe("quem lê e quem escreve", () => {
  it("ninguém aplica aviso nem escreve pelo app; a equipe não vê os ids do Stripe", async () => {
    const { dono, orgId } = await cenario();
    const leitura = await createUser(db, `leit${++seq}@w.com`);
    await entrarComo(db, dono, orgId, leitura, "leitura");
    await avisa(sub(orgId));
    const negado = /permission denied/;
    for (const quem of [dono, null]) {
      await expect(
        as(db, quem, (q) =>
          q.query("select public.apply_billing_subscription('e','t',now(),true,$1,'sub_x','cus_x','active','confeccao','mensal','brl',1,0,now(),false)", [orgId]),
        ),
      ).rejects.toThrow(negado);
      await expect(as(db, quem, (q) => q.query("select * from public.billing_events"))).rejects.toThrow(negado);
    }
    await expect(as(db, dono, (q) => q.query("update public.org_subscriptions set seats = 9 where org_id = $1", [orgId]))).rejects.toThrow(negado);
    await expect(as(db, dono, (q) => q.query("select provider_customer_id from public.org_subscriptions"))).rejects.toThrow(negado);
    const { rows } = await as(db, leitura, (q) => q.query("select plan_id, billing, stylist_seats from public.org_subscriptions"));
    expect(rows).toEqual([{ plan_id: "confeccao", billing: "mensal", stylist_seats: 0 }]);
  });

  it("organização com assinatura viva não se apaga", async () => {
    const { dono, orgId } = await cenario();
    const s = sub(orgId);
    await avisa(s);
    const apaga = () => as(db, dono, (q) => q.query("delete from public.orgs where id = $1", [orgId]));
    await expect(apaga()).rejects.toThrow(/Cancele a assinatura/);
    await avisa({ ...s, status: "canceled" });
    await apaga();
    expect(await linha(orgId)).toBeUndefined();
  });
});
