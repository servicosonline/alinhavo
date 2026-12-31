import { describe, expect, it } from "vitest";
import { listNames, readAccountDeletion } from "./account-deletion";

const base = { status: null, run_at: null, block: null, orgs_deleted: ["Ateliê"], orgs_kept: [] };

describe("exclusão de conta", () => {
  it("lê o pedido correndo, o parado e o sem pedido", () => {
    expect(readAccountDeletion(base)).toEqual({ runAt: null, stopped: false, block: null, orgsDeleted: ["Ateliê"], orgsKept: [] });
    expect(readAccountDeletion({ ...base, status: "pendente", run_at: "2027-01-07T12:00:00Z" })?.runAt).toBe("2027-01-07T12:00:00Z");
    expect(readAccountDeletion({ ...base, status: "parada", run_at: "2027-01-07T12:00:00Z", block: "assinatura" })).toMatchObject({ runAt: null, stopped: true, block: "assinatura" });
  });

  it("não oferece a exclusão com resposta que não entende", () => {
    for (const x of [null, undefined, "x", {}, { ...base, block: "outro" }]) expect(readAccountDeletion(x)).toBeNull();
  });

  it("junta os nomes em português", () => {
    expect([listNames(["A"]), listNames(["A", "B"]), listNames(["A", "B", "C"])]).toEqual(["A", "A e B", "A, B e C"]);
  });
});
