import { finishShapes, imageData, unfoldPiece, type PatternImage, type Piece, type Point } from "@alinhavo/geometry";
import { useId } from "react";
import { finishText } from "@/lib/editor/canvas-labels";
import { piecePath } from "./svg-path";

const pts = (line: readonly Point[]) => line.map((p) => `${p.x},${p.y}`).join(" ");

/**
 * Acabamentos desenhados na parte (SVG em mm, a parte já no tamanho em vista):
 * pesponto tracejado, zíper como faixa com os dentes no meio, etiqueta,
 * estampa e bordado como retângulo (estampa e bordado com a imagem), pedraria
 * como um círculo por pedra, no tamanho e na cor dela. Só a etiqueta, a estampa e o
 * bordado recebem clique (`data-hit="finish"`, com o cursor `cursor`): são os que se arrastam.
 * O que passa da parte aparece fraco: é o que a tesoura leva. A parte na dobra conta aberta.
 */
export function FinishesLayer({ piece, images: art, px, cursor }: { piece: Piece; images: readonly PatternImage[] | undefined; px: (n: number) => number; cursor: string }) {
  const clip = useId();
  const shapes = finishShapes(piece);
  if (shapes.length === 0) return null;
  const images = new Map((piece.finishes ?? []).flatMap((f) => (f.kind === "estampa" || f.kind === "bordado" ? [[f.id, imageData(art, f.imageId)] as const] : [])));
  const texts = new Map((piece.finishes ?? []).flatMap((f) => (f.kind === "etiqueta" ? [[f.id, f.text] as const] : [])));
  return (
    <g className="pointer-events-none" data-finishes={piece.id}>
      {images.size > 0 && (
        <clipPath id={clip}>
          <path d={piecePath(unfoldPiece(piece).piece)} />
        </clipPath>
      )}
      {shapes.map((s) => {
        if (s.kind === "pesponto") {
          return (
            <g key={s.id} data-finish="pesponto">
              {s.lines.map((line, k) => (
                <polyline
                  key={k}
                  points={pts(line)}
                  fill="none"
                  stroke="var(--costura)"
                  strokeWidth={1.2}
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          );
        }
        if (s.kind === "ziper" && s.invisible) {
          // Invisível: fica na própria costura. Traço longo sobre a borda, sem a faixa escura.
          return (
            <g key={s.id} data-finish="ziper" data-invisible>
              <polyline
                points={pts(s.axis)}
                fill="none"
                stroke="var(--tinta)"
                strokeWidth={2.5}
                strokeDasharray="6 3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        }
        if (s.kind === "ziper") {
          return (
            <g key={s.id} data-finish="ziper">
              <polygon
                points={pts(s.band)}
                fill="rgb(92 86 76 / 0.25)"
                stroke="var(--tinta-suave)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={pts(s.axis)}
                fill="none"
                stroke="var(--tinta)"
                strokeWidth={2}
                strokeDasharray="1.5 1.5"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        }
        if (s.kind === "pedraria") {
          return (
            <g key={s.id} data-finish="pedraria">
              {s.stones.map((p, k) => (
                <circle key={k} cx={p.x} cy={p.y} r={s.radius} fill={s.color} stroke="var(--tinta-suave)" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          );
        }
        const transform = `translate(${s.center.x} ${s.center.y}) rotate(${s.rotation})`;
        const w = s.width;
        const h = s.height;
        const label = s.kind === "etiqueta" ? finishText(texts.get(s.id) ?? "", h, px) : null;
        return (
          <g key={s.id} data-finish={s.kind}>
            {(s.kind === "estampa" || s.kind === "bordado") && images.get(s.id) && (
              // Sem manter a proporção da imagem: na Prova ela também enche o retângulo.
              <>
                <image href={images.get(s.id)} transform={transform} x={-w / 2} y={-h / 2} width={w} height={h} preserveAspectRatio="none" opacity={0.2} />
                <g clipPath={`url(#${clip})`}>
                  <image href={images.get(s.id)} transform={transform} x={-w / 2} y={-h / 2} width={w} height={h} preserveAspectRatio="none" opacity={0.95} />
                </g>
              </>
            )}
            <g transform={transform}>
              <rect
                x={-w / 2}
                y={-h / 2}
                width={w}
                height={h}
                fill={s.kind === "etiqueta" ? "rgb(255 255 255 / 0.85)" : "none"}
                strokeWidth={1}
                stroke={s.kind === "bordado" ? "var(--costura)" : "var(--tinta-suave)"}
                strokeDasharray={s.kind === "estampa" ? "3 3" : s.kind === "bordado" ? "1.5 1.5" : undefined}
                vectorEffect="non-scaling-stroke"
                pointerEvents="all"
                className={cursor}
                data-hit="finish"
                data-piece={piece.id}
                data-finish-id={s.id}
              />
              {label && (
                <text x={label.x} y={label.y} textAnchor={label.anchor} fontSize={label.size} fill="var(--tinta)">
                  {label.text}
                </text>
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
}
