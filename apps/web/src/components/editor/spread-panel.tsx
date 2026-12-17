"use client";

import { SPREAD_MAX_MM, SPREAD_MAX_SLASHES, type Piece, type SpreadSpec } from "@alinhavo/geometry";
import { useState } from "react";
import { CmField } from "../fields";
import { ui } from "../ui";

/**
 * Abrir e girar (Fase 12.7), no painel do segmento: este segmento abre (a
 * barra do godê, a cabeça da manga bufante) e a borda escolhida fica presa.
 * Os cortes saem igualmente espaçados; cada um abre a mesma medida.
 */
export function SpreadControl({
  piece,
  segment,
  onSpread,
}: {
  piece: Piece;
  segment: number;
  onSpread: (spec: SpreadSpec) => void;
}) {
  const n = piece.outline.length;
  const options = piece.outline.map((_, i) => i).filter((i) => i !== segment && i !== piece.fold);
  const opposite = (segment + Math.floor(n / 2)) % n;
  const [pivot, setPivot] = useState<number>(options.includes(opposite) ? opposite : (options[0] ?? 0));
  const [count, setCount] = useState(4);
  const [amount, setAmount] = useState(30);
  if (piece.fold === segment || options.length === 0) return null;
  const pivotSegment = options.includes(pivot) ? pivot : options[0]!;
  return (
    <details className="rounded-md border border-tinta/15 p-2 text-sm" data-spread>
      <summary className="cursor-pointer font-medium">Abrir e girar (godê, franzido)</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-tinta-suave">
          Este segmento abre; a borda escolhida fica presa. Os cortes saem igualmente espaçados e cada fatia gira em volta da ponta na borda presa. A borda que abre é
          redesenhada lisa.
        </p>
        <label className="block text-xs">
          Borda presa
          <select className={`${ui.input} mt-1 w-full py-1 text-sm`} value={pivotSegment} onChange={(e) => setPivot(Number(e.target.value))}>
            {options.map((i) => (
              <option key={i} value={i}>
                Segmento {i + 1}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs">
            Cortes
            <input
              type="number"
              className={`${ui.input} mt-1 w-full py-1 text-sm`}
              min={1}
              max={SPREAD_MAX_SLASHES}
              value={count}
              onChange={(e) => setCount(Math.max(1, Math.min(SPREAD_MAX_SLASHES, Math.round(Number(e.target.value) || 1))))}
            />
          </label>
          <CmField label="Abre cada um" valueMm={amount} min={1} max={SPREAD_MAX_MM} onCommit={(mm) => mm !== null && setAmount(mm)} />
        </div>
        <button type="button" className={`${ui.buttonGhost} w-full`} data-spread-apply onClick={() => onSpread({ segment, pivotSegment, count, amount })}>
          Abrir
        </button>
      </div>
    </details>
  );
}
