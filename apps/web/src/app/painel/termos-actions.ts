"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { LEGAL_VERSION } from "@/content/legal-version";
import { requireUser } from "@/lib/auth";
import { importGoogleProfile } from "@/lib/google-profile-server";
import { createClient } from "@/lib/supabase/server";

/** Guarda o aceite dos termos: quem e quando, o banco diz. */
export async function acceptTerms(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser("/painel");
  if (formData.get("accept") !== "1") return { error: "Marque a caixa para continuar." };
  if (!LEGAL_VERSION || formData.get("version") !== LEGAL_VERSION) {
    return { error: "Os termos mudaram agora há pouco. Atualize a página e leia a versão nova." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_legal", { p_version: LEGAL_VERSION });
  if (error) {
    console.error("[termos] aceite não guardado:", error.code);
    return { error: "Não conseguimos guardar o seu aceite. Tente de novo." };
  }
  await importGoogleProfile(supabase);
  revalidatePath("/painel", "layout");
}
