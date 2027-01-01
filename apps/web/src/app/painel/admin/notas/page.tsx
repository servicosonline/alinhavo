import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { brDay, brDayOf } from "@alinhavo/export/dates";
import { EmptyState, Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PageTabs } from "@/components/page-tabs";
import { ui } from "@/components/ui";
import { requirePlatform } from "@/lib/admin-server";
import { amountText, customerText, isInvoiceFilter, reasonLabel, stripeUrl, totalText, type InvoiceFilter } from "@/lib/billing/invoices";
import { todayInBrazil } from "@/lib/collection";
import type { PlatformInvoiceRow } from "@/lib/supabase/database.types";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { CustomerData, ReopenButton, ResolveForm } from "./invoice-forms";

export const metadata: Metadata = { title: "Notas · Superadmin" };

type Props = PageProps<"/painel/admin/notas">;

export default function AdminNotasPage({ searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando as notas…" />}>
      <Notas searchParams={searchParams} />
    </Suspense>
  );
}

const EMPTY: Record<InvoiceFilter, string> = {
  abertas: "Cada cobrança paga no Stripe aparece aqui sozinha.",
  resolvidas: "Nenhuma nota anotada ainda.",
  teste: "Nenhuma cobrança de teste.",
};

/** Toda cobrança paga fica aqui até ter o número da nota. Só o dono: são CPF e endereço de clientes. */
async function Notas({ searchParams }: Pick<Props, "searchParams">) {
  const { supabase, role } = await requirePlatform("/painel/admin/notas");
  const { ver } = await searchParams;
  const filter: InvoiceFilter = isInvoiceFilter(ver) ? ver : "abertas";
  const header = (
    <PageHeader
      eyebrow="Superadmin"
      title="Notas fiscais"
      description="Toda cobrança paga entra aqui e só sai com o número da nota. A emissão é à mão, no Emissor Nacional."
    />
  );
  if (role !== "dono") {
    return (
      <div className="space-y-6">
        {header}
        <p className={ui.muted}>Só o superadmin dono vê as notas: elas têm CPF e endereço de clientes.</p>
      </div>
    );
  }
  const [open, other] = await Promise.all([
    supabase.rpc("platform_invoices", { p_filter: "abertas" }),
    filter === "abertas" ? null : supabase.rpc("platform_invoices", { p_filter: filter }),
  ]);
  const shown = other ?? open;
  const rows = shown.data ?? [];
  const today = todayInBrazil();
  const tab = (id: InvoiceFilter, label: string) => ({ id, label, href: id === "abertas" ? "/painel/admin/notas" : `/painel/admin/notas?ver=${id}` });
  return (
    <div className="space-y-6">
      {header}
      <PageTabs
        label="Notas"
        current={filter}
        tabs={[{ ...tab("abertas", "A emitir"), count: open.data?.length ?? null, alert: (open.data?.length ?? 0) > 0 }, tab("resolvidas", "Resolvidas"), tab("teste", "Teste")]}
      />
      {filter === "teste" && (
        <p className={ui.error} role="note">
          Cobranças do modo de teste do Stripe: nenhum dinheiro entrou. <b>Não emita nota para elas.</b>
        </p>
      )}
      {shown.error ? (
        <p className={ui.error} role="alert">
          Não foi possível carregar as cobranças agora. Atualize a página.
        </p>
      ) : rows.length === 0 ? (
        filter === "abertas" ? (
          <EmptyState character="garca" title="Nenhuma nota a emitir">
            {EMPTY.abertas}
          </EmptyState>
        ) : (
          <p className={ui.muted}>{EMPTY[filter]}</p>
        )
      ) : (
        <>
          {filter === "abertas" && (
            <p data-total>
              Falta emitir <b>{totalText(rows)}</b> em {rows.length} {rows.length === 1 ? "nota" : "notas"}, da mais antiga para a mais nova.
            </p>
          )}
          <ul className="space-y-4" data-notas={filter}>
            {rows.map((r) => (
              <Invoice key={r.id} row={r} today={today} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Invoice({ row, today }: { row: PlatformInvoiceRow; today: string }) {
  const stripe = stripeUrl(row.id, row.livemode);
  return (
    <li className={`${ui.card} space-y-4`} data-nota={row.id}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className={ui.h2}>{amountText(row.amount_cents, row.currency)}</h2>
        <p className={ui.muted}>Pago em {brDayOf(row.paid_at)}</p>
      </div>
      <p className={ui.muted}>
        {row.org_id ? (
          <Link href={`/painel/admin/clientes/${row.org_id}`} className={ui.link}>
            {row.org_name}
          </Link>
        ) : row.org_name ? (
          `${row.org_name} (organização apagada)`
        ) : (
          "Sem organização da Sartelia"
        )}
        {" · "}
        {reasonLabel(row.reason)}
        {" · "}
        <a href={stripe} target="_blank" rel="noreferrer" className={ui.link}>
          Ver no Stripe{row.receipt_number ? ` (${row.receipt_number})` : ""}
        </a>
      </p>
      {row.customer ? (
        <CustomerData text={customerText(row.customer)} />
      ) : (
        <p className={ui.error}>Faltam os dados da nota. Peça ao cliente o nome, o CPF ou CNPJ e o endereço.</p>
      )}
      {row.resolved_at === null ? (
        <ResolveForm invoiceId={row.id} today={today} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-tinta/10 pt-4">
          <p>{row.nf_number ? `Nota ${row.nf_number}, série ${row.nf_series}, emitida em ${brDay(row.nf_issued_on)}` : `Sem nota: ${row.skip_reason}`}</p>
          <ReopenButton invoiceId={row.id} />
        </div>
      )}
    </li>
  );
}
