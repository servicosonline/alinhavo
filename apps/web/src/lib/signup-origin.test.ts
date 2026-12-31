import { describe, expect, it } from "vitest";
import { readTrack } from "./account";
import { readShowcase } from "./prova/showcase";
import { safeNext } from "./safe-next";
import { homeFor, readOrigin, SHOWCASE_HREF, signupHref, signupPitch } from "./signup-origin";

describe("de onde a pessoa veio até criar a conta", () => {
  it("só a lista fechada vale", () => {
    expect(readOrigin("estilistas")).toBe("estilistas");
    for (const v of ["confeccoes", "", undefined, ["estilistas"], "<b>"]) expect(readOrigin(v)).toBeNull();
  });

  it("sem origem, o endereço, o destino e o texto são os de sempre", () => {
    expect(signupHref()).toBe("/entrar?modo=criar");
    expect(homeFor(null)).toBe("/painel");
    expect(signupPitch(null, 15).demo.href).toBe("/experimentar");
  });

  it("sem origem, o texto fala com a confecção inteira, uma linha por área", () => {
    const { points } = signupPitch(null, 15);
    expect(points.flatMap((p) => (typeof p === "string" ? [] : [p.area]))).toEqual(["Criação", "Modelagem", "Corte", "Facção"]);
  });

  it("de /estilistas: fala do trabalho dela e chega ao painel com os passos dela, passando pelo safeNext", () => {
    const params = new URL(signupHref("estilistas"), "https://x.test").searchParams;
    expect(params.get("modo")).toBe("criar");
    const origin = readOrigin(params.get("de"));
    const pitch = signupPitch(origin, 15);
    expect(pitch.points.join(" ")).toMatch(/Coleção.*cor.*provas.*Ordem de corte.*15 dias/);
    // O molde e o encaixe não são da estilista: a tela não os promete.
    expect(pitch.points.join(" ")).not.toMatch(/molde|encaixe/i);
    const next = safeNext(undefined, homeFor(origin));
    expect(safeNext(next)).toBe(next); // vai e volta pelo formulário e pelo link do e-mail
    expect(readTrack(new URL(next, "https://x.test").searchParams.get("passos"))).toBe("estilista");
  });

  it("quem já tinha destino (um convite) continua indo para ele", () => {
    expect(safeNext("/convite/abc", homeFor("estilistas"))).toBe("/convite/abc");
  });

  it("a peça que a página abre no 3D é válida, no corpo realista, e leva a origem", () => {
    const params = Object.fromEntries(new URL(SHOWCASE_HREF, "https://x.test").searchParams);
    const s = readShowcase(params)!;
    expect(s.bodyKind).toBe("makehuman");
    expect(s.fabric).toBeDefined();
    expect(readOrigin(params.de)).toBe("estilistas");
  });
});
