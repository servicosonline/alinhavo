"use client";

import { EASE_REGION_PT, type CrotchReading, type EaseReading, type EaseRegion } from "@alinhavo/cloth";
import { useState } from "react";
import { easeSuggestion, parseTargetCm, type EaseSuggestion, type EaseTargets } from "@/lib/prova/ease";
import { crotchDropText, signedCm as signed } from "@/lib/prova/sit";
import { formatCm } from "@/lib/units";
import { ui } from "../ui";

type Props = {
  readings: EaseReading[];
  /** Gancho (comprimento e altura); null sem gancho no molde. */
  crotch: CrotchReading | null;
  targets: EaseTargets;
  onTarget: (region: EaseRegion, mm: number | null) => void;
  /** Leva a sugestão ao painel de ajuste (sem salvar nada). */
  onAdjust: (region: EaseRegion, suggestion: EaseSuggestion) => void;
  /** A roupa ainda está assentando: os números variam. */
  settling: boolean;
  /** Só em pé (em passo, o corte reto pega coxa e quadril juntos; sentada tem painel próprio, `SitPanel`). */
  standing: boolean;
};

/**
 * Folga por região em cm, como a modelista mede: volta da roupa no molde
 * menos a volta do corpo, na altura em que a roupa assentou. Com a folga
 * desejada, sugere quanto mover as bordas que passam pela região.
 */
export function EasePanel({ readings, crotch, targets, onTarget, onAdjust, settling, standing }: Props) {
  if (!standing) return <p className="text-tinta-suave">A folga por região é medida com o corpo em pé ou sentado.</p>;
  if (settling) return <p className="text-tinta-suave">Folga por região: esperando a roupa assentar…</p>;
  if (readings.length === 0) return <p className="text-tinta-suave">A roupa não dá a volta no corpo em nenhuma das regiões medidas.</p>;
  return (
    <div className="space-y-1" data-ease-panel>
      <p className="font-medium">Folga por região</p>
      <table className="w-full text-left">
        <thead className="text-[11px] text-tinta-suave">
          <tr>
            <th className="font-normal">Região</th>
            <th className="font-normal">Folga</th>
            <th className="font-normal">Desejada</th>
            <th className="sr-only">Ajuste</th>
          </tr>
        </thead>
        <tbody>
          {readings.map((r) => (
            <EaseRow key={`${r.region}:${targets[r.region] ?? ""}`} reading={r} target={targets[r.region]} onTarget={onTarget} onAdjust={onAdjust} />
          ))}
          {crotch && (
            <tr data-ease-crotch={crotch.ease.toFixed(1)} data-crotch-drop={crotch.drop.toFixed(1)}>
              <td className="py-0.5 pr-2">
                Gancho onde assentou
                <span className="block text-[11px] text-tinta-suave">{crotchDropText(crotch.drop)}</span>
              </td>
              <td className="whitespace-nowrap py-0.5 pr-2 align-top tabular-nums" title={`Costura do gancho ${formatCm(Math.round(crotch.garment))} cm, corpo ${formatCm(Math.round(crotch.body))} cm`}>
                {signed(crotch.ease)} cm
              </td>
              <td colSpan={2} />
            </tr>
          )}
        </tbody>
      </table>
      <p className="text-[11px] text-tinta-suave">
        Volta da roupa no molde menos a volta do corpo, em cm; nas pernas e nos braços, a média dos dois lados. Negativa: a roupa é menor que o
        corpo ali (tecido que estica). A roupa que desce da cintura para onde agarra, então ali a folga sai pequena ou negativa: o que
        conta é quanto ela desceu. A volta da cintura segue o cós, 1,5 cm abaixo dele.
        {readings.some((r) => r.region === "gancho") &&
          " O gancho não é volta: é a costura da frente e das costas no molde menos o caminho no corpo, por baixo. “Até a cintura” vai sempre até a cintura do corpo (negativo: gancho curto ou cós baixo) e o ajuste sobe a cintura da frente e a das costas."}
        {crotch && " “Onde assentou” compara só o trecho entre os pontos em que o alto da costura parou."}
      </p>
    </div>
  );
}

function EaseRow({
  reading,
  target,
  onTarget,
  onAdjust,
}: {
  reading: EaseReading;
  target: number | undefined;
  onTarget: Props["onTarget"];
  onAdjust: Props["onAdjust"];
}) {
  const [text, setText] = useState(target === undefined ? "" : formatCm(target));
  const [error, setError] = useState(false);
  const suggestion = easeSuggestion(reading, target);
  const name = EASE_REGION_PT[reading.region];
  return (
    <tr data-ease-region={reading.region} data-ease-mm={reading.ease.toFixed(1)}>
      <td className="py-0.5 pr-2">
        {name}
        {reading.below !== undefined && (
          <span className="block text-[11px] text-linha" data-ease-below={reading.below.toFixed(0)}>
            assentou {formatCm(Math.round(reading.below))} cm abaixo da cintura
          </span>
        )}
      </td>
      <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums" title={`Roupa ${formatCm(Math.round(reading.garment))} cm, corpo ${formatCm(Math.round(reading.body))} cm`}>
        {signed(reading.ease)} cm
      </td>
      <td className="py-0.5">
        <input
          className={`${ui.select} w-16 px-1.5 py-0.5 text-xs ${error ? "border-linha" : ""}`}
          aria-invalid={error ? true : undefined}
          inputMode="decimal"
          placeholder="cm"
          aria-label={`Folga desejada em ${name}, em cm`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const mm = parseTargetCm(text);
            setError(mm === "erro");
            if (mm !== "erro") onTarget(reading.region, mm);
          }}
          data-ease-target
        />
      </td>
      <td className="whitespace-nowrap py-0.5 pl-1 text-right">
        {suggestion && (
          <button
            type="button"
            className="text-[11px] underline underline-offset-2 hover:text-linha"
            onClick={() => onAdjust(reading.region, suggestion)}
            data-ease-adjust
          >
            {reading.region === "gancho" ? (suggestion.delta > 0 ? "Alongar" : "Encurtar") : suggestion.delta > 0 ? "Alargar" : "Estreitar"}{" "}
            {formatCm(Math.round(Math.abs(suggestion.delta)))} cm
          </button>
        )}
      </td>
    </tr>
  );
}
