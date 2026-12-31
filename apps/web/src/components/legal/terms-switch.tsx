"use client";

import { usePathname } from "next/navigation";
import { openWithoutTerms } from "@/lib/terms-open";

/** O layout não sabe em que página está, e não refaz a conta ao navegar: quem escolhe é o endereço, aqui. */
export function TermsSwitch({ form, children }: { form: React.ReactNode; children: React.ReactNode }) {
  return openWithoutTerms(usePathname()) ? children : form;
}
