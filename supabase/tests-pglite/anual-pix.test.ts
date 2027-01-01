import { createHmac } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handle } from "../functions/stripe-webhook/handler";
import { refundPix, toPixPayment, type CheckoutNotice } from "../functions/stripe-webhook/pix";
import { RENEW_DAYS, seatGap } from "../../apps/web/src/lib/billing/pix";
import { as, createDb, createUser, type User } from "./db";
import { aceitar, contar, convidar, cpfDe, entrarComo, novaOrg, semCredito } from "./helpers";

let db: PGlite;
let chefe: User;
/** private.today_br como está na migração, antes de o teste trocá-la. */
let hojeDeVerdade = "";
beforeAll(async () => {
  db = await createDb();
  chefe = await createUser(db, "chefe@pix.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [chefe.id]);
  hojeDeVerdade = (await db.query<{ d: string }>("select pg_get_functiondef('private.today_br()'::regprocedure) as d")).rows[0]!.d;
  // O dia de hoje é escolhido pelo teste; a conta de verdade é conferida em "o dia é o de Brasília".
  await db.exec(
    "create or replace function private.today_br() returns date language sql stable set search_path = '' as $$ select current_setting('teste.hoje')::date $$",
  );
}, 60_000);
afterAll(async () => {
  await db?.close();
});

let hojeIso = "";
const hoje = async (dia: string) => {
  hojeIso = dia;
  await db.query("select set_config('teste.hoje', $1, false)", [dia]);
};
beforeEach(() => hoje("2027-03-10"));

let seq = 0;
async function servico<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  await db.exec("set role service_role");
  try {
    const e = Object.entries(args);
    return (await db.query<{ r: T }>(`select public.${fn}(${e.map(([k], i) => `${k} => $${i + 1}`).join(", ")}) as r`, e.map(([, v]) => v))).rows[0]!.r;
  } finally {
    await db.exec("reset role");
  }
}

/** Um aviso assinado, do jeito do Stripe, pela função de verdade. Meio-dia do dia de hoje, se não disser outro. */
async function avisa(type: string, object: unknown, quando = `${hojeIso}T15:00:00Z`) {
  const ms = Date.parse(quando);
  const body = JSON.stringify({ id: `evt_${++seq}`, type, created: ms / 1000, data: { object } });
  const v1 = createHmac("sha256", "whsec_t").update(`${ms / 1000}.${body}`).digest("hex");
  const nunca = async () => {
    throw new Error("não deveria falar com o Stripe");
  };
  const res = await handle(new Request("https://x", { method: "POST", body, headers: { "stripe-signature": `t=${ms / 1000},v1=${v1}` } }), {
    webhookSecret: "whsec_t",
    subscription: nunca,
    apply: nunca,
    recordInvoice: nunca,
    credit: semCredito(),
    pix: { apply: (a) => servico("apply_pix_payment", a), refund: (a) => servico("refund_pix_payment", a) },
    now: () => ms,
    log: () => {},
  });
  return { status: res.status, ...((await res.json()) as { resultado?: string }) };
}

const pagina = (orgId: string, meta: Record<string, string> = {}, over: Partial<CheckoutNotice> = {}): CheckoutNotice => ({
  id: `cs_${++seq}`,
  mode: "payment",
  payment_status: "paid",
  livemode: true,
  amount_total: 119000,
  currency: "brl",
  payment_intent: `pi_${seq}`,
  customer: null,
  metadata: { org_id: orgId, compra: "anual", plano: "confeccao", cheios: "1", estilistas: "0", ...meta },
  ...over,
});
const paga = async (orgId: string, meta: Record<string, string> = {}, over: Partial<CheckoutNotice> = {}, quando?: string) => {
  const p = pagina(orgId, meta, over);
  return { pi: p.payment_intent as string, p, ...(await avisa("checkout.session.completed", p, quando)) };
};
const assentos = (orgId: string, cheios: number, estilistas: number, ate: string, over: Partial<CheckoutNotice> = {}) =>
  paga(orgId, { compra: "assentos", cheios: String(cheios), estilistas: String(estilistas), de: hojeIso, ate }, { amount_total: 5000, ...over });
const devolve = (pi: string, over: Record<string, unknown> = {}) =>
  avisa("charge.refunded", { id: "ch_1", livemode: true, refunded: true, amount: 119000, amount_refunded: 119000, payment_intent: pi, payment_method_details: { type: "pix" }, ...over });

async function cliente() {
  const dono = await createUser(db, `pix${++seq}@w.com`);
  const orgId = (await novaOrg(db, dono, `Ateliê ${seq}`)).id;
  await as(db, dono, (q) =>
    q.query("select public.save_billing_details($1, 'BR', 'Ateliê Linha Reta', $2, '89010000', 'Rua XV', '100', null, 'Centro', 'Blumenau', 'SC')", [orgId, cpfDe(seq)]),
  );
  return { dono, orgId };
}
type Estado = { plan_id: string; status: string; days_left: number | null; billing: string | null; paid_until: string | null; payment_due_at: Date | null; seats: number };
const estado = async (c: { dono: User; orgId: string }) =>
  (await as(db, c.dono, (q) => q.query<Estado>("select *, paid_until::text as paid_until from public.org_plan_status($1)", [c.orgId]))).rows[0]!;
const plano = async (orgId: string) => (await db.query<{ p: string }>("select private.org_plan($1) as p", [orgId])).rows[0]!.p;
const trechos = async (c: { dono: User; orgId: string }, live = true) =>
  (await as(db, c.dono, (q) => q.query<{ t: string }>("select concat_ws(' ', starts_on, ends_on, plan_id, seats, stylist_seats) as t from public.billing_pix($1, $2)", [c.orgId, live]))).rows.map((r) => r.t);
const comeca = (c: { dono: User; orgId: string }, metodo?: string, live = true) =>
  as(db, c.dono, (q) => q.query(metodo ? "select * from public.begin_checkout($1, $2, $3)" : "select * from public.begin_checkout($1, $2)", metodo ? [c.orgId, live, metodo] : [c.orgId, live]));
const avisos = async (u: User) => (await as(db, u, (q) => q.query<{ title: string; body: string }>("select title, body from public.my_notifications()"))).rows;
const notas = async (orgId: string) => (await db.query<{ id: string; reason: string; amount_cents: number; livemode: boolean }>("select id, reason, amount_cents, livemode from public.billing_invoices where org_id = $1 order by id", [orgId])).rows;
const cartao = (orgId: string, o: { sub?: string; status?: string; live?: boolean } = {}) =>
  servico<string>("apply_billing_subscription", {
    p_event_id: `evt_${++seq}`, p_event_type: "customer.subscription.updated", p_observed_at: new Date(Date.now() + ++seq * 1000).toISOString(), p_livemode: o.live ?? true, p_org_id: orgId,
    p_subscription_id: o.sub ?? `sub_${orgId}`, p_customer_id: "cus_1", p_provider_status: o.status ?? "active", p_plan_id: "modelista", p_billing: "mensal", p_currency: "brl",
    p_seats: 1, p_stylist_seats: 0, p_period_end: new Date(Date.now() + 86400_000 * 30).toISOString(), p_cancel_at_period_end: false,
  });
const vencerTeste = (orgId: string) => db.query("update public.org_subscriptions set trial_ends_at = now() - interval '1 day' where org_id = $1", [orgId]);

describe("o que é um Pix nosso", () => {
  it("só a página paga, com os nossos dados; a do cartão e a que espera o dinheiro não contam", () => {
    const org = "8a0c7c38-2b0e-4d36-9a52-6a1c2f3e4b5d";
    expect(toPixPayment(pagina(org), 0)).toMatchObject({ p_org_id: org, p_kind: "anual", p_seats: 1, p_from: null });
    for (const over of [{ payment_status: "unpaid" }, { payment_status: "no_payment_required" }, { mode: "subscription" }, { metadata: { org_id: org } }, { metadata: null }]) {
      expect(toPixPayment(pagina(org, {}, over), 0)).toBeNull();
    }
    for (const over of [{ currency: "usd" }, { amount_total: 0 }, { payment_intent: null }]) expect(() => toPixPayment(pagina(org, {}, over), 0)).toThrow(/ilegível/);
    for (const meta of [{ plano: "gratis" }, { cheios: "" }, { estilistas: "-1" }, { compra: "assentos" }]) {
      expect(() => toPixPayment(pagina(org, meta as unknown as Record<string, string>), 0)).toThrow(/ilegível/);
    }
  });

  it("devolução de cartão nem pergunta ao banco", async () => {
    const nunca = { apply: async () => "x", refund: async () => Promise.reject(new Error("não")) };
    expect(await refundPix("charge.refunded", { payment_intent: "pi_1", refunded: true, payment_method_details: { type: "card" } }, nunca)).toBeNull();
    expect(await refundPix("charge.refunded", { payment_intent: null }, nunca)).toBeNull();
  });
});

describe("o ano pago", () => {
  it("libera 12 meses; venceu sem renovar, vale o Grátis, sem rotina", async () => {
    const c = await cliente();
    await vencerTeste(c.orgId);
    expect(await plano(c.orgId)).toBe("gratis");
    expect((await paga(c.orgId)).resultado).toBe("aplicado");
    expect(await plano(c.orgId)).toBe("confeccao");
    expect(await estado(c)).toMatchObject({ plan_id: "confeccao", status: "ativa", days_left: null, billing: "anual", paid_until: "2028-03-09", payment_due_at: null, seats: 1 });
    await hoje("2028-03-09");
    expect(await plano(c.orgId)).toBe("confeccao");
    await hoje("2028-03-10");
    expect(await plano(c.orgId)).toBe("gratis");
    expect(await estado(c)).toMatchObject({ plan_id: "confeccao", status: "vencida", paid_until: "2028-03-09" });
    // Voltou a pagar: conta de hoje.
    await paga(c.orgId);
    expect(await trechos(c)).toEqual(["2028-03-10 2029-03-09 confeccao 1 0"]);
  });

  it("no teste grátis, o Pix toma o lugar dele; depois do ano, não volta a ser teste", async () => {
    const c = await cliente();
    await paga(c.orgId, { plano: "modelista" });
    expect(await estado(c)).toMatchObject({ plan_id: "modelista", status: "ativa", days_left: null });
    expect(await plano(c.orgId)).toBe("modelista");
  });

  it("aviso repetido, e os dois avisos do mesmo pagamento, valem um só, com uma nota", async () => {
    const c = await cliente();
    const um = await paga(c.orgId);
    expect((await avisa("checkout.session.completed", um.p)).resultado).toBe("repetido");
    expect((await avisa("checkout.session.async_payment_succeeded", um.p)).resultado).toBe("repetido");
    expect(await trechos(c)).toEqual(["2027-03-10 2028-03-09 confeccao 1 0"]);
    expect(await notas(c.orgId)).toEqual([{ id: um.pi, reason: "pix_anual", amount_cents: 119000, livemode: true }]);
  });

  it("página concluída sem o dinheiro não libera; a confirmação depois, sim", async () => {
    const c = await cliente();
    await vencerTeste(c.orgId);
    const p = pagina(c.orgId, {}, { payment_status: "unpaid" });
    expect((await avisa("checkout.session.completed", p)).resultado).toBe("ignorado");
    expect((await avisa("checkout.session.async_payment_failed", p)).resultado).toBe("ignorado");
    expect((await avisa("checkout.session.expired", p)).resultado).toBe("ignorado");
    expect(await plano(c.orgId)).toBe("gratis");
    expect((await avisa("checkout.session.async_payment_succeeded", { ...p, payment_status: "paid" })).resultado).toBe("aplicado");
    expect(await plano(c.orgId)).toBe("confeccao");
  });

  it("o dia é o de Brasília: pago às 23h30 de lá conta aquele dia", async () => {
    const c = await cliente();
    await paga(c.orgId, {}, {}, "2027-03-11T02:30:00Z");
    expect(await trechos(c)).toEqual(["2027-03-10 2028-03-09 confeccao 1 0"]);
    // "Hoje" no banco é a mesma conta, sobre a hora de agora.
    expect(hojeDeVerdade).toContain("(now() at time zone 'America/Sao_Paulo')::date");
    const { rows } = await db.query("select ('2028-03-10T02:59:00Z'::timestamptz at time zone 'America/Sao_Paulo')::date::text as antes, ('2028-03-10T03:00:00Z'::timestamptz at time zone 'America/Sao_Paulo')::date::text as depois");
    expect(rows[0]).toEqual({ antes: "2028-03-09", depois: "2028-03-10" });
  });

  it("renovar antes soma 12 meses, com a equipe nova só no ano novo; pagar duas vezes dá 24 meses", async () => {
    const c = await cliente();
    await paga(c.orgId, { cheios: "2" });
    await hoje("2028-02-20");
    await paga(c.orgId, { cheios: "1", estilistas: "1" });
    expect(await trechos(c)).toEqual(["2028-02-20 2028-03-09 confeccao 2 0", "2028-03-10 2029-03-09 confeccao 1 1"]);
    expect((await estado(c)).paid_until).toBe("2029-03-09");
    await paga(c.orgId, { cheios: "1", estilistas: "1" });
    expect((await estado(c)).paid_until).toBe("2030-03-09");
    expect(await notas(c.orgId)).toHaveLength(3);
  });

  it("29 de fevereiro e ano bissexto não perdem dia", async () => {
    await hoje("2028-02-29");
    const c = await cliente();
    await paga(c.orgId);
    expect(await trechos(c)).toEqual(["2028-02-29 2029-02-27 confeccao 1 0"]);
  });
});

describe("teste e real", () => {
  it("o pagamento de teste não soma com o de verdade, não vira nota de verdade nem gasta a vaga de fundador", async () => {
    const c = await cliente();
    await paga(c.orgId, { plano: "modelista" }, { livemode: false });
    expect(await plano(c.orgId)).toBe("modelista");
    await comeca(c, "pix");
    await comeca(c);
    await paga(c.orgId);
    expect(await plano(c.orgId)).toBe("confeccao");
    expect(await trechos(c)).toEqual(["2027-03-10 2028-03-09 confeccao 1 0"]);
    expect((await notas(c.orgId)).map((n) => n.livemode).sort()).toEqual([false, true]);
    const { rows } = await db.query("select livemode from public.billing_founders where org_id = $1 order by livemode", [c.orgId]);
    expect(rows).toEqual([{ livemode: false }, { livemode: true }]);
  });
});

describe("devolução", () => {
  it("inteira derruba o plano na hora e avisa a plataforma; repetida não faz nada", async () => {
    const c = await cliente();
    await vencerTeste(c.orgId);
    const { pi } = await paga(c.orgId);
    expect((await devolve(pi)).resultado).toBe("devolvido");
    expect(await plano(c.orgId)).toBe("gratis");
    expect((await devolve(pi)).resultado).toBe("repetido");
    expect((await avisos(chefe)).filter((a) => a.title === "Pix devolvido" && a.body.includes(pi))).toHaveLength(1);
    // O mesmo aviso de pagamento, atrasado, não ressuscita o ano.
    expect((await avisa("checkout.session.completed", pagina(c.orgId, {}, { payment_intent: pi }))).resultado).toBe("repetido");
    expect(await plano(c.orgId)).toBe("gratis");
  });

  it("que chega antes do pagamento: ele já nasce devolvido, mas a nota do dinheiro que entrou aparece", async () => {
    const c = await cliente();
    await vencerTeste(c.orgId);
    const pi = `pi_antes${++seq}`;
    expect((await devolve(pi)).resultado).toBe("guardado");
    expect((await paga(c.orgId, {}, { payment_intent: pi })).resultado).toBe("devolvido");
    expect(await plano(c.orgId)).toBe("gratis");
    expect(await notas(c.orgId)).toHaveLength(1);
    expect((await paga(c.orgId, {}, { payment_intent: pi })).resultado).toBe("repetido");
  });

  it("do primeiro de dois anos: o segundo anda para hoje, sem buraco, e o assento a mais acompanha", async () => {
    const c = await cliente();
    const um = await paga(c.orgId);
    await paga(c.orgId);
    await assentos(c.orgId, 1, 0, "2029-03-09");
    await hoje("2027-04-01");
    await devolve(um.pi);
    expect(await trechos(c)).toEqual(["2027-04-01 2028-03-31 confeccao 2 0"]);
  });

  it("parcial só avisa; contestação vale como inteira", async () => {
    const c = await cliente();
    const { pi } = await paga(c.orgId);
    expect((await devolve(pi, { refunded: false, amount_refunded: 1000 })).resultado).toBe("parcial");
    expect((await devolve(pi, { refunded: false, amount_refunded: 1000 })).resultado).toBe("parcial");
    expect((await avisos(chefe)).filter((a) => a.title === "Devolução parcial de um Pix" && a.body.includes(pi))).toHaveLength(1);
    expect(await plano(c.orgId)).toBe("confeccao");
    await vencerTeste(c.orgId);
    expect((await avisa("charge.dispute.created", { id: "du_1", livemode: true, amount: 119000, payment_intent: pi })).resultado).toBe("devolvido");
    expect(await plano(c.orgId)).toBe("gratis");
  });
});

describe("cartão, cortesia e Pix", () => {
  it("um não abre enquanto o outro vale; a renovação só perto do vencimento", async () => {
    const c = await cliente();
    await comeca(c);
    await comeca(c, "pix");
    await expect(comeca(c, "pix-assentos")).rejects.toThrow(/não tem um ano pago/);
    await expect(comeca(c, "boleto")).rejects.toThrow(/forma de pagamento/);
    await as(db, c.dono, (q) => q.query("select public.swap_checkout($1, 'cs_x')", [c.orgId]));
    await paga(c.orgId);
    expect((await db.query("select 1 from public.org_checkouts where org_id = $1", [c.orgId])).rows).toEqual([]);
    await expect(comeca(c)).rejects.toThrow(/já está pago no Pix até 09\/03\/2028/);
    await expect(comeca(c, "pix")).rejects.toThrow(/renovação abre 60 dias antes/);
    await comeca(c, "pix-assentos");
    await hoje("2028-01-09");
    await comeca(c, "pix");
    await hoje("2028-03-10");
    await comeca(c);
    await cartao(c.orgId);
    for (const m of ["cartao", "pix", "pix-assentos"]) await expect(comeca(c, m)).rejects.toThrow(/já tem uma assinatura/);
  });

  it("aviso velho do cartão cancelado não derruba o ano pago, e a função dos assentos não mexe nele", async () => {
    const c = await cliente();
    await cartao(c.orgId);
    await cartao(c.orgId, { status: "canceled" });
    expect(await plano(c.orgId)).toBe("gratis");
    expect((await paga(c.orgId)).resultado).toBe("aplicado");
    await cartao(c.orgId, { status: "canceled" });
    expect(await plano(c.orgId)).toBe("confeccao");
    expect(await estado(c)).toMatchObject({ status: "ativa", plan_id: "confeccao" });
    const { rows } = await db.query("select * from public.claim_seat_syncs(true, 50)");
    expect(rows.filter((r) => (r as { org_id: string }).org_id === c.orgId)).toEqual([]);
    await hoje("2028-03-10");
    expect(await estado(c)).toMatchObject({ status: "vencida", plan_id: "confeccao", paid_until: "2028-03-09" });
  });

  it("os dois ao mesmo tempo, por qualquer ordem: nada some, e a plataforma fica sabendo", async () => {
    const a = await cliente();
    await cartao(a.orgId);
    const pix = await paga(a.orgId);
    expect(pix.resultado).toBe("conferir");
    expect(await trechos(a)).toHaveLength(1);
    expect((await avisos(chefe)).some((n) => n.body.includes(pix.pi) && n.body.includes("cobrança em dobro"))).toBe(true);
    const b = await cliente();
    await paga(b.orgId);
    await cartao(b.orgId);
    expect((await avisos(chefe)).some((n) => n.title === "Assinatura no cartão com ano pago no Pix" && n.body.includes(`sub_${b.orgId}`))).toBe(true);
    expect(await plano(b.orgId)).toBe("confeccao");
  });

  it("cartão vencido com um Pix antigo: quem manda é o cartão", async () => {
    const c = await cliente();
    await paga(c.orgId);
    await hoje("2028-04-01");
    await cartao(c.orgId, { status: "past_due" });
    await db.query("update public.org_subscriptions set past_due_since = now() - interval '20 days' where org_id = $1", [c.orgId]);
    expect(await estado(c)).toMatchObject({ status: "vencida", plan_id: "modelista", billing: "mensal", paid_until: null });
    expect((await estado(c)).payment_due_at).not.toBeNull();
  });

  it("cortesia continua cortesia; o pagamento fica guardado e alguém confere", async () => {
    const c = await cliente();
    await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [c.orgId]);
    await expect(comeca(c, "pix")).rejects.toThrow(/cortesia/);
    expect((await paga(c.orgId, { plano: "modelista" })).resultado).toBe("conferir");
    expect(await estado(c)).toMatchObject({ status: "cortesia", plan_id: "confeccao", paid_until: null });
    expect(await plano(c.orgId)).toBe("confeccao");
  });

  it("organização apagada: o dinheiro vira nota e aviso, sem plano", async () => {
    const c = await cliente();
    await paga(c.orgId);
    await db.query("delete from public.orgs where id = $1", [c.orgId]);
    const tarde = await paga(c.orgId);
    expect(tarde.resultado).toBe("sem-organizacao");
    expect((await db.query("select org_id, state from public.billing_pix_payments where id = $1", [tarde.pi])).rows).toEqual([{ org_id: null, state: "pago" }]);
    expect((await db.query("select 1 from public.billing_invoices where id = $1", [tarde.pi])).rows).toHaveLength(1);
  });

  it("o superadmin vê o plano do Pix e não o muda à mão; cortesia pode", async () => {
    const c = await cliente();
    await paga(c.orgId, { plano: "modelista" });
    const ficha = (await as(db, chefe, (q) => q.query<{ v: { plan: Record<string, unknown> } }>("select public.platform_client($1) as v", [c.orgId]))).rows[0]!.v.plan;
    expect(ficha).toMatchObject({ plan_id: "modelista", status: "ativa", paid_until: "2028-03-09" });
    const lista = (await as(db, chefe, (q) => q.query<{ id: string; plan_id: string; status: string }>("select * from public.platform_clients()"))).rows.find((r) => r.id === c.orgId);
    expect(lista).toMatchObject({ plan_id: "modelista", status: "ativa" });
    await expect(as(db, chefe, (q) => q.query("select public.platform_set_subscription($1, 'cancelada')", [c.orgId]))).rejects.toThrow(/pago no Pix/);
    await as(db, chefe, (q) => q.query("select public.platform_set_subscription($1, 'cortesia')", [c.orgId]));
    expect((await estado(c)).status).toBe("cortesia");
    // Na cortesia a equipe cresce livre, mesmo com um ano de 1 assento pago.
    await entrarComo(db, c.dono, c.orgId, await createUser(db, `cor${++seq}@w.com`), "modelista");
  });

  it("encerrar o ano à mão (o SQL do docs/07): sai do plano e abre o cartão e o Pix", async () => {
    const c = await cliente();
    await vencerTeste(c.orgId);
    await paga(c.orgId);
    await paga(c.orgId);
    await db.query("update public.billing_pix_payments set state = 'devolvido', refunded_at = now() where org_id = $1 and livemode and state = 'pago' and ends_on >= private.today_br()", [c.orgId]);
    expect(await plano(c.orgId)).toBe("gratis");
    await comeca(c);
    await comeca(c, "pix");
  });
});

describe("a equipe no meio do ano", () => {
  it("só entra quem tem assento pago; paga a diferença, entra; quem sai deixa o lugar livre", async () => {
    const c = await cliente();
    await paga(c.orgId);
    const ana = await createUser(db, `ana${++seq}@w.com`);
    const convite = await convidar(db, c.dono, c.orgId, ana.email);
    await expect(aceitar(db, ana, convite.token)).rejects.toThrow(/Falta um assento/);
    // Leitura não ocupa.
    const leitor = await createUser(db, `lei${++seq}@w.com`);
    await entrarComo(db, c.dono, c.orgId, leitor, "leitura");
    expect((await assentos(c.orgId, 1, 0, "2028-03-09")).resultado).toBe("aplicado");
    expect(await trechos(c)).toEqual(["2027-03-10 2028-03-09 confeccao 2 0"]);
    await aceitar(db, ana, convite.token);
    await expect(as(db, c.dono, (q) => q.query("update public.org_members set role = 'modelista' where org_id = $1 and user_id = $2", [c.orgId, leitor.id]))).rejects.toThrow(/Falta um assento/);
    await as(db, c.dono, (q) => q.query("delete from public.org_members where org_id = $1 and user_id = $2", [c.orgId, ana.id]));
    await as(db, c.dono, (q) => q.query("update public.org_members set role = 'modelista' where org_id = $1 and user_id = $2", [c.orgId, leitor.id]));
    expect((await notas(c.orgId)).map((n) => n.reason).sort()).toEqual(["pix_anual", "pix_assentos"]);
    await vencerTeste(c.orgId);
    await hoje("2028-03-10");
    expect(await plano(c.orgId)).toBe("gratis");
  });

  it("estilista: o lugar dela, ou um cheio vago; subir de papel pede o cheio, e baixar sempre pode", async () => {
    const c = await cliente();
    await paga(c.orgId, { cheios: "2", estilistas: "1" });
    const [e1, e2, e3] = await Promise.all([1, 2, 3].map(() => createUser(db, `est${++seq}@w.com`)));
    await entrarComo(db, c.dono, c.orgId, e1!, "estilista");
    await entrarComo(db, c.dono, c.orgId, e2!, "estilista");
    await expect(entrarComo(db, c.dono, c.orgId, e3!, "estilista")).rejects.toThrow(/Falta um assento/);
    const papel = (u: User, r: string) => as(db, c.dono, (q) => q.query("update public.org_members set role = $3 where org_id = $1 and user_id = $2", [c.orgId, u.id, r]));
    await papel(e1!, "modelista");
    await expect(papel(e2!, "admin")).rejects.toThrow(/Falta um assento/);
    await papel(e1!, "estilista");
  });

  it("o app e o banco concordam: quem cabe, e quando a renovação abre", async () => {
    expect((await db.query("select private.pix_renew_days() as d")).rows).toEqual([{ d: RENEW_DAYS }]);
    for (const [plano, cheios, estilistas] of [["confeccao", 2, 1], ["confeccao", 3, 0], ["modelista", 2, 0]] as const) {
      const c = await cliente();
      await paga(c.orgId, { plano, cheios: String(cheios), estilistas: String(estilistas) });
      const equipe: ("owner" | "modelista" | "estilista" | "leitura")[] = ["owner"];
      for (const papel of ["estilista", "leitura", "estilista", "modelista", "estilista"] as const) {
        const falta = seatGap([{ starts_on: "2027-03-10", ends_on: "2028-03-09", plan_id: plano, seats: cheios, stylist_seats: estilistas }], [...equipe, papel]);
        const entrou = await entrarComo(db, c.dono, c.orgId, await createUser(db, `eq${++seq}@w.com`), papel).then(() => true, () => false);
        expect(entrou, `${plano} ${equipe.join()} + ${papel}`).toBe(falta.full + falta.stylists === 0);
        if (entrou) equipe.push(papel);
      }
    }
  });

  it("no Modelista a estilista ocupa assento cheio", async () => {
    const c = await cliente();
    await paga(c.orgId, { plano: "modelista", cheios: "2" });
    await entrarComo(db, c.dono, c.orgId, await createUser(db, `m${++seq}@w.com`), "estilista");
    await expect(entrarComo(db, c.dono, c.orgId, await createUser(db, `m${++seq}@w.com`), "estilista")).rejects.toThrow(/Falta um assento/);
  });

  it("equipe que já era maior que o pago: ninguém sai, mas ninguém entra; baixar o papel pode", async () => {
    const c = await cliente();
    const b = await createUser(db, `b${++seq}@w.com`);
    await entrarComo(db, c.dono, c.orgId, b, "modelista");
    await paga(c.orgId);
    await expect(entrarComo(db, c.dono, c.orgId, await createUser(db, `c${++seq}@w.com`), "estilista")).rejects.toThrow(/Falta um assento/);
    await as(db, c.dono, (q) => q.query("update public.org_members set role = 'estilista' where org_id = $1 and user_id = $2", [c.orgId, b.id]));
  });

  it("conta também o ano já renovado: lugar vago só neste ano não basta", async () => {
    const c = await cliente();
    await paga(c.orgId, { cheios: "2" });
    await paga(c.orgId, { cheios: "1" });
    await expect(entrarComo(db, c.dono, c.orgId, await createUser(db, `d${++seq}@w.com`), "modelista")).rejects.toThrow(/Falta um assento/);
  });

  it("no cartão, no teste e na cortesia a equipe cresce como antes", async () => {
    for (const prepara of [async () => {}, (o: string) => cartao(o), (o: string) => db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [o])]) {
      const c = await cliente();
      await prepara(c.orgId);
      await entrarComo(db, c.dono, c.orgId, await createUser(db, `x${++seq}@w.com`), "modelista");
      expect(await contar(db, c.dono, "select 1 from public.org_members where org_id = $1", [c.orgId])).toBe(2);
    }
  });
});

describe("avisos de vencimento", () => {
  const lembra = () => servico<number>("remind_pix_due", { p_livemode: true });
  it("30, 7 e 1 dia, uma vez cada, só para o dono; renovou, não avisa", async () => {
    await hoje("2030-03-10");
    await lembra();
    const c = await cliente();
    const b = await createUser(db, `av${++seq}@w.com`);
    await entrarComo(db, c.dono, c.orgId, b, "admin");
    await paga(c.orgId, { cheios: "2" });
    const titulos = async (u: User) => (await avisos(u)).map((a) => a.title).filter((t) => t.startsWith("O plano anual")).reverse();
    for (const [dia, n] of [["2031-02-06", 0], ["2031-02-07", 1], ["2031-02-07", 0], ["2031-02-20", 0], ["2031-03-02", 1], ["2031-03-08", 1], ["2031-03-09", 0], ["2031-03-10", 0]] as const) {
      await hoje(dia);
      expect(await lembra(), dia).toBe(n);
    }
    expect([...(await titulos(c.dono))].sort()).toEqual(["O plano anual vence amanhã", "O plano anual vence em 30 dias", "O plano anual vence em 7 dias"]);
    expect(await titulos(b)).toEqual([]);
  });

  it("rotina parada: sai só o mais perto; e a renovação cala os avisos", async () => {
    await hoje("2032-03-10");
    await lembra();
    const c = await cliente();
    await paga(c.orgId);
    await hoje("2033-03-05");
    expect(await lembra()).toBe(1);
    await paga(c.orgId);
    await hoje("2033-03-09");
    expect(await lembra()).toBe(0);
  });
});

describe("vaga de fundador e indicação", () => {
  it("o primeiro Pix ocupa a vaga; assento a mais não abre outra", async () => {
    await db.query("delete from public.billing_founders");
    const c = await cliente();
    await paga(c.orgId);
    await assentos(c.orgId, 1, 0, "2028-03-09");
    expect((await db.query("select 1 from public.billing_founders where org_id = $1 and livemode", [c.orgId])).rows).toHaveLength(1);
  });

  it("o primeiro pagamento no Pix faz nascer o crédito da indicação; a devolução o cancela", async () => {
    await db.query("update public.referral_settings set enabled = true, referrer_value = 20, referred_value = 20");
    const amigo = await cliente();
    const codigo = (await as(db, amigo.dono, (q) => q.query<{ c: string }>("select public.my_referral_code() as c"))).rows[0]!.c;
    const novo = await createUser(db, `ind${++seq}@w.com`);
    await as(db, novo, (q) => q.query("select public.claim_referral($1)", [codigo]));
    const orgId = (await novaOrg(db, novo)).id;
    await as(db, novo, (q) => q.query("select public.save_billing_details($1, 'BR', 'Nova Cliente', $2, '89010000', 'Rua XV', '1', null, 'Centro', 'Blumenau', 'SC')", [orgId, cpfDe(++seq)]));
    const { pi } = await paga(orgId);
    const creditos = async () => (await db.query<{ status: string }>("select status from public.referral_rewards where org_id = $1", [orgId])).rows.map((r) => r.status);
    expect((await creditos()).length).toBeGreaterThan(0);
    expect(new Set(await creditos())).toEqual(new Set(["pendente"]));
    await devolve(pi);
    expect(new Set(await creditos())).toEqual(new Set(["cancelado"]));
    await db.query("update public.referral_settings set enabled = false");
  });
});

describe("quem pode", () => {
  it("ninguém grava pagamento nem lê a tabela pelo app; só o dono vê o que está pago", async () => {
    const c = await cliente();
    await paga(c.orgId, { cheios: "2" });
    const admin = await createUser(db, `adm${++seq}@w.com`);
    await entrarComo(db, c.dono, c.orgId, admin, "admin");
    for (const u of [c.dono, admin, null]) {
      for (const sql of [
        "select * from public.billing_pix_payments",
        "select * from public.billing_pix_reminders",
        "select public.remind_pix_due(true)",
        "select public.refund_pix_payment('pi_1', true, true, true, 1)",
        "select public.apply_pix_payment('pi_z', true, null, 'anual', 'confeccao', 1, 0, null, null, 1, 'brl', null, now())",
      ]) {
        await expect(as(db, u, (q) => q.query(sql)), sql).rejects.toThrow(/permission denied/);
      }
    }
    await expect(as(db, admin, (q) => q.query("select * from public.billing_pix($1, true)", [c.orgId]))).rejects.toThrow(/Só o dono/);
    await expect(as(db, null, (q) => q.query("select * from public.billing_pix($1, true)", [c.orgId]))).rejects.toThrow(/permission denied/);
  });
});
