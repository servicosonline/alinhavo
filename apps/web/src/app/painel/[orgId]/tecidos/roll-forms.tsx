"use client";

import { useActionState, useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui, type FormState } from "@/components/ui";
import { formatCm } from "@/lib/units";
import { correctRollMeters, createRoll, deleteRoll } from "./roll-actions";

function Feedback({ state }: { state: FormState }) {
  if (state?.error)
    return (
      <p className={`${ui.error} text-sm`} role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className={`${ui.success} text-sm`} role="status">
        {state.ok}
      </p>
    );
  return null;
}

/** Rolo novo. A largura começa na cadastrada no tecido; a pessoa mede ourela a ourela e corrige. */
export function NewRollForm({ orgId, fabricId, fabricWidthMm, lastLot }: { orgId: string; fabricId: string; fabricWidthMm: number | null; lastLot: string | null }) {
  const [state, action, pending] = useActionState(createRoll.bind(null, orgId, fabricId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3" data-form="novo-rolo">
      <div className="grid gap-3 sm:grid-cols-5">
        <label className="block">
          <span className={ui.label}>Partida</span>
          <input name="lot" required maxLength={60} defaultValue={lastLot ?? ""} className={ui.input} autoComplete="off" />
        </label>
        <label className="block">
          <span className={ui.label}>Largura útil (cm)</span>
          <input name="width" required inputMode="decimal" autoComplete="off" defaultValue={fabricWidthMm ? formatCm(fabricWidthMm) : ""} className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Metros</span>
          <input name="meters" required inputMode="decimal" autoComplete="off" placeholder="ex.: 50…" className={`${ui.input} tabular-nums`} />
        </label>
        <label className="block">
          <span className={ui.label}>Cor (opcional)</span>
          <input name="color" maxLength={80} autoComplete="off" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Observação (opcional)</span>
          <input name="notes" maxLength={300} autoComplete="off" className={ui.input} />
        </label>
      </div>
      <p className="text-xs text-tinta-suave">Meça a largura ourela a ourela no próprio rolo: ela muda de um rolo para outro, até na mesma partida.</p>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Cadastrando…">Cadastrar rolo</SubmitButton>
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

/** Corrigir os metros pela contagem e apagar (só rolo livre; o banco confere). */
export function RollRowActions({ orgId, fabricId, rollId, meters, reserved }: { orgId: string; fabricId: string; rollId: string; meters: number; reserved: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(correctRollMeters.bind(null, orgId, fabricId, rollId), undefined);
  const [deleteState, setDeleteState] = useState<FormState>(undefined);
  const [deleting, startDeleting] = useTransition();
  if (reserved) return <span className="text-xs text-tinta-suave">na OP</span>;
  return (
    <div className="flex flex-col items-end gap-1">
      {editing ? (
        <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="flex items-end gap-2">
          <label className="block">
            <span className="sr-only">Metros que restam</span>
            <input name="meters" inputMode="decimal" autoComplete="off" defaultValue={String(meters).replace(".", ",")} className={`${ui.input} w-24`} autoFocus />
          </label>
          <SubmitButton variant="ghost" pendingText="…">
            Salvar
          </SubmitButton>
          <button type="button" className="pb-2 text-xs text-tinta-suave underline" onClick={() => setEditing(false)}>
            Fechar
          </button>
        </ActionForm>
      ) : (
        <div className="flex gap-3 text-xs">
          <button type="button" className="text-tinta-suave underline hover:text-tinta" onClick={() => setEditing(true)}>
            Corrigir metros
          </button>
          <button
            type="button"
            disabled={deleting}
            className="text-tinta-suave underline hover:text-linha disabled:opacity-50"
            onClick={() => {
              if (!window.confirm("Apagar este rolo do estoque?")) return;
              startDeleting(async () => setDeleteState(await deleteRoll(orgId, fabricId, rollId)));
            }}
          >
            {deleting ? "Apagando…" : "Apagar"}
          </button>
        </div>
      )}
      <Feedback state={state} />
      {deleteState?.error && <Feedback state={deleteState} />}
    </div>
  );
}
