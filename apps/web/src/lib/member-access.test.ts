import { describe, expect, it } from "vitest";
import type { TeamRole } from "./invite-price";
import {
  ACCESS_KEYS,
  accessDiff,
  accessExceptions,
  accessKeysFor,
  accessRule,
  accessSummary,
  canEditPatterns,
  canEditProducts,
  canManageLots,
  canManageProduction,
  canNest,
  canPayContractors,
  canRequestApproval,
  canSeeValues,
  canSeeContractorMoney,
  parseAccessField,
  readAccess,
  roleCan,
  roleFor,
  accessToSend,
  toggleAccess,
  type AccessDiff,
} from "./member-access";
import { planAllows, PLANS } from "./plans";

describe("acessos por pessoa", () => {
  it("desligar um acesso desliga o que depende dele", () => {
    expect(roleCan("modelista", { colecao: false }, "producao")).toBe(false);
    expect(accessDiff("modelista", { colecao: false })).toEqual({ colecao: false, producao: false });
    expect(roleCan("estilista", { producao: false, pagamentos: true }, "pagamentos")).toBe(false);
  });

  it("o papel vence a diferença no mínimo e no bloqueado", () => {
    expect(roleCan("modelista", { moldes: false }, "moldes")).toBe(true);
    expect(roleCan("estilista", { moldes: true }, "moldes")).toBe(false);
    expect(accessDiff("leitura", { colecao: true, encaixe: true })).toEqual({});
    expect(accessDiff("admin", { encaixe: false })).toEqual({});
  });

  it("só guarda o que foge do padrão", () => {
    expect(accessDiff("modelista", { encaixe: true, pagamentos: false })).toEqual({});
    expect(accessDiff("estilista", { encaixe: true, producao: true })).toEqual({ encaixe: true });
  });

  it("lê o banco sem confiar no formato", () => {
    expect(readAccess({ encaixe: false, producao: "sim", outro: true })).toEqual({ encaixe: false });
    expect(readAccess(null)).toEqual({});
    expect(readAccess([true])).toEqual({});
  });
});

const ROLES: TeamRole[] = ["owner", "admin", "modelista", "estilista", "leitura"];
const who = (role: TeamRole, access: AccessDiff = {}) => ({ role, access });

describe("o que as telas liberam", () => {
  it("sem personalizar, é igual ao que cada papel já fazia, em todo plano", () => {
    for (const { id: plan } of PLANS) {
      for (const role of ROLES) {
        const m = who(role);
        const boss = role === "owner" || role === "admin";
        const patterns = boss || role === "modelista";
        const products = patterns || role === "estilista";
        expect(canEditPatterns(m)).toBe(patterns);
        expect(canEditProducts(m, plan)).toBe(products && planAllows(plan, "colecao"));
        expect(canManageLots(m, plan)).toBe(products && planAllows(plan, "colecao"));
        expect(canManageProduction(m, plan)).toBe(products && planAllows(plan, "producao"));
        expect(canNest(m, plan)).toBe(patterns && planAllows(plan, "encaixe"));
        expect(canRequestApproval(m)).toBe(patterns);
        expect(canSeeContractorMoney(m)).toBe(boss);
        expect(canPayContractors(m, plan)).toBe(boss && planAllows(plan, "producao"));
      }
    }
    expect(canEditPatterns(null)).toBe(false);
  });

  it("cada opcional desligado fecha só a sua área, e o ligado abre", () => {
    expect(canNest(who("modelista", { encaixe: false }), "confeccao")).toBe(false);
    expect(canEditPatterns(who("modelista", { encaixe: false }))).toBe(true);
    expect(canRequestApproval(who("modelista", { aprovacao: false }))).toBe(false);
    const semProducao = who("estilista", { producao: false });
    expect(canManageLots(semProducao, "confeccao")).toBe(false);
    expect(canEditProducts(semProducao, "confeccao")).toBe(true);
    expect(canNest(who("estilista", { encaixe: true }), "confeccao")).toBe(true);
    expect(canPayContractors(who("estilista", { pagamentos: true }), "confeccao")).toBe(true);
  });
});

describe("ver valores", () => {
  it("dono, admin, modelista e estilista começam com o acesso; em Só leitura é o único opcional", () => {
    expect(ROLES.filter((r) => canSeeValues(who(r)))).toEqual(["owner", "admin", "modelista", "estilista"]);
    expect(canSeeValues(who("leitura", { valores: true }))).toBe(true);
    expect(canSeeValues(who("estilista", { valores: false }))).toBe(false);
    expect(canSeeValues(who("admin", { valores: false }))).toBe(true);
    expect(canSeeValues(null)).toBe(false);
    expect(ACCESS_KEYS.filter((k) => accessRule("leitura", k) !== "bloqueado")).toEqual(["valores"]);
  });

  it("pagamentos pede também este acesso", () => {
    expect(canSeeContractorMoney(who("estilista", { pagamentos: true, valores: false }))).toBe(false);
    expect(toggleAccess("modelista", { pagamentos: true }, "valores", false)).toEqual({ valores: false });
    expect(toggleAccess("modelista", { valores: false }, "pagamentos", true)).toEqual({ pagamentos: true });
  });

  it("aparece em todos os planos e nos resumos", () => {
    for (const plan of ["gratis", "modelista", "confeccao"] as const) expect(accessKeysFor(plan)).toContain("valores");
    expect(accessExceptions("leitura", { valores: true })).toBe("com valores");
    expect(accessExceptions("estilista", { valores: false })).toBe("sem valores");
    expect(accessSummary("leitura", { valores: true })).toBe("Só ver e comentar, com os valores");
  });

  it("o formulário diz sempre ligado ou desligado, e o servidor não inventa quando falta", () => {
    expect(accessToSend("leitura", {})).toEqual({ valores: false });
    expect(accessToSend("estilista", {})).toEqual({ valores: true });
    expect(accessToSend("modelista", { valores: false, encaixe: false })).toEqual({ valores: false, encaixe: false });
    expect(accessToSend("admin", {})).toEqual({});
    for (const r of ["modelista", "estilista", "leitura"] as const)
      for (const valores of [true, false]) expect(parseAccessField(r, JSON.stringify(accessToSend(r, { valores })))).toEqual({ valores });
    expect(parseAccessField("estilista", '{"encaixe":true}')).toEqual({ encaixe: true });
    expect(parseAccessField("leitura", '{"valores":true}')).toEqual({ valores: true });
    expect(parseAccessField("estilista", '{"valores":false,"encaixe":true}')).toEqual({ valores: false, encaixe: true });
  });
});

describe("as caixas de acessos", () => {
  it("ligar traz o que o acesso pede; desligar tira o que depende dele", () => {
    expect(toggleAccess("modelista", {}, "colecao", false)).toEqual({ colecao: false, producao: false });
    expect(toggleAccess("modelista", { colecao: false, producao: false }, "pagamentos", true)).toEqual({ pagamentos: true });
    expect(toggleAccess("estilista", { pagamentos: true }, "producao", false)).toEqual({ producao: false });
    expect(toggleAccess("modelista", { encaixe: false }, "encaixe", true)).toEqual({});
  });

  it("não liga o que o papel não tem", () => {
    expect(toggleAccess("leitura", {}, "encaixe", true)).toEqual({});
    expect(toggleAccess("estilista", {}, "moldes", true)).toEqual({});
  });

  it("o papel sugerido tem mesmo o acesso", () => {
    for (const k of ACCESS_KEYS) expect(accessRule(roleFor(k), k)).not.toBe("bloqueado");
  });

  it("só mostra o que o plano tem", () => {
    expect(accessKeysFor("confeccao")).toEqual([...ACCESS_KEYS]);
    expect(accessKeysFor("modelista")).toEqual(["moldes", "aprovacao", "valores"]);
    expect(accessKeysFor("gratis")).toEqual(["moldes", "valores"]);
  });

  it("resume em palavras", () => {
    expect(accessSummary("modelista", {})).toBe("Moldes, coleções, aprovação, encaixe, produção e valores");
    expect(accessSummary("leitura", {})).toBe("Só ver e comentar");
    expect(accessExceptions("modelista", { encaixe: false, pagamentos: true })).toBe("sem encaixe · com pagamentos");
    expect(accessExceptions("modelista", {})).toBeNull();
  });

  it("lê o campo do formulário sem confiar nele", () => {
    expect(parseAccessField("modelista", '{"encaixe":false,"moldes":false}')).toEqual({ encaixe: false });
    expect(parseAccessField("leitura", '{"encaixe":true}')).toEqual({});
    expect(parseAccessField("modelista", "{quebrado")).toEqual({});
    expect(parseAccessField("modelista", null)).toEqual({});
  });
});
