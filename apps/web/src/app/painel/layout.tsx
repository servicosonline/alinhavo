import { Suspense } from "react";
import { ErrorReporter } from "@/components/error-reporter";
import { NotificationBell } from "@/components/notification-bell";
import { TermsGate } from "@/components/legal/terms-gate";
import { MobileNav } from "@/components/mobile-nav/mobile-nav";
import { StandaloneGestures } from "@/components/mobile-nav/standalone-gestures";
import { HelpButton } from "@/components/support/help-button";
import { Container, Loading, PageShell } from "@/components/page-shell";
import { UserMenu } from "@/components/user-menu";
import { LEGAL_VERSION } from "@/content/legal-version";

export default function PainelLayout({ children }: LayoutProps<"/painel">) {
  return (
    <PageShell
      homeHref="/painel"
      aside={
        <Suspense fallback={null}>
          <HelpButton />
          <NotificationBell />
          <UserMenu />
        </Suspense>
      }
    >
      {/* Erros que escapam na tela vão para o superadmin (sem dado pessoal). */}
      <ErrorReporter />
      {/* Celular: abas no rodapé; no app instalado, voltar pela borda e puxar para atualizar. */}
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
      <Suspense fallback={null}>
        <StandaloneGestures />
      </Suspense>
      {/* Sem termos publicados, a página segue como sempre, sem esperar por nada. */}
      {LEGAL_VERSION ? (
        <Suspense
          fallback={
            <Container>
              <Loading />
            </Container>
          }
        >
          <TermsGate>{children}</TermsGate>
        </Suspense>
      ) : (
        children
      )}
    </PageShell>
  );
}
