import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { loadDiaryAdjustments } = await import("./fitting-proofs-read");

/** Só as leituras: cada tabela responde vazio, e `product_fittings`, o que o caso diz. */
const client = (proofs: { data: unknown; error: { code: string } | null }) => {
  const answer = (table: string) => {
    const q = { select: () => q, eq: () => q, then: (ok: (v: unknown) => unknown) => Promise.resolve(table === "product_fittings" ? proofs : { data: [], error: null }).then(ok) };
    return q;
  };
  return { from: answer } as unknown as Parameters<typeof loadDiaryAdjustments>[0];
};

describe("o que cada prova provou", () => {
  it("lê a versão e a lavagem", async () => {
    const read = await loadDiaryAdjustments(client({ data: [{ id: "f1", pattern_version: 2, pilot_washed: true }], error: null }), "o", "p");
    expect(read).toMatchObject({ failed: false, proven: { f1: { version: 2, washed: true } } });
  });

  it("banco de antes da migração: o diário abre, sem a versão; outro erro é falha de leitura", async () => {
    expect(await loadDiaryAdjustments(client({ data: null, error: { code: "42703" } }), "o", "p")).toMatchObject({ failed: false, proven: {} });
    expect(await loadDiaryAdjustments(client({ data: null, error: { code: "57014" } }), "o", "p")).toMatchObject({ failed: true });
  });
});
