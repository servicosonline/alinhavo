import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { contar, entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 13.4: sem a piloto lacrada, ir para Produção e criar OP pedem o motivo, por qualquer porta.

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let seq = 0;
async function cenario() {
  const n = ++seq;
  const [dono, estilista, leitura, fora] = await Promise.all(["dono", "est", "lei", "fora"].map((p) => createUser(db, `${p}-tp${n}@f.com`)));
  const { id: orgId } = await novaOrg(db, dono!);
  await entrarComo(db, dono!, orgId, estilista!, "estilista");
  await entrarComo(db, dono!, orgId, leitura!, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const productId = await as(db, dono!, async (q) =>
    (await q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, 'Blusa') returning id", [orgId])).rows[0]!.id,
  );
  return { orgId, productId, dono: dono!, estilista: estilista!, leitura: leitura!, fora: fora! };
}
type Cenario = Awaited<ReturnType<typeof cenario>>;

const mudar = (u: User, c: Cenario, status: string, motivo: string | null = null) =>
  as(db, u, (q) => q.query("select public.set_product_status($1, $2, $3)", [c.productId, status, motivo]));
const criarOp = (u: User, c: Cenario, motivo: string | null = null) =>
  as(db, u, async (q) =>
    (
      await q.query<{ id: string; number: number; notes: string | null }>(
        "select * from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 10}', p_notes => 'loja', p_reason => $3)",
        [c.orgId, c.productId, motivo],
      )
    ).rows[0]!,
  );
const statusDe = async (c: Cenario) => (await db.query<{ status: string }>("select status from public.products where id = $1", [c.productId])).rows[0]!.status;
const excecoes = async (c: Cenario) =>
  (
    await as(db, c.leitura, (q) =>
      q.query<{ kind: string; order_id: string | null; reason: string; details: unknown; created_by: string }>(
        "select kind, order_id, reason, details, created_by from public.process_overrides where product_id = $1 order by created_at, kind",
        [c.productId],
      ),
    )
  ).rows;
const direto = (c: Cenario, sql: string, params: unknown[] = [c.productId]) => as(db, c.dono, (q) => q.query(sql, params));

describe("ir para Produção", () => {
  it("sem motivo é recusado e nada muda; com motivo passa e guarda quem, quando e o que faltava", async () => {
    const c = await cenario();
    for (const motivo of [null, "", "  ab ", "x".repeat(501)]) await expect(mudar(c.estilista, c, "producao", motivo)).rejects.toThrow(/informe o motivo/);
    expect(await statusDe(c)).toBe("ideia");
    expect(await excecoes(c)).toEqual([]);
    await mudar(c.estilista, c, "producao", "  prazo da loja  ");
    expect(await statusDe(c)).toBe("producao");
    expect(await excecoes(c)).toEqual([
      {
        kind: "producao_sem_piloto",
        order_id: null,
        reason: "prazo da loja",
        details: { falta: ["piloto", "cor", "risco", "op"] },
        created_by: c.estilista.id,
      },
    ]);
  });

  it("o update e o insert diretos também param: a tela não é a única porta", async () => {
    const c = await cenario();
    await expect(direto(c, "update public.products set status = 'producao' where id = $1")).rejects.toThrow(/piloto não está lacrada/);
    await expect(direto(c, "insert into public.products (org_id, name, status) values ($1, 'Atalho', 'producao')", [c.orgId])).rejects.toThrow(
      /piloto não está lacrada/,
    );
    // Um motivo já usado não sobra para a próxima mudança.
    await mudar(c.dono, c, "producao", "prazo da loja");
    await mudar(c.dono, c, "aprovado");
    await expect(direto(c, "update public.products set status = 'producao' where id = $1")).rejects.toThrow(/piloto não está lacrada/);
    await expect(mudar(c.dono, c, "producao")).rejects.toThrow(/informe o motivo/);
  });

  it("os outros estágios não pedem nada, e com a piloto lacrada o motivo nem é gravado", async () => {
    const c = await cenario();
    for (const s of ["modelagem", "prova", "aprovado"]) await mudar(c.estilista, c, s);
    await lacrarPiloto(db, c.productId);
    await mudar(c.estilista, c, "producao", "sobrou no campo");
    expect(await statusDe(c)).toBe("producao");
    expect(await excecoes(c)).toEqual([]);
  });

  it("comprado pronto fica isento; em produção, não vira próprio sem a piloto", async () => {
    const c = await cenario();
    await direto(c, "update public.products set sourcing_mode = 'private_label' where id = $1");
    await mudar(c.dono, c, "producao");
    await criarOp(c.dono, c);
    expect(await excecoes(c)).toEqual([]);
    await expect(direto(c, "update public.products set sourcing_mode = 'propria' where id = $1")).rejects.toThrow(/passar a produção própria/);
    await mudar(c.dono, c, "aprovado");
    await direto(c, "update public.products set sourcing_mode = 'propria' where id = $1");
  });

  it("o que já estava em produção não muda, e gravação sem pessoa logada passa", async () => {
    const c = await cenario();
    await db.query("update public.products set status = 'producao' where id = $1", [c.productId]);
    await direto(c, "update public.products set status = 'producao', name = 'Blusa nova' where id = $1");
    await mudar(c.dono, c, "producao");
    expect(await excecoes(c)).toEqual([]);
  });

  it("leitura e gente de fora não mudam o status, nem com motivo", async () => {
    const c = await cenario();
    for (const u of [c.leitura, c.fora]) await expect(mudar(u, c, "producao", "quero assim")).rejects.toThrow(/Sem permissão/);
    expect(await statusDe(c)).toBe("ideia");
  });
});

describe("criar OP", () => {
  it("sem motivo é recusada; com motivo, a exceção aponta para a OP e fica depois que ela é apagada", async () => {
    const c = await cenario();
    await expect(criarOp(c.estilista, c)).rejects.toThrow(/para criar a OP mesmo assim/);
    await expect(
      direto(c, "insert into public.production_orders (org_id, product_id, quantities) values ($1, $2, '{\"M\": 1}')", [c.orgId, c.productId]),
    ).rejects.toThrow(/piloto não está lacrada/);
    expect(await contar(db, c.dono, "select 1 from public.production_orders where product_id = $1", [c.productId])).toBe(0);
    expect(await statusDe(c)).toBe("ideia");
    const op = await criarOp(c.estilista, c, "cliente aceitou sem piloto");
    expect(op).toMatchObject({ number: 1, notes: "loja" });
    // O mesmo motivo vale para a OP e para o produto ir para Produção (Fase 14.7): uma linha para cada ação.
    expect(await statusDe(c)).toBe("producao");
    const linha = { kind: "op_sem_piloto", reason: "cliente aceitou sem piloto", details: { numero: 1, falta: ["piloto", "cor", "risco"] }, created_by: c.estilista.id };
    const status = { kind: "producao_sem_piloto", order_id: null, reason: "cliente aceitou sem piloto", details: { falta: ["piloto", "cor", "risco"] }, created_by: c.estilista.id };
    expect(await excecoes(c)).toEqual([{ ...linha, order_id: op.id }, status]);
    await direto(c, "delete from public.production_orders where id = $1", [op.id]);
    expect(await excecoes(c)).toEqual([{ ...linha, order_id: null }, status]);
  });

  it("cada OP pede o seu motivo; com a piloto lacrada, nenhuma", async () => {
    const c = await cenario();
    await criarOp(c.dono, c, "primeiro lote");
    await expect(criarOp(c.dono, c)).rejects.toThrow(/informe o motivo/);
    await lacrarPiloto(db, c.productId);
    expect((await criarOp(c.dono, c)).number).toBe(2);
    expect((await excecoes(c)).map((e) => e.kind)).toEqual(["op_sem_piloto", "producao_sem_piloto"]);
  });

  it("a OP recusada não muda o status, e o produto que já está em Produção não gera outra exceção", async () => {
    const c = await cenario();
    await mudar(c.dono, c, "aprovado");
    await expect(criarOp(c.dono, c)).rejects.toThrow(/informe o motivo/);
    expect(await statusDe(c)).toBe("aprovado");
    await mudar(c.dono, c, "producao", "prazo da loja");
    await criarOp(c.dono, c, "segundo lote");
    expect(await statusDe(c)).toBe("producao");
    expect((await excecoes(c)).map((e) => e.kind)).toEqual(["producao_sem_piloto", "op_sem_piloto"]);
  });

  it("o motivo não passa por cima do papel nem do plano", async () => {
    const c = await cenario();
    for (const u of [c.leitura, c.fora]) await expect(criarOp(u, c, "quero assim")).rejects.toThrow(/row-level security/);
    await db.query("update public.org_subscriptions set plan_id = 'modelista', status = 'ativa' where org_id = $1", [c.orgId]);
    await expect(criarOp(c.dono, c, "quero assim")).rejects.toThrow(/row-level security/);
    expect(await excecoes(c)).toEqual([]);
    expect(await statusDe(c)).toBe("ideia");
  });
});

it("vai para a atividade com o número da OP e sem o motivo", async () => {
  const c = await cenario();
  // A OP já leva o produto para Produção (Fase 14.7); mudar de novo para Produção não registra outra.
  await criarOp(c.dono, c, "prazo da loja");
  await mudar(c.dono, c, "producao");
  const { rows } = await db.query<{ meta: unknown }>("select meta from public.activity_log where action = 'excecao_registrada' and org_id = $1 order by id", [c.orgId]);
  expect(rows.map((r) => r.meta)).toEqual([{ tipo: "op_sem_piloto", numero: 1 }, { tipo: "producao_sem_piloto" }]);
});
