import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Pique } from "@/components/icons";
import { Container, Loading, NotConfigured, PageShell } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { TRIAL_DAYS } from "@/lib/plans";
import { googleLoginOn } from "@/lib/google-login";
import { safeNext } from "@/lib/safe-next";
import { homeFor, readOrigin, signupPitch, type SignupPitch } from "@/lib/signup-origin";
import { siteUrl } from "@/lib/site-url";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { AuthPanel } from "./auth-panel";

type Props = Pick<PageProps<"/entrar">, "searchParams">;

export async function generateMetadata({ searchParams }: PageProps<"/entrar">): Promise<Metadata> {
  return { title: (await searchParams).modo === "criar" ? "Criar conta" : "Entrar" };
}

const ERROS: Record<string, string> = {
  link: "Esse link de acesso não vale mais. Entre com a senha ou peça um novo link.",
  google: "Não conseguimos entrar com o Google. Tente de novo ou use o seu e-mail.",
};

/*
 * O canônico vai como <link> na parte fixa da página: o título depende do endereço, então os metadados chegam
 * depois do </head>, onde o Google ignora o canônico. O React leva esta marca para o <head>.
 */
const CANONICO = process.env.NEXT_PUBLIC_SITE_URL ? `${siteUrl}/entrar` : null;

export default function EntrarPage({ searchParams }: PageProps<"/entrar">) {
  return (
    <PageShell>
      {CANONICO && <link rel="canonical" href={CANONICO} />}
      <Container size="medium" className="grid items-center gap-12 lg:grid-cols-[1fr_26rem] lg:gap-16 lg:py-16">
        <div className="order-last lg:order-none">
          {/* Enquanto o endereço não chega, o texto de sempre segura o lugar sem aparecer: nada pisca nem pula. */}
          <Suspense
            fallback={
              <div className="invisible" aria-hidden="true">
                <Apresentacao pitch={signupPitch(null, TRIAL_DAYS)} />
              </div>
            }
          >
            <ApresentacaoDaOrigem searchParams={searchParams} />
          </Suspense>
        </div>
        <div>
          {getSupabaseConfig() ? (
            <Suspense fallback={<Loading label="Abrindo…" />}>
              <Formulario searchParams={searchParams} />
            </Suspense>
          ) : (
            <>
              <h1 className={ui.h1}>Entrar</h1>
              <div className={`mt-6 ${ui.card}`}>
                <NotConfigured />
              </div>
            </>
          )}
        </div>
      </Container>
    </PageShell>
  );
}

function Apresentacao({ pitch }: { pitch: SignupPitch }) {
  return (
    <>
      <p className="font-mono text-[12px] tracking-[0.14em] text-linha uppercase">{pitch.eyebrow}</p>
      <p className="mt-4 font-display text-5xl leading-[0.98] font-semibold tracking-[-0.03em] sm:text-6xl">
        {pitch.title[0]}
        <br />
        {pitch.title[1]}
      </p>
      <span className="alinhavo mt-6 w-36" aria-hidden="true" />
      <ul className="mt-7 space-y-3 text-[15px]">
        {pitch.points.map((p) => (
          <li key={typeof p === "string" ? p : p.area} className="flex items-center gap-3">
            <Pique />
            {typeof p === "string" ? (
              p
            ) : (
              <span>
                <strong className="font-semibold">{p.area}:</strong> {p.text}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-tinta-suave">
        Quer ver antes?{" "}
        <Link href={pitch.demo.href} className={ui.link}>
          {pitch.demo.label}
        </Link>
      </p>
    </>
  );
}

async function ApresentacaoDaOrigem({ searchParams }: Props) {
  return <Apresentacao pitch={signupPitch(readOrigin((await searchParams).de), TRIAL_DAYS)} />;
}

async function Formulario({ searchParams }: Props) {
  const params = await searchParams;
  return (
    <AuthPanel
      next={safeNext(params.next, homeFor(readOrigin(params.de)))}
      initialMode={params.modo === "criar" ? "criar" : "entrar"}
      trialDays={TRIAL_DAYS}
      google={googleLoginOn()}
      error={typeof params.erro === "string" ? ERROS[params.erro] : undefined}
    />
  );
}
