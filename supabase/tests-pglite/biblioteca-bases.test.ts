import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Fase 12.13: molde marcado como base ("Começar de" ao criar outro molde).

let db: PGlite;
let dono: User;
let modelista: User;
let estilista: User;
let fora: User;
let orgId: string;
let patternId: string;

beforeAll(async () => {
  db = await createDb();
  dono = await createUser(db, "dono-base@e.com");
  modelista = await createUser(db, "modelista-base@e.com");
  estilista = await createUser(db, "estilista-base@e.com");
  fora = await createUser(db, "fora-base@e.com");
  orgId = (await novaOrg(db, dono)).id;
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, estilista, "estilista");
  patternId = await as(db, dono, async (q) =>
    (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça base') returning id", [orgId])).rows[0]!.id,
  );
}, 60_000);

afterAll(async () => {
  await db?.close();
});

/** Marca ou desmarca; devolve quantas linhas a RLS deixou mudar. */
const marcar = (u: User | null, base: boolean) =>
  as(db, u, async (q) => (await q.query("update public.patterns set is_base = $2 where id = $1 returning id", [patternId, base])).rows.length);
const bases = (u: User) =>
  as(db, u, async (q) => (await q.query("select id from public.patterns where org_id = $1 and is_base", [orgId])).rows.length);

describe("biblioteca de bases (12.13)", () => {
  it("molde nasce sem ser base; a modelista marca e desmarca, e todo membro vê", async () => {
    expect(await bases(dono)).toBe(0);
    expect(await marcar(modelista, true)).toBe(1);
    expect(await bases(estilista)).toBe(1);
    expect(await marcar(modelista, false)).toBe(1);
    expect(await bases(dono)).toBe(0);
  });

  it("estilista, gente de fora e quem não entrou não marcam", async () => {
    expect(await marcar(estilista, true)).toBe(0);
    expect(await marcar(fora, true)).toBe(0);
    await expect(marcar(null, true)).rejects.toThrow(/permission denied/);
    expect(await bases(dono)).toBe(0);
    await marcar(dono, true);
    expect(await bases(fora)).toBe(0);
    await marcar(dono, false);
  });

  it("marcar e desmarcar vão para o registro de atividade; repetir não conta", async () => {
    const log = () =>
      as(db, dono, async (q) =>
        (
          await q.query<{ action: string; meta: { nome: string } }>(
            "select action, meta from public.activity_log where org_id = $1 and action like 'molde_base%' order by created_at, id",
            [orgId],
          )
        ).rows,
      );
    const antes = (await log()).length;
    await marcar(dono, true);
    await marcar(dono, true);
    await marcar(dono, false);
    const novas = (await log()).slice(antes);
    expect(novas).toHaveLength(2);
    expect(novas.map((l) => l.action).sort()).toEqual(["molde_base", "molde_base_desfeita"]);
    expect(novas[0]!.meta.nome).toBe("Calça base");
  });

  it("no plano Grátis não marca, mas desmarca a que já era base", async () => {
    await marcar(dono, true);
    await db.query("update public.org_subscriptions set trial_ends_at = now() - interval '1 day' where org_id = $1", [orgId]);
    expect(await marcar(dono, false)).toBe(1);
    await expect(marcar(dono, true)).rejects.toThrow(/plano Grátis/);
  });
});
