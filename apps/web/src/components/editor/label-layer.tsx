"use client";

import { flattenOutline, labelLineCenter, labelObstacles, labelSpot, pieceLabel, type LabelInfo, type Piece, type Point } from "@alinhavo/geometry";
import { useMemo } from "react";

/** Altura da letra da etiqueta na tela, em px: a normal e a menor que ainda se lê. */
const LABEL_PX = [11, 9] as const;

/**
 * A seta do fio e a etiqueta do molde (a mesma do PDF e do DXF), no tamanho de letra da tela.
 * Quando a parte está pequena demais na tela, fica só o nome dela.
 */
export function LabelLayer({ piece, size, info, scale }: { piece: Piece; size: string; info?: LabelInfo; scale: number }) {
  // O lugar só é refeito quando o zoom muda de degrau, não a cada passo da roda.
  const step = 2 ** (Math.round(Math.log2(scale) * 4) / 4);
  const lines = useMemo(() => pieceLabel(piece, [size], info), [piece, size, info]);
  const spot = useMemo(
    () =>
      labelSpot(
        flattenOutline(piece, 1).polygon,
        lines,
        labelObstacles(piece),
        LABEL_PX.map((h) => h / step),
      ),
    [piece, lines, step],
  );
  const shown = spot.fits ? lines : [piece.name];
  const height = spot.fits ? spot.height : 13 / step;
  return (
    <g className="pointer-events-none" data-etiqueta={spot.fits ? "completa" : "nome"}>
      {piece.grainline && (
        <path
          d={`${arrow(piece.grainline.from, piece.grainline.to, 8 / scale)}${arrow(piece.grainline.to, piece.grainline.from, 8 / scale)}`}
          fill="none"
          stroke="var(--tinta-suave)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          data-fio
        />
      )}
      {shown.map((text, i) => {
        const c = spot.fits ? labelLineCenter(spot, i, shown.length) : spot.center;
        return (
          <text
            key={i}
            transform={`translate(${c.x} ${c.y})${spot.fits && spot.angle ? " rotate(-90)" : ""}`}
            y={height * 0.35}
            textAnchor="middle"
            fontSize={height}
            fontWeight={text === piece.name ? 600 : 400}
            fill="var(--tinta-suave)"
          >
            {text}
          </text>
        );
      })}
    </g>
  );
}

/** A reta até `to` com as duas pernas da seta, de `len` mm. */
function arrow(from: Point, to: Point, len: number): string {
  const back = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI;
  const leg = (d: number) => `${to.x + Math.cos(back + d) * len} ${to.y + Math.sin(back + d) * len}`;
  return `M${from.x} ${from.y}L${to.x} ${to.y}M${leg(-0.45)}L${to.x} ${to.y}L${leg(0.45)}`;
}
