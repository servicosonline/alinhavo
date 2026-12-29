import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { FOUNDER } from "../../apps/web/src/lib/plans";
import type { SeatClaim } from "../functions/stripe-assentos/handler";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

let db: PGlite;
let chefe: User;
beforeAll(async () => {
  db = await createDb();
  chefe = await createUser(db, "chefe@fundador.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [chefe.id]);
}, 60_000);
afterAll(async () => {
  await db?.close();
});

let seq = 0;
async function servico<T>(sql: string, args: unknown[]): Promise<T[]> {
  await db.exec("set role service_role");
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const cliente = async () => {
  const dono = await createUser(db, `fund${++seq}@w.com`);
  return { dono, orgId: (await novaOrg(db, dono, `Ateliê ${seq}`)).id, sub: `sub_${seq}` };
};
type Cliente = Awaited<ReturnType<typeof cliente>>;
const paga = (c: Cliente, o: { live?: boolean; status?: string; sub?: string } = {}) =>
  servico(
    `select public.apply_billing_subscription($1, 'customer.subscription.updated', clock_timestamp(), $2, $3, $4, 'cus_1', $5, 'confeccao', 'mensal', 'brl', 1, 0, now() + interval '1 month', false)`,
    [`evt_${++seq}`, o.live ?? true, c.orgId, o.sub ?? c.sub, o.status ?? "active"],
  );
const vaga = async (c: Cliente, live = true, u: User | null = c.dono) =>
  (await as(db, u, (q) => q.query<{ founder_number: number | null; founder_until: Date | null; founder_price: boolean }>("select * from public.billing_founder($1, $2)", [c.orgId, live]))).rows[0]!;
const avisos = async () => (await as(db, chefe, (q) => q.query<{ title: string; body: string }>("select title, body from public.my_notifications()"))).rows.filter((a) => a.title.startsWith("Cliente fundador"));

it("as regras do banco e as da página são as mesmas", async () => {
  const { rows } = await db.query<{ n: number; meses: boolean }>("select private.founder_slots() as n, private.founder_term() = make_interval(months => $1) as meses", [FOUNDER.meses]);
  expect(rows[0]).toEqual({ n: FOUNDER.clientes, meses: true });
});

it("vaga na ordem do primeiro pagamento, até a décima; a décima primeira paga o preço de tabela", async () => {
  // Teste do Stripe, pagamento recusado e cortesia não gastam vaga de verdade.
  const teste = await cliente();
  await paga(teste, { live: false });
  expect(await vaga(teste, false)).toMatchObject({ founder_number: 1, founder_price: true });
  const recusado = await cliente();
  await paga(recusado, { status: "incomplete" });
  const cortesia = await cliente();
  await db.query("update public.org_subscriptions set status = 'cortesia' where org_id = $1", [cortesia.orgId]);
  await paga(cortesia);
  for (const c of [teste, recusado, cortesia]) expect(await vaga(c)).toEqual({ founder_number: null, founder_until: null, founder_price: true });

  const todos: Cliente[] = [];
  for (let i = 0; i < FOUNDER.clientes; i++) {
    const c = await cliente();
    await paga(c);
    await paga(c); // O aviso seguinte não pega outra vaga.
    todos.push(c);
    expect(await vaga(c)).toMatchObject({ founder_number: i + 1, founder_price: true });
  }
  const { rows } = await db.query<{ ok: boolean }>("select bool_and(until = since + interval '12 months') as ok from public.billing_founders");
  expect(rows[0]!.ok).toBe(true);

  const tarde = await cliente();
  expect(await vaga(tarde)).toMatchObject({ founder_price: false });
  await paga(tarde);
  expect(await vaga(tarde)).toEqual({ founder_number: null, founder_until: null, founder_price: false });

  const lista = await avisos();
  expect(lista).toHaveLength(FOUNDER.clientes);
  expect(lista.filter((a) => a.body.includes("última vaga")).map((a) => a.title)).toEqual(["Cliente fundador 10 de 10"]);
  expect((await as(db, chefe, (q) => q.query("select * from public.platform_founders()"))).rows).toHaveLength(FOUNDER.clientes);

  // Cancelou e voltou: a mesma vaga e o mesmo prazo.
  const volta = todos[2]!;
  const antes = await vaga(volta);
  await paga(volta, { status: "canceled" });
  await paga(volta, { sub: "sub_nova" });
  expect(await vaga(volta)).toEqual(antes);

  // Organização apagada: a vaga continua ocupada.
  await paga(todos[3]!, { status: "canceled" });
  await as(db, todos[3]!.dono, (q) => q.query("delete from public.orgs where id = $1", [todos[3]!.orgId]));
  expect(await vaga(tarde)).toMatchObject({ founder_price: false });

  // A Estilista que entra: fundador no prazo sim; fora do prazo e quem não é, não.
  const vencido = todos[4]!;
  await db.query("update public.billing_founders set until = now() where org_id = $1", [vencido.orgId]);
  expect(await vaga(vencido)).toMatchObject({ founder_number: 5, founder_price: false });
  for (const c of [todos[5]!, vencido, tarde]) await entrarComo(db, c.dono, c.orgId, await createUser(db, `est${++seq}@w.com`), "estilista");
  const pedidos = await servico<SeatClaim>("select * from public.claim_seat_syncs(true)", []);
  expect(Object.fromEntries(pedidos.map((p) => [p.org_id, p.founder]))).toEqual({ [todos[5]!.orgId]: true, [vencido.orgId]: false, [tarde.orgId]: false });
}, 60_000);

it("só o dono vê a vaga da organização; só a plataforma vê todas; ninguém lê nem escreve a tabela", async () => {
  const c = await cliente();
  const admin = await createUser(db, "admin@fundador.com");
  await entrarComo(db, c.dono, c.orgId, admin, "admin");
  await expect(vaga(c, true, admin)).rejects.toThrow(/Só o dono/);
  await expect(vaga(c, true, null)).rejects.toThrow(/permission denied/);
  await expect(as(db, c.dono, (q) => q.query("select * from public.platform_founders()"))).rejects.toThrow(/superadmin/);
  for (const u of [c.dono, chefe, null]) {
    await expect(as(db, u, (q) => q.query("select * from public.billing_founders"))).rejects.toThrow(/permission denied/);
    await expect(as(db, u, (q) => q.query("insert into public.billing_founders (livemode, number, until) values (true, 11, now())"))).rejects.toThrow(/permission denied/);
    await expect(as(db, u, (q) => q.query("select * from public.claim_seat_syncs(true)"))).rejects.toThrow(/permission denied/);
  }
});
