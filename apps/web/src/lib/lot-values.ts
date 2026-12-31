/**
 * O valor por peça e os contatos das facções, lidos pelas funções do banco (Fase 18.5).
 *
 * Quatro situações que não podem se confundir: um número; "a combinar" (`null`); oculto para quem não tem o
 * acesso (nada é lido); e falha na leitura (`"falhou"`). Sem o acesso a função volta vazia, então quem não o
 * tem não chama daqui: senão "oculto" viraria "a combinar".
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "./read-all";
import type { Database } from "./supabase/database.types";

type Db = SupabaseClient<Database>;
const EXACT = { count: "exact" } as const;

/** Remessa → valor por peça em centavos; `null` = a combinar. */
export type Rates = ReadonlyMap<string, number | null>;

/** Os valores das remessas da organização (ou de um produto). Só para quem tem "Ver valores". */
export async function readRates(db: Db, orgId: string, productId: string | null = null): Promise<Rates | "falhou"> {
  const { data, error } = await readAll(() => db.rpc("subcontract_lot_values", { p_org_id: orgId, p_product_id: productId }, EXACT));
  return error ? "falhou" : new Map(data.map((v) => [v.id, v.rate_cents]));
}

/** Põe o valor em cada remessa. Remessa sem resposta da função é falha, nunca "a combinar". */
export function withRates<T extends { id: string }>(rows: readonly T[], rates: Rates | "falhou"): (T & { rate_cents: number | null })[] | "falhou" {
  if (rates === "falhou" || rows.some((r) => !rates.has(r.id))) return "falhou";
  return rows.map((r) => ({ ...r, rate_cents: rates.get(r.id)! }));
}

/** O contato guardado em cada remessa; vazio para quem não cuida da produção. */
export async function readLotContacts(db: Db, orgId: string, productId: string | null = null): Promise<ReadonlyMap<string, string | null> | "falhou"> {
  const { data, error } = await readAll(() => db.rpc("subcontract_lot_contacts", { p_org_id: orgId, p_product_id: productId }, EXACT));
  return error ? "falhou" : new Map(data.map((v) => [v.id, v.contractor_contact]));
}

export type ContractorDetails = { contact: string | null; document: string | null; notes: string | null };

/** Contato, CPF ou CNPJ e observações das facções; vazio para quem não tem "Produção e facções". */
export async function readContractorDetails(db: Db, orgId: string, ids: string[] | null = null): Promise<ReadonlyMap<string, ContractorDetails> | "falhou"> {
  const { data, error } = await readAll(() => db.rpc("contractor_details", { p_org_id: orgId, p_ids: ids }, EXACT));
  return error ? "falhou" : new Map(data.map(({ id, ...d }) => [id, d]));
}
