import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { aceitar, contar, convidar, novaOrg } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const ver = (token: string, u: User | null = null) => as(db, u, async (q) => (await q.query("select * from public.public_invite($1)", [token])).rows);
const vazio = { org_name: null, email: null, role: null, has_account: null, access: null };

describe("a tela do convite, sem login", () => {
  it("diz a organização, o papel, o e-mail e se a pessoa já tem conta", async () => {
    const dono = await createUser(db, "dono@convite.com");
    const org = await novaOrg(db, dono, "Ateliê Linha");
    const novo = await convidar(db, dono, org.id, "nova@convite.com", "estilista");
    const aberto = { state: "aberto", org_name: "Ateliê Linha", email: "nova@convite.com", role: "estilista", access: {} };
    expect(await ver(novo.token)).toEqual([{ ...aberto, has_account: false }]);
    const nova = await createUser(db, "nova@convite.com");
    expect(await ver(novo.token)).toEqual([{ ...aberto, has_account: true }]);

    await aceitar(db, nova, novo.token);
    expect(await ver(novo.token, nova)).toEqual([{ state: "usado", ...vazio }]);
  });

  it("vencido só diz que venceu; token errado não diz nada", async () => {
    const dono = await createUser(db, "dono2@convite.com");
    const org = await novaOrg(db, dono);
    const { token } = await convidar(db, dono, org.id, "tarde@convite.com", "leitura");
    await db.query("update public.invites set expires_at = now() - interval '1 minute' where token = $1", [token]);
    expect(await ver(token)).toEqual([{ state: "vencido", ...vazio }]);
    expect(await ver("11111111-1111-4111-8111-111111111111")).toEqual([]);
  });

  it("sem o token, quem não entrou continua sem ler convites", async () => {
    const dono = await createUser(db, "dono3@convite.com");
    await convidar(db, dono, (await novaOrg(db, dono)).id, "outra@convite.com", "leitura");
    expect(await contar(db, null, "select token from public.invites")).toBe(0);
  });
});
