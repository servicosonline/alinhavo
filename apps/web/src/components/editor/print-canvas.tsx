"use client";

import { imageData, printSpot, spotCorners, viewPrints, type FinishShape, type PatternDocument, type Point, type PrintBox, type PrintView } from "@alinhavo/geometry";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { printSheet } from "@/lib/editor/print-sheet";
import { formatCm } from "@/lib/units";
import { piecePath, polygonPath } from "./svg-path";
import { fitBox, useViewport, zoomAt, ZoomButtons, type Viewport } from "./use-viewport";

/** A arte pega pelo corpo, por um canto (0–3, na ordem de `spotCorners`) ou pela alça de giro. */
export type PrintGrip = "body" | "rotate" | 0 | 1 | 2 | 3;
/** `from`: onde o gesto começou, na peça que se vê. */
export type PrintTarget = { key: string; finishId: string; grip: PrintGrip; from: Point };
export type PrintSelection = { key: string; finishId?: string } | null;

type Props = {
  doc: PatternDocument;
  views: readonly PrintView[];
  /** Os outros acabamentos (pesponto, zíper, etiqueta…), só para ver: por peça da Prova. */
  passive: ReadonlyMap<string, readonly FinishShape[]>;
  selection: PrintSelection;
  /** Só olhar: leitura, ou um tamanho que não é o base. */
  readOnly: boolean;
  fabricColor: string;
  fitKey: number;
  onSelect: (s: PrintSelection) => void;
  onDragStart: (t: PrintTarget) => void;
  /** `delta` em mm desde o começo; `px`: um pixel da tela, em mm. */
  onDragMove: (t: PrintTarget, delta: Point, px: number, free: boolean) => void;
  onDragEnd: () => void;
  /** Arquivo solto numa peça (null: fora de todas). */
  onDropFile: (file: File, at: { key: string; center: Point } | null) => void;
};

const CORNERS = [0, 1, 2, 3] as const;
const FIT_MARGIN_PX = 24;
const ZOOM_FOOT_PX = 32;

/** O quadro do modo Estampa: as peças abertas, na cor do tecido, com as artes para mexer. O molde aqui não muda. */
/** Enquadra acima dos botões de zoom, que no celular cobriam a última peça. */
function fitSheet(box: PrintBox, size: { w: number; h: number }): Viewport {
  const v = fitBox(box, { w: size.w, h: size.h - ZOOM_FOOT_PX }, FIT_MARGIN_PX);
  return { ...v, cy: v.cy + ZOOM_FOOT_PX / 2 / v.scale };
}

export function PrintCanvas({ doc, views, passive, selection, readOnly, fabricColor, fitKey, onSelect, onDragStart, onDragMove, onDragEnd, onDropFile }: Props) {
  const clip = useId();
  const [aspect, setAspect] = useState(1);
  const sheet = useMemo(() => printSheet(views, aspect), [views, aspect]);
  const { wrapRef, svgRef, size, vp, setVp, vb, toMm, zoomBy } = useViewport(fitKey, (s) => fitSheet(printSheet(views, s.w / s.h).box, s));
  // O quadro mudou de tamanho (a Prova abriu ao lado, o celular virou): as peças se arrumam de novo e cabem nele.
  const box = sheet.box;
  if (size.w > 0 && Math.abs(size.w / size.h - aspect) > 1e-3) setAspect(size.w / size.h);
  const fitted = useRef(0);
  useEffect(() => {
    if (size.w === 0 || fitted.current === aspect) return;
    fitted.current = aspect;
    setVp(fitSheet(box, size));
  }, [aspect, box, size, setVp]);

  const [over, setOver] = useState<string | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{ mode: "pan"; start: Point; vp: Viewport } | { mode: "edit"; target: PrintTarget; start: Point; moved: boolean } | { mode: "pinch"; gap: number; mid: Point; vp: Viewport } | null>(null);

  const inPiece = (key: string, sheetPoint: Point): Point => {
    const at = sheet.places[key] ?? { x: 0, y: 0 };
    return { x: sheetPoint.x - at.x, y: sheetPoint.y - at.y };
  };
  const local = (p: Point): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top };
  };

  function onPointerDown(e: React.PointerEvent) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ponteiro já solto: o gesto segue sem captura
    }
    const touching = [...pointers.current.values()];
    if (touching.length === 2) {
      // Segundo dedo: aproxima e move a vista. A arte fica onde estava.
      if (drag.current?.mode === "edit" && drag.current.moved) onDragEnd();
      const [a, b] = touching as [Point, Point];
      drag.current = { mode: "pinch", gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), vp };
      return;
    }
    if (touching.length > 2) return;
    const at = toMm(e.clientX, e.clientY);
    const el = (e.target as Element).closest<SVGElement>("[data-hit]");
    const key = el?.dataset.view;
    const finishId = el?.dataset.finishId;
    if (key && finishId) {
      const grip = el.dataset.grip === "rotate" ? "rotate" : (CORNERS.find((c) => String(c) === el.dataset.grip) ?? "body");
      onSelect({ key, finishId });
      drag.current = readOnly ? null : { mode: "edit", target: { key, finishId, grip, from: inPiece(key, at) }, start: at, moved: false };
      return;
    }
    onSelect(key ? { key } : null);
    drag.current = { mode: "pan", start: { x: e.clientX, y: e.clientY }, vp };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (!d) return;
    if (d.mode === "pinch") {
      const [a, b] = [...pointers.current.values()] as [Point, Point | undefined];
      if (!b) return;
      const mid = local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const zoomed = zoomAt(d.vp, size, d.mid, Math.hypot(a.x - b.x, a.y - b.y) / d.gap);
      setVp({ ...zoomed, cx: zoomed.cx - (mid.x - d.mid.x) / zoomed.scale, cy: zoomed.cy - (mid.y - d.mid.y) / zoomed.scale });
      return;
    }
    if (d.mode === "pan") {
      setVp({ ...d.vp, cx: d.vp.cx - (e.clientX - d.start.x) / d.vp.scale, cy: d.vp.cy - (e.clientY - d.start.y) / d.vp.scale });
      return;
    }
    const now = toMm(e.clientX, e.clientY);
    const delta = { x: now.x - d.start.x, y: now.y - d.start.y };
    if (!d.moved) {
      if (Math.hypot(delta.x, delta.y) * vp.scale < 3) return; // ignora tremidas de clique
      d.moved = true;
      onDragStart(d.target);
    }
    onDragMove(d.target, delta, 1 / vp.scale, e.ctrlKey || e.metaKey);
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.mode === "pinch") {
      // Tirou um dedo: espera tirar o outro antes de pegar alguma coisa de novo.
      if (pointers.current.size === 0) drag.current = null;
      return;
    }
    drag.current = null;
    if (d?.mode !== "edit") return;
    if (d.moved) onDragEnd();
    else if (d.target.grip === "body" && e.type !== "pointercancel") {
      // Clique sem arrastar: vale a arte de cima naquele ponto, mesmo com outra maior escolhida.
      const top = document.elementsFromPoint(e.clientX, e.clientY).find((el): el is SVGElement => el instanceof SVGElement && !!el.dataset.art);
      if (top?.dataset.view) onSelect({ key: top.dataset.view, finishId: top.dataset.art });
    }
  }

  const keyUnder = (e: React.DragEvent) => (e.target as Element).closest<SVGElement>("[data-view]")?.dataset.view ?? null;
  const px = (n: number) => n / vp.scale;

  return (
    <div
      ref={wrapRef}
      className="relative h-full w-full overflow-hidden bg-white"
      data-print-canvas
      onDragOver={(e) => {
        e.preventDefault();
        setOver(keyUnder(e));
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(null);
        const file = e.dataTransfer.files[0];
        const key = keyUnder(e);
        if (file) onDropFile(file, key ? { key, center: inPiece(key, toMm(e.clientX, e.clientY)) } : null);
      }}
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label="Peças abertas, para pôr a estampa"
        className="block h-full w-full touch-none select-none"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {views.map((view, n) => {
          const at = sheet.places[view.key];
          if (!at) return null;
          const chosen = selection?.key === view.key;
          const d = piecePath(view.piece);
          const { minX, minY, maxX, maxY } = view.box;
          return (
            <g key={view.key} transform={`translate(${at.x} ${at.y})`} data-print-view={view.key}>
              <clipPath id={`${clip}-${n}`}>
                <path d={d} />
              </clipPath>
              <g className="pointer-events-none">
                <text x={(minX + maxX) / 2} y={minY - px(20)} textAnchor="middle" fontSize={nameSize(view, px)} fontWeight={chosen ? 600 : 500} fill={chosen ? "var(--linha)" : "var(--tinta)"}>
                  {view.name}
                </text>
                <text x={(minX + maxX) / 2} y={minY - px(7)} textAnchor="middle" fontSize={px(10)} fill="var(--tinta-suave)">
                  {formatCm(maxX - minX)} × {formatCm(maxY - minY)} cm
                </text>
              </g>
              <path
                d={d}
                fill={fabricColor}
                stroke={over === view.key || chosen ? "var(--linha)" : "var(--tinta)"}
                strokeWidth={over === view.key ? 3 : chosen ? 2 : 1.25}
                vectorEffect="non-scaling-stroke"
                data-hit="piece"
                data-view={view.key}
              />
              {/* Fora da peça, só a arte escolhida aparece, fraca: é o que a tesoura leva. */}
              {viewPrints(view).map((f) => {
                const spot = printSpot(view, f.id)!;
                const art = {
                  href: imageData(doc.images, f.imageId),
                  transform: `translate(${spot.center.x} ${spot.center.y}) rotate(${spot.rotation})${spot.flipped ? " scale(-1 1)" : ""}`,
                  x: -spot.width / 2,
                  y: -spot.height / 2,
                  width: spot.width,
                  height: spot.height,
                  // Como na Prova: a imagem enche o retângulo.
                  preserveAspectRatio: "none",
                };
                return (
                  <g key={f.id}>
                    {chosen && selection?.finishId === f.id && <image {...art} opacity={0.25} className="pointer-events-none" />}
                    <g clipPath={`url(#${clip}-${n})`}>
                      <image {...art} className={readOnly ? "cursor-pointer" : "cursor-move"} data-hit="print" data-view={view.key} data-finish-id={f.id} data-art={f.id} />
                    </g>
                  </g>
                );
              })}
              <PassiveFinishes shapes={passive.get(view.key)} />
            </g>
          );
        })}
        {views.map((view) => {
          const at = sheet.places[view.key];
          return at && selection?.key === view.key && selection.finishId && viewPrints(view).some((f) => f.id === selection.finishId) ? (
            <g key={view.key} transform={`translate(${at.x} ${at.y})`}>
              <PrintFrame view={view} finishId={selection.finishId} px={px} readOnly={readOnly} />
            </g>
          ) : null;
        })}
      </svg>
      <ZoomButtons scale={vp.scale} onZoom={zoomBy} />
    </div>
  );
}

/** O nome cabe em cima da própria peça: na estreita, em letra menor, para não entrar no da vizinha. */
const nameSize = (view: PrintView, px: (n: number) => number) => Math.min(px(12), Math.max(px(8), (view.box.maxX - view.box.minX) / (view.name.length * 0.52)));

/** Pesponto, zíper, etiqueta, bordado e pedras: só a referência de onde estão. Mexe-se neles no Molde. */
function PassiveFinishes({ shapes }: { shapes: readonly FinishShape[] | undefined }) {
  if (!shapes?.length) return null;
  const line = { fill: "none", stroke: "var(--tinta)", strokeWidth: 1, strokeOpacity: 0.45, vectorEffect: "non-scaling-stroke" as const };
  const pts = (l: readonly Point[]) => l.map((p) => `${p.x},${p.y}`).join(" ");
  return (
    <g className="pointer-events-none">
      {shapes.map((s) =>
        s.kind === "pesponto" ? (
          s.lines.map((l, i) => <polyline key={`${s.id}:${i}`} points={pts(l)} {...line} strokeDasharray="4 3" />)
        ) : s.kind === "ziper" ? (
          <polyline key={s.id} points={pts(s.axis)} {...line} strokeWidth={2} />
        ) : s.kind === "pedraria" ? (
          <g key={s.id}>
            {s.stones.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={s.radius} fill={s.color} fillOpacity={0.7} />
            ))}
          </g>
        ) : (
          <path key={s.id} d={polygonPath(s.corners)} {...line} strokeDasharray="2 2" />
        ),
      )}
    </g>
  );
}

/** A arte escolhida: moldura, medida, cantos, a alça de giro e a guia do meio da peça. */
function PrintFrame({ view, finishId, px, readOnly }: { view: PrintView; finishId: string; px: (n: number) => number; readOnly: boolean }) {
  const spot = printSpot(view, finishId);
  if (!spot) return null;
  const corners = spotCorners(spot);
  const top = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
  const up = { x: (corners[0].x - corners[3].x) / spot.height, y: (corners[0].y - corners[3].y) / spot.height };
  const knob = { x: top.x + up.x * px(28), y: top.y + up.y * px(28) };
  const low = Math.max(...corners.map((c) => c.y));
  const hit = (grip: string) => ({ "data-hit": "print", "data-view": view.key, "data-finish-id": finishId, "data-grip": grip });
  const grip = (key: string, at: Point, cursor: string, shape: React.ReactNode) => (
    <g key={key} transform={`translate(${at.x} ${at.y})`} className={cursor} {...hit(key)}>
      {/* Área de toque: 44 px no dedo. */}
      <circle r={px(13)} className="pointer-coarse:hidden" fill="transparent" />
      <circle r={px(22)} className="hidden pointer-coarse:block" fill="transparent" />
      {shape}
    </g>
  );
  return (
    <g data-print-selected={finishId}>
      {Math.abs(spot.center.x - view.centerX) < 0.05 && (
        <line x1={view.centerX} x2={view.centerX} y1={view.box.minY} y2={view.box.maxY} stroke="var(--linha)" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" className="pointer-events-none" data-center-guide />
      )}
      <path d={polygonPath(corners)} fill="transparent" stroke="var(--linha)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className={readOnly ? "" : "cursor-move"} {...hit("body")} />
      <g className="pointer-events-none" transform={`translate(${spot.center.x} ${low + px(20)})`}>
        <rect x={-px(52)} y={-px(10)} width={px(104)} height={px(17)} rx={px(3)} fill="var(--tinta)" />
        <text textAnchor="middle" y={px(2.5)} fontSize={px(11)} fill="var(--papel)" data-print-size>
          {formatCm(spot.width)} × {formatCm(spot.height)} cm
        </text>
      </g>
      {!readOnly && (
        <>
          <line x1={top.x} y1={top.y} x2={knob.x} y2={knob.y} stroke="var(--linha)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="pointer-events-none" />
          {grip("rotate", knob, "cursor-grab", <circle r={px(6)} fill="white" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
          {CORNERS.map((c) =>
            grip(
              String(c),
              corners[c],
              (corners[c].x - spot.center.x) * (corners[c].y - spot.center.y) > 0 ? "cursor-nwse-resize" : "cursor-nesw-resize",
              <rect x={-px(5)} y={-px(5)} width={px(10)} height={px(10)} fill="white" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />,
            ),
          )}
        </>
      )}
    </g>
  );
}
