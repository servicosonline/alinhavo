"use client";

import { markerConflicts, matchGaps, type MarkerConflicts, type MarkerLayout, type MatchGap } from "@alinhavo/nesting";
import { useState } from "react";

/** Passos guardados para desfazer. */
const HISTORY_MAX = 100;

type Snapshot = {
  layout: MarkerLayout;
  conflicts: MarkerConflicts;
  /** Pontos da listra que deviam casar e saíram do lugar (também não deixam salvar). */
  unmatched: MatchGap[];
};

/** O risco mexido pode ser salvo? */
export const isClean = (s: Snapshot) => s.conflicts.length === 0 && s.unmatched.length === 0;

export type MarkerEdit = {
  /** null = o risco não está sendo mexido. */
  current: Snapshot | null;
  /** O risco como estava antes de mexer. */
  original: MarkerLayout | null;
  canUndo: boolean;
  start(layout: MarkerLayout): void;
  /** Descarta o que foi mexido e fecha. */
  close(): void;
  /** Troca o risco depois de mexer numa peça. `from` = de onde o arraste começou (um arraste é um passo só). */
  apply(next: MarkerLayout, index: number, from?: Snapshot): void;
  /** Mostra o risco no meio do arraste, sem guardar passo. */
  preview(next: MarkerLayout, index: number, from: Snapshot): void;
  undo(): void;
};

/** Estado de "Mexer à mão" no risco. `onEdit` avisa a tela a cada mudança (ex.: liberar o salvar de novo). */
export function useMarkerEdit(onEdit?: () => void): MarkerEdit {
  const [state, setState] = useState<{ original: MarkerLayout; now: Snapshot; past: Snapshot[] } | null>(null);
  const snapshot = (next: MarkerLayout, index: number, before: Snapshot): Snapshot => ({
    layout: next,
    conflicts: markerConflicts(next, { index, before: before.conflicts }),
    unmatched: matchGaps(next).broken,
  });

  return {
    current: state?.now ?? null,
    original: state?.original ?? null,
    canUndo: (state?.past.length ?? 0) > 0,
    start: (layout) => setState({ original: layout, now: { layout, conflicts: markerConflicts(layout), unmatched: matchGaps(layout).broken }, past: [] }),
    close() {
      if (state && state.past.length > 0) onEdit?.();
      setState(null);
    },
    apply(next, index, from) {
      if (!state) return;
      const before = from ?? state.now;
      if (next === before.layout) return;
      setState({ ...state, now: snapshot(next, index, before), past: [...state.past, before].slice(-HISTORY_MAX) });
      onEdit?.();
    },
    preview(next, index, from) {
      if (state) setState({ ...state, now: snapshot(next, index, from) });
    },
    undo() {
      const last = state?.past.at(-1);
      if (!state || !last) return;
      setState({ ...state, now: last, past: state.past.slice(0, -1) });
      onEdit?.();
    },
  };
}
