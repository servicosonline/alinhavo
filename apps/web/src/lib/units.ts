/**
 * O código e o banco trabalham em mm. A modelista lê e digita em cm.
 * Esta é a única ponte entre os dois.
 */

const cm = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** 125 → "12,5" */
export function formatCm(mm: number): string {
  return cm.format(Math.round(mm * 10) / 100);
}

function parseCm(text: string): number | null {
  const clean = text.trim().replace(/\s/g, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : null;
}

/** "12,5" ou "12.5" → 125. Devolve null se não for número. */
export function parseCmToMm(text: string): number | null {
  const v = parseCm(text);
  return v === null ? null : Math.round(v * 100) / 10;
}

const fineCm = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** Centésimo de mm, para o rapport do tecido (o erro soma a cada repetição): 6,35 → "0,635". */
export const formatCmFine = (mm: number) => fineCm.format(Math.round(mm * 100) / 1000);

/** "0,635" → 6,35. Devolve null se não for número. */
export function parseCmToMmFine(text: string): number | null {
  const v = parseCm(text);
  return v === null ? null : Math.round(v * 1000) / 100;
}
