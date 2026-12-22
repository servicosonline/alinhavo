"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { getOrigin } from "@/lib/origin";
import { passwordErrorLog, passwordErrorMessage, readCredentials } from "@/lib/password-auth";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/** Mensagens que o banco (accept_invite) pode devolver e que podemos mostrar como estão. */
const MENSAGENS_DO_BANCO = [
  "Convite inválido.",
  "Convite já usado.",
  "Convite expirado.",
  "Você já faz parte desta organização.",
];

const SEM_SUPABASE = "O Supabase ainda não foi configurado neste ambiente.";

type Client = Awaited<ReturnType<typeof createClient>>;

async function accept(supabase: Client, token: string): Promise<{ orgId: string } | { error: string }> {
  const { data, error } = await supabase.rpc("accept_invite", { p_token: token });
  if (error || !data) {
    const conhecida = MENSAGENS_DO_BANCO.find((m) => error?.message.includes(m));
    // Recusa do plano (o Grátis é para 1 pessoa): a mensagem do banco, em português.
    const plano = error?.code === "54000" ? error.message : null;
    return { error: conhecida ?? plano ?? "Não foi possível aceitar o convite." };
  }
  return { orgId: data.org_id };
}

export async function acceptInvite(token: string): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: SEM_SUPABASE };
  if (!isUuid(token)) return { error: "Convite inválido." };
  const user = await getCurrentUser();
  if (!user) redirect(`/convite/${token}`);

  const r = await accept(await createClient(), token);
  if ("error" in r) return { error: r.error };
  redirect(`/painel/${r.orgId}`);
}

/**
 * Cria a conta (ou entra) e já aceita o convite. O e-mail sai do convite, nunca do navegador; quem decide se
 * vale é o banco (accept_invite), com a conta que acabou de entrar.
 */
export async function joinWithInvite(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: SEM_SUPABASE };
  if (!isUuid(token)) return { error: "Convite inválido." };
  const supabase = await createClient();
  const { data: invites } = await supabase.rpc("public_invite", { p_token: token });
  const invite = invites?.[0];
  if (!invite) return { error: "Não conseguimos ler o convite. Tente de novo em instantes." };
  if (invite.state !== "aberto" || !invite.email) return { error: "Este convite não vale mais. Peça um novo a quem convidou você." };

  // O formulário que a pessoa viu, não o estado de agora: "criar" pede a senha duas vezes.
  const creating = formData.has("confirm");
  const creds = readCredentials(invite.email, formData.get("password"), creating ? (formData.get("confirm") ?? "") : undefined);
  if (!creds.ok) return { error: creds.error };

  if (creating) {
    const { data, error } = await supabase.auth.signUp({
      ...creds.value,
      options: { emailRedirectTo: `${await getOrigin()}/auth/callback?next=${encodeURIComponent(`/convite/${token}`)}` },
    });
    if (error) {
      console.error(passwordErrorLog("cadastro", error));
      if (error.code === "user_already_exists" || error.code === "email_exists") return { error: "Você já tem conta no Alinhavo. Atualize a página para entrar com a sua senha." };
      return { error: passwordErrorMessage(error) };
    }
    // Confirmação de e-mail ligada no Supabase: o link enviado volta para este convite.
    if (!data.session) return { ok: `Falta um passo: abra o link que enviamos para ${creds.value.email}. Ele traz você de volta a este convite.` };
  } else {
    const { error } = await supabase.auth.signInWithPassword(creds.value);
    if (error) {
      if (error.code !== "invalid_credentials") console.error(passwordErrorLog("entrar", error));
      return { error: error.code === "invalid_credentials" ? "Senha incorreta." : passwordErrorMessage(error) };
    }
  }

  const r = await accept(supabase, token);
  // Entrou, mas o convite foi recusado (ex.: limite do plano): a página, agora com a conta, mostra o motivo ao aceitar.
  redirect("orgId" in r ? `/painel/${r.orgId}` : `/convite/${token}`);
}

/** Sai desta conta, só neste navegador, e volta ao convite. */
export async function switchAccount(token: string): Promise<void> {
  if (getSupabaseConfig()) await (await createClient()).auth.signOut({ scope: "local" });
  redirect(isUuid(token) ? `/convite/${token}` : "/entrar");
}
