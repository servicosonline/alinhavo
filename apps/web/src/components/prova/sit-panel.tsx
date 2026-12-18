"use client";

import { EASE_REGION_PT, type SitReading } from "@alinhavo/cloth";
import { percent, signedCm, sitCrotchReminder, sitVerdict } from "@/lib/prova/sit";
import { formatCm } from "@/lib/units";

/**
 * Folga sentada (Fase 12.14): por região, a volta da roupa no molde contra a
 * do corpo sentado, quanto disso o tecido teria de esticar e o veredito. Sai
 * do molde, então não espera a roupa assentar.
 */
export function SitPanel({ reading }: { reading: SitReading | null }) {
  if (!reading) return <p className="text-tinta-suave">Calculando a folga sentada…</p>;
  const verdict = sitVerdict(reading);
  if (!verdict) return <p className="text-tinta-suave">A roupa não dá a volta no quadril nem na coxa: não há folga sentada para medir.</p>;
  const reminder = sitCrotchReminder(reading);
  return (
    <div className="space-y-1" data-sit-panel>
      <p className={`font-medium ${reading.sits ? "" : "text-linha"}`} data-sits={String(reading.sits)}>
        {verdict.title}
      </p>
      <p>{verdict.detail}</p>
      {reminder && <p data-sit-crotch>{reminder}</p>}
      <table className="w-full text-left">
        <caption className="sr-only">Folga e pressão por região com o corpo sentado</caption>
        <thead className="text-[11px] text-tinta-suave">
          <tr>
            <th className="font-normal">Região</th>
            <th className="font-normal">Folga sentada</th>
            <th className="font-normal">Pressão</th>
          </tr>
        </thead>
        <tbody>
          {reading.rows.map((r) => (
            <tr key={r.region} data-sit-region={r.region} data-ease-mm={r.ease.toFixed(1)} data-pressure={r.pressure.toFixed(3)}>
              <td className="py-0.5 pr-2">{EASE_REGION_PT[r.region]}</td>
              <td
                className="whitespace-nowrap py-0.5 pr-2 tabular-nums"
                title={`Roupa ${formatCm(Math.round(r.garment))} cm, corpo sentado ${formatCm(Math.round(r.body))} cm`}
              >
                {signedCm(r.ease)} cm
              </td>
              <td className={`whitespace-nowrap py-0.5 tabular-nums ${reading.over.includes(r.region) ? "text-linha" : ""}`}>
                {r.pressure === 0 ? "não estica" : `${percent(r.pressure, 0)} do limite`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[11px] text-tinta-suave">
        Volta da roupa no molde menos a volta do corpo sentado. A pressão é quanto o tecido teria de esticar para dar essa volta, em relação ao
        limite dele. O limite usado no aviso é um valor de olho, a calibrar: confirme na piloto. As cores da roupa sentada
        exageram na virilha, porque o corpo da Prova não cede como uma pessoa.
      </p>
    </div>
  );
}
