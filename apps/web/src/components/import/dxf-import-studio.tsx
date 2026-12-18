"use client";

import { flattenOutline, type PatternDocument, type Piece } from "@alinhavo/geometry";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { createPatternFromImport } from "@/app/painel/[orgId]/moldes/actions";
import { PatternEditor } from "@/components/editor/pattern-editor";
import type { SideProva } from "@/components/editor/prova-side";
import { ui } from "@/components/ui";
import { checkDxfFile, defaultPatternName, formatAreaM2, importedPieces, scaleWarnings } from "@/lib/import-dxf";
import { demoMeasurements } from "@/lib/prova/demo-measurements";
import { saveForProva } from "@/lib/prova/handoff";

type Mode = { kind: "panel"; orgId: string } | { kind: "demo" };
type Read = { doc: PatternDocument; fileName: string; warnings: string[] };
type Status = { kind: "idle" } | { kind: "reading" } | { kind: "error"; message: string } | { kind: "done"; read: Read };

const DEMO_PROVA: SideProva = { measurementsFor: demoMeasurements };

/** Miniatura da peça no tamanho base (SVG em mm, sem escala comum entre as peças). */
function PieceThumb({ piece }: { piece: Piece }) {
  const pts = flattenOutline(piece).polygon;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0 || 1, Math.max(...ys) - y0 || 1];
  const pad = Math.max(w, h) * 0.06;
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${h + 2 * pad}`} className="h-20 w-20 shrink-0" aria-hidden>
      <polygon
        points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="rgba(196, 72, 48, 0.12)"
        stroke="#c44830"
        strokeWidth={Math.max(w, h) / 80}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Importar um DXF-AAMA (Audaces, Lectra, outro CAD). O arquivo é lido no
 * navegador; a tela mostra as peças e os tamanhos achados para conferir. No
 * painel vira um molde novo (versão 1, origem importação); no /experimentar,
 * abre no editor de demonstração (nada é salvo).
 */
export function DxfImportStudio({ mode }: { mode: Mode }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const read = async (file: File) => {
    setMessage(null);
    const bad = checkDxfFile(file);
    if (bad) {
      setStatus({ kind: "error", message: bad });
      return;
    }
    setStatus({ kind: "reading" });
    try {
      const [{ importDxfAama }, text] = await Promise.all([import("@alinhavo/export/dxf-import"), file.text()]);
      const r = importDxfAama(text);
      if (!r.ok) {
        setStatus({ kind: "error", message: r.error });
        return;
      }
      setName(defaultPatternName(r.styleName, file.name));
      setStatus({ kind: "done", read: { doc: r.doc, fileName: file.name, warnings: r.warnings } });
    } catch {
      setStatus({ kind: "error", message: "Não foi possível ler o arquivo. Confira se é um DXF em texto (ASCII), não binário." });
    }
  };

  const reset = () => {
    setStatus({ kind: "idle" });
    setMessage(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const done = status.kind === "done" ? status.read : null;
  const rows = done ? importedPieces(done.doc) : [];
  const warnings = done ? [...done.warnings, ...scaleWarnings(rows)] : [];

  const save = () => {
    if (!done || mode.kind !== "panel") return;
    startSaving(async () => {
      const r = await createPatternFromImport(mode.orgId, name, done.doc);
      if (r?.error) setMessage(r.error);
    });
  };

  return (
    <div className="space-y-6">
      <section className={`${ui.card} space-y-3`} aria-labelledby="arquivo">
        <h2 id="arquivo" className={ui.h2}>
          1. Arquivo DXF
        </h2>
        <p className={ui.muted}>
          No seu CAD, exporte o modelo em DXF-AAMA (ou ASTM) em texto. Peças nas camadas 1 (corte) ou 14 (costura), fio na 7 e piques na 4. Vários
          tamanhos da mesma peça viram a gradação.
        </p>
        <label className="block">
          <span className={ui.label}>Arquivo .dxf</span>
          <input
            ref={fileRef}
            type="file"
            accept=".dxf,application/dxf,image/vnd.dxf"
            className="mt-1 block w-full text-sm"
            disabled={status.kind === "reading"}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void read(f);
            }}
            data-import-input
          />
        </label>
        {status.kind === "reading" && (
          <p className={ui.muted} role="status">
            Lendo o arquivo…
          </p>
        )}
        {status.kind === "error" && (
          <p className={ui.error} role="alert" data-import-error>
            {status.message}
          </p>
        )}
      </section>

      {done && (
        <section className={`${ui.card} space-y-4`} aria-labelledby="pecas" data-import-result>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="pecas" className={ui.h2}>
              2. Confira as peças
            </h2>
            <button type="button" className="text-sm text-tinta-suave underline" onClick={reset}>
              Escolher outro arquivo
            </button>
          </div>
          <p className="text-sm" data-import-summary>
            {done.fileName} · {rows.length} {rows.length === 1 ? "peça" : "peças"} · grade {done.doc.sizes.join(", ")} (base {done.doc.baseSize})
          </p>
          {warnings.map((w) => (
            <p key={w} className={`${ui.error} text-sm`}>
              {w}
            </p>
          ))}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {done.doc.pieces.map((p, i) => {
              const row = rows[i]!;
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-md border border-tinta/10 bg-white p-2" data-import-piece>
                  <PieceThumb piece={p} />
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{row.name}</p>
                    <p className="text-xs text-tinta-suave">
                      {formatAreaM2(row.areaMm2)} · {row.graded ? `graduada em ${row.graded} ${row.graded === 1 ? "tamanho" : "tamanhos"}` : "sem gradação"}
                      {row.notches ? ` · ${row.notches} ${row.notches === 1 ? "pique" : "piques"}` : ""}
                      {row.grain ? "" : " · sem fio"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-tinta-suave">
            Costuras, dobra, cortar par e posição na Prova não vêm no DXF: marque no editor depois de importar.
          </p>

          {mode.kind === "panel" ? (
            <div className="space-y-3">
              <label className="block max-w-md">
                <span className={ui.label}>Nome do molde</span>
                <input className={ui.input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-import-name />
              </label>
              {message && (
                <p className={ui.error} role="alert">
                  {message}
                </p>
              )}
              <button type="button" className={ui.buttonPrimary} disabled={saving || !name.trim()} onClick={save} data-create-pattern>
                {saving ? "Criando…" : "Criar molde"}
              </button>
            </div>
          ) : (
            <p className="text-sm">
              <Link href="/entrar" className="text-tinta-suave underline">
                Entrar para salvar como molde
              </Link>
            </p>
          )}
        </section>
      )}

      {done && mode.kind === "demo" && (
        <PatternEditor
          key={done.fileName}
          initialDocument={done.doc}
          title={name || "Molde importado"}
          subtitle="Importado de DXF"
          trail={<span>Demonstração › Importar DXF</span>}
          rail={[
            { icon: "moldes", label: "Molde", href: "/experimentar" },
            { icon: "prova", label: "Prova 3D", href: "/experimentar/prova" },
            { icon: "scan", label: "Scan", href: "/experimentar/scan" },
          ]}
          sideProva={DEMO_PROVA}
          onTryOn={(d) => {
            saveForProva(d);
            router.push("/experimentar/prova");
          }}
        />
      )}
    </div>
  );
}
