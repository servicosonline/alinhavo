import { createHmac } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CreditDeps, InvoiceItem, InvoiceLine } from "../functions/stripe-webhook/credit";
import { handle, type StripeSubscription } from "../functions/stripe-webhook/handler";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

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
const regras = (quem: Regra, indicado: Regra, ligado = true) =>
  as(db, chefe, (q) => q.query("select public.platform_set_referral_settings($1, $2, $3, $4, $5, $6, $7)", [ligado, ...quem, ...indicado]));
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
async function assina(c: Cliente) {
  await assinatura(c, "active");
  const f = nasce(c, { motivo: "subscription_create", status: "open" });
  await criada(c, f);
  await paga(c, f);
}
const codigo = (u: User) => as(db, u, async (q) => (await q.query<{ c: string }>("select public.my_referral_code() as c")).rows[0]!.c);
/** Alguém criado pelo link de `por`, com organização, ainda sem pagar. */
async function indicado(por: User, o: Parameters<typeof cliente>[0] = {}) {
  const dono = await createUser(db, `ind${++seq}@w.com`);
  const code = await codigo(por);
  await as(db, dono, (q) => q.query("select public.claim_referral($1)", [code]));
  return cliente({ ...o, dono, paga: false });
}
type Credito = { side: string; kind: string; value: number; months: number; months_used: number; months_open: number; status: string; paying: boolean; livemode: boolean };
const creditos = async (u: User) => (await as(db, u, (q) => q.query<Credito>("select * from public.my_referral_credits()"))).rows;
const resumo = async (u: User) => (await creditos(u)).map((c) => `${c.status} ${c.months_used}+${c.months_open}/${c.months}`);
/** Dá a `u` um crédito com a regra pedida, pelo caminho de verdade: alguém indicado paga. */
async function ganha(u: User, regra: Regra) {
  await regras(regra, ["fixo", 0, 1]);
  await assina(await indicado(u));
}

describe("o crédito nasce no primeiro pagamento", () => {
  it("os dois lados ganham uma vez só, mesmo com o aviso repetido e com as faturas seguintes", async () => {
    const a = await cliente();
    const b = await indicado(a.dono);
    expect(await creditos(a.dono)).toEqual([]);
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
    const nota = (quem: User) =>
      as(db, quem, (q) => q.query("select public.save_billing_details($1, 'BR', 'Ateliê Dois', '52998224725', '89010000', 'Rua A', '1', null, 'Centro', 'Blumenau', 'SC')", [b.orgId]));
    const pagador = async () => (await db.query<{ p: string }>("select private.billing_payer($1) as p", [b.orgId])).rows[0]!.p;
    expect(await pagador()).toBe(b.dono.id);
    await nota(novo);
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

describe("quem lê e quem escreve", () => {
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
