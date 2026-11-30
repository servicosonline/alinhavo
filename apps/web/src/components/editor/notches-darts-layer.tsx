import { dartShapes, notchMarks, type Piece } from "@alinhavo/geometry";

/**
 * Desenha os piques (traços de 5 mm para dentro, simples ou duplos) e as
 * pences (cunha em V do segmento até o ápice) no molde em vista.
 */
export function NotchesAndDartsLayer({ piece, px }: { piece: Piece; px: (n: number) => number }) {
  const notches = notchMarks(piece);
  const darts = dartShapes(piece);
  if (notches.length === 0 && darts.length === 0) return null;
  return (
    <g className="pointer-events-none" data-notches-darts={piece.id}>
      {notches.map((m) => {
        const first = m.ticks[0]?.[1];
        return (
          <g key={m.id} data-notch={m.id} data-notch-count={m.count}>
            {m.ticks.map(([a, b], k) => (
              <line
                key={k}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--linha)"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {m.label && first && (
              <text x={first.x} y={first.y - px(3)} textAnchor="middle" fontSize={px(9)} fill="var(--linha)">
                {m.label}
              </text>
            )}
          </g>
        );
      })}
      {darts.map((d) => (
        <g key={d.id} data-dart={d.id}>
          <polygon
            points={`${d.left.x},${d.left.y} ${d.apex.x},${d.apex.y} ${d.right.x},${d.right.y}`}
            fill="rgb(194 65 45 / 0.08)"
            stroke="var(--linha)"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={d.center.x}
            y1={d.center.y}
            x2={d.apex.x}
            y2={d.apex.y}
            stroke="var(--linha)"
            strokeWidth={1}
            strokeDasharray="3 2"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </g>
  );
}
