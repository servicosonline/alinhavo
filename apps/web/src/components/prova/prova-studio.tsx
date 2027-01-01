"use client";

import type { PatternDocument } from "@alinhavo/geometry";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { EASE_REGION_PT, FABRIC_PRESETS, LIMB_WHOLE, type BodyConditions, type BodyKind, type BodyMiss, type BodyOverrides, type BodySex, type CrotchReading, type EaseReading, type EaseRegion, type MapSummary, type SitReading } from "@alinhavo/cloth";
import { EASE_REGION_AT, EASE_TOLERANCE_MM, easeChanges, readTargets, targetsStorageKey, type EaseSuggestion, type EaseTargets } from "@/lib/prova/ease";
import { addPreview, pendingMessage as joinPending, type PendingAdjustment } from "@/lib/prova/pending";
import { heat, LOOSE_MM } from "@/lib/prova/colors";
import type { ProvaEdges } from "@/lib/prova/edges";
import { FINISH_TIME, type FabricId, type FinishReadyMessage, type FromWorker, type PoseId, type ProvaMaps, type ProvaPart, type ProvaSetup, type ReadyMessage, type ToWorker } from "@/lib/prova/protocol";
import { watchWorker, WORKER_CRASH_MESSAGE, WORKER_SILENT_MESSAGE, type WorkerWatch } from "@/lib/prova/worker-watch";
import type { FinishPhase } from "@/lib/prova/finish";
import { lookSetup, lookStart, type LookItem, type LookOption } from "@/lib/prova/look";
import { optionChoice, presetChoice, resolveFabric, type FabricPhoto, type ProvaFabricOption } from "@/lib/prova/fabric-options";
import { bodyMissText, estimatedBody, estimatedLines, type BodyTypeId } from "@/lib/prova/body";
import type { SavedBodyLibrary } from "@/lib/prova/saved-bodies";
import { HEEL_OPTIONS, heelName, nearestHeel, POSE_OPTIONS } from "@/lib/prova/poses";
import { BODY_KIND_OPTIONS, BODY_SEX_OPTIONS } from "@/lib/prova/body-kind";
import { openZippersIn, zipperChoices } from "@/lib/prova/zippers";
import { WASHES, washable, type WashId } from "@/lib/prova/wash";
import { FABRIC_COLOR, garmentPaint } from "@/lib/prova/paint";
import { defaultQuality, deviceHints, QUALITIES, type RenderQuality } from "@/lib/prova/quality";
import { formatCm } from "@/lib/units";
import type { ProvaStart } from "@/lib/prova/showcase";
import { STUDIO_DEFAULT, type StudioSettings } from "@/lib/prova/studio";
import { liveArt, onlyPrintsDiffer, withoutPrints } from "@/lib/prova/live-art";
import { useKept } from "@/lib/use-kept";
import { ui } from "../ui";
import { StudioPanel } from "./studio-panel";
import { addCaptures, type Capture } from "@/lib/prova/captures";
import { RequestForm } from "./request-form";
import type { FittingAdjustment } from "@/lib/supabase/database.types";
import { AdjustPanel, type AdjustPreset, type ProvaSaveMode } from "./adjust-panel";
import { EasePanel } from "./ease-panel";
import { SitPanel } from "./sit-panel";
import { percent, sitNoteFrom } from "@/lib/prova/sit";
import { ApprovalRequest, type ApprovalRequester } from "./approval-request";
import { BodyPanel } from "./body-panel";
import { CapturesPanel } from "./captures-panel";
import { CenterViewButton } from "./center-view-button";
import { CatalogPhotoRequest, type CatalogPhotoRequester } from "./catalog-photo-request";
import { VirtualFittingRequest, type VirtualFittingRequester } from "./virtual-fitting-request";
import { CLOTH_STATES, clothStateNote, clothStateText, clothStateWarnings, wornDocument, type ClothState } from "@/lib/prova/cloth-state";
import type { EditorFabric } from "@/lib/editor/shrinkage";
import { easeNoteFrom, type VirtualFittingSetup } from "@/lib/prova/virtual-fitting";
import { PromoPanel } from "./promo-panel";
import { VideoPanel, type VideoPanelHandle } from "./video-panel";
import { ApprovalKit } from "./approval-kit";
import { captureViewWarning, KIT_ANGLES, KIT_VIEW, kitCaptures, VIEW_NAME, type KitResult, type ProvaView } from "@/lib/prova/kit";
import { PROMO_BITRATE, PROMO_HEIGHT, PROMO_WIDTH, promoBlock, promoFileName } from "@/lib/prova/promo";
import { VIDEO_BITRATE, VIDEO_FPS, VIDEO_HEIGHT, VIDEO_SECONDS, VIDEO_WIDTH, videoFileName } from "@/lib/prova/video";
import { GradeView } from "./grade-view";
import { FABRIC_NAME, LookPanel } from "./look-panel";
import type { ProvaScene } from "./scene";
import type { MotionId } from "@alinhavo/cloth";
import { MOTION_OPTIONS, motionProgressText } from "@/lib/prova/motion";
import { FinishPanel } from "./finish-panel";

/** Biblioteca de tecidos (presets), na ordem do cloth. */
const PRESET_OPTIONS: { id: FabricId; name: string }[] = FABRIC_PRESETS.map((id) => ({ id, name: FABRIC_NAME[id] }));
/** Sem tecidos cadastrados (o /experimentar), só a biblioteca. */
const NO_FABRICS: ProvaFabricOption[] = [];
/** Sem roupas para o look, o painel do look não aparece. */
const NO_LOOK: LookOption[] = [];
/** Corpo só pela tabela (sem medida trocada na tela). */
const NO_BODY: BodyOverrides = {};
const NO_CONDITIONS: BodyConditions = {};
/** O aparelho não muda durante a página: nada a assinar. */
const noSubscribe = () => () => {};
/** Qualidade sugerida pelo aparelho; no servidor, "alta" (o cliente corrige ao hidratar). */
const useDeviceQuality = () =>
  useSyncExternalStore(
    noSubscribe,
    () => defaultQuality(deviceHints()),
    (): RenderQuality => "alta",
  );


/** O corpo trocado na tela, que vale para um tamanho: medidas, as que são estimativa e o tipo escolhido. */
type BodyBySize = { size: string; overrides: BodyOverrides; approx: BodyOverrides; type: BodyTypeId | "" };

/** "fio": grade de 5 cm desenhada no tecido plano (UV do molde), só em "Um tamanho". */
type View = ProvaView;
/** Um tamanho (com ajuste, captura e aprovação) ou a grade inteira lado a lado (só ver). */
type Mode = "um" | "grade";
const MODES: { id: Mode; name: string }[] = [
  { id: "um", name: "Um tamanho" },
  { id: "grade", name: "Grade inteira" },
];
const VIEWS: { id: View; name: string }[] = (["tecido", "pressao", "folga", "fio"] as const).map((id) => ({ id, name: VIEW_NAME[id] }));

/** Barra com a escala de cores e o que cada ponta significa. */
function Legend({ view, fabricLimit }: { view: "pressao" | "folga"; fabricLimit: number }) {
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const [r, g, b] = heat(t);
    return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)}) ${t * 100}%`;
  });
  const [left, right] = view === "pressao" ? ["Sem tensão", `${percent(fabricLimit, 0)} (limite)`] : [`${formatCm(LOOSE_MM)} cm ou mais`, "Encostado"];
  return (
    <div className="space-y-1" data-legend={view}>
      <div className="h-2.5 rounded-full" style={{ background: `linear-gradient(to right, ${stops.join(", ")})` }} aria-hidden />
      <div className="flex justify-between text-[11px] text-tinta-suave">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

/** O movimento: parado, preparando no Worker (quadros prontos de quantos) ou tocando na cena. */
type MotionState = { kind: "idle" } | { kind: "preparing"; done: number; total: number } | { kind: "playing" };

/** A roupa precisa assentar em pé antes do movimento (a fase de costura e mais um segundo). */
const MOTION_SETTLE_S = 3;

type Status =
  | { kind: "loading" }
  | { kind: "running"; time: number; seamGap: number }
  | { kind: "paused"; time: number; seamGap: number }
  /** `retry`: o Worker parou ou quebrou (não é erro do molde); a tela oferece tentar de novo. */
  | { kind: "error"; message: string; retry?: boolean };

type Props = {
  doc: PatternDocument;
  /** Medidas por tamanho (nome da medida → mm). */
  measurementsBySize: Record<string, Record<string, number>>;
  /** Nomes das medidas que a tabela estendida estimou, por tamanho (Fase 12.15). */
  estimatedBySize?: Record<string, string[]>;
  /** O que fazer com um ajuste feito na Prova (salvar versão, só na tela ou só ver). */
  saveMode: ProvaSaveMode;
  /** Pedir aprovação por link (só no painel, para quem edita moldes). */
  approval?: ApprovalRequester;
  /** Gerar foto de catálogo por IA a partir de uma captura (só no painel, com produto ligado ao molde). */
  catalogPhoto?: CatalogPhotoRequester;
  /** Registrar a rodada como prova virtual no diário do produto (só no painel, com produto ligado ao molde). */
  virtualFitting?: VirtualFittingRequester;
  /** Outras roupas que podem entrar no look (sem elas, não há look). */
  lookOptions?: LookOption[];
  /**
   * Tela dividida com o editor: os controles vão para este elemento (o painel
   * lateral do editor) e somem captura e vídeo, que ficam na página da Prova.
   * `null` = o elemento ainda está montando.
   */
  controlsTarget?: HTMLElement | null;
  /** Avisa a cor do tecido escolhido (o modo Estampa do editor pinta as peças com ela). */
  onFabricColor?: (hex: string) => void;
  /** Tecidos cadastrados pela confecção (com propriedades e foto); sem eles, só a biblioteca. */
  fabricOptions?: ProvaFabricOption[];
  /** Tecido cadastrado que já começa escolhido (o do produto ligado ao molde). */
  defaultFabricId?: string | null;
  /** O tecido do produto, para avisar se o encolhimento dele não é o do molde (ausente = sem produto). */
  productFabric?: EditorFabric | null;
  /** Busca a foto de um tecido cadastrado (a lista vem sem elas, que são pesadas). */
  loadFabricPhoto?: (fabricId: string) => Promise<FabricPhoto | null>;
  /** Manequins salvos da organização (só no painel; sem isso, o painel do corpo não mostra a seção). */
  bodyLibrary?: SavedBodyLibrary;
  /** Guarda a folga desejada por região no navegador com esta chave (o molde); sem ela, vale só na tela. */
  easeKey?: string;
  /** Corpo e tecido com que a tela abre (vale só ao montar; o tecido do produto, se houver, ganha). */
  start?: ProvaStart;
};

/** Folga em cm com sinal e uma casa: "+3,6", "−2,2". */
const signedCm = (mm: number) => `${mm < 0 ? "−" : "+"}${formatCm(Math.round(Math.abs(mm)))}`;

/** Folga desejada no navegador: avisa as telas abertas quando muda (o evento "storage" só chega às outras abas). */
const TARGETS_EVENT = "alinhavo:folga-alvo";
function subscribeTargets(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(TARGETS_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(TARGETS_EVENT, onChange);
  };
}
function readStoredTargets(key: string): string | null {
  try {
    return window.localStorage.getItem(targetsStorageKey(key));
  } catch {
    return null;
  }
}
function writeStoredTargets(key: string, targets: EaseTargets): boolean {
  try {
    window.localStorage.setItem(targetsStorageKey(key), JSON.stringify(targets));
    window.dispatchEvent(new Event(TARGETS_EVENT));
    return true;
  } catch {
    // Sem armazenamento (navegação privada): vale só na tela.
    return false;
  }
}

export function ProvaStudio({ doc: sourceDoc, measurementsBySize: measurementsProp, estimatedBySize, saveMode, approval, catalogPhoto, virtualFitting, lookOptions = NO_LOOK, controlsTarget, onFabricColor, fabricOptions = NO_FABRICS, defaultFabricId = null, productFabric, loadFabricPhoto, bodyLibrary, easeKey, start }: Props) {
  const split = controlsTarget !== undefined;
  // Ação do painel que revalida a rota (gerar o link, por exemplo) atualiza a página, e os mesmos dados
  // voltam em objetos novos. O que entra na montagem da Prova é comparado pelo conteúdo (`useKept`: as
  // medidas, o ajuste do tecido e as outras roupas do look): sem isso, o Acabado se perdia e a Prévia
  // recomeçava.
  const measurementsBySize = useKept(measurementsProp);
  // Molde em prova: começa no que veio da página e muda a cada ajuste aplicado.
  // Se a página mandar outro molde (versão nova salva), recomeça dele.
  const [work, setWork] = useState({ source: sourceDoc, doc: sourceDoc });
  // Ajuste em prova antes de salvar (modo "save"): o molde de antes e as descrições dos ajustes.
  const [pending, setPending] = useState<(PendingAdjustment & { source: PatternDocument }) | null>(null);
  if (work.source !== sourceDoc) setWork({ source: sourceDoc, doc: sourceDoc });
  const pendingNow = pending && pending.source === sourceDoc ? pending : null;
  const doc = work.source === sourceDoc ? work.doc : sourceDoc;
  // Peça lavada ou como sai da costura (Fase 13.7). `doc` é sempre o molde, que com o encolhimento aplicado
  // está ampliado: é o que se ajusta, salva e desfaz. `worn` é só o que o corpo veste.
  const [clothChosen, setClothChosen] = useState<ClothState>("lavada");
  const cloth: ClothState = doc.shrinkage ? clothChosen : "lavada";
  const worn = useMemo(() => wornDocument(doc, cloth), [doc, cloth]);
  // O que o Worker costura: sem as estampas, que a tela imprime sobre a roupa pronta. Mexer só na arte
  // não troca este molde, então a Prova não remonta e o Acabado fica.
  const bare = useMemo(() => withoutPrints(worn), [worn]);
  const sewn = useKept(bare);
  const clothWarnings = clothStateWarnings(doc, productFabric);
  const [edges, setEdges] = useState<ProvaEdges | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preset, setPreset] = useState<AdjustPreset | null>(null);
  // Folga desejada: no navegador, por molde (sem `easeKey`, só na tela).
  const [memTargets, setMemTargets] = useState<EaseTargets>({});
  const [pendingError, setPendingError] = useState<string | null>(null);
  // Folga antes do último ajuste, para mostrar o efeito quando a Prova remontar e assentar (`run`: quantas montagens já houve).
  const [runCount, setRunCount] = useState(0);
  const [easeBefore, setEaseBefore] = useState<{ doc: PatternDocument; size: string; cloth: ClothState; run: number; readings: EaseReading[] } | null>(null);
  const [pendingBusy, setPendingBusy] = useState(false);
  // Pedido à modelista em envio, ou sem resposta: os ajustes não mudam até mandar de novo ou desfazer.
  const [requestLocked, setRequestLocked] = useState(false);
  const storedTargets = useSyncExternalStore(
    subscribeTargets,
    () => (easeKey ? readStoredTargets(easeKey) : null),
    () => null,
  );
  const targets = useMemo(() => (easeKey ? readTargets(storedTargets) : memTargets), [easeKey, storedTargets, memTargets]);
  const setTarget = (region: EaseRegion, mm: number | null) => {
    const next = { ...targets };
    if (mm === null) delete next[region];
    else next[region] = mm;
    if (!easeKey || !writeStoredTargets(easeKey, next)) setMemTargets(next);
  };
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [captureNote, setCaptureNote] = useState<string | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ProvaScene | null>(null);
  const workerRef = useRef<Worker | null>(null);
  /** Cria o Worker da Prévia (ao abrir e depois de ele ser encerrado pelo vigia); null fora da página. */
  const spawnRef = useRef<(() => Worker) | null>(null);
  /** Vigia do Worker da Prévia: sem resposta a um pedido, ele é encerrado. */
  const watchRef = useRef<WorkerWatch | null>(null);
  /** Vigia do Worker do Acabamento em andamento. */
  const finishWatchRef = useRef<WorkerWatch | null>(null);
  /** O último "pronto" da Prévia e o último quadro e mapas dela (para voltar do Acabado). */
  const lastReadyRef = useRef<ReadyMessage | null>(null);
  const previewRef = useRef<{ positions: Float32Array | null; maps: ProvaMaps | null }>({ positions: null, maps: null });
  /** O Acabamento: o Worker dele (cancelar = encerrar), o resultado e se a cena mostra o Acabado. */
  const finishWorkerRef = useRef<Worker | null>(null);
  const finishReadyRef = useRef<FinishReadyMessage | null>(null);
  const finishShownRef = useRef(false);
  /** O Acabamento pausou a Prévia (cancelar volta a rodar). */
  const finishPausedRef = useRef(false);
  const [finishPhase, setFinishPhase] = useState<FinishPhase>({ kind: "idle" });
  const [finishShown, setFinishShown] = useState(false);
  const [sizeChoice, setSize] = useState(doc.baseSize);
  // Na tela dividida a grade muda no editor: tamanho que saiu volta ao base.
  const size = doc.sizes.includes(sizeChoice) ? sizeChoice : doc.baseSize;
  // Tecido: um preset da biblioteca ("p:…") ou um cadastrado ("o:…"), que traz ajuste e foto.
  const [fabricChoice, setFabricChoice] = useState(() =>
    defaultFabricId && fabricOptions.some((o) => o.id === defaultFabricId) ? optionChoice(defaultFabricId) : presetChoice(start?.fabric ?? "planoLeve"),
  );
  const resolved = useMemo(() => resolveFabric(fabricChoice, fabricOptions), [fabricChoice, fabricOptions]);
  const fabric = resolved.preset;
  const fabricTuning = useKept(resolved.tuning);
  // Fotos buscadas ao escolher o tecido (id → foto; null = não tinha ou falhou).
  const [photos, setPhotos] = useState<Record<string, FabricPhoto | null>>({});
  const pendingId = resolved.photoPending && resolved.optionId && !(resolved.optionId in photos) ? resolved.optionId : null;
  useEffect(() => {
    if (!pendingId || !loadFabricPhoto) return;
    let alive = true;
    loadFabricPhoto(pendingId)
      .catch(() => null)
      .then((p) => alive && setPhotos((all) => ({ ...all, [pendingId]: p })));
    return () => {
      alive = false;
    };
  }, [pendingId, loadFabricPhoto]);
  const photo = resolved.photo ?? (resolved.optionId ? (photos[resolved.optionId] ?? null) : null);
  const photoRef = useRef(photo);
  const [pose, setPose] = useState<PoseId>("em-pe");
  const [bodyKind, setBodyKind] = useState<BodyKind>(start?.bodyKind ?? "manequim");
  const [sex, setSex] = useState<BodySex>("feminino");
  /** Salto, em mm (0 = descalço). Como as condições, vale em todos os tamanhos. */
  const [heel, setHeel] = useState(0);
  /** Zíperes abertos (ids); valem só os que o molde ainda tem. */
  const [openChosen, setOpenChosen] = useState<string[]>([]);
  const zippers = useMemo(() => zipperChoices(doc), [doc]);
  const openKey = openZippersIn(doc, openChosen).join(",");
  const openZippers = useMemo(() => (openKey ? openKey.split(",") : []), [openKey]);
  // Medidas do corpo trocadas na tela: valem para um tamanho; trocar o tamanho volta à tabela.
  // `approx`: as que vieram de um tipo de corpo ou de um manequim salvo com estimativa (`estimatedBody`).
  const [bodyBy, setBodyBy] = useState<BodyBySize>({ size: doc.baseSize, overrides: NO_BODY, approx: NO_BODY, type: "" });
  const bodyHere = bodyBy.size === size ? bodyBy : null;
  const body = bodyHere?.overrides ?? NO_BODY;
  const approx = bodyHere?.approx ?? NO_BODY;
  const setBody = useCallback(
    (overrides: BodyOverrides) => setBodyBy((b) => (b.size === size ? { ...b, overrides } : { size, overrides, approx: NO_BODY, type: "" })),
    [size],
  );
  const setBodyType = useCallback(
    (type: BodyTypeId | "", next: BodyOverrides) => setBodyBy((b) => ({ size, overrides: b.size === size ? b.overrides : NO_BODY, approx: next, type })),
    [size],
  );
  const table = measurementsBySize[size] ?? NO_BODY;
  // Corpo estimado (Fase 12.15): toda medida que ninguém tirou de um corpo, com a origem.
  const bodyEstimate = useMemo(() => estimatedBody(table, estimatedBySize?.[size], body, approx), [table, estimatedBySize, size, body, approx]);
  const estimateLines = estimatedLines(bodyEstimate);
  // Condições (membro cortado, gestante) são da pessoa, não do tamanho: ficam ao trocar o tamanho.
  const [conditions, setConditions] = useState<BodyConditions>(NO_CONDITIONS);
  const bodyConditions = useMemo<BodyConditions>(() => (heel > 0 ? { ...conditions, heel } : conditions), [conditions, heel]);
  // Manequim salvo: medidas (neste tamanho), condições e salto mudam juntos, uma remontagem só.
  const loadSavedBody = useCallback(
    (loaded: { overrides: BodyOverrides; approx: BodyOverrides; conditions: BodyConditions; heel: number }) => {
      setBodyBy({ size, overrides: loaded.overrides, approx: loaded.approx, type: "" });
      setConditions(loaded.conditions);
      setHeel(nearestHeel(loaded.heel));
    },
    [size],
  );
  const deviceQuality = useDeviceQuality();
  /** null = a do aparelho (`defaultQuality`), até a pessoa escolher. */
  const [chosenQuality, setChosenQuality] = useState<RenderQuality | null>(null);
  const quality = chosenQuality ?? deviceQuality;
  const qualityRef = useRef(quality);
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [motion, setMotion] = useState<MotionId>("andar");
  const [motionState, setMotionState] = useState<MotionState>({ kind: "idle" });
  /** O último movimento pronto (tocar de novo não prepara de novo); some quando a Prova remonta. */
  const motionCacheRef = useRef<Extract<FromWorker, { type: "motion-ready" }> | null>(null);
  /** Movimento pedido ao Worker; mensagens de um preparo parado (já a caminho) são ignoradas. */
  const preparingRef = useRef<MotionId | null>(null);
  const [notes, setNotes] = useState<{ skipped: string[]; misses: BodyMiss[] }>({ skipped: [], misses: [] });
  const [view, setView] = useState<View>("tecido");
  /** O kit de aprovação está capturando e gravando no Tecido: trocar a vista no meio estragaria o vídeo. */
  const [kitBusy, setKitBusy] = useState(false);
  const [maps, setMaps] = useState<{ summary: MapSummary; fabricLimit: number; ease: EaseReading[]; crotch: CrotchReading | null } | null>(null);
  /** Folga sentada, pelo molde (só na pose sentada). */
  const [sit, setSit] = useState<SitReading | null>(null);
  const [fabricLimit, setFabricLimit] = useState(0.05);
  const [mode, setMode] = useState<Mode>("um");
  const modeRef = useRef<Mode>("um");
  /** A Prova de um tamanho estava rodando quando a grade abriu (volta a rodar ao sair). */
  const resumeRef = useRef(false);
  const [look, setLook] = useState<LookItem[]>(() => lookStart("Este molde", "planoLeve"));
  const [lookNotes, setLookNotes] = useState<string[]>([]);
  // Camada do molde em prova e as outras roupas, para o Worker (estável entre renders).
  // As outras roupas vão no mesmo estado do molde em prova: a ampliada pelo encolhimento também é lavada.
  const lookNow = useMemo(() => {
    const setup = lookSetup(look, lookOptions);
    return { layer: setup.layer, extras: setup.extras.map((e) => ({ ...e, doc: wornDocument(e.doc, cloth) })) };
  }, [look, lookOptions, cloth]);
  const { layer, extras } = useKept(lookNow);
  // Com a foto do tecido, a cor vem dela (o material fica branco para não tingir).
  const color = photo ? "#ffffff" : FABRIC_COLOR[fabric];
  const colorRef = useRef(color);
  useEffect(() => onFabricColor?.(FABRIC_COLOR[fabric]), [onFabricColor, fabric]);
  /** Lavagem escolhida; vale só com jeans e sem a foto do tecido (a foto já traz a cor). */
  const [washChosen, setWashChosen] = useState<WashId>("crua");
  const wash: WashId = washable(fabric) && !photo ? washChosen : "crua";
  const washRef = useRef<{ id: WashId; fabricHex: string } | null>(null);
  const viewModeRef = useRef<View>("tecido");
  /** Fundo, luz e "só a peça": só na vista Tecido (as outras ficam na luz neutra, com o corpo). */
  const [studio, setStudio] = useState<StudioSettings>(STUDIO_DEFAULT);
  const studioRef = useRef(studio);
  /** Últimos mapas recebidos, as roupas (com o look) e o total de vértices, para pintar ao trocar a vista. */
  const lastMapsRef = useRef<{ maps: ProvaMaps | null; fabricLimit: number; parts: ProvaPart[]; vertices: number }>({
    maps: null,
    fabricLimit: 0.05,
    parts: [],
    vertices: 0,
  });

  /** O molde com as estampas de agora, para quem monta a cena; `sewingRef`: a roupa na tela ainda é a do molde de antes. */
  const artRef = useRef({ worn, size });
  const sewingRef = useRef(false);

  /** Pinta a roupa conforme a vista escolhida (cada roupa do look com a sua cor e o seu limite). Só lê refs: é estável. */
  const paint = useCallback((scene: ProvaScene | null) => {
    if (!scene) return;
    const { maps: m, parts, vertices } = lastMapsRef.current;
    const v = viewModeRef.current;
    scene.setStudio(v === "tecido" ? studioRef.current : null);
    scene.setArtVisible(v === "tecido");
    scene.setMapColors(v === "fio" ? null : garmentPaint(v, m, parts, vertices, washRef.current), colorRef.current, v === "fio");
  }, []);

  /** Põe na cena o corpo e a roupa de um "pronto" (da Prévia ou do Acabamento). Só lê refs: é estável. */
  const show = useCallback(
    (scene: ProvaScene, msg: ReadyMessage | FinishReadyMessage) => {
      scene.setBody(msg.body.positions, msg.body.indices, msg.seat ?? null, msg.body.cover);
      scene.setGarment(msg.garment.positions, msg.garment.indices, colorRef.current, msg.decals, msg.garment.uv, msg.parts, msg.garment.trim, liveArt(msg.art, artRef.current.worn, artRef.current.size));
      scene.setEdges(msg.edges.lines, msg.edges.owner);
      paint(scene);
    },
    [paint],
  );

  /** Descarta o Acabamento (calculando ou pronto); quem chama devolve a Prévia à cena se preciso. */
  const dropFinish = useCallback(() => {
    finishWatchRef.current?.settle();
    finishWorkerRef.current?.terminate();
    finishWorkerRef.current = null;
    finishReadyRef.current = null;
    finishShownRef.current = false;
    finishPausedRef.current = false;
    setFinishShown(false);
    setFinishPhase({ kind: "idle" });
  }, []);

  // Cena e Worker: criados uma vez, descartados ao sair da página.
  useEffect(() => {
    let disposed = false;
    /** O Worker parou (calado ou quebrado): encerra e oferece tentar de novo. */
    const lose = (worker: Worker, message: string) => {
      if (workerRef.current !== worker) return;
      watchRef.current?.settle();
      worker.terminate();
      workerRef.current = null;
      preparingRef.current = null;
      sceneRef.current?.stopMotion();
      setMotionState({ kind: "idle" });
      setStatus({ kind: "error", message, retry: true });
    };
    const onMessage = (worker: Worker) => (e: MessageEvent<FromWorker>) => {
      // Mensagem que já estava a caminho de um Worker encerrado.
      if (workerRef.current !== worker) return;
      const msg = e.data;
      if (msg.type === "ready" || msg.type === "motion-ready" || msg.type === "error") watchRef.current?.settle();
      else watchRef.current?.alive();
      const scene = sceneRef.current;
      if (msg.type === "ready") {
        sewingRef.current = false;
        // A cena carrega à parte: o último "pronto" fica guardado até ela existir.
        lastReadyRef.current = msg;
        previewRef.current = { positions: null, maps: null };
        // A Prova remontou: o movimento preparado era de outra roupa ou outro corpo.
        motionCacheRef.current = null;
        preparingRef.current = null;
        setMotionState({ kind: "idle" });
        lastMapsRef.current = { maps: null, fabricLimit: msg.fabricLimit, parts: msg.parts, vertices: msg.garment.positions.length / 3 };
        setMaps(null);
        setFabricLimit(msg.fabricLimit);
        setLookNotes(msg.lookNotes);
        setEdges(msg.edges);
        setSit(msg.sit);
        setSelected(null);
        setPreset(null);
        setRunCount((n) => n + 1);
        if (scene) show(scene, msg);
        setNotes({ skipped: msg.skipped, misses: msg.misses });
        // Com a grade aberta, a Prova de um tamanho fica montada e parada (a CPU é da grade).
        if (modeRef.current === "grade") {
          resumeRef.current = true;
          setStatus({ kind: "paused", time: 0, seamGap: Infinity });
        } else {
          setStatus({ kind: "running", time: 0, seamGap: Infinity });
          worker.postMessage({ type: "play" } satisfies ToWorker);
        }
      } else if (msg.type === "frame") {
        previewRef.current.positions = msg.positions;
        if (msg.maps) previewRef.current.maps = msg.maps;
        // Com o Acabado na tela, um quadro atrasado da Prévia (outra malha) fica de fora.
        if (finishShownRef.current) return;
        scene?.updateGarment(msg.positions);
        if (msg.maps) {
          lastMapsRef.current = { ...lastMapsRef.current, maps: msg.maps };
          setMaps({ summary: msg.maps.summary, fabricLimit: lastMapsRef.current.fabricLimit, ease: msg.maps.ease, crotch: msg.maps.crotch });
          // O desbotado da lavagem segue o esticamento: repinta como os mapas.
          if (viewModeRef.current === "pressao" || viewModeRef.current === "folga" || (viewModeRef.current === "tecido" && washRef.current)) paint(scene);
        }
        setStatus((s) => (s.kind === "paused" ? s : { kind: "running", time: msg.time, seamGap: msg.seamGap }));
      } else if (msg.type === "motion-progress") {
        if (msg.motion !== preparingRef.current) return;
        if (msg.frame) scene?.previewMotion(msg.frame.garment, msg.frame.body, msg.seat);
        setMotionState({ kind: "preparing", done: msg.done, total: msg.total });
      } else if (msg.type === "motion-ready") {
        if (msg.motion !== preparingRef.current) return;
        preparingRef.current = null;
        motionCacheRef.current = msg;
        // Pronto com o Acabado na tela (outra malha): fica guardado para o próximo Play.
        if (finishShownRef.current) return;
        scene?.playMotion(msg);
        setMotionState({ kind: "playing" });
      } else if (msg.type === "error") {
        preparingRef.current = null;
        setMotionState({ kind: "idle" });
        setStatus({ kind: "error", message: msg.message, retry: msg.retry });
      }
    };
    const spawn = () => {
      const worker = new Worker(new URL("../../lib/prova/prova.worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
      watchRef.current = watchWorker(() => lose(worker, WORKER_SILENT_MESSAGE));
      worker.onmessage = onMessage(worker);
      worker.onerror = () => lose(worker, WORKER_CRASH_MESSAGE);
      return worker;
    };
    spawnRef.current = spawn;
    spawn();
    import("./scene").then(({ ProvaScene }) => {
      if (disposed || !viewRef.current) return;
      const scene = new ProvaScene(viewRef.current);
      scene.setQuality(qualityRef.current);
      scene.setFabricPhoto(photoRef.current);
      sceneRef.current = scene;
      scene.onPick(setSelected);
      if (lastReadyRef.current) show(scene, lastReadyRef.current);
    });
    return () => {
      disposed = true;
      spawnRef.current = null;
      watchRef.current?.settle();
      workerRef.current?.terminate();
      workerRef.current = null;
      finishWatchRef.current?.settle();
      finishWorkerRef.current?.terminate();
      finishWorkerRef.current = null;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [paint, show]);

  // Trocar tamanho, tecido, pose ou o molde monta a Prova de novo; as capturas antigas
  // mostram outra roupa, então saem (a aprovação guarda uma configuração só).
  const setupKey = `${size}|${bodyKind}|${sex}|${fabric}|${pose}|${fabricChoice}|${heel}|${JSON.stringify(body)}|${JSON.stringify(conditions)}|${openKey}|${wash}|${cloth}|${look.map((i) => `${i.key}:${i.fabric}`).join(",")}`;
  const [capturedFor, setCapturedFor] = useState({ setupKey, doc, video: 0 });
  /** O vídeo 360° gravado (vai junto no pedido de aprovação). */
  const [video, setVideo] = useState<Blob | null>(null);
  if (capturedFor.setupKey !== setupKey || capturedFor.doc !== doc) {
    // O vídeo também mostra outra roupa: o painel recomeça (chave nova).
    setCapturedFor({ setupKey, doc, video: capturedFor.video + 1 });
    setCaptures([]);
    setCaptureNote(null);
    setVideo(null);
  }

  /** Grava a volta 360°: a simulação para durante a gravação (a roupa fica parada) e volta depois. */
  const [videoBusy, setVideoBusy] = useState(false);
  const recordVideo = async (type: string, onProgress: (f: number) => void) => {
    const scene = sceneRef.current;
    if (!scene) throw new Error("A Prova ainda está montando.");
    const worker = workerRef.current;
    const wasRunning = status.kind === "running";
    if (wasRunning) worker?.postMessage({ type: "pause" } satisfies ToWorker);
    setVideoBusy(true);
    try {
      return await scene.recordTurntable({
        seconds: VIDEO_SECONDS,
        fps: VIDEO_FPS,
        width: VIDEO_WIDTH,
        height: VIDEO_HEIGHT,
        bitrate: VIDEO_BITRATE,
        type,
        onProgress,
      });
    } finally {
      setVideoBusy(false);
      if (wasRunning && modeRef.current === "um") worker?.postMessage({ type: "play" } satisfies ToWorker);
    }
  };

  /** O vídeo de divulgação fica só no painel dele: não vira `video`, que é o que vai para a cliente. */
  const [promoBusy, setPromoBusy] = useState(false);
  // O 360° grava o canvas da cena: a divulgação no meio dele entraria no vídeo da cliente.
  const promoBlocked = promoBlock({ view, quality, busy: motionState.kind === "preparing" || finishPhase.kind === "running" || kitBusy || videoBusy, ready: status.kind === "running" || status.kind === "paused" });
  const recordPromo = async (type: string, onProgress: (f: number) => void, signal: AbortSignal) => {
    const scene = sceneRef.current;
    if (!scene) throw new Error("A Prova ainda está montando.");
    const worker = workerRef.current;
    const wasRunning = status.kind === "running";
    if (wasRunning) worker?.postMessage({ type: "pause" } satisfies ToWorker);
    setPromoBusy(true);
    try {
      return await scene.recordPromo({ seconds: VIDEO_SECONDS, fps: VIDEO_FPS, width: PROMO_WIDTH, height: PROMO_HEIGHT, bitrate: PROMO_BITRATE, type, signal, onProgress });
    } finally {
      setPromoBusy(false);
      if (wasRunning && modeRef.current === "um") worker?.postMessage({ type: "play" } satisfies ToWorker);
    }
  };

  const capture = (angles: Capture["angle"][]) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const shots = angles.map((angle) => ({ angle, dataUrl: scene.capture(angle) }));
    const { list, dropped } = addCaptures(captures, shots);
    setCaptures(list);
    setCaptureNote(dropped > 0 ? `${dropped === 1 ? "Uma imagem ficou" : `${dropped} imagens ficaram`} de fora (até 4, de até 150 KB).` : null);
  };

  const videoPanelRef = useRef<VideoPanelHandle>(null);
  const approvalRef = useRef<HTMLDivElement>(null);

  /** Kit de aprovação: frente, costas e lado (no lugar das capturas de antes) e o vídeo 360°. */
  // Sempre na vista Tecido (com a lavagem): é o que a cliente vê. A pintura é síncrona e a captura
  // desenha na hora, então não há quadro a esperar; durante o vídeo, os quadros novos pintam pela
  // vista do ref, que fica no Tecido até o fim. Depois, a vista de antes volta.
  const buildKit = async (): Promise<KitResult | null> => {
    const scene = sceneRef.current;
    if (!scene) return null;
    const before = viewModeRef.current;
    setKitBusy(true);
    if (before !== KIT_VIEW) {
      viewModeRef.current = KIT_VIEW;
      paint(scene);
      setView(KIT_VIEW);
    }
    try {
      const { list, dropped } = kitCaptures(KIT_ANGLES.map((angle) => ({ angle, dataUrl: scene.capture(angle) })));
      setCaptures(list);
      setCaptureNote(null);
      const panel = videoPanelRef.current;
      const video = !panel?.supported ? "sem-suporte" : (await panel.record()) ? "ok" : "erro";
      return { captured: list.length, dropped, video };
    } finally {
      if (before !== KIT_VIEW) setView(before);
      setKitBusy(false);
    }
  };

  /** Kit pronto: o "Gerar link" vem para a tela, com o foco nele. */
  const showApproval = () => {
    const submit = approvalRef.current?.querySelector<HTMLButtonElement>("[data-approval-submit]");
    submit?.scrollIntoView({ block: "center", behavior: "smooth" });
    submit?.focus({ preventScroll: true });
  };

  // Trocar tamanho, tecido, pose ou o look monta a Prova de novo.
  useEffect(() => {
    colorRef.current = color;
    const worker = workerRef.current ?? spawnRef.current?.();
    if (!worker) return;
    // Outra roupa ou outro corpo: o Acabamento era da configuração de antes.
    dropFinish();
    sewingRef.current = true;
    setStatus({ kind: "loading" });
    const measurements = measurementsBySize[size] ?? {};
    worker.postMessage({
      type: "init",
      setup: { doc: sewn, size, measurements, fabric, fabricTuning, pose, body, conditions: bodyConditions, bodyKind, sex, layer, extras, openZippers },
    } satisfies ToWorker);
    watchRef.current?.expect();
  }, [sewn, size, fabric, fabricTuning, pose, body, bodyConditions, bodyKind, sex, measurementsBySize, color, layer, extras, openZippers, dropFinish]);

  // Só as estampas mudaram: a roupa da tela recebe a arte nova. Com o molde mudando junto, a arte espera a costura (`show`).
  useEffect(() => {
    artRef.current = { worn, size };
    const msg = finishShownRef.current ? finishReadyRef.current : lastReadyRef.current;
    if (msg && !sewingRef.current) sceneRef.current?.setArt(liveArt(msg.art, worn, size));
  }, [worn, size]);

  // A foto do tecido (ou a volta ao mesclado) muda só o material, não a simulação.
  useEffect(() => {
    photoRef.current = photo;
    sceneRef.current?.setFabricPhoto(photo);
  }, [photo]);

  // A borda escolhida (pelo clique ou pela lista) fica destacada na roupa.
  useEffect(() => {
    sceneRef.current?.setSelected(selected);
  }, [selected]);

  const applied = (next: PatternDocument, text: string) => {
    // Na tela dividida o molde volta pelo editor (vira o doc da página): mudar aqui remontaria duas vezes.
    if (saveMode.kind !== "editor") setWork({ source: sourceDoc, doc: next });
    setSelected(null);
    setPreset(null);
    setNotice(text);
    rememberEase(next);
  };
  const rememberEase = (next: PatternDocument) =>
    setEaseBefore(maps && maps.ease.length > 0 ? { doc: next, size, cloth, run: runCount, readings: maps.ease } : null);

  // Ver antes de salvar: o ajuste entra só na tela; a barra "Ajuste em prova" salva ou desfaz.
  const previewed = (next: PatternDocument, message: string, text: string, adjustment: FittingAdjustment) => {
    setPending({ source: sourceDoc, ...addPreview(pendingNow, doc, message, adjustment) });
    setPendingError(null);
    applied(next, text);
  };
  const pendingMessage = pendingNow ? joinPending(pendingNow) : "";
  const savePending = async () => {
    if (!pendingNow || saveMode.kind !== "save") return;
    setPendingBusy(true);
    setPendingError(null);
    const saved = await saveMode.onSave(doc, pendingMessage + (saveMode.unsaved ? " (com as alterações do editor)" : ""));
    setPendingBusy(false);
    if (!saved.ok) return setPendingError(saved.error);
    setPending(null);
    setNotice(`Versão ${saved.version} salva: ${pendingMessage.replace(/^Prova: /, "")}.`);
  };
  /** Volta ao molde de antes dos ajustes: o próximo ajuste (e o próximo pedido) parte sempre da versão salva. */
  const leavePending = (text: string) => {
    if (!pendingNow) return;
    setWork({ source: sourceDoc, doc: pendingNow.before });
    setPending(null);
    setPendingError(null);
    setRequestLocked(false);
    setSelected(null);
    setPreset(null);
    setNotice(text);
    rememberEase(pendingNow.before);
  };
  const undoPending = () => leavePending("Ajuste desfeito: a Prova voltou ao molde salvo.");
  const requester = saveMode.kind === "save" || saveMode.kind === "request" ? saveMode.request : undefined;
  const requestSent = (count: number) =>
    leavePending(`Pedido enviado à modelista: ${count === 1 ? "1 ajuste" : `${count} ajustes`}. A Prova voltou à versão ${requester?.version ?? "salva"} do molde.`);
  /** O que fazer com o ajuste em prova antes de usar a versão salva. */
  const settlePending = saveMode.kind === "request" ? "Peça à modelista ou desfaça o ajuste em prova" : "Salve ou desfaça o ajuste em prova";
  // O link de aprovação sai da versão salva: com ajuste em prova, salve ou desfaça antes.
  const approvalNow = approval && pendingNow ? { ...approval, blocked: `${settlePending} antes de pedir aprovação.` } : approval;
  const adjustFromEase = (region: EaseRegion, s: EaseSuggestion) => {
    const name = EASE_REGION_AT[region];
    const local = s.at.some((t) => t !== null);
    setSelected(null);
    setNotice(null);
    setPreset({
      id: Date.now(),
      edges: s.edges,
      mm: s.mmPerEdge,
      at: s.at,
      place: local ? name : undefined,
      note:
        `${EASE_REGION_PT[region]}: ${s.delta > 0 ? "alargar" : "estreitar"} ${formatCm(Math.round(Math.abs(s.delta)))} cm na volta. ` +
        `As bordas abaixo passam ${s.crossings} vezes pela volta (contando o outro lado e o par), então cada uma se move ${formatCm(Math.abs(s.mmPerEdge))} cm. ` +
        (local
          ? `Marcado "só na altura ${name}", só aquele trecho se move; sem marcar, a peça muda também acima e abaixo e outras regiões podem mudar junto. `
          : `A borda inteira se move: a peça muda também acima e abaixo ${name}, e outras regiões podem mudar junto. `) +
        "Depois de aplicar, a Prova mostra a folga de antes e de depois em cada região.",
    });
  };

  // Trocar a qualidade refaz os materiais da roupa e repinta (não remonta a Prova).
  useEffect(() => {
    qualityRef.current = quality;
    sceneRef.current?.setQuality(quality);
    paint(sceneRef.current);
  }, [quality, paint]);

  // O estúdio só muda a luz e o fundo.
  useEffect(() => {
    studioRef.current = studio;
    if (viewModeRef.current === "tecido") sceneRef.current?.setStudio(studio);
  }, [studio]);

  // Trocar a lavagem só repinta.
  useEffect(() => {
    washRef.current = wash === "crua" ? null : { id: wash, fabricHex: FABRIC_COLOR[fabric] };
    paint(sceneRef.current);
  }, [wash, fabric, paint]);

  // Trocar a vista só repinta (não remonta a Prova).
  useEffect(() => {
    viewModeRef.current = view;
    paint(sceneRef.current);
  }, [view, paint]);

  const changeMode = (next: Mode) => {
    if (next === mode) return;
    modeRef.current = next;
    setMode(next);
    const worker = workerRef.current;
    if (next === "grade") {
      if (view === "fio") setView("tecido");
      // A grade usa a CPU toda: o Acabamento em andamento para (sem soltar a Prévia, que volta ao sair
      // da grade se ele a tinha parado); o pronto fica guardado, com a Prévia na cena.
      const finishPaused = finishWorkerRef.current !== null && finishPausedRef.current;
      if (finishWorkerRef.current) dropFinish();
      if (finishShownRef.current) showPreview();
      resumeRef.current = finishPaused || status.kind === "running";
      if (status.kind === "running") {
        worker?.postMessage({ type: "pause" } satisfies ToWorker);
        setStatus({ kind: "paused", time: status.time, seamGap: status.seamGap });
      }
      return;
    }
    if (resumeRef.current && status.kind === "paused") {
      worker?.postMessage({ type: "play" } satisfies ToWorker);
      setStatus({ ...status, kind: "running" });
    }
    resumeRef.current = false;
  };

  const togglePlay = () => {
    const worker = workerRef.current;
    if (!worker) return;
    if (status.kind === "running") {
      worker.postMessage({ type: "pause" } satisfies ToWorker);
      setStatus({ kind: "paused", time: status.time, seamGap: status.seamGap });
    } else if (status.kind === "paused") {
      worker.postMessage({ type: "play" } satisfies ToWorker);
      setStatus({ ...status, kind: "running" });
    }
  };
  /** Play do movimento: toca o já preparado ou pede ao Worker (a simulação para enquanto prepara). */
  const playMotion = () => {
    const worker = workerRef.current;
    if (!worker || status.kind === "loading" || status.kind === "error" || finishPhase.kind === "running") return;
    // O movimento é calculado na Prévia: com o Acabado na tela, ela volta.
    if (finishShownRef.current) showPreview();
    if (status.kind === "running") setStatus({ kind: "paused", time: status.time, seamGap: status.seamGap });
    const cached = motionCacheRef.current;
    if (cached && cached.motion === motion) {
      sceneRef.current?.playMotion(cached);
      setMotionState({ kind: "playing" });
      return;
    }
    worker.postMessage({ type: "motion", motion } satisfies ToWorker);
    watchRef.current?.expect();
    preparingRef.current = motion;
    setMotionState({ kind: "preparing", done: 0, total: 0 });
  };
  const stopMotion = () => {
    if (motionState.kind === "preparing") {
      workerRef.current?.postMessage({ type: "motion-stop" } satisfies ToWorker);
      watchRef.current?.settle();
    }
    preparingRef.current = null;
    sceneRef.current?.stopMotion();
    setMotionState({ kind: "idle" });
  };
  const chooseMotion = (next: MotionId) => {
    if (motionState.kind !== "idle") stopMotion();
    setMotion(next);
  };
  const settled = (status.kind === "running" || status.kind === "paused") && status.time >= MOTION_SETTLE_S;
  // A roupa assentou: costuras fechadas e o tempo do movimento (a folga por região só vale daí em diante).
  // Com o Acabado na tela, quem vale é ele (já simulado até o fim), e não a Prévia parada por baixo.
  const easeSettled = finishShown
    ? finishPhase.kind === "done" && finishPhase.seamGap < 1
    : settled && (status.kind === "running" || status.kind === "paused") && status.seamGap < 1;
  // Configuração da Prova que vai com a prova virtual (o que as capturas mostram).
  const limbsCut = Object.values(conditions.limbs ?? {}).filter((n) => n !== undefined && n < LIMB_WHOLE).length;
  const virtualSetup: VirtualFittingSetup = {
    body: bodyKind,
    sex,
    pose,
    fabric: resolved.name,
    heel,
    changed: Object.keys(body).length,
    ...(estimateLines.length > 0 ? { estimated: true } : {}),
    ...(conditions.belly ? { belly: conditions.belly } : {}),
    ...(limbsCut ? { limbsCut } : {}),
    ...(look.length > 1 ? { look: look.length - 1 } : {}),
    ...(washable(fabric) && !photo ? { wash: WASHES.find((w) => w.id === wash)?.name ?? wash } : {}),
    ...(doc.shrinkage ? { cloth } : {}),
  };
  const easeSameDoc = useMemo(() => easeBefore !== null && onlyPrintsDiffer(easeBefore.doc, doc), [easeBefore, doc]);
  const easeEffect =
    easeBefore && easeSameDoc && easeBefore.size === size && easeBefore.cloth === cloth && runCount > easeBefore.run && easeSettled && maps
      ? easeChanges(easeBefore.readings, maps.ease)
      : null;

  /** A configuração de agora, como o Worker recebe. */
  const setupNow = (): ProvaSetup => ({
    doc: sewn,
    size,
    measurements: measurementsBySize[size] ?? {},
    fabric,
    fabricTuning,
    pose,
    body,
    conditions: bodyConditions,
    bodyKind,
    sex,
    layer,
    extras,
    openZippers,
  });

  const restart = () => {
    dropFinish();
    const worker = workerRef.current ?? spawnRef.current?.();
    worker?.postMessage({ type: "init", setup: setupNow() } satisfies ToWorker);
    watchRef.current?.expect();
    setStatus({ kind: "loading" });
  };

  /** Mostra o Acabado: a Prévia fica parada por baixo. */
  const showFinished = () => {
    const msg = finishReadyRef.current;
    if (!msg) return;
    // O movimento é da malha da Prévia: para antes de trocar a roupa (a volta da cena escreve as posições dela).
    preparingRef.current = null;
    workerRef.current?.postMessage({ type: "motion-stop" } satisfies ToWorker);
    sceneRef.current?.stopMotion();
    setMotionState({ kind: "idle" });
    workerRef.current?.postMessage({ type: "pause" } satisfies ToWorker);
    setStatus((s) => (s.kind === "running" ? { ...s, kind: "paused" } : s));
    finishShownRef.current = true;
    setFinishShown(true);
    lastMapsRef.current = { maps: msg.maps, fabricLimit: msg.fabricLimit, parts: msg.parts, vertices: msg.garment.positions.length / 3 };
    setMaps({ summary: msg.maps.summary, fabricLimit: msg.fabricLimit, ease: msg.maps.ease, crotch: msg.maps.crotch });
    setFabricLimit(msg.fabricLimit);
    setEdges(msg.edges);
    setSelected(null);
    const scene = sceneRef.current;
    if (scene) show(scene, msg);
  };

  /** Volta a Prévia à cena, como ela estava (o último quadro e os últimos mapas); continua parada. */
  const showPreview = () => {
    finishShownRef.current = false;
    setFinishShown(false);
    const msg = lastReadyRef.current;
    if (!msg) return;
    const { positions, maps: m } = previewRef.current;
    lastMapsRef.current = { maps: m, fabricLimit: msg.fabricLimit, parts: msg.parts, vertices: msg.garment.positions.length / 3 };
    setMaps(m ? { summary: m.summary, fabricLimit: msg.fabricLimit, ease: m.ease, crotch: m.crotch } : null);
    setFabricLimit(msg.fabricLimit);
    setEdges(msg.edges);
    setSelected(null);
    const scene = sceneRef.current;
    if (!scene) return;
    show(scene, msg);
    if (positions) scene.updateGarment(positions);
  };

  /** Acabar: um Worker só para o Acabamento, na malha fina; a Prévia para enquanto ele calcula. */
  const startFinish = () => {
    if (status.kind === "loading" || status.kind === "error" || motionState.kind !== "idle") return;
    if (finishShownRef.current) showPreview();
    dropFinish();
    const worker = new Worker(new URL("../../lib/prova/prova.worker.ts", import.meta.url), { type: "module" });
    finishWorkerRef.current = worker;
    if (status.kind === "running") {
      finishPausedRef.current = true;
      workerRef.current?.postMessage({ type: "pause" } satisfies ToWorker);
      setStatus({ kind: "paused", time: status.time, seamGap: status.seamGap });
    }
    setFinishPhase({ kind: "running", time: 0, total: FINISH_TIME, elapsed: 0 });
    const stop = () => {
      watch.settle();
      worker.terminate();
      if (finishWorkerRef.current === worker) finishWorkerRef.current = null;
    };
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      if (finishWorkerRef.current !== worker) return;
      watch.alive();
      const msg = e.data;
      if (msg.type === "finish-progress") {
        setFinishPhase({ kind: "running", time: msg.time, total: msg.total, elapsed: msg.elapsed });
      } else if (msg.type === "finish-ready") {
        stop();
        finishPausedRef.current = false;
        finishReadyRef.current = msg;
        setFinishPhase({ kind: "done", seconds: msg.seconds, seamGap: msg.seamGap });
        showFinished();
      } else if (msg.type === "error") {
        stop();
        setFinishPhase({ kind: "error", message: msg.message });
      }
    };
    const lose = (message: string) => {
      if (finishWorkerRef.current !== worker) return;
      stop();
      setFinishPhase({ kind: "error", message });
    };
    const watch = watchWorker(() => lose("O Acabamento parou de responder e foi encerrado. Tente de novo."));
    finishWatchRef.current = watch;
    worker.onerror = () => lose("O Acabamento parou no meio (o navegador pode ter ficado sem memória). Tente de novo.");
    worker.postMessage({ type: "finish", setup: setupNow() } satisfies ToWorker);
    watch.expect();
  };

  /** Cancela o Acabamento em andamento; a Prévia volta a rodar se foi ele que a parou. */
  const cancelFinish = () => {
    const resume = finishPausedRef.current;
    dropFinish();
    if (resume) {
      workerRef.current?.postMessage({ type: "play" } satisfies ToWorker);
      setStatus((s) => (s.kind === "paused" ? { ...s, kind: "running" } : s));
    }
  };

  const chooseFinishView = (finished: boolean) => {
    if (finished === finishShownRef.current) return;
    if (finished) showFinished();
    else showPreview();
  };

  const stage = (
    <>
      {mode === "grade" && <GradeView doc={sewn} worn={worn} cloth={doc.shrinkage ? cloth : undefined} measurementsBySize={measurementsBySize} estimatedBySize={estimatedBySize} fabric={fabric} pose={pose} bodyKind={bodyKind} sex={sex} color={color} view={view === "fio" ? "tecido" : view} layer={layer} extras={extras} quality={quality} />}
      <div
        ref={viewRef}
        className={`${mode === "grade" ? "hidden" : "relative"} h-[var(--prova-altura,50vh)] min-h-[var(--prova-minimo,18rem)] overflow-hidden rounded-lg border border-tinta/15 bg-papel ${split ? "lg:h-[calc(100vh-15rem)]" : "lg:h-[calc(100vh-10rem)]"}`}
      >
        {status.kind === "loading" && (
          <p className="absolute inset-x-0 top-3 text-center text-xs text-tinta-suave" role="status">
            Montando a Prova…
          </p>
        )}
        {finishShown && (
          <p className="absolute left-3 top-3 rounded bg-tinta px-2 py-0.5 text-[11px] text-papel" data-finish-badge>
            Acabado
          </p>
        )}
        {doc.shrinkage && (
          <p className="absolute bottom-3 left-3 rounded bg-white/90 px-2 py-0.5 text-[11px] text-tinta-suave" data-cloth-badge={cloth}>
            {clothStateText(cloth)[0]!.toUpperCase() + clothStateText(cloth).slice(1)}
          </p>
        )}
        <CenterViewButton onClick={() => sceneRef.current?.resetView()} />
      </div>
    </>
  );

  const controls = (
      <aside className="space-y-4" aria-label="Controles da Prova">
        {/* Com o vídeo de divulgação sendo montado, nada mais mexe na cena. */}
        <fieldset disabled={promoBusy} className="min-w-0 space-y-4">
        <div className={`${ui.card} space-y-3 p-4`}>
          <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Provar">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                data-mode={m.id}
                className={`rounded-md border px-2 py-1.5 text-sm ${mode === m.id ? "border-tinta bg-tinta text-papel" : "border-tinta/20 hover:bg-papel-escuro"}`}
                onClick={() => changeMode(m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>
          {doc.shrinkage && (
            <fieldset className="text-xs" data-cloth={cloth}>
              <legend className="font-medium">Encolhimento</legend>
              <div className="mt-1 grid grid-cols-2 gap-1" role="radiogroup" aria-label="Encolhimento">
                {CLOTH_STATES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={cloth === s.id}
                    data-cloth-state={s.id}
                    className={`rounded-md border px-2 py-1.5 ${cloth === s.id ? "border-tinta bg-tinta text-papel" : "border-tinta/20 hover:bg-papel-escuro"}`}
                    onClick={() => setClothChosen(s.id)}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-tinta-suave" data-cloth-note>
                {clothStateNote(doc, cloth)}
              </p>
            </fieldset>
          )}
          {clothWarnings.map((w) => (
            <p key={w} className="rounded-md border border-linha/30 bg-linha/5 px-3 py-2 text-xs" role="status" data-cloth-warning>
              {w}
            </p>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <label className={`block text-xs ${bodyKind === "makehuman" ? "" : "col-span-2"}`}>
              <span className="font-medium">Corpo</span>
              <select className={`${ui.input} text-sm`} value={bodyKind} onChange={(e) => setBodyKind(e.target.value as BodyKind)} data-body-kind>
                {BODY_KIND_OPTIONS.map((k) => (
                  <option key={k.id} value={k.id} title={k.hint}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
            {bodyKind === "makehuman" && (
              <label className="block text-xs">
                <span className="font-medium">Base</span>
                <select className={`${ui.input} text-sm`} value={sex} onChange={(e) => setSex(e.target.value as BodySex)} data-body-sex>
                  {BODY_SEX_OPTIONS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="block text-xs">
            <span className="font-medium">Tamanho</span>
            <select className={`${ui.input} text-sm`} value={size} onChange={(e) => setSize(e.target.value)} disabled={mode === "grade"}>
              {doc.sizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                  {s === doc.baseSize ? " (base)" : ""}
                </option>
              ))}
            </select>
          </label>
          {mode === "um" && estimateLines.length > 0 && (
            <details className="rounded-md border border-dashed border-tinta/30 bg-papel px-3 py-2 text-xs" data-body-estimated>
              <summary className="cursor-pointer">
                <strong className="font-medium">Corpo estimado</strong>: nem todas as medidas foram tiradas de um corpo
              </summary>
              <ul className="mt-1.5 space-y-1 text-tinta-suave">
                {estimateLines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </details>
          )}
          {mode === "um" && notes.misses.length > 0 && (
            <p className="rounded-md border border-linha/30 bg-linha/5 px-3 py-2 text-xs" role="alert" data-body-misses>
              O corpo realista não chegou a estas medidas: {bodyMissText(notes.misses)}. A folga mostrada é contra o corpo que
              saiu, não contra a medida pedida. Para conferir a medida, use o corpo Manequim.
            </p>
          )}
          <label className="block text-xs">
            <span className="font-medium">Tecido</span>
            <select className={`${ui.input} text-sm`} value={fabricChoice} onChange={(e) => setFabricChoice(e.target.value)} data-fabric-select>
              {fabricOptions.length > 0 && (
                <optgroup label="Tecidos da confecção">
                  {fabricOptions.map((o) => (
                    <option key={o.id} value={optionChoice(o.id)}>
                      {o.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Biblioteca">
                {PRESET_OPTIONS.map((f) => (
                  <option key={f.id} value={presetChoice(f.id)}>
                    {f.name}
                  </option>
                ))}
              </optgroup>
            </select>
            {fabricChoice.startsWith("o:") && (
              <span className="mt-1 block text-[11px] text-tinta-suave" data-fabric-note>
                Comportamento de {FABRIC_NAME[fabric]}
                {fabricTuning && Object.keys(fabricTuning).length > 0 ? ", ajustado pelo cadastro" : ""}
                {fabricTuning?.bendingLengthMm !== undefined ? ", com o caimento medido na régua" : ""}
                {photo ? `; com a foto do tecido (${formatCm(photo.cm * 10)} cm)` : pendingId ? "; buscando a foto…" : ""}.
              </span>
            )}
          </label>
          <label className="block text-xs">
            <span className="font-medium">Pose</span>
            <select className={`${ui.input} text-sm`} value={pose} onChange={(e) => setPose(e.target.value as PoseId)} data-pose-select>
              {POSE_OPTIONS.map((p) => (
                <option key={p.id} value={p.id} title={p.hint}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            <span className="font-medium">Calçado</span>
            <select className={`${ui.input} text-sm`} value={heel} onChange={(e) => setHeel(Number(e.target.value))} data-heel-select>
              {HEEL_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {heelName(h)}
                </option>
              ))}
            </select>
          </label>
          {washable(fabric) && (
            <label className="block text-xs">
              <span className="font-medium">Lavagem</span>
              <select
                className={`${ui.input} text-sm`}
                value={wash}
                disabled={!!photo}
                onChange={(e) => setWashChosen(e.target.value as WashId)}
                data-wash-select
              >
                {WASHES.map((w) => (
                  <option key={w.id} value={w.id} title={w.hint}>
                    {w.name}
                  </option>
                ))}
              </select>
              {photo && <span className="mt-1 block text-[11px] text-tinta-suave">Com a foto do tecido, a cor vem da foto.</span>}
            </label>
          )}
          {zippers.length > 0 && (
            <fieldset className="space-y-1 text-xs" data-zippers>
              <legend className="font-medium">Abrir o zíper</legend>
              {zippers.map((z) => (
                <label key={z.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={openZippers.includes(z.id)}
                    onChange={(e) => setOpenChosen((prev) => (e.target.checked ? [...prev, z.id] : prev.filter((id) => id !== z.id)))}
                    data-zipper-open={z.id}
                  />
                  {/* O estado ao lado diz o que a caixa diz: desmarcada é fechado. */}
                  <span>
                    {z.label} <span className="text-tinta-suave">· {openZippers.includes(z.id) ? "aberto" : "fechado"}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="block text-xs">
            <span className="font-medium">Qualidade</span>
            <select
              className={`${ui.input} text-sm`}
              value={quality}
              data-quality={quality}
              onChange={(e) => setChosenQuality(e.target.value as RenderQuality)}
            >
              {QUALITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </select>
          </label>
          {mode === "um" && (
            <div className="space-y-2 border-t border-tinta/10 pt-3 text-xs" data-motion={motionState.kind}>
              <label className="block">
                <span className="font-medium">Movimento</span>
                <select
                  className={`${ui.input} text-sm`}
                  value={motion}
                  onChange={(e) => chooseMotion(e.target.value as MotionId)}
                  data-motion-select
                >
                  {MOTION_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id} title={m.hint}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              {motionState.kind === "idle" ? (
                <button type="button" className={`${ui.buttonAccentSm} w-full`} onClick={playMotion} disabled={!settled || finishPhase.kind === "running"} data-motion-play>
                  ▶ Play
                </button>
              ) : (
                <button type="button" className={`${ui.buttonGhost} w-full`} onClick={stopMotion} data-motion-stop>
                  ■ Parar
                </button>
              )}
              {motionState.kind === "preparing" && (
                <div className="space-y-1" role="status" aria-live="polite">
                  <p>{motionProgressText(motionState.done, motionState.total)}</p>
                  <div className="h-1.5 overflow-hidden rounded-full bg-tinta/10">
                    <div
                      className="h-full bg-linha transition-[width]"
                      style={{ width: `${motionState.total > 0 ? Math.round((motionState.done / motionState.total) * 100) : 0}%` }}
                    />
                  </div>
                  <p className="text-tinta-suave">Você já vê o movimento se formando, mais devagar. Quando terminar, ele toca liso, em volta.</p>
                </div>
              )}
              {motionState.kind === "idle" && !settled && status.kind !== "error" && (
                <p className="text-tinta-suave">Espere a roupa assentar para o Play.</p>
              )}
            </div>
          )}
          {mode === "um" && (
            <FinishPanel
              phase={finishPhase}
              shown={finishShown}
              disabled={status.kind === "loading" || status.kind === "error" || motionState.kind !== "idle"}
              onStart={startFinish}
              onCancel={cancelFinish}
              onShow={chooseFinishView}
            />
          )}
          <div className={`${mode === "grade" ? "hidden" : "grid"} grid-cols-2 gap-2`}>
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={togglePlay}
              disabled={(status.kind !== "running" && status.kind !== "paused") || motionState.kind !== "idle" || finishPhase.kind === "running" || finishShown}
            >
              {status.kind === "paused" ? "Continuar" : "Pausar"}
            </button>
            <button type="button" className={ui.buttonGhost} onClick={restart} disabled={status.kind === "loading"}>
              Recomeçar
            </button>
          </div>
        </div>

        {mode === "um" && (
          <BodyPanel
            table={table}
            overrides={body}
            conditions={conditions}
            onChange={setBody}
            bodyType={bodyHere?.type ?? ""}
            onBodyType={setBodyType}
            tableEstimated={estimatedBySize?.[size]}
            approx={approx}
            onConditions={setConditions}
            heel={heel}
            library={bodyLibrary}
            onLoadSaved={loadSavedBody}
            disabled={status.kind === "loading"}
            kind={bodyKind}
          />
        )}

        {lookOptions.length > 0 && (
          <LookPanel look={look} options={lookOptions} mainFabric={fabric} onChange={setLook} disabled={status.kind === "loading"} />
        )}

        <div className={`${ui.card} space-y-3 p-4`}>
          <fieldset>
            <legend className="text-xs font-medium">Ver</legend>
            <div className={`mt-1 grid gap-1 ${mode === "grade" ? "grid-cols-3" : "grid-cols-4"}`} role="radiogroup" aria-label="Ver">
              {VIEWS.filter((v) => mode === "um" || v.id !== "fio").map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={view === v.id}
                  data-view={v.id}
                  className={`rounded-md border px-2 py-1.5 text-sm disabled:opacity-60 ${view === v.id ? "border-tinta bg-tinta text-papel" : "border-tinta/20 hover:bg-papel-escuro"}`}
                  onClick={() => setView(v.id)}
                  disabled={kitBusy}
                >
                  {v.name}
                </button>
              ))}
            </div>
          </fieldset>
          {view === "tecido" && mode === "um" && <StudioPanel value={studio} onChange={setStudio} disabled={kitBusy} skin={bodyKind === "makehuman" && quality === "alta"} />}
          {view === "fio" && (
            <p className="text-xs text-tinta-suave" data-grain-note>
              Quadrados de 5 cm desenhados no tecido plano, com a seta no fio. Onde o quadrado vira losango, o tecido está enviesado; onde
              estica, está esticado.
            </p>
          )}
          {(view === "pressao" || view === "folga") && <Legend view={view} fabricLimit={fabricLimit} />}
          {(view === "pressao" || view === "folga") && mode === "um" && (
            <div className="space-y-1 text-xs" data-map-summary>
              {!maps ? (
                <p className="text-tinta-suave">Calculando o mapa…</p>
              ) : view === "pressao" ? (
                <>
                  <p data-high-stretch={maps.summary.highStretch.toFixed(4)}>
                    Pressão alta: {percent(maps.summary.highStretch)} ({percent(maps.summary.highStretch / maps.fabricLimit, 0)} do limite do
                    tecido); 98% da roupa fica abaixo disso.
                  </p>
                  <p data-near-limit={maps.summary.areaNearLimit.toFixed(4)}>
                    Área perto do limite (acima de 80%): {percent(maps.summary.areaNearLimit, 0)} da roupa.
                  </p>
                  {maps.summary.onFoot >= 0.005 && (
                    <p className="text-tinta-suave" data-on-foot={maps.summary.onFoot.toFixed(4)}>
                      A barra pousada no pé ({percent(maps.summary.onFoot, 0)} da roupa) fica fora destes números: ali o tecido sobra e se dobra.
                    </p>
                  )}
                  {pose === "sentada" && (
                    <p className="text-tinta-suave" data-sit-pressure-note>
                      Sentada, estes números exageram na virilha, porque o corpo da Prova não cede. Para saber se a roupa senta, veja Folga.
                    </p>
                  )}
                </>
              ) : (
                <>
                  {pose === "sentada" ? (
                    <SitPanel reading={sit} />
                  ) : (
                    <EasePanel
                      readings={maps.ease}
                      crotch={maps.crotch}
                      targets={targets}
                      onTarget={setTarget}
                      onAdjust={adjustFromEase}
                      settling={!easeSettled}
                      standing={pose === "em-pe"}
                    />
                  )}
                  <p data-clearance={`${maps.summary.minClearance.toFixed(1)}-${maps.summary.maxClearance.toFixed(1)}`}>
                    Distância até o corpo: de {formatCm(maps.summary.minClearance)} a {formatCm(maps.summary.maxClearance)} cm.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {mode === "grade" ? (
          <p className="text-xs text-tinta-suave" data-grade-note>
            Cada tamanho veste o manequim com as medidas da sua linha na tabela. Para ajustar o molde, capturar imagens ou pedir aprovação,
            volte para Um tamanho.
          </p>
        ) : (
          <>
        {!split && (
        <CapturesPanel
          captures={captures}
          onCapture={capture}
          onRemove={(i) => {
            setCaptures(captures.filter((_, k) => k !== i));
            setCaptureNote(null);
          }}
          disabled={status.kind !== "running" && status.kind !== "paused"}
          note={captureNote}
          viewWarning={captureViewWarning(view)}
        >
          {approvalNow && !approvalNow.blocked && (
            // Chaves distintas entre irmãos: com a mesma chave (a do vídeo) no kit e no registro da prova virtual,
            // o React deixava cópias antigas ao trocar a roupa e o "Montar kit de aprovação" aparecia repetido.
            <ApprovalKit
              key={`kit-${capturedFor.video}`}
              build={buildKit}
              onReady={showApproval}
              disabled={status.kind !== "running" && status.kind !== "paused"}
            />
          )}
          {approvalNow && (
            <div ref={approvalRef}>
              <ApprovalRequest requester={approvalNow} settings={{ size, fabric: resolved.name, pose, ...(doc.shrinkage ? { cloth } : {}), ...(washable(fabric) && !photo ? { wash } : {}) }} captures={captures} video={video} />
            </div>
          )}
          {catalogPhoto && <CatalogPhotoRequest requester={catalogPhoto} captures={captures} />}
          {virtualFitting && (
            <VirtualFittingRequest
              key={`prova-virtual-${capturedFor.video}`}
              requester={virtualFitting}
              captures={captures}
              video={video}
              size={size}
              setup={virtualSetup}
              easeNote={pose === "sentada" ? sitNoteFrom(sit) : pose === "em-pe" && easeSettled && maps ? easeNoteFrom(maps.ease, maps.crotch) : ""}
              blocked={pendingNow ? `${settlePending} antes de registrar: o diário guarda uma versão salva do molde.` : null}
            />
          )}
        </CapturesPanel>
        )}

        {!split && (
        <VideoPanel
          key={capturedFor.video}
          ref={videoPanelRef}
          record={recordVideo}
          fileName={(type) => videoFileName("prova", size, type)}
          disabled={status.kind !== "running" && status.kind !== "paused"}
          onChange={setVideo}
        />
        )}

        <AdjustPanel
          doc={doc}
          worn={worn}
          washed={cloth === "lavada" ? doc.shrinkage : undefined}
          edges={edges?.list ?? []}
          selected={selected}
          onSelect={(i) => {
            setPreset(null);
            setSelected(i);
          }}
          mode={saveMode}
          onApplied={applied}
          onPreview={saveMode.kind === "save" || saveMode.kind === "request" ? previewed : undefined}
          preset={preset}
          disabled={status.kind === "loading" || status.kind === "error" || requestLocked}
        />
        {pendingNow && saveMode.kind === "request" && (
          <div className={`${ui.card} space-y-2 border-linha/40 p-4 text-xs`} data-adjust-pending>
            <p className="font-medium">Ajuste em prova, ainda não pedido</p>
            <p className="text-tinta-suave">{pendingMessage.replace(/^Prova: /, "")}</p>
            <RequestForm requester={saveMode.request} adjustments={pendingNow.adjustments} size={size} onLock={setRequestLocked} onSent={requestSent} />
            <button type="button" className={`${ui.buttonGhost} min-h-11 w-full`} onClick={undoPending} data-adjust-undo>
              Desfazer
            </button>
          </div>
        )}
        {pendingNow && saveMode.kind === "save" && (
          <div className={`${ui.card} space-y-2 border-linha/40 p-4 text-xs`} data-adjust-pending>
            <p className="font-medium">Ajuste em prova, ainda não salvo</p>
            <p className="text-tinta-suave">{pendingMessage.replace(/^Prova: /, "")}</p>
            {pendingError && (
              <p className={`${ui.error} text-xs`} role="alert">
                {pendingError}
              </p>
            )}
            {saveMode.extra}
            <div className="flex gap-2">
              <button type="button" className={`${ui.buttonPrimary} flex-1`} onClick={savePending} disabled={pendingBusy || requestLocked} data-adjust-save>
                {pendingBusy ? "Salvando…" : `Salvar como versão ${saveMode.nextVersion}`}
              </button>
              <button type="button" className={ui.buttonGhost} onClick={undoPending} disabled={pendingBusy} data-adjust-undo>
                Desfazer
              </button>
            </div>
            {saveMode.request && (
              <RequestForm
                secondary
                requester={saveMode.request}
                adjustments={pendingNow.adjustments}
                size={size}
                disabled={pendingBusy}
                onLock={setRequestLocked}
                onSent={requestSent}
              />
            )}
          </div>
        )}
        {notice && (
          <p className={`${ui.success} text-xs`} role="status" data-adjust-notice>
            {notice}
          </p>
        )}
        {easeEffect && (
          <div className={`${ui.card} space-y-1 p-4 text-xs`} data-ease-effect>
            <p className="font-medium">Efeito na folga</p>
            {easeEffect.length === 0 ? (
              <p className="text-tinta-suave">Nenhuma região mudou mais de {formatCm(EASE_TOLERANCE_MM)} cm.</p>
            ) : (
              <ul>
                {easeEffect.map((c) => (
                  <li key={c.region} className="tabular-nums" data-ease-change={c.region}>
                    {EASE_REGION_PT[c.region]}: {signedCm(c.before)} → {signedCm(c.after)} cm
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className={`${ui.card} space-y-2 p-4 text-xs`} role="status" aria-live="polite" data-prova-status={status.kind}>
          {status.kind === "loading" && <p>Montando o corpo e as peças…</p>}
          {(status.kind === "running" || status.kind === "paused") && (
            <>
              <p>
                {finishShown ? "Mostrando o Acabado · Prévia pausada" : status.kind === "paused" ? "Pausado" : "Simulando"} ·{" "}
                {status.time.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s
              </p>
              <p data-seam-gap={Number.isFinite(status.seamGap) ? status.seamGap.toFixed(2) : ""}>
                {!Number.isFinite(status.seamGap)
                  ? "Costurando…"
                  : status.seamGap < 1
                    ? "Costuras fechadas."
                    : `Costuras fechando: maior vão de ${formatCm(status.seamGap)} cm.`}
              </p>
            </>
          )}
          {status.kind === "error" && <p className="text-linha">{status.message}</p>}
          {status.kind === "error" && status.retry && (
            <button type="button" className={`${ui.buttonGhost} w-full`} onClick={restart} data-prova-retry>
              Tentar de novo
            </button>
          )}
          {lookNotes.map((n) => (
            <p key={n} className="text-tinta-suave" data-look-note>
              {n}
            </p>
          ))}
          {notes.skipped.length > 0 && (
            <p className="text-tinta-suave">Fora da Prova (sem posição no corpo): {notes.skipped.join(", ")}.</p>
          )}
        </div>
          </>
        )}
        <p className="text-xs text-tinta-suave">
          Arraste para girar; segure o botão do meio (ou o direito) e arraste para subir e descer; a roda ou dois dedos aproximam.{mode === "um" ? " Clique numa borda para ajustar o molde." : ""}
        </p>
        </fieldset>
        {!split && mode === "um" && (
          <PromoPanel
            key={`divulgacao-${capturedFor.video}`}
            record={recordPromo}
            fileName={(type) => promoFileName("prova", size, type)}
            blocked={promoBlocked}
          />
        )}
      </aside>
  );

  if (split) {
    return (
      <div className="min-w-0" data-prova-split>
        {stage}
        {controlsTarget && createPortal(controls, controlsTarget)}
      </div>
    );
  }
  // A cena fica presa no alto enquanto os controles rolam: em tela estreita eles
  // formam uma coluna longa, e trocar a vista lá embaixo tirava a cena da tela.
  // Só com altura para isso (celular deitado não) e fora da grade, que é longa.
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_18rem] lg:items-start">
      <div className={mode === "grade" ? "min-w-0" : "z-10 min-w-0 bg-papel top-0 [@media(min-height:36rem)]:sticky lg:top-4"} data-prova-stage>
        {stage}
      </div>
      {controls}
    </div>
  );
}
