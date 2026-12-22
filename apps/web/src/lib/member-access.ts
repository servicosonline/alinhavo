/**
 * O que cada pessoa pode fazer na organização: o papel dá o mínimo e o padrão; quem convida liga e desliga o
 * resto (docs/21-plano-acessos-por-pessoa.md). Guarda-se só a diferença em relação ao papel. Puro.
 *
 * É a mesma tabela de `private.access_rule` no banco (migração 20261223125000_acessos_por_pessoa.sql): mudou
 * uma, mude a outra (`supabase/tests-pglite/acessos.test.ts` compara). O plano vale por cima, à parte.
 */
import type { TeamRole } from "./invite-price";

export const ACCESS_KEYS = ["moldes", "colecao", "aprovacao", "encaixe", "producao", "pagamentos"] as const;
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
  pagamentos: "Pagamentos às facções",
};

/** Produção pede coleções (criar a OP muda o status do produto) e pagamentos pede produção. */
export const ACCESS_REQUIRES: Partial<Record<AccessKey, AccessKey>> = { producao: "colecao", pagamentos: "producao" };

const every = (rule: AccessRule): Record<AccessKey, AccessRule> => ({
  moldes: rule,
  colecao: rule,
  aprovacao: rule,
  encaixe: rule,
  producao: rule,
  pagamentos: rule,
});

const RULES: Record<TeamRole, Record<AccessKey, AccessRule>> = {
  owner: every("minimo"),
  admin: every("minimo"),
  modelista: { ...every("ligado"), moldes: "minimo", pagamentos: "desligado" },
  estilista: { ...every("desligado"), moldes: "bloqueado", colecao: "minimo", producao: "ligado" },
  leitura: every("bloqueado"),
};

export const accessRule = (role: TeamRole, key: AccessKey): AccessRule => RULES[role][key];

/** A pessoa com este papel e esta diferença tem o acesso? Confere também a dependência. */
export function roleCan(role: TeamRole, diff: AccessDiff, key: AccessKey): boolean {
  const rule = accessRule(role, key);
  if (rule === "bloqueado") return false;
  if (rule !== "minimo" && !(diff[key] ?? rule === "ligado")) return false;
  const need = ACCESS_REQUIRES[key];
  return need === undefined || roleCan(role, diff, need);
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
