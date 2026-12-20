/**
 * Datas nos documentos (Ordem de Corte, ficha, romaneio, planilha), em dd/mm/aaaa. Dois tipos, duas
 * funções, porque misturar é o que põe a data um dia depois:
 * - `brDay` para o que o banco guarda **só como dia** (`sent_on`, `fitted_on`…): é só a data, sem fuso.
 * - `brDayOf` para um **instante** (`created_at`, `sealed_at`, `generatedAt`…): o dia em Brasília. Às
 *   22 h de 18/12 em Brasília já é 19/12 em UTC, e o documento tem de dizer 18/12.
 * Puro, sem dependências.
 */

/** "2026-12-18" → "18/12/2026". Vazio ou fora do formato: devolve como veio. */
export function brDay(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : isoDate;
}

const BR_DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

/** "2026-12-19T01:30:00Z" → "18/12/2026" (o dia em Brasília). Inválido: "". */
export function brDayOf(instant: string | null | undefined): string {
  if (!instant) return "";
  const t = new Date(instant);
  return Number.isNaN(t.getTime()) ? "" : BR_DAY.format(t);
}
