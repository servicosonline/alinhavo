"use client";

import type { ReturnBySize } from "@alinhavo/export/subcontract-pdf";
import { useState } from "react";
import { ui } from "@/components/ui";
import { returnField, type ReturnTotals } from "@/lib/lot-return";

const KINDS = [
  ["first", "1ª escolha"],
  ["second", "2ª escolha"],
  ["lost", "Extravio"],
] as const;

/**
 * Campos do retorno da facção: 1ª, 2ª e extravio de cada tamanho (Fase 13.8), no link da facção e nas duas
 * conferências. O romaneio que já tinha só os totais começa neles e pode ser separado por tamanho.
 */
export function LotReturnFields({
  limits,
  received,
  bySize,
  totals,
  big = false,
}: {
  /** Peças de cada tamanho que podem voltar (as recebidas; sem confirmação, as enviadas). */
  limits: Record<string, number>;
  /** Os limites são do recebimento confirmado (muda só o rótulo). */
  received: boolean;
  bySize: ReturnBySize | null;
  totals: ReturnTotals | null;
  /** Números maiores, para o celular. */
  big?: boolean;
}) {
  const onlyTotals = bySize === null && totals !== null && totals.first + totals.second + totals.lost > 0;
  const [split, setSplit] = useState(!onlyTotals);
  const input = `${ui.input} ${big ? "text-lg" : ""}`;
  if (!split) {
    return (
      <div className="space-y-2" data-return-fields="totais">
        <div className="grid grid-cols-3 gap-2">
          {KINDS.map(([kind, label]) => (
            <label key={kind} className="block">
              <span className="text-xs text-tinta-suave">{label}</span>
              <input name={kind} type="number" inputMode="numeric" min={0} max={1000000} defaultValue={totals?.[kind] ?? 0} className={input} />
            </label>
          ))}
        </div>
        <button type="button" className={`${ui.link} text-sm`} onClick={() => setSplit(true)}>
          Separar por tamanho
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1.5" data-return-fields="tamanhos">
      {onlyTotals && (
        <p className="text-xs text-tinta-suave">
          Até agora este romaneio tinha só os totais: {totals.first} de 1ª, {totals.second} de 2ª, {totals.lost} de extravio. Ao salvar, vale a soma dos
          tamanhos.
        </p>
      )}
      <div className="grid grid-cols-[minmax(3.5rem,auto)_1fr_1fr_1fr] items-center gap-x-2 gap-y-1.5">
        <span className="text-xs text-tinta-suave">Tamanho</span>
        {KINDS.map(([kind, label]) => (
          <span key={kind} className="text-xs text-tinta-suave">
            {label}
          </span>
        ))}
        {Object.entries(limits).map(([size, n]) => (
          <div key={size} className="contents" data-return-size={size}>
            <span className="text-sm leading-tight">
              <strong>{size}</strong>
              <span className="block text-[11px] text-tinta-suave">
                {n} {received ? (n === 1 ? "recebida" : "recebidas") : n === 1 ? "enviada" : "enviadas"}
              </span>
            </span>
            {KINDS.map(([kind, label]) => (
              <input
                key={kind}
                name={returnField(kind, size)}
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                defaultValue={bySize?.[size]?.[kind] ?? 0}
                aria-label={`${size}, ${label}`}
                className={input}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
