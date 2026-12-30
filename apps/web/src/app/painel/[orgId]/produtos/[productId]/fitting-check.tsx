"use client";

/**
 * Conferir o que a modelista fez (Fase 21.4): no começo da prova nova e, direto no diário, sem registrar prova
 * (depois da 3ª não há outra rodada). "Ainda não" abre um ajuste novo já preenchido, ligado ao anterior.
 */
import { useRef, useState, useTransition } from "react";
import { ui } from "@/components/ui";
import type { PendingAdjustment } from "@/lib/fitting-diary";
import { repeatItem, type DraftItem, type FittingPatternBlock } from "@/lib/fitting-draft";
import type { FittingCheckResult } from "@/lib/supabase/database.types";
import { checkFittingItem } from "../provas-actions";
import { FittingItemCard } from "./fitting-item-card";

/** "1ª prova", para dizer de onde o ajuste veio. */
export function proofName(rounds: Record<string, number>, fittingId: string | null): string {
  const round = fittingId ? rounds[fittingId] : undefined;
  return round ? `${round}ª prova` : "Prova 3D";
}

const answer =
  "min-h-11 flex-1 rounded-full border px-4 text-sm sm:flex-none disabled:opacity-50 aria-pressed:border-tinta aria-pressed:bg-tinta aria-pressed:text-papel";

export function CheckButtons({
  value,
  onChange,
  cannotAsk,
  disabled,
  label,
}: {
  value: FittingCheckResult | null;
  onChange: (v: FittingCheckResult | null) => void;
  /** Sem pedir de novo (piloto lacrada). */
  cannotAsk?: boolean;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {(
        [
          ["resolveu", "Resolveu"],
          ["ainda_nao", "Ainda não"],
        ] as const
      ).map(([id, text]) => (
        <button
          key={id}
          type="button"
          className={`${answer} border-tinta/25`}
          aria-pressed={value === id}
          disabled={disabled || (id === "ainda_nao" && cannotAsk)}
          onClick={() => onChange(value === id ? null : id)}
          data-check={id}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A conferência de um ajuste no diário: grava na hora, sem registrar prova. */
export function DiaryCheck({
  orgId,
  productId,
  previous,
  sealed,
  regions,
}: {
  orgId: string;
  productId: string;
  previous: PendingAdjustment;
  sealed: boolean;
  regions: FittingPatternBlock["regions"];
}) {
  const [item, setItem] = useState<DraftItem | null>(null);
  const [allRegions, setAllRegions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  /** O mesmo em toda tentativa: se só a resposta se perder, o banco não pede duas vezes. */
  const requestId = useRef<string | null>(null);

  function send(result: FittingCheckResult) {
    setError(null);
    const fd = new FormData();
    fd.set("item", previous.id);
    fd.set("result", result);
    if (result === "ainda_nao") {
      requestId.current ??= crypto.randomUUID();
      fd.set("request_id", requestId.current);
      fd.set("adjustment", JSON.stringify(item));
    }
    startTransition(async () => {
      try {
        const state = await checkFittingItem(orgId, productId, fd);
        if (state.error) setError(state.error);
      } catch {
        setError("Sem resposta do servidor. Toque de novo: o ajuste não é pedido duas vezes.");
      }
    });
  }

  function choose(result: FittingCheckResult | null) {
    setError(null);
    if (result === "resolveu") {
      if (window.confirm(`Marcar como resolvido? Depois não dá para mudar.\n\n${previous.text}`)) send(result);
      return;
    }
    setItem(result === "ainda_nao" ? repeatItem(crypto.randomUUID(), previous) : null);
  }

  return (
    <div className="mt-1.5 space-y-2" data-diary-check>
      <CheckButtons value={item ? "ainda_nao" : null} onChange={choose} cannotAsk={sealed} disabled={pending} label={`Conferir: ${previous.text}`} />
      {sealed && <p className="text-xs text-tinta-suave">Piloto lacrada: para pedir de novo, destrave.</p>}
      {item && (
        <fieldset disabled={pending} className="min-w-0 space-y-2">
          <ul>
            <FittingItemCard
              number={1}
              title="Novo ajuste: "
              item={item}
              open
              regions={regions}
              allRegions={allRegions}
              onShowAll={() => setAllRegions(true)}
              photos={[]}
              onChange={(p) => setItem({ ...item, ...p })}
              onOpen={() => {}}
              onRemove={() => choose(null)}
            />
          </ul>
          <button type="button" className={`${ui.buttonPrimary} w-full sm:w-auto`} onClick={() => send("ainda_nao")} aria-busy={pending}>
            {pending ? "Pedindo…" : "Pedir de novo à modelista"}
          </button>
        </fieldset>
      )}
      {error && (
        <p className={`${ui.error} text-xs`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
