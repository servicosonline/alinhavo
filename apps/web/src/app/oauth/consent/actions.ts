"use server";

import { getCurrentUser } from "@/lib/auth";
import { connectorReady } from "@/lib/connector/config";
import { answerAuthorization } from "@/lib/connector/consent";
import { createClient } from "@/lib/supabase/server";

export type ConsentState = { error?: string; goTo?: string } | undefined;

/** Permitir ou cancelar o acesso do aplicativo. O Supabase confere que o pedido é desta pessoa. `version` é a da lista que ela leu. */
export async function answerConsent(authorizationId: string, version: number, _prev: ConsentState, formData: FormData): Promise<ConsentState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  if (!connectorReady()) return { error: "O conector ainda não está disponível." };
  const decision = formData.get("decisao");
  if (decision !== "permitir" && decision !== "cancelar") return { error: "Escolha permitir ou cancelar." };
  return answerAuthorization(await createClient(), authorizationId, decision === "permitir", version);
}
