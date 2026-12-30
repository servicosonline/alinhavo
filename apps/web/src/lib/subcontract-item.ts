/**
 * Da linha do romaneio no banco para o que as telas e o PDF usam (aba Produção do produto e OP).
 */
import type { SubcontractLotItem } from "@/app/painel/[orgId]/produtos/[productId]/subcontract-view";
import { returnToCheck } from "./contractor-link";
import { readReturnBySize } from "./lot-return";
import { readReceivedCounts, readSizeCounts } from "./production";
import type { Database } from "./supabase/database.types";

type Row = Pick<
  Database["public"]["Tables"]["product_subcontract_lots"]["Row"],
  | "id" | "number" | "contractor_id" | "second_quality_pct" | "contractor_name" | "colorway_name"
  | "sent_on" | "due_on" | "returned_on" | "status" | "sent_quantities" | "returned_first_qty"
  | "returned_second_qty" | "lost_qty" | "received_quantities" | "returned_by_size" | "declared_at" | "return_checked_at"
  | "seam_notes" | "return_notes"
>;

/** O que vem das funções do banco (`lot-values.ts`), já conferido no servidor. */
export type LotExtra = {
  contact: string | null;
  /** null = a combinar, ou oculto (veja `rateHidden`). */
  rateCents: number | null;
  /** Quem vê a tela não tem "Ver valores": nenhum valor vai para o navegador. */
  rateHidden: boolean;
};

export function subcontractLotItem(lot: Row, extra: LotExtra): SubcontractLotItem {
  return {
    id: lot.id,
    number: lot.number,
    contractorId: lot.contractor_id,
    secondQualityPct: Number(lot.second_quality_pct) || 0,
    contractorName: lot.contractor_name,
    contractorContact: extra.contact,
    colorwayName: lot.colorway_name,
    sentOn: lot.sent_on,
    dueOn: lot.due_on,
    returnedOn: lot.returned_on,
    status: lot.status,
    rateCents: extra.rateHidden ? null : extra.rateCents,
    rateHidden: extra.rateHidden,
    sentQuantities: readSizeCounts(lot.sent_quantities),
    returnedFirstQty: lot.returned_first_qty,
    returnedSecondQty: lot.returned_second_qty,
    lostQty: lot.lost_qty,
    receivedQuantities: readReceivedCounts(lot.received_quantities),
    returnedBySize: readReturnBySize(lot.returned_by_size),
    toCheck: returnToCheck({ declaredAt: lot.declared_at, checkedAt: lot.return_checked_at, status: lot.status }),
    seamNotes: lot.seam_notes,
    returnNotes: lot.return_notes,
  };
}

/** Nome de arquivo do produto (referência ou nome), sem acento nem espaço. */
export function productFileBase(p: { reference: string | null; name: string }): string {
  return (
    (p.reference ?? p.name)
      .normalize("NFD")
      .replace(/[^\w-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "produto"
  );
}
