"use client";

import { RecordedVideo } from "@/components/prova/recorded-video";
import { useActionState, useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import {
  fittingDiary,
  FITTING_CRITERIA,
  FITTING_MAX_ROUNDS,
  FITTING_RESULT_LABEL,
} from "@/lib/fittings";
import { formatDay } from "@/lib/collection";
import { formatDate } from "@/lib/prova/approval";
import { OVERRIDE_REASON_MAX, OVERRIDE_REASON_MIN } from "@/lib/override-reason";
import { deviationText, readSealOverride, type SealCheck } from "@/lib/seal-check";
import type { FittingResult, ProcessOverrideRow, ProductFittingRow, ProductSealRow, ProductVirtualFittingRow } from "@/lib/supabase/database.types";
import { readVirtualSetup, virtualSetupText } from "@/lib/prova/virtual-fitting";
import Link from "next/link";
import { deleteVirtualFitting, sealProduct, unsealProduct } from "../provas-actions";
import { openItemsText } from "@/lib/fitting-requests";
import { DiaryCheck, proofName } from "./fitting-check";
import { FittingForm } from "./fitting-form";
import { provenText, type DiaryLooseRequest, type DiaryRequest, type PendingAdjustment, type ProofAdjustments } from "@/lib/fitting-diary";
import type { FittingPatternBlock } from "@/lib/fitting-draft";
import { PhotoDialog } from "@/components/photo-dialog";
import { GenerateTechPack } from "./tech-pack-parts";

type PhotoUrls = { photoUrls: { path: string; url: string | null }[] };
type FittingWithUrls = Omit<ProductFittingRow, "pattern_id" | "pattern_version" | "pilot_washed"> & PhotoUrls;
type VirtualWithUrls = ProductVirtualFittingRow & PhotoUrls & { videoUrl?: string | null };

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
  adjustments,
  rounds,
}: {
  orgId: string;
  productId: string;
  adjustments: ProofAdjustments;
  rounds: Record<string, number>;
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
            {adjustments.failed && (
              <p className={`${ui.error} text-xs`} role="alert">
                Não deu para ler os ajustes em aberto. Recarregue a página antes de lacrar.
              </p>
            )}
            {adjustments.open.length > 0 && (
              // A chave desmarca a confirmação quando a lista muda.
              <div key={adjustments.open.map((i) => i.id).join()} className="space-y-2" data-seal-open>
                <p className={`${ui.error} text-sm`}>{openItemsText(adjustments.open.length)}. O lacre encerra o que ainda não foi feito:</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm">
                  {adjustments.open.map((i) => (
                    <li key={i.id} className="wrap-anywhere">
                      {i.text} ({proofName(rounds, i.fittingId)})
                      <input type="hidden" name="open_item" value={i.id} />
                    </li>
                  ))}
                </ul>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="confirm_open" value="sim" required />
                  Entendi: lacrar encerra {adjustments.open.length === 1 ? "esse ajuste" : "esses ajustes"}.
                </label>
              </div>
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
/** Para conferir direto do diário; sem ele, a pessoa só lê. */
type DiaryConference = {
  orgId: string;
  productId: string;
  sealed: boolean;
  regions: FittingPatternBlock["regions"];
  toCheck: PendingAdjustment[];
};

/** Os ajustes de uma entrada do diário, com a situação e a conferência dos que a modelista já fez. */
function DiaryItems({
  items,
  rounds,
  check,
  photoNumber = () => 0,
}: {
  items: DiaryRequest["items"];
  rounds: Record<string, number>;
  check?: DiaryConference;
  photoNumber?: (path: string | null) => number;
}) {
  return (
    <ol className="space-y-1.5" data-fitting-adjustments>
      {items.map((i, n) => {
        const photo = photoNumber(i.photo);
        const previous = check?.toCheck.find((p) => p.id === i.id);
        return (
          <li key={i.id} className="text-sm wrap-anywhere" data-fitting-adjustment>
            <span className="font-medium">
              {n + 1}. {i.text}
            </span>
            {i.note && <span className="block text-xs">“{i.note}”</span>}
            {i.repeats && (
              <span className="block text-xs text-tinta-suave" data-repeats>
                Pedido de novo: o ajuste {i.repeats.number} da {proofName(rounds, i.repeats.fittingId)} não resolveu.
              </span>
            )}
            <span className="block text-xs text-tinta-suave">
              <span className={i.open ? ui.tagAlert : ui.tag}>{i.status}</span>
              {photo > 0 && ` · foto ${photo}${i.x !== null ? ", com o ponto marcado" : ""}`}
              {i.version !== null && ` · pedido na versão ${i.version}`}
            </span>
            {check && previous && (
              <DiaryCheck orgId={check.orgId} productId={check.productId} previous={previous} sealed={check.sealed} regions={check.regions} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Pedido sem prova no corpo (Fase 21.5): o da Prova 3D ou o "Ainda não" dele. Não conta no limite de 3 provas nem
 * no lacre, e se confere aqui também depois da 3ª prova.
 */
function RequestEntry({ r, names, rounds, check }: { r: DiaryLooseRequest; names: Record<string, string>; rounds: Record<string, number>; check?: DiaryConference }) {
  return (
    <li className="space-y-2 rounded-md border border-dashed border-tinta/25 bg-papel/20 p-3" data-fitting-request={r.id}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          <strong>{r.origin === "prova_3d" ? "Pedido pela Prova 3D" : "Pedido de novo ao molde"}</strong>
          {r.size ? ` · tamanho ${r.size}` : ""} · <span className={ui.tag}>Pedido</span>
        </span>
        <span className="text-xs text-tinta-suave">
          {(r.createdBy && names[r.createdBy]) || "Equipe"} · {formatDate(r.createdAt)}
        </span>
      </div>
      {r.version !== null && <p className="text-xs text-tinta-suave">Molde na versão {r.version}</p>}
      {r.note && <p className="text-xs wrap-anywhere">“{r.note}”</p>}
      <DiaryItems items={r.items} rounds={rounds} check={check} />
    </li>
  );
}

function PhysicalEntry({
  f,
  names,
  proven,
  request,
  rounds,
  check,
}: {
  f: FittingWithUrls;
  /** A versão do molde e se a piloto estava lavada, por extenso. */
  proven: string;
  names: Record<string, string>;
  request?: DiaryRequest;
  rounds: Record<string, number>;
  check?: DiaryConference;
}) {
  const [shown, setShown] = useState<number | null>(null);
  const photos = f.photoUrls.flatMap((p, i) => (p.url ? [{ path: p.path, url: p.url, number: i + 1 }] : []));
  const items = request?.items ?? [];
  const photoNumber = (path: string | null) => (path ? f.photos.indexOf(path) + 1 : 0);
  // Na foto ampliada, uma tela por ajuste com ponto (o ponto é um só por vez); sem nenhum, a foto sozinha.
  const views = photos.flatMap((p) => {
    const own = items.flatMap((i, n) => (i.photo === p.path ? [{ text: `${n + 1}. ${i.text}`, point: { x: i.x, y: i.y } }] : []));
    const view = { path: p.path, src: p.url, alt: `Foto ${p.number} da ${f.number}ª prova` };
    return own.length > 0 ? own.map((o) => ({ ...view, caption: o.text, point: o.point })) : [{ ...view, caption: `Foto ${p.number}`, point: { x: null, y: null } }];
  });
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
      {proven && (
        <p className="text-xs text-tinta-suave" data-fitting-proven>
          {proven}
        </p>
      )}
      {items.length > 0 && (
        <DiaryItems items={items} rounds={rounds} check={check} photoNumber={photoNumber} />
      )}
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
      {photos.length > 0 && (
        <div className="flex flex-wrap items-start gap-2 pt-1">
          {photos.map((p) => (
            <button key={p.path} type="button" className="relative block w-20" onClick={() => setShown(views.findIndex((v) => v.path === p.path))} aria-label={`Ampliar a foto ${p.number} da ${f.number}ª prova`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada privada do Storage */}
              <img src={p.url} alt="" className="block h-auto w-full rounded border border-tinta/15" />
              {items.map((i, n) =>
                i.photo === p.path && i.x !== null && i.y !== null ? (
                  <span
                    key={i.id}
                    aria-hidden
                    className="absolute flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white bg-linha text-[10px] font-bold text-white"
                    style={{ left: `${i.x * 100}%`, top: `${i.y * 100}%` }}
                  >
                    {n + 1}
                  </span>
                ) : null,
              )}
            </button>
          ))}
        </div>
      )}
      <PhotoDialog
        label={`Fotos da ${f.number}ª prova`}
        photos={views}
        index={shown}
        onIndex={setShown}
        onClose={() => setShown(null)}
      />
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
  userId,
  blocks,
  adjustments,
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
  userId: string;
  /** Os moldes que o formulário oferece (o do produto e o outro bloco). */
  blocks: FittingPatternBlock[];
  /** Os ajustes de cada prova e o que falta neles; `failed` = a leitura falhou. */
  adjustments: ProofAdjustments;
  canEdit: boolean;
  patternChangedAfterSeal: boolean;
} & SealInfo) {
  const nextRound = fittings.length + 1;
  const lastResult = fittings[fittings.length - 1]?.result ?? null;
  const rounds = Object.fromEntries(fittings.map((f) => [f.id, f.number]));
  const conference = canEdit
    ? { orgId, productId, sealed: Boolean(sealedAt), regions: blocks[0]?.regions ?? [], toCheck: adjustments.toCheck }
    : undefined;

  return (
    <div className="space-y-6" data-tab-provas>
      <section className={`${ui.card} space-y-4`} aria-labelledby="diario-provas" data-section="provas">
        <div>
          <h2 id="diario-provas" className={ui.h2}>
            Diário de provas de caimento ({fittings.length} de {FITTING_MAX_ROUNDS})
          </h2>
          <p className="text-xs text-tinta-suave">
            Até 3 rodadas de prova no corpo antes de aprovar ou descartar a piloto. Os ajustes anotados vão para o molde. As provas
            virtuais e os pedidos feitos pela Prova 3D ficam no diário, mas não contam nesse limite nem servem para lacrar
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

        {adjustments.failed && (
          <p className={`${ui.error} text-xs`} role="alert">
            Não deu para ler os ajustes das provas. Recarregue a página.
          </p>
        )}
        {fittings.length === 0 && virtualFittings.length === 0 && adjustments.loose.length === 0 ? (
          <p className={ui.muted}>Nenhuma prova registrada ainda.</p>
        ) : (
          <ol className="space-y-3" data-fittings>
            {fittingDiary(fittings, virtualFittings, adjustments.loose).map((entry) =>
              entry.kind === "pedido" ? (
                <RequestEntry key={entry.f.id} r={entry.f} names={names} rounds={rounds} check={conference} />
              ) : entry.kind === "virtual" ? (
                <VirtualEntry key={entry.f.id} f={entry.f} names={names} orgId={orgId} productId={productId} canEdit={canEdit} />
              ) : (
                <PhysicalEntry key={entry.f.id} f={entry.f} names={names} proven={provenText(adjustments.proven[entry.f.id], adjustments.byFitting[entry.f.id])} request={adjustments.byFitting[entry.f.id]} rounds={rounds} check={conference} />
              ),
            )}
          </ol>
        )}

        {canEdit && (
          <FittingForm
            key={productId}
            orgId={orgId}
            productId={productId}
            userId={userId}
            round={nextRound}
            fittingIds={fittings.map((f) => f.id)}
            lastResult={lastResult}
            sealed={Boolean(sealedAt)}
            blocks={blocks}
            adjustments={adjustments}
            rounds={rounds}
          />
        )}
      </section>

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
        adjustments={adjustments}
        rounds={rounds}
      />
    </div>
  );
}
