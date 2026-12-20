/**
 * Critérios do diário de provas de caimento, validação do caminho das fotos
 * no bucket privado `provas` e regra do aviso de encolhimento (puro, sem React
 * nem Supabase).
 */

import { todayInBrazil } from "./collection";
import type { FittingResult } from "@/lib/supabase/database.types";

export const FITTING_MAX_ROUNDS = 3;
export const FITTING_MAX_PHOTOS = 6;
export const FITTING_PHOTO_MAX_BYTES = 300 * 1024;

export const FITTING_CRITERIA = [
  { key: "grain", column: "grain_note", label: "Fio", hint: "Urdume e trama aprumados no corpo, sem torcer." },
  { key: "hang", column: "hang_note", label: "Assentamento", hint: "Caimento liso, sem rugas de repuxo nem sobra." },
  { key: "line", column: "line_note", label: "Linha", hint: "Costuras laterais, ombro e centro no lugar." },
  { key: "balance", column: "balance_note", label: "Equilíbrio", hint: "Frente e costas niveladas na barra e na cintura." },
  { key: "ease", column: "ease_note", label: "Folga", hint: "Conforto e movimento de acordo com a proposta da peça." },
  { key: "donning", column: "donning_note", label: "Vestir", hint: "Passagem fácil por cabeça, ombros, quadril e aberturas." },
] as const;

export type FittingCriterionKey = (typeof FITTING_CRITERIA)[number]["key"];

export const FITTING_RESULT_LABEL: Record<FittingResult, string> = {
  aprovada: "Aprovada",
  ajustar: "Ajustar",
  descartar: "Descartar",
};

const SEGMENT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FITTING_PHOTO = new RegExp(`^(${SEGMENT})/(${SEGMENT})/([1-3])/[A-Za-z0-9_-]{1,64}\\.(webp|jpg|png)$`);

/** Caminho válido de foto no bucket `provas` para este produto e rodada (1 a 3). */
export function isFittingPhotoPath(path: string, orgId: string, productId: string, round?: number): boolean {
  const m = FITTING_PHOTO.exec(path);
  if (!m || m[1] !== orgId || m[2] !== productId) return false;
  return round === undefined ? true : Number(m[3]) === round;
}

/**
 * Aviso de encolhimento: quando o produto tem tecido ligado, mas falta o
 * teste de encolhimento (urdume ou trama em branco). Não bloqueia; avisa na
 * ficha e pede confirmação ao levar para Produção.
 */
export function shrinkageWarning(
  fabric: { name: string; shrinkage_warp_pct?: number | null; shrinkage_weft_pct?: number | null } | null | undefined,
): string | null {
  if (!fabric) return null;
  if (fabric.shrinkage_warp_pct != null && fabric.shrinkage_weft_pct != null) return null;
  return `O tecido ${fabric.name} está sem encolhimento completo cadastrado (urdume e trama). Confira o teste de lavanderia antes de cortar o lote.`;
}

/** Uma entrada do diário: prova física (pelo dia da prova) ou virtual (pelo dia do registro). */
export type FittingDiaryEntry<P, V> = { kind: "fisica"; f: P; at: string } | { kind: "virtual"; f: V; at: string };

/**
 * Diário de provas com as físicas e as virtuais (Fase 10.3) pela data de Brasília; no mesmo
 * dia, a física antes, e cada tipo pela sua numeração. O limite e o lacre
 * continuam contados só pelas físicas (quem chama conta à parte).
 */
export function fittingDiary<P extends { number: number; fitted_on: string }, V extends { number: number; created_at: string }>(
  fittings: readonly P[],
  virtual: readonly V[],
): FittingDiaryEntry<P, V>[] {
  const all: FittingDiaryEntry<P, V>[] = [
    ...fittings.map((f) => ({ kind: "fisica" as const, f, at: f.fitted_on })),
    ...virtual.map((f) => ({ kind: "virtual" as const, f, at: todayInBrazil(new Date(f.created_at)) })),
  ];
  return all.sort(
    (a, b) => a.at.localeCompare(b.at) || (a.kind === b.kind ? a.f.number - b.f.number : a.kind === "fisica" ? -1 : 1),
  );
}
