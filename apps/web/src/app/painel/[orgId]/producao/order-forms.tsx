"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { ProductionGateFields } from "@/components/production-gate";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { orderGrade, type OrderProductOption } from "@/lib/production";
import type { RepeatDraft } from "@/lib/repeat-order";
import { createOrder, updateOrder, updateOrderLaundry, updateOrderMarker } from "./actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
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

/**
 * Nova OP. No quadro escolhe o produto; na aba Produção do produto vem um só. A grade começa
 * na da variante escolhida (a pessoa ajusta); o risco começa no mais novo. Repetindo uma OP (`repeat`, com um
 * produto só), cor, grade e risco vêm dela, e trocar a cor não mexe na grade (Fase 20.3). Sem a piloto lacrada, mostra o
 * que falta e pede o motivo (Fase 13.4). Criar a OP passa o produto para Produção, e a tela avisa antes (Fase 14.7).
 */
export function NewOrderForm({
  orgId,
  products,
  openAfter = false,
  repeat = null,
}: {
  orgId: string;
  products: OrderProductOption[];
  /** Depois de criar, abre a OP (no quadro). */
  openAfter?: boolean;
  /** A OP que está sendo repetida. Quem usa troca a `key` junto, para os campos começarem de novo. */
  repeat?: RepeatDraft | null;
}) {
  const [state, action, pending] = useActionState(createOrder.bind(null, orgId), undefined);
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const product = products.find((p) => p.id === productId) ?? products[0];
  const [colorwayId, setColorwayId] = useState(repeat ? repeat.colorwayId : (product?.colorways[0]?.id ?? ""));
  if (!product) return <p className={ui.muted}>Nenhum produto para produzir ainda.</p>;
  const colorway = product.colorways.find((c) => c.id === colorwayId);
  // Remonta a grade quando muda o produto ou a cor (os valores iniciais vêm da variante).
  const gradeKey = repeat ? "repetir" : `${product.id}:${colorway?.id ?? ""}`;
  const start = repeat ? repeat.quantities : colorway?.quantities;
  const sizes = orderGrade(product.sizes, start, colorway?.quantities);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk className="space-y-3" data-form="nova-op">
      <input type="hidden" name="sizes" value={sizes.join(",")} />
      {openAfter && <input type="hidden" name="open" value="1" />}
      <div className="grid gap-3 sm:grid-cols-4">
        {products.length > 1 ? (
          <label className="block sm:col-span-2">
            <span className={ui.label}>Produto</span>
            <select
              name="productId"
              value={product.id}
              onChange={(e) => {
                const next = products.find((p) => p.id === e.target.value);
                setProductId(e.target.value);
                setColorwayId(next?.colorways[0]?.id ?? "");
              }}
              className={ui.input}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="productId" value={product.id} />
        )}
        <label className="block">
          <span className={ui.label}>Cor</span>
          <select name="colorwayId" value={colorwayId} onChange={(e) => setColorwayId(e.target.value)} className={ui.input}>
            {product.colorways.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="">Sem variante de cor</option>
          </select>
        </label>
        <label className="block">
          <span className={ui.label}>Entrega</span>
          <input name="dueOn" type="date" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Risco</span>
          <select name="markerId" defaultValue={repeat ? repeat.markerId : (product.markers[0]?.id ?? "")} key={product.id} className={ui.input}>
            {product.markers.map((m) => (
              <option key={m.id} value={m.id}>
                Risco nº {m.number}
                {m.role ? ` · ${m.role}` : ""}
              </option>
            ))}
            <option value="">Sem risco</option>
          </select>
        </label>
      </div>
      <div key={gradeKey}>
        <span className={ui.label}>Grade (peças por tamanho)</span>
        {product.sizesUnread && (
          <p className={`${ui.error} mt-1 text-sm`} role="status" data-op-sizes-unread>
            Não foi possível ler os tamanhos do molde. Confira a grade antes de criar, ou atualize a página.
          </p>
        )}
        <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {sizes.map((s) => (
            <label key={s} className="block">
              <span className="text-xs text-tinta-suave">{s}</span>
              <input
                name={`qty_${s}`}
                type="number"
                min={0}
                max={100000}
                defaultValue={start?.[s] ?? 0}
                className={ui.input}
              />
            </label>
          ))}
        </div>
      </div>
      <label className="block">
        <span className={ui.label}>Observação</span>
        <input name="notes" maxLength={600} placeholder="Ex.: pedido da loja Centro" className={ui.input} />
      </label>
      {/* A chave limpa o motivo ao trocar de produto. */}
      <ProductionGateFields key={`piloto-${product.id}`} gate={product.gate} />
      {product.toProduction && (
        <>
          <input type="hidden" name="toProduction" value="1" />
          <p className="text-sm text-tinta-suave" data-op-status>
            Ao criar a OP, o produto passa para Produção.
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Feedback state={state} />
        <SubmitButton pendingText="Criando…">{product.gate.needsReason ? "Criar mesmo assim" : "Criar OP"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export type OrderMarkerOption = { id: string; label: string; disabled: boolean };

/** Trocar o risco da OP (Fase 13.5). O que não cabe nos rolos já reservados vem desligado. */
export function OrderMarkerForm({
  orgId,
  orderId,
  markerId,
  options,
}: {
  orgId: string;
  orderId: string;
  markerId: string | null;
  options: OrderMarkerOption[];
}) {
  const [state, action, pending] = useActionState(updateOrderMarker.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2" data-form="risco-da-op">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-60 flex-1">
          <span className={ui.label}>Risco da OP</span>
          <select name="markerId" defaultValue={markerId ?? ""} key={markerId ?? ""} className={ui.input}>
            {options.map((o) => (
              <option key={o.id} value={o.id} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
            <option value="">Sem risco</option>
          </select>
        </label>
        <SubmitButton variant="ghost" pendingText="Trocando…">
          Trocar o risco
        </SubmitButton>
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}

/** Lavanderia da OP (Fase 13.9). Dá para preencher antes de a peça sair. */
export function OrderLaundryForm({
  orgId,
  orderId,
  name,
  sentOn,
  dueOn,
}: {
  orgId: string;
  orderId: string;
  name: string | null;
  sentOn: string | null;
  dueOn: string | null;
}) {
  const [state, action, pending] = useActionState(updateOrderLaundry.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid gap-3 sm:grid-cols-4" data-form="lavanderia-op">
      <label className="block sm:col-span-2">
        <span className={ui.label}>Lavanderia</span>
        <input name="laundryName" maxLength={120} defaultValue={name ?? ""} placeholder="Nome da lavanderia" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Saída</span>
        {/* A chave traz a data que o banco preenche (ou apaga) quando a etapa muda. */}
        <input name="laundrySentOn" type="date" key={sentOn ?? ""} defaultValue={sentOn ?? ""} className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Retorno previsto</span>
        <input name="laundryDueOn" type="date" defaultValue={dueOn ?? ""} className={ui.input} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
        <Feedback state={state} />
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar a lavanderia
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Entrega e observação da OP. */
export function OrderEditForm({ orgId, orderId, dueOn, notes }: { orgId: string; orderId: string; dueOn: string | null; notes: string | null }) {
  const [state, action, pending] = useActionState(updateOrder.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid gap-3 sm:grid-cols-4" data-form="editar-op">
      <label className="block">
        <span className={ui.label}>Entrega</span>
        <input name="dueOn" type="date" defaultValue={dueOn ?? ""} className={ui.input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={ui.label}>Observação</span>
        <input name="notes" maxLength={600} defaultValue={notes ?? ""} className={ui.input} />
      </label>
      <div className="flex items-end justify-end gap-2">
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar
        </SubmitButton>
      </div>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}
