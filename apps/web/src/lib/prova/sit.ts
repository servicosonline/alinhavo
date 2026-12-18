import { EASE_REGION_PT, type CrotchReading, type EaseRegion, type SitReading } from "@alinhavo/cloth";
import { formatCm } from "../units";

/** Textos da folga sentada e do gancho na Prova (Fase 12.14). */

/** Medida em cm com sinal e uma casa: "+3,6", "−2,2". */
export const signedCm = (mm: number) => `${mm < 0 ? "−" : "+"}${formatCm(Math.round(Math.abs(mm)))}`;

export type SitVerdict = { title: string; detail: string };

/** "no quadril e na coxa". */
const at = (regions: readonly EaseRegion[]) => regions.map((r) => `${r === "coxa" ? "na" : "no"} ${EASE_REGION_PT[r].toLowerCase()}`).join(" e ");

/** O veredito em palavras, só sobre o que foi medido (o gancho não entra); null sem quadril nem coxa. */
export function sitVerdict(reading: SitReading): SitVerdict | null {
  if (reading.sits === null) return null;
  if (!reading.sits) {
    return { title: `Não senta: falta volta ${at(reading.over)}.`, detail: "O tecido teria de esticar mais do que o limite dele para dar a volta no corpo sentado." };
  }
  if (reading.near.length > 0)
    return { title: `No limite ${at(reading.near)}: confira na piloto.`, detail: "Pelo molde o tecido dá a volta no corpo sentado, mas, se a roupa descer na cintura, pode faltar." };
  const deciding = reading.rows.filter((r) => r.region !== "joelho");
  const where = at(deciding.map((r) => r.region));
  const tight = deciding.some((r) => r.pressure > 0);
  return {
    title: tight ? `Senta ${where}, justa.` : `Senta ${where}.`,
    detail: tight ? "Falta volta no corpo sentado, mas o tecido estica o bastante." : "Há volta para o corpo sentado.",
  };
}

/**
 * Lembrete do gancho sentada, que fica fora do veredito (decisão de 18/12/2026):
 * o corpo da Prova não alonga atrás ao sentar, e a calça de cintura baixa tem o
 * gancho curto de propósito. Só para roupa com perna (coxa medida); "" nas outras.
 */
export function sitCrotchReminder(reading: SitReading): string {
  if (!reading.rows.some((r) => r.region === "coxa")) return "";
  return "Gancho: não avaliado sentada. Na piloto, peça para sentar e veja se o cós desce atrás ou se repuxa na virilha.";
}

/** A altura do gancho em palavras. */
export function crotchDropText(drop: number): string {
  const cm = formatCm(Math.round(Math.abs(drop)));
  if (Math.abs(drop) < 5) return "na altura do gancho do corpo";
  return drop > 0 ? `${cm} cm abaixo do gancho do corpo` : `${cm} cm acima do gancho do corpo`;
}

/** Nota de folga da prova virtual feita com o corpo sentado. */
export function sitNoteFrom(reading: SitReading | null): string {
  const verdict = reading && sitVerdict(reading);
  if (!reading || !verdict) return "";
  const items = reading.rows.map((r) => `${EASE_REGION_PT[r.region]} ${signedCm(r.ease)} cm`).join(" · ");
  return `Folga sentada (pelo molde): ${items}. ${verdict.title}`.slice(0, 300);
}

/** O gancho na nota de folga em pé. */
export const crotchNote = (c: CrotchReading) => `Gancho onde assentou ${signedCm(c.ease)} cm, ${crotchDropText(c.drop)}`;

/** Porcentagem em português (0,05 → "5%"). */
export function percent(fraction: number, digits = 1) {
  return `${(fraction * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;
}
