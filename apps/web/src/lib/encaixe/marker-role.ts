/**
 * De que matéria-prima é um risco salvo, para quem escolhe risco sozinho
 * (ficha técnica, selo do estágio, Ordem de Corte, aviso de produção, OP).
 *
 * Só o risco do tecido principal serve: o consumo e as folhas são do tecido do
 * produto. O risco "todas juntas" (`all`) também fica de fora: a tela só o
 * oferece quando o molde tem forro, contraste ou entretela, então o
 * aproveitamento e o comprimento dele misturam peças de outro tecido.
 */

/** A coluna a pedir em `markers`: só a matéria-prima, sem trazer o layout inteiro (pesado). */
export const MARKER_ROLE_COLUMN = "fabric_role:layout->>fabricRole" as const;

export type MarkerRoleRow = { fabric_role: string | null };

/** O layout só guarda a matéria-prima quando ela não é a principal (riscos antigos também não têm). */
export const isMainFabricMarker = (m: MarkerRoleRow) => (m.fabric_role ?? "principal") === "principal";

/** O risco mais novo do tecido principal, se houver; com `at`, só nessa versão do molde e nessa largura. */
export function lastMainFabricMarker<T extends MarkerRoleRow & { number: number; pattern_version: number; width_mm: number }>(
  markers: readonly T[],
  at?: { version: number; widthMm: number },
): T | null {
  return markers
    .filter((m) => isMainFabricMarker(m) && (!at || (m.pattern_version === at.version && m.width_mm === at.widthMm)))
    .reduce<T | null>((best, m) => (!best || m.number > best.number ? m : best), null);
}

const ROLE_LABEL: Record<string, string> = {
  forro: "forro",
  contraste: "contraste",
  entretela: "entretela",
  all: "todas as matérias-primas",
};

/** "forro", "contraste"…; null no tecido principal. */
export const markerRoleLabel = (m: MarkerRoleRow): string | null =>
  isMainFabricMarker(m) ? null : (ROLE_LABEL[m.fabric_role!] ?? m.fabric_role);
