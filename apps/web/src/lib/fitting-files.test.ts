import { describe, expect, it, vi } from "vitest";
import { discardFittingFiles, removeFittingFiles } from "./fitting-files";

function fake(found: { data: unknown; error: unknown }, removeError: unknown = null) {
  const remove = vi.fn(async () => ({ error: removeError }));
  const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => found };
  return { client: { from: () => chain, storage: { from: () => ({ remove }) } }, remove };
}

describe("arquivos de um envio sem confirmação", () => {
  it("apaga só quando a prova certamente não existe", async () => {
    const f = fake({ data: null, error: null });
    expect(await discardFittingFiles(f.client, "id", ["a"])).toBe("livre");
    expect(f.remove).toHaveBeenCalledWith(["a"]);
  });

  it("prova gravada ou consulta que falhou: os arquivos ficam", async () => {
    for (const [found, outcome] of [
      [{ data: { id: "id" }, error: null }, "registrada"],
      [{ data: null, error: { message: "caiu" } }, "sem-resposta"],
    ] as const) {
      const f = fake(found);
      expect(await discardFittingFiles(f.client, "id", ["a"])).toBe(outcome);
      expect(f.remove).not.toHaveBeenCalled();
    }
  });

  it("diz quando o armazenamento não apagou", async () => {
    expect(await removeFittingFiles(fake({ data: null, error: null }, { message: "x" }).client, ["a"])).toBe(false);
  });
});
