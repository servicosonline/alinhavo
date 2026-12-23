/** Conector de IA (Fase 19, etapa A): ligado pelo dono, plano, limite de uso e registro de cada pedido. */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg, type Org } from "./helpers";

const CLIENTE = "22222222-2222-4222-8222-222222222222";

let db: PGlite;
let dono: User;
let modelista: User;
let leitura: User;
let outro: User;
let org: Org;
let chave: string;

async function abrir(user: User, orgId = org.id, tool = "atrasos", k: string | null = chave) {
  return as(db, user, async () => {
    const set = (nome: string, valor: string) => db.query("select set_config($1, $2, false)", [nome, valor]);
    await set("request.jwt.claims", JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", client_id: CLIENTE }));
    await set("request.headers", JSON.stringify(k ? { "x-conector-chave": k } : {}));
    try {
      await db.query("select public.ai_tool_start($1, $2)", [orgId, tool]);
    } finally {
      await set("request.headers", "");
    }
  });
}
const ligar = (user: User, on: boolean, orgId = org.id) => as(db, user, (q) => q.query("select public.set_ai_connector($1, $2)", [orgId, on]));
const chamadas = async (user: User) => (await db.query("select tool, org_id, client_id from public.ai_connector_calls where user_id = $1", [user.id])).rows;

beforeAll(async () => {
  db = await createDb();
  [dono, modelista, leitura, outro] = [
    await createUser(db, "dono@c.com"), await createUser(db, "modelista@c.com"), await createUser(db, "leitura@c.com"), await createUser(db, "outro@c.com"),
  ];
  org = await novaOrg(db, dono);
  await entrarComo(db, dono, org.id, modelista, "modelista");
  await entrarComo(db, dono, org.id, leitura, "leitura");
  chave = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
  for (const u of [dono, modelista, leitura, outro]) await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [u.id, CLIENTE]);
}, 60_000);

describe("ligar o conector", () => {
  it("nasce desligado, e só o dono liga", async () => {
    await expect(abrir(dono)).rejects.toThrow(/desligado nesta organização/);
    await expect(ligar(modelista, true)).rejects.toThrow(/Só o dono/);
    await expect(ligar(outro, true)).rejects.toThrow(/Só o dono/);
    await expect(as(db, dono, (q) => q.query("update public.orgs set ai_connector_enabled = true where id = $1", [org.id]))).rejects.toThrow(/permission denied/);
    await ligar(dono, true);
    await ligar(dono, true);
    await abrir(dono);
    const { rows } = await db.query("select action from public.activity_log where org_id = $1 and action like 'conector%'", [org.id]);
    expect(rows).toEqual([{ action: "conector_ligado" }]);
  });

  it("sem o plano Confecção não liga nem responde", async () => {
    const plano = (p: string) => db.query("update public.org_subscriptions set plan_id = $2 where org_id = $1", [org.id, p]);
    await plano("modelista");
    await expect(ligar(dono, true)).rejects.toThrow(/plano Confecção/);
    await expect(abrir(dono)).rejects.toThrow(/plano Confecção/);
    await ligar(dono, false);
    await plano("confeccao");
    await ligar(dono, true);
  });
});

describe("cada pedido", () => {
  it("registra a pessoa, a IA e a ferramenta", async () => {
    await abrir(modelista, org.id, "situacao_da_op");
    expect(await chamadas(modelista)).toEqual([{ tool: "situacao_da_op", org_id: org.id, client_id: CLIENTE }]);
  });

  it("recusa Só leitura, quem é de fora, o login do app e o pedido sem a chave", async () => {
    await expect(abrir(leitura)).rejects.toThrow(/Só leitura/);
    await expect(abrir(outro)).rejects.toThrow(/não encontrada/);
    await expect(abrir(dono, org.id, "atrasos", null)).rejects.toThrow(/só vale pelo conector/);
    await expect(as(db, dono, (q) => q.query("select public.ai_tool_start($1, 'atrasos')", [org.id]))).rejects.toThrow(/só vale pelo conector/);
    expect(await chamadas(leitura)).toEqual([]);
  });

  it("para no limite por minuto e no do dia, por pessoa", async () => {
    await db.query("delete from public.ai_connector_calls");
    for (let i = 0; i < 30; i++) await abrir(modelista);
    await expect(abrir(modelista)).rejects.toThrow(/em um minuto/);
    await abrir(dono);
    await db.query("update public.ai_connector_calls set created_at = now() - interval '2 minutes' where user_id = $1", [modelista.id]);
    await abrir(modelista);
    await db.query(
      `insert into public.ai_connector_calls (org_id, user_id, client_id, tool, created_at)
       select $1, $2, 'x', 'atrasos', now() - interval '2 hours' from generate_series(1, 469)`,
      [org.id, modelista.id],
    );
    await expect(abrir(modelista)).rejects.toThrow(/24 horas/);
    expect((await chamadas(modelista)).length).toBe(500);
  });

  it("dono vê o uso; a equipe não, e ninguém apaga nem escreve", async () => {
    const ver = (u: User) => as(db, u, async (q) => (await q.query("select 1 from public.ai_connector_calls limit 1")).rows.length);
    expect(await ver(dono)).toBe(1);
    expect(await ver(modelista)).toBe(0);
    expect(await ver(outro)).toBe(0);
    await expect(as(db, dono, (q) => q.query("delete from public.ai_connector_calls"))).rejects.toThrow(/permission denied/);
  });
});
