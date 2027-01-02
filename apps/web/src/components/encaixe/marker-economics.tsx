"use client";

import type { MarkerLayout } from "@alinhavo/nesting";
import Link from "next/link";
import { useId, useState } from "react";
import { ui } from "@/components/ui";
import {
  computeMarkerSavings,
  formatDemand,
  type MarkerReference,
  pliesForTargets,
  spreadSummary,
  worseMarkerTips,
} from "@/lib/encaixe/marker";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";

const m2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/**
 * O risco em metros e reais: a referência usada (a da confecção ou os 80%
 * gerais), o plano de enfesto por folhas ou por peças desejadas e a economia
 * do enfesto inteiro. Sem variante de cor: é a conta da mesa de corte.
 */
export function MarkerEconomics({
  orgId,
  layout,
  sizes,
  priceCentsPerMeter,
  valuesHidden,
  weightGsm,
  reference,
}: {
  orgId: string;
  layout: MarkerLayout;
  sizes: readonly string[];
  priceCentsPerMeter: number | null;
  /** Sem "Ver valores": sem reais, e nada de pedir o cadastro do preço. */
  valuesHidden: boolean;
  weightGsm: number | null;
  reference: MarkerReference;
}) {
  const id = useId();
  const [mode, setMode] = useState<"folhas" | "pecas">("folhas");
  const [pliesText, setPliesText] = useState("1");
  const [targets, setTargets] = useState<Record<string, string>>({});
  const markerSizes = sizes.filter((s) => (layout.demand[s] ?? 0) > 0);

  const wanted = Object.fromEntries(markerSizes.map((s) => [s, Math.max(0, Math.trunc(Number(targets[s]) || 0))]));
  const byTargets = pliesForTargets(layout.demand, wanted);
  const plies = mode === "folhas" ? Math.min(500, Math.max(0, Math.trunc(Number(pliesText) || 0))) : byTargets.plies;
  const perPly = computeMarkerSavings(layout, priceCentsPerMeter, reference.efficiency);
  const spread = spreadSummary(layout, { plies, priceCentsPerMeter, weightGsm, referenceEfficiency: reference.efficiency });
  const tips = spread.worseThanReference
    ? worseMarkerTips({ rotationMode: layout.rotationMode ?? (layout.oneWay ? "one_way" : "two_way"), garmentsPerPly: spread.plies > 0 ? spread.garments / spread.plies : 0, sizesInMarker: markerSizes.length, striped: layout.repeat !== undefined })
    : [];

  return (
    <section className="space-y-3 rounded border border-tinta/15 bg-papel/60 p-3 text-sm" aria-labelledby={`${id}-titulo`} data-marker-economics>
      <h3 id={`${id}-titulo`} className={ui.eyebrow}>
        Enfesto em metros e reais
      </h3>
      <p className="text-xs text-tinta-suave" data-marker-reference={reference.source}>
        {reference.source === "org" ? (
          <>
            Comparado com o aproveitamento de antes da confecção: <strong>{pct(reference.efficiency)}</strong>
            {valuesHidden ? "." : " (Resultados › Como era antes)."}
          </>
        ) : (
          <>
            Comparado com <strong>80%</strong>, uma referência geral de mesa manual, não a medida de vocês.{" "}
            {valuesHidden ? (
              "O dono ou um admin pode informar o aproveitamento de antes."
            ) : (
              <>
                <Link href={`/painel/${orgId}/resultados#antes`} className="underline">
                  Informe o aproveitamento de antes em Resultados
                </Link>{" "}
                para comparar com a sua mesa.
              </>
            )}
          </>
        )}{" "}
        Este risco: <strong>{pct(layout.efficiency)}</strong>.
      </p>

      <fieldset className="space-y-2">
        <legend className="sr-only">Tamanho do enfesto</legend>
        <div className="flex flex-wrap gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5">
            <input type="radio" name={`${id}-modo`} checked={mode === "folhas"} onChange={() => setMode("folhas")} />
            Por número de folhas
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="radio" name={`${id}-modo`} checked={mode === "pecas"} onChange={() => setMode("pecas")} />
            Pelas peças que preciso
          </label>
        </div>
        {mode === "folhas" ? (
          <label className="block w-32">
            <span className="text-xs text-tinta-suave">Folhas</span>
            <input inputMode="numeric" value={pliesText} onChange={(e) => setPliesText(e.target.value)} className={ui.input} data-spread-plies />
          </label>
        ) : (
          <div className="flex flex-wrap gap-2">
            {markerSizes.map((s) => (
              <label key={s} className="block w-20">
                <span className="text-xs text-tinta-suave">{s}</span>
                <input
                  inputMode="numeric"
                  value={targets[s] ?? ""}
                  onChange={(e) => setTargets((t) => ({ ...t, [s]: e.target.value }))}
                  className={ui.input}
                  data-spread-target={s}
                />
              </label>
            ))}
          </div>
        )}
        <p className="text-xs text-tinta-suave">
          Cada folha corta {formatDemand(sizes, layout.demand)}. A folha tem o comprimento do risco mais 3 cm de pontas.
        </p>
      </fieldset>

      {plies > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-spread-summary>
            <div>
              <dt className="text-xs text-tinta-suave">Folhas</dt>
              <dd className="font-semibold" data-spread-plies-total>
                {spread.plies}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-tinta-suave">Tecido</dt>
              <dd className="font-semibold" data-spread-meters>
                {m2(spread.totalMeters)} m
              </dd>
            </div>
            <div>
              <dt className="text-xs text-tinta-suave">Peso</dt>
              <dd className="font-semibold">{spread.totalKg === null ? "—" : `${m2(spread.totalKg)} kg`}</dd>
            </div>
            <div>
              <dt className="text-xs text-tinta-suave">Peças prontas</dt>
              <dd className="font-semibold">{spread.garments}</dd>
            </div>
          </dl>
          <p className="text-xs text-tinta-suave">Sai: {formatDemand(sizes, spread.produced)}.</p>
          {spread.worseThanReference ? (
            <div className="space-y-1.5 rounded border border-erro/40 bg-erro/10 px-3 py-2 text-erro" role="status" data-marker-worse>
              <p>
                <strong>Este risco gasta mais que a referência:</strong> {m2(Math.abs(spread.savedMeters))} m a mais neste enfesto
                {spread.savedCents !== null ? ` (${formatMoney(Math.abs(spread.savedCents))})` : valuesHidden ? ` (${HIDDEN_VALUE.toLowerCase()})` : ""}.
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs">
                {tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="rounded border border-tinta/15 bg-papel px-3 py-2" role="status" data-marker-saving>
              Neste enfesto você economiza <strong>{m2(spread.savedMeters)} m</strong>
              {spread.savedCents !== null ? (
                <>
                  {" "}
                  = <strong>{formatMoney(spread.savedCents)}</strong>
                  {perPly.savedPerGarmentCents !== null ? ` (${formatMoney(perPly.savedPerGarmentCents)} por peça)` : ""}
                </>
              ) : valuesHidden ? (
                ` (${HIDDEN_VALUE.toLowerCase()})`
              ) : (
                " (cadastre o preço do tecido para ver em reais)"
              )}
              .
            </p>
          )}
        </>
      )}
    </section>
  );
}
