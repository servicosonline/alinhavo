/**
 * Fase 16.4 · O anual no Pix pelo caminho inteiro: o formulário, a página do Stripe (falsa), o aviso de pagamento e a
 * tela, com o banco de verdade (PGlite com as migrações).
 */
import type { PGlite } from "@electric-sql/pglite";
import { Suspense } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { toPixPayment } from "../../../../../../../supabase/functions/stripe-webhook/pix";
import { as, createDb, createUser, type User } from "../../../../../../../supabase/tests-pglite/db";
import { aceitar, convidar, cpfDe, entrarComo, novaOrg } from "../../../../../../../supabase/tests-pglite/helpers";
import { restClient } from "../../../../../test/pglite-rest";

vi.setConfig({ testTimeout: 30_000 });
const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3000" }), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  redirect: (to: string) => {
    throw new Error(`foi para ${to}`);
  },
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  usePathname: () => "/painel",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("@/lib/supabase/config", () => ({ getSupabaseConfig: () => ({ url: "http://banco.test", key: "sb_publishable_teste", publishableKey: "sb_publishable_teste" }) }));

const { default: AssinarPage } = await import("./page");
const { buySeats, subscribe } = await import("./actions");
const { DeleteAccountSection } = await import("@/app/painel/conta/delete-account-section");
const { quoteFor } = await import("@/lib/billing/quote");
const { todayInBrazil } = await import("@/lib/collection");

let db: PGlite;
let dono: User;
let orgId: string;
let pedidos: URLSearchParams[] = [];
let seq = 0;
beforeAll(async () => {
  db = await createDb();
}, 120_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db?.close();
});
beforeEach(async () => {
  dono = await createUser(db, `tela${++seq}@pix.com`);
  orgId = (await novaOrg(db, dono, "Ateliê da Tela")).id;
  enter(dono);
  pedidos = [];
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_falsa");
  vi.stubEnv("STRIPE_PIX", "1");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url.endsWith("/checkout/sessions")) {
      pedidos.push(new URLSearchParams(String(init.body)));
      return Response.json({ id: `cs_${++seq}`, url: "https://stripe.test/pix", status: "open", metadata: { org_id: orgId } });
    }
    // Página anterior: o aviso de pagamento já limpou a dela, então só chega aqui a que não foi paga.
    return Response.json({ id: "cs_x", url: null, status: "expired", metadata: { org_id: orgId } });
  });
});
const enter = (u: User, fail: string[] = []) => {
  session.client = restClient(db, u, [], new Set(fail));
};

async function tela(search: Record<string, string> = {}) {
  const errors: unknown[] = [];
  const { prelude } = await prerender(<Suspense>{AssinarPage({ params: Promise.resolve({ orgId }), searchParams: Promise.resolve(search) } as never)}</Suspense>, { onError: (e) => void errors.push(e) });
  const out = await new Response(prelude).text();
  if (errors.length > 0) throw errors[0];
  return out.replace(/<!--.*?-->/g, "").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
}
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const total = (roles: Parameters<typeof quoteFor>[2], founder = true) => {
  const q = quoteFor("confeccao", "anual", roles, founder);
  if (!q.ok) throw new Error(q.error);
  return q.quote.totalCents;
};
const nota = () => ({ pais: "BR", country: "BR", legal_name: "Ateliê", document: cpfDe(seq), postal_code: "89010000", street: "Rua XV", number: "1", district: "Centro", city: "Blumenau", state: "SC" });
const assinarPix = (t: number, over: Record<string, string> = {}) => subscribe(orgId, undefined, form({ plano: "confeccao", ciclo: "pix", total: String(t), ...nota(), ...over }));
/** O Stripe confirma o último pedido: o aviso vira a linha do banco pela função de verdade. */
async function confirma(mudou: Record<string, unknown> = {}) {
  const p = pedidos.at(-1)!;
  const metadata = Object.fromEntries([...p].flatMap(([k, v]) => (/^metadata\[(\w+)\]$/.exec(k) ? [[/^metadata\[(\w+)\]$/.exec(k)![1], v]] : [])));
  let soma = 0;
  for (let i = 0; p.has(`line_items[${i}][quantity]`); i++) soma += Number(p.get(`line_items[${i}][quantity]`)) * Number(p.get(`line_items[${i}][price_data][unit_amount]`));
  const a = { ...toPixPayment({ id: "cs", mode: "payment", payment_status: "paid", livemode: true, amount_total: soma, currency: "brl", payment_intent: `pi_${++seq}`, customer: null, metadata }, Date.now())!, ...mudou };
  const e = Object.entries(a);
  return (await db.query<{ r: string }>(`select public.apply_pix_payment(${e.map(([k], i) => `${k} => $${i + 1}`).join(", ")}) as r`, e.map(([, v]) => v))).rows[0]!.r;
}
const maisDias = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Como se o ano tivesse sido pago há `n` dias. */
const passa = (n: number) => db.query("update public.billing_pix_payments set starts_on = starts_on - $2::int, ends_on = ends_on - $2::int where org_id = $1", [orgId, n]);
const br = (d: string) => d.split("-").reverse().join("/");

describe("excluir a conta com um ano pago no Pix", () => {
  it("avisa que o ano se perde e como pedir a devolução, sem impedir; sem Pix, não fala nisso", async () => {
    await expect(assinarPix(total(["owner"]))).rejects.toThrow("foi para");
    await confirma();
    const { data } = await (session.client as ReturnType<typeof restClient>).rpc("org_plan_status", { p_org_id: orgId });
    const until = (data as { paid_until: string }[])[0]!.paid_until;
    const conta = async (paidYears: { name: string; until: string }[]) => {
      const { prelude } = await prerender(<Suspense>{DeleteAccountSection({ cardClass: "", email: dono.email, paidYears })}</Suspense>);
      return texto((await new Response(prelude).text()).replace(/<!--.*?-->/g, ""));
    };
    const t = await conta([{ name: "Ateliê da Tela", until }]);
    expect(t).toContain(`Ateliê da Tela (até ${br(until)})`);
    expect(t).toContain("Para pedir a devolução");
    expect(t).toContain("Quero excluir a minha conta");
    expect(await conta([])).not.toContain("Pix");
  });
});

describe("assinar no Pix", () => {
  it("só aparece com a chave ligada, e a ação recusa sem ela", async () => {
    expect(await tela()).toContain("Anual no Pix");
    vi.stubEnv("STRIPE_PIX", "");
    const h = await tela();
    expect(h).not.toContain("Pix");
    expect(await assinarPix(total(["owner"]))).toEqual({ error: "O pagamento no Pix ainda não está aberto." });
    expect(pedidos).toEqual([]);
  });

  it("paga, espera a confirmação e só então libera", async () => {
    await expect(assinarPix(total(["owner"]))).rejects.toThrow("foi para https://stripe.test/pix");
    expect(pedidos[0]!.get("mode")).toBe("payment");
    const de = new URL(pedidos[0]!.get("success_url")!).searchParams.get("de")!;
    // A volta ao site não libera nada.
    expect(texto(await tela({ pago: "1", de }))).toContain("Estamos confirmando o Pix");
    expect(await confirma()).toBe("aplicado");
    const t = texto(await tela({ pago: "1", de }));
    expect(t).toContain("Pix confirmado");
    expect(t).toContain("A renovação abre em");
    expect(t).not.toContain("Renovar por mais 12 meses");
    expect(await assinarPix(total(["owner"]))).toMatchObject({ error: expect.stringMatching(/renovação abre 60 dias antes/) });
    expect(await subscribe(orgId, undefined, form({ plano: "confeccao", ciclo: "mensal", total: "11900", ...nota() }))).toMatchObject({ error: expect.any(String) });
    expect(pedidos).toHaveLength(1);
  });

  it("total trocado no navegador não passa", async () => {
    expect(await assinarPix(100)).toMatchObject({ error: expect.stringMatching(/equipe ou o preço mudou/) });
    expect(pedidos).toEqual([]);
  });

  it("perto do vencimento renova no mesmo plano, sem perder dias; vencido, volta a assinar", async () => {
    await expect(assinarPix(total(["owner"]))).rejects.toThrow("foi para");
    await confirma();
    await passa(340);
    const fim = (await db.query<{ d: string }>("select max(ends_on)::text as d from public.billing_pix_payments where org_id = $1", [orgId])).rows[0]!.d;
    const t = texto(await tela());
    expect(t).toContain("Renovar por mais 12 meses");
    expect(t).toContain(`Os 12 meses novos começam em ${br(maisDias(fim, 1))}`);
    expect(await assinarPix(1, { plano: "modelista" })).toMatchObject({ error: expect.any(String) });
    const q = quoteFor("modelista", "anual", ["owner"], true);
    expect(await assinarPix(q.ok ? q.quote.totalCents : 0, { plano: "modelista" })).toMatchObject({ error: expect.stringMatching(/mesmo plano/) });
    await expect(assinarPix(total(["owner"]))).rejects.toThrow("foi para");
    await confirma();
    expect(texto(await tela())).toMatch(/já pago: 1 assento cheio/);
    await passa(800);
    await db.query("update public.org_subscriptions set trial_ends_at = now() - interval '1 day' where org_id = $1", [orgId]);
    const v = await tela();
    expect(v).toContain("data-pix-vencido");
    expect(v).toMatch(/value="pix" checked|checked="" value="pix"/);
  });

  it("gente nova: paga a diferença e só então a pessoa entra", async () => {
    await expect(assinarPix(total(["owner"]))).rejects.toThrow("foi para");
    await confirma();
    await passa(183);
    const ana = await createUser(db, `ana${++seq}@pix.com`);
    const convite = await convidar(db, dono, orgId, ana.email);
    const h = await tela();
    expect(texto(h)).toContain("Falta 1 assento para a equipe e os convites pendentes");
    const valor = /data-total="(\d+)"/.exec(h)![1]!;
    expect(Number(valor)).toBeGreaterThan(0);
    expect(Number(valor)).toBeLessThan(total(["owner"]));
    await expect(aceitar(db, ana, convite.token)).rejects.toThrow(/Falta um assento/);
    expect(await buySeats(orgId, undefined, form({ cheios: "1", estilistas: "0", total: "50" }))).toMatchObject({ error: expect.stringMatching(/mudou/) });
    expect(await buySeats(orgId, undefined, form({ cheios: "1e1", total: valor }))).toMatchObject({ error: expect.any(String) });
    await expect(buySeats(orgId, undefined, form({ cheios: "1", estilistas: "0", total: valor }))).rejects.toThrow("foi para");
    expect(pedidos.at(-1)!.get("metadata[de]")).toBe(todayInBrazil());
    // Voltou antes da confirmação: nada de botão para pagar a mesma diferença outra vez.
    const volta = new URL(pedidos.at(-1)!.get("success_url")!).searchParams.get("de")!;
    const espera = await tela({ pago: "1", de: volta });
    expect(espera).toContain("Espere a confirmação do Pix");
    expect(espera).not.toContain('name="cheios"');
    expect(h).toContain('name="cheios"');
    expect(await confirma()).toBe("aplicado");
    await aceitar(db, ana, convite.token);
    expect(texto(await tela())).toContain("Assentos pagos: 2 assentos cheios. Equipe de hoje: 2 assentos cheios.");
  });

  it("quem não é o dono vê até quando vale, e não paga nem compra assento", async () => {
    const adm = await createUser(db, `adm${++seq}@pix.com`);
    await entrarComo(db, dono, orgId, adm, "admin");
    await expect(assinarPix(total(["owner", "admin"]))).rejects.toThrow("foi para");
    await confirma();
    enter(adm);
    const t = texto(await tela());
    expect(t).toContain("Ano pago no Pix, até");
    expect(t).not.toContain("Gerar o Pix");
    expect(await buySeats(orgId, undefined, form({ cheios: "1", total: "1" }))).toMatchObject({ error: expect.any(String) });
    expect(pedidos).toHaveLength(1);
  });

  it("a leitura do que está pago falhou: a tela para, nunca mostra que nada foi pago", async () => {
    enter(dono, ["billing_pix"]);
    await expect(tela()).rejects.toThrow(/pago no Pix falhou/);
    expect(await assinarPix(total(["owner"]))).toMatchObject({ error: expect.any(String) });
    expect(pedidos).toEqual([]);
  });

  it("cortesia não muda", async () => {
    await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [orgId]);
    expect(texto(await tela())).not.toContain("Anual no Pix");
    expect((await as(db, dono, (q) => q.query("select * from public.org_plan_status($1)", [orgId]))).rows[0]).toMatchObject({ status: "cortesia" });
  });
});
