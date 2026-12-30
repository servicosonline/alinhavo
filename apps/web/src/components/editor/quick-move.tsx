"use client";

import type { CurveLengthMode } from "@alinhavo/geometry";
import type { Point } from "@alinhavo/geometry";
import { useState } from "react";
import { CmField } from "../fields";
import { ui } from "../ui";

const WAYS: { label: string; d: Point }[] = [
  { label: "← Esquerda", d: { x: -1, y: 0 } },
  { label: "Direita →", d: { x: 1, y: 0 } },
  { label: "↑ Subir", d: { x: 0, y: -1 } },
  { label: "↓ Descer", d: { x: 0, y: 1 } },
];

/** "Andar 1,5 cm": a distância e para onde. `onOut` só onde há um lado de fora (ponto ou borda). */
export function MoveControl({ onMove, onOut }: { onMove: (d: Point) => void; onOut?: (mm: number) => void }) {
  const [mm, setMm] = useState(10);
  const button = `${ui.buttonGhost} text-xs`;
  return (
    <div className="space-y-2" data-andar>
      <CmField label="Andar" valueMm={mm} min={0.1} max={1000} onCommit={(v) => v !== null && setMm(v)} />
      <div className="grid grid-cols-2 gap-2">
        {onOut && (
          <>
            <button type="button" className={button} onClick={() => onOut(mm)}>
              Para fora
            </button>
            <button type="button" className={button} onClick={() => onOut(-mm)}>
              Para dentro
            </button>
          </>
        )}
        {WAYS.map((w) => (
          <button key={w.label} type="button" className={button} onClick={() => onMove({ x: w.d.x * mm, y: w.d.y * mm })}>
            {w.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-tinta-suave">No teclado: as setas andam 1 mm; com Shift, 1 cm.</p>
    </div>
  );
}

/** Vários pontos escolhidos. */
export function PointsInspector({
  count,
  readOnly,
  onMove,
  onAlign,
  onRemove,
}: {
  count: number;
  readOnly: boolean;
  onMove: (d: Point) => void;
  onAlign: (line: "horizontal" | "vertical") => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-4" data-varios="pontos">
      <h3 className={ui.eyebrow}>{count} pontos escolhidos</h3>
      {!readOnly && (
        <>
          <MoveControl onMove={onMove} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${ui.buttonGhost} text-xs`} onClick={() => onAlign("horizontal")} title="Todos na altura do primeiro ponto escolhido">
              Mesma altura
            </button>
            <button type="button" className={`${ui.buttonGhost} text-xs`} onClick={() => onAlign("vertical")} title="Todos no prumo do primeiro ponto escolhido">
              Mesmo prumo
            </button>
          </div>
          <button type="button" className={`${ui.buttonGhost} w-full`} onClick={onRemove} title="Delete">
            Apagar os pontos
          </button>
        </>
      )}
    </div>
  );
}

/** Várias partes escolhidas. */
export function PiecesInspector({ names, readOnly, onMove }: { names: string[]; readOnly: boolean; onMove: (d: Point) => void }) {
  return (
    <div className="space-y-4" data-varios="partes">
      <div>
        <h3 className={ui.eyebrow}>{names.length} partes escolhidas</h3>
        <p className="mt-1 text-sm">{names.join(", ")}</p>
      </div>
      {!readOnly && <MoveControl onMove={onMove} />}
    </div>
  );
}

/** Comprimento exato da curva: abrir a curva com as pontas paradas, ou levar o ponto final. */
export function CurveLength({ lengthMm, onLength }: { lengthMm: number; onLength: (mm: number, mode: CurveLengthMode) => void }) {
  const [mode, setMode] = useState<CurveLengthMode>("pontas");
  return (
    <fieldset className="space-y-2" data-comprimento-curva>
      <CmField label="Comprimento exato da curva" valueMm={Math.round(lengthMm * 10) / 10} min={1} max={10000} onCommit={(mm) => mm !== null && onLength(mm, mode)} />
      <div className="space-y-1 text-xs">
        {(
          [
            ["pontas", "Pontas paradas: a curva abre ou fecha"],
            ["formato", "Mesmo desenho: o ponto final anda"],
          ] as const
        ).map(([id, text]) => (
          <label key={id} className="flex items-center gap-2">
            <input type="radio" name="modo-comprimento" checked={mode === id} onChange={() => setMode(id)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
