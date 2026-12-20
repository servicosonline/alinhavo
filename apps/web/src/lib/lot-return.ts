/**
 * Retorno da facção por tamanho (Fase 13.8): leitura do banco e do formulário, e os textos.
 * Puro. Os romaneios de antes têm só os totais: `bySize` null.
 */
import type { ReturnBySize } from "@alinhavo/export/subcontract-pdf";
import { sortSizes } from "@alinhavo/export/sizes";

export type ReturnTotals = { first: number; second: number; lost: number };
const FIELDS = ["first", "second", "lost"] as const;
const MAX = 1_000_000;

/** Lê `{ "M": { first, second, lost } }` do banco; null = só os totais. */
export function readReturnBySize(raw: unknown): ReturnBySize | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out: ReturnBySize = {};
  for (const size of sortSizes(Object.keys(src))) {
    const r = src[size];
    if (!r || typeof r !== "object") continue;
    const n = (k: (typeof FIELDS)[number]) => Math.max(0, Math.trunc(Number((r as Record<string, unknown>)[k]) || 0));
    out[size] = { first: n("first"), second: n("second"), lost: n("lost") };
  }
  return out;
}

export function returnTotals(bySize: ReturnBySize): ReturnTotals {
  const t = { first: 0, second: 0, lost: 0 };
  for (const r of Object.values(bySize)) for (const k of FIELDS) t[k] += r[k];
  return t;
}

/** "P 28 de 1ª, 2 de 2ª · M 55 de 1ª, 3 de 2ª, 1 extraviada". Tamanho zerado não aparece. */
export function returnBySizeText(bySize: ReturnBySize): string {
  return sortSizes(Object.keys(bySize))
    .flatMap((size) => {
      const r = bySize[size]!;
      const parts = [r.first > 0 && `${r.first} de 1ª`, r.second > 0 && `${r.second} de 2ª`, r.lost > 0 && `${r.lost} extraviada${r.lost === 1 ? "" : "s"}`].filter(Boolean);
      return parts.length ? [`${size} ${parts.join(", ")}`] : [];
    })
    .join(" · ");
}

/** "M 1, G 2": as peças de cada tamanho (o que não chegou, o que ainda está com a facção). */
export function sizesText(counts: Record<string, number> | null): string {
  return counts ? sortSizes(Object.keys(counts)).map((s) => `${s} ${counts[s]}`).join(", ") : "";
}

/** Quantas peças de cada tamanho podem voltar: as recebidas ou, sem confirmação, as enviadas. Sem os tamanhos zerados. */
export function returnLimits(sent: Record<string, number>, received: Record<string, number> | null): Record<string, number> {
  return Object.fromEntries(
    sortSizes(Object.keys(sent))
      .filter((s) => sent[s]! > 0 || (received?.[s] ?? 0) > 0)
      .map((s) => [s, received?.[s] ?? sent[s]!]),
  );
}

/** Nome do campo de um tamanho no formulário de retorno. */
export const returnField = (kind: (typeof FIELDS)[number], size: string) => `ret_${kind}:${size}`;

export type ReturnForm = { bySize: ReturnBySize; totals: ReturnTotals } | { bySize: null; totals: ReturnTotals };

/** Lê o formulário de retorno: por tamanho ou, no romaneio de antes, só os totais (`first`, `second`, `lost`). */
export function readReturnForm(fd: FormData): { error: string } | ReturnForm {
  const read = (raw: FormDataEntryValue | null) => {
    const v = String(raw ?? "").trim();
    const n = v ? Number(v) : 0;
    return Number.isInteger(n) && n >= 0 && n <= MAX ? n : null;
  };
  const bySize: ReturnBySize = {};
  let sized = false;
  for (const [key, val] of fd.entries()) {
    const m = /^ret_(first|second|lost):(.+)$/.exec(key);
    if (!m) continue;
    sized = true;
    const n = read(val);
    if (n === null) return { error: `Use números inteiros no tamanho ${m[2]}.` };
    (bySize[m[2]!] ??= { first: 0, second: 0, lost: 0 })[m[1] as (typeof FIELDS)[number]] = n;
  }
  if (sized) return { bySize, totals: returnTotals(bySize) };
  const [first, second, lost] = FIELDS.map((k) => read(fd.get(k)));
  if (first == null || second == null || lost == null) return { error: "Use números inteiros em 1ª, 2ª e extravio." };
  return { bySize: null, totals: { first, second, lost } };
}
