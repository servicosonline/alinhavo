import type { Metadata } from "next";
import Link from "next/link";
import { StatusPage } from "@/components/status-page";
import { ui } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: { absolute: `Página não encontrada · ${BRAND}` } };

export default function NotFound() {
  return (
    <StatusPage
      code="Erro 404"
      character="gato"
      title="Essa parte não está no molde."
      actions={
        <>
          <Link href="/painel" className={ui.buttonPrimary}>
            Ir para o painel
          </Link>
          <Link href="/" className={ui.buttonSecondary}>
            Página inicial
          </Link>
        </>
      }
    >
      <p>O endereço não existe, mudou ou é de uma organização em que você não está.</p>
    </StatusPage>
  );
}
