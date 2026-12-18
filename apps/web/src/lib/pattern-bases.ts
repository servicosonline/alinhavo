import { isUuid } from "./ids";

/**
 * Biblioteca de bases (Fase 12.13): um molde da organização marcado como base
 * entra no "Começar de" junto com os exemplos. Regras puras do campo.
 */
const PREFIX = "base:";

/** O valor da opção no "Começar de" (o prefixo separa a base dos exemplos). */
export const baseStartValue = (patternId: string) => `${PREFIX}${patternId}`;

/** O id da base escolhida, ou null se a escolha não é uma base. */
export function baseStartId(v: unknown): string | null {
  if (typeof v !== "string" || !v.startsWith(PREFIX)) return null;
  const id = v.slice(PREFIX.length);
  return isUuid(id) ? id : null;
}

/** Nota da versão 1 do molde novo. */
export const baseStartMessage = (name: string, version: number) => `Começou da base: ${name} (versão ${version})`.slice(0, 500);
