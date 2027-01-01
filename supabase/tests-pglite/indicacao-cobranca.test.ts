import { createHmac } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CreditDeps, InvoiceItem, InvoiceLine } from "../functions/stripe-webhook/credit";
import { handle, type StripeSubscription } from "../functions/stripe-webhook/handler";
import { as, createDb, createUser, type User } from "./db";
import { cpfDe, entrarComo, novaOrg, semPix } from "./helpers";

let db: PGlite;
let chefe: User;
beforeAll(async () => {
  db = await createDb();
  chefe = await createUser(db, "chefe@desconto.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [chefe.id]);
}, 60_000);
afterAll(async () => {
  await db?.close();
});

type Regra = ["percentual" | "fixo", number, number];
const regras = (quem: Regra, indicado: Regra, ligado = true, teto = 100_000, porAno = 100) =>
  as(db, chefe, (q) => q.query("select public.platform_set_referral_settings($1, $2, $3, $4, $5, $6, $7, $8, $9)", [ligado, ...quem, ...indicado, teto, porAno]));
beforeEach(() => regras(["percentual", 20, 1], ["fixo", 3000, 1]));

let seq = 0;
let agora = Date.parse("2027-01-22T12:00:00Z");

async function banco<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  await db.exec("set role service_role");
  try {
    const { rows } = await db.query<{ r: T }>(
      `select public.${fn}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`,
      Object.values(args),
    );
    return rows[0]!.r;
  } finally {
    await db.exec("reset role");
  }
}

type Fatura = { id: string; status: string; livemode: boolean; currency: string; customer: string; starting_balance: number; motivo: string; org: string; sub: string; linhas: InvoiceLine[]; itens: (InvoiceItem & { amount: number })[] };
const total = (f: Fatura) => f.linhas.reduce((s, l) => s + l.amount, 0) + f.itens.reduce((s, i) => s + i.amount, 0);
const linha = (amount: number, proration = false): InvoiceLine => ({ amount, parent: { subscription_item_details: { proration } } });

/** O Stripe de mentira: guarda as faturas e aceita o item do desconto como o de verdade. */
class Stripe {
  faturas = new Map<string, Fatura>();
  chaves = new Set<string>();
  chamadas = 0;
  /** Falhas a simular: antes de o pedido chegar, ou depois de feito (a resposta se perde). */
  cai: "antes" | "depois" | null = null;

  credito(anual: boolean): CreditDeps {
    const f = (id: string) => (this.chamadas++, this.faturas.get(id)!);
    return {
      creditOpen: (id, org, live) => banco("referral_credit_open", { p_invoice_id: id, p_org_id: org, p_livemode: live }),
      reserve: (a) => banco("referral_reserve", a),
      invoiceOpen: (id) => banco("referral_invoice_open", { p_invoice_id: id }),
      refund: (id) => banco("referral_refund", { p_invoice_id: id }),
      // O pagamento da fatura in_7 é o pi_in_7.
      invoicesOf: async (pi) => [pi.slice(3)],
      settle: (id, used) => banco("referral_settle", { p_invoice_id: id, p_used: used }),
      invoice: async (id) => ({ ...f(id), total: total(f(id)) }),
      lines: async (id) => f(id).linhas,
      items: async (id) => f(id).itens,
      yearly: async () => anual,
      addItem: async (p, chave) => {
        const alvo = f(String(p.invoice));
        if (this.cai === "antes") throw new Error("o Stripe respondeu 500");
        if (alvo.status !== "draft") throw new Error("o Stripe respondeu 400");
        if (!this.chaves.has(chave)) alvo.itens.unshift({ id: `ii_${++seq}`, amount: Number(p.amount), metadata: { indicacao: String(p["metadata[indicacao]"]) } });
        this.chaves.add(chave);
        if (this.cai === "depois") throw new Error("tempo esgotado");
      },
    };
  }
}

type Cliente = { dono: User; orgId: string; sub: string; anual: boolean; stripe: Stripe; live: boolean };

async function manda(c: Cliente, type: string, object: unknown, atual?: StripeSubscription) {
  const body = JSON.stringify({ id: `evt_${++seq}`, type, data: { object } });
  const t = Math.floor(agora / 1000);
  const v1 = createHmac("sha256", "whsec_t").update(`${t}.${body}`).digest("hex");
  const res = await handle(new Request("https://x", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${v1}` } }), {
    webhookSecret: "whsec_t",
    subscription: async () => atual!,
    apply: (a) => banco("apply_billing_subscription", a),
    recordInvoice: (a) => banco("record_billing_invoice", a),
    credit: c.stripe.credito(c.anual),
    pix: semPix(),
    now: () => (agora += 1000),
    log: () => {},
  });
  return { status: res.status, ...((await res.json()) as { resultado?: string; credito?: string }) };
}

const aviso = (f: Fatura) => ({
  id: f.id,
  livemode: f.livemode,
  currency: f.currency,
  amount_paid: Math.max(0, total(f) + Math.min(0, f.starting_balance)),
  number: `S-${f.id}`,
  billing_reason: f.motivo,
  created: Math.floor(agora / 1000),
  customer: f.customer,
  parent: { subscription_details: { subscription: f.sub, metadata: { org_id: f.org } } },
});
const assinatura = (c: Cliente, status: string) =>
  manda(c, "customer.subscription.updated", { id: c.sub }, {
    id: c.sub, status, livemode: c.live, currency: "brl", customer: `cus_${c.sub}`, cancel_at: null, cancel_at_period_end: false,
    metadata: { org_id: c.orgId },
    items: { data: [{ id: "si_1", quantity: 1, current_period_end: 1_900_000_000, price: { product: "alinhavo_confeccao", recurring: { interval: c.anual ? "year" : "month" } } }] },
  });

function nasce(c: Cliente, over: Partial<Fatura> = {}): Fatura {
  const f: Fatura = {
    id: `in_${++seq}`, status: "draft", livemode: c.live, currency: "brl", customer: `cus_${c.sub}`, starting_balance: 0,
    motivo: "subscription_cycle", org: c.orgId, sub: c.sub, linhas: [linha(c.anual ? 119000 : 11900)], itens: [], ...over,
  };
  c.stripe.faturas.set(f.id, f);
  return f;
}
const criada = (c: Cliente, f: Fatura) => manda(c, "invoice.created", aviso(f));
const paga = (c: Cliente, f: Fatura) => ((f.status = "paid"), manda(c, "invoice.paid", aviso(f)));
/** Uma renovação inteira: nasce, ganha o desconto e é paga. Devolve o valor pago. */
async function renova(c: Cliente, over: Partial<Fatura> = {}) {
  const f = nasce(c, over);
  await criada(c, f);
  await paga(c, f);
  return aviso(f).amount_paid;
}

/** Uma pessoa com organização; `paga: true` = já fez o primeiro pagamento. */
async function cliente(o: { dono?: User; anual?: boolean; live?: boolean; paga?: boolean } = {}): Promise<Cliente> {
  const dono = o.dono ?? (await createUser(db, `desc${++seq}@w.com`));
  const c: Cliente = { dono, orgId: (await novaOrg(db, dono, `Ateliê ${++seq}`)).id, sub: `sub_${++seq}`, anual: o.anual ?? false, stripe: new Stripe(), live: o.live ?? true };
  if (o.paga ?? true) await assina(c);
  return c;
}
const nota = (c: Cliente, doc = cpfDe(++seq)) =>
  as(db, c.dono, (q) => q.query("select public.save_billing_details($1, 'BR', 'Ateliê Exemplo', $2, '89010000', 'Rua A', '1', null, 'Centro', 'Blumenau', 'SC')", [c.orgId, doc]));
async function assina(c: Cliente, doc?: string) {
  await nota(c, doc);
  await assinatura(c, "active");
  const f = nasce(c, { motivo: "subscription_create", status: "open" });
  await criada(c, f);
  await paga(c, f);
  return f;
}
/** A espera passou. */
const libera = () => db.query("update public.referral_rewards set release_at = now() where status = 'pendente'");
const codigo = (u: User) => as(db, u, async (q) => (await q.query<{ c: string }>("select public.my_referral_code() as c")).rows[0]!.c);
/** Alguém criado pelo link de `por`, com organização, ainda sem pagar. */
async function indicado(por: User, o: Parameters<typeof cliente>[0] = {}) {
  const dono = await createUser(db, `ind${++seq}@w.com`);
  const code = await codigo(por);
  await as(db, dono, (q) => q.query("select public.claim_referral($1)", [code]));
  return cliente({ ...o, dono, paga: false });
}
type Credito = { waiting: boolean; cap_cents: number | null; side: string; kind: string; value: number; months: number; months_used: number; months_open: number; status: string; paying: boolean; livemode: boolean };
const creditos = async (u: User) => (await as(db, u, (q) => q.query<Credito>("select * from public.my_referral_credits()"))).rows;
const resumo = async (u: User) => (await creditos(u)).map((c) => `${c.status} ${c.months_used}+${c.months_open}/${c.months}`);
/** Dá a `u` um crédito com a regra pedida, pelo caminho de verdade: alguém indicado paga. */
async function ganha(u: User, regra: Regra) {
  await regras(regra, ["fixo", 0, 1]);
  await assina(await indicado(u));
  await libera();
}

describe("o crédito nasce no primeiro pagamento", () => {
  it("os dois lados ganham uma vez só, mesmo com o aviso repetido e com as faturas seguintes", async () => {
    const a = await cliente();
    const b = await indicado(a.dono);
    expect(await creditos(a.dono)).toEqual([]);
    await nota(b);
    await assinatura(b, "active");
    expect(await creditos(a.dono)).toEqual([]); // Assinatura ativa ainda não é pagamento.
    const f = nasce(b, { motivo: "subscription_create", status: "open" });
    expect((await paga(b, f)).resultado).toBe("registrada");
    expect((await paga(b, f)).resultado).toBe("repetida");
    await paga(b, nasce(b));
    expect(await creditos(a.dono)).toMatchObject([{ side: "quem_indicou", kind: "percentual", value: 20, status: "pendente", paying: true }]);
    expect(await creditos(b.dono)).toMatchObject([{ side: "indicado", kind: "fixo", value: 3000, status: "pendente", paying: true }]);
  });

  it("cobrança de teste, teste grátis, cortesia, fatura zerada e programa desligado não geram", async () => {
    const a = await cliente();
    await assina(await indicado(a.dono, { live: false }));
    await indicado(a.dono); // Só o teste grátis.
    const cortesia = await indicado(a.dono);
    await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [cortesia.orgId]);
    await assina(cortesia);
    const zerada = await indicado(a.dono);
    await nota(zerada);
    await paga(zerada, nasce(zerada, { motivo: "subscription_create", linhas: [linha(0)] }));
    expect(await creditos(a.dono)).toEqual([]);
    const tarde = await indicado(a.dono);
    await regras(["percentual", 20, 1], ["fixo", 3000, 1], false);
    await assina(tarde);
    expect(await creditos(a.dono)).toEqual([]);
  });

  it("a mesma pessoa em duas contas (mesmo CPF): a cobrança entra na lista de notas e nenhum crédito nasce", async () => {
    const a = await cliente();
    const b = await indicado(a.dono);
    // O CPF entra depois de a indicação já estar ligada.
    for (const u of [a.dono, b.dono]) {
      await db.query("insert into public.profiles (user_id, document_type, document) values ($1, 'cpf', '52998224725')", [u.id]);
    }
    await assinatura(b, "active");
    expect(await paga(b, nasce(b, { motivo: "subscription_create", status: "open" }))).toMatchObject({ status: 200, resultado: "registrada" });
    expect([...(await creditos(a.dono)), ...(await creditos(b.dono))]).toEqual([]);
  });

  it("quem paga é quem preencheu os dados da nota; indicado que vira dono de organização que já paga não conta", async () => {
    const a = await cliente();
    const b = await cliente(); // Já paga.
    const novo = await createUser(db, `novo${++seq}@w.com`);
    const code = await codigo(a.dono);
    await as(db, novo, (q) => q.query("select public.claim_referral($1)", [code]));
    await entrarComo(db, b.dono, b.orgId, novo, "admin");
    await db.query("update public.org_members set role = 'owner' where org_id = $1 and user_id = $2", [b.orgId, novo.id]);
    const preenche = (quem: User) =>
      as(db, quem, (q) => q.query("select public.save_billing_details($1, 'BR', 'Ateliê Dois', '52998224725', '89010000', 'Rua A', '1', null, 'Centro', 'Blumenau', 'SC')", [b.orgId]));
    const pagador = async () => (await db.query<{ p: string }>("select private.billing_payer($1) as p", [b.orgId])).rows[0]!.p;
    expect(await pagador()).toBe(b.dono.id);
    await preenche(novo);
    expect(await pagador()).toBe(novo.id);
    await renova(b);
    expect(await creditos(a.dono)).toEqual([]);
    // Deixou de ser dono: volta a valer o outro.
    await db.query("update public.org_members set role = 'admin' where org_id = $1 and user_id = $2", [b.orgId, novo.id]);
    expect(await pagador()).toBe(b.dono.id);
  });
});

describe("o crédito vira desconto na renovação", () => {
  it("percentual: entra no rascunho, vira usado só depois de pago, e a nota sai pelo valor pago", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 20, 1]);
    const f = nasce(a);
    expect((await criada(a, f)).resultado).toBe("lancado");
    expect(total(f)).toBe(9520);
    expect(await resumo(a.dono)).toEqual(["pendente 0+1/1"]);
    expect(await paga(a, f)).toMatchObject({ resultado: "registrada", credito: "usado" });
    expect(await resumo(a.dono)).toEqual(["aplicado 1+0/1"]);
    const { rows } = await db.query("select amount_cents from public.billing_invoices where id = $1", [f.id]);
    expect(rows).toEqual([{ amount_cents: 9520 }]);
    // Repetido não dá baixa duas vezes, e a fatura seguinte é cheia.
    expect(await paga(a, f)).toEqual({ status: 200, resultado: "repetida" });
    expect(await renova(a)).toBe(11900);
  });

  it("vários meses e vários créditos: um por mensalidade, do mais antigo para o mais novo", async () => {
    const a = await cliente();
    await ganha(a.dono, ["fixo", 3000, 2]);
    await ganha(a.dono, ["percentual", 50, 1]);
    expect(await renova(a)).toBe(8900);
    expect(await resumo(a.dono)).toEqual(["pendente 0+0/1", "pendente 1+0/2"]);
    expect(await renova(a)).toBe(8900);
    expect(await renova(a)).toBe(5950);
    expect(await renova(a)).toBe(11900);
    expect(await resumo(a.dono)).toEqual(["aplicado 1+0/1", "aplicado 2+0/2"]);
  });

  it("crédito maior que a fatura: ela zera, não fica negativa, conta como usado e não pede nota", async () => {
    const a = await cliente();
    await ganha(a.dono, ["fixo", 100000, 1]);
    const f = nasce(a);
    await criada(a, f);
    expect(total(f)).toBe(0);
    expect(await paga(a, f)).toEqual({ status: 200, resultado: "sem-valor", credito: "usado" });
    expect(await resumo(a.dono)).toEqual(["aplicado 1+0/1"]);
    expect((await db.query("select 1 from public.billing_invoices where id = $1", [f.id])).rows).toHaveLength(0);
    expect(await renova(a)).toBe(11900);
  });

  it("anual: cada mensalidade é 1/12 do ano, e a renovação usa as que couberem, juntando créditos", async () => {
    const a = await cliente({ anual: true });
    await ganha(a.dono, ["percentual", 20, 1]);
    // 119000 / 12 × 20% = 1983,33
    expect(await renova(a)).toBe(119000 - 1983);
    await ganha(a.dono, ["percentual", 100, 11]);
    await ganha(a.dono, ["fixo", 3000, 3]);
    // 11 meses grátis e só 1 dos 3 do outro: 11 × 9916,67 + 3000.
    expect(await renova(a)).toBe(119000 - 109083 - 3000);
    expect(await resumo(a.dono)).toEqual(["pendente 1+0/3", "aplicado 11+0/11", "aplicado 1+0/1"]);
    await ganha(a.dono, ["percentual", 100, 12]);
    const f = nasce(a);
    await criada(a, f);
    expect(total(f)).toBe(119000 - 6000 - Math.round((119000 / 12) * 10));
  });

  it("a base é a mensalidade cheia, sem os proporcionais, e o saldo do cliente é usado antes", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 50, 1]);
    // Quem já tem saldo que cobre tudo não gasta o crédito.
    const coberta = nasce(a, { starting_balance: -20000 });
    expect((await criada(a, coberta)).resultado).toBe("nada-a-descontar");
    await paga(a, coberta);
    expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
    expect(await renova(a, { linhas: [linha(11900), linha(4000, true), { amount: 500, parent: null }] })).toBe(11900 + 4500 - 5950);
  });

  it("primeira fatura, troca de plano, outra moeda e última cobrança de quem cancelou ficam sem desconto", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 20, 1]);
    for (const motivo of ["subscription_create", "subscription_update", "manual"]) expect((await criada(a, nasce(a, { motivo }))).resultado).toBe("ignorado");
    expect((await criada(a, nasce(a, { currency: "eur" }))).resultado).toBe("outra-moeda");
    expect((await criada(a, nasce(a, { linhas: [linha(1500, true)] }))).resultado).toBe("nada-a-descontar");
    expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
  });

  it("quem indicou e ainda não assina: o crédito espera, e entra na segunda cobrança", async () => {
    const a = await cliente({ paga: false });
    await ganha(a.dono, ["percentual", 20, 1]);
    expect(await creditos(a.dono)).toMatchObject([{ status: "pendente", paying: false }]);
    await assina(a);
    expect(await creditos(a.dono)).toMatchObject([{ status: "pendente", paying: true }]);
    expect(await renova(a)).toBe(9520);
  });

  it("duas organizações da mesma pessoa: a que renovar primeiro usa, a outra paga cheio; colega de equipe não usa", async () => {
    const a = await cliente();
    const outra = await cliente({ dono: a.dono });
    await ganha(a.dono, ["percentual", 20, 1]);
    const [f1, f2] = [nasce(a), nasce(outra)];
    expect((await criada(a, f1)).resultado).toBe("lancado");
    expect((await criada(outra, f2)).resultado).toBe("sem-credito");
    expect([total(f1), total(f2)]).toEqual([9520, 11900]);

    const estilista = await createUser(db, `est${++seq}@w.com`);
    await entrarComo(db, a.dono, a.orgId, estilista, "estilista");
    await ganha(estilista, ["percentual", 90, 1]);
    expect((await criada(a, nasce(a))).resultado).toBe("sem-credito");
  });

  it("sem crédito, o Stripe não é chamado: nem com o programa desligado, nem com crédito do outro modo", async () => {
    const a = await cliente();
    const teste = await cliente({ dono: a.dono, live: false });
    await ganha(a.dono, ["percentual", 20, 1]);
    teste.stripe.chamadas = 0;
    expect((await criada(teste, nasce(teste))).resultado).toBe("sem-credito");
    const semNada = await cliente();
    semNada.stripe.chamadas = 0;
    await renova(semNada);
    expect(teste.stripe.chamadas + semNada.stripe.chamadas).toBe(0);
    // Desligar o programa não tira o que já foi ganho.
    await regras(["percentual", 20, 1], ["fixo", 3000, 1], false);
    expect(await renova(a)).toBe(9520);
  });
});

describe("falha no meio do caminho", () => {
  it("o Stripe cai antes do item: 500, a reserva fica, e a nova tentativa lança o mesmo valor", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 20, 1]);
    const f = nasce(a);
    a.stripe.cai = "antes";
    expect((await criada(a, f)).status).toBe(500);
    expect(total(f)).toBe(11900);
    // Outra renovação da pessoa não pega a mensalidade reservada.
    expect((await criada(a, nasce(a))).resultado).toBe("sem-credito");
    a.stripe.cai = null;
    expect((await criada(a, f)).resultado).toBe("lancado");
    expect(total(f)).toBe(9520);
  });

  it("a resposta se perde: não lança duas vezes, nem depois de a chave de idempotência vencer", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 20, 2]);
    const f = nasce(a);
    a.stripe.cai = "depois";
    expect((await criada(a, f)).status).toBe(500);
    a.stripe.cai = null;
    a.stripe.chaves.clear();
    expect((await criada(a, f)).resultado).toBe("ja-lancado");
    expect(total(f)).toBe(9520);
    await paga(a, f);
    expect(await resumo(a.dono)).toEqual(["pendente 1+0/2"]);
  });

  it("a fatura fechou ou foi paga sem o item: o crédito volta e vale na próxima", async () => {
    for (const fecha of [
      async (c: Cliente, f: Fatura) => ((f.status = "open"), await criada(c, f)).resultado,
      async (c: Cliente, f: Fatura) => (await paga(c, f)).credito,
    ]) {
      const a = await cliente();
      await ganha(a.dono, ["percentual", 20, 1]);
      const f = nasce(a);
      a.stripe.cai = "antes";
      await criada(a, f);
      a.stripe.cai = null;
      expect(["fechada", "solto"]).toContain(await fecha(a, f));
      expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
      expect(await renova(a)).toBe(9520);
    }
  });

  it("a baixa falha depois de registrar a nota: o reenvio completa", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 20, 1]);
    const f = nasce(a);
    await criada(a, f);
    const bom = a.stripe.credito.bind(a.stripe);
    a.stripe.credito = (anual) => ({ ...bom(anual), items: async () => Promise.reject(new Error("fora do ar")) });
    expect((await paga(a, f)).status).toBe(500);
    a.stripe.credito = bom;
    expect(await paga(a, f)).toMatchObject({ resultado: "repetida", credito: "usado" });
    expect(await resumo(a.dono)).toEqual(["aplicado 1+0/1"]);
  });

  it("anulada, incobrável ou assinatura encerrada: o crédito volta; atraso não; paga depois, conta como usado", async () => {
    for (const tipo of ["invoice.voided", "invoice.marked_uncollectible", "invoice.deleted", "canceled"]) {
      const a = await cliente();
      await ganha(a.dono, ["percentual", 20, 1]);
      const f = nasce(a);
      await criada(a, f);
      f.status = "open";
      await assinatura(a, "past_due");
      expect(await resumo(a.dono)).toEqual(["pendente 0+1/1"]);
      if (tipo === "canceled") await assinatura(a, "canceled");
      else await manda(a, tipo, aviso(f));
      expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
      expect(await paga(a, f)).toMatchObject({ credito: "usado" });
      expect(await resumo(a.dono)).toEqual(["aplicado 1+0/1"]);
    }
  });
});

describe("contra prejuízo e má-fé", () => {
  const semCreditoDe = async (...us: User[]) => {
    for (const u of us) expect(await creditos(u)).toEqual([]);
  };
  const motivo = async (c: Cliente) =>
    (await db.query<{ status: string; reason: string | null }>("select status, reason from public.referrals where referred_id = $1", [c.dono.id])).rows[0];

  it("espera 45 dias: antes não entra na fatura, depois entra", async () => {
    const a = await cliente();
    await assina(await indicado(a.dono));
    expect(await creditos(a.dono)).toMatchObject([{ status: "pendente", waiting: true }]);
    const { rows } = await db.query<{ dias: number }>("select round(extract(epoch from release_at - created_at) / 86400)::int as dias from public.referral_rewards where user_id = $1", [a.dono.id]);
    expect(rows).toEqual([{ dias: 45 }]);
    a.stripe.chamadas = 0;
    expect((await criada(a, nasce(a))).resultado).toBe("sem-credito");
    expect(a.stripe.chamadas).toBe(0);
    await libera();
    expect(await creditos(a.dono)).toMatchObject([{ status: "pendente", waiting: false }]);
    expect(await renova(a)).toBe(9520);
  });

  it("indicado paga uma vez e cancela na espera: os dois créditos caem; depois dela, não", async () => {
    const c = await cliente();
    const d = await indicado(c.dono);
    await assina(d);
    await assinatura(d, "canceled");
    expect([...(await resumo(c.dono)), ...(await resumo(d.dono))]).toEqual(["cancelado 0+0/1", "cancelado 0+0/1"]);
    const a = await cliente();
    const b = await indicado(a.dono);
    await assina(b);
    await libera();
    await assinatura(b, "canceled");
    expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
    expect(await renova(a)).toBe(9520);
  });

  it("atraso que começou na espera segura o crédito: volta se pagar, cai se a assinatura acabar", async () => {
    for (const paga of [true, false]) {
      const a = await cliente();
      const b = await indicado(a.dono);
      await assina(b);
      await assinatura(b, "past_due");
      await db.query("update public.org_subscriptions set past_due_since = now() - interval '5 days' where org_id = $1", [b.orgId]);
      await libera();
      expect(await creditos(a.dono)).toMatchObject([{ waiting: true }]);
      expect((await criada(a, nasce(a))).resultado).toBe("sem-credito");
      await assinatura(b, paga ? "active" : "canceled");
      expect(await creditos(a.dono)).toMatchObject([{ waiting: false, status: paga ? "pendente" : "cancelado" }]);
    }
  });

  it("devolução inteira ou contestação cancela; parcial, de outro cliente ou de bem depois não", async () => {
    for (const tipo of ["charge.refunded", "charge.dispute.created"]) {
      const a = await cliente();
      const b = await indicado(a.dono);
      const f = await assina(b);
      const cobranca = { id: "ch_1", refunded: true, payment_intent: `pi_${f.id}` };
      const outro = await cliente();
      const deOutro = nasce(outro);
      await paga(outro, deOutro);
      expect((await manda(outro, tipo, { ...cobranca, payment_intent: `pi_${deOutro.id}` })).resultado).toBe("sem-credito");
      if (tipo === "charge.refunded") expect((await manda(b, tipo, { ...cobranca, refunded: false })).resultado).toBe("ignorado");
      expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
      expect(await manda(b, tipo, cobranca)).toEqual({ status: 200, resultado: "cancelado" });
      expect([...(await resumo(a.dono)), ...(await resumo(b.dono))]).toEqual(["cancelado 0+0/1", "cancelado 0+0/1"]);
      expect((await manda(b, tipo, cobranca)).resultado).toBe("sem-credito");
    }
    const a = await cliente();
    const b = await indicado(a.dono);
    await assina(b);
    await libera();
    const tarde = nasce(b);
    await paga(b, tarde);
    await db.query("update public.billing_invoices set paid_at = now() + interval '90 days' where id = $1", [tarde.id]);
    expect((await manda(b, "charge.refunded", { id: "ch_2", refunded: true, payment_intent: `pi_${tarde.id}` })).resultado).toBe("sem-credito");
    expect(await resumo(a.dono)).toEqual(["pendente 0+0/1"]);
  });

  it("mesmo CPF na nota, filial da mesma empresa, sócio dono e cliente antigo com outro e-mail: recusados, e a cobrança entra na lista", async () => {
    const meu = cpfDe(++seq);
    const a = await cliente({ paga: false });
    await assina(a, meu);
    const eu = await indicado(a.dono);
    const f = await assina(eu, meu);
    expect(await motivo(eu)).toEqual({ status: "recusada", reason: "mesma pessoa ou empresa de quem indicou" });
    expect((await db.query("select 1 from public.billing_invoices where id = $1", [f.id])).rows).toHaveLength(1);

    const matriz = await cliente({ paga: false });
    await assina(matriz, "11222333000181");
    const filial = await indicado(matriz.dono);
    await assina(filial, "11222333000262");
    expect((await motivo(filial))?.status).toBe("recusada");

    const socio = await indicado(a.dono);
    await entrarComo(db, socio.dono, socio.orgId, a.dono, "admin");
    await db.query("update public.org_members set role = 'owner' where org_id = $1 and user_id = $2", [socio.orgId, a.dono.id]);
    await nota(socio);
    await assina(socio);
    expect((await motivo(socio))?.status).toBe("recusada");

    const antigo = cpfDe(++seq);
    await assina(await cliente({ paga: false }), antigo);
    const volta = await indicado(a.dono);
    await assina(volta, antigo);
    expect(await motivo(volta)).toEqual({ status: "recusada", reason: "já era cliente" });
    await semCreditoDe(a.dono, eu.dono, matriz.dono, filial.dono, socio.dono, volta.dono);
  });

  it("quem indicou só preenche a nota depois, com o mesmo CPF: o crédito não entra", async () => {
    const a = await cliente({ paga: false });
    const meu = cpfDe(++seq);
    await assina(await indicado(a.dono), meu);
    await libera();
    await assina(a, meu);
    expect((await criada(a, nasce(a))).resultado).toBe("sem-credito");
  });

  it("cancelado com o desconto já na fatura: paga, conta nela e para aí; anulada, não volta a valer", async () => {
    for (const fim of ["invoice.paid", "invoice.voided"]) {
      await regras(["percentual", 20, 3], ["fixo", 0, 1]);
      const a = await cliente();
      await assina(await indicado(a.dono));
      await libera();
      const f = nasce(a);
      expect((await criada(a, f)).resultado).not.toBe("sem-credito");
      const { rows } = await db.query<{ id: string }>("select id from public.referral_rewards where user_id = $1", [a.dono.id]);
      await as(db, chefe, (q) => q.query("select public.platform_cancel_referral_credit($1, 'conta repetida')", [rows[0]!.id]));
      if (fim === "invoice.paid") await paga(a, f);
      else await manda(a, fim, f);
      expect(await resumo(a.dono)).toEqual([fim === "invoice.paid" ? "cancelado 1+0/3" : "cancelado 0+0/3"]);
      expect((await criada(a, nasce(a))).resultado).toBe("sem-credito");
    }
  });

  it("teto por mensalidade: cliente grande não multiplica o desconto, também no anual; o teto é o do dia em que nasceu", async () => {
    await regras(["percentual", 20, 3], ["fixo", 0, 1], true, 3000);
    const a = await cliente();
    await assina(await indicado(a.dono));
    await libera();
    await regras(["percentual", 20, 3], ["fixo", 0, 1], true, 50000);
    expect(await creditos(a.dono)).toMatchObject([{ cap_cents: 3000 }]);
    expect(await renova(a, { linhas: [linha(119000)] })).toBe(119000 - 3000);
    a.anual = true;
    expect(await renova(a, { linhas: [linha(1190000)] })).toBe(1190000 - 6000);
  });

  it("limite por ano: a partir dele quem indica não ganha, o indicado sim; cancelado e antigo não contam", async () => {
    await regras(["fixo", 1000, 1], ["fixo", 1000, 1], true, 3000, 2);
    const a = await cliente();
    const [b1, b2, b3] = [await indicado(a.dono), await indicado(a.dono), await indicado(a.dono)];
    for (const b of [b1, b2, b3]) await assina(b);
    expect(await creditos(a.dono)).toHaveLength(2);
    expect(await creditos(b3.dono)).toHaveLength(1);
    await assinatura(b1, "canceled");
    await assina(await indicado(a.dono));
    expect(await creditos(a.dono)).toHaveLength(3);
    await db.query("update public.referral_rewards set created_at = now() - interval '13 months' where user_id = $1", [a.dono.id]);
    await assina(await indicado(a.dono));
    expect(await creditos(a.dono)).toHaveLength(4);
  });

  it("superadmin: só o dono cancela, com motivo e auditoria; o suporte só vê; valor fixo não passa do teto", async () => {
    const a = await cliente();
    await assina(await indicado(a.dono));
    const suporte = await createUser(db, `sup${++seq}@w.com`);
    await db.query("insert into public.platform_admins (user_id, role) values ($1, 'suporte')", [suporte.id]);
    const lista = (u: User) => as(db, u, (q) => q.query<{ id: string; email: string; waiting: boolean }>("select * from public.platform_referral_credits()"));
    const meu = (await lista(suporte)).rows.find((c) => c.email === a.dono.email)!;
    expect(meu).toMatchObject({ waiting: true, status: "pendente" });
    await expect(lista(a.dono)).rejects.toThrow();
    const cancela = (u: User, m: string) => as(db, u, (q) => q.query("select public.platform_cancel_referral_credit($1, $2)", [meu.id, m]));
    await expect(cancela(suporte, "conta repetida")).rejects.toThrow();
    await expect(cancela(chefe, " x ")).rejects.toThrow(/motivo/);
    await cancela(chefe, "conta repetida");
    await expect(cancela(chefe, "conta repetida")).rejects.toThrow(/já foi usado ou cancelado/);
    expect(await resumo(a.dono)).toEqual(["cancelado 0+0/1"]);
    expect((await db.query("select meta ->> 'motivo' as m from public.platform_audit where action = 'indicacao_cancelada' and meta ->> 'credito' = $1", [meu.id])).rows).toEqual([{ m: "conta repetida" }]);
    await expect(regras(["fixo", 3001, 1], ["fixo", 0, 1], true, 3000)).rejects.toThrow(/passa do teto/);
    await expect(regras(["fixo", 100, 1], ["fixo", 0, 1], true, 3000, 101)).rejects.toThrow(/por ano/);
  });
});

describe("quem lê e quem escreve", () => {
  it("quem indicou não lê a organização, a fatura nem o motivo da recusa da pessoa indicada", async () => {
    const a = await cliente();
    await assina(await indicado(a.dono));
    for (const sql of ["select org_id from public.referral_rewards", "select invoice_id from public.referral_rewards", "select reason from public.referrals", "select * from public.referrals"]) {
      await expect(as(db, a.dono, (q) => q.query(sql))).rejects.toThrow(/permission denied/);
    }
    expect((await as(db, a.dono, (q) => q.query("select id, status, release_at from public.referral_rewards"))).rows).toHaveLength(1);
  });

  it("cada um vê só os seus; as funções da cobrança e a tabela são só do servidor", async () => {
    const a = await cliente();
    await ganha(a.dono, ["percentual", 20, 1]);
    expect(await creditos((await cliente()).dono)).toEqual([]);
    const negado = /permission denied/;
    for (const u of [a.dono, null]) {
      for (const sql of [
        "select * from public.referral_uses",
        "select public.referral_settle('in_x', true)",
        "select public.referral_invoice_open('in_x')",
        `select public.referral_credit_open('in_x', '${a.orgId}', true)`,
        "select public.referral_refund('in_x')",
        `select public.referral_reserve('in_x', 'sub_x', '${a.orgId}', true, 100, 1, 100)`,
      ]) {
        await expect(as(db, u, (q) => q.query(sql))).rejects.toThrow(negado);
      }
    }
    await expect(as(db, null, (q) => q.query("select * from public.my_referral_credits()"))).rejects.toThrow(negado);
  });

  it("crédito de teste (o SQL do docs/07): vale só na cobrança de teste; crédito de verdade exige uma indicação", async () => {
    const a = await cliente({ live: false });
    await db.query(
      `insert into public.referral_rewards (user_id, side, kind, value, months, livemode)
       select id, 'quem_indicou', 'percentual', 20, 2, false from auth.users where email = $1`,
      [a.dono.email],
    );
    expect(await renova(a)).toBe(9520);
    expect(await creditos(a.dono)).toMatchObject([{ livemode: false, months_used: 1, months: 2, status: "pendente", paying: true }]);
    const real = await cliente({ dono: a.dono });
    expect(await renova(real)).toBe(11900);
    await expect(
      db.query("insert into public.referral_rewards (user_id, side, kind, value, months) values ($1, 'indicado', 'fixo', 1000, 1)", [a.dono.id]),
    ).rejects.toThrow(/referral_rewards_referral_ok/);
  });

  it("o programa nasce desligado e a migração não muda isso", async () => {
    const novo = await createDb();
    try {
      expect((await novo.query("select enabled from public.referral_settings")).rows).toEqual([{ enabled: false }]);
    } finally {
      await novo.close();
    }
  }, 60_000);
});
