/**
 * O que a lista "Hoje" do Início mostra (Fase 20.2, docs/25-plano-dia-do-dono.md): até 7 linhas, o resto em
 * "Ver mais". Puro: as linhas vêm de `ownerDay`.
 */
import type { DayLine, OwnerDay } from "./owner-day";

export const DAY_VISIBLE = 7;

export type OwnerDayView =
  /** Sem produto e sem nada a dizer: dizer "tudo em dia" a quem ainda não começou não ajuda. */
  | { kind: "nada" }
  | { kind: "em-dia" }
  | { kind: "lista"; shown: DayLine[]; more: DayLine[]; failed: string | null };

const list = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** `hasProducts` só é `false` quando a leitura deu certo e não achou nenhum: falha não é "sem produto". */
export function ownerDayView(day: OwnerDay, hasProducts: boolean): OwnerDayView {
  if (day.lines.length === 0 && day.failed.length === 0) return { kind: hasProducts ? "em-dia" : "nada" };
  return {
    kind: "lista",
    shown: day.lines.slice(0, DAY_VISIBLE),
    more: day.lines.slice(DAY_VISIBLE),
    failed: day.failed.length > 0 ? `Não foi possível carregar ${list.format(day.failed)}. Atualize a página para tentar de novo.` : null,
  };
}
