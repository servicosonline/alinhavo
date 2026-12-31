import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";

let db: PGlite;
let ana: User;

beforeAll(async () => {
  db = await createDb();
  ana = await createUser(db, "ana@acesso.com");
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const entrar = (u: User | null, ip: string) => as(db, u, (q) => q.query("select public.log_access($1)", [ip]));
const linhas = async () => (await db.query<{ user_id: string; ip: string }>("select user_id, host(ip) as ip from public.access_log order by id")).rows;

describe("registro de acesso", () => {
  it("guarda conta e IP, uma vez por hora; IP novo entra ao lado", async () => {
    await entrar(ana, "203.0.113.7");
    await entrar(ana, "203.0.113.7");
    await entrar(ana, "2001:db8::1");
    expect(await linhas()).toEqual([
      { user_id: ana.id, ip: "203.0.113.7" },
      { user_id: ana.id, ip: "2001:db8::1" },
    ]);
  });

  it("depois de uma hora registra de novo, e apaga o que passou de 6 meses", async () => {
    await db.query("update public.access_log set accessed_at = now() - interval '2 hours' where host(ip) = '203.0.113.7'");
    await db.query("update public.access_log set accessed_at = now() - interval '7 months' where host(ip) = '2001:db8::1'");
    await entrar(ana, "203.0.113.7");
    expect((await linhas()).map((l) => l.ip)).toEqual(["203.0.113.7", "203.0.113.7"]);
  });

  it("segura no limite por hora", async () => {
    for (let i = 1; i <= 40; i++) await entrar(ana, `198.51.100.${i}`);
    expect((await db.query("select 1 from public.access_log where accessed_at > now() - interval '1 hour'")).rows).toHaveLength(30);
  });

  it("ninguém lê nem mexe pelo app, e sem conta não registra", async () => {
    for (const sql of ["select * from public.access_log", "delete from public.access_log"]) {
      await expect(as(db, ana, (q) => q.query(sql))).rejects.toThrow(/permission denied/);
    }
    await expect(entrar(null, "203.0.113.7")).rejects.toThrow();
  });

  it("a prova do aceite e o registro continuam depois que a conta é excluída", async () => {
    await as(db, ana, (q) => q.query("select public.accept_legal('2027-01-10')"));
    await db.query("delete from auth.users where id = $1", [ana.id]);
    expect((await db.query<{ email: string }>("select email from public.legal_acceptances")).rows).toEqual([{ email: "ana@acesso.com" }]);
    expect((await linhas()).length).toBeGreaterThan(0);
  });
});
