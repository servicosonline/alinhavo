import { holeShapes, internalLineShapes, type Piece } from "@alinhavo/geometry";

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
        const mid = l.c1 && l.c2
          ? { x: (l.from.x + 3 * l.c1.x + 3 * l.c2.x + l.to.x) / 8, y: (l.from.y + 3 * l.c1.y + 3 * l.c2.y + l.to.y) / 8 }
          : { x: (l.from.x + l.to.x) / 2, y: (l.from.y + l.to.y) / 2 };
        return (
          <g key={l.id} data-internal-line={l.id}>
            <path d={d} fill="none" stroke="var(--tinta)" strokeWidth={1.2} strokeDasharray="8 3" vectorEffect="non-scaling-stroke" />
            {l.label && (
              <text x={mid.x} y={mid.y - px(4)} textAnchor="middle" fontSize={px(10)} fill="var(--tinta)">
                {l.label}
              </text>
            )}
          </g>
        );
      })}
      {holes.map((h) => {
        const r = Math.max(h.diameter / 2, px(3));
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
