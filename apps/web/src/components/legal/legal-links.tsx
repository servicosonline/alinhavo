import Link from "next/link";
import { LEGAL_VERSION } from "@/content/legal-version";

/** Links do rodapé. Sem textos publicados, não mostra nada. */
export function LegalLinks({ className = "hover:text-tinta" }: { className?: string }) {
  if (!LEGAL_VERSION) return null;
  return (
    <>
      <Link href="/termos" className={className}>
        Termos de uso
      </Link>
      <Link href="/privacidade" className={className}>
        Privacidade
      </Link>
    </>
  );
}

/** Os dois links no meio de uma frase. Abrem em outra aba para não perder o que já foi digitado. */
export function LegalNames({ joiner = "e a" }: { joiner?: string }) {
  const cls = "underline underline-offset-2 hover:text-tinta";
  return (
    <>
      <a href="/termos" target="_blank" rel="noopener" className={cls}>
        Termos de Uso
      </a>{" "}
      {joiner}{" "}
      <a href="/privacidade" target="_blank" rel="noopener" className={cls}>
        Política de Privacidade
      </a>
    </>
  );
}

/** Aviso onde a conta nasce. O aceite mesmo é no primeiro acesso ao painel (terms-gate.tsx), igual em todo caminho. */
export function LegalNotice() {
  if (!LEGAL_VERSION) return null;
  return (
    <p className="text-center text-xs text-tinta-suave" data-aviso-legal>
      Antes de começar, leia os <LegalNames />. Pedimos o seu aceite no primeiro acesso.
    </p>
  );
}
