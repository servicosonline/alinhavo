import { layoutOutline, type MarkerConflicts, type MarkerLayout } from "@alinhavo/nesting";
import { formatCm } from "@/lib/units";
import { pieceMark, sizeColor } from "@/lib/encaixe/marker";
import { FabricOver, FabricUnder, marginOf } from "./marker-fabric";

/**
 * Desenho do risco (SVG em mm): o tecido na horizontal, X no comprimento e
 * Y na largura (de cima para baixo). Altura fixa na tela; riscos longos rolam de
 * lado dentro do quadro (a página não ganha rolagem lateral).
 */
export function MarkerView({
  layout,
  sizes,
  conflicts = [],
  height = 260,
}: {
  layout: MarkerLayout;
  sizes: readonly string[];
  /** Peças sobrepostas (`markerConflicts`): ficam em vermelho. */
  conflicts?: MarkerConflicts;
  height?: number;
}) {
  const clashing = new Set(conflicts.flat());
  const W = layout.widthMm;
  const L = Math.max(layout.lengthMm, 1);
  const pad = Math.max(W, L) * 0.01;
  const S = marginOf(layout);
  const full = W + 2 * S + 2 * pad;
  const width = Math.round((height * (L + 2 * pad)) / full);
  const font = W / 28;
  const shown = sizes.filter((s) => layout.demand[s]);

  return (
    <figure className="space-y-2" data-marker>
      <div className="w-fit max-w-full overflow-x-auto rounded-md border border-tinta/15 bg-white">
        <svg
          viewBox={`${-pad} ${-pad - S} ${L + 2 * pad} ${full}`}
          width={width}
          height={height}
          role="img"
          aria-label={`Risco de ${formatCm(L)} cm por ${formatCm(W)} cm com ${layout.placements.length} peças`}
        >
          <rect x={0} y={0} width={L} height={W} fill="#faf7f2" stroke="#2b2622" strokeOpacity={0.35} strokeWidth={W / 400} strokeDasharray={`${W / 80} ${W / 120}`} />
          <FabricUnder layout={layout} length={L} />
          {layout.placements.map((pl, i) => {
            const piece = layout.pieces.find((p) => p.id === pl.pieceId);
            const pts = layoutOutline(layout, pl);
            if (!piece || pts.length === 0) return null;
            const xs = pts.map((p) => p.x);
            const ys = pts.map((p) => p.y);
            const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
            const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
            return (
              <g key={`${pl.pieceId}#${pl.copy}`} data-piece={pl.pieceId}>
                <polygon
                  points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={clashing.has(i) ? "#c43a26" : sizeColor(sizes, piece.size)}
                  fillOpacity={clashing.has(i) ? 0.45 : 1}
                  stroke="#2b2622"
                  strokeWidth={W / 600}
                />
                <text x={cx} y={cy} fontSize={font} textAnchor="middle" dominantBaseline="middle" fill="#2b2622">
                  {pieceMark(piece)}
                </text>
              </g>
            );
          })}
          <FabricOver layout={layout} length={L} pxPerMm={height / full} />
        </svg>
      </div>
      <figcaption className="flex flex-wrap gap-3 text-xs text-tinta-suave">
        {shown.map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm border border-tinta/30" style={{ background: sizeColor(sizes, s) }} />
            {s}
          </span>
        ))}
        <span>
          Largura do tecido na vertical; o fio corre no comprimento.
          {layout.lay === "tube" && " As linhas azuis das bordas são as dobras do tubo; ×2 sai das duas camadas."}
          {S > 0 && " As faixas cinza são a ourela."}
        </span>
      </figcaption>
    </figure>
  );
}
