"use client";

import { useState, useTransition } from "react";
import { ui } from "@/components/ui";
import { setPatternBase } from "../actions";

/** Marca o molde como base da biblioteca: ele passa a aparecer em "Começar de" ao criar outro molde. */
export function BaseToggle({ orgId, patternId, isBase }: { orgId: string; patternId: string; isBase: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      {isBase && <span className={ui.tag}>Base</span>}
      <button
        type="button"
        className={ui.buttonGhost}
        disabled={pending}
        title="As bases aparecem em Começar de, ao criar um molde, e primeiro na lista de copiar a gradação."
        data-base-toggle
        onClick={() =>
          start(async () => {
            const r = await setPatternBase(orgId, patternId, !isBase);
            setError(r?.error ?? null);
          })
        }
      >
        {pending ? "Salvando…" : isBase ? "Tirar das bases" : "Marcar como base"}
      </button>
      {error && (
        <span className="text-linha" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
