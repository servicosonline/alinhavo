"use client";

import Link from "next/link";
import { useState } from "react";
import { KanbanBoard } from "@/components/kanban/board";
import { ViewToggle, useView } from "@/components/kanban/view-toggle";
import { ui } from "@/components/ui";
import { isOrderLate, PRODUCTION_STAGE_LABEL, stagesFor, type ProductionStage } from "@/lib/production";
import { moveOrderStage } from "./actions";
import { ReadyDialog } from "./stage-controls";

export type OrderCard = {
  id: string;
  column: ProductionStage;
  number: number;
  href: string;
  product: string;
  colorway: string | null;
  grade: string;
  total: number;
  dueLabel: string | null;
  daysLate: number;
  /** Peças com as facções nesta OP. */
  withContractors: number;
  daysInStage: number | null;
  /** OP aberta de produto sem a piloto lacrada (Fase 13.4). */
  noPilot: boolean;
  /** A OP passa pela lavanderia (Fase 13.9). */
  hasLaundry: boolean;
  /** "Lavanderia Azul · volta 10/01", só com a OP lá. */
  laundryLabel: string | null;
  /** Dias depois do retorno previsto da lavanderia. */
  laundryDaysLate: number;
};

type Filter = "abertas" | "atrasadas" | "prontas" | "canceladas";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "abertas", label: "Em andamento" },
  { id: "atrasadas", label: "Atrasadas" },
  { id: "prontas", label: "Prontas" },
  { id: "canceladas", label: "Canceladas" },
];

function matches(o: OrderCard, f: Filter): boolean {
  if (f === "atrasadas") return isOrderLate(o);
  if (f === "prontas") return o.column === "pronto";
  if (f === "canceladas") return o.column === "cancelada";
  return o.column !== "pronto" && o.column !== "cancelada";
}

function Card({ o }: { o: OrderCard }) {
  return (
    <div className="min-w-0 flex-1 space-y-1 text-sm" data-order={o.number}>
      <Link href={o.href} className="font-semibold hover:underline">
        OP nº {o.number} · {o.product}
      </Link>
      <p className="text-xs text-tinta-suave">
        {[o.colorway, `${o.total} pçs`].filter(Boolean).join(" · ")}
        <span className="block font-mono text-[11px]">{o.grade}</span>
      </p>
      {/* w-0 min-w-full: os selos quebram a linha em vez de alargar a coluna do quadro. */}
      <p className="flex w-0 min-w-full flex-wrap gap-1.5 text-[11px]">
        {o.noPilot && (
          <span className="rounded bg-linha/10 px-1.5 py-0.5 font-medium text-linha" data-order-no-pilot>
            Sem piloto lacrada
          </span>
        )}
        {o.dueLabel && (
          <span
            className={`rounded px-1.5 py-0.5 font-mono ${o.daysLate > 0 ? "bg-linha/10 text-linha" : "border border-tinta/15 text-tinta-suave"}`}
            data-order-late={o.daysLate > 0 ? o.daysLate : undefined}
          >
            {o.daysLate > 0 ? `${o.daysLate} dia${o.daysLate === 1 ? "" : "s"} de atraso` : `entrega ${o.dueLabel}`}
          </span>
        )}
        {o.laundryLabel && <span className="rounded bg-papel-escuro px-1.5 py-0.5">{o.laundryLabel}</span>}
        {o.laundryDaysLate > 0 && (
          <span className="rounded bg-linha/10 px-1.5 py-0.5 font-mono text-linha" data-order-laundry-late={o.laundryDaysLate}>
            lavanderia: {o.laundryDaysLate} dia{o.laundryDaysLate === 1 ? "" : "s"} de atraso
          </span>
        )}
        {o.withContractors > 0 && <span className="rounded bg-papel-escuro px-1.5 py-0.5">{o.withContractors} pçs na facção</span>}
        {o.daysInStage != null && o.daysInStage > 0 && <span className="text-tinta-suave">há {o.daysInStage} d na etapa</span>}
      </p>
    </div>
  );
}

type MoveResult = { error?: string; cancelled?: boolean };

/**
 * As OPs em Quadro (uma coluna por etapa; quem edita arrasta) ou Lista (com os filtros). Levar para Pronto com
 * peça faltando abre a confirmação; desistir devolve o cartão.
 */
export function OrdersView({ orgId, orders, canEdit }: { orgId: string; orders: OrderCard[]; canEdit: boolean }) {
  const [view, setView] = useView("ops", "quadro");
  const [filter, setFilter] = useState<Filter>("abertas");
  const [asking, setAsking] = useState<{ id: string; pieces: string[]; finish: (r: MoveResult) => void } | null>(null);

  async function move(id: string, stage: string): Promise<MoveResult> {
    const { missing, error } = await moveOrderStage(orgId, id, stage);
    if (!missing) return { error };
    return new Promise((resolve) => {
      setAsking({
        id,
        pieces: missing,
        finish: (r) => {
          setAsking(null);
          resolve(r);
        },
      });
    });
  }

  const lateCount = orders.filter(isOrderLate).length;
  const onBoard = orders.filter((o) => o.column !== "cancelada");
  // A coluna da lavanderia só aparece quando alguma OP do quadro passa por ela.
  const stages = stagesFor(onBoard.some((o) => o.hasLaundry));
  const shown = orders.filter((o) => matches(o, filter));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {view === "lista" ? (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtrar OPs">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3 py-1 text-sm ${filter === f.id ? "bg-tinta text-white" : "border border-tinta/15 text-tinta-suave hover:text-tinta"}`}
              >
                {f.label}
                {f.id === "atrasadas" && lateCount > 0 ? ` (${lateCount})` : ""}
              </button>
            ))}
          </div>
        ) : (
          <span className={ui.muted}>{lateCount > 0 ? `${lateCount} OP${lateCount === 1 ? "" : "s"} atrasada${lateCount === 1 ? "" : "s"}` : ""}</span>
        )}
        <ViewToggle view={view} onChange={setView} />
      </div>
      {view === "quadro" ? (
        <KanbanBoard
          label="Ordens de produção por etapa"
          columns={stages.map((s) => ({ id: s, label: PRODUCTION_STAGE_LABEL[s] }))}
          items={onBoard}
          canMoveTo={(o, stage) => o.hasLaundry || stage !== "lavanderia"}
          onMove={canEdit ? move : undefined}
          renderCard={(o) => <Card o={o} />}
        />
      ) : shown.length === 0 ? (
        <p className={ui.muted}>Nenhuma OP aqui.</p>
      ) : (
        <ul className={ui.list} data-orders-list>
          {shown.map((o) => (
            <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
              <Card o={o} />
              <span className="rounded bg-papel-escuro px-2 py-0.5 text-xs">{PRODUCTION_STAGE_LABEL[o.column]}</span>
            </li>
          ))}
        </ul>
      )}
      {asking && (
        <ReadyDialog
          key={asking.id}
          pieces={asking.pieces}
          onCancel={() => asking.finish({ cancelled: true })}
          onConfirm={async () => {
            const r = await moveOrderStage(orgId, asking.id, "pronto", true);
            if (!r.error) asking.finish({});
            return r;
          }}
        />
      )}
    </div>
  );
}
