import Link from "next/link";
import { Container } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { LEGAL_VERSION } from "@/content/legal-version";
import { getCurrentUser } from "@/lib/auth";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { TermsForm } from "./terms-form";
import { TermsSwitch } from "./terms-switch";

/**
 * O aceite dos termos, pedido no painel no lugar do conteúdo: um ponto só para conta nova por senha, Google, link ou
 * convite, e para quem já tinha conta. Conta, assinatura e suporte abrem sem ele (lib/terms-open.ts). Não é trava de segurança (essa é a RLS). Se a leitura falhar, deixa passar:
 * um erro do banco não pode trancar a confecção para fora.
 */
export async function TermsGate({ children }: { children: React.ReactNode }) {
  if (!LEGAL_VERSION || !getSupabaseConfig()) return children;
  const user = await getCurrentUser();
  if (!user) return children;
  const supabase = await createClient();
  const { data, error } = await supabase.from("legal_acceptances").select("version").eq("user_id", user.id);
  if (error) {
    console.error("[termos] aceite não lido:", error.code);
    return children;
  }
  if (data.some((a) => a.version === LEGAL_VERSION)) return children;
  const before = data.length > 0;
  const form = (
    <Container size="form" className="lg:py-16">
      <h1 className={ui.h1}>{before ? "Os termos mudaram" : "Antes de continuar"}</h1>
      <p className={`mt-3 ${ui.muted}`}>
        {before ? "Publicamos uma versão nova. Leia e aceite para continuar usando a Sartelia. Seus moldes e dados continuam guardados." : "Leia e aceite as regras de uso da Sartelia."}
      </p>
      <div className={`mt-6 ${ui.card}`}>
        <TermsForm version={LEGAL_VERSION} email={user.email} />
      </div>
      <p className="mt-4 text-center text-xs text-tinta-suave">
        Prefere não aceitar? Você ainda pode ver{" "}
        <Link href="/painel/conta" className="underline hover:text-tinta">
          a sua conta e a assinatura
        </Link>{" "}
        ou{" "}
        <Link href="/painel/suporte" className="underline hover:text-tinta">
          falar com o suporte
        </Link>
        .
      </p>
    </Container>
  );
  return <TermsSwitch form={form}>{children}</TermsSwitch>;
}
