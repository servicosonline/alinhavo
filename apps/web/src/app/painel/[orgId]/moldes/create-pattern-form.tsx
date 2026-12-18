"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { EXAMPLES } from "@/lib/examples";
import { baseStartValue } from "@/lib/pattern-bases";
import { createPattern } from "./actions";

export function CreatePatternForm({ orgId, bases }: { orgId: string; bases: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createPattern.bind(null, orgId), undefined);
  return (
    <form id="novo-molde" action={action} className="flex scroll-mt-6 flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex-1">
        <label htmlFor="pattern-name" className={ui.label}>
          Nome do molde
        </label>
        <input id="pattern-name" name="name" required maxLength={120} placeholder="Ex.: Saia lápis base" className={ui.input} />
      </div>
      <div className="sm:w-56">
        <label htmlFor="pattern-start" className={ui.label}>
          Começar de
        </label>
        <select id="pattern-start" name="start" defaultValue="vazio" className={ui.input}>
          <option value="vazio">Em branco</option>
          {bases.length > 0 && (
            <optgroup label="Suas bases">
              {bases.map((b) => (
                <option key={b.id} value={baseStartValue(b.id)}>
                  {b.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Exemplos">
            {EXAMPLES.map((e) => (
              <option key={e.id} value={e.id} title={e.description}>
                {e.name}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <SubmitButton pendingText="Criando…">Criar molde</SubmitButton>
      {state?.error && (
        <p className={`${ui.error} sm:basis-full`} role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
