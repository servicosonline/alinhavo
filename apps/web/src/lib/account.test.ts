import { describe, expect, it } from "vitest";
import { cleanName, displayName, initials, onboardingSteps, planName, readTrack, stepsTrack, trialNotice, type OnboardingProgress, type OnboardingStep, welcomeNote } from "./account";

describe("perfil", () => {
  it("nome aparado, com limite; vazio vira null", () => {
    expect(cleanName("  Ana   Maria ", 60)).toEqual({ ok: true, value: "Ana Maria" });
    expect(cleanName("", 60)).toEqual({ ok: true, value: null });
    expect(cleanName("x".repeat(61), 60)).toEqual({ ok: false });
  });

  it("como chamar a pessoa e as iniciais", () => {
    expect(displayName({ first_name: "Ana", last_name: "Lima" }, "a@b.com")).toBe("Ana Lima");
    expect(displayName({ first_name: null, last_name: null }, "rita.costa@b.com")).toBe("rita.costa");
    expect(displayName(null, null)).toBe("Você");
    expect(initials("Ana Maria Lima")).toBe("AL");
    expect(initials("rita")).toBe("R");
  });
});

describe("aviso do teste grátis", () => {
  it("conta os dias e avisa mais forte no fim", () => {
    expect(trialNotice({ plan_id: "confeccao", status: "trial", days_left: 12 })).toEqual({ tone: "info", text: "Teste grátis: faltam 12 dias." });
    expect(trialNotice({ plan_id: "confeccao", status: "trial", days_left: 1 })).toEqual({ tone: "alerta", text: "Teste grátis: falta 1 dia." });
    expect(trialNotice({ plan_id: "confeccao", status: "vencida", days_left: null, trial_ends_at: null })?.text).toMatch(/já foi usado em outra organização/);
    expect(trialNotice({ plan_id: "confeccao", status: "vencida", days_left: null, trial_ends_at: "2026-11-01T00:00:00Z" })?.text).toMatch(/terminou/);
    expect(trialNotice({ plan_id: "confeccao", status: "trial", days_left: 0 })?.tone).toBe("alerta");
    expect(trialNotice({ plan_id: "confeccao", status: "vencida", days_left: 0 })?.text).toMatch(/terminou/);
  });

  it("pagamento atrasado: até quando o plano vale e, depois, o Grátis (sem falar em teste)", () => {
    const due = "2027-01-06T02:00:00Z"; // 23h do dia 5 em Brasília
    expect(trialNotice({ plan_id: "confeccao", status: "ativa", days_left: null, payment_due_at: due })).toEqual({ tone: "alerta", text: "O pagamento não passou: o plano vale até 05/01." });
    const depois = trialNotice({ plan_id: "confeccao", status: "vencida", days_left: null, trial_ends_at: null, payment_due_at: due })!;
    expect(depois.text).toMatch(/pagamento não entrou.*Grátis/);
    expect(depois.text).not.toMatch(/teste/i);
  });

  it("ano pago no Pix: avisa a partir de 30 dias, mais forte nos últimos 7, e depois diz que venceu (sem falar em teste)", () => {
    const pix = { plan_id: "confeccao", status: "ativa" as const, days_left: null, paid_until: "2028-03-09" };
    expect(trialNotice(pix, "2028-02-07")).toBeNull();
    expect(trialNotice(pix, "2028-02-08")).toEqual({ tone: "info", text: "O ano pago no Pix vence em 30 dias, em 09/03/2028. Ele não renova sozinho." });
    expect(trialNotice(pix, "2028-03-02")?.tone).toBe("alerta");
    expect(trialNotice(pix, "2028-03-08")?.text).toMatch(/vence amanhã/);
    expect(trialNotice(pix, "2028-03-09")?.text).toMatch(/vence hoje/);
    const depois = trialNotice({ ...pix, status: "vencida" }, "2028-03-10")!;
    expect(depois.text).toMatch(/venceu em 09\/03\/2028.*Grátis/);
    expect(depois.text).not.toMatch(/teste/i);
  });

  it("plano em dia ou cortesia não aparece", () => {
    expect(trialNotice({ plan_id: "confeccao", status: "ativa", days_left: null })).toBeNull();
    expect(trialNotice({ plan_id: "confeccao", status: "cortesia", days_left: null })).toBeNull();
    expect(trialNotice(null)).toBeNull();
  });

  it("nome do plano vem de lib/plans.ts", () => {
    expect(planName("confeccao")).toBe("Confecção");
    expect(planName("desconhecido")).toBe("desconhecido");
  });
});

describe("primeiros passos", () => {
  const nada: OnboardingProgress = {
    has_profile: false,
    has_org: false,
    has_pattern: false,
    has_prova: false,
    has_approval: false,
    has_invite: false,
    has_minute_cost: false,
    has_collection: false,
    has_colorway: false,
    has_fitting: false,
    has_cut_order: false,
  };
  const org = { orgId: "org-1" };
  const href = (steps: OnboardingStep[], id: string) => steps.find((s) => s.id === id)!.href;

  it("sem escolha, os passos de sempre, na ordem e marcados pelo progresso", () => {
    const s = onboardingSteps({ ...nada, has_profile: true, has_collection: true }, org);
    expect(s.map((x) => x.id)).toEqual(["has_profile", "has_org", "has_collection", "has_pattern", "has_prova", "has_approval", "has_cut_order", "has_invite", "has_minute_cost"]);
    expect(s.filter((x) => x.done).map((x) => x.id)).toEqual(["has_profile", "has_collection"]);
    expect(href(s, "has_pattern")).toBe("/painel/org-1/moldes");
    // Custo-minuto leva às Configurações da primeira organização (Fase 11.4).
    expect(href(s, "has_minute_cost")).toBe("/painel/org-1/configuracoes#custo-minuto");
  });

  it("plano sem coleção: sem os passos que a pessoa não teria como marcar", () => {
    const ids = onboardingSteps(nada, org, { collection: false }).map((x) => x.id);
    expect(ids).toEqual(["has_profile", "has_org", "has_pattern", "has_prova", "has_approval", "has_invite", "has_minute_cost"]);
  });

  it("sem organização, os passos que dependem dela levam ao painel", () => {
    expect(href(onboardingSteps(nada, { orgId: null }), "has_pattern")).toBe("/painel");
    const estilista = onboardingSteps(nada, { orgId: null }, { track: "estilista" });
    expect([href(estilista, "has_collection"), href(estilista, "has_colorway")]).toEqual(["/painel", "/painel"]);
  });

  it("estilista: coleção, cores, prova e ordem de corte; com a organização dela, também criar e convidar", () => {
    const quatro = ["has_collection", "has_colorway", "has_fitting", "has_cut_order"];
    expect(onboardingSteps(nada, org, { track: "estilista" }).map((x) => x.id)).toEqual(["has_profile", "has_org", ...quatro, "has_invite"]);
    expect(onboardingSteps(nada, org, { track: "estilista", team: false }).map((x) => x.id)).toEqual(["has_profile", ...quatro]);
  });

  it("os passos da peça abrem a peça na aba certa; sem peça, as coleções", () => {
    const sem = onboardingSteps(nada, org, { track: "estilista" });
    expect(href(sem, "has_colorway")).toBe("/painel/org-1/colecoes");
    const com = onboardingSteps(nada, { orgId: "org-1", product: { id: "p-9", orgId: "org-2" } }, { track: "estilista" });
    expect(href(com, "has_colorway")).toBe("/painel/org-2/produtos/p-9?aba=producao");
    expect(href(com, "has_fitting")).toBe("/painel/org-2/produtos/p-9?aba=provas");
    expect(href(com, "has_cut_order")).toBe("/painel/org-2/produtos/p-9?aba=producao");
    expect(href(com, "has_collection")).toBe("/painel/org-1/colecoes");
  });

  it("app antes da migração: a coluna que não veio é passo por fazer", () => {
    expect(onboardingSteps({ has_profile: true }, org, { track: "estilista" }).filter((x) => x.done).map((x) => x.id)).toEqual(["has_profile"]);
  });
});

describe("caminho dos primeiros passos", () => {
  it("quem só é estilista fica no caminho dela, qualquer que seja a escolha guardada", () => {
    expect(stepsTrack(["estilista"], null)).toEqual({ track: "estilista", canSwitch: false });
    expect(stepsTrack(["estilista", "leitura"], "molde")).toEqual({ track: "estilista", canSwitch: false });
  });

  it("dono, admin e modelista ficam nos passos de sempre e podem trocar", () => {
    for (const role of ["owner", "admin", "modelista"]) expect(stepsTrack([role], null)).toEqual({ track: "molde", canSwitch: true });
    expect(stepsTrack(["owner"], "estilista")).toEqual({ track: "estilista", canSwitch: true });
    expect(stepsTrack(["owner", "estilista"], null)).toEqual({ track: "molde", canSwitch: true });
  });

  it("só leitura (ou sem organização) vê o de sempre, sem trocar", () => {
    expect(stepsTrack(["leitura"], null)).toEqual({ track: "molde", canSwitch: false });
    expect(stepsTrack([], null)).toEqual({ track: "molde", canSwitch: false });
  });

  it("só os dois caminhos valem no endereço e no navegador", () => {
    expect(readTrack("estilista")).toBe("estilista");
    expect(readTrack("molde")).toBe("molde");
    for (const v of ["dono", "", undefined, ["estilista"]]) expect(readTrack(v)).toBeNull();
  });
});

describe("welcomeNote", () => {
  const org = (role: string, roleLabel: string) => ({ name: "Ateliê Norte", role, roleLabel });
  it("promete o teste só a quem não tem organização e tem direito a ele", () => {
    expect(welcomeNote({ org: null, canCreate: true, trialAvailable: true })).toContain("15 dias");
    expect(welcomeNote({ org: null, canCreate: true, trialAvailable: false })).toBeNull();
    expect(welcomeNote({ org: null, canCreate: false, trialAvailable: true })).toBeNull();
    expect(welcomeNote({ org: org("owner", "Dono"), canCreate: true, trialAvailable: true })).toBeNull();
  });
  it("diz a quem foi convidado onde está e com qual papel", () => {
    expect(welcomeNote({ org: org("estilista", "Estilista"), canCreate: true, trialAvailable: true })).toBe("Você está em Ateliê Norte, com o papel Estilista.");
  });
});
