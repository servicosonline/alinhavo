import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";

let db: PGlite;
let ana: User;
let bia: User;

beforeAll(async () => {
  db = await createDb();
  ana = await createUser(db, "ana@termos.com");
  bia = await createUser(db, "bia@termos.com");
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const aceitar = (u: User | null, version: string) => as(db, u, (q) => q.query("select public.accept_legal($1)", [version]));
const aceites = (u: User) =>
  as(db, u, async (q) => (await q.query<{ version: string; accepted_at: Date }>("select version, accepted_at from public.legal_acceptances order by version")).rows);

describe("aceite dos termos", () => {
  it("guarda uma linha por versão, e aceitar de novo mantém a primeira data", async () => {
    await aceitar(ana, "2027-01-10");
    await aceitar(ana, "2027-03-01");
    await db.query("update public.legal_acceptances set accepted_at = '2027-01-10T12:00:00Z' where version = '2027-01-10'");
    await aceitar(ana, "2027-01-10");
    const rows = await aceites(ana);
    expect(rows.map((r) => r.version)).toEqual(["2027-01-10", "2027-03-01"]);
    expect(rows[0]!.accepted_at.toISOString()).toBe("2027-01-10T12:00:00.000Z");
  });

  it("cada um lê só os seus; ninguém grava direto, sem conta ou com versão fora do formato", async () => {
    expect(await aceites(bia)).toEqual([]);
    for (const sql of [
      `insert into public.legal_acceptances (user_id, email, version) values ('${ana.id}', 'x', '2027-05-01')`,
      "update public.legal_acceptances set accepted_at = now()",
      "delete from public.legal_acceptances",
    ]) {
      await expect(as(db, ana, (q) => q.query(sql))).rejects.toThrow(/permission denied/);
    }
    await expect(aceitar(null, "2027-01-10")).rejects.toThrow();
    await expect(aceitar(bia, "qualquer")).rejects.toThrow(/check constraint/);
  });
});
