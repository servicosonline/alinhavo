import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";
import { keepFormOnFailure, NO_CONNECTION } from "./form-connection";

const fd = new FormData();

describe("formulário sem resposta do servidor", () => {
  it("a falha de rede vira aviso no formulário, em vez de derrubar a página", async () => {
    const action = keepFormOnFailure(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await action(undefined, fd)).toEqual({ error: NO_CONNECTION });
  });

  it("a resposta da ação passa como veio, com o estado de antes e os campos", async () => {
    const action = keepFormOnFailure(async (prev, data) => ({ ok: `${prev?.ok} ${data === fd}` }));
    expect(await action({ ok: "antes" }, fd)).toEqual({ ok: "antes true" });
  });

  it("o redirecionamento da sessão que caiu segue", async () => {
    const action = keepFormOnFailure(async () => redirect("/entrar"));
    await expect(action(undefined, fd)).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
  });
});
