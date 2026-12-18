"use client";

import {
  freePlacement,
  layoutOutline,
  layoutRotations,
  matchPlacement,
  matchStep,
  moveMatched,
  rotatePlacement,
  rotationFits,
  slidePlacement,
  type MarkerLayout,
  type SlideDirection,
} from "@alinhavo/nesting";
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ui } from "@/components/ui";
import { conflictText, formatEfficiency, formatMeters, matchText, pieceMark, placementLabel, sizeColor } from "@/lib/encaixe/marker";
import { FabricOver, FabricUnder, marginOf } from "./marker-fabric";
import type { MarkerEdit } from "./use-marker-edit";

const SLIDES: { direction: SlideDirection; arrow: string; label: string }[] = [
  { direction: "left", arrow: "←", label: "Encostar à esquerda (começo do risco)" },
  { direction: "up", arrow: "↑", label: "Encostar em cima" },
  { direction: "down", arrow: "↓", label: "Encostar embaixo" },
  { direction: "right", arrow: "→", label: "Encostar à direita" },
];

/** Passo das setas do teclado, mm (com Shift, o fino). */
const NUDGE = 10;
const NUDGE_FINE = 1;
/** Tecido livre mostrado depois do fim do risco, para ter onde pôr a peça (mm). */
const ROOM = 400;

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

type Drag = {
  index: number;
  x: number;
  y: number;
  from: NonNullable<MarkerEdit["current"]>;
  /** O último risco mostrado (null = ainda não andou). */
  last: MarkerLayout | null;
  /** Até onde a peça pode ir para a direita (o tecido à mostra). */
  roomX: number;
};

/**
 * O risco para mexer à mão: arrastar a peça, girar, encostar. O cálculo é do
 * pacote de encaixe (`manual.ts`); aqui só o ponteiro, o teclado e o desenho.
 * Peças sobrepostas ficam em vermelho, e quem mostra o risco não deixa salvar.
 */
export function MarkerEditor({ edit, sizes, disabled = false, height = 380 }: { edit: MarkerEdit; sizes: readonly string[]; disabled?: boolean; height?: number }) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** Durante o arraste a folha à mostra não muda de tamanho (senão o desenho fugiria do dedo). */
  const [heldLength, setHeldLength] = useState<number | null>(null);

  if (!edit.current || !edit.original) return null;
  const { layout, conflicts, unmatched } = edit.current;
  const W = layout.widthMm;
  const L = heldLength ?? Math.max(layout.lengthMm, edit.original.lengthMm) + ROOM;
  const pad = W * 0.01;
  const S = marginOf(layout);
  const full = W + 2 * S + 2 * pad;
  const width = Math.round((height * (L + 2 * pad)) / full);
  const clashing = new Set(conflicts.flat());
  const offStripe = new Set(unmatched.flatMap((g) => g.pair));
  const rotations = layoutRotations(layout);
  const sel = selected !== null && layout.placements[selected] ? selected : null;

  const apply = (next: MarkerLayout, index: number, unchanged: string) => {
    if (disabled) return;
    setNote(next === layout ? unchanged : null);
    edit.apply(next, index);
  };
  const rotate = (index: number, by: 90 | 180) =>
    apply(rotatePlacement(layout, index, by), index, by === 90 && !rotationFits(layout, index, 90) ? "Girada em 90°, esta peça não cabe na largura do tecido." : "O modo de giro deste risco não deixa girar a peça.");
  const free = (index: number) => apply(freePlacement(layout, index) ?? layout, index, "Não achei um vão livre para esta peça. Arraste para outro lugar.");

  const toMm = (e: PointerEvent) => {
    const ctm = svgRef.current?.getScreenCTM();
    return ctm ? new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()) : null;
  };

  const onPointerDown = (e: PointerEvent, index: number) => {
    if (disabled || e.button !== 0 || drag.current) return;
    const p = toMm(e);
    if (!p || !edit.current) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    setSelected(index);
    setNote(null);
    setHeldLength(L);
    const right = Math.max(...layoutOutline(layout, layout.placements[index]!).map((q) => q.x));
    drag.current = { index, x: p.x, y: p.y, from: edit.current, last: null, roomX: L - right };
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    const p = d && toMm(e);
    if (!d || !p) return;
    const dx = Math.min(p.x - d.x, d.roomX);
    const dy = p.y - d.y;
    // Um toque sem querer (menos de 3 mm) só seleciona.
    if (!d.last && Math.hypot(dx, dy) < 3) return;
    d.last = moveMatched(d.from.layout, d.index, dx, dy);
    edit.preview(d.last, d.index, d.from);
  };
  const endDrag = (keep: boolean) => {
    const d = drag.current;
    drag.current = null;
    setHeldLength(null);
    if (!d?.last) return;
    if (keep) edit.apply(d.last, d.index, d.from);
    else edit.preview(d.from.layout, d.index, d.from);
  };

  const undo = () => {
    if (disabled) return;
    setNote(null);
    edit.undo();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (drag.current) {
      if (e.key === "Escape") endDrag(false);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") setSelected(null);
  };
  const onPieceKeyDown = (e: KeyboardEvent, index: number) => {
    if (drag.current || e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = ARROWS[e.key];
    if (arrow) {
      e.preventDefault();
      const step = e.shiftKey ? NUDGE_FINE : NUDGE;
      // Peça casada anda de repetição em repetição da listra.
      const { warp, weft } = matchStep(layout, index);
      apply(moveMatched(layout, index, arrow[0] * (warp || step), arrow[1] * (weft || step)), index, "A peça não anda mais para esse lado.");
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setSelected(index);
    } else if (e.key.toLowerCase() === "r") {
      e.preventDefault();
      rotate(index, rotations.includes(90) ? 90 : 180);
    }
  };

  return (
    <div className="space-y-3" data-marker-editor onKeyDown={onKeyDown}>
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Mexer na peça">
        <span className="min-w-40 text-sm" data-selected-piece>
          {sel === null ? <span className="text-tinta-suave">Escolha uma peça no risco</span> : <strong>{placementLabel(layout, sel)}</strong>}
        </span>
        {rotations.length > 1 && (
          <button type="button" className={ui.buttonGhost} disabled={disabled || sel === null} onClick={() => sel !== null && rotate(sel, 180)} data-rotate="180">
            Girar 180°
          </button>
        )}
        {rotations.includes(90) && (
          <button type="button" className={ui.buttonGhost} disabled={disabled || sel === null} onClick={() => sel !== null && rotate(sel, 90)} data-rotate="90">
            Girar 90°
          </button>
        )}
        <span className="inline-flex items-center gap-1" role="group" aria-label="Encostar">
          <span className="text-sm text-tinta-suave">Encostar</span>
          {SLIDES.map((s) => (
            <button
              key={s.direction}
              type="button"
              className={ui.buttonGhost}
              disabled={disabled || sel === null}
              aria-label={s.label}
              title={s.label}
              onClick={() =>
                sel !== null &&
                apply(slidePlacement(layout, sel, s.direction), sel, clashing.has(sel) ? "A peça está por cima de outra: tire de cima antes de encostar." : "A peça já está encostada desse lado.")
              }
              data-slide={s.direction}
            >
              {s.arrow}
            </button>
          ))}
        </span>
        <button type="button" className={ui.buttonGhost} disabled={disabled || sel === null || !clashing.has(sel)} title="Leva a peça ao vão livre mais perto" onClick={() => sel !== null && free(sel)} data-free>
          Tirar de cima
        </button>
        {layout.links && layout.links.length > 0 && (
          <button
            type="button"
            className={ui.buttonGhost}
            disabled={disabled || sel === null || !offStripe.has(sel)}
            title="Leva a peça ao lugar mais perto em que ela casa, no giro da vizinha"
            onClick={() => sel !== null && apply(matchPlacement(layout, sel), sel, "Esta peça já casa; escolha a outra.")}
            data-match
          >
            Casar a listra
          </button>
        )}
        <button type="button" className={ui.buttonGhost} disabled={disabled || !edit.canUndo} onClick={undo} data-undo>
          Desfazer
        </button>
        <button type="button" className={ui.buttonGhost} disabled={disabled} title="Volta ao risco de antes de mexer" onClick={edit.close} data-close-editor>
          {edit.canUndo ? "Descartar" : "Fechar"}
        </button>
      </div>

      <div className="w-fit max-w-full overflow-x-auto rounded-md border border-tinta/15 bg-white">
        <svg
          ref={svgRef}
          viewBox={`${-pad} ${-pad - S} ${L + 2 * pad} ${full}`}
          width={width}
          height={height}
          className="max-w-none select-none"
          role="group"
          aria-label="Risco para mexer à mão"
          aria-describedby={`${id}-ajuda`}
          onPointerMove={onPointerMove}
          onPointerUp={() => endDrag(true)}
          onPointerCancel={() => endDrag(false)}
        >
          <rect x={0} y={0} width={L} height={W} fill="#ffffff" stroke="#2b2622" strokeOpacity={0.2} strokeWidth={W / 400} onPointerDown={() => setSelected(null)} />
          <rect x={0} y={0} width={layout.lengthMm} height={W} fill="#faf7f2" pointerEvents="none" />
          <line x1={layout.lengthMm} x2={layout.lengthMm} y1={0} y2={W} stroke="#2b2622" strokeWidth={W / 300} strokeDasharray={`${W / 80} ${W / 120}`} pointerEvents="none" data-marker-end />
          <FabricUnder layout={layout} length={L} />
          {layout.placements.map((pl, i) => {
            const pts = layoutOutline(layout, pl);
            const piece = layout.pieces.find((p) => p.id === pl.pieceId);
            const size = piece?.size ?? "";
            const off = offStripe.has(i);
            const xs = pts.map((p) => p.x);
            const ys = pts.map((p) => p.y);
            const clash = clashing.has(i);
            const label = placementLabel(layout, i);
            return (
              <g
                key={`${pl.pieceId}#${pl.copy}`}
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-pressed={i === sel}
                aria-label={`${label}${clash ? ", por cima de outra" : ""}${off ? ", fora da listra" : ""}`}
                data-placement={i}
                data-clash={clash || undefined}
                data-off-stripe={off || undefined}
                className="cursor-grab touch-none outline-none active:cursor-grabbing"
                onPointerDown={(e) => onPointerDown(e, i)}
                onFocus={() => {
                  if (!drag.current) setSelected(i);
                }}
                onKeyDown={(e) => onPieceKeyDown(e, i)}
              >
                <polygon
                  points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={clash ? "#c43a26" : sizeColor(sizes, size)}
                  fillOpacity={clash ? 0.45 : 1}
                  stroke={clash || off ? "#a93220" : "#2b2622"}
                  strokeWidth={off ? W / 200 : W / 600}
                  strokeDasharray={off ? `${W / 60} ${W / 100}` : undefined}
                />
                <text
                  x={(Math.min(...xs) + Math.max(...xs)) / 2}
                  y={(Math.min(...ys) + Math.max(...ys)) / 2}
                  fontSize={W / 28}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#2b2622"
                  pointerEvents="none"
                >
                  {piece && pieceMark(piece)}
                </text>
              </g>
            );
          })}
          <FabricOver layout={layout} length={L} pxPerMm={height / full} />
          {/* O contorno da escolhida por cima de todas, sem mudar a ordem das peças (mudar tiraria o foco do teclado). */}
          {sel !== null && (
            <polygon
              points={layoutOutline(layout, layout.placements[sel]!).map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={clashing.has(sel) ? "#a93220" : "#2b5c9b"}
              strokeWidth={W / 180}
              pointerEvents="none"
              data-selection
            />
          )}
        </svg>
      </div>

      {conflicts.length > 0 && (
        <p className={ui.error} role="status" data-conflicts={conflicts.length}>
          {conflictText(layout, conflicts)}
        </p>
      )}
      {unmatched.length > 0 && (
        <p className={ui.error} role="status" data-unmatched={unmatched.length}>
          {matchText(layout, unmatched)}
        </p>
      )}
      <p className="text-sm text-tinta-suave" role="status" data-editor-note>
        {note}
      </p>
      <p className="text-xs text-tinta-suave" id={`${id}-ajuda`}>
        Arraste a peça, ou use as setas do teclado (1 cm; com Shift, 1 mm) e R para girar. O fio continua no comprimento do tecido.{layout.links?.length ? " A peça casada anda de repetição em repetição da listra." : ""} Antes de mexer:{" "}
        {formatMeters(edit.original.lengthMm)}, {formatEfficiency(edit.original.efficiency)}.
      </p>
    </div>
  );
}
