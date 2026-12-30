import type { Metadata } from "next";
import { canonical } from "@/lib/canonical";
import { DemoHeader } from "@/components/demo-header";
import { DxfImportStudio } from "@/components/import/dxf-import-studio";
import { PageHeader } from "@/components/page-shell";
import { TrialNudge } from "@/components/trial-nudge";

export const metadata: Metadata = {
  ...canonical("/experimentar/importar"),
  title: "Experimente importar DXF",
  description: "Abra um molde em DXF-AAMA do seu CAD no editor da Sartelia. O arquivo é lido no navegador; nada é salvo.",
};

export default function ExperimentarImportarPage() {
  return (
    <div className="flex flex-1 flex-col bg-papel">
      <DemoHeader current="importar" />
      <main className="papel-milimetrado flex-1">
        <div className="w-full space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
          <PageHeader
            eyebrow="Do seu CAD para a Sartelia"
            title="Importar DXF"
            description="Escolha um molde em DXF-AAMA exportado do Audaces, do Lectra ou de outro CAD e abra no editor, com a Prova 3D ao lado. O arquivo é lido no seu navegador e nada é salvo."
          />
          <DxfImportStudio mode={{ kind: "demo" }} />
          <TrialNudge text="Na conta, o DXF importado vira molde salvo, com versões, Prova 3D e encaixe. Teste 15 dias sem cartão." />
        </div>
      </main>
    </div>
  );
}
