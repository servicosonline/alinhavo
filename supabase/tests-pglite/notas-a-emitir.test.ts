import { createHmac } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handle, type PaidInvoice, type StripeInvoice } from "../functions/stripe-webhook/handler";
import { as, createDb, createUser, type User } from "./db";
import { novaOrg, semCredito, semPix } from "./helpers";

let db: PGlite;
let chefe: User;
beforeAll(async () => {
  db = await createDb();
  chefe = await createUser(db, "chefe@notas.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [chefe.id]);
}, 60_000);
afterAll(async () => {
  await db?.close();
});

let seq = 0;
const agora = Date.parse("2026-12-22T12:00:00Z");
const PAGO = Date.parse("2026-12-22T01:30:00Z") / 1000;

async function record(a: PaidInvoice): Promise<string> {
  await db.exec("set role service_role");
  try {
    const args = Object.entries(a);
    const { rows } = await db.query<{ r: string }>(
      `select public.record_billing_invoice(${args.map(([k], i) => `${k} => $${i + 1}`).join(", ")}) as r`,
      args.map(([, v]) => v),
    );
    return rows[0]!.r;
  } finally {
    await db.exec("reset role");
  }
}

function fatura(orgId: string | null, over: Partial<StripeInvoice> = {}): StripeInvoice {
  return {
    id: `in_${++seq}`,
    livemode: true,
    currency: "brl",
    amount_paid: 11900,
    number: `ALIN-${seq}`,
    billing_reason: "subscription_create",
    created: PAGO - 60,
    customer: `cus_${seq}`,
    status_transitions: { paid_at: PAGO },
    parent: { subscription_details: { subscription: `sub_${seq}`, metadata: orgId ? { org_id: orgId } : {} } },
    ...over,
  };
}
async function avisa(f: unknown, opts: { type?: string; segredo?: string; falha?: boolean } = {}) {
  const body = JSON.stringify({ id: `evt_${++seq}`, type: opts.type ?? "invoice.paid", data: { object: f } });
  const t = agora / 1000;
  const v1 = createHmac("sha256", opts.segredo ?? "whsec_t").update(`${t}.${body}`).digest("hex");
  const nunca = async () => {
    throw new Error("não deveria buscar a assinatura");
  };
  const res = await handle(new Request("https://x", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${v1}` } }), {
    webhookSecret: "whsec_t",
    subscription: nunca,
    apply: nunca,
    recordInvoice: opts.falha ? async () => Promise.reject(new Error("banco fora")) : record,
    credit: semCredito(),
    pix: semPix(),
    now: () => agora,
    log: () => {},
  });
  return { status: res.status, ...((await res.json()) as { resultado?: string }) };
}

type Linha = { id: string; org_id: string | null; org_name: string | null; amount_cents: number; customer: Record<string, string> | null; nf_number: string | null; skip_reason: string | null };
const lista = async (filtro = "abertas", u: User | null = chefe) => (await as(db, u, (q) => q.query<Linha>("select * from public.platform_invoices($1)", [filtro]))).rows;
const acha = async (id: string, filtro = "abertas") => (await lista(filtro)).find((l) => l.id === id);
const resolve = (id: string, numero: string | null, o: { serie?: string; dia?: string; motivo?: string } = {}, u: User = chefe) =>
  as(db, u, (q) => q.query("select public.platform_resolve_invoice($1, $2, $3, $4, $5)", [id, o.serie ?? "70000", numero, o.dia ?? "2026-01-10", o.motivo ?? null]));
const reabre = (id: string, u: User = chefe) => as(db, u, (q) => q.query("select public.platform_reopen_invoice($1)", [id]));

const dados = (u: User, orgId: string, nome = "Ateliê Linha Reta LTDA") =>
  as(db, u, (q) =>
    q.query("select public.save_billing_details($1, 'BR', $2, '11222333000181', '89010000', 'Rua XV de Novembro', '100', null, 'Centro', 'Blumenau', 'SC')", [orgId, nome]),
  );
async function cliente(comDados = true) {
  const dono = await createUser(db, `nota${++seq}@w.com`);
  const orgId = (await novaOrg(db, dono, "Ateliê")).id;
  if (comDados) await dados(dono, orgId);
  return { dono, orgId };
}

describe("a cobrança paga entra na lista", () => {
  it("com o valor, a organização e os dados da nota; o mesmo pagamento em dois avisos entra uma vez", async () => {
    const { orgId } = await cliente();
    const f = fatura(orgId);
    expect(await avisa(f)).toEqual({ status: 200, resultado: "registrada" });
    expect(await avisa(f)).toEqual({ status: 200, resultado: "repetida" });
    expect((await lista()).filter((l) => l.id === f.id)).toHaveLength(1);
    expect(await acha(f.id)).toMatchObject({
      org_id: orgId, org_name: "Ateliê", amount_cents: 11900, currency: "brl", reason: "subscription_create", receipt_number: f.number,
      paid_at: new Date(PAGO * 1000), customer: { legal_name: "Ateliê Linha Reta LTDA", document: "11222333000181", city: "Blumenau", state: "SC" },
    });
  });

  it("sem dados da nota ou sem organização, entra do mesmo jeito", async () => {
    const { dono, orgId } = await cliente(false);
    const semDados = fatura(orgId);
    const semOrg = fatura(null, { parent: null, customer: null, number: null, billing_reason: null, status_transitions: null });
    expect((await avisa(semDados)).resultado).toBe("registrada");
    expect((await avisa(semOrg)).resultado).toBe("registrada");
    expect(await acha(semDados.id)).toMatchObject({ org_id: orgId, customer: null });
    expect(await acha(semOrg.id)).toMatchObject({ org_id: null, org_name: null, customer: null });
    // O cliente preenche depois: a cobrança ganha os dados.
    await dados(dono, orgId);
    expect((await acha(semDados.id))!.customer).toMatchObject({ legal_name: "Ateliê Linha Reta LTDA" });
  });

  it("sem a organização no aviso, acha pela assinatura ou pelo cliente do Stripe", async () => {
    const { orgId } = await cliente();
    await db.query(
      `update public.org_subscriptions set provider = 'stripe', provider_customer_id = 'cus_x', provider_subscription_id = 'sub_x',
         provider_status = 'active', provider_livemode = true, provider_observed_at = now() where org_id = $1`,
      [orgId],
    );
    const pelaAssinatura = fatura(null, { customer: "cus_outro", parent: { subscription_details: { subscription: "sub_x", metadata: null } } });
    const peloCliente = fatura(null, { customer: { id: "cus_x" }, parent: null });
    const deTeste = fatura(null, { customer: "cus_x", parent: null, livemode: false });
    for (const f of [pelaAssinatura, peloCliente, deTeste]) await avisa(f);
    expect((await acha(pelaAssinatura.id))!.org_id).toBe(orgId);
    expect((await acha(peloCliente.id))!.org_id).toBe(orgId);
    expect((await acha(deTeste.id, "teste"))!.org_id).toBeNull();
  });

  it("fatura zerada não entra; aviso falso não grava; banco fora ou fatura ilegível = 500, para o Stripe repetir", async () => {
    const antes = (await lista()).length;
    expect(await avisa(fatura(null, { amount_paid: 0 }))).toEqual({ status: 200, resultado: "sem-valor" });
    expect((await avisa(fatura(null), { segredo: "whsec_falso" })).status).toBe(400);
    expect((await avisa(fatura(null), { falha: true })).status).toBe(500);
    expect((await avisa({ id: "in_x" })).status).toBe(500);
    expect((await avisa(undefined)).status).toBe(500);
    expect((await avisa(fatura(null), { type: "invoice.payment_succeeded" })).resultado).toBe("ignorado");
    expect(await lista()).toHaveLength(antes);
  });

  it("a de teste fica separada e não avisa; a de verdade avisa o dono, sem dado pessoal", async () => {
    const { orgId } = await cliente();
    const avisos = async () => (await db.query<{ title: string; body: string; link: string }>("select title, body, link from public.notifications where audience_value = $1", [chefe.id])).rows;
    const antes = (await avisos()).length;
    const teste = fatura(orgId, { livemode: false });
    await avisa(teste);
    expect(await acha(teste.id)).toBeUndefined();
    expect(await acha(teste.id, "teste")).toBeDefined();
    expect(await avisos()).toHaveLength(antes);
    await avisa(fatura(orgId));
    const novos = await avisos();
    expect(novos).toHaveLength(antes + 1);
    expect(novos.at(-1)).toEqual({ title: "Nota fiscal a emitir", body: "Entrou um pagamento de Ateliê.", link: "/painel/admin/notas" });
  });
});

describe("resolver", () => {
  it("fica na lista até ter o número; a correção do cliente vale até lá e não muda depois", async () => {
    const { dono, orgId } = await cliente();
    const f = fatura(orgId);
    await avisa(f);
    await dados(dono, orgId, "Nome Corrigido LTDA");
    expect((await acha(f.id))!.customer!.legal_name).toBe("Nome Corrigido LTDA");
    await resolve(f.id, "501");
    expect(await acha(f.id)).toBeUndefined();
    await dados(dono, orgId, "Outro Nome LTDA");
    expect(await acha(f.id, "resolvidas")).toMatchObject({ nf_series: "70000", nf_number: "501", customer: { legal_name: "Nome Corrigido LTDA" } });
    await expect(resolve(f.id, "502")).rejects.toThrow(/já foi resolvida/);
  });

  it("organização apagada: a cobrança e os dados da nota ficam", async () => {
    const { dono, orgId } = await cliente();
    const f = fatura(orgId);
    await avisa(f);
    await as(db, dono, (q) => q.query("delete from public.orgs where id = $1", [orgId]));
    expect(await acha(f.id)).toMatchObject({ org_id: null, org_name: "Ateliê", customer: { document: "11222333000181" } });
    await resolve(f.id, "601");
    await reabre(f.id);
    expect((await acha(f.id))!.customer).toMatchObject({ document: "11222333000181" });
  });

  it("confere número, série e dia; a mesma nota não serve para duas cobranças, em outra série serve", async () => {
    const [a, b] = [fatura(null), fatura(null)];
    await avisa(a);
    await avisa(b);
    for (const ruim of ["", "0", "12a", "-1", null]) await expect(resolve(a.id, ruim)).rejects.toThrow(/só algarismos/);
    await expect(resolve(a.id, "1", { serie: "A" })).rejects.toThrow(/só algarismos/);
    await expect(resolve(a.id, "1", { dia: "2999-01-01" })).rejects.toThrow(/depois de hoje/);
    await expect(resolve("in_nada", "1")).rejects.toThrow(/Não encontramos/);
    await resolve(a.id, "701");
    await expect(resolve(b.id, "701")).rejects.toThrow(/A nota 701 da série 70000 já está em outra cobrança/);
    await resolve(b.id, "701", { serie: "80001" });
  });

  it("sem nota pede o motivo; reabrir devolve para a lista e a auditoria guarda o número, sem dado pessoal", async () => {
    const { orgId } = await cliente();
    const f = fatura(orgId);
    await avisa(f);
    await expect(resolve(f.id, null, { motivo: "x" })).rejects.toThrow(/3 a 300/);
    await resolve(f.id, null, { motivo: "Devolvida antes de emitir" });
    expect(await acha(f.id, "resolvidas")).toMatchObject({ nf_number: null, skip_reason: "Devolvida antes de emitir" });
    await reabre(f.id);
    await expect(reabre(f.id)).rejects.toThrow(/já está na lista/);
    await resolve(f.id, "801");
    await reabre(f.id);
    expect(await acha(f.id)).toMatchObject({ nf_number: null, skip_reason: null });
    const { rows } = await db.query<{ action: string; meta: Record<string, string> }>("select action, meta from public.platform_audit where org_id = $1 order by id", [orgId]);
    expect(rows).toEqual([
      { action: "nota_dispensada", meta: { fatura: f.id } },
      { action: "nota_reaberta", meta: { fatura: f.id } },
      { action: "nota_anotada", meta: { fatura: f.id, serie: "70000", numero: "801" } },
      { action: "nota_reaberta", meta: { fatura: f.id, serie: "70000", numero: "801" } },
    ]);
  });
});

it("só o dono da plataforma vê e mexe; ninguém lê a tabela nem registra cobrança pelo app", async () => {
  const { dono, orgId } = await cliente();
  const suporte = await createUser(db, "suporte@notas.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'suporte')", [suporte.id]);
  const f = fatura(orgId);
  await avisa(f);
  for (const u of [dono, suporte]) {
    await expect(lista("abertas", u)).rejects.toThrow(/superadmin/);
    await expect(resolve(f.id, "901", {}, u)).rejects.toThrow(/superadmin/);
    await expect(reabre(f.id, u)).rejects.toThrow(/superadmin/);
  }
  await expect(lista("abertas", null)).rejects.toThrow(/permission denied/);
  for (const u of [dono, chefe, null]) {
    await expect(as(db, u, (q) => q.query("select * from public.billing_invoices"))).rejects.toThrow(/permission denied/);
    await expect(as(db, u, (q) => q.query("select public.record_billing_invoice('in_f', null, null, null, null, 1, 'brl', null, true, now())"))).rejects.toThrow(/permission denied/);
  }
});
