import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TeamRole } from "../../apps/web/src/lib/invite-price";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Leitura dos dados da facção pelas funções (migração 20261231160000_dados_da_faccao.sql).

const RECUSA = /permission denied/;
const PELA_FUNCAO: Record<string, string[]> = {
  contractors: ["contact", "document", "notes"],
  product_subcontract_lots: ["contractor_contact", "rate_cents"],
};

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const rows = <T = Record<string, unknown>>(u: User | null, sql: string, p: unknown[] = []) => as(db, u, async (q) => (await q.query<T>(sql, p)).rows);

let seq = 0;
const pessoa = (nome: string) => createUser(db, `${nome}${++seq}@dados-faccao.com`);

async function cenario() {
  const dono = await pessoa("dono");
  const { id: orgId } = await novaOrg(db, dono);
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const entra = async (nome: string, papel: TeamRole, acessos?: Record<string, boolean>) => {
    const u = await pessoa(nome);
    await entrarComo(db, dono, orgId, u, papel);
    if (acessos) await rows(dono, "select public.set_member_access($1, $2, $3::public.org_role, $4::jsonb)", [orgId, u.id, papel, JSON.stringify(acessos)]);
    return u;
  };
  const equipe = {
    dono,
    admin: await entra("admin", "admin"),
    modelista: await entra("modelista", "modelista"),
    estilista: await entra("estilista", "estilista"),
  };
  const semProducao = {
    "modelista sem Produção": await entra("msem", "modelista", { producao: false }),
    "estilista sem Produção": await entra("esem", "estilista", { producao: false }),
    "Só leitura": await entra("leitura", "leitura"),
    "Só leitura com Ver valores": await entra("leituracom", "leitura", { valores: true }),
  };
  const fora = await pessoa("fora");
  await novaOrg(db, fora, "Outra");
  const productId = (await rows<{ id: string }>(dono, "insert into public.products (org_id, name) values ($1, 'Saia') returning id", [orgId]))[0]!.id;
  return { orgId, productId, equipe, semProducao, fora };
}
type Ctx = Awaited<ReturnType<typeof cenario>>;

/** Cadastra a facção e uma remessa dela, como o app faz (só o id volta). */
async function cadastrar(c: Ctx, por: User, n: number) {
  const contractorId = (
    await rows<{ id: string }>(
      por,
      "insert into public.contractors (org_id, name, contact, document, notes) values ($1, $2, '47 99999-0000', '52998224725', 'liga antes') returning id",
      [c.orgId, `Facção ${n}`],
    )
  )[0]!.id;
  const lotId = (
    await rows<{ id: string }>(
      por,
      `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, contractor_contact, rate_cents, sent_quantities)
       values ($1, $2, $3, $4, 'x', '47 1111-0000', 850, '{"M": 10}') returning id`,
      [c.orgId, c.productId, n, contractorId],
    )
  )[0]!.id;
  return { contractorId, lotId };
}
const detalhes = (u: User | null, orgId: string, id: string) => rows(u, "select * from public.contractor_details($1, $2)", [orgId, [id]]);
const contatos = (u: User | null, orgId: string) => rows(u, "select id, contractor_contact from public.subcontract_lot_contacts($1)", [orgId]);

describe("dados da facção pelas funções", () => {
  it("nas duas tabelas, só estas colunas saem pelas funções, e o visitante não lê nenhuma", async () => {
    for (const [tabela, esperado] of Object.entries(PELA_FUNCAO)) {
      const colunas = (
        await db.query<{ c: string; app: boolean; visitante: boolean; servico: boolean }>(
          `select attname c, has_column_privilege('authenticated', attrelid, attnum, 'select') app,
             has_column_privilege('anon', attrelid, attnum, 'select') visitante,
             has_column_privilege('service_role', attrelid, attnum, 'select') servico
           from pg_attribute where attrelid = ('public.' || $1)::regclass and attnum > 0 and not attisdropped`,
          [tabela],
        )
      ).rows;
      expect(colunas.filter((x) => !x.app).map((x) => x.c).sort()).toEqual([...esperado].sort());
      expect(colunas.filter((x) => x.visitante)).toEqual([]);
      expect(colunas.every((x) => x.servico)).toBe(true);
    }
  });

  it("a consulta direta não traz os dados, nem para o dono, e o resto continua saindo", async () => {
    const c = await cenario();
    const { contractorId, lotId } = await cadastrar(c, c.equipe.dono, 1);
    const pessoas: (User | null)[] = [c.equipe.dono, c.equipe.estilista, ...Object.values(c.semProducao), c.fora, null];
    for (const [tabela, colunas] of Object.entries(PELA_FUNCAO)) {
      const t = `public.${tabela}`;
      const consultas = [
        `select * from ${t}`,
        `select t from ${t} t`,
        `select to_jsonb(t) from ${t} t`,
        ...colunas.flatMap((x) => [
          `select ${x} from ${t}`,
          `select id from ${t} where ${x} is not null`,
          `select id from ${t} order by ${x}`,
          `select max(${x}) from ${t}`,
          `update ${t} set ${x} = null returning ${x}`,
          `update ${t} set ${x} = null where ${x} is not null`,
        ]),
      ];
      for (const u of pessoas) for (const sql of consultas) await expect(rows(u, sql), sql).rejects.toThrow(RECUSA);
    }
    await expect(rows(c.equipe.dono, "select l.id, f.contact from public.product_subcontract_lots l join public.contractors f on f.id = l.contractor_id")).rejects.toThrow(RECUSA);

    for (const u of [...Object.values(c.equipe), ...Object.values(c.semProducao)]) {
      expect(await rows(u, "select id, name, active from public.contractors where org_id = $1", [c.orgId])).toEqual([{ id: contractorId, name: "Facção 1", active: true }]);
      expect(
        await rows(u, "select l.id, l.contractor_name, l.sent_quantities, f.name from public.product_subcontract_lots l join public.contractors f on f.id = l.contractor_id where l.org_id = $1", [c.orgId]),
      ).toEqual([{ id: lotId, contractor_name: "Facção 1", sent_quantities: { M: 10 }, name: "Facção 1" }]);
    }
    expect(await rows(c.fora, "select id from public.contractors")).toEqual([]);
  }, 30_000);

  it("quem tem Produção cadastra, edita e lê pelas funções", async () => {
    const c = await cenario();
    let n = 0;
    for (const [nome, u] of Object.entries(c.equipe)) {
      const { contractorId, lotId } = await cadastrar(c, u, ++n);
      expect([nome, await detalhes(u, c.orgId, contractorId)]).toEqual([nome, [{ id: contractorId, contact: "47 99999-0000", document: "52998224725", notes: "liga antes" }]]);
      // O contato do cadastro continua valendo na remessa.
      expect(await contatos(u, c.orgId)).toContainEqual({ id: lotId, contractor_contact: "47 99999-0000" });

      const mudou = await rows(
        u,
        "update public.contractors set name = $3, contact = '47 2222-0000', document = '11222333000181', notes = null, second_quality_pct = 50, active = false where id = $1 and org_id = $2 returning id",
        [contractorId, c.orgId, `Ateliê ${n}`],
      );
      expect(mudou).toEqual([{ id: contractorId }]);
      expect(await detalhes(u, c.orgId, contractorId)).toEqual([{ id: contractorId, contact: "47 2222-0000", document: "11222333000181", notes: null }]);
      await rows(u, "update public.product_subcontract_lots set contractor_contact = '47 3333-0000', returned_first_qty = 10, status = 'concluido' where id = $1", [lotId]);
      expect(await contatos(u, c.orgId)).toContainEqual({ id: lotId, contractor_contact: "47 3333-0000" });
    }
    // Remessa só com o nome: a facção nova nasce com o contato informado.
    const lote = (
      await rows<{ contractor_id: string }>(
        c.equipe.dono,
        `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, contractor_contact, sent_quantities)
         values ($1, $2, 99, 'Facção nova', '47 4444-0000', '{"M": 5}') returning contractor_id`,
        [c.orgId, c.productId],
      )
    )[0]!;
    expect(await detalhes(c.equipe.dono, c.orgId, lote.contractor_id)).toEqual([{ id: lote.contractor_id, contact: "47 4444-0000", document: null, notes: null }]);
    expect(await rows(c.equipe.dono, "delete from public.product_subcontract_lots where contractor_id = $1 returning number", [lote.contractor_id])).toEqual([{ number: 99 }]);
  }, 30_000);

  it("quem não tem Produção não recebe os dados pelas funções nem grava", async () => {
    const c = await cenario();
    const { contractorId } = await cadastrar(c, c.equipe.dono, 1);
    for (const [nome, u] of [...Object.entries(c.semProducao), ["de outra organização", c.fora] as const]) {
      expect([nome, await detalhes(u, c.orgId, contractorId), await contatos(u, c.orgId)]).toEqual([nome, [], []]);
      expect(await rows(u, "update public.contractors set contact = 'x' where id = $1 returning id", [contractorId])).toEqual([]);
    }
    await expect(detalhes(null, c.orgId, contractorId)).rejects.toThrow(RECUSA);
    await expect(contatos(null, c.orgId)).rejects.toThrow(RECUSA);
    expect(await detalhes(c.equipe.dono, c.orgId, contractorId)).toMatchObject([{ contact: "47 99999-0000" }]);
  }, 30_000);

  it("o link da facção continua igual para o visitante", async () => {
    const c = await cenario();
    const { contractorId, lotId } = await cadastrar(c, c.equipe.dono, 1);
    const { token } = (await rows<{ token: string }>(c.equipe.dono, "select token from public.create_contractor_link($1)", [contractorId]))[0]!;
    await rows(null, "select public.contractor_confirm_receipt($1, $2, '{\"M\": 10}')", [token, lotId]);
    const { r } = (await rows<{ r: { contractor_name: string; lots: Record<string, unknown>[] } }>(null, "select public.public_contractor($1) r", [token]))[0]!;
    expect(r.contractor_name).toBe("Facção 1");
    expect(r.lots).toMatchObject([{ id: lotId, rate_cents: 850, received_quantities: { M: 10 } }]);
    for (const dado of ["47 99999-0000", "52998224725", "liga antes"]) expect(JSON.stringify(r)).not.toContain(dado);
  });
});
