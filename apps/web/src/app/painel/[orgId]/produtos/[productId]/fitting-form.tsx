"use client";

/**
 * Registrar a prova, pensado para o celular (Fase 21.3): os ajustes vão como lista para a modelista. O texto fica
 * neste aparelho até registrar (`lib/fitting-draft.ts`); as fotos sobem só no registro.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ui } from "@/components/ui";
import { useHydrated } from "@/components/use-hydrated";
import {
  blankDraft,
  answerCheck,
  blankItem,
  chosenBlock,
  fittingFormData,
  isBlankItem,
  readFittingDraft,
  reconcileChecks,
  writeFittingDraft,
  type DraftItem,
  type FittingDraft,
  type FittingPatternBlock,
} from "@/lib/fitting-draft";
import type { PendingAdjustment, ProofAdjustments } from "@/lib/fitting-diary";
import { discardFittingFiles, removeFittingFiles, type FittingFilesClient } from "@/lib/fitting-files";
import { FITTING_ITEMS_MAX, readFittingRequest } from "@/lib/fitting-requests";
import { fittingLimitReached, FITTING_CRITERIA, FITTING_MAX_PHOTOS, FITTING_MAX_ROUNDS, FITTING_PHOTO_MAX_BYTES } from "@/lib/fittings";
import type { FittingCheckResult, FittingResult } from "@/lib/supabase/database.types";
import { getBrowserClient } from "@/lib/supabase/client";
import { registerFitting } from "../provas-actions";
import { CheckButtons, proofName } from "./fitting-check";
import { FittingItemCard, type LocalPhoto } from "./fitting-item-card";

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

const hex = () => crypto.randomUUID().replace(/-/g, "");

type Props = {
  orgId: string;
  productId: string;
  userId: string;
  /** A rodada que vai ser registrada (1 a 3; 4 = acabaram). */
  round: number;
  /** As provas que já existem. */
  fittingIds: string[];
  /** O resultado da última delas. */
  lastResult: FittingResult | null;
  sealed: boolean;
  blocks: FittingPatternBlock[];
  /** Os ajustes a conferir e os que a modelista ainda não fez. */
  adjustments: ProofAdjustments;
  /** Id da prova → número dela. */
  rounds: Record<string, number>;
};

export function FittingForm(props: Props) {
  // O rascunho está no navegador: o formulário só nasce depois de hidratar.
  return useHydrated() ? <Form {...props} /> : <p className={ui.muted}>Carregando o formulário da prova…</p>;
}

function Form({ orgId, productId, userId, round, fittingIds, lastResult, sealed, blocks, adjustments, rounds }: Props) {
  const [restored] = useState(() => readFittingDraft(userId, productId, fittingIds));
  const [draft, setDraft] = useState<FittingDraft>(() => restored?.draft ?? blankDraft(crypto.randomUUID()));
  const [notice, setNotice] = useState(restored);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [allRegions, setAllRegions] = useState(false);
  const [reading, setReading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [pending, startTransition] = useTransition();
  /** Foto da tela → caminho já enviado, para o reenvio usar os mesmos arquivos. */
  const paths = useRef(new Map<string, { path: string; round: number }>());
  const router = useRouter();
  const doneRef = useRef<HTMLParagraphElement>(null);
  // No celular o botão fica no fim e o aviso no alto: leva a pessoa até ele.
  useEffect(() => {
    if (!done) return;
    doneRef.current?.scrollIntoView({ block: "center" });
    doneRef.current?.focus({ preventScroll: true });
  }, [done]);

  // O rascunho contra a lista de agora: outra pessoa pode ter conferido um ajuste depois que ele foi anotado.
  const current = reconcileChecks(draft, adjustments.failed ? null : new Set(adjustments.toCheck.map((i) => i.id)));
  const stale = fittingIds.includes(draft.id) ? 0 : current.stale;
  const items = current.draft.items;
  // O ajuste novo de um "Ainda não" aparece junto do anterior, não na lista dos anotados agora.
  const added = items.filter((i) => !i.previous);
  const chosen = chosenBlock(blocks, draft);
  const discarded = draft.result === "descartar";
  const hasItems = items.some((i) => !isBlankItem(i));

  const keep = (next: FittingDraft) => setUnsaved(!writeFittingDraft(userId, productId, { ...next, hadPhotos: photos.length > 0 }));
  // Guarda a cada mudança: a tela pode recarregar a qualquer momento (a câmera do celular faz isso).
  const hadPhotos = photos.length > 0;
  useEffect(() => {
    const ok = writeFittingDraft(userId, productId, { ...draft, hadPhotos });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só avisa quando o aparelho não deixa guardar
    setUnsaved(!ok);
  }, [draft, hadPhotos, userId, productId]);

  const patch = (p: Partial<FittingDraft>) => {
    setDone(null);
    setDraft((d) => ({ ...d, ...p }));
  };
  const patchItem = (key: string, p: Partial<DraftItem>) => {
    setDone(null);
    setDraft((d) => ({ ...d, items: d.items.map((i) => (i.key === key ? { ...i, ...p } : i)) }));
  };

  function check(previous: PendingAdjustment, result: FittingCheckResult | null) {
    setDone(null);
    const key = crypto.randomUUID();
    setDraft((d) => answerCheck(d, previous, result, key));
    if (result === "ainda_nao") setOpenKey(key);
  }

  function addItem() {
    const item = blankItem(crypto.randomUUID(), draft.items.at(-1)?.photo ?? null);
    patch({ items: [...draft.items, item] });
    setOpenKey(item.key);
  }

  async function pickPhotos(files: File[]) {
    setPhotoError(null);
    setDone(null);
    setReading(true);
    let room = FITTING_MAX_PHOTOS - photos.length;
    for (const file of files) {
      if (!ACCEPT.split(",").includes(file.type)) setPhotoError("Use fotos JPG, PNG ou WebP.");
      else if (room <= 0) setPhotoError(`Até ${FITTING_MAX_PHOTOS} fotos por prova.`);
      else {
        room--;
        try {
          const { blob, ext } = await compressPhoto(file);
          const photo = { id: crypto.randomUUID(), blob, ext, url: URL.createObjectURL(blob) };
          setPhotos((cur) => [...cur, photo]);
        } catch {
          room++;
          setPhotoError("Não conseguimos ler uma das fotos. Tente outra imagem.");
        }
      }
    }
    setReading(false);
  }

  function removePhoto(id: string) {
    const photo = photos.find((p) => p.id === id);
    if (photo) URL.revokeObjectURL(photo.url);
    setPhotos((cur) => cur.filter((p) => p.id !== id));
    paths.current.delete(id);
    patch({ items: draft.items.map((i) => (i.photo === id ? { ...i, photo: null, x: null, y: null } : i)) });
  }

  function reset() {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    paths.current.clear();
    setPhotos([]);
    setNotice(null);
    setError(null);
    setOpenKey(null);
    setDraft(blankDraft(crypto.randomUUID()));
  }

  async function startOver() {
    if (!window.confirm("Apagar o que está anotado nesta prova?")) return;
    const supabase = getBrowserClient();
    const outcome = supabase ? await discardFittingFiles(supabase as unknown as FittingFilesClient, draft.id, draft.sent) : "sem-resposta";
    if (outcome === "sem-resposta" && draft.sent.length > 0) return setError("Não deu para conferir agora. Tente de novo com internet.");
    writeFittingDraft(userId, productId, blankDraft(draft.id));
    reset();
    if (outcome === "registrada") {
      setDone("Esta prova já tinha sido registrada.");
      router.refresh();
    }
  }

  async function send() {
    setError(null);
    setDone(null);
    // Confere antes de enviar arquivo: os ids das fotos fazem as vezes dos caminhos.
    const local = new Map(photos.map((p) => [p.id, p.id]));
    const check = readFittingRequest(fittingFormData(current.draft, { blocks, paths: local, sealed }), { photos: [...local.values()], discarded });
    if ("error" in check) return setError(check.error);

    const supabase = getBrowserClient();
    if (!supabase) return setError("O Supabase ainda não foi configurado neste ambiente.");
    const bucket = supabase.storage.from("provas");
    const planned = photos.map((p) => {
      const before = paths.current.get(p.id);
      const reuse = before?.round === round;
      return { photo: p, reuse, path: reuse ? before.path : `${orgId}/${productId}/${round}/${hex()}.${p.ext}` };
    });
    const sending = new Map(planned.map((x) => [x.photo.id, x.path]));
    const sent = [...new Set([...draft.sent, ...sending.values()])];
    const withSent = { ...draft, sent };
    // Os caminhos vão para o aparelho antes de subir: a tela fechada no meio não perde de vista nenhum arquivo.
    setDraft(withSent);
    keep(withSent);
    const uploaded: string[] = [];
    for (const { photo, reuse, path } of planned) {
      if (reuse) continue;
      const up = await bucket.upload(path, photo.blob, { contentType: photo.blob.type, upsert: false }).catch(() => ({ error: true }));
      if (up.error) {
        // O que falhou também entra: ele pode ter chegado com a resposta perdida.
        const attempted = [...uploaded, path];
        if (await removeFittingFiles(supabase as unknown as FittingFilesClient, attempted)) {
          for (const [id, v] of paths.current) if (attempted.includes(v.path)) paths.current.delete(id);
          patch({ sent: draft.sent });
        }
        return setError("Não conseguimos enviar uma das fotos. Confira a internet e toque de novo em Registrar. O que você anotou continua aqui.");
      }
      uploaded.push(path);
      paths.current.set(photo.id, { path, round });
    }

    let state;
    try {
      state = await registerFitting(orgId, productId, fittingFormData({ ...current.draft, sent }, { blocks, paths: sending, sealed }));
    } catch {
      return setError("Sem resposta do servidor. Toque de novo em Registrar: a prova não é registrada duas vezes.");
    }
    if (state.photos) {
      // O que subiu e não ficou em prova nenhuma (tentativa anterior) sai do armazenamento.
      const orphans = sent.filter((p) => !state.photos!.includes(p));
      await removeFittingFiles(supabase as unknown as FittingFilesClient, orphans);
      writeFittingDraft(userId, productId, blankDraft(withSent.id));
      reset();
      setDone(state.ok ?? "Prova registrada.");
      return;
    }
    if (state.removed) {
      paths.current.clear();
      patch({ sent: sent.filter((p) => ![...sending.values()].includes(p)) });
    }
    setError(state.error ?? "Não foi possível registrar a prova. Tente de novo.");
  }

  const feedback = done && (
    <p ref={doneRef} tabIndex={-1} className={`${ui.success} text-sm`} role="status" data-fitting-done>
      {done}
    </p>
  );

  if (round > FITTING_MAX_ROUNDS) {
    return (
      <div className="space-y-2">
        {feedback}
        {fittingLimitReached(round - 1, lastResult, sealed) && (
          <p className={`${ui.error} text-xs`} data-fittings-limit>
            Limite de 3 provas atingido, e a última ainda pediu ajustes. A recomendação é descartar ou repensar o modelo.
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="border-t border-tinta/10 pt-4"
      data-form="prova"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || reading) return;
        startTransition(send);
      }}
      onKeyDown={(e) => {
        // Enter num campo não registra a prova pela metade.
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
    >
      {/* Travado enquanto envia: o que fosse digitado no meio se perderia. */}
      <fieldset disabled={pending} className="min-w-0 space-y-4">
      {feedback}
      <h3 className={ui.eyebrow}>Registrar {round}ª prova</h3>
      {notice && (
        <p className="rounded-lg bg-papel p-3 text-sm" role="status" data-draft-restored>
          Recuperamos o que você tinha anotado neste aparelho.{notice.photosLost && " Escolha as fotos de novo e marque os pontos."}{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => startTransition(startOver)}>
            Começar de novo
          </button>
        </p>
      )}

      {adjustments.toCheck.length > 0 && (
        <div className="space-y-2" data-conference>
          <p className={ui.label}>Confira o que a modelista fez</p>
          <p className="text-xs text-tinta-suave">O que ficar sem resposta continua para conferir depois.</p>
          {sealed && <p className="text-xs text-tinta-suave">Piloto lacrada: para marcar “Ainda não”, destrave.</p>}
          <ul className="space-y-2">
            {adjustments.toCheck.map((previous) => {
              // Lacrada depois de anotado: o "Ainda não" fica guardado, mas não vai, então não aparece marcado.
              const noted = current.draft.checks[previous.id] ?? null;
              const result = noted === "ainda_nao" && sealed && !discarded ? null : noted;
              const repeat = items.find((i) => i.previous === previous.id);
              return (
                <li key={previous.id} className="space-y-2 rounded-xl border border-tinta/15 p-3" data-conference-item>
                  <p className="text-sm wrap-anywhere">
                    <span className="font-medium">{previous.text}</span>
                    {previous.note && <span className="block text-xs">“{previous.note}”</span>}
                    <span className="block text-xs text-tinta-suave">
                      Pedido na {proofName(rounds, previous.fittingId)} · feito na versão {previous.version}
                    </span>
                  </p>
                  <CheckButtons value={result} onChange={(v) => check(previous, v)} cannotAsk={sealed && !discarded} label={`Conferir: ${previous.text}`} />
                  {result === "ainda_nao" && discarded && <p className="text-xs text-tinta-suave">A prova descartada não pede o ajuste de novo.</p>}
                  {repeat && !discarded && !sealed && (
                    <ul>
                      <FittingItemCard
                        number={1}
                        title="Novo ajuste: "
                        item={repeat}
                        open={openKey === repeat.key}
                        regions={chosen?.block.regions ?? []}
                        allRegions={allRegions}
                        onShowAll={() => setAllRegions(true)}
                        photos={photos}
                        onChange={(p) => patchItem(repeat.key, p)}
                        onOpen={() => setOpenKey(repeat.key)}
                        onRemove={() => check(previous, null)}
                      />
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {stale > 0 && (
        <p className="rounded-lg bg-papel p-3 text-sm" role="status" data-stale-checks>
          Alguém já conferiu um ajuste que você tinha respondido. Se você anotou um ajuste novo para ele, ele está na lista abaixo: tire se não precisar.
        </p>
      )}
      {adjustments.open.length > 0 && (
        <div className="space-y-1" data-still-open>
          <p className={ui.label}>A modelista ainda não fez</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-tinta-suave">
            {adjustments.open.map((i) => (
              <li key={i.id} className="wrap-anywhere">
                {i.text} ({proofName(rounds, i.fittingId)})
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className={ui.label}>Tamanho provado</span>
          {chosen && chosen.block.sizes.length > 0 ? (
            <select name="size" value={chosen.size} onChange={(e) => patch({ size: e.target.value, version: null })} className={ui.input}>
              {blocks.map((b) =>
                b.label ? (
                  <optgroup key={b.patternId} label={b.label}>
                    {b.sizes.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  b.sizes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))
                ),
              )}
            </select>
          ) : (
            <input name="size" maxLength={20} value={draft.size ?? ""} onChange={(e) => patch({ size: e.target.value || null })} placeholder="Ex.: M ou 40" className={ui.input} />
          )}
        </label>
        {chosen && (
          <label className="block">
            <span className={ui.label}>Versão do molde{chosen.block.label && ` (${chosen.block.label.toLowerCase()})`}</span>
            <select name="version" value={chosen.version} onChange={(e) => patch({ version: Number(e.target.value) })} className={ui.input}>
              {Array.from({ length: chosen.block.currentVersion }, (_, i) => chosen.block.currentVersion - i).map((v) => (
                <option key={v} value={v}>
                  Versão {v}
                  {v === chosen.block.currentVersion ? " (atual)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className={ui.label}>Resultado da rodada</span>
          <select name="result" value={draft.result} onChange={(e) => patch({ result: e.target.value as FittingResult })} className={ui.input}>
            <option value="ajustar">Ajustar (pede nova rodada)</option>
            <option value="aprovada">Aprovada (pronta para lacrar)</option>
            <option value="descartar">Descartar modelo</option>
          </select>
        </label>
      </div>
      {chosen?.shrunk && (
        <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <legend className={ui.label}>A piloto já foi lavada?</legend>
          {[
            [true, "Sim, já foi lavada"],
            [false, "Ainda não"],
          ].map(([value, label]) => (
            <label key={String(value)} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="washed" checked={draft.washed === value} onChange={() => patch({ washed: value as boolean })} />
              {label}
            </label>
          ))}
        </fieldset>
      )}

      <div className="space-y-2">
        <p className={ui.label}>Fotos da prova</p>
        <div className="flex flex-wrap items-end gap-3">
          {photos.map((p, i) => (
            <figure key={p.id} className="w-20 text-center text-xs" data-local-photo={i + 1}>
              {/* eslint-disable-next-line @next/next/no-img-element -- prévia local */}
              <img src={p.url} alt={`Foto ${i + 1}`} className="h-24 w-20 rounded-lg border border-tinta/15 object-cover" />
              <figcaption>Foto {i + 1}</figcaption>
              <button type="button" className="min-h-9 underline underline-offset-2 hover:text-linha" onClick={() => removePhoto(p.id)} aria-label={`Tirar a foto ${i + 1}`}>
                Tirar
              </button>
            </figure>
          ))}
          <label className={`${ui.buttonGhost} ${photos.length > 0 ? "mb-9" : ""} cursor-pointer text-sm focus-within:ring-2 focus-within:ring-costura`}>
            {reading ? "Preparando a foto…" : `Adicionar foto (${photos.length}/${FITTING_MAX_PHOTOS})`}
            <input
              type="file"
              accept={ACCEPT}
              multiple
              disabled={reading || photos.length >= FITTING_MAX_PHOTOS}
              className="sr-only"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                void pickPhotos(files);
              }}
            />
          </label>
        </div>
        {photoError && (
          <p className={`${ui.error} text-xs`} role="alert">
            {photoError}
          </p>
        )}
      </div>

      <div className="space-y-2" data-draft-items>
        <p className={ui.label}>Ajustes para a modelista</p>
        {sealed ? (
          <p className="text-sm text-tinta-suave">Piloto lacrada: destrave para pedir ajustes.</p>
        ) : discarded ? (
          <p className="text-sm text-tinta-suave" data-discard-notice>
            A prova descartada não manda ajustes.{hasItems && " O que você anotou fica guardado se mudar o resultado."}
          </p>
        ) : (
          <>
            {added.length > 0 && (
              <ul className="space-y-2">
                {added.map((item, i) => (
                  <FittingItemCard
                    key={item.key}
                    number={i + 1}
                    item={item}
                    open={openKey === item.key}
                    regions={chosen?.block.regions ?? []}
                    allRegions={allRegions}
                    onShowAll={() => setAllRegions(true)}
                    photos={photos}
                    onChange={(p) => patchItem(item.key, p)}
                    onOpen={() => setOpenKey(item.key)}
                    onRemove={() => setDraft((d) => ({ ...d, items: d.items.filter((o) => o.key !== item.key) }))}
                  />
                ))}
              </ul>
            )}
            <button type="button" className={`${ui.buttonGhost} w-full text-sm sm:w-auto`} onClick={addItem} disabled={draft.items.length >= FITTING_ITEMS_MAX}>
              {added.length === 0 ? "Adicionar ajuste" : "Adicionar outro ajuste"}
            </button>
            {draft.result === "ajustar" && !hasItems && (
              <p className="text-xs text-tinta-suave" data-no-items>
                A modelista não vai receber nenhum ajuste.
              </p>
            )}
          </>
        )}
      </div>

      <label className="block">
        <span className={ui.label}>Observação geral da prova</span>
        <textarea name="note" maxLength={1000} rows={2} value={draft.note} onChange={(e) => patch({ note: e.target.value })} className={ui.input} />
      </label>
      <details data-criteria>
        <summary className="min-h-9 cursor-pointer text-sm font-medium">Critérios de caimento (opcional)</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {FITTING_CRITERIA.map((c) => (
            <label key={c.key} className="block">
              <span className={ui.label}>{c.label}</span>
              <input name={c.key} maxLength={300} placeholder={c.hint} value={draft.criteria[c.key] ?? ""} onChange={(e) => patch({ criteria: { ...draft.criteria, [c.key]: e.target.value } })} className={ui.input} />
            </label>
          ))}
        </div>
      </details>

      {unsaved && (
        <p className={`${ui.error} text-xs`} role="status">
          Este aparelho não está guardando o rascunho: não recarregue a página antes de registrar.
        </p>
      )}
      {error && (
        <p className={`${ui.error} text-sm`} role="alert" data-fitting-error>
          {error}
        </p>
      )}
      <button type="submit" className={`${ui.buttonPrimary} w-full sm:w-auto`} disabled={pending || reading} aria-busy={pending}>
        {pending ? "Registrando…" : `Registrar ${round}ª prova`}
      </button>
      </fieldset>
    </form>
  );
}
