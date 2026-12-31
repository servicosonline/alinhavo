import { describe, expect, it } from "vitest";
import { callbackUrl, googleLoginOn, loginError } from "./google-login";
import { safeNext } from "./safe-next";

describe("entrar com o Google", () => {
  it("só aparece quando está ligado de propósito", () => {
    expect(googleLoginOn("1")).toBe(true);
    for (const v of ["", "0", "true", undefined]) expect(googleLoginOn(v ?? "")).toBe(false);
  });

  it("o destino (convite, passos da estilista) vai e volta inteiro", () => {
    for (const next of ["/convite/abc", "/painel?passos=estilista", "/painel/conta?senha=nova#senha"]) {
      const url = new URL(callbackUrl("https://x.test", next));
      expect(url.pathname).toBe("/auth/callback");
      expect(safeNext(url.searchParams.get("next"))).toBe(next);
      expect(loginError(url.searchParams.get("via"))).toBe("google");
    }
  });

  it("o link do e-mail continua com o aviso dele", () => {
    expect(loginError(null)).toBe("link");
  });
});
