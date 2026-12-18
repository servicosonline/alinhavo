/**
 * O link da facção (Fase 11.9): leitura da resposta pública, o que a facção declarou,
 * o que falta conferir e quanto ela vai receber. Puro. O dinheiro sai de
 * `summarizeSubcontractLot`, a mesma conta do painel (11.7), para a facção ver o mesmo número.
 */
import { summarizeSubcontractLot, type SubcontractNoteStatus } from "@alinhavo/export/subcontract-pdf";
import { sortSizes } from "@alinhavo/export/sizes";
import { readSizeCounts } from "./production";

export type PublicLot = {
  id: string;
  number: number;
  productName: string;
  productReference: string | null;
  colorwayName: string | null;
  sentOn: string;
  dueOn: string | null;
  status: SubcontractNoteStatus;
  rateCents: number;
  secondQualityPct: number;
  sent: Record<string, number>;
  seamNotes: string | null;
  receivedAt: string | null;
  received: Record<string, number> | null;
  declared: { first: number; second: number; lost: number } | null;
  declaredAt: string | null;
  checked: { first: number; second: number; lost: number };
  checkedAt: string | null;
};

export type ContractorView = { orgName: string; contractorName: string; lots: PublicLot[] };

const STATUSES: readonly string[] = ["enviado", "parcial", "concluido", "cancelado"];
const int = (v: unknown) => Math.max(0, Math.trunc(Number(v) || 0));
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Lê o `public_contractor(token)`; null = link indisponível. */
export function readContractorView(raw: unknown): ContractorView | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.contractor_name !== "string") return null;
  const lots: PublicLot[] = (Array.isArray(r.lots) ? r.lots : []).flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const l = x as Record<string, unknown>;
    if (typeof l.id !== "string" || typeof l.status !== "string" || !STATUSES.includes(l.status)) return [];
    const hasDeclared = l.declared_at != null;
    const received = l.received_quantities && typeof l.received_quantities === "object" ? readCounts(l.received_quantities) : null;
    return [
      {
        id: l.id,
        number: int(l.number),
        productName: String(l.product_name ?? "Produto"),
        productReference: strOrNull(l.product_reference),
        colorwayName: strOrNull(l.colorway_name),
        sentOn: String(l.sent_on ?? ""),
        dueOn: strOrNull(l.due_on),
        status: l.status as SubcontractNoteStatus,
        rateCents: int(l.rate_cents),
        secondQualityPct: Math.min(100, Math.max(0, Number(l.second_quality_pct) || 0)),
        sent: readSizeCounts(l.sent_quantities),
        seamNotes: strOrNull(l.seam_notes),
        receivedAt: strOrNull(l.received_at),
        received,
        declared: hasDeclared ? { first: int(l.declared_first_qty), second: int(l.declared_second_qty), lost: int(l.declared_lost_qty) } : null,
        declaredAt: strOrNull(l.declared_at),
        checked: { first: int(l.returned_first_qty), second: int(l.returned_second_qty), lost: int(l.lost_qty) },
        checkedAt: strOrNull(l.return_checked_at),
      },
    ];
  });
  return { orgName: String(r.org_name ?? ""), contractorName: r.contractor_name, lots };
}

/** Como `readSizeCounts`, mas mantém o zero (chegou 0 de um tamanho). */
function readCounts(raw: unknown): Record<string, number> {
  const src = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const k of sortSizes(Object.keys(src))) if (k.trim()) out[k] = int(src[k]);
  return out;
}

/** Tamanhos em que o recebido não bate com o enviado. */
export function receiptDiff(sent: Record<string, number>, received: Record<string, number> | null): { size: string; sent: number; received: number }[] {
  if (!received) return [];
  return Object.keys(sent)
    .filter((s) => (received[s] ?? sent[s]!) !== sent[s])
    .map((s) => ({ size: s, sent: sent[s]!, received: received[s] ?? sent[s]! }));
}

/** O retorno declarado depois da última conferência (a confecção ainda não conferiu). */
export function returnToCheck(lot: { declaredAt: string | null; checkedAt: string | null; status: string }): boolean {
  if (!lot.declaredAt || lot.status === "cancelado") return false;
  return !lot.checkedAt || Date.parse(lot.declaredAt) > Date.parse(lot.checkedAt);
}

const payable = (lot: Pick<PublicLot, "rateCents" | "secondQualityPct" | "sent">, n: { first: number; second: number; lost: number }) =>
  summarizeSubcontractLot({
    rateCents: lot.rateCents,
    secondQualityPct: lot.secondQualityPct,
    sentQuantities: lot.sent,
    returnedFirstQty: n.first,
    returnedSecondQty: n.second,
    lostQty: n.lost,
  }).netPayableCents;

/** Quanto a remessa paga: pelo conferido e, se houver retorno a conferir, pelo declarado. */
export function lotMoney(lot: PublicLot): { checkedCents: number; toCheckCents: number | null } {
  const checkedCents = payable(lot, lot.checked);
  return { checkedCents, toCheckCents: lot.declared && returnToCheck(lot) ? payable(lot, lot.declared) : null };
}

/** "Quanto vou receber": conferido e o que ainda está a conferir (a diferença do declarado). */
export function viewTotals(lots: PublicLot[]): { checkedCents: number; toCheckCents: number } {
  let checkedCents = 0;
  let toCheckCents = 0;
  for (const l of lots) {
    if (l.status === "cancelado") continue;
    const m = lotMoney(l);
    checkedCents += m.checkedCents;
    if (m.toCheckCents != null) toCheckCents += Math.max(0, m.toCheckCents - m.checkedCents);
  }
  return { checkedCents, toCheckCents };
}

/**
 * O número do WhatsApp tirado do contato cadastrado, no formato do wa.me (só dígitos, com o 55).
 * Aceita celular ou fixo com DDD ("(47) 99999-0000", "47 3333-0000", "+55 47 99999-0000");
 * texto sem um telefone inteiro dá `null`, e o link abre sem destinatário.
 */
export function whatsappNumber(contact: string | null | undefined): string | null {
  const digits = (contact ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return null;
}

/** Texto pronto para o WhatsApp da facção, já para o número dela quando o contato tem um. */
export function contractorWhatsappUrl(link: string, contractorName: string, orgName: string, contact?: string | null): string {
  const text = `Oi, ${contractorName}! Por este link você vê as remessas${orgName ? ` da ${orgName}` : ""}, confirma o que chegou e informa o retorno: ${link}`;
  const number = whatsappNumber(contact);
  return `https://wa.me/${number ?? ""}?text=${encodeURIComponent(text)}`;
}

/** Erro das funções do link na tela (as nossas mensagens passam; o resto vira texto genérico). */
export function linkErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  if (error?.code === "22023" && error.message) return error.message;
  return "Não foi possível enviar agora. Tente de novo em instantes.";
}
