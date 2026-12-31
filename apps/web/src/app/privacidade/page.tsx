import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/legal/legal-page";
import { PRIVACIDADE } from "@/content/legal-text";
import { LEGAL_VERSION } from "@/content/legal-version";

export const metadata: Metadata = { title: "Política de privacidade", description: "Quais dados a Sartelia usa, para quê e como pedir a exclusão." };

export default function Page() {
  if (!LEGAL_VERSION) notFound();
  return <LegalPage title="Política de privacidade" source={PRIVACIDADE} />;
}
