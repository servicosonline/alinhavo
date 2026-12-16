import Link from "next/link";
import { ui } from "@/components/ui";
import { formatDay } from "@/lib/collection";
import {
  gradeText,
  orderDaysLate,
  PRODUCTION_STAGE_LABEL,
  readSizeCounts,
  sumCounts,
  type OrderProductOption,
  type ProductionStage,
} from "@/lib/production";
import { NewOrderForm } from "../../producao/order-forms";

export type ProductOrderRow = {
  id: string;
  number: number;
  stage: ProductionStage;
  colorway_name: string | null;
  quantities: unknown;
  due_on: string | null;
};

/** As OPs do produto (Fase 11.8), na aba Produção, e o "Criar OP" daqui. */
export function ProductionOrdersSection({
  orgId,
  orders,
  option,
  canCreate,
  today,
}: {
  orgId: string;
  orders: ProductOrderRow[];
  option: OrderProductOption;
  canCreate: boolean;
  today: string;
}) {
  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="ordens-producao" data-section="ordens-producao">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ordens-producao" className={ui.h2}>
            Ordens de produção
          </h2>
          <p className={ui.muted}>
            Cor, grade e entrega de cada lote. O andamento de todas fica no{" "}
            <Link href={`/painel/${orgId}/producao`} className={ui.link}>
              quadro da Produção
            </Link>
            .
          </p>
        </div>
      </div>
      {orders.length > 0 && (
        <ul className={ui.list} data-product-orders>
          {orders.map((o) => {
            const q = readSizeCounts(o.quantities);
            const late = orderDaysLate({ stage: o.stage, dueOn: o.due_on }, today);
            return (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>
                  <Link href={`/painel/${orgId}/producao/${o.id}`} className="font-semibold hover:underline">
                    OP nº {o.number}
                  </Link>
                  <span className="text-tinta-suave">
                    {" "}
                    · {[o.colorway_name, `${sumCounts(q)} pçs`, gradeText(q, option.sizes)].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {o.due_on && (
                    <span className={`font-mono text-xs ${late > 0 ? "font-semibold text-linha" : "text-tinta-suave"}`}>
                      {late > 0 ? `${late} d de atraso` : `entrega ${formatDay(o.due_on)}`}
                    </span>
                  )}
                  <span className="rounded bg-papel-escuro px-2 py-0.5 text-xs">{PRODUCTION_STAGE_LABEL[o.stage]}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {canCreate && (
        <details className="rounded border border-tinta/15 bg-papel/40 p-3" open={orders.length === 0}>
          <summary className="cursor-pointer text-sm font-semibold">Nova ordem de produção</summary>
          <div className="pt-3">
            <NewOrderForm orgId={orgId} products={[option]} />
          </div>
        </details>
      )}
    </section>
  );
}
