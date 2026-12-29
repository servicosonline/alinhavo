import { describe, expect, it } from "vitest";
import { PAGE_ROWS, readAll } from "./read-all";

type Row = { id: string };
/** Consulta falsa: ordena, corta no limite do servidor e conta como o PostgREST. */
function tabela(rows: Row[], { max = PAGE_ROWS, conta = true, falhaNa = 0 } = {}) {
  let pedidos = 0;
  const query = () => {
    let after = "";
    let limit = Infinity;
    const q = {
      gt: (_c: "id", v: string) => ((after = v), q),
      order: () => q,
      limit: (n: number) => ((limit = n), q),
      then: (ok: (v: { data: Row[] | null; error: { code: string } | null; count: number | null }) => unknown) => {
        pedidos++;
        if (pedidos === falhaNa) return ok({ data: null, error: { code: "57014" }, count: null });
        const rest = rows.filter((r) => r.id > after).sort((a, b) => (a.id < b.id ? -1 : 1));
        return ok({ data: rest.slice(0, Math.min(limit, max)), error: null, count: conta ? rest.length : null });
      },
    };
    return q as unknown as ReturnType<Parameters<typeof readAll<Row>>[0]>;
  };
  return { query, pedidos: () => pedidos };
}
const linhas = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: String(n - i).padStart(6, "0") }));

describe("ler todas as linhas", () => {
  it.each([
    [0, 1],
    [3, 1],
    [1000, 1],
    [1001, 2],
    [2500, 3],
  ])("%i linhas em %i pedido(s), sem repetir", async (n, pedidos) => {
    const t = tabela(linhas(n));
    const { data } = await readAll(t.query);
    expect(new Set(data!.map((r) => r.id)).size).toBe(n);
    expect(data).toHaveLength(n);
    expect(t.pedidos()).toBe(pedidos);
  });
  it("servidor que devolve menos do que se pede, ou que não conta, também vem inteiro", async () => {
    expect((await readAll(tabela(linhas(950), { max: 300 }).query)).data).toHaveLength(950);
    expect((await readAll(tabela(linhas(950), { max: 300, conta: false }).query)).data).toHaveLength(950);
  });
  it("falha na segunda página é falha, nunca lista pela metade", async () => {
    expect(await readAll(tabela(linhas(1500), { falhaNa: 2 }).query)).toEqual({ data: null, error: { code: "57014" } });
  });
});
