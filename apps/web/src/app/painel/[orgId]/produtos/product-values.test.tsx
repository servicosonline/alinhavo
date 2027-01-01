/**
 * Fase 18.5 (parte 3) · as telas do produto e da ficha, com e sem "Ver valores", pelo código da tela e pelo banco de
 * verdade (PGlite com as migrações): o que se lê, o que se mostra e o que se grava.
 */
import type { PGlite } from "@electric-sql/pglite";
import { exportTechPackPdf } from "@alinhavo/export/tech-pack-pdf";
import { techPackSheets } from "@alinhavo/export/tech-pack-xlsx";
import type { TechPackData } from "@alinhavo/export/tech-pack";
import { Suspense } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, createDb, createUser, type User } from "../../../../../../../supabase/tests-pglite/db";
import { entrarComo } from "../../../../../../../supabase/tests-pglite/helpers";
import { exampleDocument } from "@/lib/examples";
import { restClient, type RestCall } from "../../../../../test/pglite-rest";
import { CENTS, leaks, productScenario } from "../../../../../test/product-scenario";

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

const { default: ProdutoPage } = await import("./[productId]/page");
const { default: NovaOpPage } = await import("../producao/nova/page");
const actions = await import("./actions");
const { sealProduct } = await import("./provas-actions");
const { linkProductPattern } = await import("../colecoes/actions");
const { HIDDEN_VALUE, TECH_PACK_NEEDS_VALUES } = await import("@/lib/member-access");

let db: PGlite;
let s: Awaited<ReturnType<typeof productScenario>>;
let calls: RestCall[] = [];
beforeAll(async () => {
  db = await createDb();
  s = await productScenario(db);
}, 90_000);
afterAll(async () => {
  await db?.close();
});
const enter = (user: User, fail: string[] = []) => {
  calls = [];
  session.client = restClient(db, user, calls, new Set(fail));
};
beforeEach(() => enter(s.owner));

type PageOf = (props: never) => React.ReactNode;
async function html(page: unknown, params: Record<string, string>, search: Record<string, string> = {}): Promise<string> {
  const errors: unknown[] = [];
  const Page = page as PageOf;
  const { prelude } = await prerender(<Suspense>{Page({ params: Promise.resolve(params), searchParams: Promise.resolve(search) } as never)}</Suspense>, {
    onError: (e) => {
      errors.push(e);
    },
  });
  const text = await new Response(prelude).text();
  if (errors.length > 0) throw errors[0];
  return text;
}
const product = (aba: string) => html(ProdutoPage, { orgId: s.orgId, productId: s.productId }, { aba });
const newOrder = () => html(NovaOpPage, { orgId: s.orgId }, { produto: s.productId });
const text = (h: string) => h.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");

const VALUE_COLUMNS = /(sewing|laundry|target_price|cost_ceiling|price|price_per_kg|unit_price|minute_cost)_cents/;
const VALUE_FUNCTIONS = ["product_values", "fabric_values", "trim_values", "collection_values", "org_values"];
/** Nenhuma leitura pede coluna de valor nem os dados da ficha pela tabela. */
function expectNoDirectRead() {
  for (const c of calls.filter((x) => x.method === "GET")) {
    expect(c.select, c.target).not.toMatch(VALUE_COLUMNS);
    if (c.target === "tech_packs") expect(c.select).not.toMatch(/\bdata\b/);
    if (["products", "fabrics", "product_trims", "collections", "orgs", "tech_packs", "product_fittings", "product_seals"].includes(c.target)) expect(c.select, c.target).not.toContain("*");
  }
}
const asked = () => calls.map((c) => c.target);
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const stored = async (table: string, id: string) => (await db.query<Record<string, unknown>>(`select * from public.${table} where id = $1`, [id])).rows[0]!;
const TABS = ["resumo", "provas", "materiais", "producao", "aprovacoes", "comentarios"];

describe("a ficha guardada", () => {
  it("quem vê valores gera; quem não vê recebe o pedido de chamar alguém, e nada é lido", async () => {
    expect(await actions.generateTechPack(s.orgId, s.productId)).toMatchObject({ ok: expect.stringContaining("nº 1") });
    const { data } = (await db.query<{ data: TechPackData }>("select data from public.tech_packs where product_id = $1", [s.productId])).rows[0]!;
    expect(data.operations).toMatchObject({ sewingCents: CENTS.sewing, laundryCents: CENTS.laundry, wastePct: 5 });
    expect(data.fabric).toMatchObject({ priceCents: CENTS.fabric, pricePerKgCents: CENTS.perKg });
    expect(data.product).toMatchObject({ targetPriceCents: CENTS.target, costCeilingCents: CENTS.ceiling });
    expect(data.trims).toEqual([{ name: "Zíper", quantity: 1, unit: "un", unitPriceCents: CENTS.trim, totalCents: CENTS.trim }]);
    expect(data.minuteCostSummary?.minuteCostCents).toBe(CENTS.minute);
    expectNoDirectRead();

    enter(s.stylist);
    expect(await actions.generateTechPack(s.orgId, s.productId)).toEqual({ error: TECH_PACK_NEEDS_VALUES });
    for (const name of [...VALUE_FUNCTIONS, "create_tech_pack"]) expect(asked()).not.toContain(name);
  });

  it.each([...VALUE_FUNCTIONS, "product_trims", "fabrics"])("falha em %s não gera ficha com valor em branco", async (target) => {
    enter(s.owner, [target]);
    expect(await actions.generateTechPack(s.orgId, s.productId)).toEqual({ error: expect.stringContaining("a ficha não foi gerada") });
    expect(asked()).not.toContain("create_tech_pack");
  });
});

describe("a página do produto", () => {
  it.each(TABS)("%s: sem o acesso, nenhum valor sai do servidor nem é pedido", async (aba) => {
    enter(s.stylist);
    const h = await product(aba);
    expect(leaks(h)).toEqual([]);
    expect(h).not.toContain("R$ 0,00");
    for (const name of VALUE_FUNCTIONS) expect(asked()).not.toContain(name);
    expectNoDirectRead();
  });

  it.each(TABS)("%s: com o acesso, nada é lido pela coluna", async (aba) => {
    const h = await product(aba);
    expect(h).not.toContain(HIDDEN_VALUE);
    expectNoDirectRead();
  });

  it("Materiais com o acesso mostra os valores e os campos", async () => {
    const h = await product("materiais");
    const t = text(h);
    for (const v of ["2,57 cada", "R$ 299,91"]) expect(t).toContain(v);
    for (const f of ["sewing", "laundry", "price", "target_price", "cost_ceiling"]) expect(h).toContain(`name="${f}"`);
    expect(h).toContain('value="16,13"');
  });

  it("Materiais sem o acesso diz oculto, fica com os metros e tira os campos de valor do formulário", async () => {
    enter(s.stylist);
    const h = await product("materiais");
    const t = text(h);
    expect(t).toContain(`Custo da peça ${HIDDEN_VALUE}.`);
    expect(t).toMatch(/Tecido: [^.]* m /);
    expect(t).not.toMatch(/falta o preço|sem preço cadastrado/i);
    for (const f of ["sewing", "laundry", "price", "target_price", "cost_ceiling", "suggested_sewing_cents", "apply_suggested_sewing"]) expect(h).not.toContain(`name="${f}"`);
    for (const f of ["waste", "mix_tier", "steps_json", "quantity"]) expect(h).toContain(`name="${f}"`);
  });

  it("Produção: a ficha sai sem o custo, e o botão de gerar explica a quem pedir", async () => {
    const seen = text(await product("producao"));
    expect(seen).toContain("material R$");
    enter(s.stylist);
    const h = await product("producao");
    expect(text(h)).toContain(`custo: ${HIDDEN_VALUE.toLowerCase()}`);
    expect(h).toContain("data-tech-pack-blocked");
    expect(h).not.toContain("material —");
  });

  it.each([
    ["materiais", "product_values"],
    ["materiais", "trim_values"],
    ["materiais", "fabric_values"],
    ["materiais", "collection_values"],
    ["materiais", "org_values"],
    ["materiais", "tech_pack_summaries"],
    ["producao", "tech_pack_data"],
  ])("%s: falha em %s vira erro da página, nunca campo em branco", async (aba, target) => {
    enter(s.owner, [target]);
    await expect(product(aba)).rejects.toThrow(/leitura/);
  });
});

describe("Nova OP", () => {
  it("com o acesso mostra o custo; sem ele, oculto; com falha, diz que falhou", async () => {
    const seen = text(await newOrder());
    expect(seen).toMatch(/Custo da peça: R\$ [1-9]/);
    expectNoDirectRead();
    enter(s.stylist);
    const h = await newOrder();
    expect(text(h)).toContain(`Custo da peça: ${HIDDEN_VALUE.toLowerCase()}`);
    expect(leaks(h)).toEqual([]);
    for (const name of VALUE_FUNCTIONS) expect(asked()).not.toContain(name);
    for (const target of VALUE_FUNCTIONS) {
      enter(s.owner, [target]);
      expect(text(await newOrder())).toContain("Não foi possível calcular o custo da peça agora");
    }
  });
});

describe("gravar", () => {
  it("sem o acesso, salva o resto e os valores guardados ficam como estavam", async () => {
    enter(s.stylist);
    const id = [s.orgId, s.productId] as const;
    expect(await actions.updateProductOperations(...id, {}, form({ waste: "7" }))).toMatchObject({ ok: expect.stringContaining("Perda de corte") });
    expect(await actions.updateProductMixPricing(...id, {}, form({ mix_tier: "fashion" }))).toMatchObject({ ok: "Categoria no mix salva." });
    const steps = JSON.stringify([{ order: 1, operation: "Fechar lateral", machine: "Overloque 4 fios", timeMinutes: 14 }]);
    expect(await actions.updateOperationalSequence(...id, {}, form({ steps_json: steps }))).toHaveProperty("ok");
    expect(await actions.addTrim(...id, {}, form({ name: "Botão", quantity: "2", unit: "un" }))).toHaveProperty("ok");
    expect(await stored("products", s.productId)).toMatchObject({
      waste_pct: "7.0",
      mix_tier: "fashion",
      sewing_cents: CENTS.sewing,
      laundry_cents: CENTS.laundry,
      target_price_cents: CENTS.target,
      cost_ceiling_cents: CENTS.ceiling,
    });
    const sent = calls.filter((c) => c.method !== "GET" && !VALUE_FUNCTIONS.includes(c.target)).map((c) => JSON.stringify(c.body));
    for (const body of sent) expect(body).not.toMatch(VALUE_COLUMNS);
    const button = (await db.query<{ unit_price_cents: number | null }>("select unit_price_cents from public.product_trims where product_id = $1 and name = 'Botão'", [s.productId])).rows[0]!;
    expect(button.unit_price_cents).toBeNull();
  });

  it("campo de valor mandado por quem não vê é recusado, e nada muda", async () => {
    enter(s.stylist);
    const id = [s.orgId, s.productId] as const;
    const before = await stored("products", s.productId);
    const tries = [
      actions.updateProductOperations(...id, {}, form({ waste: "9", sewing: "1,00" })),
      actions.updateProductMixPricing(...id, {}, form({ mix_tier: "basico", cost_ceiling: "" })),
      actions.updateOperationalSequence(...id, {}, form({ steps_json: "[]", apply_suggested_sewing: "1", suggested_sewing_cents: "100" })),
      actions.addTrim(...id, {}, form({ name: "Viés", quantity: "1", unit: "m", price: "1,00" })),
    ];
    for (const r of await Promise.all(tries)) expect(r).toEqual({ error: expect.stringContaining("Ver valores") });
    expect(await stored("products", s.productId)).toEqual(before);
  });

  it("com o acesso, grava os valores como antes, e o campo em branco limpa", async () => {
    const id = [s.orgId, s.otherId] as const;
    expect(await actions.updateProductOperations(...id, {}, form({ sewing: "14,50", laundry: "", waste: "5" }))).toEqual({ ok: "Custos operacionais salvos para a próxima ficha técnica." });
    expect(await actions.updateProductMixPricing(...id, {}, form({ mix_tier: "basico", target_price: "199,90", cost_ceiling: "45,00" }))).toEqual({ ok: "Mix, preço-alvo e teto de custo salvos." });
    expect(await actions.addTrim(...id, {}, form({ name: "Viés", quantity: "1,5", unit: "m", price: "2,50" }))).toHaveProperty("ok");
    expect(await stored("products", s.otherId)).toMatchObject({ sewing_cents: 1450, laundry_cents: null, target_price_cents: 19990, cost_ceiling_cents: 4500 });
    const steps = JSON.stringify([{ order: 1, operation: "Fechar", machine: "Reta 1 agulha", timeMinutes: 10 }]);
    expect(await actions.updateOperationalSequence(...id, {}, form({ steps_json: steps, apply_suggested_sewing: "1", suggested_sewing_cents: "830" }))).toMatchObject({ ok: expect.stringContaining("custo de costura atualizado") });
    expect(await actions.updateProductOperations(...id, {}, form({ sewing: "", laundry: "", waste: "" }))).toHaveProperty("ok");
    expect((await stored("products", s.otherId)).sewing_cents).toBeNull();
  });

  it("herdar da caixa: quem não vê leva os custos sem vê-los", async () => {
    enter(s.stylist);
    const r = await actions.updateProductReissueAndPilot(s.orgId, s.otherId, {}, form({ reissued_from_product_id: s.productId, pilot_consumption_m: "1,2", inherit_box: "1" }));
    expect(r).toMatchObject({ ok: expect.stringContaining("Herdados da caixa") });
    expect(leaks(JSON.stringify(r))).toEqual([]);
    expect(await stored("products", s.otherId)).toMatchObject({ sewing_cents: CENTS.sewing, laundry_cents: CENTS.laundry, pilot_consumption_m: "1.200" });
  });
});

describe("ligar o molde e a versão provada", () => {
  const link = (user: Parameters<typeof enter>[0], patternId: string, back = `/painel/${s.orgId}/produtos/${s.otherId}`) => {
    enter(user);
    return linkProductPattern(s.orgId, s.otherId, back, undefined, form({ patternId }));
  };
  const linked = async () => (await stored("products", s.otherId)).pattern_id;

  it("diz o que houve quando não dá, e a estilista liga e desliga", async () => {
    const free = (
      await as(db, s.owner, (q) => q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Blusa') returning id", [s.orgId]))
    ).rows[0]!.id;
    await as(db, s.owner, (q) => q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [free, JSON.stringify(exampleDocument("saia"))]));
    expect(await link(s.stylist, s.patternId)).toEqual({ error: expect.stringContaining("já está ligado a outro produto") });
    const viewer = await createUser(db, "leitura-molde@valores.test");
    await entrarComo(db, s.owner, s.orgId, viewer, "leitura");
    expect(await link(viewer, free)).toEqual({ error: expect.stringContaining("Coleções") });
    expect(await link(s.stylist, free, "https://outro.test/")).toEqual({ error: "Pedido inválido." });
    expect(await linked()).toBeNull();
    expect(await link(s.stylist, free)).toEqual({ ok: "Molde ligado." });
    expect(await linked()).toBe(free);
    expect(await link(s.stylist, "")).toEqual({ ok: "Produto sem molde." });
    expect(await link(s.stylist, free)).toEqual({ ok: "Molde ligado." });
  });

  it("a prova aprovada sem ajustes mostra a versão no diário; a de antes, sem o dado, não", async () => {
    const diary = async () => text(await html(ProdutoPage, { orgId: s.orgId, productId: s.otherId }, { aba: "provas" }));
    await as(db, s.stylist, (q) => q.query("insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'ajustar')", [s.orgId, s.otherId]));
    enter(s.stylist);
    const before = await diary();
    expect(before).toContain("1ª prova");
    expect(before).not.toContain("Molde na versão");
    await as(db, s.stylist, (q) => q.query("select public.register_fitting(gen_random_uuid(), $1, 'aprovada', 'M', p_pattern_version => 1, p_pilot_washed => true)", [s.otherId]));
    enter(s.stylist);
    expect(await diary()).toContain("Molde na versão 1 · piloto lavada");
  });
});

describe("a ficha baixada", () => {
  it("o que chega ao navegador, o PDF e a planilha saem sem valores para quem não vê", async () => {
    enter(s.stylist);
    const id = (await db.query<{ id: string }>("select id from public.tech_packs where product_id = $1 limit 1", [s.productId])).rows[0]!.id;
    const { readTechPacks } = await import("@/lib/product-values");
    const packs = await readTechPacks(session.client as never, s.orgId, [id]);
    if (packs === "falhou") throw new Error("falhou");
    const pack = packs.get(id)!;
    expect(pack.valuesHidden).toBe(true);
    expect(leaks(JSON.stringify(pack.data))).toEqual([]);
    expect(JSON.stringify(techPackSheets(pack.data, { number: 1, valuesHidden: true }))).not.toContain("R$");
    expect((await exportTechPackPdf(pack.data, { number: 1, valuesHidden: true })).length).toBeGreaterThan(1000);
  });
});

describe("o lacre da piloto", () => {
  it("quem não vê valores lacra; a ficha do lacre sai depois, por quem vê", async () => {
    await as(db, s.stylist, (q) => q.query("insert into public.product_fittings (org_id, product_id, number, size, result) values ($1, $2, 1, 'M', 'aprovada')", [s.orgId, s.productId]));
    enter(s.stylist);
    expect(await sealProduct(s.orgId, s.productId, undefined, form({}))).toMatchObject({ error: TECH_PACK_NEEDS_VALUES });
    expect((await stored("products", s.productId)).sealed_at).not.toBeNull();
    expect(await product("provas")).toContain("data-tech-pack-blocked");
    enter(s.owner);
    expect(await actions.generateTechPack(s.orgId, s.productId)).toHaveProperty("ok");
    const seals = await as(db, s.stylist, async (q) => (await q.query<{ tech_pack_id: string | null }>("select tech_pack_id from public.product_seals where product_id = $1", [s.productId])).rows);
    expect(seals.at(-1)!.tech_pack_id).not.toBeNull();
  });

  it("Materiais só de leitura (papel Leitura, piloto lacrada): os textos próprios, com e sem o acesso", async () => {
    const viewer = await createUser(db, "leitura@valores.test");
    await entrarComo(db, s.owner, s.orgId, viewer, "leitura");
    enter(viewer);
    const hidden = await product("materiais");
    expect(leaks(hidden)).toEqual([]);
    for (const v of ["Costura e lavanderia", "Preço-alvo e teto de custo", "Custo pelo minuto costurado"]) expect(text(hidden)).toContain(`${v}: ${HIDDEN_VALUE.toLowerCase()}`);
    expect(text(hidden)).not.toContain("Nenhum custo operacional informado");
    expectNoDirectRead();

    await as(db, s.owner, (q) => q.query("select public.set_member_access($1, $2, 'leitura', '{\"valores\": true}')", [s.orgId, viewer.id]));
    enter(viewer);
    const seen = text(await product("materiais"));
    for (const v of ["Costura: R$ 16,13", "Lavanderia: R$ 4,19", "Preço-alvo: R$ 299,91", "Teto de custo: R$ 15,11"]) expect(seen).toContain(v);
    expect(seen).not.toContain(HIDDEN_VALUE);
  });
});

describe("o preço do aviamento já criado", () => {
  let trimId = "";
  const add = async (productId: string) =>
    (await db.query<{ id: string }>("insert into public.product_trims (org_id, product_id, name, quantity, unit, position) values ($1, $2, 'Elástico', 1, 'm', 9) returning id", [s.orgId, productId])).rows[0]!.id;
  const priceOf = async () => (await stored("product_trims", trimId)).unit_price_cents;

  it("quem vê valores põe, muda e tira; a linha oferece o botão", async () => {
    trimId = await add(s.otherId);
    const id = [s.orgId, s.otherId, trimId] as const;
    const page = () => html(ProdutoPage, { orgId: s.orgId, productId: s.otherId }, { aba: "materiais" });
    expect(text(await page())).toContain("Pôr preço");
    expect(await actions.updateTrimPrice(...id, {}, form({ price: "1.234,50" }))).toEqual({ ok: "Preço salvo." });
    expect(await priceOf()).toBe(123450);
    const filled = await page();
    expect(text(filled)).toContain("Mudar preço");
    expect(filled).toContain('value="1.234,50"');
    expectNoDirectRead();
    expect(await actions.updateTrimPrice(...id, {}, form({ price: "abc" }))).toEqual({ error: expect.stringContaining("Preço inválido") });
    expect(await actions.updateTrimPrice(...id, {}, form({}))).toEqual({ error: "Pedido inválido." });
    expect(await priceOf()).toBe(123450);
    expect(await actions.updateTrimPrice(...id, {}, form({ price: "" }))).toEqual({ ok: "Aviamento sem preço." });
    expect(await priceOf()).toBeNull();
  });

  it("quem não vê valores não tem o botão, e o preço mandado é recusado", async () => {
    enter(s.stylist);
    const id = [s.orgId, s.otherId, trimId] as const;
    expect(await html(ProdutoPage, { orgId: s.orgId, productId: s.otherId }, { aba: "materiais" })).not.toContain("data-trim-price");
    expect(await actions.updateTrimPrice(...id, {}, form({ price: "2,50" }))).toEqual({ error: expect.stringContaining("Ver valores") });
    expect(await priceOf()).toBeNull();
  });

  it("o aviamento de outro produto não muda por este endereço", async () => {
    expect(await actions.updateTrimPrice(s.orgId, s.productId, trimId, {}, form({ price: "2,50" }))).toEqual({ error: expect.stringContaining("não foi salvo") });
    expect(await priceOf()).toBeNull();
  });

  it("com a piloto lacrada o banco recusa, e a linha fica sem o botão", async () => {
    await db.query("update public.products set sealed_at = now() where id = $1", [s.otherId]);
    const r = await actions.updateTrimPrice(s.orgId, s.otherId, trimId, {}, form({ price: "2,50" }));
    expect(r).toEqual({ error: expect.stringContaining("Piloto lacrada") });
    expect(await priceOf()).toBeNull();
    expect(await html(ProdutoPage, { orgId: s.orgId, productId: s.otherId }, { aba: "materiais" })).not.toContain("data-trim-price");
    await db.query("update public.products set sealed_at = null where id = $1", [s.otherId]);
  });
});

describe("prazo, cronograma e estágio sugerido", () => {
  it("gravam e, quando o banco não muda nada, devolvem o motivo em vez de calar", async () => {
    const colecoes = await import("../colecoes/actions");
    const back = `/painel/${s.orgId}/colecoes/${s.collectionId}`;
    const fields = (more: Record<string, string>) => form({ orgId: s.orgId, back, ...more });
    const due = (value: string) => colecoes.setProductDue(undefined, fields({ productId: s.otherId, due_on: value }));
    expect(await due("2027-03-15")).toBeUndefined();
    const saved = async () => (await db.query<{ d: string }>("select due_on::text as d from public.products where id = $1", [s.otherId])).rows[0]!.d;
    expect(await saved()).toBe("2027-03-15");
    expect(await due("ontem")).toEqual({ error: "Data inválida." });

    const milestone = (await db.query<{ id: string }>("insert into public.milestones (org_id, collection_id, title, due_on) values ($1, $2, 'Pilotagem', '2027-02-01') returning id", [s.orgId, s.collectionId])).rows[0]!.id;
    expect(await colecoes.toggleMilestone(undefined, fields({ milestoneId: milestone, done: "1" }))).toBeUndefined();
    expect((await stored("milestones", milestone)).done_at).not.toBeNull();

    const reader = await createUser(db, "leitura-prazo@valores.test");
    await entrarComo(db, s.owner, s.orgId, reader, "leitura");
    enter(reader);
    const refused = { error: expect.stringContaining("Coleções") };
    expect(await due("2027-04-01")).toEqual(refused);
    expect(await colecoes.toggleMilestone(undefined, fields({ milestoneId: milestone, done: "0" }))).toEqual(refused);
    expect(await colecoes.deleteMilestone(undefined, fields({ milestoneId: milestone }))).toEqual(refused);
    expect(await colecoes.acceptSuggestedStatus(undefined, fields({ productId: s.otherId, status: "prova" }))).toEqual(refused);
    expect(await saved()).toBe("2027-03-15");
    expect((await stored("milestones", milestone)).done_at).not.toBeNull();

    enter(s.owner);
    expect(await colecoes.acceptSuggestedStatus(undefined, fields({ productId: s.otherId, status: "prova" }))).toBeUndefined();
    expect((await stored("products", s.otherId)).status).toBe("prova");
    expect(await colecoes.deleteMilestone(undefined, fields({ milestoneId: milestone }))).toBeUndefined();
    expect((await db.query("select 1 from public.milestones where id = $1", [milestone])).rows).toHaveLength(0);
  });
});
