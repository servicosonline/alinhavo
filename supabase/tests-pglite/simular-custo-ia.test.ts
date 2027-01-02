/** A porta dos valores para a IA (20270102100000_conector_simular_custo.sql): só pelo conector, só quem vê valores, só um produto. */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, ligarIA, novaOrg } from "./helpers";

const CLIENTE = "22222222-2222-4222-8222-222222222222";
const SEM_VALORES = 'Esta consulta usa preços e custos, e o seu acesso não inclui "Ver valores". Fale com o dono da organização.';
const FORA = "O conector de IA não está disponível para você nesta organização.";

let db: PGlite;
let chave: string;
let orgId: string;
let orgFora: string;
let comPreco: string;
let semPreco: string;
let tecido: string;
let ziper: string;
const gente = {} as Record<"dono" | "modelista" | "restrita" | "leitura" | "fora", User>;

type Resposta = { valor: Record<string, unknown> | null } | { codigo: string; texto: string };
/** O que a porta responde ao login de IA (`ai`), ou ao login do app sem ele. */
async function porta(user: User, org: string, produto: string | null, { ai = true, k = chave as string | null } = {}): Promise<Resposta> {
  return as(db, user, async () => {
    const set = (nome: string, valor: string) => db.query("select set_config($1, $2, false)", [nome, valor]);
    if (ai) await set("request.jwt.claims", JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", client_id: CLIENTE }));
    await set("request.headers", JSON.stringify(k ? { "x-conector-chave": k } : {}));
    try {
      return { valor: (await db.query<{ v: Record<string, unknown> | null }>("select public.ai_piece_cost_inputs($1, $2) as v", [org, produto])).rows[0]!.v };
    } catch (e) {
      const { code, message } = e as { code: string; message: string };
      return { codigo: code, texto: message };
    } finally {
      await set("request.headers", "");
    }
  });
}
const plano = (org: string, id: string, status = "cortesia") => db.query("update public.org_subscriptions set plan_id = $2, status = $3 where org_id = $1", [org, id, status]);

beforeAll(async () => {
  db = await createDb();
  for (const nome of ["dono", "modelista", "restrita", "leitura", "fora"] as const) gente[nome] = await createUser(db, `${nome}@sim.com`);
  const { dono } = gente;
  orgId = (await novaOrg(db, dono)).id;
  orgFora = (await novaOrg(db, gente.fora, "Outra")).id;
  for (const o of [orgId, orgFora]) await plano(o, "confeccao");
  await entrarComo(db, dono, orgId, gente.modelista, "modelista");
  await entrarComo(db, dono, orgId, gente.restrita, "estilista");
  await entrarComo(db, dono, orgId, gente.leitura, "leitura");
  const acesso = (u: User, papel: string, valores: boolean) =>
    as(db, dono, (q) => q.query("select public.set_member_access($1, $2, $3::public.org_role, $4)", [orgId, u.id, papel, JSON.stringify({ valores })]));
  await acesso(gente.restrita, "estilista", false);
  await acesso(gente.leitura, "leitura", true);
  const novo = async (sql: string, p: unknown[]) => as(db, dono, async (q) => (await q.query<{ id: string }>(`${sql} returning id`, p)).rows[0]!.id);
  tecido = await novo("insert into public.fabrics (org_id, name, price_cents, price_per_kg_cents) values ($1, 'Sarja', 3993, 9517)", [orgId]);
  const colecao = await novo("insert into public.collections (org_id, name, cost_ceiling_cents) values ($1, 'Verão', 1733)", [orgId]);
  comPreco = await novo(
    "insert into public.products (org_id, name, fabric_id, collection_id, sewing_cents, laundry_cents, target_price_cents, cost_ceiling_cents) values ($1, 'Saia', $2, $3, 1613, 419, 29991, 1511)",
    [orgId, tecido, colecao],
  );
  semPreco = await novo("insert into public.products (org_id, name) values ($1, 'Calça')", [orgId]);
  ziper = await novo("insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'Zíper', 1, 'un', 257)", [orgId, comPreco]);
  await novo("insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'Botão', 1, 'un', 91)", [orgId, semPreco]);
  await as(db, dono, (q) => q.query("update public.orgs set minute_cost_cents = 83 where id = $1", [orgId]));
  const ficha = { schema: 1, pattern: { baseSize: "M" }, consumption: { bySize: { M: { meters: 1.25, fabricCents: 7771 } } }, operations: { totalCentsBySize: { M: 8881 } } };
  await db.query("insert into public.tech_packs (org_id, product_id, number, data) select $1, $2, n, $3::jsonb from generate_series(1, 2) n", [orgId, comPreco, JSON.stringify(ficha)]);
  await as(db, dono, (q) => q.query("select public.set_ai_connector($1, true)", [orgId]));
  await as(db, gente.fora, (q) => q.query("select public.set_ai_connector($1, true)", [orgFora]));
  chave = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
  for (const u of Object.values(gente)) await ligarIA(db, u, CLIENTE);
}, 60_000);

describe("quem vê valores", () => {
  it("dono e modelista recebem só os valores daquele produto, e da ficha só o consumo", async () => {
    for (const u of [gente.dono, gente.modelista]) {
      expect(await porta(u, orgId, comPreco)).toEqual({
        valor: {
          fabric_id: tecido, fabric_price_cents: 3993, sewing_cents: 1613, laundry_cents: 419, target_price_cents: 29991,
          product_ceiling_cents: 1511, collection_ceiling_cents: 1733, minute_cost_cents: null,
          trims: [{ id: ziper, unit_price_cents: 257 }], last_pack: { number: 2, size: "M", meters: 1.25 },
        },
      });
    }
  });

  it("o custo-minuto só vem quando a costura não tem valor; o que falta vem null; sem produto, só confere", async () => {
    expect(await porta(gente.dono, orgId, semPreco)).toMatchObject({ valor: { fabric_id: null, fabric_price_cents: null, sewing_cents: null, minute_cost_cents: 83, last_pack: null } });
    expect(await porta(gente.dono, orgId, null)).toEqual({ valor: null });
  });
});

describe("quem não recebe nada", () => {
  it("sem Ver valores: a mesma recusa com preço, sem preço, produto que não existe ou sem produto", async () => {
    for (const p of [comPreco, semPreco, crypto.randomUUID(), null]) expect(await porta(gente.restrita, orgId, p)).toEqual({ codigo: "22023", texto: SEM_VALORES });
  });

  it("outra organização: a mesma recusa para a que existe e a que não existe, e o produto de fora não sai pela própria", async () => {
    for (const o of [orgId, crypto.randomUUID()]) expect(await porta(gente.fora, o, comPreco)).toEqual({ codigo: "22023", texto: FORA });
    const naoAchou = { codigo: "22023", texto: "Produto não encontrado." };
    expect(await porta(gente.fora, orgFora, comPreco)).toEqual(naoAchou);
    expect(await porta(gente.fora, orgFora, crypto.randomUUID())).toEqual(naoAchou);
  });

  it("Só leitura, mesmo com Ver valores", async () => {
    expect(await porta(gente.leitura, orgId, comPreco)).toEqual({ codigo: "22023", texto: FORA });
  });

  it("login comum do app, com ou sem a chave, login de IA sem a chave e visitante", async () => {
    for (const r of [await porta(gente.dono, orgId, comPreco, { ai: false }), await porta(gente.dono, orgId, comPreco, { ai: false, k: null }), await porta(gente.dono, orgId, comPreco, { k: null })])
      expect(r).toEqual({ codigo: "42501", texto: "Este acesso só vale pelo conector de IA." });
    await expect(as(db, null, (q) => q.query("select public.ai_piece_cost_inputs($1, $2)", [orgId, comPreco]))).rejects.toThrow(/permission denied/);
  });

  it("plano sem o recurso, teste vencido e conector desligado param na hora, e voltam", async () => {
    for (const [p, s] of [["modelista", "cortesia"], ["confeccao", "cancelada"]] as const) {
      await plano(orgId, p, s);
      expect(await porta(gente.dono, orgId, comPreco)).toEqual({ codigo: "22023", texto: FORA });
    }
    await plano(orgId, "confeccao");
    await as(db, gente.dono, (q) => q.query("select public.set_ai_connector($1, false)", [orgId]));
    expect(await porta(gente.dono, orgId, comPreco)).toEqual({ codigo: "22023", texto: FORA });
    await as(db, gente.dono, (q) => q.query("select public.set_ai_connector($1, true)", [orgId]));
    expect(await porta(gente.dono, orgId, comPreco)).toMatchObject({ valor: { sewing_cents: 1613 } });
  });

  it("quem só aceitou a lista antiga (versão 1) precisa autorizar de novo", async () => {
    await db.query("delete from private.ai_permission_accepts where user_id = $1", [gente.modelista.id]);
    await db.query("insert into private.ai_permission_accepts (user_id, client_id, version) values ($1, $2, 1)", [gente.modelista.id, CLIENTE]);
    expect(await porta(gente.modelista, orgId, comPreco)).toMatchObject({ codigo: "IA001" });
  });
});

it("as funções de valores do app continuam vazias para a IA, e a lista de agora fala de preços sem mudar a antiga", async () => {
  await as(db, gente.dono, async () => {
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: gente.dono.id, role: "authenticated", client_id: CLIENTE })]);
    await db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ "x-conector-chave": chave })]);
    for (const f of ["fabric_values", "trim_values", "product_values", "collection_values", "org_values", "roi_values", "subcontract_lot_values"])
      expect([f, (await db.query(`select * from public.${f}($1)`, [orgId])).rows]).toEqual([f, []]);
    await db.query("select set_config('request.headers', '', false)");
  });
  const { rows } = await db.query<{ version: number; fala: boolean }>("select version, array_to_string(can_see, ' ') ~ 'Preços e custos' as fala from private.ai_permissions order by version");
  expect(rows).toEqual([{ version: 1, fala: false }, { version: 2, fala: true }, { version: 3, fala: true }]);
});
