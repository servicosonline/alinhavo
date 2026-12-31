import { expect, it } from "vitest";
import { openWithoutTerms } from "./terms-open";

it("conta, assinatura e suporte abrem sem o aceite; o resto do painel, não", () => {
  for (const p of ["/painel/conta", "/painel/suporte", "/painel/suporte/abc", "/painel/123/assinar"]) expect(openWithoutTerms(p), p).toBe(true);
  for (const p of ["/painel", "/painel/123", "/painel/123/moldes", "/painel/contas", "/painel/123/x/assinar"]) expect(openWithoutTerms(p), p).toBe(false);
});
