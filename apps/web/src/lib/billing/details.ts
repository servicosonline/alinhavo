/**
 * Os dados da nota fiscal, pedidos antes de pagar. Puro: a tela avisa e o banco confere de novo
 * (save_billing_details). CPF e endereço são dados pessoais: nunca vão para log nem para o Stripe.
 */
import { onlyDigits, parseDocument } from "../document";

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"] as const;

/** Onde vendemos (o mesmo de private.billing_country_open). A Fase 16.5 abre outros. */
export const OPEN_COUNTRIES: readonly string[] = ["BR"];
export const COUNTRY_CLOSED = "Ainda não vendemos nesse país. Por enquanto, só no Brasil.";

export type BillingDetails = {
  country: string;
  legal_name: string;
  document: string;
  postal_code: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: string;
};

const TEXTS: { key: "legal_name" | "street" | "number" | "district" | "city"; label: string; min: number; max: number }[] = [
  { key: "legal_name", label: "o nome ou a razão social", min: 3, max: 150 },
  { key: "street", label: "a rua", min: 2, max: 150 },
  { key: "number", label: "o número (ou S/N)", min: 1, max: 20 },
  { key: "district", label: "o bairro", min: 2, max: 80 },
  { key: "city", label: "a cidade", min: 2, max: 80 },
];

export function parseBillingDetails(get: (name: string) => unknown): { ok: true; value: BillingDetails } | { ok: false; error: string } {
  const text = (name: string) => {
    const v = get(name);
    return typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  };
  const country = text("country");
  if (!OPEN_COUNTRIES.includes(country)) return { ok: false, error: COUNTRY_CLOSED };

  const values: Record<string, string> = {};
  for (const f of TEXTS) {
    const v = text(f.key);
    if (v.length < f.min) return { ok: false, error: `Preencha ${f.label}.` };
    if (v.length > f.max) return { ok: false, error: `Texto longo demais: ${f.label} pode ter até ${f.max} letras.` };
    values[f.key] = v;
  }
  const doc = parseDocument(text("document"));
  if (!doc.ok) return doc;
  if (!doc.value) return { ok: false, error: "Preencha o CPF ou o CNPJ da nota." };
  const postal = onlyDigits(text("postal_code"));
  if (postal.length !== 8) return { ok: false, error: "O CEP tem 8 números." };
  const state = text("state");
  if (!(UFS as readonly string[]).includes(state)) return { ok: false, error: "Escolha o estado." };
  const complement = text("complement");
  if (complement.length > 80) return { ok: false, error: "O complemento pode ter até 80 letras." };
  return {
    ok: true,
    value: {
      country,
      legal_name: values.legal_name!,
      document: doc.value.code,
      postal_code: postal,
      street: values.street!,
      number: values.number!,
      complement: complement || null,
      district: values.district!,
      city: values.city!,
      state,
    },
  };
}
