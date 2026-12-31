import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { handle, type Deps } from "../functions/excluir-contas/handler";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

type Status = { status: string | null; run_at: string | null; block: string | null; orgs_deleted: string[]; orgs_kept: string[] };
const pedir = (u: User, email = u.email) => as(db, u, (q) => q.query("select public.request_account_deletion($1)", [email]));
const ver = async (u: User) => (await as(db, u, (q) => q.query<{ s: Status }>("select public.my_account_deletion() as s"))).rows[0]!.s;
const vencer = (u: User) => db.query("update public.account_deletions set run_at = now() - interval '1 minute' where user_id = $1", [u.id]);
const rodar = async () => (await db.query<{ done: number; held: number; failed: number }>("select * from public.run_account_deletions()")).rows[0]!;
const n = async (sql: string, params: unknown[] = []) => Number((await db.query<{ n: number }>(`select count(*) as n from ${sql}`, params)).rows[0]!.n);
const pedido = async (u: User) => (await db.query<{ status: string; reason: string | null }>("select status, reason from public.account_deletions where user_id = $1", [u.id])).rows[0];

/** Toda coluna com chave para `target` que ainda aponta para um id apagado. */
async function sobras(target: string, id: string) {
  const { rows } = await db.query<{ t: string; c: string }>(
    `select c.conrelid::regclass::text as t, quote_ident(a.attname) as c from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = $1::regclass and array_length(c.conkey, 1) = 1`,
    [target],
  );
  expect(rows.length).toBeGreaterThan(20);
  const left: string[] = [];
  for (const r of rows) if ((await n(`${r.t} where ${r.c} = $1`, [id])) > 0) left.push(`${r.t}.${r.c}`);
  return left;
}

describe("pedido de exclusão", () => {
  it("confere o e-mail, marca para 7 dias, avisa a pessoa, não adia ao repetir e deixa desistir", async () => {
    const ana = await createUser(db, "ana@exemplo.com");
    await expect(pedir(ana, "outra@exemplo.com")).rejects.toThrow(/não é o desta conta/);
    await pedir(ana, " ANA@exemplo.com ");
    const primeiro = await ver(ana);
    expect(primeiro.status).toBe("pendente");
    const dias = (new Date(primeiro.run_at!).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThanOrEqual(7);
    expect(await n("public.notifications where audience_value = $1", [ana.id])).toBe(1);
    await db.query("update public.account_deletions set run_at = run_at - interval '2 days' where user_id = $1", [ana.id]);
    const antes = (await ver(ana)).run_at;
    await pedir(ana);
    expect((await ver(ana)).run_at).toBe(antes);
    await as(db, ana, (q) => q.query("select public.cancel_account_deletion()"));
    expect((await ver(ana)).status).toBeNull();
    await vencer(ana);
    expect(await rodar()).toEqual({ done: 0, held: 0, failed: 0 });
    expect(await n("auth.users where id = $1", [ana.id])).toBe(1);
  });

  it("antes do prazo nada acontece, e ninguém pelo app executa nem lê os pedidos", async () => {
    const bia = await createUser(db, "bia@exemplo.com");
    await pedir(bia);
    expect(await rodar()).toEqual({ done: 0, held: 0, failed: 0 });
    for (const sql of [
      "select * from public.account_deletions",
      "select * from public.storage_purges",
      "select * from public.run_account_deletions()",
      "select * from public.storage_purge_files()",
      "select public.finish_storage_purges()",
      "select private.delete_account(gen_random_uuid(), '{}')",
    ]) {
      await expect(as(db, bia, (q) => q.query(sql)), sql).rejects.toThrow(/permission denied/);
    }
    await expect(as(db, null, (q) => q.query("select public.request_account_deletion('x')"))).rejects.toThrow(/permission denied/);
    await as(db, bia, (q) => q.query("select public.cancel_account_deletion()"));
  });

  it("recusa a única dona com equipe, a assinatura viva e quem cuida da plataforma", async () => {
    const dono = await createUser(db, "dono@exemplo.com");
    const caio = await createUser(db, "caio@exemplo.com");
    const org = await novaOrg(db, dono);
    await entrarComo(db, dono, org.id, caio, "modelista");
    expect((await ver(dono)).block).toBe("equipe");
    await expect(pedir(dono)).rejects.toThrow(/única pessoa dona/);
    expect(await ver(caio)).toMatchObject({ block: null, orgs_deleted: [], orgs_kept: [org.name] });

    await db.query("delete from public.org_members where user_id = $1", [caio.id]);
    await db.query("update public.org_subscriptions set provider_status = 'active' where org_id = $1", [org.id]);
    await expect(pedir(dono)).rejects.toThrow(/assinatura ativa/);
    await db.query("update public.org_subscriptions set provider_status = 'canceled' where org_id = $1", [org.id]);
    expect(await ver(dono)).toMatchObject({ block: null, orgs_deleted: [org.name] });

    await db.query("insert into public.platform_admins (user_id, role) values ($1, 'suporte')", [caio.id]);
    await expect(pedir(caio)).rejects.toThrow(/plataforma/);
    await db.query("delete from public.platform_admins where user_id = $1", [caio.id]);
  });

  it("se algo mudou na espera, para, avisa e não apaga nada", async () => {
    const dora = await createUser(db, "dora@exemplo.com");
    const org = await novaOrg(db, dora);
    await pedir(dora);
    await db.query("update public.org_subscriptions set provider_status = 'active' where org_id = $1", [org.id]);
    await vencer(dora);
    expect(await rodar()).toEqual({ done: 0, held: 1, failed: 0 });
    expect(await pedido(dora)).toEqual({ status: "parada", reason: "assinatura" });
    expect(await n("public.orgs where id = $1", [org.id])).toBe(1);
    expect(await n("public.notifications where audience_value = $1", [dora.id])).toBe(2);
    await db.query("update public.org_subscriptions set provider_status = 'canceled' where org_id = $1", [org.id]);
    await pedir(dora);
    expect((await ver(dora)).status).toBe("pendente");
    await as(db, dora, (q) => q.query("select public.cancel_account_deletion()"));
  });
});

describe("execução", () => {
  it("organização que ficou só dela durante a espera não sai sem ela saber", async () => {
    const [ana, bel] = [await createUser(db, "duas-ana@exemplo.com"), await createUser(db, "duas-bel@exemplo.com")];
    const org = await novaOrg(db, bel, "Duas donas");
    await entrarComo(db, bel, org.id, ana, "modelista");
    await db.query("update public.org_members set role = 'owner' where org_id = $1", [org.id]);
    expect((await ver(ana)).orgs_kept).toEqual(["Duas donas"]);
    await pedir(ana);
    await db.query("delete from public.org_members where user_id = $1", [bel.id]);
    await vencer(ana);
    expect(await rodar()).toEqual({ done: 0, held: 1, failed: 0 });
    expect(await pedido(ana)).toEqual({ status: "parada", reason: "mudou" });
    expect(await n("public.orgs where id = $1", [org.id])).toBe(1);
    // Vendo o aviso novo e pedindo de novo, aí sim.
    expect((await ver(ana)).orgs_deleted).toEqual(["Duas donas"]);
    await pedir(ana);
    await vencer(ana);
    expect(await rodar()).toEqual({ done: 1, held: 0, failed: 0 });
    expect(await n("public.orgs where id = $1", [org.id])).toBe(0);
  });

  it("um pedido que falha não segura os outros nem deixa a conta pela metade", async () => {
    const eva = await createUser(db, "eva@exemplo.com");
    const flor = await createUser(db, "flor@exemplo.com");
    const org = await novaOrg(db, eva);
    await db.exec(`create table public.zz_trava (user_id uuid references auth.users (id))`);
    await db.query("insert into public.zz_trava values ($1)", [eva.id]);
    await pedir(eva);
    await pedir(flor);
    await vencer(eva);
    await vencer(flor);
    expect(await rodar()).toEqual({ done: 1, held: 0, failed: 1 });
    expect(await n("public.orgs where id = $1", [org.id])).toBe(1);
    expect(await n("public.storage_purges where folder = $1", [org.id])).toBe(0);
    expect((await pedido(eva))!.reason).toBe("erro:23503");
    await db.exec("drop table public.zz_trava");
    await vencer(eva);
    expect(await rodar()).toEqual({ done: 1, held: 0, failed: 0 });
    expect(await pedido(eva)).toEqual({ status: "feita", reason: null });
    expect(await n("public.orgs where id = $1", [org.id])).toBe(0);
  });

  it("numa confecção cheia: quem trabalhou nela sai e o trabalho fica; depois a dona leva a organização", async () => {
    const ORG = "a70b71c6-d1a0-4630-bb5a-ff5f7302fd2c";
    const DOC = JSON.stringify({ schema: 7, unit: "mm", sizes: ["P", "M", "G"], baseSize: "M", pieces: [], seams: [] });
    const dono = await createUser(db, "ponto@exemplo.com");
    const gil = await createUser(db, "gil@exemplo.com");
    await db.query("insert into public.orgs (id, name, created_by) values ($1, 'Ateliê Ponto Firme', $2)", [ORG, dono.id]);
    await db.query("insert into public.org_members (org_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'modelista')", [ORG, dono.id, gil.id]);
    await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia', trial_ends_at = null where org_id = $1", [ORG]);
    await db.query("insert into public.size_charts (org_id, name) values ($1, 'Feminino P/M/G')", [ORG]);
    await db.query("insert into public.fabrics (org_id, name) values ($1, 'Viscose'), ($1, 'Linho')", [ORG]);
    const { rows } = await db.query<{ id: string }>(
      "insert into public.patterns (org_id, name, current_version, created_by) values ($1, 'Calça', 1, $2) returning id",
      [ORG, gil.id],
    );
    await db.query("insert into public.pattern_versions (org_id, pattern_id, number, document, origin, created_by) values ($1, $2, 1, $3, 'editor', $4)", [ORG, rows[0]!.id, DOC, gil.id]);
    await db.exec(await readFile(join(import.meta.dirname, "..", "demo", "ponto-firme.sql"), "utf8"));

    const prod = (await db.query<{ id: string }>("select id from public.products where org_id = $1 and pattern_id is not null limit 1", [ORG])).rows[0]!.id;
    const fab = (await db.query<{ id: string }>("select id from public.fabrics where org_id = $1 limit 1", [ORG])).rows[0]!.id;
    await as(db, gil, async (q) => {
      await q.query("insert into public.product_colorways (org_id, product_id, name) values ($1, $2, 'Preto')", [ORG, prod]);
      await q.query("insert into public.product_trims (org_id, product_id, name, quantity, unit) values ($1, $2, 'Zíper', 1, 'un')", [ORG, prod]);
      await q.query("insert into public.comments (org_id, product_id, body) values ($1, $2, 'Barra 2 cm')", [ORG, prod]);
      await q.query("insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'ajustar')", [ORG, prod]);
    });
    // Risco e ficha: linhas que ninguém altera.
    await db.query(
      `insert into public.markers (org_id, product_id, number, pattern_id, pattern_version, fabric_id, width_mm, demand, length_mm, efficiency, layout, created_by)
       select $1, $2, 9, pattern_id, 1, $3, 1500, '{"M":1}', 10, 0.5, '{"schema":1,"placements":[{"rotation":90}]}', $4 from public.products where id = $2`,
      [ORG, prod, fab, gil.id],
    );
    await db.query(
      `insert into public.tech_packs (org_id, product_id, number, pattern_id, pattern_version, data, created_by)
       select $1, $2, 9, pattern_id, 1, '{"schema":1}', $3 from public.products where id = $2`,
      [ORG, prod, gil.id],
    );
    // Rolo, OP e baixa pelos caminhos do banco, com o autor que o gatilho põe (a pessoa logada).
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: gil.id, role: "authenticated" })]);
    const roll = (await db.query<{ id: string }>("insert into public.fabric_rolls (org_id, fabric_id, lot_code, width_mm, initial_meters, meters) values ($1, $2, 'A1', 1500, 50, 50) returning id", [ORG, fab])).rows[0]!.id;
    await db.query("update public.products set sealed_at = now(), sealed_by = $2 where id = $1", [prod, gil.id]).catch(() =>
      db.query("update public.products set sealed_at = now() where id = $1", [prod]),
    );
    const op = (await db.query<{ id: string }>(`insert into public.production_orders (org_id, product_id, quantities) values ($1, $2, '{"M": 10}') returning id`, [ORG, prod])).rows[0]!.id;
    await db.query("select set_config('request.jwt.claims', '', false)");
    expect(await n("public.fabric_rolls where id = $1 and created_by = $2", [roll, gil.id])).toBe(1);
    expect(await n("public.production_orders where id = $1 and created_by = $2", [op, gil.id])).toBe(1);

    const { rows: tabelas } = await db.query<{ t: string }>(
      "select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'org_id' and table_name not in ('org_members', 'activity_log', 'invites') order by 1",
    );
    const contar = async (): Promise<Record<string, number>> => Object.fromEntries(await Promise.all(tabelas.map(async ({ t }) => [t, await n(`public.${t} where org_id = $1`, [ORG])])));
    const antes = await contar();
    // Uma seed por pessoa: quem criou riscos, versões, tarefas e aprovações também sai.
    const equipe = (await db.query<User>("select u.id, u.email from auth.users u join public.org_members m on m.user_id = u.id where m.org_id = $1 and m.role <> 'owner'", [ORG])).rows;
    expect(equipe.length).toBeGreaterThan(3);
    for (const u of equipe) {
      await pedir(u);
      await vencer(u);
    }
    expect(await rodar()).toEqual({ done: equipe.length, held: 0, failed: 0 });
    for (const u of equipe) expect(await sobras("auth.users", u.id), u.email).toEqual([]);
    expect(await contar()).toEqual(antes);

    // Os arquivos da organização e a foto da dona, e um de outra organização, que fica.
    const outra = crypto.randomUUID();
    await db.query("insert into storage.objects (bucket_id, name) values ('produtos', $1), ('provas', $2), ('avatars', $3), ('produtos', $4)", [
      `${ORG}/${prod}/a.webp`,
      `${ORG}/${prod}/1/b.jpg`,
      `${dono.id}/c.webp`,
      `${outra}/${prod}/d.webp`,
    ]);
    await as(db, dono, (q) => q.query("select public.accept_legal('2026-12-31')"));
    await as(db, dono, (q) => q.query("select public.log_access('203.0.113.7')"));
    await pedir(dono);
    await vencer(dono);
    expect(await rodar()).toEqual({ done: 1, held: 0, failed: 0 });
    expect(await sobras("auth.users", dono.id)).toEqual([]);
    expect(await sobras("public.orgs", ORG)).toEqual([]);
    // O que a política diz que fica: o controle do teste grátis, o aceite e o registro de acesso.
    expect(Object.entries(await contar()).filter(([, v]) => v > 0)).toEqual([["trial_grants", 1]]);
    expect(await n("public.legal_acceptances where user_id = $1 and email = $2", [dono.id, dono.email])).toBe(1);
    expect(await n("public.access_log where user_id = $1", [dono.id])).toBe(1);

    const arquivos = (await db.query<{ bucket: string; name: string }>("select * from public.storage_purge_files()")).rows;
    expect(arquivos.map((a) => a.bucket).sort()).toEqual(["avatars", "produtos", "provas"]);
    const antesDeApagar = (await db.query<{ f: number }>("select public.finish_storage_purges() as f")).rows[0]!.f;
    expect(antesDeApagar).toBe(3);
    for (const a of arquivos) await db.query("delete from storage.objects where bucket_id = $1 and name = $2", [a.bucket, a.name]);
    expect((await db.query<{ f: number }>("select public.finish_storage_purges() as f")).rows[0]!.f).toBe(0);
    expect(await n("storage.objects where name like $1", [`${outra}/%`])).toBe(1);
  }, 60_000);

  it("versão, risco e ficha continuam sem alteração: só o autor pode sair", async () => {
    const lia = await createUser(db, "lia@exemplo.com");
    const org = await novaOrg(db, lia);
    const { rows } = await db.query<{ id: string }>("insert into public.patterns (org_id, name, current_version) values ($1, 'Saia', 1) returning id", [org.id]);
    const doc = JSON.stringify({ schema: 7, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] });
    await db.query("insert into public.pattern_versions (org_id, pattern_id, number, document, origin, created_by) values ($1, $2, 1, $3, 'editor', $4)", [org.id, rows[0]!.id, doc, lia.id]);
    await expect(db.query("update public.pattern_versions set message = 'x', created_by = null where pattern_id = $1", [rows[0]!.id])).rejects.toThrow(/não podem ser alteradas/);
    await expect(db.query("update public.pattern_versions set message = 'x' where pattern_id = $1", [rows[0]!.id])).rejects.toThrow(/não podem ser alteradas/);
    await as(db, lia, (q) => q.query("update public.pattern_versions set created_by = null where pattern_id = $1", [rows[0]!.id])).catch(() => undefined);
    expect(await n("public.pattern_versions where pattern_id = $1 and created_by = $2", [rows[0]!.id, lia.id])).toBe(1);
  });
});

describe("Edge Function excluir-contas", () => {
  const req = (auth = "Bearer segredo", method = "POST") => new Request("https://x.co/f", { method, headers: { authorization: auth } });
  const deps = <T extends Partial<Deps>>(files: { bucket: string; name: string }[], over: T = {} as T) => {
    const left = [...files];
    let accounts = 1;
    return {
      dispatchSecret: "segredo",
      run: vi.fn(async () => ({ done: accounts-- > 0 ? 1 : 0, held: 0, failed: 0 })),
      files: vi.fn(async (limit: number) => left.slice(0, limit)),
      remove: vi.fn(async (bucket: string, names: string[]) => {
        for (const name of names) left.splice(left.findIndex((f) => f.bucket === bucket && f.name === name), 1);
        return names.length;
      }),
      finish: vi.fn(async () => (left.length ? 1 : 0)),
      ...over,
    };
  };

  it("recusa quem não tem o segredo, sem tocar em nada", async () => {
    const d = deps([]);
    expect((await handle(req("Bearer errado"), d)).status).toBe(401);
    expect((await handle(req("Bearer segredo", "GET"), d)).status).toBe(405);
    expect((await handle(req("Bearer "), { ...d, dispatchSecret: "" })).status).toBe(401);
    expect(d.run).not.toHaveBeenCalled();
  });

  it("apaga em lotes, por bucket, até acabar", async () => {
    const files = Array.from({ length: 750 }, (_, i) => ({ bucket: i % 2 ? "produtos" : "provas", name: `o/${i}` }));
    const d = deps(files);
    expect(await (await handle(req(), d)).json()).toEqual({ done: 1, held: 0, failed: 0, arquivos: 750, pastasFaltando: 0 });
    expect(Math.max(...d.remove.mock.calls.map((c) => c[1].length))).toBe(100);
  });

  it("Storage que não responde: para e deixa para a próxima", async () => {
    const d = deps([{ bucket: "produtos", name: "o/1" }], { remove: vi.fn(async () => 0) });
    expect(await (await handle(req(), d)).json()).toMatchObject({ arquivos: 0, pastasFaltando: 1 });
    expect(d.remove).toHaveBeenCalledTimes(1);
    expect((await handle(req(), deps([], { run: async () => Promise.reject(new Error("x")) }))).status).toBe(500);
  });
});
