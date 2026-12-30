"use client";

import {
  areaCorners,
  finishArea,
  pieceAtSize,
  pieceCenterX,
  seamAllowanceOutline,
  segmentLengths,
  segmentStart,
  type LabelInfo,
  type PatternDocument,
  type Point,
} from "@alinhavo/geometry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { canvasTextObstacles, foldText, labelStep, notchSpots, seamRadius, segmentMid } from "@/lib/editor/canvas-labels";
import { selectedPieces, selectedPoints, type Selection } from "@/lib/editor/selection";
import type { Guide } from "@/lib/editor/snap";
import { formatCm } from "@/lib/units";
import { piecePath, polygonPath, segmentPath } from "./svg-path";
import { FinishesLayer } from "./finishes-layer";
import { InternalsLayer } from "./internals-layer";
import { LabelLayer } from "./label-layer";
import { NotchesAndDartsLayer } from "./notches-darts-layer";

export type { Selection };

export type DragTarget =
  | { kind: "point"; pieceId: string; pointId: string }
  | { kind: "handle"; pieceId: string; index: number; handle: "c1" | "c2" }
  | { kind: "piece"; pieceId: string }
  | FinishTarget;

/** A arte pelo corpo (mover), por um canto (redimensionar) ou pela alça de cima (girar); `from`: onde o arrasto começou, em mm. */
export type FinishTarget = { kind: "finish"; pieceId: string; finishId: string; grip: "body" | "rotate" | 0 | 1 | 2 | 3; from: Point };

type Viewport = { cx: number; cy: number; scale: number }; // centro em mm, px por mm

/**
 * Ferramenta do editor. "multi" escolhe vários itens (o mesmo que segurar
 * Shift em "select"). Nas outras, o clique não seleciona nem arrasta:
 * vai para `onToolClick` com o alvo (ponto, segmento, parte ou nada) e a
 * posição em mm; arrastar o fundo continua movendo a vista.
 */
export type EditorTool = "select" | "multi" | "measure" | "line" | "hole" | "transfer";

/** Teclas durante o arrasto: Shift trava num eixo, Ctrl solta o ímã. */
export type DragKeys = { lock: boolean; free: boolean };

/** Alvo de um clique no quadro. */
export type CanvasHit = Exclude<DragTarget, FinishTarget> | { kind: "segment"; pieceId: string; index: number };

const MIN_SCALE = 0.05;
const MAX_SCALE = 40;

type Props = {
  doc: PatternDocument;
  /** Tamanho desenhado. Fora do base, o desenho é só para consulta. */
  viewSize: string;
  /** Referência e tecido do produto, para a etiqueta de cada parte. */
  labelInfo?: LabelInfo;
  /** Sobrepõe o contorno de todos os outros tamanhos. */
  showGrade: boolean;
  selection: Selection;
  readOnly: boolean;
  /** Mude o número para enquadrar todas as partes na tela. */
  fitKey: number;
  /** Esperando o clique no segmento que completa uma costura. */
  sewing?: boolean;
  tool?: EditorTool;
  onToolClick?: (click: { hit: CanvasHit | null; at: Point }) => void;
  /** Desenho da ferramenta por cima de tudo (`px` converte pixels de tela em mm). */
  overlay?: (px: (n: number) => number) => React.ReactNode;
  onSelect: (s: Selection) => void;
  /** Clique que põe ou tira o item da escolha (Shift, ou a ferramenta Vários). */
  onToggle?: (hit: { kind: "point"; pieceId: string; pointId: string } | { kind: "piece"; pieceId: string }) => void;
  /** Retângulo arrastado no fundo: escolhe os pontos de dentro. */
  onBox?: (a: Point, b: Point) => void;
  /** Linhas do ímã durante o arrasto. */
  guides?: readonly Guide[];
  /** Contornos de outra versão, por baixo, para comparar. */
  compare?: readonly { key: string; d: string }[];
  onDragStart: (t: DragTarget) => void;
  /** `delta` em mm desde o início do arrasto; `px`: um pixel da tela, em mm. */
  onDragMove: (t: DragTarget, delta: Point, px: number, keys: DragKeys) => void;
  onDragEnd: (t: DragTarget) => void;
};

export function PatternCanvas({
  doc: source,
  viewSize,
  labelInfo,
  showGrade,
  selection,
  readOnly: readOnlyProp,
  fitKey,
  sewing = false,
  tool = "select",
  onToolClick,
  overlay,
  onSelect,
  onToggle,
  onBox,
  guides,
  compare,
  onDragStart,
  onDragMove,
  onDragEnd,
}: Props) {
  // O que se vê: o documento no tamanho escolhido. Edita-se só no base.
  const doc = useMemo(
    () =>
      viewSize === source.baseSize || !source.sizes.includes(viewSize)
        ? source
        : { ...source, pieces: source.pieces.map((p) => pieceAtSize(p, viewSize)) },
    [source, viewSize],
  );
  const readOnly = readOnlyProp || doc !== source;
  const ghosts = useMemo(
    () =>
      showGrade
        ? source.pieces.flatMap((p) =>
            source.sizes
              .filter((s) => s !== viewSize)
              .map((s) => ({ key: `${p.id}:${s}`, d: piecePath(pieceAtSize(p, s)) })),
          )
        : [],
    [source, showGrade, viewSize],
  );
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const measured = size.w > 0 && size.h > 0;
  const [vp, setVp] = useState<Viewport>({ cx: 150, cy: 300, scale: 1 });
  const drag = useRef<
    | { mode: "pan"; startClient: Point; startVp: Viewport }
    /** `toggle`: com Shift, soltar sem arrastar põe ou tira da escolha. */
    | { mode: "edit"; target: DragTarget; startMm: Point; moved: boolean; toggle: boolean }
    | { mode: "box"; startMm: Point }
    | null
  >(null);
  const [box, setBox] = useState<{ a: Point; b: Point } | null>(null);
  const selecting = tool === "select" || tool === "multi";
  const pointsSel = useMemo(() => new Set(selectedPoints(selection).map((r) => `${r.pieceId}:${r.pointId}`)), [selection]);
  const piecesSel = useMemo(() => new Set(selectedPieces(selection)), [selection]);

  // Tamanho do quadro em px.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: Math.max(1, entry.contentRect.width), h: Math.max(1, entry.contentRect.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const vb = useMemo(() => {
    const w = size.w / vp.scale;
    const h = size.h / vp.scale;
    return { x: vp.cx - w / 2, y: vp.cy - h / 2, w, h };
  }, [size, vp]);

  const toMm = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = svgRef.current!.getBoundingClientRect();
      return { x: vb.x + (clientX - rect.left) / vp.scale, y: vb.y + (clientY - rect.top) / vp.scale };
    },
    [vb, vp.scale],
  );

  // Contornos de corte (com margem), calculados uma vez por mudança do documento.
  const cutLines = useMemo(() => doc.pieces.map((p) => ({ id: p.id, d: polygonPath(seamAllowanceOutline(p)) })), [doc]);

  // Enquadrar tudo: só quando pedem (fitKey) ou quando o quadro ganha tamanho.
  // Documento e tamanho vêm por ref para que editar não reenquadre a tela.
  const latest = useRef({ doc, size });
  useEffect(() => {
    latest.current = { doc, size };
  });
  useEffect(() => {
    if (!measured) return;
    setVp(fitViewport(latest.current.doc, latest.current.size));
  }, [fitKey, measured]);

  // Zoom com a roda, em volta do cursor (listener não passivo para bloquear a rolagem da página).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      setVp((v) => {
        const factor = Math.exp(-e.deltaY * 0.0015);
        const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
        const w = rect.width / v.scale;
        const h = rect.height / v.scale;
        const mx = v.cx - w / 2 + (e.clientX - rect.left) / v.scale;
        const my = v.cy - h / 2 + (e.clientY - rect.top) / v.scale;
        // mantém o ponto sob o cursor parado
        const k = v.scale / scale;
        return { scale, cx: mx + (v.cx - mx) * k, cy: my + (v.cy - my) * k };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (factor: number) => setVp((v) => ({ ...v, scale: clamp(v.scale * factor, MIN_SCALE, MAX_SCALE) }));

  // Um só tratador para o SVG inteiro: os elementos clicáveis levam data-hit e
  // os dados do alvo. Assim nenhum callback com refs desce como propriedade.
  function capture(pointerId: number) {
    try {
      svgRef.current?.setPointerCapture(pointerId);
    } catch {
      // ponteiro já solto: o arrasto segue sem captura
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    const at = toMm(e.clientX, e.clientY);
    const hit = parseHit((e.target as Element).closest("[data-hit]"), at);

    if (!selecting) {
      // Para as outras ferramentas, a arte é a parte que está debaixo dela.
      onToolClick?.({ hit: hit?.kind === "finish" ? { kind: "piece", pieceId: hit.pieceId } : hit, at });
      if (!hit) {
        drag.current = { mode: "pan", startClient: { x: e.clientX, y: e.clientY }, startVp: vp };
        capture(e.pointerId);
      }
      return;
    }

    // Vários de uma vez: só no quadro que recebe a escolha (não esperando costura).
    const many = !!onToggle && !sewing && (tool === "multi" || e.shiftKey);
    if (!hit && many) {
      drag.current = { mode: "box", startMm: at };
      setBox({ a: at, b: at });
      capture(e.pointerId);
      return;
    }

    if (!hit) {
      // fundo: limpa a seleção e começa a mover a vista
      onSelect(null);
      drag.current = { mode: "pan", startClient: { x: e.clientX, y: e.clientY }, startVp: vp };
      capture(e.pointerId);
      return;
    }
    if (hit.kind === "point" || hit.kind === "piece") {
      const chosen = hit.kind === "point" ? pointsSel.has(`${hit.pieceId}:${hit.pointId}`) : piecesSel.has(hit.pieceId);
      // Pegar um item já escolhido arrasta a escolha inteira; com Shift, quem decide é o soltar.
      if (!many && !(chosen && (selection?.kind === "points" || selection?.kind === "pieces"))) onSelect(hit);
      if (readOnly) {
        if (many) onToggle(hit);
        return;
      }
      drag.current = { mode: "edit", target: hit, startMm: at, moved: false, toggle: many };
      capture(e.pointerId);
      return;
    }
    if (many && (hit.kind === "segment" || (hit.kind === "handle" && (tool === "multi" || pointsSel.size > 0)))) {
      // Errou o ponto por pouco e pegou a borda ou a alça: vale como clique na parte, e a escolha fica.
      onToggle({ kind: "piece", pieceId: hit.pieceId });
      return;
    }
    if (hit.kind === "segment") {
      onSelect({ kind: "segment", pieceId: hit.pieceId, index: hit.index });
      return;
    }
    if (hit.kind === "handle") {
      onSelect({ kind: "segment", pieceId: hit.pieceId, index: hit.index });
    } else {
      onSelect({ kind: "piece", pieceId: hit.pieceId, finishId: hit.finishId });
    }
    if (readOnly) return;
    drag.current = { mode: "edit", target: hit, startMm: at, moved: false, toggle: false };
    capture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (d.mode === "pan") {
      setVp({
        ...d.startVp,
        cx: d.startVp.cx - (e.clientX - d.startClient.x) / d.startVp.scale,
        cy: d.startVp.cy - (e.clientY - d.startClient.y) / d.startVp.scale,
      });
      return;
    }
    const now = toMm(e.clientX, e.clientY);
    if (d.mode === "box") {
      setBox({ a: d.startMm, b: now });
      return;
    }
    const delta = { x: now.x - d.startMm.x, y: now.y - d.startMm.y };
    if (!d.moved) {
      if (Math.hypot(delta.x, delta.y) * vp.scale < 3) return; // ignora tremidas de clique
      d.moved = true;
      onDragStart(d.target);
    }
    onDragMove(d.target, delta, 1 / vp.scale, { lock: e.shiftKey, free: e.ctrlKey || e.metaKey });
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (d?.mode === "box") {
      setBox(null);
      if (e.type !== "pointercancel") onBox?.(d.startMm, toMm(e.clientX, e.clientY));
    }
    if (d?.mode !== "edit") return;
    if (d.moved) onDragEnd(d.target);
    else if (d.toggle && e.type !== "pointercancel" && (d.target.kind === "point" || d.target.kind === "piece")) onToggle?.(d.target);
  }

  const px = (n: number) => n / vp.scale; // n pixels de tela em mm
  const step = labelStep(vp.scale);
  const spots = useMemo(() => notchSpots(doc, step), [doc, step]);
  const texts = useMemo(() => canvasTextObstacles(doc, step, spots), [doc, step, spots]);

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-white">
      <svg
        ref={svgRef}
        role="img"
        aria-label="Área de desenho do molde"
        className={`block h-full w-full touch-none select-none ${sewing || tool !== "select" ? "cursor-crosshair" : ""}`}
        data-sewing={sewing ? "" : undefined}
        data-tool={tool}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          <pattern id="grade-1cm" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M10 0H0V10" fill="none" stroke="rgb(29 27 24 / 0.06)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </pattern>
          <pattern id="grade-10cm" width="100" height="100" patternUnits="userSpaceOnUse">
            <rect width="100" height="100" fill="url(#grade-1cm)" />
            <path d="M100 0H0V100" fill="none" stroke="rgb(29 27 24 / 0.16)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </pattern>
        </defs>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={vp.scale > 0.4 ? "url(#grade-10cm)" : "white"} />

        {/* Outros tamanhos da grade, só o contorno */}
        <g className="pointer-events-none" data-grade-overlay>
          {ghosts.map((g) => (
            <path key={g.key} d={g.d} fill="none" stroke="rgb(92 86 76 / 0.55)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
        </g>

        {doc.pieces.map((piece) => {
          const selectedPiece = piecesSel.has(piece.id) || (selection !== null && "pieceId" in selection && selection.pieceId === piece.id);
          const cut = cutLines.find((c) => c.id === piece.id)?.d ?? "";
          return (
            <g key={piece.id}>
              <path d={cut} fill="none" stroke="var(--linha)" strokeWidth={1} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
              <path
                d={piecePath(piece)}
                fill={selectedPiece ? "rgb(194 65 45 / 0.06)" : "rgb(246 241 231 / 0.7)"}
                stroke="var(--tinta)"
                strokeWidth={selectedPiece ? 2 : 1.5}
                vectorEffect="non-scaling-stroke"
                className={!selecting ? "cursor-crosshair" : readOnly ? "cursor-pointer" : "cursor-move"}
                data-hit="piece"
                data-piece={piece.id}
              >
                {/* O nome ao parar o mouse: no zoom pequeno, a parte estreita fica sem a etiqueta (label-layer.tsx). */}
                <title>{piece.name}</title>
              </path>
              {/* Dobra: traço-ponto, a convenção do molde para "cortar na dobra" */}
              {piece.fold !== undefined && piece.outline[piece.fold] && (
                <g className="pointer-events-none" data-fold={piece.fold}>
                  <path
                    d={segmentPath(piece, piece.fold)}
                    fill="none"
                    stroke="var(--tinta)"
                    strokeWidth={2.5}
                    strokeDasharray="14 4 2 4"
                    vectorEffect="non-scaling-stroke"
                  />
                  <FoldLabel piece={piece} index={piece.fold} px={px} />
                </g>
              )}
              {/* Costuras: segmento em azul com o número da costura */}
              {doc.seams.flatMap((seam, n) =>
                // Costura com o próprio par (a igual a b): o segmento aparece uma vez só.
                (seam.a.piece === seam.b.piece && seam.a.segment === seam.b.segment ? [seam.a] : [seam.a, seam.b])
                  .filter((e) => e.piece === piece.id && piece.outline[e.segment])
                  .map((e) => {
                    const mid = segmentMid(piece, e.segment);
                    return (
                      <g key={`${seam.id}:${e.segment}`} className="pointer-events-none" data-seam={n + 1}>
                        <path d={segmentPath(piece, e.segment)} fill="none" stroke="var(--costura)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
                        <circle cx={mid.x} cy={mid.y} r={seamRadius(px)} fill="var(--costura)" />
                        <text x={mid.x} y={mid.y + px(3.5)} textAnchor="middle" fontSize={px(10)} fill="white">
                          {n + 1}
                        </text>
                      </g>
                    );
                  }),
              )}
              <FinishesLayer
                piece={piece}
                images={doc.images}
                px={px}
                cursor={!selecting ? "cursor-crosshair" : readOnly ? "cursor-pointer" : "cursor-move"}
              />
              <InternalsLayer piece={piece} px={px} />
              <NotchesAndDartsLayer piece={piece} px={px} spots={spots} />
              {/* Faixa larga e invisível em cada segmento, para clicar com folga */}
              {piece.outline.map((_, i) => (
                <path
                  key={i}
                  d={segmentPath(piece, i)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  vectorEffect="non-scaling-stroke"
                  className="cursor-pointer"
                  data-hit="segment"
                  data-piece={piece.id}
                  data-index={i}
                />
              ))}
              <LabelLayer piece={piece} size={viewSize} info={labelInfo} scale={vp.scale} texts={texts.get(piece.id)!} />
            </g>
          );
        })}

        {tool === "select" && <SelectionOverlay doc={doc} selection={selection} px={px} readOnly={readOnly} />}

        {doc.pieces.map((piece) =>
          Object.entries(piece.points).map(([id, p]) => {
            const sel = pointsSel.has(`${piece.id}:${id}`);
            return (
              <circle
                key={`${piece.id}:${id}`}
                cx={p.x}
                cy={p.y}
                r={px(sel ? 6 : 4.5)}
                fill={sel ? "var(--linha)" : "white"}
                stroke="var(--tinta)"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                className={!selecting ? "cursor-crosshair" : readOnly ? "cursor-pointer" : "cursor-grab"}
                data-hit="point"
                data-piece={piece.id}
                data-point={id}
              />
            );
          }),
        )}
        {/* Por cima dos pontos: a alça da arte que cai num ponto continua fácil de pegar. */}
        {tool === "select" && <FinishOverlay doc={doc} selection={selection} px={px} readOnly={readOnly} />}
        {/* A outra versão, para comparar */}
        {compare && compare.length > 0 && (
          <g className="pointer-events-none" data-compare-overlay>
            {compare.map((g) => (
              <path key={g.key} d={g.d} fill="none" stroke="var(--costura)" strokeWidth={2} strokeDasharray="8 4" vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        )}

        {guides && guides.length > 0 && (
          <g className="pointer-events-none" data-snap-guides>
            {guides.map((g, i) => (
              <g key={i}>
                <line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke="var(--linha)" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                <circle cx={g.from.x} cy={g.from.y} r={px(7)} fill="none" stroke="var(--linha)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </g>
        )}
        {box && (
          <rect
            className="pointer-events-none"
            data-selection-box
            x={Math.min(box.a.x, box.b.x)}
            y={Math.min(box.a.y, box.b.y)}
            width={Math.abs(box.a.x - box.b.x)}
            height={Math.abs(box.a.y - box.b.y)}
            fill="rgb(194 65 45 / 0.08)"
            stroke="var(--linha)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {overlay && <g className="pointer-events-none">{overlay(px)}</g>}
      </svg>

      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-md border border-tinta/15 bg-white/90 p-1 text-sm shadow-sm">
        <button type="button" className="h-7 w-7 rounded hover:bg-papel-escuro" onClick={() => zoomBy(1 / 1.25)} aria-label="Afastar">
          −
        </button>
        <span className="w-14 text-center font-mono text-xs text-tinta-suave" aria-live="polite">
          {Math.round(vp.scale * 100)}%
        </span>
        <button type="button" className="h-7 w-7 rounded hover:bg-papel-escuro" onClick={() => zoomBy(1.25)} aria-label="Aproximar">
          +
        </button>
      </div>
    </div>
  );
}

function SelectionOverlay({
  doc,
  selection,
  px,
  readOnly,
}: {
  doc: PatternDocument;
  selection: Selection;
  px: (n: number) => number;
  readOnly: boolean;
}) {
  if (selection?.kind !== "segment") return null;
  const piece = doc.pieces.find((p) => p.id === selection.pieceId);
  const seg = piece?.outline[selection.index];
  if (!piece || !seg) return null;
  const a = piece.points[segmentStart(piece, selection.index)]!;
  const b = piece.points[seg.to]!;
  const len = segmentLengths(piece)[selection.index] ?? 0;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

  return (
    <g>
      <path d={segmentPath(piece, selection.index)} fill="none" stroke="var(--linha)" strokeWidth={3} vectorEffect="non-scaling-stroke" className="pointer-events-none" />
      {seg.kind === "cubic" &&
        (
          [
            ["c1", a, seg.c1],
            ["c2", b, seg.c2],
          ] as const
        ).map(([h, anchor, c]) => (
          <g key={h}>
            <line x1={anchor.x} y1={anchor.y} x2={c.x} y2={c.y} stroke="var(--tinta-suave)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <rect
              x={c.x - px(4)}
              y={c.y - px(4)}
              width={px(8)}
              height={px(8)}
              fill="var(--linha)"
              className={readOnly ? "" : "cursor-grab"}
              data-hit="handle"
              data-piece={piece.id}
              data-index={selection.index}
              data-handle={h}
            />
          </g>
        ))}
      <g className="pointer-events-none" transform={`translate(${mid.x} ${mid.y - px(10)})`}>
        <rect x={-px(30)} y={-px(10)} width={px(60)} height={px(16)} rx={px(3)} fill="var(--tinta)" />
        <text textAnchor="middle" y={px(2)} fontSize={px(11)} fill="var(--papel)">
          {formatCm(len)} cm
        </text>
      </g>
    </g>
  );
}

const CORNERS = [0, 1, 2, 3] as const;

/** A arte escolhida: moldura, medida em cm, cantos para redimensionar, a alça de girar e a guia do meio da parte. */
function FinishOverlay({ doc, selection, px, readOnly }: { doc: PatternDocument; selection: Selection; px: (n: number) => number; readOnly: boolean }) {
  if (selection?.kind !== "piece" || !selection.finishId) return null;
  const piece = doc.pieces.find((p) => p.id === selection.pieceId);
  const area = finishArea(piece, selection.finishId);
  if (!piece || !area) return null;
  const { center, corners } = areaCorners(piece, area);
  const middle = pieceCenterX(piece);
  const ys = Object.values(piece.points).map((p) => p.y);
  const top = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
  const up = { x: (corners[0].x - corners[3].x) / area.height, y: (corners[0].y - corners[3].y) / area.height };
  const knob = { x: top.x + up.x * px(26), y: top.y + up.y * px(26) };
  const low = Math.max(...corners.map((c) => c.y));
  const grip = (key: string, at: Point, cursor: string, shape: React.ReactNode) => (
    <g key={key} transform={`translate(${at.x} ${at.y})`} className={cursor} data-hit="finish" data-piece={piece.id} data-finish-id={area.id} data-grip={key}>
      <circle r={px(12)} fill="transparent" />
      {shape}
    </g>
  );
  return (
    <g data-finish-selected={area.id}>
      <g className="pointer-events-none">
        {Math.abs(center.x - middle) < 0.05 && (
          <line x1={middle} x2={middle} y1={Math.min(...ys)} y2={Math.max(...ys)} stroke="var(--linha)" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" data-center-guide />
        )}
        <path d={polygonPath(corners)} fill="none" stroke="var(--linha)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <g transform={`translate(${center.x} ${low + px(18)})`}>
          <rect x={-px(48)} y={-px(10)} width={px(96)} height={px(17)} rx={px(3)} fill="var(--tinta)" />
          <text textAnchor="middle" y={px(2.5)} fontSize={px(11)} fill="var(--papel)" data-finish-size>
            {formatCm(area.width)} × {formatCm(area.height)} cm
          </text>
        </g>
      </g>
      {!readOnly && (
        <>
          <line x1={top.x} y1={top.y} x2={knob.x} y2={knob.y} stroke="var(--linha)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="pointer-events-none" />
          {grip("rotate", knob, "cursor-grab", <circle r={px(6)} fill="white" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
          {CORNERS.map((c) =>
            grip(
              String(c),
              corners[c],
              // A diagonal do canto na tela, com a arte girada.
              (corners[c].x - center.x) * (corners[c].y - center.y) > 0 ? "cursor-nwse-resize" : "cursor-nesw-resize",
              <rect x={-px(5)} y={-px(5)} width={px(10)} height={px(10)} fill="white" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />,
            ),
          )}
        </>
      )}
    </g>
  );
}

/** Etiqueta "dobra" do lado de fora da parte, para não cobrir o nome dela. */
function FoldLabel({ piece, index, px }: { piece: PatternDocument["pieces"][number]; index: number; px: (n: number) => number }) {
  const t = foldText(piece, index, px);
  return (
    <text x={t.x} y={t.y} textAnchor={t.anchor} fontSize={t.size} fill="var(--tinta-suave)">
      {t.text}
    </text>
  );
}

type Hit = CanvasHit | FinishTarget;

/** Lê o alvo do clique a partir dos atributos data-* do elemento. */
function parseHit(el: Element | null, at: Point): Hit | null {
  if (!el) return null;
  const d = (el as SVGElement).dataset;
  const pieceId = d.piece;
  if (!pieceId) return null;
  const index = Number(d.index);
  switch (d.hit) {
    case "piece":
      return { kind: "piece", pieceId };
    case "point":
      return d.point ? { kind: "point", pieceId, pointId: d.point } : null;
    case "finish": {
      const grip = d.grip === "rotate" ? "rotate" : (CORNERS.find((c) => String(c) === d.grip) ?? "body");
      return d.finishId ? { kind: "finish", pieceId, finishId: d.finishId, grip, from: at } : null;
    }
    case "segment":
      return Number.isInteger(index) ? { kind: "segment", pieceId, index } : null;
    case "handle":
      return Number.isInteger(index) && (d.handle === "c1" || d.handle === "c2")
        ? { kind: "handle", pieceId, index, handle: d.handle }
        : null;
    default:
      return null;
  }
}

function fitViewport(doc: PatternDocument, size: { w: number; h: number }): Viewport {
  const pts = doc.pieces.flatMap((p) => seamAllowanceOutline(p));
  if (pts.length === 0) return { cx: 0, cy: 0, scale: 1 };
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const margin = 40; // px
  const scale = Math.min(
    (size.w - margin * 2) / Math.max(maxX - minX, 1),
    (size.h - margin * 2) / Math.max(maxY - minY, 1),
  );
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale: clamp(scale, MIN_SCALE, MAX_SCALE) };
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
