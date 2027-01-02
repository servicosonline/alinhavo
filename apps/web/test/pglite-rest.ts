/**
 * O mínimo da API do Supabase sobre o banco dos testes (PGlite com as migrações): responde aos endereços que o
 * supabase-js monta, como a pessoa logada, então RLS, funções e gatilhos valem de verdade. Só para testes.
 *
 * Entende: `select` com colunas, tabelas ligadas (a de um, pela coluna `<singular>_id`; a de vários, `TO_MANY`) e
 * `campo->chave` ou `->>`; filtros eq, neq, in, is, not.is, gt, gte, lt, lte e `or`; `order`, `limit`, `offset`, contagem exata, insert, update, delete e rpc.
 */
import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { as, type User } from "../../../supabase/tests-pglite/db";
import type { Database } from "../src/lib/supabase/database.types";

export type RestCall = { method: string; target: string; select: string; body: unknown };

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
const FIXED: Record<string, string> = { collections: "collection_id", products: "product_id", fabrics: "fabric_id", patterns: "pattern_id", contractors: "contractor_id", orgs: "org_id", markers: "marker_id" };
/** As ligadas de vários: a coluna delas que aponta para a linha de quem pede. */
const TO_MANY: Record<string, string> = { production_order_events: "order_id", fabric_roll_reservations: "order_id" };
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`nome inesperado: ${s}`);
  return `"${s}"`;
};

/** Separa por vírgula, sem entrar nos parênteses. */
function split(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  return cur ? [...out, cur] : out;
}

function columns(select: string, from: string, depth = 1): string {
  // Cada nível ligado tem o seu apelido, para uma ligada dentro de outra.
  const r = `r${depth}`;
  return split(select || "*")
    .map((c) => {
      if (c === "*") return `${from}.*`;
      const rel = /^([a-z_]+)(?:!\w+)?\((.*)\)$/.exec(c);
      if (rel) {
        const [, table, inner] = rel as unknown as [string, string, string];
        if (TO_MANY[table])
          return `(select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select ${columns(inner, r, depth + 1)} from public.${ident(table)} ${r} where ${r}.${ident(TO_MANY[table])} = ${from}.id) x) as ${ident(table)}`;
        return `(select to_jsonb(x) from (select ${columns(inner, r, depth + 1)} from public.${ident(table)} ${r} where ${r}.id = ${from}.${ident(FIXED[table]!)}) x) as ${ident(table)}`;
      }
      const [alias, path] = c.includes(":") ? (c.split(":") as [string, string]) : [null, c];
      const [col, ...steps] = path.split(/(->>?)/);
      let expr = `${from}.${ident(col!)}`;
      for (let i = 0; i < steps.length; i += 2) expr += `${steps[i]}'${steps[i + 1]!.replace(/'/g, "")}'`;
      return `${expr} as ${ident(alias ?? steps.at(-1) ?? col!)}`;
    })
    .join(", ");
}

function filters(params: URLSearchParams, values: unknown[]): string {
  const ops: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
  const parts: string[] = [];
  const one = (key: string, raw: string): string => {
    const not = raw.startsWith("not.");
    const [, op, value] = /^(\w+)\.([\s\S]*)$/.exec(not ? raw.slice(4) : raw) as unknown as [string, string, string];
    let sql: string;
    if (op === "is") sql = `t.${ident(key)} is ${value === "null" ? "null" : value === "true" ? "true" : "false"}`;
    else if (op === "in") {
      values.push(split(value.slice(1, -1)).map((v) => v.replace(/^"|"$/g, "")));
      sql = `t.${ident(key)}::text = any($${values.length}::text[])`;
    } else if (op === "eq" || op === "neq") {
      values.push(value);
      sql = `t.${ident(key)}::text ${ops[op]} $${values.length}::text`;
    } else if (ops[op]) {
      sql = `t.${ident(key)} ${ops[op]} '${value.replace(/'/g, "''")}'`;
    } else throw new Error(`filtro fora do que o teste entende: ${key}=${raw}`);
    return not ? `not (${sql})` : sql;
  };
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue;
    if (key !== "or") parts.push(one(key, raw));
    else
      parts.push(
        `(${split(raw.slice(1, -1))
          .map((c) => one(c.slice(0, c.indexOf(".")), c.slice(c.indexOf(".") + 1)))
          .join(" or ")})`,
      );
  }
  return parts.length ? `where ${parts.join(" and ")}` : "";
}

const tail = (p: URLSearchParams) => {
  const order = p.get("order");
  const by = order ? `order by ${order.split(",").map((o) => `t.${ident(o.split(".")[0]!)} ${o.includes(".desc") ? "desc" : "asc"}`).join(", ")}` : "";
  return `${by} ${p.get("limit") ? `limit ${Number(p.get("limit"))}` : ""} ${p.get("offset") ? `offset ${Number(p.get("offset"))}` : ""}`;
};

type Answer = { status: number; body: unknown; headers?: Record<string, string> };

/** Um pedido por vez: o papel e a pessoa valem para a conexão inteira. */
let queue: Promise<unknown> = Promise.resolve();
const inLine = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
};

/** O login que a pessoa deu a uma IA: a marca `client_id` no token e a chave do conector no pedido. */
export type AiLogin = { clientId: string; key: string };

export async function answerRest(db: PGlite, user: User | null, call: { method: string; url: string; body: unknown; accept: string; prefer: string }, ai?: AiLogin): Promise<Answer> {
  const url = new URL(call.url);
  const path = url.pathname.replace(/^\/rest\/v1\//, "");
  const p = url.searchParams;
  const one = call.accept.includes("pgrst.object");
  const values: unknown[] = [];
  const run = (sql: string) =>
    inLine(() =>
      as(db, user, async (q) => {
        const set = (name: string, value: string) => q.query("select set_config($1, $2, false)", [name, value]);
        if (ai) {
          await set("request.jwt.claims", JSON.stringify({ sub: user!.id, email: user!.email, role: "authenticated", client_id: ai.clientId }));
          await set("request.headers", JSON.stringify({ "x-conector-chave": ai.key }));
          await set("request.path", `/${path}`);
          await set("request.method", call.method);
        }
        try {
          // Como a API de verdade: confere antes de cada pedido.
          if (ai) await q.query("select public.check_api_request()");
          return (await q.query<Record<string, unknown>>(sql, values)).rows;
        } finally {
          if (ai) for (const name of ["request.headers", "request.path", "request.method"]) await set(name, "");
        }
      }),
    );
  const read = async (source: string) => {
    const list = await run(`select to_jsonb(x) as row from (select ${columns(p.get("select") ?? "*", "t")} from ${source} t ${filters(p, values)} ${tail(p)}) x`);
    return list.map((r) => r.row);
  };
  try {
    let rows: unknown[];
    if (path.startsWith("rpc/")) {
      const name = path.slice(4);
      const args = (call.body ?? {}) as Record<string, unknown>;
      const list = Object.keys(args).map((k) => {
        values.push(args[k]);
        return `${ident(k)} => $${values.length}`;
      });
      const shape = (await db.query<{ set: boolean; composite: boolean }>(
        "select proretset as set, (select typtype = 'c' from pg_type where oid = prorettype) as composite from pg_proc where pronamespace = 'public'::regnamespace and proname = $1",
        [name],
      )).rows[0];
      if (!shape) return { status: 404, body: { code: "PGRST202", message: `sem a função ${name}` } };
      if (!shape.set) {
        const [r] = await run(`select ${shape.composite ? "to_jsonb(v)" : "v"} as row from ${shape.composite ? "" : "(select "}public.${ident(name)}(${list.join(", ")})${shape.composite ? " v" : " as v) s"}`);
        return { status: 200, body: r?.row ?? null };
      }
      rows = await read(`public.${ident(name)}(${list.join(", ")})`);
    } else if (call.method === "GET" || call.method === "HEAD") {
      rows = await read(`public.${ident(path)}`);
    } else {
      const table = `public.${ident(path)}`;
      // Como a API: devolve só as colunas do `select`, então a permissão de ler as outras não entra.
      const back = `returning ${columns(p.get("select") ?? "*", "t")}`;
      let sql: string;
      if (call.method === "DELETE") sql = `delete from ${table} t ${filters(p, values)} ${back}`;
      else {
        const body = call.body as Record<string, unknown> | Record<string, unknown>[];
        const cols = Object.keys(Array.isArray(body) ? body[0]! : body).map(ident);
        values.push(JSON.stringify(body));
        sql =
          call.method === "POST"
            ? `insert into ${table} as t (${cols.join(", ")}) select ${cols.join(", ")} from ${Array.isArray(body) ? "jsonb_populate_recordset" : "jsonb_populate_record"}(null::${table}, $1::jsonb) ${back}`
            : `update ${table} t set ${cols.map((c) => `${c} = (jsonb_populate_record(null::${table}, $1::jsonb)).${c}`).join(", ")} ${filters(p, values)} ${back}`;
      }
      if (!call.prefer.includes("return=representation")) {
        await run(sql.replace(` ${back}`, ""));
        return { status: 204, body: null };
      }
      rows = await run(sql);
    }
    if (one) return rows[0] ? { status: 200, body: rows[0] } : { status: 406, body: { code: "PGRST116", message: "The result contains 0 rows" } };
    return { status: 200, body: rows, headers: { "content-range": `${rows.length ? `0-${rows.length - 1}` : "*"}/${rows.length}` } };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { status: 400, body: { code: err.code ?? "XX000", message: err.message ?? String(e), details: null, hint: null } };
  }
}

/** O cliente do Supabase da pessoa (`null` = visitante, sem login), com os pedidos em `calls`. `fail` responde com erro a esses alvos (tabela ou rpc). */
export function restClient(db: PGlite, user: User | null, calls: RestCall[] = [], fail: ReadonlySet<string> = new Set(), ai?: AiLogin) {
  const client = createClient<Database>("http://banco.test", "sb_publishable_teste", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const headers = new Headers(init?.headers);
        const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
        const target = url.pathname.replace(/^\/rest\/v1\/(rpc\/)?/, "");
        calls.push({ method: init?.method ?? "GET", target, select: url.searchParams.get("select") ?? "", body });
        const res: Answer = fail.has(target)
          ? { status: 400, body: { code: "XX000", message: "falha de teste" } }
          : url.pathname.startsWith("/rest/")
            ? await answerRest(db, user, { method: init?.method ?? "GET", url: url.href, body, accept: headers.get("accept") ?? "", prefer: headers.get("prefer") ?? "" }, ai)
            : { status: 404, body: {} };
        const empty = res.status === 204 || init?.method === "HEAD";
        return new Response(empty ? null : JSON.stringify(res.body), { status: res.status, headers: { "content-type": "application/json", ...res.headers } });
      },
    },
  });
  client.auth.getClaims = (async () => ({ data: { claims: { sub: user?.id, email: user?.email } }, error: null })) as never;
  return client;
}
