import { layoutEdges, matchGaps, onFabric, type MarkerLayout } from "@alinhavo/nesting";
import { useId } from "react";
import { matchSummary } from "@/lib/encaixe/marker";

/** Listra mais junta que isto na tela (px) vira chapado: não desenha. */
const STRIPE_MIN_PX = 4;

/** Quanto o desenho do risco passa da largura útil de cada lado, mm (a ourela). */
export const marginOf = (layout: MarkerLayout) => layout.selvageMm ?? 0;

/** O tecido por baixo das peças: a ourela e as dobras do tubo. `length` = até onde o tecido aparece. */
export function FabricUnder({ layout, length }: { layout: MarkerLayout; length: number }) {
  const W = layout.widthMm;
  const S = marginOf(layout);
  return (
    <g pointerEvents="none">
      {S > 0 &&
        [-S, W].map((y) => <rect key={y} x={0} y={y} width={length} height={S} fill="#2b2622" fillOpacity={0.12} data-selvage />)}
      {layout.lay === "tube" &&
        [0, W].map((y) => <line key={y} x1={0} x2={length} y1={y} y2={y} stroke="#2b5c9b" strokeWidth={W / 130} data-tube-fold />)}
    </g>
  );
}

/**
 * Por cima das peças: a listra do tecido e os pontos que casam. A listra é
 * desenhada a partir do começo do risco; o que importa é que os dois lados de um
 * ponto caem no mesmo lugar dela. `pxPerMm` = a escala na tela.
 */
export function FabricOver({ layout, length, pxPerMm }: { layout: MarkerLayout; length: number; pxPerMm: number }) {
  const id = useId();
  const r = layout.repeat;
  if (!r) return null;
  const W = layout.widthMm;
  const line = 1.2 / pxPerMm;
  const bars = [
    { key: "fio", on: r.warpMm * pxPerMm >= STRIPE_MIN_PX, w: r.warpMm, h: W, x2: 0, y2: W },
    { key: "trama", on: r.weftMm * pxPerMm >= STRIPE_MIN_PX, w: length, h: r.weftMm, x2: length, y2: 0 },
  ].filter((b) => b.on);
  const { broken, open } = matchGaps(layout);
  const bad = new Set(broken.map((g) => g.link));
  const loose = new Set(open.map((g) => g.link));
  const byKey = new Map(layout.placements.map((p) => [`${p.pieceId}#${p.copy}`, p]));
  return (
    <g pointerEvents="none" data-stripes={bars.length}>
      <defs>
        {bars.map((b) => (
          <pattern key={b.key} id={`${id}-${b.key}`} width={b.w} height={b.h} patternUnits="userSpaceOnUse">
            <line x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#2b5c9b" strokeOpacity={0.45} strokeWidth={line * 2} />
          </pattern>
        ))}
      </defs>
      {bars.map((b) => (
        <rect key={b.key} x={0} y={0} width={length} height={W} fill={`url(#${id}-${b.key})`} />
      ))}
      {layoutEdges(layout).flatMap((e, i) =>
        ([
          [e.a, e.link.a],
          [e.b, e.link.b],
        ] as const).map(([key, point], side) => {
          const pl = byKey.get(key);
          if (!pl) return null;
          const at = onFabric(pl, point);
          const color = bad.has(e.link) ? "#c43a26" : loose.has(e.link) ? "#b07a1e" : "#2b5c9b";
          return <circle key={`${i}-${side}`} cx={at.x} cy={at.y} r={3.5 / pxPerMm} fill={loose.has(e.link) ? "#ffffff" : color} stroke={color} strokeWidth={line} data-match-point />;
        }),
      )}
    </g>
  );
}

/** O que o casamento da listra conseguiu neste risco, e o que a modelista precisa saber antes do corte. */
export function MatchReport({ layout }: { layout: MarkerLayout }) {
  const left = layout.pieces.filter((p) => p.layers === "sobra").map((p) => `${p.name} (${p.size})`);
  const { matched, open } = matchSummary(layout);
  return (
    <div className="space-y-2 text-sm" data-match-report>
      {layout.repeat &&
        (layout.links?.length ? (
          <p role="status" data-matched={matched}>
            {matched === 1 ? "1 ponto casado" : `${matched} pontos casados`} na listra (as bolinhas azuis: piques em par da costura).
          </p>
        ) : (
          <p className="rounded border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro" role="status" data-no-match-points>
            Nenhuma peça foi casada: o molde não tem piques em par nas partes deste risco. No editor, marque o pique na costura (centro, lateral) e use
            Repetir do outro lado; depois encaixe de novo.
          </p>
        ))}
      {open.length > 0 && (
        <div className="text-xs text-tinta-suave" data-open-matches={open.length}>
          <p>Não dá para casar tudo: estes pontos ficam fora da listra pela medida do próprio molde, porque as peças já casam por outro ponto.</p>
          <ul className="list-disc pl-5">
            {open.slice(0, 6).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          {open.length > 6 && <p>E mais {open.length - 6}.</p>}
        </div>
      )}
      {left.length > 0 && (
        <p className="text-xs text-tinta-suave" data-tube-spare>
          No tubo, cada corte sai em duas camadas. Sobra uma cópia espelhada sem uso de: {left.join(", ")}. O aproveitamento já conta essa sobra como perda.
        </p>
      )}
    </div>
  );
}
