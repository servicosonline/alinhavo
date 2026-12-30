import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { canonical } from "@/lib/canonical";
import { DemoHeader } from "@/components/demo-header";
import { Loading, Trail } from "@/components/page-shell";
import { TrialNudge } from "@/components/trial-nudge";
import { TRIAL_DAYS } from "@/lib/plans";
import { readShowcase } from "@/lib/prova/showcase";
import { readOrigin } from "@/lib/signup-origin";
import { ProvaDemo } from "./prova-demo";

export const metadata: Metadata = {
  ...canonical("/experimentar/prova"),
  title: "Prova 3D",
  description: "Veja o molde costurado e vestido num manequim, simulado no seu navegador. Nada é salvo.",
};

type Props = Pick<PageProps<"/experimentar/prova">, "searchParams">;

export default function ProvaPage({ searchParams }: PageProps<"/experimentar/prova">) {
  return (
    <div className="flex flex-1 flex-col bg-papel">
      <Suspense fallback={<DemoHeader current="prova" />}>
        <Cabecalho searchParams={searchParams} />
      </Suspense>
      <main className="w-full flex-1 px-4 py-5 sm:px-6 lg:px-10">
        <Suspense fallback={<Loading label="Abrindo a Prova…" />}>
          <Prova searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Cabecalho({ searchParams }: Props) {
  return <DemoHeader current="prova" origin={readOrigin((await searchParams).de)} />;
}

/** `?peca=&corpo=&tecido=` abre a Prova já montada (`lib/prova/showcase.ts`); `?de=` leva a origem até o cadastro. */
async function Prova({ searchParams }: Props) {
  const params = await searchParams;
  const showcase = readShowcase(params);
  const origin = readOrigin(params.de);
  const stylist = origin === "estilistas";
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Trail items={stylist ? [{ label: "Para estilistas", href: "/estilistas" }, { label: "Prova 3D" }] : [{ label: "Molde", href: "/experimentar" }, { label: "Prova 3D" }]} />
          <h1 className="font-display text-2xl font-semibold tracking-tight">Prova 3D</h1>
        </div>
        {!stylist && (
          <Link href="/experimentar" className="text-sm text-tinta-suave hover:text-tinta">
            Voltar ao editor
          </Link>
        )}
      </div>
      <TrialNudge
        origin={origin}
        text={
          stylist
            ? `Crie a conta e teste ${TRIAL_DAYS} dias com a sua coleção, as cores e o diário de provas, sem cartão.`
            : `Crie a conta e teste ${TRIAL_DAYS} dias com os seus moldes e a sua tabela de medidas, sem cartão.`
        }
      />
      {/* A chave recomeça a Prova quando o endereço muda de peça na mesma página (o "Prova 3D" da barra). */}
      <ProvaDemo key={showcase ? `${showcase.piece}|${showcase.bodyKind}|${showcase.fabric}` : "editor"} showcase={showcase} />
    </>
  );
}
