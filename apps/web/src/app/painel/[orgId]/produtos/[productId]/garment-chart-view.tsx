import { pilotComparison, pilotTitle, toleranceCm, washedNote, type GarmentChart } from "@alinhavo/export/tech-pack";
import { formatCm } from "@/lib/units";

const value = (mm: number | null | undefined) => (mm == null ? "—" : formatCm(Math.round(mm)));

/** Tabela da peça pronta (Fase 12.11): antes e depois da lavanderia, e a piloto ao lado do molde. */
export function GarmentChartView({ chart }: { chart: GarmentChart }) {
  const pilot = pilotComparison(chart);
  return (
    <div className="space-y-3 text-sm" data-peca-pronta>
      <Sizes chart={chart} title="Antes da lavanderia (cm)" pick={(r) => r.bySizeMm} />
      {chart.washedBy && <Sizes chart={chart} title="Depois da lavanderia (cm)" pick={(r) => r.washedBySizeMm} />}
      <p className={`text-xs ${chart.washedBy ? "text-tinta-suave" : "text-linha"}`} data-lavanderia={chart.washedBy ? "sim" : "a-confirmar"}>
        {washedNote(chart)}
      </p>
      {chart.pilot && pilot.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs" data-piloto>
            <caption className="pb-1 text-left font-medium">{pilotTitle(chart.pilot)} (cm)</caption>
            <thead className="text-tinta-suave">
              <tr>
                <th className="py-1 pr-3 font-normal">Medida</th>
                <th className="px-2 py-1 text-right font-normal">Molde</th>
                <th className="px-2 py-1 text-right font-normal">Piloto</th>
                <th className="px-2 py-1 text-right font-normal">Diferença</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tinta/10">
              {pilot.map((c) => (
                <tr key={c.key} data-piloto-medida={c.key} data-fora={c.out || undefined}>
                  <th className="py-1 pr-3 font-normal">{c.name}</th>
                  <td className="px-2 py-1 text-right tabular-nums">{value(c.patternMm)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{value(c.pilotMm)}</td>
                  <td className={`px-2 py-1 text-right tabular-nums ${c.out ? "font-medium text-linha" : ""}`}>
                    {c.diffMm === null ? "—" : `${c.diffMm > 0 ? "+" : ""}${value(c.diffMm)}${c.out ? " · fora da tolerância" : ""}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {chart.warnings.length > 0 && (
        <ul className="space-y-1 text-xs text-tinta-suave" data-peca-pronta-avisos>
          {chart.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Sizes({ chart, title, pick }: { chart: GarmentChart; title: string; pick: (r: GarmentChart["rows"][number]) => Record<string, number> | undefined }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <caption className="pb-1 text-left font-medium">{title}</caption>
        <thead className="text-tinta-suave">
          <tr>
            <th className="py-1 pr-3 font-normal">Medida</th>
            <th className="px-2 py-1 text-right font-normal">Tolerância</th>
            {chart.sizes.map((s) => (
              <th key={s} className="px-2 py-1 text-right font-normal">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-tinta/10">
          {chart.rows.map((r) => (
            <tr key={r.key} data-medida={r.key}>
              <th className="py-1 pr-3 font-normal">{r.name}</th>
              <td className="whitespace-nowrap px-2 py-1 text-right text-tinta-suave">{toleranceCm(r.toleranceMm)}</td>
              {chart.sizes.map((s) => (
                <td key={s} className="px-2 py-1 text-right tabular-nums">
                  {value(pick(r)?.[s])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
