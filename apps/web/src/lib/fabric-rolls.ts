/**
 * Estoque de rolos (Fase 11.11): regras puras da tela. O banco grava rolos e reservas e faz a baixa
 * (`confirm_roll_usage`); aqui ficam a situação, o total por partida, a leitura do formulário e o
 * alerta de largura do encaixe pelo rolo.
 */
import { formatCm, parseCmToMm } from "./units";

export type RollStatus = "disponivel" | "reservado" | "usado";

export const ROLL_STATUS_LABEL: Record<RollStatus, string> = {
  disponivel: "Disponível",
  reservado: "Reservado",
  usado: "Usado",
};

/** Colunas do rolo que as telas leem. */
export const ROLL_COLUMNS = "id, fabric_id, lot_code, width_mm, initial_meters, meters, color, notes, created_at" as const;

export type RollLike = { id: string; lot_code: string; width_mm: number; meters: number | string; color?: string | null };

/** A situação sai dos fatos: reserva aberta = reservado; 0 m = usado; senão, disponível. */
export function rollStatus(meters: number | string, hasOpenReservation: boolean): RollStatus {
  if (hasOpenReservation) return "reservado";
  return Number(meters) <= 0 ? "usado" : "disponivel";
}

/** Metros com vírgula ("31,4 m"). */
export function formatRollMeters(m: number | string): string {
  const n = Math.round(Number(m) * 100) / 100;
  return `${String(n).replace(".", ",")} m`;
}

/** "P-0425 · 148 cm · 50 m" (e a cor, quando tem). */
export function rollLabel(r: RollLike): string {
  return [r.lot_code, `${formatCm(r.width_mm)} cm`, formatRollMeters(r.meters), r.color || null].filter(Boolean).join(" · ");
}

export type LotSummary = { lot: string; rolls: number; meters: number; available: number; minWidthMm: number; maxWidthMm: number };

/**
 * Total por partida (rolos, metros, metros livres e a faixa de largura), na ordem em que a partida aparece.
 * `reserved` diz quais rolos estão numa OP (os metros deles não estão livres).
 */
export function lotSummaries(rolls: readonly RollLike[], reserved: ReadonlySet<string> = new Set()): LotSummary[] {
  const by = new Map<string, LotSummary>();
  for (const r of rolls) {
    const m = Number(r.meters);
    const cur = by.get(r.lot_code) ?? { lot: r.lot_code, rolls: 0, meters: 0, available: 0, minWidthMm: r.width_mm, maxWidthMm: r.width_mm };
    cur.rolls += 1;
    cur.meters = Math.round((cur.meters + m) * 100) / 100;
    if (!reserved.has(r.id) && m > 0) cur.available = Math.round((cur.available + m) * 100) / 100;
    cur.minWidthMm = Math.min(cur.minWidthMm, r.width_mm);
    cur.maxWidthMm = Math.max(cur.maxWidthMm, r.width_mm);
    by.set(r.lot_code, cur);
  }
  return [...by.values()];
}

/** Metros "31,4" ou "31.4", até 2 casas, mais que zero. */
export function parseRollMeters(raw: unknown): number | null {
  const t = String(raw ?? "").trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n < 100000 ? n : null;
}

export type RollForm = { lot_code: string; width_mm: number; initial_meters: number; color: string | null; notes: string | null };

/** Formulário do rolo novo. A largura vem em cm, como na tela. */
export function readRollForm(formData: FormData): RollForm | { error: string } {
  const lot = String(formData.get("lot") ?? "").trim();
  if (!lot) return { error: "Informe a partida do rolo." };
  if (lot.length > 60) return { error: "A partida tem até 60 caracteres." };
  const width = parseCmToMm(String(formData.get("width") ?? ""));
  if (width == null || width < 100 || width > 5000) return { error: "Informe a largura útil medida no rolo, em cm (de 10 a 500)." };
  const meters = parseRollMeters(formData.get("meters"));
  if (meters == null) return { error: "Informe os metros do rolo (mais que zero, até 2 casas)." };
  const color = String(formData.get("color") ?? "").trim().slice(0, 80) || null;
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 300) || null;
  return { lot_code: lot, width_mm: Math.round(width), initial_meters: meters, color, notes };
}

/** Tolerância da comparação de largura (mm): menos que isso é o mesmo rolo medido de novo. */
export const ROLL_WIDTH_TOLERANCE_MM = 5;

/**
 * Alerta de largura do encaixe (Fase 11.11). Com rolo escolhido, compara com ele. Sem rolo escolhido e
 * com rolos livres no estoque, avisa quando o risco passa do rolo mais estreito (não cabe nele). Sem
 * rolos, compara com a largura cadastrada no tecido, como antes.
 */
export function rollWidthWarning(input: {
  widthMm: number | null;
  widthText: string;
  chosenRoll: RollLike | null;
  availableRolls: readonly RollLike[];
  fabricWidthMm: number | null;
}): string | null {
  const { widthMm, widthText, chosenRoll, availableRolls, fabricWidthMm } = input;
  if (widthMm == null) return null;
  if (chosenRoll) {
    return Math.abs(widthMm - chosenRoll.width_mm) > ROLL_WIDTH_TOLERANCE_MM
      ? `O rolo ${chosenRoll.lot_code} tem ${formatCm(chosenRoll.width_mm)} cm úteis, mas o risco está em ${widthText} cm.`
      : null;
  }
  if (availableRolls.length > 0) {
    const narrowest = availableRolls.reduce((a, b) => (b.width_mm < a.width_mm ? b : a));
    return widthMm > narrowest.width_mm + ROLL_WIDTH_TOLERANCE_MM
      ? `O risco em ${widthText} cm não cabe no rolo mais estreito do estoque (${narrowest.lot_code}, ${formatCm(narrowest.width_mm)} cm). Rode na largura dele ou escolha os rolos que vão para a mesa.`
      : null;
  }
  return fabricWidthMm != null && Math.abs(widthMm - fabricWidthMm) > ROLL_WIDTH_TOLERANCE_MM
    ? `Atenção (Poka-Yoke de Largura do Rolo): o tecido da ficha técnica tem ${formatCm(fabricWidthMm)} cm úteis, mas o risco está sendo configurado em ${widthText} cm. Confira a largura ourela a ourela no rolo real antes de enfestar.`
    : null;
}

/** Rolos livres para o encaixe e para a reserva: com metros e sem reserva aberta, do mais estreito ao mais largo. */
export function freeRolls<T extends RollLike>(rolls: readonly T[], reserved: ReadonlySet<string>): T[] {
  return rolls.filter((r) => Number(r.meters) > 0 && !reserved.has(r.id)).sort((a, b) => a.width_mm - b.width_mm || a.lot_code.localeCompare(b.lot_code));
}
