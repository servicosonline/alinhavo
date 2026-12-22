import { holeShapes, internalLineShapes, type Piece } from "@alinhavo/geometry";
import { holeRadius, internalLineText } from "@/lib/editor/canvas-labels";

/**
 * Linhas internas e furos da parte (Fase 12.5), na parte já no tamanho em
 * vista. Linha tracejada em Tinta com o rótulo no meio; furo como círculo no
 * diâmetro com uma cruz. Só desenho: a edição fica no painel da parte.
 */
export function InternalsLayer({ piece, px }: { piece: Piece; px: (n: number) => number }) {
  const lines = internalLineShapes(piece);
  const holes = holeShapes(piece);
  if (!lines.length && !holes.length) return null;
  return (
    <g className="pointer-events-none" data-internals={piece.id}>
      {lines.map((l) => {
        const d = l.c1 && l.c2 ? `M${l.from.x} ${l.from.y}C${l.c1.x} ${l.c1.y} ${l.c2.x} ${l.c2.y} ${l.to.x} ${l.to.y}` : `M${l.from.x} ${l.from.y}L${l.to.x} ${l.to.y}`;
        const label = internalLineText(l, px);
        return (
          <g key={l.id} data-internal-line={l.id}>
            <path d={d} fill="none" stroke="var(--tinta)" strokeWidth={1.2} strokeDasharray="8 3" vectorEffect="non-scaling-stroke" />
            {label && (
              <text x={label.x} y={label.y} textAnchor={label.anchor} fontSize={label.size} fill="var(--tinta)">
                {label.text}
              </text>
            )}
          </g>
        );
      })}
      {holes.map((h) => {
        const r = holeRadius(h.diameter, px);
        const { x, y } = h.center;
        return (
          <g key={h.id} data-hole={h.id}>
            <circle cx={x} cy={y} r={r} fill="none" stroke="var(--tinta)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <path d={`M${x - 2 * r} ${y}L${x + 2 * r} ${y}M${x} ${y - 2 * r}L${x} ${y + 2 * r}`} stroke="var(--tinta)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </g>
  );
}
