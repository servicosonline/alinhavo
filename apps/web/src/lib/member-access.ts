/**
 * O que cada pessoa pode fazer na organização: o papel dá o mínimo e o padrão; quem convida liga e desliga o
 * resto (docs/21-plano-acessos-por-pessoa.md). Guarda-se só a diferença em relação ao papel. Puro.
 *
 * É a mesma tabela de `private.access_rule` no banco (migração 20261231110000_acesso_ver_valores.sql): mudou
 * uma, mude a outra (`supabase/tests-pglite/acessos.test.ts` compara). O plano vale por cima, à parte.
 */
import type { TeamRole } from "./invite-price";
import { planAllows, type PlanFeature, type PlanId } from "./plans";

export const ACCESS_KEYS = ["moldes", "colecao", "aprovacao", "encaixe", "producao", "valores", "pagamentos"] as const;
export type AccessKey = (typeof ACCESS_KEYS)[number];
/** Só o que foge do padrão do papel; vazio = igual ao papel. */
export type AccessDiff = Partial<Record<AccessKey, boolean>>;
/** minimo: sempre tem. ligado e desligado: o ponto de partida, dá para mudar. bloqueado: pede outro papel. */
export type AccessRule = "minimo" | "ligado" | "desligado" | "bloqueado";

export const ACCESS_NAME: Record<AccessKey, string> = {
  moldes: "Moldes e medidas",
  colecao: "Coleções e produtos",
  aprovacao: "Aprovação da cliente",
  encaixe: "Encaixe",
  producao: "Produção e facções",
  valores: "Ver valores",
  pagamentos: "Pagamentos às facções",
};

/** Produção pede coleções (criar a OP muda o status do produto) e pagamentos pede produção e ver valores. */
export const ACCESS_REQUIRES: Partial<Record<AccessKey, readonly AccessKey[]>> = { producao: ["colecao"], pagamentos: ["producao", "valores"] };

const every = (rule: AccessRule): Record<AccessKey, AccessRule> => ({
  moldes: rule,
  colecao: rule,
  aprovacao: rule,
  encaixe: rule,
  producao: rule,
  valores: rule,
  pagamentos: rule,
});

const RULES: Record<TeamRole, Record<AccessKey, AccessRule>> = {
  owner: every("minimo"),
  admin: every("minimo"),
  modelista: { ...every("ligado"), moldes: "minimo", pagamentos: "desligado" },
  estilista: { ...every("desligado"), moldes: "bloqueado", colecao: "minimo", producao: "ligado", valores: "ligado" },
  // Só vê: o único opcional é o que ela vê. Continua sem escrita, e o assento continua grátis.
  leitura: { ...every("bloqueado"), valores: "desligado" },
};

export const accessRule = (role: TeamRole, key: AccessKey): AccessRule => RULES[role][key];

/** A pessoa com este papel e esta diferença tem o acesso? Confere também a dependência. */
export function roleCan(role: TeamRole, diff: AccessDiff, key: AccessKey): boolean {
  const rule = accessRule(role, key);
  if (rule === "bloqueado") return false;
  if (rule !== "minimo" && !(diff[key] ?? rule === "ligado")) return false;
  return (ACCESS_REQUIRES[key] ?? []).every((need) => roleCan(role, diff, need));
}

/** A diferença limpa, como o banco guarda: só o que foge do padrão, com as dependências resolvidas. */
export function accessDiff(role: TeamRole, diff: AccessDiff): AccessDiff {
  const out: AccessDiff = {};
  for (const key of ACCESS_KEYS) {
    const rule = accessRule(role, key);
    const can = roleCan(role, diff, key);
    if (can !== (rule === "minimo" || rule === "ligado")) out[key] = can;
  }
  return out;
}

/** Lê a coluna `access` (jsonb): ignora chave desconhecida e valor que não é sim ou não. */
export function readAccess(value: unknown): AccessDiff {
  const out: AccessDiff = {};
  if (typeof value !== "object" || value === null) return out;
  const raw = value as Record<string, unknown>;
  for (const key of ACCESS_KEYS) {
    const v = raw[key];
    if (typeof v === "boolean") out[key] = v;
  }
  return out;
}

/** Quem é a pessoa na organização: o papel e o que foge do padrão dele. */
export type OrgMember = { role: TeamRole; access: AccessDiff };

const has = (m: OrgMember | null, key: AccessKey) => m !== null && roleCan(m.role, m.access, key);

// O que cada tela libera, igual às funções `private.can_*` do banco. Só para a interface: a RLS decide de verdade.

/** Moldes e tabelas de medidas (o limite de 1 molde do Grátis é à parte: `planAllows(plan, "moldes")`). */
export const canEditPatterns = (m: OrgMember | null) => has(m, "moldes");
/** Coleções, produtos, ficha, tecidos e cronograma, no plano com coleção. */
export const canEditProducts = (m: OrgMember | null, plan: PlanId) => has(m, "colecao") && planAllows(plan, "colecao");
/** Pedir, encerrar e apagar aprovações. Sem o plano, como no banco: criar pede também `planAllows(plan, "aprovacao")`. */
export const canRequestApproval = (m: OrgMember | null) => has(m, "aprovacao");
/** Encaixe e fila de riscos, no plano com encaixe. */
export const canNest = (m: OrgMember | null, plan: PlanId) => has(m, "encaixe") && planAllows(plan, "encaixe");
/** Cadastro de facções (Fase 11.7), no plano com produção (Confecção). */
export const canManageContractors = (m: OrgMember | null, plan: PlanId) => has(m, "producao") && planAllows(plan, "producao");
/** Ordens de produção e rolos: as mesmas pessoas e o mesmo plano do cadastro de facções. */
export const canManageProduction = canManageContractors;
/** Romaneio de facção: pede o acesso de Produção, mas o plano é o de Coleções. */
export const canManageLots = (m: OrgMember | null, plan: PlanId) => canEditProducts(m, plan) && has(m, "producao");
/** Pagamentos às facções: ver não olha o plano; registrar pede o plano com produção. */
export const canSeeContractorMoney = (m: OrgMember | null) => has(m, "pagamentos");
export const canPayContractors = (m: OrgMember | null, plan: PlanId) => has(m, "pagamentos") && planAllows(plan, "producao");

/** Preços, custos, metas em reais e o valor das remessas. Sem o plano: ler o que já existe não depende dele. */
export const canSeeValues = (m: OrgMember | null) => has(m, "valores");

/** O que aparece no lugar de um valor para quem não tem "Ver valores". Não é erro nem "não informado". */
export const HIDDEN_VALUE = "Valor oculto para o seu acesso";

/** O mesmo texto de `create_tech_pack`: a ficha guarda o custo e não se reescreve. */
export const TECH_PACK_NEEDS_VALUES = 'Gerar a ficha pede o acesso "Ver valores". Peça a alguém da equipe que tenha esse acesso.';

/** O aviso quando falta o acesso (o plano que não libera tem o texto dele, `PLAN_LOCK_TEXT`). */
export const noAccessText = (key: AccessKey) => `Você não tem o acesso "${ACCESS_NAME[key]}". Peça ao dono ou a um admin da organização.`;

/** O que o acesso libera, em palavras de quem usa. */
export const ACCESS_HINT: Record<AccessKey, string> = {
  moldes: "Criar e editar moldes, gradação e tabelas de medidas",
  colecao: "Ficha técnica, tecidos, provas, lacre da piloto e IA",
  aprovacao: "Mandar a peça para a cliente aprovar pelo link",
  encaixe: "Calcular e salvar riscos, e a fila de encaixes",
  producao: "Ordens de produção, rolos e remessas às facções",
  valores: "Preços, custos, margem e o valor pago por peça",
  pagamentos: "Ver e registrar o que foi pago às facções",
};

/** O recurso do plano que cada acesso pede; sem ele, o acesso não aparece na lista. Moldes e valores valem em todos. */
const ACCESS_FEATURE: Partial<Record<AccessKey, PlanFeature>> = {
  colecao: "colecao",
  aprovacao: "aprovacao",
  encaixe: "encaixe",
  producao: "producao",
  pagamentos: "producao",
};

export const accessKeysFor = (plan: PlanId): AccessKey[] =>
  ACCESS_KEYS.filter((k) => {
    const feature = ACCESS_FEATURE[k];
    return feature === undefined || planAllows(plan, feature);
  });

/** Liga ou desliga um acesso. Ligar traz o que ele pede; desligar tira o que depende dele. */
export function toggleAccess(role: TeamRole, diff: AccessDiff, key: AccessKey, on: boolean): AccessDiff {
  const next: AccessDiff = { ...diff };
  if (!on) {
    next[key] = false;
    return accessDiff(role, next);
  }
  const turnOn = (k: AccessKey) => {
    if (accessRule(role, k) !== "bloqueado") next[k] = true;
    ACCESS_REQUIRES[k]?.forEach(turnOn);
  };
  turnOn(key);
  return accessDiff(role, next);
}

/** O papel mais barato que tem o acesso (o que a tela sugere quando ele está bloqueado). */
export const roleFor = (key: AccessKey): "modelista" | "estilista" => (key === "moldes" ? "modelista" : "estilista");

const NAME_IN_LIST: Record<AccessKey, string> = {
  moldes: "moldes",
  colecao: "coleções",
  aprovacao: "aprovação",
  encaixe: "encaixe",
  producao: "produção",
  valores: "valores",
  pagamentos: "pagamentos",
};

/** "Moldes, coleções e encaixe": o que a pessoa faz, entre os acessos dados; sem nenhum, só ver e comentar. */
export function accessSummary(role: TeamRole, diff: AccessDiff, keys: readonly AccessKey[] = ACCESS_KEYS): string {
  const can = keys.filter((k) => roleCan(role, diff, k));
  // Ver valores não é fazer: sozinho, a pessoa continua só vendo.
  if (can.every((k) => k === "valores")) return can.length ? "Só ver e comentar, com os valores" : "Só ver e comentar";
  const names = can.map((k) => NAME_IN_LIST[k]);
  const text = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
  return text[0]!.toUpperCase() + text.slice(1);
}

/** "sem encaixe · com pagamentos": o que foge do padrão do papel; null quando é igual a ele. */
export function accessExceptions(role: TeamRole, diff: AccessDiff, keys: readonly AccessKey[] = ACCESS_KEYS): string | null {
  const clean = accessDiff(role, diff);
  const parts = keys.filter((k) => clean[k] !== undefined).map((k) => `${clean[k] ? "com" : "sem"} ${NAME_IN_LIST[k]}`);
  return parts.length ? parts.join(" · ") : null;
}

/** O que vale para todos, junto da caixa "Ver valores": o texto livre não é filtrado. */
export const VALUES_NOTE =
  "Desligado, os preços somem das telas e a aba Resultados não aparece. Comentários, observações e motivos aparecem para todos: um preço escrito ali não é escondido.";

/**
 * O que o formulário manda: a diferença, com `valores` sempre dito, mesmo igual ao papel. Sem a chave,
 * `set_member_access` mantém o que havia, e desligar (ou religar) não valeria. Dono e admin não personalizam.
 */
export function accessToSend(role: TeamRole, diff: AccessDiff): AccessDiff {
  const clean = accessDiff(role, diff);
  return accessRule(role, "valores") === "minimo" ? clean : { ...clean, valores: roleCan(role, diff, "valores") };
}

/**
 * Lê o campo oculto do formulário (JSON); texto inválido vira "igual ao papel". `valores` só segue se o campo
 * o disse: sem ele, o banco mantém o que havia. Quem confere é o banco.
 */
export function parseAccessField(role: TeamRole, value: unknown): AccessDiff {
  if (typeof value !== "string" || value === "") return {};
  try {
    const read = readAccess(JSON.parse(value));
    return read.valores === undefined ? accessDiff(role, read) : accessToSend(role, read);
  } catch {
    return {};
  }
}
