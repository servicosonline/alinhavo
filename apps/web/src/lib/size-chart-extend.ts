/**
 * Estender a tabela de medidas (Fase 12.15, decisão 2, caminho c): tamanhos
 * novos depois do último, pelo passo dos dois últimos tamanhos da própria
 * confecção. Nenhum número vem de fora, e tudo o que sai daqui é
 * **estimativa** (`measurements.estimated`). Puro: a tela mostra a prévia e o
 * servidor refaz a conta com o que está no banco.
 */

import { MEASUREMENT_RANGE, measurementKey } from "@alinhavo/cloth";
import { blockBreakIndex } from "@alinhavo/geometry";

/** Tamanhos por vez (o mesmo limite do banco, `extend_size_chart`). */
export const EXTEND_MAX = 6;
/** Limites do banco para uma medida (`measurements.value_mm`), em mm. */
const VALUE_MAX = 5000;

/** Nome da medida → tamanho → mm. */
export type ChartValues = Record<string, Record<string, number>>;

export type ExtendedRow = {
  name: string;
  /** Quanto a medida anda do penúltimo para o último tamanho, em mm. */
  stepMm: number;
  /** Só os tamanhos novos. */
  bySize: Record<string, number>;
};

export type ChartExtension = {
  /** Os dois tamanhos de onde saiu o passo. */
  from: [string, string];
  sizes: string[];
  rows: ExtendedRow[];
  /** Medidas sem valor nos dois últimos tamanhos: ficam vazias. */
  skipped: string[];
  warnings: string[];
};

/** "PP, P, M" → ["PP", "P", "M"] (maiúsculas, sem repetidos, até 20 letras). */
export function parseSizes(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[,;\s]+/)) {
    const s = raw.trim().toUpperCase();
    if (s && s.length <= 20 && !out.includes(s)) out.push(s);
  }
  return out;
}

const numeric = (label: string) => (/^\d{1,3}$/.test(label.trim()) ? Number(label) : null);

/** Próximos tamanhos numa grade numérica (…, 52, 54 → 56, 58, 60). Em letras não há regra: lista vazia. */
export function suggestNextSizes(sizes: readonly string[], count = 3): string[] {
  const a = numeric(sizes.at(-2) ?? "");
  const b = numeric(sizes.at(-1) ?? "");
  if (a === null || b === null || b <= a) return [];
  return Array.from({ length: count }, (_, i) => String(b + (b - a) * (i + 1)));
}

/** Tamanhos novos pelo passo dos dois últimos, ou o motivo de não dar. */
export function extendSizeChart(sizes: readonly string[], values: ChartValues, next: readonly string[]): ChartExtension | { error: string } {
  const a = sizes.at(-2);
  const b = sizes.at(-1);
  if (a === undefined || b === undefined) return { error: "A tabela precisa de pelo menos dois tamanhos para ter um passo." };
  if (next.length === 0) return { error: "Digite os tamanhos novos, como 56, 58, 60." };
  if (next.length > EXTEND_MAX) return { error: `Inclua até ${EXTEND_MAX} tamanhos por vez.` };
  const repeated = next.find((s) => sizes.includes(s));
  if (repeated) return { error: `O tamanho ${repeated} já está na tabela.` };

  // Grade numérica: o passo vale por número (de 44 para 48 são dois passos de 2); em letras, um passo por tamanho.
  const na = numeric(a);
  const nb = numeric(b);
  const byNumber = na !== null && nb !== null && nb > na && next.every((s) => numeric(s) !== null);
  if (byNumber) {
    let last = nb;
    for (const s of next) {
      const n = numeric(s)!;
      if (n <= last) return { error: `Os tamanhos novos vêm depois do ${b}, em ordem crescente.` };
      last = n;
    }
  }
  const steps = next.map((s, i) => (byNumber ? (numeric(s)! - nb) / (nb - na) : i + 1));

  const rows: ExtendedRow[] = [];
  const skipped: string[] = [];
  const impossible: string[] = [];
  const outOfBody: string[] = [];
  for (const [name, bySize] of Object.entries(values)) {
    const va = bySize[a];
    const vb = bySize[b];
    if (va === undefined || vb === undefined) {
      skipped.push(name);
      continue;
    }
    const stepMm = vb - va;
    const key = measurementKey(name);
    const row: ExtendedRow = { name, stepMm, bySize: {} };
    next.forEach((s, i) => {
      const mm = Math.round((vb + stepMm * steps[i]!) * 10) / 10;
      if (!(mm > 0 && mm < VALUE_MAX)) {
        impossible.push(`${name} no ${s}`);
        return;
      }
      row.bySize[s] = mm;
      if (key && (mm < MEASUREMENT_RANGE[key][0] || mm > MEASUREMENT_RANGE[key][1])) outOfBody.push(`${name} no ${s}`);
    });
    rows.push(row);
  }
  if (rows.length === 0) return { error: `Preencha as medidas do ${a} e do ${b}: é delas que sai o passo.` };

  const warnings: string[] = [];
  const breakAt = blockBreakIndex([...sizes, ...next]);
  if (breakAt !== null && breakAt >= sizes.length - 1) {
    warnings.push(
      `O passo vem da faixa regular (${a} para ${b}). No plus size o corpo costuma crescer mais na barriga, no braço e na coxa: confira essas medidas numa pessoa.`,
    );
  }
  if (skipped.length > 0) warnings.push(`Ficam vazias, por falta de valor no ${a} ou no ${b}: ${skipped.join(", ")}.`);
  if (impossible.length > 0) warnings.push(`Ficam vazias, porque o passo leva a um valor impossível: ${impossible.join(", ")}.`);
  if (outOfBody.length > 0) warnings.push(`Fora do que o corpo da Prova aceita (lá a medida será estimada): ${outOfBody.join(", ")}.`);
  return { from: [a, b], sizes: [...next], rows, skipped, warnings };
}
