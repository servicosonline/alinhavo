import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { signupHref } from "@/lib/signup-origin";

/** A moldura do blog: sem as animações da página inicial. */
export function BlogShell({ children }: { children: React.ReactNode }) {
  return (
    <PageShell
      aside={
        <>
          <Link href="/blog" className="rounded-lg px-2 py-1.5 text-sm text-tinta-suave hover:text-tinta">
            Blog
          </Link>
          <Link href={signupHref()} className={ui.buttonAccentSm}>
            Testar grátis
          </Link>
        </>
      }
    >
      {children}
    </PageShell>
  );
}
