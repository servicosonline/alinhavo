"use client";

import { useState } from "react";
import type { OpenAdjustment, OpenAdjustments } from "@/lib/fitting-adjustments";

export type AdjustmentsSource = {
  initial: OpenAdjustments;
  /** Molde e versão da tela, para avisar o pedido que envelheceu. */
  patternId: string;
  version: number;
  /** Lê a lista de novo no servidor. */
  load: () => Promise<OpenAdjustments>;
  /** "Não vou fazer" (só quem edita moldes). Sem ele, o botão não aparece. */
  decline?: (itemId: string, reason: string) => Promise<{ error?: string }>;
};

export type FittingAdjustmentsState = {
  items: OpenAdjustment[];
  failed: boolean;
  patternId: string;
  version: number;
  /** Os marcados como feitos na próxima versão salva. */
  marked: ReadonlySet<string>;
  toggle: (itemId: string) => void;
  /** Marca ou desmarca vários de uma vez ("Aplicar no molde" e o desfazer dele). */
  mark: (itemIds: readonly string[], on: boolean) => void;
  reload: () => Promise<void>;
  /** A versão salva marcou estes: saem da lista. */
  resolved: (itemIds: readonly string[]) => void;
  decline?: (itemId: string, reason: string) => Promise<{ error?: string }>;
};

/** A lista de ajustes em aberto na tela, com o que está marcado. Vale para o editor e para a Prova 3D. */
export function useFittingAdjustments({ initial, patternId, version, load, decline }: AdjustmentsSource): FittingAdjustmentsState {
  const [state, setState] = useState({ from: initial, list: initial });
  // A página atualizada pelo servidor traz a lista nova.
  if (state.from !== initial) setState({ from: initial, list: initial });
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());

  const drop = (ids: readonly string[]) => {
    setState((s) => ({ ...s, list: { ...s.list, items: s.list.items.filter((i) => !ids.includes(i.id)) } }));
    setMarked((m) => new Set([...m].filter((id) => !ids.includes(id))));
  };
  const reload = async () => {
    const list = await load().catch(() => ({ items: [], failed: true }));
    // Sem conseguir ler, fica o que estava na tela.
    if (!list.failed) setState((s) => ({ ...s, list }));
  };

  return {
    items: state.list.items,
    failed: state.list.failed,
    patternId,
    version,
    marked,
    toggle: (id) =>
      setMarked((m) => {
        const next = new Set(m);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    mark: (ids, on) =>
      setMarked((m) => {
        const next = new Set(m);
        for (const id of ids) if (on) next.add(id); else next.delete(id);
        return next;
      }),
    reload,
    resolved: drop,
    decline: decline
      ? async (id, reason) => {
          const result = await decline(id, reason).catch(() => ({ error: "Não deu para responder: sem resposta do servidor. Tente de novo." }));
          if (!result.error) drop([id]);
          // Outra pessoa pode ter respondido antes: a lista nova mostra.
          else await reload();
          return result;
        }
      : undefined,
  };
}
