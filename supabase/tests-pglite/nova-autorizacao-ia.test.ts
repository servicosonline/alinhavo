/**
 * Nova autorização da IA: a permissão dada com uma lista antiga não lê nada, por caminho nenhum, mesmo com o token
 * no prazo. Aceitar a lista de agora volta a valer, só para aquela pessoa e aquele aplicativo.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { aceitarIA, entrarComo, ligarIA, novaOrg, type Org } from "./helpers";

const CLAUDE = "11111111-1111-4111-8111-111111111111";
const OUTRA_IA = "33333333-3333-4333-8333-333333333333";

let db: PGlite;
let dono: User;
let modelista: User;
let org: Org;
let chave: string;

/** O token da IA, com a chave do conector: o mesmo token durante o teste inteiro. */
async function comoIA<T>(user: User, clientId: string, fn: () => Promise<T>, k: string = chave): Promise<T> {
  return as(db, user, async () => {
    const set = (nome: string, valor: string) => db.query("select set_config($1, $2, false)", [nome, valor]);
    await set("request.jwt.claims", JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", client_id: clientId }));
    await set("request.headers", JSON.stringify({ "x-conector-chave": k }));
    await set("request.path", "/products");
    await set("request.method", "GET");
    try {
      return await fn();
    } finally {
      for (const nome of ["request.headers", "request.path", "request.method"]) await set(nome, "");
    }
  });
}
const codigo = (p: Promise<unknown>) => p.then(() => "passou", (e: { code?: string }) => e.code);
const ler = async () => (await db.query("select 1 from public.products")).rows.length;
/** Os três caminhos de um pedido da IA: a leitura da tabela, a conferência da API e o começo da ferramenta. */
const caminhos = async (user: User, clientId = CLAUDE) => [
  await codigo(comoIA(user, clientId, ler)),
  await codigo(comoIA(user, clientId, () => db.query("select public.check_api_request()"))),
  await codigo(comoIA(user, clientId, () => db.query("select public.ai_tool_start($1, 'atrasos')", [org.id]))),
];
const VELHA = ["IA001", "IA001", "IA001"];
const VALE = ["passou", "passou", "passou"];
const antigas = async (user: User) => as(db, user, async (q) => (await q.query<{ client_id: string }>("select client_id from public.my_outdated_ai_apps() where live")).rows.map((r) => r.client_id));
/** O que uma migração futura faz quando a lista aumenta. */
const novaLista = () =>
  db.query("insert into private.ai_permissions (version, can_see, cannot) select max(version) + 1, array['Lista maior'], array['Gravar'] from private.ai_permissions");

beforeAll(async () => {
  db = await createDb();
  [dono, modelista] = [await createUser(db, "dono@aut.com"), await createUser(db, "modelista@aut.com")];
  org = await novaOrg(db, dono);
  await entrarComo(db, dono, org.id, modelista, "modelista");
  await as(db, dono, (q) => q.query("insert into public.products (org_id, name) values ($1, 'Saia')", [org.id]));
  await as(db, dono, (q) => q.query("select public.set_ai_connector($1, true)", [org.id]));
  chave = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
  // Como estava antes desta migração: a permissão do Supabase, sem aceite nenhum.
  for (const u of [dono, modelista]) await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [u.id, CLAUDE]);
}, 60_000);

describe("permissão de antes da lista de agora", () => {
  it("não lê, não passa na API nem começa uma consulta; o mesmo token volta depois do aceite, só daquela pessoa", async () => {
    expect(await caminhos(dono)).toEqual(VELHA);
    expect(await antigas(dono)).toEqual([CLAUDE]);
    await aceitarIA(db, dono, CLAUDE);
    expect(await caminhos(dono)).toEqual(VALE);
    expect(await comoIA(dono, CLAUDE, ler)).toBe(1);
    expect(await antigas(dono)).toEqual([]);
    expect(await caminhos(modelista)).toEqual(VELHA);
    await aceitarIA(db, modelista, CLAUDE);
  });

  it("o aceite de uma IA não vale para outra, e o aceite sem a permissão do Supabase não abre nada", async () => {
    await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [dono.id, OUTRA_IA]);
    expect(await caminhos(dono, OUTRA_IA)).toEqual(VELHA);
    expect(await caminhos(dono)).toEqual(VALE);
    await aceitarIA(db, dono, OUTRA_IA);
    await db.query("update auth.oauth_consents set revoked_at = now() where client_id = $1", [OUTRA_IA]);
    expect(await comoIA(dono, OUTRA_IA, ler)).toBe(0);
    expect(await codigo(comoIA(dono, OUTRA_IA, () => db.query("select public.check_api_request()")))).toBe("42501");
  });

  it("sem a chave do conector a recusa é a de sempre, sem dizer nada da permissão", async () => {
    await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [modelista.id, OUTRA_IA]);
    expect(await comoIA(modelista, OUTRA_IA, ler, "alvc_errada")).toBe(0);
    expect(await codigo(comoIA(modelista, OUTRA_IA, () => db.query("select public.check_api_request()"), "alvc_errada"))).toBe("42501");
  });
});

describe("quem aceita", () => {
  const aceitar = (versao: number | null) => db.query("select public.accept_ai_permission($1, $2)", [CLAUDE, versao]);

  it("só a pessoa, pelo app: nem a IA com a chave, nem visitante", async () => {
    expect(await codigo(comoIA(dono, CLAUDE, () => aceitar(1)))).toBe("42501");
    expect(await codigo(comoIA(dono, CLAUDE, () => db.query("select * from public.my_outdated_ai_apps()")))).toBe("42501");
    expect(await codigo(as(db, null, () => aceitar(1)))).toBe("42501");
    const fora = ["accept_ai_permission", "ai_permission", "my_outdated_ai_apps"];
    const { rows } = await db.query<{ f: string[] }>("select private.ai_functions() as f");
    expect(rows[0]!.f.filter((f) => fora.includes(f))).toEqual([]);
  });

  it("só a versão de agora, e ninguém mexe na lista nem nos aceites", async () => {
    for (const v of [0, 99, null]) expect(await codigo(as(db, dono, () => aceitar(v)))).toBe("22023");
    for (const t of ["ai_permissions", "ai_permission_accepts"]) {
      expect(await codigo(as(db, dono, () => db.query(`select * from private.${t}`)))).toBe("42501");
      expect(await codigo(as(db, dono, () => db.query(`delete from private.${t}`)))).toBe("42501");
    }
  });
});

describe("login comum do app", () => {
  it("segue igual com permissão velha, mesmo que traga a chave do conector", async () => {
    await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, gen_random_uuid())", [dono.id]);
    await as(db, dono, async () => {
      for (const headers of ["", JSON.stringify({ "x-conector-chave": chave })]) {
        await db.query("select set_config('request.headers', $1, false)", [headers]);
        await db.query("select public.check_api_request()");
        expect(await ler()).toBe(1);
        expect((await db.query("update public.products set name = 'Saia' returning id")).rows).toHaveLength(1);
      }
      await db.query("select set_config('request.headers', '', false)");
    });
    await as(db, null, () => db.query("select public.check_api_request()"));
  });
});

it("lista nova: todos param com o token ainda no prazo, aceitar a antiga não serve, e a nova volta", async () => {
  expect(await caminhos(dono)).toEqual(VALE);
  const agora = (await db.query<{ v: number }>("select max(version) as v from private.ai_permissions")).rows[0]!.v;
  await novaLista();
  expect(await caminhos(dono)).toEqual(VELHA);
  expect(await caminhos(modelista)).toEqual(VELHA);
  expect(await codigo(as(db, dono, () => db.query("select public.accept_ai_permission($1, $2)", [CLAUDE, agora])))).toBe("22023");
  const { rows } = await as(db, dono, (q) => q.query("select * from public.ai_permission()"));
  expect(rows).toEqual([{ version: agora + 1, can_see: ["Lista maior"], cannot: ["Gravar"] }]);
  await aceitarIA(db, dono, CLAUDE);
  expect(await caminhos(dono)).toEqual(VALE);
  // O aceite antigo fica guardado: é a prova do que a pessoa leu.
  const aceites = await db.query("select version from private.ai_permission_accepts where user_id = $1 and client_id = $2 order by 1", [dono.id, CLAUDE]);
  expect(aceites.rows).toEqual([{ version: agora }, { version: agora + 1 }]);
});

it("conta apagada leva os aceites", async () => {
  const sai = await createUser(db, "sai@aut.com");
  await ligarIA(db, sai, CLAUDE);
  await db.query("delete from auth.users where id = $1", [sai.id]);
  expect((await db.query("select 1 from private.ai_permission_accepts where user_id = $1", [sai.id])).rows).toEqual([]);
});
