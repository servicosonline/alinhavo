import type { Json, NestJobRow, NestJobStatus } from "../supabase/database.types";
import { checkMarkerInput, type MarkerInput } from "./marker";

/** Regras da tela da fila de encaixes. */

export const JOB_STATUS_LABEL: Record<NestJobStatus, string> = {
  fila: "Na fila",
  rodando: "Encaixando",
  pronto: "Pronto",
  erro: "Erro",
};

/** De quanto em quanto tempo o processador avisa o progresso (e renova o prazo de 2 min do banco). */
export const PROGRESS_EVERY_MS = 5_000;
/** Espera entre consultas quando a fila está vazia. */
export const IDLE_WAIT_MS = 10_000;
/** A tela da fila se atualiza sozinha neste intervalo (o que os outros estão processando). */
export const REFRESH_EVERY_MS = 10_000;

/** "Encaixando · 40%" / "Na fila" / "Pronto · risco nº 3". */
export function jobStatusText(job: { status: NestJobStatus; progress: number; markerNumber?: number | null }): string {
  const label = JOB_STATUS_LABEL[job.status];
  if (job.status === "rodando") return `${label} · ${Math.round(job.progress * 100)}%`;
  if (job.status === "pronto" && job.markerNumber) return `${label} · risco nº ${job.markerNumber}`;
  return label;
}

/** O encaixe da tela como o pedido o guarda (os parâmetros de `enqueue_nest_job`, menos o produto). */
export function jobArgs(input: MarkerInput) {
  return {
    p_width_mm: input.widthMm,
    p_demand: input.demand as unknown as Json,
    p_gap_mm: input.gapMm,
    p_one_way: input.oneWay,
    p_rotation_mode: input.rotationMode ?? (input.oneWay ? ("one_way" as const) : ("two_way" as const)),
    p_fabric_role: input.fabricRole ?? ("principal" as const),
  };
}

/** Os campos de `nest_jobs` que formam o encaixe. */
export type JobInputRow = Pick<NestJobRow, "width_mm" | "gap_mm" | "one_way" | "rotation_mode" | "fabric_role" | "demand">;

/** O encaixe guardado no pedido, conferido contra os tamanhos do molde; null se não vale. */
export function jobInput(sizes: readonly string[], job: JobInputRow): MarkerInput | null {
  return checkMarkerInput(sizes, {
    demand: job.demand,
    widthMm: job.width_mm,
    gapMm: Number(job.gap_mm),
    oneWay: job.one_way,
    rotationMode: job.rotation_mode,
    fabricRole: job.fabric_role,
  });
}

const ROLE_NOTE: Record<NestJobRow["fabric_role"], string | null> = {
  principal: null,
  forro: "forro",
  contraste: "contraste",
  entretela: "entretela",
  all: "todas as matérias-primas",
};

/** O que o pedido tem de diferente do comum, para a lista: ["forro", "com 90°"]. */
export function jobNotes(job: Pick<NestJobRow, "rotation_mode" | "fabric_role">): string[] {
  const turn = job.rotation_mode === "cross_grain" ? "com 90°" : job.rotation_mode === "one_way" ? "tecido com sentido" : null;
  return [ROLE_NOTE[job.fabric_role], turn].filter((t): t is string => !!t);
}
