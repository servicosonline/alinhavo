"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { HiddenField } from "@/components/hidden-field";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { PRODUCT_MIX_LABEL, PRODUCT_MIX_TIERS } from "@/lib/collection";
import { keepFormOnFailure } from "@/lib/form-connection";
import { formatMoney } from "@/lib/money";
import { createCollection, createMilestone, createProduct, updateCollection } from "./actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error)
    return (
      <p className={`${ui.error} sm:basis-full`} role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className={`${ui.success} sm:basis-full`} role="status">
        {state.ok}
      </p>
    );
  return null;
}

export function CreateCollectionForm({ orgId }: { orgId: string }) {
  const [state, action, pending] = useActionState(createCollection.bind(null, orgId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-3 sm:grid-cols-2" data-form="colecao">
      <label className="block sm:col-span-2">
        <span className={ui.label}>Nome da coleção</span>
        <input name="name" required maxLength={120} placeholder="Ex.: Verão 2027" className={ui.input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={ui.label}>Temporada</span>
        <input name="season" maxLength={60} placeholder="Ex.: Alto verão" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Início</span>
        <input name="starts_on" type="date" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Lançamento</span>
        <input name="launch_on" type="date" className={ui.input} />
      </label>
      <div className="sm:col-span-2">
        <SubmitButton pendingText="Criando…">Criar coleção</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

export function CreateProductForm({ orgId, collectionId, canSeeValues }: { orgId: string; collectionId: string; canSeeValues: boolean }) {
  const [state, action, pending] = useActionState(createProduct.bind(null, orgId, collectionId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-3 sm:grid-cols-2 sm:items-end" data-form="produto">
      <label className="block">
        <span className={ui.label}>Referência</span>
        <input name="reference" maxLength={40} placeholder="Ex.: CAL-001" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Entrega (opcional)</span>
        <input name="due_on" type="date" className={ui.input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={ui.label}>Nome do produto</span>
        <input name="name" required maxLength={120} placeholder="Ex.: Calça pantalona" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Categoria no mix (opcional)</span>
        <select name="mix_tier" defaultValue="" className={ui.input}>
          <option value="">Sem categoria</option>
          {PRODUCT_MIX_TIERS.map((t) => (
            <option key={t} value={t}>
              {PRODUCT_MIX_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      {canSeeValues ? (
        <label className="block">
          <span className={ui.label}>Preço-alvo (R$, opcional)</span>
          <input name="target_price" inputMode="decimal" placeholder="Ex.: 199,90" className={ui.input} />
        </label>
      ) : (
        <HiddenField label="Preço-alvo" />
      )}
      <div className="sm:col-span-2">
        <SubmitButton pendingText="Criando…">Adicionar produto</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

export function CreateMilestoneForm({
  orgId,
  collectionId,
  team,
}: {
  orgId: string;
  collectionId: string;
  team: { user_id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(keepFormOnFailure(createMilestone.bind(null, orgId, collectionId)), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-3 sm:grid-cols-2" data-form="etapa">
      <label className="block sm:col-span-2">
        <span className={ui.label}>Etapa</span>
        <input name="title" required maxLength={120} placeholder="Ex.: Pilotagem" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Prazo</span>
        <input name="due_on" type="date" required className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Responsável</span>
        <select name="assignee" defaultValue="" className={ui.input}>
          <option value="">Ninguém</option>
          {team.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2">
        <SubmitButton pendingText="Criando…">Adicionar etapa</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

/** Editar a coleção (no menu ⋯ da lista e da página da coleção). */
export function EditCollectionForm({
  orgId,
  collection,
  canSeeValues,
}: {
  orgId: string;
  canSeeValues: boolean;
  collection: {
    id: string;
    name: string;
    season: string | null;
    starts_on: string | null;
    launch_on: string | null;
    mix_basic_pct?: number | null;
    mix_elaborate_pct?: number | null;
    mix_fashion_pct?: number | null;
    cost_ceiling_cents?: number | null;
  };
}) {
  const [state, action, pending] = useActionState(updateCollection.bind(null, orgId, collection.id), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-3 sm:grid-cols-2" data-form="editar-colecao">
      <label className="block sm:col-span-2">
        <span className={ui.label}>Nome da coleção</span>
        <input name="name" required maxLength={120} defaultValue={collection.name} className={ui.input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={ui.label}>Temporada</span>
        <input name="season" maxLength={60} defaultValue={collection.season ?? ""} className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Início</span>
        <input name="starts_on" type="date" defaultValue={collection.starts_on ?? ""} className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Lançamento</span>
        <input name="launch_on" type="date" defaultValue={collection.launch_on ?? ""} className={ui.input} />
      </label>
      <fieldset className="grid grid-cols-3 gap-2 sm:col-span-2">
        <legend className={ui.label}>Pirâmide de mix (% que somam 100)</legend>
        <label className="block">
          <span className="text-xs text-tinta-suave">Básico %</span>
          <input name="mix_basic_pct" inputMode="numeric" defaultValue={collection.mix_basic_pct ?? ""} placeholder="50" className={ui.input} />
        </label>
        <label className="block">
          <span className="text-xs text-tinta-suave">Elaborado %</span>
          <input name="mix_elaborate_pct" inputMode="numeric" defaultValue={collection.mix_elaborate_pct ?? ""} placeholder="35" className={ui.input} />
        </label>
        <label className="block">
          <span className="text-xs text-tinta-suave">Fashion %</span>
          <input name="mix_fashion_pct" inputMode="numeric" defaultValue={collection.mix_fashion_pct ?? ""} placeholder="15" className={ui.input} />
        </label>
      </fieldset>
      {canSeeValues ? (
        <label className="block sm:col-span-2">
          <span className={ui.label}>Teto de custo industrial (R$/peça, opcional)</span>
          <input
            name="cost_ceiling"
            inputMode="decimal"
            defaultValue={collection.cost_ceiling_cents == null ? "" : formatMoney(collection.cost_ceiling_cents).replace(/^R\$\s*/, "")}
            placeholder="Ex.: 45,00"
            className={ui.input}
          />
        </label>
      ) : (
        <HiddenField label="Teto de custo industrial" className="sm:col-span-2" />
      )}
      <div className="sm:col-span-2">
        <SubmitButton pendingText="Salvando…">Salvar coleção</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}
