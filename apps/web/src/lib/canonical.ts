import type { Metadata } from "next";

/**
 * O endereço oficial de uma página pública, para juntar no `metadata` dela (nunca no layout: as filhas herdariam).
 * Sem o endereço do site definido, um canônico relativo apontaria para o lugar errado.
 */
export function canonical(path: string): Pick<Metadata, "alternates"> {
  return process.env.NEXT_PUBLIC_SITE_URL ? { alternates: { canonical: path } } : {};
}
