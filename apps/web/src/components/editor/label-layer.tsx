"use client";

import { flattenOutline, labelLineCenter, labelObstacles, pieceLabel, type LabelInfo, type Piece, type Point } from "@alinhavo/geometry";
import { useMemo } from "react";
import { labelStep, screenLabel, type Segment } from "@/lib/editor/canvas-labels";
import { useKept } from "@/lib/use-kept";

/**
 * A seta do fio e a etiqueta do molde (a mesma do PDF e do DXF), no tamanho de letra da tela.
 * Só escreve em lugar livre: sem cobrir o fio, pences, linhas internas, furos nem outro texto do canvas
 * (`texts`), da parte ou da vizinha. Sem lugar para a etiqueta inteira, fica só o nome; sem lugar para ele,
 * nada, e volta ao aproximar (regra em `screenLabel`, Fases 14.10 e 15.4).
 */
export function LabelLayer({ piece, size, info, scale, texts }: { piece: Piece; size: string; info?: LabelInfo; scale: number; texts: Segment[] }) {
  const step = labelStep(scale);
  // Mexer numa parte refaz a lista de todas: a que não mudou não procura o lugar de novo.
  const others = useKept(texts);
  const lines = useMemo(() => pieceLabel(piece, [size], info), [piece, size, info]);
  const polygon = useMemo(() => flattenOutline(piece, 1).polygon, [piece]);
  const obstacles = useMemo(() => [...labelObstacles(piece), ...others], [piece, others]);
  const label = useMemo(() => screenLabel(polygon, lines, piece.name, obstacles, step), [polygon, lines, piece.name, obstacles, step]);
  return (
    <g className="pointer-events-none" data-etiqueta={label?.kind ?? "nenhuma"}>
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
      {label &&
        label.lines.map((text, i) => {
          const { spot } = label;
          const c = labelLineCenter(spot, i, label.lines.length);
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
