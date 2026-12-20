import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createUser } from "./db";
import { novaOrg } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const padrao = async (table: string, column: string) =>
  (
    await db.query<{ d: string }>("select column_default as d from information_schema.columns where table_name = $1 and column_name = $2", [
      table,
      column,
    ])
  ).rows[0]!.d;

describe("dia de Brasília na facção (Fase 13.15)", () => {
  it("a remessa e o pagamento começam no dia de Brasília, não no de UTC", async () => {
    expect(await padrao("product_subcontract_lots", "sent_on")).toContain("America/Sao_Paulo");
    expect(await padrao("contractor_payments", "paid_on")).toContain("America/Sao_Paulo");
  });

  it("a migração acerta só as remessas gravadas à noite com o dia de UTC", async () => {
    const dono = await createUser(db, "dono-dia@f.com");
    const { id: orgId } = await novaOrg(db, dono);
    const productId = (
      await db.query<{ id: string }>("insert into public.products (org_id, name, status) values ($1, 'Calça', 'aprovado') returning id", [orgId])
    ).rows[0]!.id;
    const remessa = (number: number, dia: string, criada: string) =>
      db.query(
        "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, sent_on, sent_quantities, created_at) values ($1, $2, $3, 'Facção Ana', $4, '{\"M\": 10}', $5)",
        [orgId, productId, number, dia, criada],
      );
    await remessa(1, "2026-12-19", "2026-12-19T01:30:00Z"); // 22h30 de 18/12 em Brasília
    await remessa(2, "2026-12-18", "2026-12-18T15:00:00Z");
    await remessa(3, "2026-12-10", "2026-12-19T01:30:00Z"); // dia que não é o do registro: fica
    const sql = await readFile(join(import.meta.dirname, "..", "migrations", "20261220130000_dia_de_brasilia_na_faccao.sql"), "utf8");
    await db.exec(sql.slice(sql.indexOf("update public.product_subcontract_lots")));
    const dias = await db.query<{ dia: string }>(
      "select sent_on::text as dia from public.product_subcontract_lots where product_id = $1 order by number",
      [productId],
    );
    expect(dias.rows.map((r) => r.dia)).toEqual(["2026-12-18", "2026-12-18", "2026-12-10"]);
  });
});
