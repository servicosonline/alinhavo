"use client";

import type { Point } from "@alinhavo/geometry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type Viewport = { cx: number; cy: number; scale: number }; // centro em mm, px por mm
type Size = { w: number; h: number };

const MIN_SCALE = 0.05;
const MAX_SCALE = 40;
const MARGIN_PX = 40;
export const clampScale = (v: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));

/** A vista que mostra a caixa inteira, com respiro em volta. */
export function fitBox(box: { minX: number; minY: number; maxX: number; maxY: number } | null, size: Size, margin = MARGIN_PX): Viewport {
  if (!box) return { cx: 0, cy: 0, scale: 1 };
  const scale = Math.min((size.w - margin * 2) / Math.max(box.maxX - box.minX, 1), (size.h - margin * 2) / Math.max(box.maxY - box.minY, 1));
  return { cx: (box.minX + box.maxX) / 2, cy: (box.minY + box.maxY) / 2, scale: clampScale(scale) };
}

/** Aproxima ou afasta com o ponto do quadro (em px) parado. */
export function zoomAt(v: Viewport, size: Size, at: Point, factor: number): Viewport {
  const scale = clampScale(v.scale * factor);
  const mx = v.cx + (at.x - size.w / 2) / v.scale;
  const my = v.cy + (at.y - size.h / 2) / v.scale;
  const k = v.scale / scale;
  return { scale, cx: mx + (v.cx - mx) * k, cy: my + (v.cy - my) * k };
}

/**
 * A vista de um quadro em mm (molde ou estampa): o tamanho dele em px, a roda aproxima em volta do cursor e `fit`
 * enquadra quando `fitKey` muda ou quando o quadro ganha tamanho.
 */
export function useViewport(fitKey: number, fit: (size: Size) => Viewport) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const measured = size.w > 0 && size.h > 0;
  const [vp, setVp] = useState<Viewport>({ cx: 150, cy: 300, scale: 1 });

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

  // O desenho e o tamanho vêm por ref: mudar um deles não reenquadra a tela.
  const latest = useRef({ fit, size });
  useEffect(() => {
    latest.current = { fit, size };
  });
  useEffect(() => {
    if (!measured) return;
    setVp(latest.current.fit(latest.current.size));
  }, [fitKey, measured]);

  // Listener não passivo, para bloquear a rolagem da página.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      setVp((v) => zoomAt(v, { w: rect.width, h: rect.height }, { x: e.clientX - rect.left, y: e.clientY - rect.top }, Math.exp(-e.deltaY * 0.0015)));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (factor: number) => setVp((v) => ({ ...v, scale: clampScale(v.scale * factor) }));
  return { wrapRef, svgRef, size, vp, setVp, vb, toMm, zoomBy };
}

export function ZoomButtons({ scale, onZoom }: { scale: number; onZoom: (factor: number) => void }) {
  return (
    <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-md border border-tinta/15 bg-white/90 p-1 text-sm shadow-sm">
      <button type="button" className="h-7 w-7 rounded hover:bg-papel-escuro" onClick={() => onZoom(1 / 1.25)} aria-label="Afastar">
        −
      </button>
      <span className="w-14 text-center font-mono text-xs text-tinta-suave" aria-live="polite">
        {Math.round(scale * 100)}%
      </span>
      <button type="button" className="h-7 w-7 rounded hover:bg-papel-escuro" onClick={() => onZoom(1.25)} aria-label="Aproximar">
        +
      </button>
    </div>
  );
}
