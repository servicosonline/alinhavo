/**
 * Regras da conta: nome do perfil, aviso do teste grátis e os primeiros passos (onboarding).
 * Puras: a tela e as ações usam; o banco confere de novo o que é dele.
 */
import { formatDay, todayInBrazil } from "./collection";
import { planById, type PlanId } from "./plans";

export type SubscriptionStatus = "trial" | "ativa" | "vencida" | "cancelada" | "cortesia";

/** Nome ou sobrenome: espaços aparados, 1 a `max` letras; vazio vira null. */
export function cleanName(text: unknown, max: number): { ok: true; value: string | null } | { ok: false } {
  const s = String(text ?? "").trim().replace(/\s+/g, " ");
  if (!s) return { ok: true, value: null };
  return s.length <= max ? { ok: true, value: s } : { ok: false };
}

/** Como chamar a pessoa: nome e sobrenome, só o nome, ou o começo do e-mail. */
export function displayName(profile: { first_name: string | null; last_name: string | null } | null, email: string | null | undefined): string {
  const nome = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim();
  return nome || (email ? email.split("@")[0]! : "Você");
}

/** Iniciais para o avatar sem foto ("Ana Lima" → "AL"). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1]![0] : "")).toUpperCase();
}

export interface PlanStatus {
  plan_id: string;
  status: SubscriptionStatus;
  days_left: number | null;
  /** Fim do teste; `null` = a organização nasceu sem teste (a pessoa já tinha usado o dela). */
  trial_ends_at?: string | null;
  /** Pagamento atrasado: até quando o plano vale (ou valeu); `null` = em dia. */
  payment_due_at?: string | null;
  /** Ano pago no Pix: o último dia pago (ou o dia em que venceu); `null` = não é Pix. */
  paid_until?: string | null;
}

/** A partir de quantos dias a barra avisa que o ano pago no Pix vai vencer. */
export const PIX_NOTICE_DAYS = 30;

/** Tolerância do pagamento que falha (a mesma de `private.payment_grace` no banco). */
export const PAYMENT_GRACE_DAYS = 15;

const diaMes = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/**
 * O aviso do plano na barra da organização. `null` = nada a avisar (plano pago em dia ou cortesia).
 * Teste vencido, pagamento atrasado além da tolerância ou plano cancelado cai no Grátis (`effectivePlan` em plans.ts): o aviso diz o que mudou.
 */
export function trialNotice(s: PlanStatus | null, today = todayInBrazil()): { tone: "info" | "alerta"; text: string } | null {
  if (!s) return null;
  if (s.paid_until && s.status === "ativa") {
    const left = Math.round((Date.parse(s.paid_until) - Date.parse(today)) / 86_400_000);
    if (left > PIX_NOTICE_DAYS) return null;
    const when = left <= 0 ? "vence hoje" : left === 1 ? "vence amanhã" : `vence em ${left} dias, em ${formatDay(s.paid_until)}`;
    return { tone: left <= 7 ? "alerta" : "info", text: `O ano pago no Pix ${when}. Ele não renova sozinho.` };
  }
  if (s.paid_until && s.status === "vencida") {
    return { tone: "alerta", text: `O ano pago no Pix venceu em ${formatDay(s.paid_until)}: a organização está no plano Grátis. O que já foi feito continua à vista.` };
  }
  if (s.status === "trial") {
    const d = s.days_left ?? 0;
    if (d <= 0) return { tone: "alerta", text: "O teste grátis termina hoje." };
    return { tone: d <= 3 ? "alerta" : "info", text: d === 1 ? "Teste grátis: falta 1 dia." : `Teste grátis: faltam ${d} dias.` };
  }
  if (s.status === "ativa" && s.payment_due_at) {
    return { tone: "alerta", text: `O pagamento não passou: o plano vale até ${diaMes.format(new Date(s.payment_due_at))}.` };
  }
  if (s.status === "vencida" && s.payment_due_at) {
    return { tone: "alerta", text: "O pagamento não entrou: a organização está no plano Grátis. O que já foi feito continua à vista." };
  }
  if (s.status === "vencida") {
    // Sem prazo: a organização nasceu sem teste, porque a pessoa já usou o dela (um teste por pessoa).
    if (s.trial_ends_at === null)
      return { tone: "alerta", text: "O teste grátis já foi usado em outra organização sua: esta está no plano Grátis (1 molde, 1 pessoa)." };
    return { tone: "alerta", text: "O teste grátis terminou: a organização está no plano Grátis (1 molde, 1 pessoa). O que já foi feito continua à vista." };
  }
  if (s.status === "cancelada") return { tone: "alerta", text: "O plano foi cancelado: a organização está no plano Grátis. O que já foi feito continua à vista." };
  return null;
}

/** Nome do plano para a tela (o id vem do banco; desconhecido aparece como veio). */
export function planName(id: string): string {
  try {
    return planById(id as PlanId).nome;
  } catch {
    return id;
  }
}

export const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: "Teste grátis",
  ativa: "Ativo",
  vencida: "Vencido",
  cancelada: "Cancelado",
  cortesia: "Cortesia",
};

export interface OnboardingProgress {
  has_profile: boolean;
  has_org: boolean;
  has_pattern: boolean;
  has_prova: boolean;
  has_approval: boolean;
  has_invite: boolean;
  has_minute_cost: boolean;
  has_collection: boolean;
  has_colorway: boolean;
  has_fitting: boolean;
  has_cut_order: boolean;
}

/** Os dois caminhos dos primeiros passos: o de quem faz o molde (o de sempre) e o da estilista. */
export type StepsTrack = "molde" | "estilista";
/** A escolha fica no navegador (`?passos=` no /painel, guardado por `RememberSteps`): nada vai para o banco. */
export const STEPS_COOKIE = "alv_passos";
export const STEPS_DAYS = 30;

export const readTrack = (value: unknown): StepsTrack | null => (value === "molde" || value === "estilista" ? value : null);

/**
 * Qual caminho mostrar. Quem só é estilista nas organizações onde está fica no dela (não edita molde, não convida e
 * não vê o custo-minuto). Os outros escolhem; sem escolha, o de sempre. `canSwitch`: a tela oferece o outro.
 */
export function stepsTrack(roles: readonly string[], chosen: StepsTrack | null): { track: StepsTrack; canSwitch: boolean } {
  const working = roles.filter((r) => r !== "leitura");
  if (working.length > 0 && working.every((r) => r === "estilista")) return { track: "estilista", canSwitch: false };
  return { track: (working.length > 0 && chosen) || "molde", canSwitch: working.length > 0 };
}

export interface OnboardingStep {
  id: keyof OnboardingProgress;
  title: string;
  hint: string;
  done: boolean;
  /** Para onde o passo leva; `{org}` = a primeira organização, `{peca}` = a peça mais recente. */
  href: string;
}

type StepDef = Omit<OnboardingStep, "done">;

const PROFILE: StepDef = { id: "has_profile", title: "Complete o seu perfil", hint: "Nome e foto, para a equipe saber quem é quem.", href: "/painel/conta" };
const ORG: StepDef = { id: "has_org", title: "Crie a sua confecção ou ateliê", hint: "É onde ficam moldes, coleções e a equipe.", href: "/painel" };

const CUT_ORDER: StepDef = {
  id: "has_cut_order",
  title: "Gere a ordem de corte",
  hint: "Um PDF com um cartão por cor, para o corte e a facção.",
  href: "{peca}?aba=producao",
};

/** O caminho de sempre, na ordem do trabalho: da coleção à ordem de corte. */
const STEPS: StepDef[] = [
  PROFILE,
  ORG,
  { id: "has_collection", title: "Monte uma coleção", hint: "Os produtos, os prazos e o andamento de cada um, num lugar só.", href: "/painel/{org}/colecoes" },
  { id: "has_pattern", title: "Abra um molde", hint: "Comece de um exemplo (saia, calça ou conjunto) ou do zero.", href: "/painel/{org}/moldes" },
  { id: "has_prova", title: "Prove em 3D", hint: "Veja a peça vestida no corpo da sua tabela.", href: "/painel/{org}/moldes" },
  { id: "has_approval", title: "Peça uma aprovação", hint: "Mande o link para a cliente aprovar sem criar conta.", href: "/painel/{org}/moldes" },
  CUT_ORDER,
  { id: "has_invite", title: "Convide alguém da equipe", hint: "Modelista, estilista ou só leitura.", href: "/painel/{org}" },
  {
    id: "has_minute_cost",
    title: "Calcule o seu custo-minuto",
    hint: "Folha, despesas, costureiras e eficiência: com ele o romaneio avisa quando a facção recebe abaixo do custo.",
    href: "/painel/{org}/configuracoes#custo-minuto",
  },
];

const STYLIST_STEPS: StepDef[] = [
  { id: "has_collection", title: "Crie a coleção", hint: "E adicione nela a peça que mais deu trabalho na última.", href: "/painel/{org}/colecoes" },
  { id: "has_colorway", title: "Cadastre as cores da peça", hint: "Tecido, forro, zíper, viés e linha de cada cor, na aba Produção da peça.", href: "{peca}?aba=producao" },
  { id: "has_fitting", title: "Anote a última prova", hint: "O que ficou bom e o que falta ajustar, na aba Provas da peça.", href: "{peca}?aba=provas" },
  CUT_ORDER,
];

const INVITE_MODELER: StepDef = {
  id: "has_invite",
  title: "Convide a modelista",
  hint: "Ela trabalha no molde da mesma peça. Também dá para convidar só para leitura.",
  href: "/painel/{org}/configuracoes?aba=convidar",
};

/** Onde estão as peças: a mais recente da pessoa; sem peça, a lista de coleções. */
export type StepsTarget = { orgId: string | null; product?: { id: string; orgId: string } | null };

/**
 * Os passos na ordem, marcados pelo que a pessoa já fez. Sem organização, os que dependem dela levam ao painel. No
 * caminho de sempre, `collection: false` (plano sem coleção) tira os dois passos que a pessoa não teria como marcar. No
 * caminho da estilista, `team: false` (quem só é estilista) tira criar a organização e convidar, que não são dela.
 */
export function onboardingSteps(
  progress: Partial<OnboardingProgress>,
  { orgId, product = null }: StepsTarget,
  { track = "molde", team = true, collection = true }: { track?: StepsTrack; team?: boolean; collection?: boolean } = {},
): OnboardingStep[] {
  const steps = track === "molde" ? STEPS.filter((s) => collection || (s.id !== "has_collection" && s.id !== "has_cut_order")) : team ? [PROFILE, ORG, ...STYLIST_STEPS, INVITE_MODELER] : [PROFILE, ...STYLIST_STEPS];
  const href = (s: StepDef) => {
    if (s.href.startsWith("{peca}")) {
      if (product) return s.href.replace("{peca}", `/painel/${product.orgId}/produtos/${product.id}`);
      return orgId ? `/painel/${orgId}/colecoes` : "/painel";
    }
    if (!s.href.includes("{org}")) return s.href;
    return orgId ? s.href.replace("{org}", orgId) : "/painel";
  };
  // O app pode chegar antes da migração: coluna que ainda não veio é passo por fazer.
  return steps.map((s) => ({ ...s, done: progress[s.id] === true, href: href(s) }));
}

/** O que a Sartelia reúne, na ordem do trabalho. Não diz "você pode": o papel e o plano mudam o que cada um faz. */
export const WELCOME_AREAS: [title: string, text: string][] = [
  ["Criação", "coleção, produtos, cartela e prazos."],
  ["Modelagem", "molde, gradação e prova 3D no corpo da sua tabela."],
  ["Aprovação", "a cliente responde pelo link, sem criar conta."],
  ["Produção", "ficha técnica, encaixe, ordens de produção e facções."],
];

/**
 * A linha das boas-vindas que depende de quem chegou. O teste grátis só é prometido a quem ainda não tem
 * organização e tem direito a ele; quem entrou por convite lê onde está e com qual papel.
 */
export function welcomeNote({ org, canCreate, trialAvailable }: { org: { name: string; role: string; roleLabel: string } | null; canCreate: boolean; trialAvailable: boolean }): string | null {
  if (org) return org.role === "owner" ? null : `Você está em ${org.name}, com o papel ${org.roleLabel}.`;
  return canCreate && trialAvailable ? "Crie a sua confecção ou o seu ateliê e ganhe 15 dias com tudo liberado." : null;
}
