import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { contar, entrarComo, novaOrg } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

let seq = 0;
async function cenario() {
  const dono = await createUser(db, `ass${++seq}@w.com`);
  return { dono, orgId: (await novaOrg(db, dono)).id };
}

const NOTA = {
  p_country: "BR",
  p_legal_name: "Ateliê Linha Reta LTDA",
  p_document: "11222333000181",
  p_postal_code: "89010000",
  p_street: "Rua XV de Novembro",
  p_number: "100",
  p_complement: "" as string | null,
  p_district: "Centro",
  p_city: "Blumenau",
  p_state: "SC",
};
const salvar = (u: User | null, orgId: string, over: Record<string, string | null> = {}) => {
  const args = Object.entries({ p_org_id: orgId, ...NOTA, ...over });
  return as(db, u, (q) => q.query(`select public.save_billing_details(${args.map(([k], i) => `${k} => $${i + 1}`).join(", ")})`, args.map(([, v]) => v)));
};
const comeca = (u: User | null, orgId: string, real = true) =>
  as(db, u, async (q) => (await q.query<{ customer_id: string | null; session_id: string | null }>("select * from public.begin_checkout($1, $2)", [orgId, real])).rows[0]);
const troca = (u: User, orgId: string, id: string) =>
  as(db, u, async (q) => (await q.query<{ r: string | null }>("select public.swap_checkout($1, $2) as r", [orgId, id])).rows[0]!.r);

describe("dados da nota", () => {
  it("o dono salva e corrige; CPF e CNPJ com letras também valem", async () => {
    const { dono, orgId } = await cenario();
    await salvar(dono, orgId);
    await salvar(dono, orgId, { p_legal_name: "Ana Lima", p_document: "52998224725", p_complement: "Sala 2" });
    const { rows } = await as(db, dono, (q) => q.query("select legal_name, document_type, document, complement from public.org_billing_details"));
    expect(rows).toEqual([{ legal_name: "Ana Lima", document_type: "cpf", document: "52998224725", complement: "Sala 2" }]);
    await salvar(dono, orgId, { p_document: "12ABC34501DE35" });
    const { rows: letras } = await as(db, dono, (q) => q.query("select document_type, document from public.org_billing_details"));
    expect(letras).toEqual([{ document_type: "cnpj", document: "12ABC34501DE35" }]);
  });

  it("outro país não entra", async () => {
    const { dono, orgId } = await cenario();
    for (const p_country of ["PT", "FR", "ZZ", "br", "", null]) {
      await expect(salvar(dono, orgId, { p_country })).rejects.toThrow(/só no Brasil/);
    }
    expect(await contar(db, dono, "select 1 from public.org_billing_details")).toBe(0);
  });

  it("dado faltando ou documento errado: recusa", async () => {
    const { dono, orgId } = await cenario();
    const ruins: Record<string, string | null>[] = [
      { p_document: "11222333000180" },
      { p_document: "" },
      { p_document: null },
      { p_legal_name: "  " },
      { p_postal_code: "890" },
      { p_street: null },
      { p_number: "" },
      { p_district: "" },
      { p_city: "" },
      { p_state: "XX" },
    ];
    for (const r of ruins) await expect(salvar(dono, orgId, r), JSON.stringify(r)).rejects.toThrow(/incompletos ou o documento/);
  });

  it("só o dono lê e salva; nem admin, nem quem é de fora, nem visitante", async () => {
    const { dono, orgId } = await cenario();
    const admin = await createUser(db, `adm${++seq}@w.com`);
    await entrarComo(db, dono, orgId, admin, "admin");
    const fora = (await cenario()).dono;
    await salvar(dono, orgId);
    for (const u of [admin, fora]) {
      expect(await contar(db, u, "select 1 from public.org_billing_details")).toBe(0);
      await expect(salvar(u, orgId)).rejects.toThrow(/Só o dono/);
      await expect(comeca(u, orgId)).rejects.toThrow(/Só o dono/);
      await expect(troca(u, orgId, "cs_test_x")).rejects.toThrow(/Só o dono/);
    }
    await expect(salvar(null, orgId)).rejects.toThrow(/permission denied/);
    await expect(as(db, dono, (q) => q.query("update public.org_billing_details set country = 'PT'"))).rejects.toThrow(/permission denied/);
  });
});

describe("antes de abrir o pagamento", () => {
  it("sem os dados da nota ninguém passa; com eles, sim", async () => {
    const { dono, orgId } = await cenario();
    await expect(comeca(dono, orgId)).rejects.toThrow(/dados da nota/);
    await salvar(dono, orgId);
    expect(await comeca(dono, orgId)).toEqual({ customer_id: null, session_id: null });
  });

  it("país que deixou de estar aberto não passa", async () => {
    const { dono, orgId } = await cenario();
    await salvar(dono, orgId);
    await db.query("update public.org_billing_details set country = 'PT' where org_id = $1", [orgId]);
    await expect(comeca(dono, orgId)).rejects.toThrow(/dados da nota/);
  });

  it("cortesia e plano ativo não pagam de novo", async () => {
    const { dono, orgId } = await cenario();
    await salvar(dono, orgId);
    await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [orgId]);
    await expect(comeca(dono, orgId)).rejects.toThrow(/cortesia/);
    await db.query("update public.org_subscriptions set status = 'ativa' where org_id = $1", [orgId]);
    await expect(comeca(dono, orgId)).rejects.toThrow(/já tem uma assinatura/);
  });

  it("assinatura de teste não impede a real, e o cliente de um modo não vai para o outro", async () => {
    const { dono, orgId } = await cenario();
    await salvar(dono, orgId);
    const grava = (estado: string, status: string) =>
      db.query(
        `update public.org_subscriptions set status = $2, provider = 'stripe', provider_customer_id = 'cus_t', provider_subscription_id = 'sub_t' || $1,
           provider_status = $3, provider_livemode = false, provider_observed_at = now() where org_id = $1`,
        [orgId, estado, status],
      );
    await grava("ativa", "active");
    await expect(comeca(dono, orgId, false)).rejects.toThrow(/já tem uma assinatura/);
    expect(await comeca(dono, orgId, true)).toMatchObject({ customer_id: null });
    await grava("cancelada", "unpaid");
    await expect(comeca(dono, orgId, false)).rejects.toThrow(/já tem uma assinatura/);
    await grava("cancelada", "canceled");
    expect(await comeca(dono, orgId, false)).toMatchObject({ customer_id: "cus_t" });
  });

  it("uma página de pagamento por vez: a troca devolve a anterior, e o plano ativo limpa", async () => {
    const { dono, orgId } = await cenario();
    await salvar(dono, orgId);
    expect(await troca(dono, orgId, "cs_test_a")).toBeNull();
    expect(await troca(dono, orgId, "cs_test_b")).toBe("cs_test_a");
    expect(await comeca(dono, orgId)).toMatchObject({ session_id: "cs_test_b" });
    await expect(troca(dono, orgId, "../v1/customers")).rejects.toThrow();
    await db.query(
      `update public.org_subscriptions set status = 'ativa', provider = 'stripe', provider_customer_id = 'cus_1', provider_subscription_id = 'sub_limpa',
         provider_status = 'active', provider_livemode = true, provider_observed_at = now() where org_id = $1`,
      [orgId],
    );
    expect((await db.query("select 1 from public.org_checkouts where org_id = $1", [orgId])).rows).toHaveLength(0);
  });
});
