"use client";

import { RecordedVideo } from "@/components/prova/recorded-video";
import { useActionState, useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import {
  fittingDiary,
  FITTING_CRITERIA,
  FITTING_MAX_PHOTOS,
  FITTING_MAX_ROUNDS,
  FITTING_PHOTO_MAX_BYTES,
  FITTING_RESULT_LABEL,
} from "@/lib/fittings";
import { formatDay } from "@/lib/collection";
import { formatDate } from "@/lib/prova/approval";
import { getBrowserClient } from "@/lib/supabase/client";
import { OVERRIDE_REASON_MAX, OVERRIDE_REASON_MIN } from "@/lib/override-reason";
import { deviationText, readSealOverride, type SealCheck } from "@/lib/seal-check";
import type { FittingResult, ProcessOverrideRow, ProductFittingRow, ProductSealRow, ProductVirtualFittingRow } from "@/lib/supabase/database.types";
import { readVirtualSetup, virtualSetupText } from "@/lib/prova/virtual-fitting";
import Link from "next/link";
import { deleteVirtualFitting, registerFitting, sealProduct, unsealProduct } from "../provas-actions";
import { GenerateTechPack } from "./tech-pack-parts";

type PhotoUrls = { photoUrls: { path: string; url: string | null }[] };
type FittingWithUrls = ProductFittingRow & PhotoUrls;
type VirtualWithUrls = ProductVirtualFittingRow & PhotoUrls & { videoUrl?: string | null };

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_SIDE = 1280;

async function compressPhoto(file: File): Promise<{ blob: Blob; ext: "webp" | "jpg" }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = () => rej(new Error("imagem"));
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const toBlob = (t: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, t, q));
    for (const q of [0.84, 0.72, 0.58]) {
      const webp = await toBlob("image/webp", q);
      if (webp && webp.type === "image/webp" && webp.size <= FITTING_PHOTO_MAX_BYTES) return { blob: webp, ext: "webp" };
      const jpg = await toBlob("image/jpeg", q);
      if (jpg && jpg.size <= FITTING_PHOTO_MAX_BYTES) return { blob: jpg, ext: "jpg" };
    }
    throw new Error("grande");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error)
    return (
      <p className={`${ui.error} text-sm`} role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className={`${ui.success} text-sm`} role="status">
        {state.ok}
      </p>
    );
  return null;
}

/** O que o lacre vai conferir e gerar (Fase 13.3), calculado na página. */
export type SealInfo = {
  check: SealCheck;
  /** Se o lacre gera ficha, o que falta para ela sair definitiva (texto pronto) e se falta a grade, que trava com o lacre. */
  outcome: { hasPattern: boolean; missing: string | null; gradeMissing: boolean };
  overrides: ProcessOverrideRow[];
};

function SealSection({
  orgId,
  productId,
  sealedAt,
  lastResult,
  seals,
  names,
  canEdit,
  patternChangedAfterSeal,
  check,
  outcome,
  overrides,
}: {
  orgId: string;
  productId: string;
  sealedAt: string | null;
  lastResult: FittingResult | null;
  seals: ProductSealRow[];
  names: Record<string, string>;
  canEdit: boolean;
  patternChangedAfterSeal: boolean;
} & SealInfo) {
  const [sealState, sealAction, sealPending] = useActionState(sealProduct.bind(null, orgId, productId), undefined);
  const [unsealState, unsealAction, unsealPending] = useActionState(unsealProduct.bind(null, orgId, productId), undefined);

  const lastSeal = seals.filter((s) => s.action === "lacre").at(-1);
  // O lacre vale, mas a ficha dele não saiu (Fase 13.3).
  const packMissing = Boolean(sealedAt && lastSeal && !lastSeal.tech_pack_id);
  const reasons = new Map(overrides.map((o) => ({ o, ...readSealOverride(o.details) })).map((x) => [x.revision, x]));

  return (
    <section className={`${ui.card} space-y-3`} aria-labelledby="lacre-piloto" data-section="lacre">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="lacre-piloto" className={ui.h2}>
          Lacre da peça-piloto
        </h2>
        {sealedAt && (
          <span className={ui.tag} data-sealed="true">
            Lacrada em {formatDate(sealedAt)}
          </span>
        )}
      </div>
      <p className="text-xs text-tinta-suave">
        Com a última prova aprovada, lacre a piloto para congelar a ficha (medidas, molde, tecido, descrição técnica, aviamentos e custos).
        Para mudar qualquer item depois, destrave informando o motivo.
      </p>
      {patternChangedAfterSeal && (
        <p className={`${ui.error} text-xs`} role="status" data-seal-pattern-warning>
          {packMissing
            ? "O molde ganhou uma versão nova depois do lacre, e este lacre ficou sem a ficha. Destrave e lacre de novo para gerar a ficha da versão nova."
            : "O molde ganhou uma versão nova depois do lacre. A ficha lacrada continua valendo; se quiser atualizar a ficha para a versão nova, destrave e lacre de novo."}
        </p>
      )}
      {sealedAt && sealState?.ok && (
        <p className={`${ui.success} text-sm`} role="status">
          {sealState.ok}
        </p>
      )}
      {packMissing && !patternChangedAfterSeal && (outcome.hasPattern || sealState?.error) && (
        <div className="space-y-2" data-seal-pack-missing>
          <p className={`${ui.error} text-sm`} role="alert">
            Piloto lacrada, mas a ficha não saiu. {sealState?.error ?? "Gere de novo: ela entra neste lacre."}
          </p>
          {canEdit && <GenerateTechPack orgId={orgId} productId={productId} disabledReason={null} />}
        </div>
      )}
      {canEdit &&
        (sealedAt ? (
          <ActionForm action={unsealAction} state={unsealState} pending={unsealPending} className="space-y-2" data-form="destravar">
            <label className="block">
              <span className={ui.label}>Motivo do destrave</span>
              <input
                name="reason"
                required
                minLength={3}
                maxLength={500}
                placeholder="Ex.: Troca de zíper por falta no fornecedor"
                className={ui.input}
              />
            </label>
            <SubmitButton variant="ghost" pendingText="Destravando…">
              Destravar piloto
            </SubmitButton>
            <Feedback state={unsealState} />
          </ActionForm>
        ) : lastResult === "aprovada" ? (
          <ActionForm action={sealAction} state={sealState} pending={sealPending} className="space-y-2" data-form="lacrar">
            {check.out.length > 0 && (
              <div className="space-y-2" data-seal-out>
                <p className={`${ui.error} text-sm`}>Medidas da piloto fora da tolerância:</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm">
                  {check.out.map((d) => (
                    <li key={d.key}>{deviationText(d)}</li>
                  ))}
                </ul>
                <label className="block">
                  <span className={ui.label}>Motivo para lacrar mesmo assim</span>
                  <textarea
                    name="reason"
                    required
                    minLength={OVERRIDE_REASON_MIN}
                    maxLength={OVERRIDE_REASON_MAX}
                    rows={2}
                    placeholder="Ex.: folga a mais no quadril combinada com a cliente"
                    className={ui.input}
                  />
                </label>
                <p className="text-xs text-tinta-suave">O motivo fica no histórico do lacre, com o seu nome e a data.</p>
              </div>
            )}
            {!check.measured && (
              <p className="text-xs text-tinta-suave" data-seal-unmeasured>
                Sem medidas da piloto em Materiais, o lacre não confere a tolerância.
              </p>
            )}
            {check.notCompared.length > 0 && (
              <p className="text-xs text-tinta-suave" data-seal-not-compared>
                Sem comparação com o molde: {check.notCompared.join(", ")}. Confira o tamanho da piloto e o encolhimento do tecido em Materiais.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton pendingText="Lacrando…">Lacrar piloto</SubmitButton>
              <p className="min-w-0 flex-1 basis-64 text-xs text-tinta-suave" data-seal-outcome={outcome.hasPattern ? (outcome.missing ? "piloto" : "definitiva") : "sem-ficha"}>
                {!outcome.hasPattern
                  ? "Sem molde com versão salva, o lacre sai sem a ficha técnica. O molde trava com o lacre: ligue antes, se for usar."
                  : outcome.missing
                    ? `A ficha vai sair como Piloto. ${outcome.missing}`
                    : "A ficha vai sair como Definitiva."}
                {outcome.hasPattern && outcome.gradeMissing && " A grade trava com o lacre: preencha antes, na aba Produção."}
              </p>
            </div>
            {!sealState?.ok && <Feedback state={sealState} />}
          </ActionForm>
        ) : (
          <p className="text-sm text-tinta-suave" data-seal-blocked>
            Registre uma prova com resultado <strong>Aprovada</strong> para liberar o lacre da piloto.
          </p>
        ))}
      {seals.length > 0 && (
        <div className="space-y-1 pt-2">
          <p className={ui.eyebrow}>Histórico do lacre</p>
          <ul className="divide-y divide-tinta/10 text-xs" data-seals>
            {seals.map((s) => {
              const override = s.action === "lacre" ? reasons.get(s.revision) : undefined;
              return (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
                <span>
                  <strong>Revisão {s.revision}</strong> · {s.action === "lacre" ? "Piloto lacrada" : "Piloto destravada"}
                  {s.reason ? ` — ${s.reason}` : ""}
                </span>
                <span className="text-tinta-suave">
                  {(s.created_by && names[s.created_by]) || "Equipe"} · {formatDate(s.created_at)}
                </span>
                {override && (
                  <span className="w-full text-tinta-suave" data-seal-override={s.revision}>
                    Fora da tolerância: {override.measures.join("; ")}. Motivo: {override.o.reason}
                  </span>
                )}
              </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
function PhysicalEntry({ f, names }: { f: FittingWithUrls; names: Record<string, string> }) {
  return (
    <li className="rounded-md border border-tinta/10 bg-papel/40 p-3 space-y-2" data-fitting={f.number}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          <strong>{f.number}ª prova</strong>
          {f.size ? ` · tamanho ${f.size}` : ""} · <span className={ui.tag}>{FITTING_RESULT_LABEL[f.result]}</span>
        </span>
        <span className="text-xs text-tinta-suave">
          {(f.fitted_by && names[f.fitted_by]) || "Equipe"} · {formatDay(f.fitted_on)}
        </span>
      </div>
      <dl className="grid gap-2 text-xs sm:grid-cols-2">
        {FITTING_CRITERIA.map((c) => {
          const val = f[c.column];
          return val ? (
            <div key={c.key}>
              <dt className="font-medium text-tinta">{c.label}</dt>
              <dd className="text-tinta-suave">{val}</dd>
            </div>
          ) : null;
        })}
      </dl>
      {f.note && <p className="text-xs text-tinta">{f.note}</p>}
      {f.photoUrls.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {f.photoUrls.map((p) =>
            p.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- URL assinada privada do Storage
              <img key={p.path} src={p.url} alt={`Foto da ${f.number}ª prova`} className="h-20 w-20 rounded border border-tinta/15 object-cover" />
            ) : null,
          )}
        </div>
      )}
    </li>
  );
}

/** Apagar uma prova virtual (Fase 10.5): confirma, apaga as capturas e a rodada. Só para quem edita produtos. */
function DeleteVirtualButton({ orgId, productId, f }: { orgId: string; productId: string; f: VirtualWithUrls }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onDelete() {
    if (!window.confirm(`Apagar a prova virtual ${f.number}? As capturas${f.video_path ? ", o vídeo" : ""} e as notas somem e não dá para desfazer. As provas físicas e o lacre não mudam.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteVirtualFitting(orgId, productId, f.id);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <>
      <button type="button" onClick={onDelete} disabled={pending} className={`${ui.buttonGhost} text-xs`} data-delete-virtual={f.number}>
        {pending ? "Apagando…" : "Apagar"}
      </button>
      {error && (
        <p className={`${ui.error} w-full text-xs`} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function VirtualEntry({
  f,
  names,
  orgId,
  productId,
  canEdit,
}: {
  f: VirtualWithUrls;
  names: Record<string, string>;
  orgId: string;
  productId: string;
  canEdit: boolean;
}) {
  return (
    <li className="space-y-2 rounded-md border border-dashed border-linha/40 bg-papel/20 p-3" data-fitting-virtual={f.number}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          <strong>Prova virtual {f.number}</strong> · <span className={ui.tag}>Virtual (3D)</span>
        </span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-tinta-suave">
          {(f.fitted_by && names[f.fitted_by]) || "Equipe"} · {formatDate(f.created_at)}
          {canEdit && <DeleteVirtualButton orgId={orgId} productId={productId} f={f} />}
        </span>
      </div>
      <p className="text-xs text-tinta-suave" data-fitting-virtual-setup>
        {virtualSetupText(readVirtualSetup(f.setup), f.size, f.pattern_version)}
      </p>
      <dl className="grid gap-2 text-xs sm:grid-cols-2">
        {FITTING_CRITERIA.map((c) => {
          const val = f[c.column];
          return val ? (
            <div key={c.key}>
              <dt className="font-medium text-tinta">{c.label}</dt>
              <dd className="text-tinta-suave">{val}</dd>
            </div>
          ) : null;
        })}
      </dl>
      {f.note && <p className="text-xs text-tinta">{f.note}</p>}
      {f.photoUrls.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {f.photoUrls.map((p) =>
            p.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- URL assinada privada do Storage
              <img key={p.path} src={p.url} alt={`Captura da prova virtual ${f.number}`} className="h-28 w-21 rounded border border-tinta/15 bg-white object-contain" />
            ) : null,
          )}
        </div>
      )}
      {f.videoUrl && (
        <RecordedVideo
          src={f.videoUrl}
          poster={f.photoUrls.find((p) => p.url)?.url ?? undefined}
          preload="none"
          label={`Vídeo 360° da prova virtual ${f.number}`}
          className="h-56 w-42 rounded border border-tinta/15 bg-white object-contain"
          dataAttr="data-fitting-virtual-video"
        />
      )}
    </li>
  );
}

export function FittingsView({
  orgId,
  productId,
  sealedAt,
  fittings,
  virtualFittings = [],
  patternHref = null,
  seals,
  names,
  sizes,
  canEdit,
  patternChangedAfterSeal,
  check,
  outcome,
  overrides,
}: {
  orgId: string;
  productId: string;
  sealedAt: string | null;
  fittings: FittingWithUrls[];
  /** Provas virtuais (Fase 10.3): no diário, fora do limite de 3 e do lacre. */
  virtualFittings?: VirtualWithUrls[];
  /** Prova 3D do molde ligado ao produto (para registrar uma prova virtual). */
  patternHref?: string | null;
  seals: ProductSealRow[];
  names: Record<string, string>;
  sizes: string[];
  canEdit: boolean;
  patternChangedAfterSeal: boolean;
} & SealInfo) {
  const nextRound = fittings.length + 1;
  const lastResult = fittings[fittings.length - 1]?.result ?? null;
  const [state, action, pending] = useActionState(registerFitting.bind(null, orgId, productId), undefined);
  const [photosByRound, setPhotosByRound] = useState<Record<number, { path: string; preview: string }[]>>({});
  const photos = photosByRound[nextRound] ?? [];
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function pickPhoto(file: File | undefined) {
    setPhotoError(null);
    if (!file) return;
    if (!ACCEPT.split(",").includes(file.type)) return setPhotoError("Use uma foto JPG, PNG ou WebP.");
    if (photos.length >= FITTING_MAX_PHOTOS) return setPhotoError(`Até ${FITTING_MAX_PHOTOS} fotos por prova.`);
    const supabase = getBrowserClient();
    if (!supabase) return setPhotoError("O Supabase ainda não foi configurado neste ambiente.");
    setUploading(true);
    try {
      const { blob, ext } = await compressPhoto(file);
      const path = `${orgId}/${productId}/${nextRound}/${crypto.randomUUID().replace(/-/g, "")}.${ext}`;
      const up = await supabase.storage.from("provas").upload(path, blob, { contentType: blob.type, upsert: false });
      if (up.error) throw new Error("envio");
      setPhotosByRound((cur) => ({ ...cur, [nextRound]: [...(cur[nextRound] ?? []), { path, preview: URL.createObjectURL(blob) }] }));
    } catch {
      setPhotoError("Não conseguimos enviar a foto. Tente outra imagem.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-6" data-tab-provas>
      <SealSection
        orgId={orgId}
        productId={productId}
        sealedAt={sealedAt}
        lastResult={lastResult}
        seals={seals}
        names={names}
        canEdit={canEdit}
        patternChangedAfterSeal={patternChangedAfterSeal}
        check={check}
        outcome={outcome}
        overrides={overrides}
      />

      <section className={`${ui.card} space-y-4`} aria-labelledby="diario-provas" data-section="provas">
        <div>
          <h2 id="diario-provas" className={ui.h2}>
            Diário de provas de caimento ({fittings.length} de {FITTING_MAX_ROUNDS})
          </h2>
          <p className="text-xs text-tinta-suave">
            Até 3 rodadas de prova no corpo antes de aprovar ou descartar a piloto, com os 6 critérios de caimento da estilista. As provas
            virtuais, registradas na Prova 3D, ficam no diário mas não contam nesse limite nem servem para lacrar
            {patternHref ? (
              <>
                {" "}
                (<Link href={patternHref} className={ui.link}>
                  abrir a Prova 3D
                </Link>
                )
              </>
            ) : null}
            .
          </p>
        </div>

        {fittings.length === 0 && virtualFittings.length === 0 ? (
          <p className={ui.muted}>Nenhuma prova registrada ainda.</p>
        ) : (
          <ol className="space-y-3" data-fittings>
            {fittingDiary(fittings, virtualFittings).map((entry) =>
              entry.kind === "virtual" ? (
                <VirtualEntry key={entry.f.id} f={entry.f} names={names} orgId={orgId} productId={productId} canEdit={canEdit} />
              ) : (
                <PhysicalEntry key={entry.f.id} f={entry.f} names={names} />
              ),
            )}
          </ol>
        )}

        {canEdit &&
          (nextRound > FITTING_MAX_ROUNDS ? (
            <p className={`${ui.error} text-xs`} data-fittings-limit>
              Limite de 3 provas atingido. Se a 3ª prova ainda não aprovou o caimento, a recomendação é descartar ou repensar o modelo.
            </p>
          ) : (
            <ActionForm key={`prova-${nextRound}`} action={action} state={state} pending={pending} className="space-y-3 pt-2" data-form="prova">
              <p className={ui.eyebrow}>Registrar {nextRound}ª prova</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className={ui.label}>Tamanho provado</span>
                  <input name="size" maxLength={20} defaultValue={sizes[0] ?? ""} placeholder="Ex.: M ou 40" className={ui.input} />
                </label>
                <label className="block">
                  <span className={ui.label}>Resultado da rodada</span>
                  <select name="result" defaultValue="ajustar" className={ui.input}>
                    <option value="ajustar">Ajustar (pede nova rodada)</option>
                    <option value="aprovada">Aprovada (pronta para lacrar)</option>
                    <option value="descartar">Descartar modelo</option>
                  </select>
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {FITTING_CRITERIA.map((c) => (
                  <label key={c.key} className="block">
                    <span className={ui.label}>{c.label}</span>
                    <input name={c.key} maxLength={300} placeholder={c.hint} className={ui.input} />
                  </label>
                ))}
              </div>
              <label className="block">
                <span className={ui.label}>Observação geral da prova</span>
                <textarea name="note" maxLength={1000} rows={2} placeholder="Ajustes combinados com a modelista, medidas e observações." className={ui.input} />
              </label>
              {photos.map((p) => (
                <input key={p.path} type="hidden" name="photos" value={p.path} />
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${ui.buttonGhost} cursor-pointer text-xs`}>
                  {uploading ? "Enviando foto…" : `Adicionar foto (${photos.length}/${FITTING_MAX_PHOTOS})`}
                  <input type="file" accept={ACCEPT} disabled={uploading || photos.length >= FITTING_MAX_PHOTOS} className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
                </label>
                {photos.map((p) => (
                  // eslint-disable-next-line @next/next/no-img-element -- prévia local
                  <img key={p.path} src={p.preview} alt="" className="h-10 w-10 rounded border border-tinta/15 object-cover" />
                ))}
              </div>
              {photoError && <p className={`${ui.error} text-xs`}>{photoError}</p>}
              <SubmitButton pendingText="Registrando…">Registrar {nextRound}ª prova</SubmitButton>
              <Feedback state={state} />
            </ActionForm>
          ))}
      </section>
    </div>
  );
}
