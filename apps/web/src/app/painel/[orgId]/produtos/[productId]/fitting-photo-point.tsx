"use client";

/**
 * A foto da prova com o ponto do ajuste: um toque marca; pelo teclado, Enter põe no meio e as setas movem
 * (Shift anda mais; Delete tira). A posição também sai escrita, para quem não vê a imagem.
 */
type Point = { x: number; y: number } | null;

const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const MOVES: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export const pointText = (p: Point) => (p ? `Ponto marcado a ${pct(p.x)} da esquerda e ${pct(p.y)} do alto.` : "Nenhum ponto marcado.");

export function FittingPhotoPoint({ src, label, point, onChange }: { src: string; label: string; point: Point; onChange: (p: Point) => void }) {
  return (
    <div className="space-y-1">
      <button
        type="button"
        className="relative block w-full max-w-xs cursor-crosshair overflow-hidden rounded-lg border border-tinta/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-costura"
        aria-label={`Marcar o ponto na ${label}. ${pointText(point)} Enter marca no meio; as setas movem.`}
        onClick={(e) => {
          // Enter e Espaço geram um clique sem coordenada: começa no meio, sem tirar o que já está.
          if (e.detail === 0) return onChange(point ?? { x: 0.5, y: 0.5 });
          const box = e.currentTarget.getBoundingClientRect();
          onChange({ x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) });
        }}
        onKeyDown={(e) => {
          if (!point) return;
          if (e.key === "Delete" || e.key === "Backspace") {
            e.preventDefault();
            return onChange(null);
          }
          const move = MOVES[e.key];
          if (!move) return;
          e.preventDefault();
          const step = e.shiftKey ? 0.1 : 0.02;
          onChange({ x: clamp(point.x + move[0] * step), y: clamp(point.y + move[1] * step) });
        }}
        data-photo-point
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- prévia local da foto ainda não enviada */}
        <img src={src} alt="" className="block h-auto w-full" />
        {point && (
          <span
            aria-hidden
            className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-linha shadow"
            style={{ left: pct(point.x), top: pct(point.y) }}
            data-point
          />
        )}
      </button>
      <p className="text-xs text-tinta-suave" aria-live="polite">
        {point ? pointText(point) : "Toque na foto para marcar o ponto (opcional)."}
        {point && (
          <button type="button" className="ml-2 min-h-9 underline underline-offset-2 hover:text-linha" onClick={() => onChange(null)}>
            Tirar o ponto
          </button>
        )}
      </p>
    </div>
  );
}
