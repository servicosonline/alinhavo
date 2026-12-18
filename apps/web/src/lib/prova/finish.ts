/**
 * Regras do botão Acabar (Onda 2): o Acabamento roda num Worker à parte, na
 * malha fina, e a tela mostra o andamento, quanto falta e o resultado.
 * Puro: sem DOM, testado em `finish.test.ts`.
 */

/**
 * O Acabamento: parado, calculando (tempo simulado de quanto, e quanto de
 * relógio já passou, em s) ou pronto (quanto levou e o maior vão de costura).
 */
export type FinishPhase =
  | { kind: "idle" }
  | { kind: "running"; time: number; total: number; elapsed: number }
  | { kind: "done"; seconds: number; seamGap: number }
  | { kind: "error"; message: string };

/** Fração pronta (0 a 1). */
export function finishFraction(time: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, time / total));
}

/** Menos que isso feito, a estimativa de quanto falta ainda não vale (a montagem pesa no começo). */
const ESTIMATE_FROM = 0.05;

/**
 * Quanto falta, em segundos, pelo ritmo até agora (`elapsedS` de relógio para
 * `time` simulado). null no começo, quando o ritmo ainda não diz nada.
 */
export function finishRemaining(time: number, total: number, elapsedS: number): number | null {
  const f = finishFraction(time, total);
  if (f < ESTIMATE_FROM || !(elapsedS > 0)) return null;
  return (elapsedS * (1 - f)) / f;
}

/** Duração para a tela: "45 s", "2 min 10 s", "3 min". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `${min} min` : `${min} min ${rest} s`;
}

/** O texto do andamento: "Acabando… 40% (falta cerca de 1 min 20 s)". */
export function finishProgressText(time: number, total: number, elapsedS: number): string {
  const pct = Math.floor(finishFraction(time, total) * 100);
  const left = finishRemaining(time, total, elapsedS);
  return left === null ? `Acabando… ${pct}%` : `Acabando… ${pct}% (falta cerca de ${formatDuration(left)})`;
}

/** Vão de costura acima disso no fim do Acabamento: avisa que alguma costura não fechou. */
export const FINISH_OPEN_SEAM_MM = 5;
