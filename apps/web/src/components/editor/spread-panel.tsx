"use client";

import { evenSpreadCuts, segmentLengths, SPREAD_MAX_MM, SPREAD_MAX_SLASHES, type Piece, type SpreadCut, type SpreadSpec } from "@alinhavo/geometry";
import { useState } from "react";
import { CmField } from "../fields";
import { ui } from "../ui";

/**
 * Abrir e girar (Fase 12.7), no painel do segmento: a borda que abre começa
 * neste segmento (a barra do godê, a cabeça da manga bufante, que pode ter
 * mais de um segmento) e a borda escolhida fica presa. "Distribuir" põe os
 * cortes igualmente espaçados com a mesma abertura; depois cada corte pode
 * mudar de lugar e de abertura.
 */
export function SpreadControl({ piece, segment, onSpread }: { piece: Piece; segment: number; onSpread: (spec: SpreadSpec) => void }) {
  const n = piece.outline.length;
  const lens = segmentLengths(piece);
  const blocked = (i: number) => i === piece.fold;
  // Até onde a borda que abre pode ir (segmentos seguidos, sem a dobra).
  const openMax: number[] = [];
  for (let k = 0; k < n - 1 && !blocked((segment + k) % n); k++) openMax.push(k + 1);
  const [openCount, setOpenCount] = useState(1);
  const openRun = Array.from({ length: openCount }, (_, k) => (segment + k) % n);
  const pivotOptions = piece.outline.map((_, i) => i).filter((i) => !openRun.includes(i) && !blocked(i));
  const opposite = (segment + openCount + Math.floor((n - openCount) / 2)) % n;
  const [pivot, setPivot] = useState<number>(pivotOptions.includes(opposite) ? opposite : (pivotOptions[0] ?? 0));
  const [pivotCount, setPivotCount] = useState(1);
  const [cuts, setCuts] = useState<SpreadCut[]>(() => evenSpreadCuts(4, 30));
  const [count, setCount] = useState(4);
  const [amount, setAmount] = useState(30);
  if (blocked(segment) || openMax.length === 0 || pivotOptions.length === 0) return null;
  const pivotSegment = pivotOptions.includes(pivot) ? pivot : pivotOptions[0]!;
  const pivotMax: number[] = [];
  for (let k = 0; k < n; k++) {
    const s = (pivotSegment + k) % n;
    if (openRun.includes(s) || blocked(s)) break;
    pivotMax.push(k + 1);
  }
  const pivotRun = Array.from({ length: Math.min(pivotCount, pivotMax.length) }, (_, k) => (pivotSegment + k) % n);
  const openLen = openRun.reduce((a, s) => a + lens[s]!, 0);
  const pivotLen = pivotRun.reduce((a, s) => a + lens[s]!, 0);
  const setCut = (i: number, patch: Partial<SpreadCut>) => setCuts((list) => list.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  return (
    <details className="rounded-md border border-tinta/15 p-2 text-sm" data-spread>
      <summary className="cursor-pointer font-medium">Abrir e girar (godê, franzido)</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-tinta-suave">
          Cada corte vai da borda que abre até a presa; a fatia além dele gira em volta da ponta na borda presa. A borda que abre é redesenhada lisa.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs">
            Abre do segmento {segment + 1} até o
            <select className={`${ui.input} mt-1 w-full py-1 text-sm`} value={openCount} onChange={(e) => setOpenCount(Number(e.target.value))}>
              {openMax.map((k) => (
                <option key={k} value={k}>
                  {(segment + k - 1) % n + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            Borda presa: segmento
            <select className={`${ui.input} mt-1 w-full py-1 text-sm`} value={pivotSegment} onChange={(e) => setPivot(Number(e.target.value))}>
              {pivotOptions.map((i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        {pivotMax.length > 1 && (
          <label className="block text-xs">
            Presa até o segmento
            <select className={`${ui.input} mt-1 w-full py-1 text-sm`} value={Math.min(pivotCount, pivotMax.length)} onChange={(e) => setPivotCount(Number(e.target.value))}>
              {pivotMax.map((k) => (
                <option key={k} value={k}>
                  {(pivotSegment + k - 1) % n + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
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
          <button type="button" className={ui.buttonGhost} onClick={() => setCuts(evenSpreadCuts(count, amount))}>
            Distribuir
          </button>
        </div>
        <ol className="space-y-1.5" data-spread-cuts>
          {cuts.map((c, i) => (
            <li key={i} className="grid grid-cols-[auto_1fr_1fr_1fr] items-end gap-1.5 text-xs">
              <span className="pb-1.5 text-tinta-suave">{i + 1}</span>
              <CmField
                label="Na que abre"
                valueMm={Math.round(c.at * openLen)}
                min={1}
                max={Math.max(1, Math.round(openLen) - 1)}
                onCommit={(mm) => mm !== null && openLen > 0 && setCut(i, { at: Math.min(0.999, Math.max(0.001, mm / openLen)) })}
              />
              <CmField
                label="Na presa"
                valueMm={Math.round(c.pivotAt * pivotLen)}
                min={1}
                max={Math.max(1, Math.round(pivotLen) - 1)}
                onCommit={(mm) => mm !== null && pivotLen > 0 && setCut(i, { pivotAt: Math.min(0.999, Math.max(0.001, mm / pivotLen)) })}
              />
              <CmField label="Abre" valueMm={c.amount} min={1} max={SPREAD_MAX_MM} onCommit={(mm) => mm !== null && setCut(i, { amount: mm })} />
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-tinta-suave">As posições contam do começo de cada borda, no sentido do contorno (na presa ele anda ao contrário).</p>
        <button
          type="button"
          className={`${ui.buttonGhost} w-full`}
          data-spread-apply
          onClick={() => onSpread({ segment, segmentCount: openCount, pivotSegment, pivotCount: pivotRun.length, cuts })}
        >
          Abrir
        </button>
      </div>
    </details>
  );
}
