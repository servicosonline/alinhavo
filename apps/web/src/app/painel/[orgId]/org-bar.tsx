import Link from "next/link";
import { ModuleNav } from "./module-nav";

export type PlanNotice = { tone: "info" | "alerta"; text: string; href: string; action: string };

/**
 * A barra da organização (nome e módulos) e, embaixo dela, a faixa do plano (teste, pagamento). A faixa tem
 * linha própria: ao lado dos módulos, um aviso comprido cobria o menu e espremia o nome da organização.
 */
export function OrgBarView({ orgId, name, notice, seeValues }: { orgId: string; name: string; notice: PlanNotice | null; seeValues: boolean }) {
  return (
    <>
      <div className="border-b border-tinta/10 bg-papel">
        <div className="flex w-full flex-col gap-x-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-2 pt-3 sm:max-w-[16rem] sm:shrink-0 sm:pt-0">
            <span className="truncate font-display text-lg font-semibold" title={name} data-org-name>
              {name}
            </span>
            <Link
              href="/painel"
              className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] tracking-wide text-tinta-suave uppercase hover:bg-papel-escuro hover:text-tinta"
            >
              Trocar
            </Link>
          </div>
          <ModuleNav orgId={orgId} seeValues={seeValues} />
        </div>
      </div>
      {notice && (
        <div className={`border-b bg-papel ${notice.tone === "alerta" ? "border-linha/20" : "border-tinta/10"}`} data-trial>
          <p className={`flex flex-wrap items-center gap-x-3 px-4 py-2 text-sm text-tinta sm:px-6 lg:px-10 ${notice.tone === "alerta" ? "bg-linha/10" : "bg-papel-escuro/60"}`}>
            <span>{notice.text}</span>
            <Link href={notice.href} className="font-medium underline underline-offset-4 hover:text-linha-escura">
              {notice.action}
            </Link>
          </p>
        </div>
      )}
    </>
  );
}
