"use client";

import { flattenOutline, labelLineCenter, labelObstacles, labelSpot, pieceLabel, type LabelInfo, type Piece, type Point } from "@alinhavo/geometry";
import { useMemo } from "react";

/** Altura da letra da etiqueta na tela, em px: a normal e a menor que ainda se lê. */
const LABEL_PX = [11, 9] as const;
/** Só o nome, quando a etiqueta inteira não cabe: até um pouco menor, e nunca para fora da parte. */
const NAME_PX = [11, 9, 8] as const;

/**
 * A seta do fio e a etiqueta do molde (a mesma do PDF e do DXF), no tamanho de letra da tela.
 * Quando a parte está pequena demais na tela, fica só o nome dela, também dentro dela (deitado ou de pé);
 * se nem o nome cabe, ele some nesse zoom e volta ao aproximar. Assim o texto de uma parte nunca passa
 * por cima da vizinha (Fase 14.10: no zoom padrão da calça completa, os nomes do cós e da vista se cruzavam).
 */
export function LabelLayer({ piece, size, info, scale }: { piece: Piece; size: string; info?: LabelInfo; scale: number }) {
  // O lugar só é refeito quando o zoom muda de degrau, não a cada passo da roda.
  const step = 2 ** (Math.round(Math.log2(scale) * 4) / 4);
  const lines = useMemo(() => pieceLabel(piece, [size], info), [piece, size, info]);
  const polygon = useMemo(() => flattenOutline(piece, 1).polygon, [piece]);
  const obstacles = useMemo(() => labelObstacles(piece), [piece]);
  const full = useMemo(() => labelSpot(polygon, lines, obstacles, LABEL_PX.map((h) => h / step)), [polygon, lines, obstacles, step]);
  const name = useMemo(
    () => (full.fits ? null : labelSpot(polygon, [piece.name], obstacles, NAME_PX.map((h) => h / step))),
    [full.fits, polygon, piece.name, obstacles, step],
  );
  const spot = full.fits ? full : name?.fits ? name : null;
  const shown = full.fits ? lines : name?.fits ? [piece.name] : [];
  return (
    <g className="pointer-events-none" data-etiqueta={full.fits ? "completa" : spot ? "nome" : "nenhuma"}>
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
      {spot &&
        shown.map((text, i) => {
          const c = labelLineCenter(spot, i, shown.length);
          return (
            <text
              key={i}
              transform={`translate(${c.x} ${c.y})${spot.angle ? " rotate(-90)" : ""}`}
              y={spot.height * 0.35}
              textAnchor="middle"
              fontSize={spot.height}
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
