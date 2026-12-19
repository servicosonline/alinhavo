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

/** Tolerância da sobra de largura (mm): rolo até isso mais largo que o risco é o mesmo rolo medido de novo. Mais estreito não tem tolerância. */
export const ROLL_WIDTH_TOLERANCE_MM = 5;

/**
 * Alerta de largura do encaixe (Fase 11.11). Com rolo escolhido, compara com ele. Sem rolo escolhido e
 * com rolos livres no estoque, avisa quando o risco passa do rolo mais estreito (não cabe nele). Sem
 * rolos, compara com a largura cadastrada no tecido, como antes. Rolo mais estreito avisa sem tolerância,
 * porque a reserva na OP também não tem (Fase 13.5).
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
    return widthMm > chosenRoll.width_mm || chosenRoll.width_mm - widthMm > ROLL_WIDTH_TOLERANCE_MM
      ? `O rolo ${chosenRoll.lot_code} tem ${formatCm(chosenRoll.width_mm)} cm úteis, mas o risco está em ${widthText} cm.`
      : null;
  }
  if (availableRolls.length > 0) {
    const narrowest = availableRolls.reduce((a, b) => (b.width_mm < a.width_mm ? b : a));
    return widthMm > narrowest.width_mm
      ? `O risco em ${widthText} cm não cabe no rolo mais estreito do estoque (${narrowest.lot_code}, ${formatCm(narrowest.width_mm)} cm). Rode na largura dele ou escolha os rolos que vão para a mesa.`
      : null;
  }
  return fabricWidthMm != null && Math.abs(widthMm - fabricWidthMm) > ROLL_WIDTH_TOLERANCE_MM
    ? `Atenção (Poka-Yoke de Largura do Rolo): o tecido da ficha técnica tem ${formatCm(fabricWidthMm)} cm úteis, mas o risco está sendo configurado em ${widthText} cm. Confira a largura ourela a ourela no rolo real antes de enfestar.`
    : null;
}

/** As colunas do risco que dizem se um rolo serve. */
export type MarkerWidthRow = { width_mm: number; used_width_mm: number | null; fabric_role: string | null };

/**
 * A largura útil que o rolo precisa ter para o risco: a que as peças ocupam; a nominal no risco antigo, que
 * não a tem. Nulo quando o risco não é do tecido principal, que é o dos rolos. A mesma regra do banco
 * (`private.marker_required_width`), que é quem trava a reserva e a troca do risco da OP (Fase 13.5).
 */
export function requiredWidthMm(marker: MarkerWidthRow | null | undefined): number | null {
  if (!marker || !["principal", "all"].includes(marker.fabric_role ?? "principal")) return null;
  return marker.used_width_mm ?? marker.width_mm;
}

/** O rolo comporta o risco (sem tolerância: a largura já é a ocupada). */
export function rollFits(roll: Pick<RollLike, "width_mm">, requiredMm: number | null): boolean {
  return requiredMm == null || roll.width_mm >= requiredMm;
}

/** Larguras em que vale refazer o encaixe: as dos rolos que não comportam o risco, da maior para a menor. */
export function renestWidths(rolls: readonly Pick<RollLike, "width_mm">[], requiredMm: number | null): number[] {
  return [...new Set(rolls.filter((r) => !rollFits(r, requiredMm)).map((r) => r.width_mm))].sort((a, b) => b - a);
}

/** Largura que vem no endereço do encaixe ("Rodar o encaixe em 147 cm"), em mm; nulo se não serve. */
export function widthParam(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^\d{3,4}$/.test(raw)) return null;
  const mm = Number(raw);
  return mm >= 100 && mm <= 5000 ? mm : null;
}

/** Lê os detalhes da baixa de um rolo estreito (`process_overrides`, tipo `rolo_estreito`). */
export function readNarrowRollOverride(details: unknown) {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  return {
    orderNumber: num(d.numero),
    lot: typeof d.partida === "string" ? d.partida : null,
    rollMm: num(d.rolo_mm),
    markerNumber: num(d.risco),
    requiredMm: num(d.risco_mm),
    meters: num(d.metros),
  };
}

/** Rolos livres para o encaixe e para a reserva: com metros e sem reserva aberta, do mais estreito ao mais largo. */
export function freeRolls<T extends RollLike>(rolls: readonly T[], reserved: ReadonlySet<string>): T[] {
  return rolls.filter((r) => Number(r.meters) > 0 && !reserved.has(r.id)).sort((a, b) => a.width_mm - b.width_mm || a.lot_code.localeCompare(b.lot_code));
}
