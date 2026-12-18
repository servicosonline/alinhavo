"use client";

import type { PdfPaper } from "@alinhavo/export/pdf";
import type { LabelInfo, PatternDocument } from "@alinhavo/geometry";
import { useState } from "react";
import { fileSlug } from "@/lib/file-slug";
import { ui } from "../ui";

type Format = "pdf" | "dxf";

/** Papéis do PDF. Os nomes ficam aqui para o menu não carregar o pdf-lib. */
const PAPERS: { id: PdfPaper; label: string; hint: string }[] = [
  { id: "a4", label: "Folhas A4", hint: "Para imprimir em casa e emendar." },
  { id: "a0", label: "Plotter: folha A0", hint: "84,1 × 118,9 cm, com as partes arrumadas na folha." },
  { id: "rolo-90", label: "Plotter: rolo de 90 cm", hint: "No comprimento que o molde pedir, até 5 m por página." },
  { id: "rolo-120", label: "Plotter: rolo de 120 cm", hint: "No comprimento que o molde pedir, até 5 m por página." },
  { id: "rolo-160", label: "Plotter: rolo de 160 cm", hint: "No comprimento que o molde pedir, até 5 m por página." },
];

function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ExportMenu({
  doc,
  title,
  labelInfo,
  disabledReason,
}: {
  doc: PatternDocument;
  title: string;
  /** Referência e tecido do produto, para a etiqueta de cada parte. */
  labelInfo?: LabelInfo;
  disabledReason: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format>("pdf");
  const [size, setSize] = useState<string>("");
  const [paper, setPaper] = useState<PdfPaper>("a4");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // "*" = todos: o ninho no PDF, uma peça por tamanho no DXF. Grade de um tamanho só não tem ninho.
  const several = doc.sizes.length > 1;
  const chosen = (size === "*" && several) || doc.sizes.includes(size) ? size : doc.baseSize;
  const all = chosen === "*";

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const slug = fileSlug(title);
      if (format === "pdf") {
        const { exportPdf } = await import("@alinhavo/export/pdf");
        const bytes = await exportPdf(doc, { title, size: all ? doc.baseSize : chosen, nest: all, paper, label: labelInfo });
        download(bytes as BlobPart, "application/pdf", `${slug}-${all ? "ninho" : fileSlug(chosen)}${paper === "a4" ? "" : `-${paper}`}.pdf`);
      } else {
        const { exportDxfAama } = await import("@alinhavo/export/dxf");
        const sizes = all ? doc.sizes : [chosen];
        const text = exportDxfAama(doc, { styleName: title, sizes, label: labelInfo });
        download(text, "application/dxf", `${slug}${all ? "" : `-${fileSlug(chosen)}`}.dxf`);
      }
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível exportar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        className={ui.buttonGhost}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        disabled={!!disabledReason}
        title={disabledReason ?? undefined}
      >
        Exportar
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Exportar molde"
          className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-lg border border-tinta/15 bg-white p-4 text-sm shadow-lg"
        >
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium">Formato</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="formato" checked={format === "pdf"} onChange={() => setFormat("pdf")} />
              <span>
                PDF em escala real
                <span className="block text-xs text-tinta-suave">Em folhas A4 ou para a plotter.</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="formato" checked={format === "dxf"} onChange={() => setFormat("dxf")} />
              <span>
                DXF-AAMA
                <span className="block text-xs text-tinta-suave">Para plotter, corte e outros CADs de moda.</span>
              </span>
            </label>
          </fieldset>
          {format === "pdf" && (
            <label className="block text-xs">
              <span className="font-medium">Papel</span>
              <select className={`${ui.input} text-sm`} value={paper} onChange={(e) => setPaper(e.target.value as PdfPaper)} data-papel>
                {PAPERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-tinta-suave">{PAPERS.find((p) => p.id === paper)?.hint}</span>
            </label>
          )}
          <label className="block text-xs">
            <span className="font-medium">Tamanho</span>
            <select className={`${ui.input} text-sm`} value={chosen} onChange={(e) => setSize(e.target.value)}>
              {several && (
                <option value="*">
                  {format === "pdf" ? "Ninho, todos sobrepostos" : "Todos"} ({doc.sizes.join(", ")})
                </option>
              )}
              {doc.sizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                  {s === doc.baseSize ? " (base)" : ""}
                </option>
              ))}
            </select>
          </label>
          {format === "pdf" && all && <p className="text-xs text-tinta-suave">Corte, piques e marcações, com um traço por tamanho e a legenda. Sem a linha de costura.</p>}
          {error && (
            <p className={ui.error} role="alert">
              {error}
            </p>
          )}
          <button type="button" className={`${ui.buttonPrimary} w-full`} onClick={run} disabled={busy}>
            {busy ? "Gerando…" : "Baixar arquivo"}
          </button>
        </div>
      )}
    </div>
  );
}
