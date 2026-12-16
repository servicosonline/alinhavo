"use client";

import { FABRIC_ROLES, FABRIC_ROLE_PT, type PatternDocument } from "@alinhavo/geometry";
import { isNestFabricFilter, type MarkerLayout, type NestFabricFilter, type NestPlacement, type NestRotationMode } from "@alinhavo/nesting";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ui } from "@/components/ui";
import { saveMarker } from "@/app/painel/[orgId]/produtos/[productId]/encaixe/actions";
import {
  COMMON_FABRIC_WIDTHS_CM,
  COMMON_GRADE_CURVES,
  computeMarkerSavings,
  findUnpairedSymmetricPieces,
  gradeCurveFor,
  formatEfficiency,
  formatMeters,
  formatPerGarment,
  isRotationMode,
  layoutFromRun,
  readMarkerInput,
  ROTATION_MODES,
  type MarkerInput,
} from "@/lib/encaixe/marker";
import { createNestRunner, NestCancelled, type NestRunner } from "@/lib/encaixe/nest-runner";
import { enqueueNestJob } from "@/app/painel/[orgId]/encaixes/actions";
import { formatMoney } from "@/lib/money";
import { formatCm, parseCmToMm } from "@/lib/units";
import { MarkerView } from "./marker-view";

type Status =
  | { kind: "idle" }
  | { kind: "running"; done: number; total: number }
  | { kind: "done"; layout: MarkerLayout; input: MarkerInput; placements: NestPlacement[] }
  | { kind: "error"; message: string };

/**
 * Tela do Encaixe: demanda por tamanho e tecido, encaixe no Worker, risco
 * desenhado e salvar. Mudar qualquer campo descarta o risco calculado.
 */
export function EncaixeStudio({
  orgId,
  productId,
  version,
  doc,
  defaultWidthMm,
  fabricWidthMm = null,
  fabricPriceCents = null,
  canSave,
}: {
  orgId: string;
  productId: string;
  version: number;
  doc: PatternDocument;
  defaultWidthMm: number;
  fabricWidthMm?: number | null;
  fabricPriceCents?: number | null;
  canSave: boolean;
}) {
  const [demand, setDemand] = useState<Record<string, string>>(() => Object.fromEntries(doc.sizes.map((s) => [s, "1"])));
  // A curva que acabou de ser aplicada ("Curva 1-2-1: P 1 · M 2 · G 1"); some ao editar um tamanho à mão.
  const [appliedCurve, setAppliedCurve] = useState<string | null>(null);
  const gradeCurves = useMemo(() => COMMON_GRADE_CURVES.map((c) => ({ id: c.id, ...gradeCurveFor(c, doc.sizes) })), [doc.sizes]);
  const [width, setWidth] = useState(() => formatCm(defaultWidthMm));
  const [gap, setGap] = useState("0");
  const [rotationMode, setRotationMode] = useState<NestRotationMode>("two_way");
  const [fabricRole, setFabricRole] = useState<NestFabricFilter>("principal");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [saved, setSaved] = useState<{ error?: string; ok?: string; number?: number } | null>(null);
  const [saving, startSaving] = useTransition();
  const runnerRef = useRef<NestRunner | null>(null);
  const [queued, setQueued] = useState<{ error?: string; ok?: string } | null>(null);
  const [queuing, startQueuing] = useTransition();

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = { principal: 0, forro: 0, contraste: 0, entretela: 0, all: 0 };
    for (const p of doc.pieces) {
      const r = p.fabricRole ?? "principal";
      const q = p.cutPair ? 2 : 1;
      counts[r] = (counts[r] ?? 0) + q;
      counts.all = (counts.all ?? 0) + q;
    }
    return counts;
  }, [doc]);
  const hasMultipleFabrics = useMemo(
    () => doc.pieces.some((p) => p.fabricRole && p.fabricRole !== "principal"),
    [doc],
  );
  const piecesPerGarment = useMemo(
    () =>
      doc.pieces
        .filter((p) => fabricRole === "all" || (p.fabricRole ?? "principal") === fabricRole)
        .reduce((s, p) => s + (p.cutPair ? 2 : 1), 0),
    [doc, fabricRole],
  );
  const unpairedSymmetricNames = useMemo(() => findUnpairedSymmetricPieces(doc.pieces), [doc]);
  const typedWidthMm = parseCmToMm(width);
  const rollWidthWarning =
    fabricWidthMm != null && typedWidthMm != null && Math.abs(typedWidthMm - fabricWidthMm) > 5
      ? `Atenção (Poka-Yoke de Largura do Rolo): o tecido da ficha técnica tem ${formatCm(fabricWidthMm)} cm úteis, mas o risco está sendo configurado em ${width} cm. Confira a largura ourela a ourela no rolo real antes de enfestar.`
      : null;

  useEffect(() => {
    const runner = createNestRunner();
    runnerRef.current = runner;
    return () => runner.dispose();
  }, []);

  const changed = () => {
    setSaved(null);
    setQueued(null);
    if (status.kind !== "running") setStatus({ kind: "idle" });
  };

  const read = () => readMarkerInput(doc.sizes, { demand, width, gap, oneWay: rotationMode === "one_way", rotationMode, fabricRole }, piecesPerGarment);

  const run = async () => {
    const r = read();
    setSaved(null);
    setQueued(null);
    if ("error" in r) {
      setStatus({ kind: "error", message: r.error });
      return;
    }
    setStatus({ kind: "running", done: 0, total: 0 });
    try {
      const { pieces, result } = await runnerRef.current!.run({ doc, ...r.input }, (done, total) => setStatus({ kind: "running", done, total }));
      const out = layoutFromRun(pieces, result, r.input);
      setStatus("error" in out ? { kind: "error", message: out.error } : { kind: "done", layout: out.layout, input: r.input, placements: result.placements });
    } catch (err) {
      if (err instanceof NestCancelled) return;
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Erro no encaixe." });
    }
  };

  const cancel = () => {
    runnerRef.current?.cancel();
    setStatus({ kind: "idle" });
  };

  const enqueue = () => {
    const r = read();
    setSaved(null);
    if ("error" in r) {
      setQueued({ error: r.error });
      return;
    }
    startQueuing(async () => {
      setQueued(await enqueueNestJob(orgId, productId, r.input));
    });
  };

  const save = () => {
    if (status.kind !== "done") return;
    const { input, placements } = status;
    startSaving(async () => {
      setSaved(await saveMarker(orgId, productId, version, input, placements));
    });
  };

  const running = status.kind === "running";

  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="novo-encaixe" data-section="novo-encaixe">
      <h2 id="novo-encaixe" className={ui.h2}>
        Novo encaixe
      </h2>
      {unpairedSymmetricNames.length > 0 && (
        <p className="rounded border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro" role="alert" data-unpaired-pieces-warning>
          <strong>Atenção (Poka-Yoke de Sala de Corte):</strong> {unpairedSymmetricNames.join(", ")} está(ão) marcada(s) como 1x sem dobra e sem par espelhado (`cutPair`). Se for par esquerdo/direito, ative o corte em par no molde para não faltar metade das peças na mesa.
        </p>
      )}
      {rollWidthWarning && (
        <p className="rounded border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro" role="status" data-roll-width-warning>
          {rollWidthWarning}
        </p>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <fieldset className="space-y-2" disabled={running}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className={ui.label}>Peças por tamanho</legend>
            <div className="flex flex-wrap items-center gap-1.5" data-grade-presets>
              <span className="text-xs text-tinta-suave">Proporção comercial:</span>
              {gradeCurves.map((curve) => (
                <button
                  key={curve.id}
                  type="button"
                  className="rounded border border-tinta/20 bg-papel px-2 py-0.5 text-xs text-tinta hover:bg-tinta/5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-papel"
                  data-grade-preset={curve.id}
                  disabled={!curve.ok}
                  title={curve.ok ? curve.summary : curve.reason}
                  aria-describedby={curve.ok ? undefined : `curva-${curve.id}-motivo`}
                  onClick={() => {
                    if (!curve.ok) return;
                    setDemand(Object.fromEntries(doc.sizes.map((s) => [s, String(curve.demand[s] ?? 0)])));
                    setAppliedCurve(`${curve.label}: ${curve.summary}`);
                    changed();
                  }}
                >
                  {curve.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {doc.sizes.map((s) => (
              <label key={s} className="block w-20">
                <span className="text-xs text-tinta-suave">{s}</span>
                <input
                  name={`demanda-${s}`}
                  inputMode="numeric"
                  value={demand[s] ?? ""}
                  onChange={(e) => {
                    setDemand((d) => ({ ...d, [s]: e.target.value }));
                    setAppliedCurve(null);
                    changed();
                  }}
                  className={ui.input}
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-tinta-suave" role="status" data-grade-curve-applied>
            {appliedCurve}
          </p>
          {gradeCurves.map((curve) =>
            curve.ok ? null : (
              <p key={curve.id} id={`curva-${curve.id}-motivo`} className="text-xs text-tinta-suave" data-grade-curve-off={curve.id}>
                {curve.label} desligada: {curve.reason}
              </p>
            ),
          )}
        </fieldset>
        <fieldset className="grid gap-3 sm:grid-cols-3 sm:items-end" disabled={running}>
          <div className="space-y-1">
            <label className="block">
              <span className={ui.label}>Largura útil do tecido (cm)</span>
              <input
                name="largura"
                inputMode="decimal"
                value={width}
                onChange={(e) => {
                  setWidth(e.target.value);
                  changed();
                }}
                className={ui.input}
              />
            </label>
            <div className="flex flex-wrap gap-1" data-width-presets>
              {COMMON_FABRIC_WIDTHS_CM.map((w) => (
                <button
                  key={w.cm}
                  type="button"
                  className="rounded border border-tinta/15 bg-papel px-1.5 py-0.5 text-[11px] text-tinta-suave hover:bg-tinta/5 hover:text-tinta"
                  data-width-preset={w.cm}
                  onClick={() => {
                    setWidth(String(w.cm));
                    changed();
                  }}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className={ui.label}>Folga entre peças (cm)</span>
            <input
              name="folga"
              inputMode="decimal"
              value={gap}
              onChange={(e) => {
                setGap(e.target.value);
                changed();
              }}
              className={ui.input}
            />
          </label>
          <label className="block">
            <span className={ui.label}>Giro e sentido do fio</span>
            <select
              name="giro"
              value={rotationMode}
              onChange={(e) => {
                if (isRotationMode(e.target.value)) setRotationMode(e.target.value);
                changed();
              }}
              className={ui.input}
            >
              {ROTATION_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {hasMultipleFabrics && (
            <label className="block sm:col-span-3">
              <span className={ui.label}>Matéria-prima deste risco (separação por tecido)</span>
              <select
                name="materia_prima"
                value={fabricRole}
                onChange={(e) => {
                  if (isNestFabricFilter(e.target.value)) setFabricRole(e.target.value);
                  changed();
                }}
                className={ui.input}
                data-nest-fabric-role
              >
                {FABRIC_ROLES.map((r) => (
                  <option key={r} value={r} disabled={(roleCounts[r] ?? 0) === 0}>
                    {FABRIC_ROLE_PT[r]} ({roleCounts[r] ?? 0} peça(s)/tam.)
                  </option>
                ))}
                <option value="all">Todas as matérias-primas juntas ({roleCounts.all ?? 0} peça(s)/tam.)</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-2 pb-2 text-sm sm:col-span-3">
            <input
              type="checkbox"
              name="sentido"
              checked={rotationMode === "one_way"}
              onChange={(e) => {
                setRotationMode(e.target.checked ? "one_way" : "two_way");
                changed();
              }}
            />
            Tecido com sentido (não gira peças)
          </label>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={ui.buttonPrimary} disabled={running}>
            {running ? "Encaixando…" : "Encaixar"}
          </button>
          {running && (
            <button type="button" className={ui.buttonGhost} onClick={cancel}>
              Cancelar
            </button>
          )}
          {canSave && !running && (
            <button type="button" className={ui.buttonGhost} onClick={enqueue} disabled={queuing} data-enqueue>
              {queuing ? "Pondo na fila…" : "Pôr na fila"}
            </button>
          )}
          {running && status.total > 0 && (
            <span className="text-sm text-tinta-suave" role="status">
              {status.done} de {status.total} peças
            </span>
          )}
        </div>
      </form>

      {queued?.error && (
        <p className={ui.error} role="alert">
          {queued.error}
        </p>
      )}
      {queued?.ok && (
        <p className={ui.success} role="status" data-queued>
          {queued.ok}{" "}
          <Link href={`/painel/${orgId}/encaixes`} className="underline">
            Ver a fila
          </Link>
        </p>
      )}

      {status.kind === "error" && (
        <p className={ui.error} role="alert">
          {status.message}
        </p>
      )}

      {status.kind === "done" && (() => {
        const savings = computeMarkerSavings(status.layout, fabricPriceCents);
        return (
          <div className="space-y-3" data-result>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-tinta-suave">Comprimento</dt>
                <dd className="font-semibold" data-length>
                  {formatMeters(status.layout.lengthMm)}
                </dd>
              </div>
              <div>
                <dt className="text-tinta-suave">Aproveitamento</dt>
                <dd className="font-semibold" data-efficiency>
                  {formatEfficiency(status.layout.efficiency)}
                </dd>
              </div>
              <div>
                <dt className="text-tinta-suave">Por peça pronta</dt>
                <dd className="font-semibold">{formatPerGarment(status.layout.lengthMm, status.layout.demand)}</dd>
              </div>
              <div>
                <dt className="text-tinta-suave">Peças cortadas</dt>
                <dd className="font-semibold">{status.layout.placements.length}</dd>
              </div>
            </dl>
            <div className="rounded border border-tinta/15 bg-papel/60 px-3 py-2 text-xs text-tinta" data-marker-savings>
              <strong>Comparativo com mesa manual (80% de aproveitamento):</strong>{" "}
              {savings.savedMeters >= 0 ? (
                <span>
                  economia de <strong>{String(savings.savedMeters.toFixed(2)).replace(".", ",")} m</strong> neste risco
                  {savings.savedCents !== null && savings.savedPerGarmentCents !== null
                    ? ` (${formatMoney(savings.savedCents)} no enfesto · ${formatMoney(savings.savedPerGarmentCents)}/peça)`
                    : ""}
                </span>
              ) : (
                <span>
                  consumo <strong>{String(Math.abs(savings.savedMeters).toFixed(2)).replace(".", ",")} m</strong> acima da referência de 80%
                </span>
              )}
            </div>
            <MarkerView layout={status.layout} sizes={doc.sizes} />
            {canSave ? (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={ui.buttonPrimary} onClick={save} disabled={saving || saved?.ok !== undefined}>
                  {saving ? "Salvando…" : "Salvar encaixe"}
                </button>
                {saved?.error && (
                  <p className={`${ui.error} text-sm`} role="alert">
                    {saved.error}
                  </p>
                )}
                {saved?.ok && (
                  <p className={`${ui.success} text-sm`} role="status">
                    {saved.ok}{" "}
                    <Link href={`/painel/${orgId}/produtos/${productId}/encaixe?risco=${saved.number}`} className="underline">
                      Abrir
                    </Link>
                  </p>
                )}
              </div>
            ) : (
              <p className={ui.muted}>Você pode encaixar para conferir, mas só donos, admins e modelistas salvam.</p>
            )}
          </div>
        );
      })()}
    </section>
  );
}
