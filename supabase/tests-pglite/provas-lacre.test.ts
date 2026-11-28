import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

type Cenario = { orgId: string; productId: string; dono: User; estilista: User; leitura: User; fora: User };

let seq = 0;
async function cenario(): Promise<Cenario> {
  const n = ++seq;
  const dono = await createUser(db, `dono-pl${n}@f.com`);
  const estilista = await createUser(db, `estilista-pl${n}@f.com`);
  const leitura = await createUser(db, `leitura-pl${n}@f.com`);
  const fora = await createUser(db, `fora-pl${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const productId = await as(db, dono, async (q) =>
    (await q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, 'Vestido') returning id", [orgId])).rows[0]!.id,
  );
  return { orgId, productId, dono, estilista, leitura, fora };
}

const prova = (u: User, c: Cenario, number: number, result: string) =>
  as(db, u, (q) =>
    q.query(
      "insert into public.product_fittings (org_id, product_id, number, size, grain_note, result) values ($1, $2, $3, 'M', 'fio ok', $4)",
      [c.orgId, c.productId, number, result],
    ),
  );

const lacrar = (u: User, productId: string) =>
  as(db, u, async (q) => (await q.query<{ r: number }>("select public.seal_product($1::uuid) as r", [productId])).rows[0]!.r);

const destravar = (u: User, productId: string, reason: string | null) =>
  as(db, u, async (q) => (await q.query<{ r: number }>("select public.unseal_product($1::uuid, $2) as r", [productId, reason])).rows[0]!.r);

describe("diário de provas", () => {
  it("quem edita produtos registra; leitura não grava; quem é de fora não vê", async () => {
    const c = await cenario();
    await prova(c.estilista, c, 1, "ajustar");
    await expect(prova(c.leitura, c, 2, "ajustar")).rejects.toThrow(/row-level security|permission denied/);
    const contar = (u: User) =>
      as(db, u, async (q) => (await q.query("select 1 from public.product_fittings where product_id = $1", [c.productId])).rows.length);
    expect(await contar(c.leitura)).toBe(1);
    expect(await contar(c.fora)).toBe(0);
  });

  it("no máximo 3 rodadas, sem repetir número, e resultado da lista fechada", async () => {
    const c = await cenario();
    await prova(c.dono, c, 1, "ajustar");
    await expect(prova(c.dono, c, 1, "ajustar")).rejects.toThrow(/duplicate|unique/);
    await expect(prova(c.dono, c, 4, "aprovada")).rejects.toThrow(/check/);
    await expect(prova(c.dono, c, 2, "talvez")).rejects.toThrow(/check/);
  });
});

describe("lacre da piloto", () => {
  it("só lacra com a última prova aprovada; leitura e quem é de fora não lacram", async () => {
    const c = await cenario();
    await expect(lacrar(c.estilista, c.productId)).rejects.toThrow(/última prova aprovada/);
    await prova(c.estilista, c, 1, "ajustar");
    await expect(lacrar(c.estilista, c.productId)).rejects.toThrow(/última prova aprovada/);
    await prova(c.estilista, c, 2, "aprovada");
    await expect(lacrar(c.leitura, c.productId)).rejects.toThrow(/Sem permissão/);
    await expect(lacrar(c.fora, c.productId)).rejects.toThrow(/Sem permissão/);
    expect(await lacrar(c.estilista, c.productId)).toBe(1);
    await expect(lacrar(c.estilista, c.productId)).rejects.toThrow(/já está lacrada/);
  });

  it("produto lacrado trava a ficha e os aviamentos, mas não nome nem status", async () => {
    const c = await cenario();
    await prova(c.dono, c, 1, "aprovada");
    await lacrar(c.dono, c.productId);
    const upd = (sql: string) => as(db, c.estilista, (q) => q.query(sql, [c.productId]));
    await expect(upd("update public.products set technical_description = 'nova' where id = $1")).rejects.toThrow(/lacrada/);
    await expect(upd("update public.products set sewing_cents = 500 where id = $1")).rejects.toThrow(/lacrada/);
    await expect(
      as(db, c.estilista, (q) =>
        q.query("insert into public.product_trims (org_id, product_id, name, quantity, unit) values ($1, $2, 'Botão', 4, 'un')", [c.orgId, c.productId]),
      ),
    ).rejects.toThrow(/lacrada/);
    await upd("update public.products set name = 'Vestido longo', status = 'aprovado' where id = $1");
  });
  it("destravar exige motivo, grava nova revisão e libera a ficha", async () => {
    const c = await cenario();
    await prova(c.dono, c, 1, "aprovada");
    await lacrar(c.estilista, c.productId);
    await expect(destravar(c.estilista, c.productId, null)).rejects.toThrow(/motivo/);
    await expect(destravar(c.estilista, c.productId, "  ")).rejects.toThrow(/motivo/);
    await expect(destravar(c.leitura, c.productId, "trocar o zíper")).rejects.toThrow(/Sem permissão/);
    expect(await destravar(c.estilista, c.productId, "trocar o zíper")).toBe(2);
    await expect(destravar(c.estilista, c.productId, "de novo")).rejects.toThrow(/não está lacrada/);
    await as(db, c.estilista, (q) => q.query("update public.products set technical_description = 'zíper invisível' where id = $1", [c.productId]));
    const hist = await as(db, c.leitura, async (q) =>
      (
        await q.query<{ revision: number; action: string; reason: string | null }>(
          "select revision, action, reason from public.product_seals where product_id = $1 order by revision",
          [c.productId],
        )
      ).rows,
    );
    expect(hist).toEqual([
      { revision: 1, action: "lacre", reason: null },
      { revision: 2, action: "destrave", reason: "trocar o zíper" },
    ]);
  });

  it("histórico do lacre não aceita escrita direta nem alteração", async () => {
    const c = await cenario();
    await prova(c.dono, c, 1, "aprovada");
    await lacrar(c.dono, c.productId);
    await expect(
      as(db, c.dono, (q) =>
        q.query("insert into public.product_seals (org_id, product_id, revision, action) values ($1, $2, 9, 'lacre')", [c.orgId, c.productId]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, c.dono, (q) => q.query("update public.product_seals set action = 'destrave' where product_id = $1", [c.productId])),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query("update public.product_seals set revision = 5 where product_id = $1", [c.productId])).rejects.toThrow(
      /não podem ser alteradas/,
    );
  });

  it("registra prova, lacre e destrave na atividade", async () => {
    const c = await cenario();
    await prova(c.estilista, c, 1, "aprovada");
    await lacrar(c.estilista, c.productId);
    await destravar(c.estilista, c.productId, "ajuste de barra");
    const acoes = await as(db, c.dono, async (q) =>
      (
        await q.query<{ action: string }>(
          "select action from public.activity_log where entity_id = $1 and action in ('prova_registrada', 'piloto_lacrada', 'piloto_destravada') order by id",
          [c.productId],
        )
      ).rows.map((r) => r.action),
    );
    expect(acoes).toEqual(["prova_registrada", "piloto_lacrada", "piloto_destravada"]);
  });
});
describe("fotos das provas", () => {
  const enviar = (u: User | null, name: string) =>
    as(db, u, (q) => q.query("insert into storage.objects (bucket_id, name, metadata) values ('provas', $1, '{}')", [name]));
  const ver = (u: User, name: string) =>
    as(db, u, async (q) => (await q.query("select 1 from storage.objects where bucket_id = 'provas' and name = $1", [name])).rows.length);

  it("bucket privado de imagem, até 300 KB", async () => {
    const { rows } = await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'provas'");
    expect(rows[0]).toEqual({ public: false, file_size_limit: 307200, allowed_mime_types: ["image/webp", "image/jpeg", "image/png"] });
  });

  it("quem edita envia na pasta da rodada; leitura lê mas não envia; quem é de fora não vê", async () => {
    const c = await cenario();
    const nome = `${c.orgId}/${c.productId}/1/frente.webp`;
    await enviar(c.estilista, nome);
    expect(await ver(c.leitura, nome)).toBe(1);
    expect(await ver(c.fora, nome)).toBe(0);
    for (const u of [c.leitura, c.fora, null]) {
      await expect(enviar(u, `${c.orgId}/${c.productId}/1/b.webp`)).rejects.toThrow(/row-level security|permission denied/);
    }
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/4/x.webp`)).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/1/x.gif`)).rejects.toThrow(/row-level security/);
  });
});