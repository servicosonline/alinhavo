/**
 * Fase 18.5 (parte 4) · Tecidos, Coleção, Encaixe, Resultados e Configurações, com e sem "Ver valores", pelo código da
 * tela e pelo banco de verdade (PGlite com as migrações): o que se lê, o que se mostra e o que se grava.
 */
import type { PGlite } from "@electric-sql/pglite";
import { Suspense } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type User } from "../../../../../../supabase/tests-pglite/db";
import { restClient, type RestCall } from "../../../../test/pglite-rest";
import { CENTS, leaks } from "../../../../test/product-scenario";
import { ROI_CENTS, screenScenario } from "../../../../test/screen-scenario";

// Cada caso desenha uma tela inteira sobre o banco: com a suíte toda rodando, passa dos 5 s padrão.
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

const { default: TecidosPage } = await import("./tecidos/page");
const { default: TecidoPage } = await import("./tecidos/[fabricId]/page");
const { default: ColecoesPage } = await import("./colecoes/page");
const { default: ColecaoPage } = await import("./colecoes/[collectionId]/page");
const { default: EncaixePage } = await import("./produtos/[productId]/encaixe/page");
const { default: ResultadosPage } = await import("./resultados/page");
const { default: OrgPage } = await import("./page");
const { default: OrgLayout } = await import("./layout");
const { default: ConfiguracoesPage } = await import("./configuracoes/page");
const { createFabric, updateFabric } = await import("./tecidos/actions");
const { createCollection, createProduct, updateCollection } = await import("./colecoes/actions");
const { saveRoiSettings } = await import("./resultados/actions");
const { saveMemberAccess, updateOrgMinuteCost } = await import("./configuracoes/actions");
const { createInvite } = await import("./actions");
const { accessToSend } = await import("@/lib/member-access");
const { generateTechPack } = await import("./produtos/actions");
const { HIDDEN_VALUE, noAccessText } = await import("@/lib/member-access");
const { readCollectionValues, readFabricPrices } = await import("@/lib/product-values");

let db: PGlite;
let s: Awaited<ReturnType<typeof screenScenario>>;
let calls: RestCall[] = [];
const enter = (user: User, fail: string[] = []) => {
  calls = [];
  session.client = restClient(db, user, calls, new Set(fail));
};
beforeAll(async () => {
  db = await createDb();
  s = await screenScenario(db);
  enter(s.owner);
  await generateTechPack(s.orgId, s.productId);
}, 120_000);
afterAll(async () => {
  await db?.close();
});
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
  const out = await new Response(prelude).text();
  if (errors.length > 0) throw errors[0];
  return out;
}
const text = (h: string) => h.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");

const SCREENS = {
  tecidos: () => html(TecidosPage, { orgId: s.orgId }),
  tecido: () => html(TecidoPage, { orgId: s.orgId, fabricId: s.fabricId }),
  colecao: () => html(ColecaoPage, { orgId: s.orgId, collectionId: s.collectionId }),
  dossie: () => html(ColecaoPage, { orgId: s.orgId, collectionId: s.collectionId }, { aba: "dossie" }),
  encaixe: () => html(EncaixePage, { orgId: s.orgId, productId: s.productId }, { risco: String(s.riskNumber) }),
  resultados: () => html(ResultadosPage, { orgId: s.orgId }),
};
const NAMES = Object.keys(SCREENS) as (keyof typeof SCREENS)[];
const configuracoes = () => html(ConfiguracoesPage, { orgId: s.orgId });

const VALUE_COLUMNS = /(sewing|laundry|target_price|cost_ceiling|price|price_per_kg|unit_price|minute_cost|price_per_meter|hour_rate|goal_monthly)_cents/;
const VALUE_FUNCTIONS = ["fabric_values", "product_values", "collection_values", "org_values", "roi_values", "tech_pack_summaries"];
/** Nenhuma leitura pede coluna de valor, a ficha pela tabela nem "tudo" de uma tabela com valor. */
function expectNoDirectRead() {
  for (const c of calls.filter((x) => x.method === "GET")) {
    expect(c.select, c.target).not.toMatch(VALUE_COLUMNS);
    expect(c.target).not.toBe("tech_packs");
    if (["products", "fabrics", "collections", "orgs", "roi_settings", "markers"].includes(c.target)) expect(c.select, c.target).not.toContain("*");
  }
}
const asked = () => calls.map((c) => c.target);
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const one = async (sql: string, p: unknown[]) => (await db.query<Record<string, unknown>>(sql, p)).rows[0]!;

const VALUE_FIELDS = /name="(price|pricePerKg|target_price|cost_ceiling|price_per_meter|hour_rate|goal|minuteCost)"/;

describe("as telas", () => {
  it.each(NAMES.filter((n) => n !== "resultados"))("%s: sem o acesso, nenhum valor sai do servidor nem é pedido", async (name) => {
    enter(s.stylist);
    const h = await SCREENS[name]();
    expect(leaks(h)).toEqual([]);
    expect(text(h)).not.toMatch(/R\$\s*\d/);
    expect(h).not.toMatch(VALUE_FIELDS);
    expect(text(h).toLowerCase()).toContain(HIDDEN_VALUE.toLowerCase());
    for (const f of VALUE_FUNCTIONS) expect(asked()).not.toContain(f);
    expectNoDirectRead();
  });

  it.each(NAMES)("%s: com o acesso, os valores aparecem e nada é lido pela coluna", async (name) => {
    const h = await SCREENS[name]();
    expect(text(h).toLowerCase()).not.toContain(HIDDEN_VALUE.toLowerCase());
    // Os reais chegam à tela: escritos ("R$ …") ou, na página do tecido, dentro dos campos.
    expect(/R\$\s*\d/.test(text(h)) || leaks(h).length > 0).toBe(true);
    expectNoDirectRead();
  });

  it("Coleção com o acesso mostra teto, preço-alvo, custo médio e os campos", async () => {
    const t = text(await SCREENS.colecao());
    expect(t).toContain("teto R$ 17,33/peça");
    expect(t).toContain("alvo R$ 299,91");
    expect(t).toContain("acima do teto (R$ 15,11)");
    expect(text(await SCREENS.dossie())).toContain("alvo R$ 299,91");
  });

  it("Resultados sem o acesso não abre pelo endereço: nenhum número, e nada além do acesso é lido", async () => {
    enter(s.stylist);
    const h = await SCREENS.resultados();
    expect(text(h)).toContain("Resultados não está no seu acesso");
    expect(text(h)).not.toMatch(/Pilotos|Economia|Aproveitamento|R\$/);
    expect(leaks(h)).toEqual([]);
    expect([...new Set(asked())].sort()).toEqual(["org_members", "orgs"]);
  });

  it("Resultados: se a leitura do acesso falha, a tela diz que falhou, não que falta o acesso", async () => {
    enter(s.owner, ["org_members"]);
    await expect(SCREENS.resultados()).rejects.toThrow(/falhou/);
  });

  it("menu e Início: Resultados só para quem vê valores", async () => {
    for (const [user, sees] of [[s.owner, true], [s.stylist, false]] as const) {
      enter(user);
      const home = await html(OrgPage, { orgId: s.orgId });
      const bar = await html(OrgLayout, { orgId: s.orgId });
      for (const h of [home, bar]) {
        expect(h).toContain(`/painel/${s.orgId}/faccoes"`);
        expect(h.includes(`/painel/${s.orgId}/resultados"`)).toBe(sees);
      }
      expect(text(home).includes("quanto você deve")).toBe(sees);
    }
  });

  it("lista de coleções: não mostra nem pede valor", async () => {
    for (const user of [s.owner, s.stylist]) {
      enter(user);
      // A coleção do cenário já está em produção: fica em "Entregues".
      const h = await html(ColecoesPage, { orgId: s.orgId }, { aba: "entregues" });
      expect(text(h)).toContain("Verão");
      expect(leaks(h)).toEqual([]);
      expect(h).not.toMatch(VALUE_FIELDS);
      for (const f of VALUE_FUNCTIONS) expect(asked()).not.toContain(f);
      expectNoDirectRead();
    }
  });

  it("Configurações: só dono e admin leem o custo-minuto, pela função", async () => {
    expect(await configuracoes()).toContain('value="0,83"');
    expect(asked()).toContain("org_values");
    expectNoDirectRead();

    enter(s.stylist);
    const h = await configuracoes();
    expect(leaks(h)).toEqual([]);
    expect(h).not.toMatch(VALUE_FIELDS);
    expect(asked()).not.toContain("org_values");
  });
});

describe("falha na leitura para a tela, nunca vira valor em branco", () => {
  it.each([
    ["tecidos", "fabric_values"],
    ["tecido", "fabric_values"],
    ["colecao", "collection_values"],
    ["colecao", "product_values"],
    ["colecao", "tech_pack_summaries"],
    ["encaixe", "fabric_values"],
    ["resultados", "roi_values"],
    ["resultados", "fabric_values"],
    ["resultados", "roi_settings"],
  ] as const)("%s, falha em %s", async (name, target) => {
    enter(s.owner, [target]);
    await expect(SCREENS[name]()).rejects.toThrow(/falhou/);
  });

  it("Configurações, falha em org_values", async () => {
    enter(s.owner, ["org_values"]);
    await expect(configuracoes()).rejects.toThrow(/falhou/);
  });

  it("linha que falta na resposta é falha", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    const client = session.client as Parameters<typeof readFabricPrices>[0];
    expect(await readFabricPrices(client, s.orgId, [s.fabricId, unknown])).toBe("falhou");
    expect(await readCollectionValues(client, s.orgId, s.collectionId, [s.productId, unknown])).toBe("falhou");
    expect(await readCollectionValues(client, s.orgId, unknown, [s.productId])).toBe("falhou");
  });
});

describe("o que se grava", () => {
  const fabric = () => one("select price_cents, price_per_kg_cents, composition from public.fabrics where id = $1", [s.fabricId]);

  it("tecido: sem o acesso salva o resto sem mexer no preço, e recusa o campo de preço", async () => {
    enter(s.stylist);
    expect(await updateFabric(s.orgId, s.fabricId, undefined, form({ name: "Sarja", width: "150", weight: "280", composition: "Algodão" }))).toMatchObject({ ok: expect.any(String) });
    expect(await fabric()).toEqual({ price_cents: CENTS.fabric, price_per_kg_cents: CENTS.perKg, composition: "Algodão" });

    expect(await updateFabric(s.orgId, s.fabricId, undefined, form({ name: "Sarja", price: "1,00" }))).toEqual({ error: noAccessText("valores") });
    expect(await createFabric(s.orgId, undefined, form({ name: "Com preço", price: "" }))).toEqual({ error: noAccessText("valores") });
    expect(await createFabric(s.orgId, undefined, form({ name: "Sem preço" }))).toMatchObject({ ok: expect.any(String) });
    expect(await one("select price_cents from public.fabrics where name = 'Sem preço'", [])).toEqual({ price_cents: null });
  });

  it("tecido: com o acesso o preço é gravado", async () => {
    const fields = { name: "Sarja", width: "150", weight: "280", price: "39,93", pricePerKg: "95,17" };
    expect(await updateFabric(s.orgId, s.fabricId, undefined, form(fields))).toMatchObject({ ok: expect.any(String) });
    expect(await fabric()).toMatchObject({ price_cents: CENTS.fabric, price_per_kg_cents: CENTS.perKg });
  });

  it("coleção e produto: o teto e o preço-alvo ficam como estavam sem o acesso", async () => {
    const ceiling = () => one("select name, cost_ceiling_cents from public.collections where id = $1", [s.collectionId]);
    enter(s.stylist);
    expect(await updateCollection(s.orgId, s.collectionId, undefined, form({ name: "Verão 27" }))).toMatchObject({ ok: expect.any(String) });
    expect(await ceiling()).toEqual({ name: "Verão 27", cost_ceiling_cents: CENTS.collection });
    expect(await updateCollection(s.orgId, s.collectionId, undefined, form({ name: "Verão", cost_ceiling: "" }))).toEqual({ error: noAccessText("valores") });
    expect(await createProduct(s.orgId, s.collectionId, undefined, form({ name: "Com alvo", target_price: "10,00" }))).toEqual({ error: noAccessText("valores") });
    expect(await createProduct(s.orgId, s.collectionId, undefined, form({ name: "Sem alvo" }))).toMatchObject({ ok: expect.any(String) });

    enter(s.owner);
    expect(await updateCollection(s.orgId, s.collectionId, undefined, form({ name: "Verão", cost_ceiling: "17,33" }))).toMatchObject({ ok: expect.any(String) });
    expect(await createProduct(s.orgId, s.collectionId, undefined, form({ name: "Alvo da dona", target_price: "10,00" }))).toMatchObject({ ok: expect.any(String) });
    expect(await one("select target_price_cents from public.products where name = 'Alvo da dona'", [])).toEqual({ target_price_cents: 1000 });
  });

  it("coleção nova: sem o acesso cria sem teto e recusa o campo", async () => {
    const created = () => one("select count(*)::int as n from public.collections where name = 'Inverno'", []);
    enter(s.stylist);
    expect(await createCollection(s.orgId, undefined, form({ name: "Inverno", cost_ceiling: "10,00" }))).toEqual({ error: noAccessText("valores") });
    expect(await created()).toEqual({ n: 0 });
    // Criada, a ação leva para a coleção nova.
    await expect(createCollection(s.orgId, undefined, form({ name: "Inverno" }))).rejects.toThrow(/foi para/);
    expect(await one("select cost_ceiling_cents from public.collections where name = 'Inverno'", [])).toEqual({ cost_ceiling_cents: null });
  });

  it("Como era antes: grava pela função, e nunca sem os campos de valor", async () => {
    const saved = () => one("select pilots_per_month, price_per_meter_cents, hour_rate_cents, goal_monthly_cents from public.roi_settings where org_id = $1", [s.orgId]);
    const before = { pilots_per_month: 8, price_per_meter_cents: ROI_CENTS.meter, hour_rate_cents: ROI_CENTS.hour, goal_monthly_cents: ROI_CENTS.goal };
    const partial = { pilots_per_month: "9", fabric_per_pilot_m: "1,8" };
    expect(await saveRoiSettings(s.orgId, undefined, form(partial))).toEqual({ error: noAccessText("valores") });
    enter(s.stylist);
    expect(await saveRoiSettings(s.orgId, undefined, form({ ...partial, price_per_meter: "1", hour_rate: "1", goal: "1" }))).toEqual({ error: noAccessText("valores") });
    expect(await saved()).toEqual(before);

    enter(s.owner);
    expect(await saveRoiSettings(s.orgId, undefined, form({ ...partial, price_per_meter: "47,77", hour_rate: "31,31", goal: "9876,54" }))).toEqual({ ok: "Números salvos." });
    expect(await saved()).toEqual({ ...before, pilots_per_month: 9 });
    expect(asked()).toContain("save_roi_settings");
    expect(calls.filter((c) => c.target === "roi_settings" && c.method !== "GET")).toEqual([]);
  });

  it("custo-minuto: sem o campo ou sem o acesso, o salvo fica", async () => {
    const saved = () => one("select minute_cost_cents from public.orgs where id = $1", [s.orgId]);
    expect(await updateOrgMinuteCost(s.orgId, undefined, form({}))).toEqual({ error: noAccessText("valores") });
    enter(s.stylist);
    expect(await updateOrgMinuteCost(s.orgId, undefined, form({ minuteCost: "0,10" }))).toEqual({ error: noAccessText("valores") });
    expect(await saved()).toEqual({ minute_cost_cents: CENTS.minute });

    enter(s.owner);
    expect(await updateOrgMinuteCost(s.orgId, undefined, form({ minuteCost: "0,83" }))).toMatchObject({ ok: expect.any(String) });
    expect(await saved()).toEqual({ minute_cost_cents: CENTS.minute });
  });
});

describe("Ver valores no convite e em Acessos", () => {
  const field = (h: string) => [...h.matchAll(/name="access" value="([^"]*)"/g)].map((m) => m[1]!.replace(/&quot;/g, '"'));
  const saved = () => one("select access from public.org_members where org_id = $1 and user_id = $2", [s.orgId, s.stylist.id]);

  it("a tela mostra a opção com o aviso e manda a chave sempre", async () => {
    const team = await html(ConfiguracoesPage, { orgId: s.orgId }, { aba: "equipe" });
    expect(field(team)).toContain('{"valores":false}');
    expect(text(team)).toContain("sem valores");
    expect(text(team)).toContain("um preço escrito ali não é escondido");
    const invite = await html(ConfiguracoesPage, { orgId: s.orgId }, { aba: "convidar" });
    expect(field(invite)).toEqual(['{"valores":true}']);
  });

  it("ligar e desligar valem de verdade", async () => {
    const save = (valores: boolean) =>
      saveMemberAccess(s.orgId, s.stylist.id, undefined, form({ role: "estilista", access: JSON.stringify(accessToSend("estilista", { valores })) }));
    expect(await save(true)).toMatchObject({ ok: expect.any(String) });
    expect(await saved()).toEqual({ access: {} });
    enter(s.stylist);
    expect(text(await SCREENS.resultados())).toContain("Como era antes");
    enter(s.owner);
    expect(await save(false)).toMatchObject({ ok: expect.any(String) });
    expect(await saved()).toEqual({ access: { valores: false } });
    enter(s.stylist);
    expect(text(await SCREENS.resultados())).toContain("Resultados não está no seu acesso");
  });

  it("convite de Só leitura: sem valores no começo, com eles se o dono marcar", async () => {
    for (const valores of [false, true]) {
      const email = `leitura-${valores}@teste.com`;
      const r = await createInvite(s.orgId, undefined, form({ email, role: "leitura", access: JSON.stringify(accessToSend("leitura", { valores })) }));
      expect(r).toMatchObject({ ok: expect.any(String) });
      expect(await one("select access from public.invites where email = $1", [email])).toEqual({ access: valores ? { valores: true } : {} });
    }
  });
});
