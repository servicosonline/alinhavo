/** A porta das remessas para a IA (20270102130000_conector_remessas_da_faccao.sql): só pelo conector, só a organização da pessoa, sem contato nem valor. */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, ligarIA, novaOrg } from "./helpers";

const CLIENTE = "22222222-2222-4222-8222-222222222222";
const FORA = "O conector de IA não está disponível para você nesta organização.";
/** O que nunca pode sair: cada campo proibido recebe um texto ou número só dele. */
const CPF = "52998224725";
const PROIBIDOS = ["47999990001", CPF, "OBS-FACCAO", "OBS-COSTURA", "OBS-RETORNO", "OBS-CHEGOU", "OBS-INFORMOU", "OBS-PAGAMENTO", "7313", "88881", "37.5"];

let db: PGlite;
let chave: string;
let orgId: string;
let orgFora: string;
let maria: string;
let token: string;
const gente = {} as Record<"dono" | "estilista" | "leitura" | "fora", User>;

type Porta = { contractors: { id: string; name: string; active: boolean }[]; lots: Record<string, unknown>[] };
type Resposta = { valor: Porta } | { codigo: string; texto: string };
async function comoIA<T>(user: User, fn: () => Promise<T>, { ai = true, k = chave as string | null } = {}): Promise<T> {
  return as(db, user, async () => {
    const set = (nome: string, valor: string) => db.query("select set_config($1, $2, false)", [nome, valor]);
    if (ai) await set("request.jwt.claims", JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", client_id: CLIENTE }));
    await set("request.headers", JSON.stringify(k ? { "x-conector-chave": k } : {}));
    try {
      return await fn();
    } finally {
      await set("request.headers", "");
    }
  });
}
const porta = (user: User, org: string, opcoes?: { ai?: boolean; k?: string | null }): Promise<Resposta> =>
  comoIA(
    user,
    () =>
      db.query<{ v: Porta }>("select public.ai_contractor_lots($1) as v", [org]).then(
        (r) => ({ valor: r.rows[0]!.v }),
        (e: { code: string; message: string }) => ({ codigo: e.code, texto: e.message }),
      ),
    opcoes,
  );
const plano = (org: string, id: string, status = "cortesia") => db.query("update public.org_subscriptions set plan_id = $2, status = $3 where org_id = $1", [org, id, status]);
const novo = async (user: User, sql: string, p: unknown[]) => as(db, user, async (q) => (await q.query<{ id: string }>(`${sql} returning id`, p)).rows[0]!.id);

beforeAll(async () => {
  db = await createDb();
  for (const nome of ["dono", "estilista", "leitura", "fora"] as const) gente[nome] = await createUser(db, `${nome}@rem.com`);
  const { dono, fora } = gente;
  orgId = (await novaOrg(db, dono)).id;
  orgFora = (await novaOrg(db, fora, "Outra")).id;
  for (const o of [orgId, orgFora]) await plano(o, "confeccao");
  await entrarComo(db, dono, orgId, gente.estilista, "estilista");
  await entrarComo(db, dono, orgId, gente.leitura, "leitura");
  // Sem "Ver valores" nem "Produção e facções": a tela de Facções mostra as remessas mesmo assim.
  await as(db, dono, (q) => q.query("select public.set_member_access($1, $2, 'estilista', '{\"valores\": false, \"producao\": false}')", [orgId, gente.estilista.id]));

  maria = await novo(dono, "insert into public.contractors (org_id, name, contact, document, second_quality_pct, notes) values ($1, 'Maria', '47999990001', $2, 37.5, 'OBS-FACCAO')", [orgId, CPF]);
  const parada = await novo(dono, "insert into public.contractors (org_id, name) values ($1, 'Parada')", [orgId]);
  await as(db, dono, (q) => q.query("update public.contractors set active = false where id = $1", [parada]));
  const produto = await novo(dono, "insert into public.products (org_id, name, reference) values ($1, 'Calça', 'C9')", [orgId]);
  const remessa = (n: number, extra = "") =>
    novo(
      dono,
      `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, colorway_name, sent_on, due_on, rate_cents, sent_quantities, seam_notes, return_notes ${extra && ", status"})
       values ($1, $2, $3, $4, 'x', 'Preto', '2026-12-01', '2026-12-10', 7313, '{"P": 10, "M": 20}', 'OBS-COSTURA', 'OBS-RETORNO' ${extra})`,
      [orgId, produto, n, maria],
    );
  const aberta = await remessa(1);
  await remessa(2, ", 'concluido'");
  await remessa(3, ", 'cancelado'");
  token = (await as(db, dono, (q) => q.query<{ token: string }>("select token from public.create_contractor_link($1)", [maria]))).rows[0]!.token;
  await as(db, null, (q) => q.query("select public.contractor_confirm_receipt($1, $2, '{\"M\": 19}', 'OBS-CHEGOU')", [token, aberta]));
  await as(db, null, (q) => q.query("select public.contractor_report_return($1, $2, 8, 1, 1, 'OBS-INFORMOU')", [token, aberta]));
  await novo(dono, "insert into public.contractor_payments (org_id, contractor_id, lot_id, amount_cents, paid_on, note) values ($1, $2, $3, 88881, '2026-12-20', 'OBS-PAGAMENTO')", [orgId, maria, aberta]);
  const deFora = await novo(fora, "insert into public.contractors (org_id, name) values ($1, 'Vizinha')", [orgFora]);
  const produtoFora = await novo(fora, "insert into public.products (org_id, name) values ($1, 'Blusa')", [orgFora]);
  await novo(fora, "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, sent_quantities) values ($1, $2, 1, $3, 'x', '{\"U\": 5}')", [orgFora, produtoFora, deFora]);

  await as(db, dono, (q) => q.query("select public.set_ai_connector($1, true)", [orgId]));
  await as(db, fora, (q) => q.query("select public.set_ai_connector($1, true)", [orgFora]));
  chave = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
  for (const u of Object.values(gente)) await ligarIA(db, u, CLIENTE);
}, 60_000);

describe("o que sai", () => {
  it("as facções e só as remessas abertas, com exatamente estes campos, para todo papel que vê a tela", async () => {
    for (const u of [gente.dono, gente.estilista]) {
      const r = await porta(u, orgId);
      if (!("valor" in r)) throw new Error(JSON.stringify(r));
      expect(Object.keys(r.valor).sort()).toEqual(["contractors", "lots"]);
      expect(r.valor.contractors).toEqual([{ id: maria, name: "Maria", active: true }, { id: expect.any(String), name: "Parada", active: false }]);
      expect(r.valor.lots).toEqual([
        {
          contractor_id: maria, number: 1, product_name: "Calça", product_reference: "C9", order_number: null, colorway_name: "Preto", status: "enviado",
          sent_on: "2026-12-01", due_on: "2026-12-10", sent_quantities: { P: 10, M: 20 }, received_quantities: { P: 10, M: 19 },
          returned_first_qty: 0, returned_second_qty: 0, lost_qty: 0, returned_by_size: null,
          declared_first_qty: 8, declared_second_qty: 1, declared_lost_qty: 1, declared_by_size: null, declared_at: expect.any(String), return_checked_at: null,
        },
      ]);
    }
  });

  it("nenhum campo proibido: contato, documento, observações, link, valor, % da 2ª e pagamento", async () => {
    // Os textos estão mesmo no banco, senão o teste não provaria nada.
    const banco = JSON.stringify((await db.query("select (select jsonb_agg(c) from public.contractors c) a, (select jsonb_agg(l) from public.product_subcontract_lots l) b, (select jsonb_agg(p) from public.contractor_payments p) c, (select jsonb_agg(k) from public.contractor_links k) d")).rows);
    const saida = JSON.stringify(await porta(gente.dono, orgId));
    for (const p of [...PROIBIDOS, token]) {
      expect(banco, p).toContain(p);
      expect(saida, p).not.toContain(p);
    }
  });

  it("outra organização nunca aparece, e a recusa é a mesma para a que existe e a que não existe", async () => {
    const r = await porta(gente.fora, orgFora);
    expect(r).toMatchObject({ valor: { contractors: [{ name: "Vizinha" }], lots: [{ product_name: "Blusa" }] } });
    expect(JSON.stringify(r)).not.toContain("Maria");
    for (const o of [orgId, crypto.randomUUID()]) expect(await porta(gente.fora, o)).toEqual({ codigo: "22023", texto: FORA });
    expect(await porta(gente.dono, orgFora)).toEqual({ codigo: "22023", texto: FORA });
  });
});

describe("quem não recebe nada", () => {
  it("Só leitura", async () => {
    expect(await porta(gente.leitura, orgId)).toEqual({ codigo: "22023", texto: FORA });
  });

  it("login comum do app, com ou sem a chave, login de IA sem a chave e visitante", async () => {
    for (const o of [{ ai: false }, { ai: false, k: null }, { k: null }, { k: "alvc_errada" }])
      expect(await porta(gente.dono, orgId, o)).toEqual({ codigo: "42501", texto: "Este acesso só vale pelo conector de IA." });
    await expect(as(db, null, (q) => q.query("select public.ai_contractor_lots($1)", [orgId]))).rejects.toThrow(/permission denied/);
  });

  it("plano sem o recurso, teste ou assinatura vencida e conector desligado param na hora, e voltam", async () => {
    for (const [p, s] of [["modelista", "cortesia"], ["confeccao", "cancelada"], ["confeccao", "vencida"]] as const) {
      await plano(orgId, p, s);
      expect(await porta(gente.dono, orgId), `${p} ${s}`).toEqual({ codigo: "22023", texto: FORA });
    }
    await plano(orgId, "confeccao");
    const ligar = (on: boolean) => as(db, gente.dono, (q) => q.query("select public.set_ai_connector($1, $2)", [orgId, on]));
    await ligar(false);
    expect(await porta(gente.dono, orgId)).toEqual({ codigo: "22023", texto: FORA });
    await ligar(true);
    expect(await porta(gente.dono, orgId)).toMatchObject({ valor: { lots: [{ number: 1 }] } });
  });

  it("quem aceitou a lista sem as facções (versões 1 e 2) precisa autorizar de novo", async () => {
    await db.query("delete from private.ai_permission_accepts where user_id = $1", [gente.estilista.id]);
    await db.query("insert into private.ai_permission_accepts (user_id, client_id, version) values ($1, $2, 1), ($1, $2, 2)", [gente.estilista.id, CLIENTE]);
    expect(await porta(gente.estilista, orgId)).toMatchObject({ codigo: "IA001" });
  });
});

it("as tabelas de facção continuam fechadas para a IA, e as funções de contato e valor também", async () => {
  const ler = (sql: string) => db.query(sql, sql.includes("$1") ? [orgId] : []).then((r) => r.rows.length, (e: { code: string }) => e.code);
  const consultas = [
    "select id from public.contractors", "select id from public.product_subcontract_lots", "select id from public.contractor_payments", "select id from public.contractor_links",
    "select * from public.subcontract_lot_values($1)", "select * from public.contractor_details($1)",
  ];
  const doApp = await as(db, gente.dono, () => Promise.all(consultas.map(ler)));
  for (const [i, n] of doApp.entries()) expect(n, consultas[i]).toBeGreaterThan(0);
  const daIA = await comoIA(gente.dono, () => Promise.all(consultas.map(ler)));
  for (const [i, n] of daIA.entries()) expect([0, "42501"], consultas[i]).toContain(n);
});

it("a lista da permissão fala das facções só na versão 3, e as antigas não mudaram", async () => {
  const { rows } = await db.query<{ version: number; ve: boolean; nao: boolean }>(
    "select version, array_to_string(can_see, ' ') ~ 'nome das facções' as ve, array_to_string(cannot, ' ') ~ 'Enviar mensagens.*pagamentos a elas' as nao from private.ai_permissions order by version",
  );
  expect(rows).toEqual([{ version: 1, ve: false, nao: false }, { version: 2, ve: false, nao: false }, { version: 3, ve: true, nao: true }]);
});
