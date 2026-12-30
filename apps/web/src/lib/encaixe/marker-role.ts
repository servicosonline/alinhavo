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

/** A OP e o risco dela; o da OP cancelada não vai ser cortado. */
export type OrderMarkerLink = { number: number; stage: string; marker_id: string | null };

/**
 * O risco da ficha técnica, o mesmo em `generateTechPack` e no selo do estágio:
 * o mais novo do tecido principal, na versão atual do molde, que esteja na
 * largura do cadastro do tecido **ou** ligado a uma OP (Fase 13.5: o rolo real
 * costuma ser mais estreito que o cadastro). `orderNumber` diz de qual OP ele
 * veio, só quando é por ela que ele vale.
 */
export function techPackMarker<T extends MarkerRoleRow & { id: string; number: number; pattern_version: number; width_mm: number }>(
  markers: readonly T[],
  orders: readonly OrderMarkerLink[],
  at: { version: number; widthMm: number },
): { marker: T; orderNumber?: number } | null {
  const orderOf = new Map<string, number>();
  for (const o of orders) if (o.marker_id && o.stage !== "cancelada") orderOf.set(o.marker_id, Math.max(o.number, orderOf.get(o.marker_id) ?? 0));
  const marker = lastMainFabricMarker(markers.filter((m) => m.pattern_version === at.version && (m.width_mm === at.widthMm || orderOf.has(m.id))));
  if (!marker) return null;
  return marker.width_mm === at.widthMm ? { marker } : { marker, orderNumber: orderOf.get(marker.id)! };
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

export type MarkerVersionRow = {
  pattern_id: string | null;
  pattern_version: number;
  block_pattern_id: string | null;
  block_version: number | null;
};

/** Por que um risco não é do molde de hoje; null quando é. `sem-molde`: o produto não tem molde ligado, não dá para dizer. */
export type MarkerStaleness = "sem-molde" | "outro-molde" | "versao-antiga" | "outro-bloco" | null;

/** O risco é da versão atual do molde ligado ao produto (e do outro bloco, quando ele entrou no risco)? */
export function markerStaleness(
  marker: MarkerVersionRow,
  pattern: { id: string; current_version: number } | null,
  block: { current_version: number } | null,
): MarkerStaleness {
  if (!pattern) return "sem-molde";
  if (marker.pattern_id !== pattern.id) return "outro-molde";
  if (marker.pattern_version !== pattern.current_version) return "versao-antiga";
  if (marker.block_pattern_id && block?.current_version !== marker.block_version) return "outro-bloco";
  return null;
}
