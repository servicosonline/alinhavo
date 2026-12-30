/** Os ajustes de cada prova no diário (Fase 21.3): o texto e a situação. Puro. */
import { fittingItemText, groupFittingItems } from "./fitting-requests";
import type { FittingItemRow, FittingRequestRow } from "./supabase/database.types";

export type DiaryAdjustment = {
  id: string;
  text: string;
  note: string | null;
  status: string;
  open: boolean;
  photo: string | null;
  x: number | null;
  y: number | null;
};
export type DiaryRequest = { version: number | null; washed: boolean | null; items: DiaryAdjustment[] };

export function fittingStatusText(
  i: Pick<FittingItemRow, "status" | "resolved_version" | "check_result" | "decline_reason">,
): string {
  switch (i.status) {
    case "aberto":
      return "Em aberto";
    case "feito": {
      const check = i.check_result === "resolveu" ? "resolveu" : i.check_result === "ainda_nao" ? "ainda não resolveu" : "falta conferir";
      return `Feito na versão ${i.resolved_version}, ${check}`;
    }
    case "nao_feito":
      return `Não vai ser feito: ${i.decline_reason}`;
    case "cancelado":
      return "Cancelado";
    case "encerrado_no_lacre":
      return "Encerrado no lacre";
  }
}

/** Prova → ajustes dela, na ordem em que foram anotados (um "Ainda não" acrescenta um envio à mesma prova). */
export function diaryAdjustments(
  requests: readonly FittingRequestRow[],
  items: readonly FittingItemRow[],
): Record<string, DiaryRequest> {
  const grouped = groupFittingItems(requests, items);
  const byRequest = new Map<string, FittingItemRow[]>();
  for (const { request, items: own } of [...grouped.open, ...grouped.toCheck, ...grouped.closed]) {
    byRequest.set(request.id, [...(byRequest.get(request.id) ?? []), ...own]);
  }
  const out: Record<string, DiaryRequest> = {};
  for (const r of [...requests].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const own = byRequest.get(r.id);
    if (!r.fitting_id || !own) continue;
    const entry = (out[r.fitting_id] ??= { version: r.pattern_version, washed: r.pilot_washed, items: [] });
    entry.items.push(
      ...own
        .sort((a, b) => a.position - b.position)
        .map((i) => ({
          id: i.id,
          text: fittingItemText(i),
          note: i.note,
          status: fittingStatusText(i),
          open: i.status === "aberto",
          photo: i.photo,
          x: i.photo_x,
          y: i.photo_y,
        })),
    );
  }
  return out;
}
