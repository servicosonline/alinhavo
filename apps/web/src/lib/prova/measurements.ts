/** Um tamanho da tabela com as medidas dele, como vem do banco. */
export type ChartSizeRow = { id: string; label: string };
export type MeasurementRow = { size_id: string; name: string; value_mm: number | string; estimated?: boolean };

export type ProvaMeasurements = {
  /** Tamanho da grade do molde → (nome da medida → mm). */
  bySize: Record<string, Record<string, number>>;
  /** Tamanhos da grade do molde sem nenhuma medida na tabela (o corpo estima). */
  missing: string[];
  /** Tamanho da grade → nomes das medidas estimadas (tabela estendida, Fase 12.15); só os que têm alguma. */
  estimated: Record<string, string[]>;
};

/**
 * Medidas da tabela ligada ao molde, organizadas pelos tamanhos da grade do
 * molde. Casa pelo rótulo (sem diferença de maiúsculas e espaços). Valores
 * inválidos são ignorados; o corpo estima o que faltar.
 */
export function measurementsBySize(
  docSizes: readonly string[],
  chartSizes: readonly ChartSizeRow[],
  rows: readonly MeasurementRow[],
): ProvaMeasurements {
  const norm = (s: string) => s.trim().toUpperCase();
  const labelOf = new Map(chartSizes.map((s) => [s.id, norm(s.label)]));
  const byLabel = new Map<string, Record<string, number>>();
  const guessed = new Map<string, string[]>();
  for (const row of rows) {
    const label = labelOf.get(row.size_id);
    const value = Number(row.value_mm);
    if (!label || !Number.isFinite(value) || value <= 0) continue;
    const entry = byLabel.get(label) ?? {};
    const name = row.name.trim().toLowerCase();
    entry[name] = value;
    byLabel.set(label, entry);
    if (row.estimated) guessed.set(label, [...(guessed.get(label) ?? []), name]);
  }
  const bySize: Record<string, Record<string, number>> = {};
  const missing: string[] = [];
  const estimated: Record<string, string[]> = {};
  for (const size of docSizes) {
    const found = byLabel.get(norm(size));
    bySize[size] = found ?? {};
    if (!found) missing.push(size);
    const names = guessed.get(norm(size));
    if (names) estimated[size] = names;
  }
  return { bySize, missing, estimated };
}
