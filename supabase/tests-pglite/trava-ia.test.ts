/**
 * Trava dos logins de IA (Fase 19, etapa A): um token com client_id só lê o que foi liberado, só pelo conector (a
 * chave no cabeçalho), e nunca grava direto, nem abre arquivo, nem leva o poder de superadmin.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, ligarIA, novaOrg, type Org } from "./helpers";

/** O que o conector lê. Tabela nova só entra aqui de propósito. */
const LIBERADAS = [
  "collections", "comments", "fabric_roll_reservations", "fabric_rolls", "fabrics", "markers",
  "measurements", "milestones", "org_members", "orgs", "pattern_versions", "patterns", "process_overrides",
  "product_colorways", "product_fittings", "product_seals", "product_status_events", "product_trims",
  "product_virtual_fittings", "production_order_events", "production_orders", "products", "roi_months", "roi_settings",
  "size_charts", "sizes", "tech_packs",
];

/** O aplicativo de IA que as pessoas do teste ligaram. */
const CLIENTE = "11111111-1111-4111-8111-111111111111";

type Pedido = { chave?: string; path?: string; method?: string };

let db: PGlite;
let dono: User;
let leitura: User;
let outro: User;
let org: Org;
let produto: string;
let chave: string;

/** Um pedido com o token que a IA recebe: o login da pessoa mais o client_id. */
async function comoIA<T>(user: User, { chave: k, path, method }: Pedido, fn: () => Promise<T>): Promise<T> {
  return as(db, user, async () => {
    const set = (nome: string, valor: string) => db.query("select set_config($1, $2, false)", [nome, valor]);
    await set("request.jwt.claims", JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", client_id: CLIENTE }));
    await set("request.headers", JSON.stringify(k ? { "x-conector-chave": k } : { host: "x" }));
    await set("request.path", path ?? "");
    await set("request.method", method ?? "");
    try {
      return await fn();
    } finally {
      for (const nome of ["request.headers", "request.path", "request.method"]) await set(nome, "");
    }
  });
}

const linhas = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows.length;
const conferir = () => db.query("select public.check_api_request()");
const novaChave = async (nome: string) =>
  (await db.query<{ k: string }>("select private.ai_connector_key_new($1) as k", [nome])).rows[0]!.k;

beforeAll(async () => {
  db = await createDb();
  [dono, leitura, outro] = [await createUser(db, "dono@ia.com"), await createUser(db, "leitura@ia.com"), await createUser(db, "outro@ia.com")];
  org = await novaOrg(db, dono);
  await novaOrg(db, outro, "Outra");
  await entrarComo(db, dono, org.id, leitura, "leitura");
  produto = (
    await as(db, dono, (q) =>
      q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, 'Saia') returning id", [org.id]),
    )
  ).rows[0]!.id;
  await as(db, dono, (q) =>
    q.query("insert into public.contractors (org_id, name, contact, document) values ($1, 'Maria', '47 99999-0000', '52998224725')", [org.id]),
  );
  await as(db, dono, (q) =>
    q.query(
      "insert into public.contractor_payments (org_id, contractor_id, amount_cents) select org_id, id, 50000 from public.contractors where org_id = $1",
      [org.id],
    ),
  );
  await db.query("insert into storage.objects (bucket_id, name) values ('produtos', $1)", [`${org.id}/${produto}/foto.jpg`]);
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [dono.id]);
  chave = await novaChave("teste");
  for (const u of [dono, leitura, outro]) await ligarIA(db, u, CLIENTE);
}, 60_000);

describe("todas as tabelas têm a trava", () => {
  it("as quatro políticas restritivas, com a leitura liberada só na lista", async () => {
    const { rows } = await db.query<{ t: string; n: number; ler: string | null }>(`
      select c.relname as t,
        count(p.policyname)::int as n,
        max(p.qual) filter (where p.cmd = 'SELECT') as ler
      from pg_class c
      left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname and p.policyname like 'ia\\_%'
        and p.permissive = 'RESTRICTIVE' and p.roles = '{authenticated}'
        and coalesce(p.qual, p.with_check) ~ 'app_login|app_or_connector'
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      group by c.relname order by c.relname`);
    expect(rows.filter((r) => r.n !== 4).map((r) => r.t), "falta private.ai_guard na migração da tabela").toEqual([]);
    expect(rows.filter((r) => r.ler?.includes("app_or_connector")).map((r) => r.t)).toEqual(LIBERADAS);
  });

  it("não há view nem tabela sem RLS, que passariam por fora", async () => {
    const { rows } = await db.query(
      `select relname from pg_class where relnamespace = 'public'::regnamespace
        and (relkind in ('v', 'm', 'f') or (relkind in ('r', 'p') and not relrowsecurity))`,
    );
    expect(rows).toEqual([]);
  });
});

describe("sem a chave do conector, o token da IA não abre nada", () => {
  it("nenhuma tabela devolve linha, e o app continua lendo", async () => {
    const { rows } = await db.query<{ t: string }>(
      `select relname as t from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
        and has_table_privilege('authenticated', oid, 'select')`,
    );
    expect(rows.length).toBeGreaterThan(40);
    const abertas = await comoIA(dono, {}, async () => {
      const out: string[] = [];
      for (const { t } of rows) if (await linhas(`select 1 from public.${t} limit 1`)) out.push(t);
      return out;
    });
    expect(abertas).toEqual([]);
    expect(await as(db, dono, () => linhas("select 1 from public.products"))).toBe(1);
  });

  it("chave errada, vazia ou revogada vale o mesmo que nenhuma", async () => {
    const velha = await novaChave("velha");
    expect(await comoIA(dono, { chave: velha }, () => linhas("select 1 from public.products"))).toBe(1);
    await db.query("update private.ai_connector_keys set revoked_at = now() where name = 'velha'");
    for (const k of [velha, "alvc_errada", " "]) {
      expect(await comoIA(dono, { chave: k }, () => linhas("select 1 from public.products"))).toBe(0);
      await expect(comoIA(dono, { chave: k, path: "/products", method: "GET" }, conferir)).rejects.toThrow(/só vale pelo conector/);
    }
  });

  it("aplicativo desligado pela pessoa: o mesmo token para na hora, e ligar de novo volta", async () => {
    const ler = () => comoIA(leitura, { chave }, () => linhas("select 1 from public.products"));
    const mudar = (v: string) => db.query(`update auth.oauth_consents set revoked_at = ${v} where user_id = $1`, [leitura.id]);
    await mudar("now()");
    expect(await ler()).toBe(0);
    await expect(comoIA(leitura, { chave, path: "/products", method: "GET" }, conferir)).rejects.toThrow(/só vale pelo conector/);
    await mudar("null");
    expect(await ler()).toBe(1);
  });

  it("a API recusa antes de rodar qualquer coisa", async () => {
    for (const [path, method] of [["/products", "GET"], ["/rpc/org_plan_status", "POST"], ["/rpc/graphql", "POST"], ["/", "GET"]]) {
      await expect(comoIA(dono, { path, method }, conferir)).rejects.toThrow(/só vale pelo conector/);
    }
  });
});

describe("pelo conector", () => {
  it("lê o que foi liberado, dentro da organização da pessoa", async () => {
    expect(await comoIA(leitura, { chave }, () => linhas("select 1 from public.products"))).toBe(1);
    expect(await comoIA(outro, { chave }, () => linhas("select 1 from public.products"))).toBe(0);
    expect(await comoIA(outro, { chave }, () => linhas("select 1 from public.orgs where id = $1", [org.id]))).toBe(0);
  });

  it("não lê a facção (CPF e contato), que o app lê", async () => {
    expect(await as(db, dono, () => linhas("select 1 from public.contractors"))).toBe(1);
    expect(await comoIA(dono, { chave }, () => linhas("select 1 from public.contractors"))).toBe(0);
    // Embutida no pedido de outra tabela, também não.
    expect(
      await comoIA(dono, { chave }, () => linhas("select 1 from public.products p join public.contractors c on c.org_id = p.org_id")),
    ).toBe(0);
  });

  it("não lê, não grava e não apaga o pagamento à facção, que o dono continua lendo, gravando e apagando pelo app", async () => {
    const ler = () => linhas("select 1 from public.contractor_payments");
    const pagar = async () =>
      (
        await db.query<{ id: string }>(
          `insert into public.contractor_payments (org_id, contractor_id, amount_cents)
            select org_id, contractor_id, 100 from public.contractor_payments where org_id = $1 limit 1 returning id`,
          [org.id],
        )
      ).rows;
    const apagar = async (id: string) => (await db.query("delete from public.contractor_payments where id = $1 returning id", [id])).rows.length;
    const { rows } = await db.query<{ id: string; contractor_id: string }>("select id, contractor_id from public.contractor_payments");
    const pago = rows[0]!;

    expect(await as(db, dono, ler)).toBe(1);
    await comoIA(dono, { chave }, async () => {
      expect(await ler()).toBe(0);
      // Embutido no pedido de outra tabela, também não.
      expect(await linhas("select 1 from public.orgs o join public.contractor_payments p on p.org_id = o.id")).toBe(0);
      expect(await apagar(pago.id)).toBe(0);
      await expect(
        db.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 100)", [org.id, pago.contractor_id]),
      ).rejects.toThrow();
    });

    await as(db, dono, async () => {
      const [novo] = await pagar();
      expect(await ler()).toBe(2);
      expect(await apagar(novo!.id)).toBe(1);
      expect(await ler()).toBe(1);
    });
    // As regras de antes seguem valendo no app: quem não tem o acesso, ou é de outra organização, não lê.
    expect(await as(db, leitura, ler)).toBe(0);
    expect(await as(db, outro, ler)).toBe(0);
  });

  it("não grava direto em tabela, nem o que o dono pode no app", async () => {
    await comoIA(dono, { chave }, async () => {
      await expect(
        db.query("insert into public.comments (org_id, product_id, body) values ($1, $2, 'oi')", [org.id, produto]),
      ).rejects.toThrow(/row-level security/);
      expect((await db.query("update public.products set name = 'X' where id = $1 returning id", [produto])).rows).toEqual([]);
      expect((await db.query("delete from public.products where id = $1 returning id", [produto])).rows).toEqual([]);
    });
    const { rows } = await db.query("select name from public.products where id = $1", [produto]);
    expect(rows).toEqual([{ name: "Saia" }]);
  });

  it("não abre nem envia arquivo", async () => {
    expect(await as(db, dono, () => linhas("select 1 from storage.objects"))).toBe(1);
    await comoIA(dono, { chave }, async () => {
      expect(await linhas("select 1 from storage.objects")).toBe(0);
      await expect(
        db.query("insert into storage.objects (bucket_id, name) values ('produtos', $1)", [`${org.id}/${produto}/b.jpg`]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("a API deixa ler e chamar só as funções da lista", async () => {
    for (const [path, method] of [["/products", "GET"], ["products", "HEAD"], ["/rpc/org_plan_status", "POST"], ["rpc/org_plan_status", "GET"], ["/rpc/ai_tool_start", "POST"]]) {
      await comoIA(dono, { chave, path, method }, conferir);
    }
    for (const [path, method] of [
      ["/comments", "POST"], ["/products", "PATCH"], ["/products", "DELETE"], ["/products", ""], ["", "GET"], ["/", "GET"],
      ["/rpc/graphql", "POST"], ["/rpc/seal_product", "POST"], ["/rpc/create_api_key", "POST"], ["/rpc/platform_clients", "GET"],
      ["/rpc/org_plan_status/x", "POST"], ["/rpc/", "POST"],
    ]) {
      await expect(comoIA(dono, { chave, path, method }, conferir), `${method} ${path}`).rejects.toThrow(/O conector não faz isso/);
    }
  });

  it("não leva o poder de superadmin", async () => {
    const papel = async () => (await db.query<{ r: string | null }>("select public.my_platform_role() as r")).rows[0]!.r;
    expect(await as(db, dono, papel)).toBe("dono");
    await comoIA(dono, { chave }, async () => {
      expect(await papel()).toBeNull();
      await expect(db.query("select * from public.platform_clients()")).rejects.toThrow(/superadmin/);
      await expect(db.query("select * from public.platform_orgs()")).rejects.toThrow(/superadmin/);
      await expect(db.query("select public.platform_add_admin('outro@ia.com', 'suporte')")).rejects.toThrow(/superadmin/);
    });
  });
});

describe("o resto da API não muda", () => {
  it("app, visitante e servidor passam em qualquer pedido", async () => {
    await as(db, dono, conferir);
    await as(db, null, conferir);
    await db.exec("set role service_role");
    try {
      await conferir();
    } finally {
      await db.exec("reset role");
    }
  });

  it("ninguém pelo app cria chave nem lê os hashes", async () => {
    await as(db, dono, async () => {
      await expect(db.query("select private.ai_connector_key_new('x')")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from private.ai_connector_keys")).rejects.toThrow(/permission denied/);
      await expect(db.query("select private.ai_guard('public.products', true)")).rejects.toThrow(/permission denied/);
    });
  });

  it("a API está configurada para conferir antes de cada pedido", async () => {
    const { rows } = await db.query<{ c: string[] }>(
      "select s.setconfig as c from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator'",
    );
    expect(rows[0]?.c).toContain("pgrst.db_pre_request=public.check_api_request");
  });
});
