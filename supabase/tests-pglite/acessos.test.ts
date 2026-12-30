import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACCESS_KEYS, ACCESS_NAME, ACCESS_REQUIRES, accessDiff, accessRule, roleCan, type AccessDiff, type AccessKey } from "../../apps/web/src/lib/member-access";
import type { TeamRole } from "../../apps/web/src/lib/invite-price";
import { as, createDb, createUser, type User } from "./db";
import { aceitar, contar, entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 18.1 · acessos por pessoa (docs/21, migração 20261223125000_acessos_por_pessoa.sql).

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const PAPEIS: TeamRole[] = ["owner", "admin", "modelista", "estilista", "leitura"];
const DOC = JSON.stringify({ schema: 4, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] });
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");

let seq = 0;
const pessoa = (nome: string) => createUser(db, `${nome}${++seq}@acessos.com`);
const plano = (orgId: string, plan: string) =>
  db.query("update public.org_subscriptions set plan_id = $2, status = 'cortesia' where org_id = $1", [orgId, plan]);

async function cenario() {
  const dono = await pessoa("dono");
  const { id: orgId } = await novaOrg(db, dono);
  await plano(orgId, "confeccao");
  const equipe = { owner: dono } as Record<TeamRole, User>;
  for (const papel of PAPEIS.slice(1)) {
    equipe[papel] = await pessoa(papel);
    await entrarComo(db, dono, orgId, equipe[papel], papel);
  }
  const base = await as(db, dono, async (q) => {
    const id = async (sql: string, p: unknown[]) => (await q.query<{ id: string }>(`${sql} returning id`, p)).rows[0]!.id;
    const patternId = await id("insert into public.patterns (org_id, name) values ($1, 'Saia')", [orgId]);
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [patternId, DOC]);
    const productId = await id("insert into public.products (org_id, name, pattern_id) values ($1, 'Saia', $2)", [orgId, patternId]);
    const fabricId = await id("insert into public.fabrics (org_id, name) values ($1, 'Linho')", [orgId]);
    const contractorId = await id("insert into public.contractors (org_id, name) values ($1, 'Facção Ana')", [orgId]);
    return { patternId, productId, fabricId, contractorId };
  });
  return { orgId, dono, equipe, ...base };
}
type Ctx = Awaited<ReturnType<typeof cenario>>;

const mudar = (por: User, orgId: string, alvo: User, papel: TeamRole, acessos: unknown = {}, criar: boolean | null = null) =>
  as(db, por, async (q) =>
    (
      await q.query<{ role: TeamRole; access: AccessDiff; can_create_orgs: boolean }>(
        "select role, access, can_create_orgs from public.set_member_access($1, $2, $3::public.org_role, $4::jsonb, $5)",
        [orgId, alvo.id, papel, JSON.stringify(acessos), criar],
      )
    ).rows[0]!,
  );
const convite = (por: User, orgId: string, email: string, papel: TeamRole, acessos: unknown) =>
  as(db, por, async (q) =>
    (
      await q.query<{ token: string; access: AccessDiff }>(
        "insert into public.invites (org_id, email, role, access) values ($1, $2, $3::public.org_role, $4::jsonb) returning token, access",
        [orgId, email, papel, JSON.stringify(acessos)],
      )
    ).rows[0]!,
  );
const membro = async (orgId: string, u: User) =>
  (await db.query<{ role: TeamRole; access: AccessDiff }>("select role, access from public.org_members where org_id = $1 and user_id = $2", [orgId, u.id])).rows[0]!;

const FUNCOES = ["can_edit_patterns", "can_edit_products", "can_nest", "can_manage_contractors", "can_manage_production", "can_pay_contractors", "can_request_approval"] as const;
const pode = (u: User, orgId: string) =>
  as(db, u, async (q) => (await q.query<Record<(typeof FUNCOES)[number], boolean>>(`select ${FUNCOES.map((f) => `private.${f}($1) as ${f}`).join(", ")}`, [orgId])).rows[0]!);

/** Recusa por permissão (e não por outro erro qualquer). */
const RECUSA = /row-level security|sem permissão/;

/** Uma escrita de verdade de cada acesso: tabela, função ou arquivo. Devolve se passou. */
const ESCRITAS: Record<Exclude<AccessKey, "moldes" | "valores">, (c: Ctx, u: User) => (() => Promise<unknown>)[]> = {
  colecao: (c, u) => [
    () => as(db, u, (q) => q.query("insert into public.products (org_id, name) values ($1, 'Blusa')", [c.orgId])),
    () => as(db, u, (q) => q.query("insert into public.fabrics (org_id, name) values ($1, 'Sarja')", [c.orgId])),
  ],
  aprovacao: (c, u) => [() => aprovar(c, u)],
  encaixe: (c, u) => [
    () => as(db, u, (q) =>
      q.query("select public.create_marker($1, 1, $2, 1500, '{\"M\":1}', 1000, 0.8, $3)", [c.productId, c.fabricId, JSON.stringify({ schema: 1, pieces: [], placements: [] })]),
    ),
    () => as(db, u, (q) => q.query("select public.enqueue_nest_job($1, 1500, '{\"M\":1}', 0, false)", [c.productId])),
  ],
  producao: (c, u) => [
    () => as(db, u, (q) => q.query("insert into public.contractors (org_id, name) values ($1, $2)", [c.orgId, `Facção ${++seq}`])),
    () => as(db, u, (q) =>
      q.query("insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, sent_quantities) values ($1, $2, $3, 'Facção Ana', '{\"M\": 5}')", [
        c.orgId,
        c.productId,
        ++seq,
      ]),
    ),
    () => as(db, u, (q) =>
      q.query("insert into public.fabric_rolls (org_id, fabric_id, lot_code, width_mm, initial_meters) values ($1, $2, $3, 1500, 50)", [c.orgId, c.fabricId, `L${++seq}`]),
    ),
  ],
  pagamentos: (c, u) => [
    () => as(db, u, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 1000)", [c.orgId, c.contractorId])),
  ],
};
async function aprovar(c: Ctx, u: User) {
  return as(db, u, async (q) =>
    (
      await q.query<{ id: string }>("select id from public.create_approval($1, 1, '{}', $2, 14)", [c.patternId, JSON.stringify([{ angle: "frente", data: JPEG }])])
    ).rows[0]!.id,
  );
}
/** Cada escrita por vez (a conexão do banco é uma só). */
async function escreve(c: Ctx, u: User, acesso: keyof typeof ESCRITAS): Promise<(true | string)[]> {
  const out: (true | string)[] = [];
  for (const tentar of ESCRITAS[acesso](c, u)) {
    try {
      await tentar();
      out.push(true);
    } catch (e) {
      out.push((e as Error).message);
    }
  }
  return out;
}

describe("a tabela dos acessos", () => {
  it("é a mesma no banco e no app: regra, dependência, nome e a conta de papel + diferença", async () => {
    const chaves = (await db.query<{ k: string[] }>("select private.access_keys() as k")).rows[0]!.k;
    expect(chaves).toEqual([...ACCESS_KEYS]);
    for (const k of ACCESS_KEYS) {
      const r = (await db.query<{ need: string[]; name: string }>("select private.access_requires($1) as need, private.access_name($1) as name", [k])).rows[0]!;
      expect(r).toEqual({ need: ACCESS_REQUIRES[k] ?? [], name: ACCESS_NAME[k] });
    }
    // Todas as combinações de cada acesso (não dito, sim e não), nos cinco papéis.
    const diffs: AccessDiff[] = [{}];
    for (const k of ACCESS_KEYS) for (const d of [...diffs]) diffs.push({ ...d, [k]: true }, { ...d, [k]: false });
    expect(diffs).toHaveLength(3 ** ACCESS_KEYS.length);
    for (const papel of PAPEIS) {
      const regras = (await db.query<{ k: AccessKey; r: string }>("select k, private.access_rule($1::public.org_role, k) as r from unnest(private.access_keys()) k", [papel])).rows;
      expect(Object.fromEntries(regras.map((x) => [x.k, x.r]))).toEqual(Object.fromEntries(ACCESS_KEYS.map((k) => [k, accessRule(papel, k)])));
      const { rows } = await db.query<{ limpa: AccessDiff; tem: boolean[] }>(
        `select private.access_diff($1::public.org_role, d) as limpa,
                (select array_agg(private.role_can($1::public.org_role, d, k) order by n) from unnest(private.access_keys()) with ordinality u(k, n)) as tem
         from jsonb_array_elements($2::jsonb) with ordinality x(d, i) order by i`,
        [papel, JSON.stringify(diffs)],
      );
      expect(rows).toEqual(diffs.map((d) => ({ limpa: accessDiff(papel, d), tem: ACCESS_KEYS.map((k) => roleCan(papel, d, k)) })));
    }
  }, 60_000);
});

describe("sem personalizar, cada papel faz o que já fazia", () => {
  it("papel × plano dá o resultado de antes da Fase 18", async () => {
    const c = await cenario();
    for (const p of ["gratis", "modelista", "estilista", "confeccao"]) {
      await plano(c.orgId, p);
      for (const papel of PAPEIS) {
        const molde = ["owner", "admin", "modelista"].includes(papel);
        const produto = molde || papel === "estilista";
        const confeccao = p === "confeccao";
        expect({ p, papel, ...(await pode(c.equipe[papel], c.orgId)) }).toEqual({
          p,
          papel,
          can_edit_patterns: molde,
          can_edit_products: produto && (confeccao || p === "estilista"),
          can_nest: molde && confeccao,
          can_manage_contractors: produto && confeccao,
          can_manage_production: produto && confeccao,
          can_pay_contractors: ["owner", "admin"].includes(papel) && confeccao,
          can_request_approval: molde,
        });
      }
    }
  }, 60_000);

  it("quem é de fora não pode nada", async () => {
    const c = await cenario();
    const outra = await cenario();
    expect(Object.values(await pode(outra.dono, c.orgId))).toEqual(FUNCOES.map(() => false));
  });
});

describe("cada acesso opcional manda na escrita", () => {
  it("modelista: ligado grava, desligado o banco recusa, e o resto continua", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    for (const k of ["colecao", "aprovacao", "encaixe", "producao"] as const) {
      expect((await escreve(c, m, k)).filter((x) => x !== true), `${k} ligado`).toEqual([]);
      await mudar(c.dono, c.orgId, m, "modelista", { [k]: false });
      expect((await escreve(c, m, k)).filter((x) => !RECUSA.test(String(x))), `${k} desligado`).toEqual([]);
      if (k !== "encaixe") expect(await escreve(c, m, "encaixe")).toEqual([true, true]);
      // Moldes é o mínimo dela: continua.
      await as(db, m, (q) => q.query("insert into public.patterns (org_id, name) values ($1, 'Outro')", [c.orgId]));
      await mudar(c.dono, c.orgId, m, "modelista", {});
    }
  }, 60_000);

  it("estilista: aprovação, encaixe e pagamentos começam desligados e passam a valer quando ligados", async () => {
    const c = await cenario();
    const e = c.equipe.estilista;
    for (const k of ["aprovacao", "encaixe", "pagamentos"] as const) {
      expect((await escreve(c, e, k)).filter((x) => !RECUSA.test(String(x))), `${k} desligado`).toEqual([]);
      await mudar(c.dono, c.orgId, e, "estilista", { [k]: true });
      expect((await escreve(c, e, k)).filter((x) => x !== true), `${k} ligado`).toEqual([]);
    }
    // Encaixe e aprovação não abrem o molde.
    await mudar(c.dono, c.orgId, e, "estilista", { aprovacao: true, encaixe: true });
    await expect(as(db, e, (q) => q.query("insert into public.patterns (org_id, name) values ($1, 'X')", [c.orgId]))).rejects.toThrow(/row-level security/);
  }, 60_000);

  it("aprovação: encerrar, enviar o vídeo e apagar seguem o mesmo acesso", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    const id = await aprovar(c, m);
    const video = `${c.orgId}/${id}/video.mp4`;
    const enviar = () => as(db, m, (q) => q.query("insert into storage.objects (bucket_id, name, metadata) values ('aprovacoes', $1, '{}')", [video]));
    const apagar = () => as(db, m, async (q) => (await q.query("delete from public.approvals where id = $1 returning id", [id])).rows.length);
    await mudar(c.dono, c.orgId, m, "modelista", { aprovacao: false });
    await expect(enviar()).rejects.toThrow(/row-level security/);
    await expect(as(db, m, (q) => q.query("select public.attach_approval_video($1, null)", [id]))).rejects.toThrow(/sem permissão/);
    await expect(as(db, m, (q) => q.query("select public.close_approval($1)", [id]))).rejects.toThrow(/sem permissão/);
    expect(await apagar()).toBe(0);
    // Ver continua.
    expect(await contar(db, m, "select 1 from public.approvals where id = $1", [id])).toBe(1);
    await mudar(c.dono, c.orgId, m, "modelista", {});
    await enviar();
    await as(db, m, (q) => q.query("select public.attach_approval_video($1, $2)", [id, video]));
    await as(db, m, (q) => q.query("select public.close_approval($1)", [id]));
    expect(await apagar()).toBe(1);
  });

  it("pagamentos: ver, registrar e apagar vêm juntos", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    expect(await escreve(c, c.dono, "pagamentos")).toEqual([true]);
    const ver = () => contar(db, m, "select 1 from public.contractor_payments where org_id = $1", [c.orgId]);
    expect(await ver()).toBe(0);
    await mudar(c.dono, c.orgId, m, "modelista", { pagamentos: true });
    expect(await ver()).toBe(1);
    expect(await contar(db, m, "delete from public.contractor_payments where org_id = $1 returning id", [c.orgId])).toBe(1);
  });

  it("romaneio que já existe: sem Produção, não muda nem apaga", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    expect(await escreve(c, m, "producao")).toEqual([true, true, true]);
    await mudar(c.dono, c.orgId, m, "modelista", { producao: false });
    expect(await contar(db, m, "select 1 from public.product_subcontract_lots where org_id = $1", [c.orgId])).toBe(1);
    expect(await contar(db, m, "update public.product_subcontract_lots set contractor_name = 'x' where org_id = $1 returning id", [c.orgId])).toBe(0);
    expect(await contar(db, m, "delete from public.product_subcontract_lots where org_id = $1 returning id", [c.orgId])).toBe(0);
  });

  it("OP e link da facção: pedem Produção, e a OP nunca nasce com o status do produto parado", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    await lacrarPiloto(db, c.productId);
    const op = () =>
      as(db, m, (q) => q.query("select id from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 10}')", [c.orgId, c.productId]));
    const link = () => as(db, m, (q) => q.query("select id from public.create_contractor_link($1)", [c.contractorId]));
    const ops = async () => (await db.query("select 1 from public.production_orders where org_id = $1", [c.orgId])).rows.length;
    const status = async () => (await db.query<{ status: string }>("select status from public.products where id = $1", [c.productId])).rows[0]!.status;
    const antes = await status();
    for (const acessos of [{ producao: false }, { colecao: false }]) {
      await mudar(c.dono, c.orgId, m, "modelista", acessos);
      await expect(op()).rejects.toThrow(/row-level security/);
      await expect(link()).rejects.toThrow(/sem permissão/);
      expect([await ops(), await status()]).toEqual([0, antes]);
    }
    await mudar(c.dono, c.orgId, m, "modelista", {});
    await op();
    await link();
    expect([await ops(), await status()]).toEqual([1, "producao"]);
  });

  it("o plano continua por cima do acesso", async () => {
    const c = await cenario();
    await mudar(c.dono, c.orgId, c.equipe.estilista, "estilista", { encaixe: true, pagamentos: true });
    await plano(c.orgId, "modelista");
    expect(await pode(c.equipe.estilista, c.orgId)).toMatchObject({ can_nest: false, can_pay_contractors: false, can_edit_products: false });
  });
});

describe("o que é recusado", () => {
  const casos: [string, TeamRole, unknown, RegExp][] = [
    ["acesso desconhecido", "modelista", { cortar: true }, /Acesso desconhecido/],
    ["valor que não é sim ou não", "modelista", { encaixe: "nao" }, /Acesso desconhecido/],
    ["lista que não é lista", "modelista", [true], /Lista de acessos inválida/],
    ["mínimo desligado", "modelista", { moldes: false }, /"Moldes e medidas" faz parte deste papel/],
    ["admin personalizado", "admin", { pagamentos: false }, /faz parte deste papel/],
    ["bloqueado ligado", "estilista", { moldes: true }, /"Moldes e medidas" pede outro papel/],
    ["escrita na leitura", "leitura", { encaixe: true }, /"Encaixe" pede outro papel/],
    ["dependência quebrada", "modelista", { colecao: false, producao: true }, /"Produção e facções" pede também "Coleções e produtos"/],
    ["pagamentos sem ver valores", "modelista", { valores: false, pagamentos: true }, /"Pagamentos às facções" pede também "Ver valores"/],
    ["pagamentos sem produção", "estilista", { producao: false, pagamentos: true }, /"Pagamentos às facções" pede também "Produção e facções"/],
  ];
  it("no convite e na equipe, com o motivo em português", async () => {
    const c = await cenario();
    const alvo = c.equipe.modelista;
    for (const [nome, papel, acessos, erro] of casos) {
      await expect(convite(c.dono, c.orgId, `novo${++seq}@acessos.com`, papel, acessos), `convite: ${nome}`).rejects.toThrow(erro);
      await expect(mudar(c.dono, c.orgId, alvo, papel, acessos), `equipe: ${nome}`).rejects.toThrow(erro);
    }
    expect(await membro(c.orgId, alvo)).toEqual({ role: "modelista", access: {} });
  });

  it("dizer o padrão não vira diferença, e desligar leva junto o que depende", async () => {
    const c = await cenario();
    expect((await mudar(c.dono, c.orgId, c.equipe.modelista, "modelista", { moldes: true, encaixe: true, pagamentos: false })).access).toEqual({});
    expect((await mudar(c.dono, c.orgId, c.equipe.modelista, "modelista", { colecao: false })).access).toEqual({ colecao: false, producao: false });
  });
});

describe("quem muda os acessos", () => {
  it("dono e admin; o admin não mexe no dono nem nomeia dono; ninguém mais", async () => {
    const c = await cenario();
    const { admin, modelista, estilista, leitura } = c.equipe;
    expect((await mudar(admin, c.orgId, modelista, "modelista", { encaixe: false })).access).toEqual({ encaixe: false });
    await expect(mudar(admin, c.orgId, c.dono, "admin")).rejects.toThrow(/Só o dono muda ou nomeia/);
    await expect(mudar(admin, c.orgId, modelista, "owner")).rejects.toThrow(/Só o dono muda ou nomeia/);
    for (const u of [modelista, estilista, leitura]) await expect(mudar(u, c.orgId, u, "admin")).rejects.toThrow(/Só o dono e os admins/);
    await expect(as(db, null, (q) => q.query("select public.set_member_access($1, $2, 'admin')", [c.orgId, modelista.id]))).rejects.toThrow(/permission denied/);
    await expect(mudar(c.dono, c.orgId, c.dono, "admin")).rejects.toThrow(/pelo menos um owner/);
    expect((await mudar(c.dono, c.orgId, modelista, "owner")).role).toBe("owner");
  });

  it("cada um lê o próprio papel e acessos (é o que as telas usam)", async () => {
    const c = await cenario();
    await mudar(c.dono, c.orgId, c.equipe.modelista, "modelista", { encaixe: false });
    const lido = await as(db, c.equipe.modelista, (q) =>
      q.query("select role, access from public.org_members where org_id = $1 and user_id = $2", [c.orgId, c.equipe.modelista.id]));
    expect(lido.rows).toEqual([{ role: "modelista", access: { encaixe: false } }]);
  });

  it("a organização B não alcança a A, e a coluna não se escreve direto", async () => {
    const a = await cenario();
    const b = await cenario();
    await expect(mudar(b.dono, a.orgId, a.equipe.modelista, "leitura")).rejects.toThrow(/Só o dono e os admins/);
    await expect(mudar(b.dono, b.orgId, a.equipe.modelista, "leitura")).rejects.toThrow(/Pessoa não encontrada/);
    await expect(convite(b.dono, a.orgId, "x@acessos.com", "modelista", { encaixe: false })).rejects.toThrow(/row-level security/);
    for (const u of [a.dono, a.equipe.modelista])
      await expect(as(db, u, (q) => q.query("update public.org_members set access = '{\"pagamentos\": true}' where org_id = $1", [a.orgId]))).rejects.toThrow(/permission denied/);
  });

  it("criar organizações vai junto; vazio não mexe; ninguém libera a si mesmo", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    expect((await mudar(c.dono, c.orgId, m, "modelista", {}, false)).can_create_orgs).toBe(false);
    expect((await mudar(c.dono, c.orgId, m, "modelista", { encaixe: false })).can_create_orgs).toBe(false);
    await expect(mudar(c.equipe.admin, c.orgId, c.equipe.admin, "admin", {}, false)).rejects.toThrow(/sua própria permissão/);
  });
});

describe("trocar o papel", () => {
  it("volta ao padrão do papel novo por qualquer caminho; na mesma chamada, os acessos escolhidos ficam", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    await mudar(c.dono, c.orgId, m, "modelista", { encaixe: false });
    await as(db, c.dono, (q) => q.query("update public.org_members set role = 'estilista' where org_id = $1 and user_id = $2", [c.orgId, m.id]));
    expect(await membro(c.orgId, m)).toEqual({ role: "estilista", access: {} });

    await mudar(c.dono, c.orgId, m, "estilista", { aprovacao: true });
    expect(await mudar(c.dono, c.orgId, m, "modelista", { encaixe: false, pagamentos: true })).toMatchObject({ role: "modelista", access: { encaixe: false, pagamentos: true } });

    const suporte = await pessoa("plataforma");
    await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [suporte.id]);
    await as(db, suporte, (q) => q.query("select public.platform_set_member_role($1, $2, 'estilista')", [c.orgId, m.id]));
    expect(await membro(c.orgId, m)).toEqual({ role: "estilista", access: {} });
  });
});

describe("convite com acessos", () => {
  const ver = (token: string) => as(db, null, async (q) => (await q.query<{ access: AccessDiff }>("select access from public.public_invite($1)", [token])).rows[0]!.access);

  it("mostra na tela do convite e chega na equipe", async () => {
    const c = await cenario();
    const nova = await pessoa("nova");
    const i = await convite(c.dono, c.orgId, nova.email, "modelista", { encaixe: false, pagamentos: true, aprovacao: true });
    expect(i.access).toEqual({ encaixe: false, pagamentos: true });
    expect(await ver(i.token)).toEqual(i.access);
    await aceitar(db, nova, i.token);
    expect(await membro(c.orgId, nova)).toEqual({ role: "modelista", access: i.access });
    expect(await pode(nova, c.orgId)).toMatchObject({ can_nest: false, can_pay_contractors: true, can_edit_patterns: true });
  });

  it("o que não vale mais é descartado, sem impedir a entrada", async () => {
    const c = await cenario();
    const nova = await pessoa("nova");
    const { token } = await convite(c.dono, c.orgId, nova.email, "estilista", { encaixe: true });
    // Como se a regra tivesse mudado depois: grava por baixo do gatilho.
    await db.exec("alter table public.invites disable trigger invites_access");
    await db.query("update public.invites set access = '{\"encaixe\": true, \"moldes\": true, \"antigo\": true}' where token = $1", [token]);
    await db.exec("alter table public.invites enable trigger invites_access");
    expect(await ver(token)).toEqual({ encaixe: true });
    await aceitar(db, nova, token);
    expect(await membro(c.orgId, nova)).toEqual({ role: "estilista", access: { encaixe: true } });
  });

  it("um valor antigo que a regra não permite mais também não vale para quem já está na equipe", async () => {
    const c = await cenario();
    await db.query("update public.org_members set access = '{\"moldes\": true, \"encaixe\": true}' where org_id = $1 and user_id = $2", [c.orgId, c.equipe.leitura.id]);
    expect(Object.values(await pode(c.equipe.leitura, c.orgId))).toEqual(FUNCOES.map(() => false));
  });
});

describe("cobrança e registro", () => {
  it("personalizar não muda os assentos", async () => {
    const c = await cenario();
    const assentos = async () => (await db.query("select * from private.team_seats($1, 'confeccao')", [c.orgId])).rows[0];
    const antes = await assentos();
    expect(antes).toEqual({ full_seats: 3, stylist_seats: 1 });
    await mudar(c.dono, c.orgId, c.equipe.estilista, "estilista", { encaixe: true, aprovacao: true, pagamentos: true });
    await mudar(c.dono, c.orgId, c.equipe.modelista, "modelista", { colecao: false, encaixe: false, aprovacao: false });
    expect(await assentos()).toEqual(antes);
  });

  it("toda mudança fica na atividade, com quem mudou, o antes e o depois; gravar igual não registra", async () => {
    const c = await cenario();
    const m = c.equipe.modelista;
    await mudar(c.equipe.admin, c.orgId, m, "modelista", { encaixe: false });
    await mudar(c.equipe.admin, c.orgId, m, "modelista", { encaixe: false });
    await convite(c.dono, c.orgId, "comacessos@acessos.com", "modelista", { pagamentos: true });
    const log = await as(db, c.dono, async (q) =>
      (
        await q.query<{ action: string; user_id: string; entity_id: string; meta: Record<string, unknown> }>(
          "select action, user_id, entity_id, meta from public.activity_log where org_id = $1 and (action = 'acessos_mudaram' or meta ? 'acessos') order by id",
          [c.orgId],
        )
      ).rows,
    );
    expect(log).toEqual([
      { action: "acessos_mudaram", user_id: c.equipe.admin.id, entity_id: m.id, meta: { papel: "modelista", de: {}, para: { encaixe: false } } },
      { action: "convite_criado", user_id: c.dono.id, entity_id: expect.any(String), meta: { papel: "modelista", acessos: { pagamentos: true } } },
    ]);
  });
});
