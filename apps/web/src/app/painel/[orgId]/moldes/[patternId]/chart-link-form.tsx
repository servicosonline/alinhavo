"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { linkSizeChart } from "../actions";

/**
 * Liga o molde a uma tabela de medidas. O seletor é controlado: com o `<select defaultValue>` de antes, o
 * React 19 limpava o formulário depois de enviar e o seletor voltava para "Nenhuma", mesmo com a tabela
 * ligada (e um segundo "Ligar" desligava).
 */
export function ChartLinkForm({
  orgId,
  patternId,
  current,
  charts,
}: {
  orgId: string;
  patternId: string;
  current: string | null;
  charts: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(linkSizeChart, undefined);
  const [chartId, setChartId] = useState(current ?? "");
  const changed = chartId !== (current ?? "");
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="flex flex-wrap items-center gap-2 text-sm" data-chart-link>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="patternId" value={patternId} />
      <label htmlFor="chart" className="text-tinta-suave">
        Tabela de medidas
      </label>
      <select
        id="chart"
        name="chartId"
        value={chartId}
        onChange={(e) => setChartId(e.target.value)}
        className="rounded-md border border-tinta/20 bg-white px-2 py-1.5"
      >
        <option value="">Nenhuma</option>
        {charts.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <SubmitButton variant="ghost" pendingText="Ligando…">
        {chartId === "" && current ? "Desligar" : "Ligar"}
      </SubmitButton>
      {state?.error && (
        <span className="text-xs text-linha" role="alert">
          {state.error}
        </span>
      )}
      {state?.ok && !changed && (
        <span className="text-xs text-tinta-suave" role="status">
          {state.ok}
        </span>
      )}
    </ActionForm>
  );
}
