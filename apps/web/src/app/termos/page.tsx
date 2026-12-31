import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/legal/legal-page";
import { TERMOS } from "@/content/legal-text";
import { LEGAL_VERSION } from "@/content/legal-version";

export const metadata: Metadata = { title: "Termos de uso", description: "As regras de uso da Sartelia." };

export default function Page() {
  if (!LEGAL_VERSION) notFound();
  return <LegalPage title="Termos de uso" source={TERMOS} />;
}
