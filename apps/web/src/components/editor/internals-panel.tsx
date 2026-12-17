"use client";

import { HOLE_DIAMETER_MAX, HOLE_DIAMETER_MIN, INTERNAL_LABEL_MAX, PARALLEL_MAX, type Piece } from "@alinhavo/geometry";
import { useState } from "react";
import { CmField } from "../fields";
import { ui } from "../ui";

/**
 * Linhas internas e furos da parte (Fase 12.5), no painel da parte: rótulo e
 * apagar de cada linha, diâmetro e apagar de cada furo, e a paralela da parte
 * inteira (forro, entretela). Linha e furo novos saem das ferramentas do quadro.
 */
export function InternalsPanel({
  piece,
  readOnly,
  onLabel,
  onRemoveLine,
  onDiameter,
  onRemoveHole,
  onParallelPiece,
  onCutByLine,
}: {
  piece: Piece;
  readOnly: boolean;
  onLabel: (lineId: string, label: string) => void;
  onRemoveLine: (lineId: string) => void;
  onDiameter: (holeId: string, mm: number) => void;
  onRemoveHole: (holeId: string) => void;
  /** distance em mm, positivo para fora. */
  onParallelPiece: (distance: number, name: string) => void;
  /** Corta a parte pela linha (reta), prolongada até o contorno. */
  onCutByLine?: (lineId: string) => void;
}) {
  const lines = piece.lines ?? [];
  const holes = piece.holes ?? [];
  const [distance, setDistance] = useState(10);
  const [inward, setInward] = useState(false);
  const [name, setName] = useState("");
  return (
    <section className="space-y-2 border-t border-tinta/10 pt-3" data-internals-panel>
      <h3 className={ui.eyebrow}>Linhas internas e furos</h3>
      {lines.length === 0 && holes.length === 0 && (
        <p className="text-xs text-tinta-suave">Nenhum ainda. Use as ferramentas Linha e Furo, ou a Paralela no painel de um segmento.</p>
      )}
      {lines.length > 0 && (
        <ul className="space-y-1.5">
          {lines.map((l, i) => (
            <li key={l.id} className="flex items-center gap-2 text-sm">
              <span className="w-14 shrink-0 text-xs text-tinta-suave">Linha {i + 1}</span>
              <input
                key={l.label ?? ""}
                className={`${ui.input} min-w-0 flex-1 py-1 text-sm`}
                defaultValue={l.label ?? ""}
                placeholder="rótulo (bolso, vinco…)"
                maxLength={INTERNAL_LABEL_MAX}
                disabled={readOnly}
                aria-label={`Rótulo da linha ${i + 1}`}
                onBlur={(e) => {
                  if (e.target.value.trim() !== (l.label ?? "")) onLabel(l.id, e.target.value);
                }}
              />
              {!readOnly && onCutByLine && !l.c1 && (
                <button
                  type="button"
                  className="text-xs text-tinta hover:underline"
                  title="Divide a parte em duas por esta linha, prolongada até o contorno, e costura as duas metades"
                  data-cut-line={l.id}
                  onClick={() => onCutByLine(l.id)}
                >
                  Cortar aqui
                </button>
              )}
              {!readOnly && (
                <button type="button" className="text-xs text-linha hover:underline" onClick={() => onRemoveLine(l.id)}>
                  Apagar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {holes.length > 0 && (
        <ul className="space-y-1.5">
          {holes.map((h, i) => (
            <li key={h.id} className="flex items-end gap-2 text-sm">
              <div className="min-w-0 flex-1">
                <CmField
                  label={`Furo ${i + 1}: diâmetro`}
                  valueMm={h.diameter}
                  min={HOLE_DIAMETER_MIN}
                  max={HOLE_DIAMETER_MAX}
                  disabled={readOnly}
                  onCommit={(mm) => mm !== null && onDiameter(h.id, mm)}
                />
              </div>
              {!readOnly && (
                <button type="button" className="mb-2 text-xs text-linha hover:underline" onClick={() => onRemoveHole(h.id)}>
                  Apagar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <details className="rounded-lg border border-tinta/10 p-2 text-sm" data-parallel-piece>
          <summary className="cursor-pointer font-medium">Paralela da parte (forro, entretela)</summary>
          <div className="mt-2 space-y-2">
            <CmField label="Distância" valueMm={distance} min={1} max={PARALLEL_MAX} onCommit={(mm) => mm !== null && setDistance(mm)} />
            <div className="flex gap-3 text-xs">
              <label className="flex items-center gap-1">
                <input type="radio" checked={!inward} onChange={() => setInward(false)} /> Para fora
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" checked={inward} onChange={() => setInward(true)} /> Para dentro
              </label>
            </div>
            <label className="block text-xs">
              <span className="font-medium text-tinta">Nome da parte nova</span>
              <input className={`${ui.input} text-sm`} value={name} maxLength={80} placeholder={`${piece.name} (paralela)`} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="button" className={`${ui.buttonGhost} w-full`} onClick={() => onParallelPiece(inward ? -distance : distance, name)}>
              Criar a parte paralela
            </button>
            <p className="text-xs text-tinta-suave">Mesmos pontos e gradação da parte; a dobra fica na dobra. Sem costuras nem acabamentos.</p>
          </div>
        </details>
      )}
    </section>
  );
}

/** Paralela de um segmento: uma linha interna a d cm para dentro (ou para fora). */
export function ParallelLineControl({ onCreate }: { onCreate: (distance: number) => void }) {
  const [distance, setDistance] = useState(30);
  const [inward, setInward] = useState(true);
  return (
    <details className="rounded-lg border border-tinta/10 p-2 text-sm" data-parallel-line>
      <summary className="cursor-pointer font-medium">Paralela deste segmento</summary>
      <div className="mt-2 space-y-2">
        <CmField label="Distância" valueMm={distance} min={1} max={PARALLEL_MAX} onCommit={(mm) => mm !== null && setDistance(mm)} />
        <div className="flex gap-3 text-xs">
          <label className="flex items-center gap-1">
            <input type="radio" checked={inward} onChange={() => setInward(true)} /> Para dentro
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" checked={!inward} onChange={() => setInward(false)} /> Para fora
          </label>
        </div>
        <button type="button" className={`${ui.buttonGhost} w-full`} onClick={() => onCreate(inward ? distance : -distance)}>
          Criar linha interna
        </button>
      </div>
    </details>
  );
}
