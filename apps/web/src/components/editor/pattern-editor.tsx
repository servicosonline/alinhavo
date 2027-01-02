"use client";

import {
  addDart,
  addFinish,
  addImageFinish,
  alignPoints,
  movePieces,
  movePoints,
  moveSegment,
  outwardAt,
  removePoints,
  segmentStart,
  setCurveLength,
  type CurveLengthMode,
  addAntiTwistNotches,
  edgeNames,
  notchPairIssues,
  pairNotchAcrossSeam,
  realignNotchPair,
  setSeamEase,
  setSeamTolerance,
  unlinkNotch,
  SEAM_EASE_PRESETS,
  SEAM_TOLERANCE_PRESETS,
  addNotch,
  addRectPiece,
  addSeam,
  applyGrade,
  duplicatePiece,
  mirrorPiece,
  type MirrorAxis,
  addHole,
  addInternalLine,
  addParallelLine,
  anchorAt,
  parallelPiece,
  removeHole,
  removeInternalLine,
  setHoleDiameter,
  setInternalLineLabel,
  type AnchoredPoint,
  cutPieceByLine,
  joinPieces,
  nearestParam,
  spreadPiece,
  transferDart,
  applyShrinkage,
  undoShrinkage,
  blockBreakWarning,
  sizeRange,
  splitBlocks,
  BODY_ANCHORS,
  BODY_SIDES,
  FABRIC_ROLES,
  FABRIC_ROLE_PT,
  flipSeam,
  linearStep,
  pieceAtSize,
  removeDart,
  pruneImages,
  removeFinish,
  removeNotch,
  removeSeam,
  seamAt,
  updateDart,
  updateFinish,
  updateNotch,
  setCutPair,
  setFold,
  setGrainlineAngle,
  setPieceFabricRole,
  setInternal,
  setPlacement,
  setSegmentLength,
  type BodyAnchor,
  type BodyLeg,
  type BodySide,
  type FabricRole,
  type LabelInfo,
  type NewDart,
  type NewNotch,
  type PiecePlacement,
  type Seam,
  moveHandle,
  movePoint,
  removePiece,
  removePoint,
  renamePiece,
  seamAllowanceOutline,
  segmentLengths,
  setBaseSize,
  setEdgeSeamAllowance,
  setFinishImage,
  setPointGrading,
  setPointStepGrading,
  setSeamAllowance,
  setSizes,
  splitSegment,
  toggleCurve,
  moveArea,
  resizeArea,
  rotateArea,
  validatePattern,
  type PatternDocument,
  type Piece,
  type Point,
} from "@alinhavo/geometry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatCm } from "@/lib/units";
import Link from "next/link";
import { BrandSymbol } from "../brand-mark";
import { ModuleIcon, type ModuleIconName } from "../icons";
import { ui } from "../ui";
import { PatternCanvas, type CanvasHit, type DragKeys, type DragTarget, type EditorTool, type Selection } from "./canvas";
import { liveSelection, selectInBox, selectedPieces, selectedPoints, toggleSelection } from "@/lib/editor/selection";
import { lockAxis, snapDrag, snapTargets, type Guide } from "@/lib/editor/snap";
import { clearDraft, draftTime, type Draft, type DraftSlot } from "@/lib/editor/draft";
import { comparePieces, restoredMessage } from "@/lib/editor/versions";
import { sameDocument } from "@/lib/prova/handoff";
import { CurveLength, MoveControl, PiecesInspector, PointsInspector } from "./quick-move";
import { VersionsPanel, type Compared, type VersionSource } from "./versions-panel";
import { useDraft } from "./use-draft";
import { piecePath } from "./svg-path";
import { measureReading, measureText, nextPicks, type MeasurePick } from "@/lib/editor/measure";
import { looseAlerts } from "@/lib/editor/loose-alerts";
import { formatSmall, notchPairAlerts, notchPairState, offWord, openSeamAlerts, seamFromHere, seamNumber } from "@/lib/editor/seam-alerts";
import { fabricHasShrinkage, fieldsMatchFabric, parseShrinkageFields, shrinkageAppliedText, shrinkageDefaults, shrinkageWarnings, type EditorFabric } from "@/lib/editor/shrinkage";
import { InternalsPanel, ParallelLineControl } from "./internals-panel";
import { SpreadControl } from "./spread-panel";
import { ExportMenu } from "./export-menu";
import { weightWarning } from "@/lib/editor/document-weight";
import { FinishesPanel } from "./finishes-panel";
import { SegmentNotchesAndDartsPanel } from "./notches-darts-panel";
import { CopyGradingFrom, CopyPointGrading, PointNamesOverlay, type GradingSources, type ShowPointNames } from "./copy-grading";
import { GradePresetChips, SeamPresetChips } from "./presets";
import { ProvaSide, type SideProva } from "./prova-side";
import { CmField, TextField } from "../fields";
import { FittingAdjustmentsPanel } from "./fitting-adjustments-panel";
import type { FittingAdjustmentsState } from "./use-fitting-adjustments";
import { adjustmentNote } from "@/lib/fitting-adjustments";
import { replayAdjustments, type AdjustmentRequest } from "@/lib/prova/adjustment-request";
import { openItemsText } from "@/lib/fitting-requests";
import { useHistory } from "./use-history";
import { PrintCanvas } from "./print-canvas";
import { PrintPanel } from "./print-panel";
import { usePrintMode } from "./use-print-mode";
import { onlyPrintsDiffer } from "@/lib/prova/live-art";
import { FABRIC_COLOR } from "@/lib/prova/paint";

/** `itemsChanged`: um ajuste da prova marcado já tinha sido respondido; nada foi salvo. */
export type SaveResult = { ok: true; version: number } | { ok: false; error: string; itemsChanged?: boolean };

/** Grade da tabela de medidas ligada ao molde. */
export type ChartGrade = { name: string; sizes: string[]; baseSize: string | null };

type Props = {
  initialDocument: PatternDocument;
  title: string;
  /** Ex.: "Versão 3". */
  subtitle?: string;
  /** Abaixo do título: a nota da versão (o que mudou). */
  headerNote?: React.ReactNode;
  readOnly?: boolean;
  /** Sem onSave, o editor funciona só no navegador (modo demonstração). `resolved`: ajustes da prova marcados. */
  onSave?: (doc: PatternDocument, message: string, resolved: string[]) => Promise<SaveResult>;
  /** Ajustes da prova em aberto do produto ligado ao molde (Fase 21.2; só no painel). */
  adjustments?: FittingAdjustmentsState;
  /** Tabela de medidas ligada ao molde: o editor oferece adotar a grade dela. */
  chartGrade?: ChartGrade | null;
  /** Abre a Prova 3D com o documento atual. Sem ele, o botão "Provar" não aparece. */
  onTryOn?: (doc: PatternDocument) => void;
  /** Trilha na barra do editor ("Verão 27 › Saia evasê › Molde v4", marca/README.md §9). */
  trail?: React.ReactNode;
  /** Trilho de ícones à esquerda (os módulos ao redor do molde). */
  rail?: EditorRailItem[];
  /** "Pedir aprovação" na barra (leva à Prova, onde a aprovação é pedida). */
  approvalHref?: string;
  /** Prova 3D ao lado do editor (tela dividida). Sem ela, o botão "Prova ao lado" não aparece. */
  sideProva?: SideProva;
  /** Composição do tecido do produto ligado (etiqueta de composição pronta). Sem ela, a etiqueta pronta fica desligada. */
  fabricComposition?: string | null;
  /** Exportar fora do plano: o aviso no lugar do menu (sem ele, exporta). */
  exportLocked?: string | null;
  /** Referência e tecido do produto ligado, para a etiqueta de cada parte (tela, PDF e DXF). */
  labelInfo?: LabelInfo;
  /** Tecido do produto ligado (encolhimento com memória). Sem ele, o % é digitado à mão. */
  fabric?: EditorFabric | null;
  /** "Separar em dois blocos" (Fase 12.10; só no painel). Devolve o erro, ou null quando deu certo. */
  onSplitBlocks?: () => Promise<string | null>;
  /** Motivo do plano para o botão de separar ficar travado (o banco também recusa). */
  splitBlocksLocked?: string | null;
  /** Moldes de onde copiar a gradação (Fase 12.13). Sem ele, só se copia de ponto para ponto. */
  gradingSources?: GradingSources;
  /** Onde guardar o rascunho das alterações por salvar (Fase 20). Sem ele, nada fica guardado. */
  draftSlot?: DraftSlot;
  /** Versões salvas do molde, para comparar e voltar (Fase 20). Sem elas, o botão "Versões" não aparece. */
  versions?: VersionSource;
};

/** Na tela dividida, o painel da direita mostra as propriedades do molde ou os controles da Prova. */
type SideTab = "molde" | "prova";

/** Molde: o desenho. Estampa: as peças abertas, para pôr a arte, com o molde travado (Fase 17.4). */
type EditorMode = "molde" | "estampa";

export type EditorRailItem = { icon: ModuleIconName; label: string; href?: string; active?: boolean };

/** Setas do teclado: para onde anda o que está escolhido. */
const NUDGE: Record<string, Point | undefined> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

const snapMm = (v: number) => Math.round(v); // arrastar encaixa no mm inteiro

/** Alcance do ímã: em pixels da tela, e nunca mais que isto em mm (de longe, ele pegaria de um palmo). */
const SNAP_PX = 6;
const SNAP_MAX_MM = 5;

export function PatternEditor({ initialDocument, title, subtitle, headerNote, readOnly = false, onSave, chartGrade = null, onTryOn, trail, rail, approvalHref, sideProva, fabricComposition = null, exportLocked = null, labelInfo, fabric = null, onSplitBlocks, splitBlocksLocked = null, gradingSources, draftSlot, versions, adjustments }: Props) {
  const history = useHistory(initialDocument);
  const doc = history.value;
  const [selection, setSelection] = useState<Selection>(null);
  const [fitKey, setFitKey] = useState(0);
  const [saved, setSaved] = useState<PatternDocument>(initialDocument);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [message, setMessage] = useState("");
  /** A pessoa escreveu a nota: os ajustes marcados não mexem mais nela. */
  const [noteTyped, setNoteTyped] = useState(false);
  const [viewSizeChoice, setViewSize] = useState<string | null>(null);
  const [showGrade, setShowGrade] = useState(false);
  /** Segmento esperando o par para virar costura ("Costurar com…"). */
  const [sewFrom, setSewFrom] = useState<{ pieceId: string; index: number } | null>(null);
  const [tool, setToolState] = useState<EditorTool>("select");
  const [measurePicks, setMeasurePicks] = useState<MeasurePick[]>([]);
  /** Ferramenta Linha: a primeira ponta, esperando a segunda. */
  const [lineStart, setLineStart] = useState<{ pieceId: string; at: AnchoredPoint; pos: Point } | null>(null);
  /** Transferir pence: a pence que vai para o lugar clicado. */
  const [transferFrom, setTransferFrom] = useState<{ pieceId: string; dartId: string } | null>(null);
  /** Nomes dos pontos no quadro, com os marcados, enquanto um painel de copiar gradação está aberto. */
  const [pointNames, setPointNames] = useState<ReadonlySet<string> | null>(null);
  const dragStart = useRef<PatternDocument | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [compared, setCompared] = useState<Compared | null>(null);
  /** Rascunho que partiu de outra versão: a pessoa decide. */
  const [oldDraft, setOldDraft] = useState<Draft | null>(null);
  const [split, setSplit] = useState(false);
  const [sideTab, setSideTab] = useState<SideTab>("molde");
  /** Onde a Prova ao lado põe os controles (elemento do painel da direita). */
  const [provaControls, setProvaControls] = useState<HTMLDivElement | null>(null);
  const viewSize = viewSizeChoice && doc.sizes.includes(viewSizeChoice) ? viewSizeChoice : doc.baseSize;
  const viewingBase = viewSize === doc.baseSize;
  const [mode, setModeState] = useState<EditorMode>("molde");
  const printing = mode === "estampa";
  const [fabricColor, setFabricColor] = useState<string>(FABRIC_COLOR.planoLeve);

  const dirty = doc !== saved;
  const marked = readOnly || !adjustments ? [] : adjustments.items.filter((i) => adjustments.marked.has(i.id));
  // Sem nota escrita, a da versão são os ajustes marcados (o rascunho guarda só a escrita à mão).
  const note = noteTyped ? message : adjustmentNote(marked);
  // Marcar sem mexer no desenho também salva: é o caso de quem ajustou antes e esqueceu de marcar.
  const canSave = dirty || marked.length > 0;
  const errors = useMemo(() => validatePattern(doc), [doc]);
  const heavy = useMemo(() => weightWarning(doc), [doc]);
  const seamAlerts = useMemo(() => [...openSeamAlerts(doc), ...notchPairAlerts(doc)], [doc]);
  const loose = useMemo(() => looseAlerts(doc), [doc]);
  /** Atalho do aviso de parte solta: abre a parte e leva o foco ao que falta (o lado do corpo ou as bordas para costurar). */
  const fixLoose = (pieceId: string, kind: "sem-posicao" | "sem-costura") => {
    setSelection({ kind: "piece", pieceId });
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(kind === "sem-posicao" ? "[data-body-side]" : "[data-segments] button");
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    });
  };
  const tryOnBlocked =
    errors.length > 0
      ? "Corrija os erros do molde antes de provar."
      : !doc.pieces.some((p) => p.placement)
        ? "Escolha o lado do corpo de pelo menos uma parte (seção Na Prova)."
        : null;

  // Seleção some se o item deixou de existir (desfazer, apagar).
  const sel = printing ? null : liveSelection(doc, selection);
  const piece = sel && "pieceId" in sel ? doc.pieces.find((p) => p.id === sel.pieceId) : undefined;
  const many = sel?.kind === "points" || sel?.kind === "pieces" ? sel : null;
  /** Nada escolhido no Molde: o painel mostra o molde inteiro. */
  const idle = !printing && !piece && !many;

  const apply = useCallback(
    (next: PatternDocument) => {
      if (readOnly) return;
      setStatus(null);
      // Cada passo do Desfazer leva as imagens dele: a que ficou sem uso pode sair já.
      history.apply(pruneImages(next));
    },
    [history, readOnly],
  );

  const showError = useCallback((text: string | null) => setStatus(text ? { tone: "error", text } : null), []);
  const printMode = usePrintMode({ active: printing, history, viewSize, readOnly, apply, onError: showError });

  /** Troca entre o Molde e a Estampa, levando a arte escolhida e abrindo a Prova: é nela que a arte aparece vestida. */
  const setMode = (next: EditorMode) => {
    if (next === mode) return;
    setModeState(next);
    setTool("select");
    setPointNames(null);
    setVersionsOpen(false);
    setCompared(null);
    setSideTab("molde");
    if (next === "estampa") {
      const art = selection?.kind === "piece" ? selection : null;
      printMode.setSelection(art ? { key: art.pieceId, finishId: art.finishId } : null);
      setSelection(null);
      if (sideProva && tryOnBlocked === null) setSplit(true);
    } else {
      const { view, print } = printMode;
      setSelection(view && print ? { kind: "piece", pieceId: view.pieceId, finishId: print.id } : null);
      // No celular a Prova só cabe com a estampa: no Molde ela ficaria embaixo de tudo.
      if (window.matchMedia("(max-width: 1023px)").matches) setSplit(false);
    }
    // Enquadra depois que o quadro mudou de largura.
    requestAnimationFrame(() => setFitKey((k) => k + 1));
  };
  /** Mudança do molde pedida com a Estampa aberta (ajuste da Prova, pedido): ela volta para o Molde, onde se vê. */
  const applyToPattern = (next: PatternDocument) => {
    setMode("molde");
    apply(next);
  };
  /** Desfazer e Refazer. Na Estampa, só os passos da estampa: o molde não muda sem aparecer. */
  const step = (way: "undo" | "redo") => {
    const to = way === "undo" ? history.before : history.after;
    if (printing && to && !onlyPrintsDiffer(doc, to)) {
      setStatus({ tone: "error", text: `O passo ${way === "undo" ? "anterior" : "seguinte"} é do molde. Volte para o Molde para ${way === "undo" ? "desfazer" : "refazer"}.` });
      return;
    }
    setStatus(null);
    history[way]();
  };

  /** O último pedido da Prova 3D aplicado: desfeito, os ajustes dele deixam de estar marcados como feitos. */
  const appliedRequest = useRef<{ before: PatternDocument; itemIds: string[] } | null>(null);
  const applyRequest = (request: AdjustmentRequest, itemIds: string[]) => {
    const done = replayAdjustments(doc, request.adjustments);
    if (!done) {
      setStatus({ tone: "error", text: "Não deu para aplicar o pedido neste molde. Nada mudou: faça à mão, pelo texto de cada ajuste." });
      return;
    }
    appliedRequest.current = { before: doc, itemIds };
    applyToPattern(done.doc);
    adjustments?.mark(itemIds, true);
    setStatus({ tone: "ok", text: "Pedido aplicado no molde. Confira e salve; Ctrl+Z desfaz." });
  };
  const unmark = adjustments?.mark;
  useEffect(() => {
    if (!appliedRequest.current || doc !== appliedRequest.current.before) return;
    unmark?.(appliedRequest.current.itemIds, false);
    appliedRequest.current = null;
  }, [doc, unmark]);

  const setTool = useCallback((t: EditorTool) => {
    setToolState(t);
    setMeasurePicks([]);
    setLineStart(null);
    setTransferFrom(null);
    setSewFrom(null);
  }, []);
  /** O que está escolhido depois de andar `d` (null: não há o que andar com as setas). */
  const nudged = (from: PatternDocument, d: Point): PatternDocument | null => {
    if (sel?.kind === "piece" && sel.finishId) return moveArea(from, sel.pieceId, sel.finishId, d);
    if (sel?.kind === "point" || sel?.kind === "points") return movePoints(from, selectedPoints(sel), d);
    if (sel?.kind === "piece" || sel?.kind === "pieces") return movePieces(from, selectedPieces(sel), d);
    if (sel?.kind === "segment" && piece) return movePoints(from, edgeEnds(piece, sel.index), d);
    return null;
  };
  // Linha e Furo editam o desenho: só no tamanho base e fora da leitura.
  const editTools = !readOnly && viewingBase;
  const activeTool: EditorTool =
    (!editTools && (tool === "line" || tool === "hole" || tool === "transfer")) || (tool === "transfer" && !transferFrom) ? "select" : tool;
  const reading = useMemo(() => (tool === "measure" ? measureReading(doc, viewSize, measurePicks) : null), [tool, doc, viewSize, measurePicks]);
  const onToolClick = useCallback(
    ({ hit, at }: { hit: CanvasHit | null; at: Point }) => {
      if (activeTool === "measure" && hit?.kind === "point") setMeasurePicks((p) => nextPicks(p, { pieceId: hit.pieceId, pointId: hit.pointId }));
      if (activeTool === "transfer" && transferFrom && hit && hit.pieceId === transferFrom.pieceId) {
        const current = history.value;
        const target = current.pieces.find((p) => p.id === hit.pieceId);
        if (!target) return;
        let to: { segment: number; t: number } | null = null;
        if (hit.kind === "segment") to = { segment: hit.index, t: nearestParam(target, hit.index, at) };
        else if (hit.kind === "point") {
          const i = target.outline.findIndex((_, k) => (k === 0 ? target.start : target.outline[k - 1]!.to) === hit.pointId);
          if (i >= 0) to = { segment: i, t: 0 };
        }
        if (!to) return;
        const r = transferDart(current, target.id, transferFrom.dartId, to);
        if (r.error) {
          setStatus({ tone: "error", text: r.error });
          return;
        }
        apply(r.doc);
        setToolState("select");
        setTransferFrom(null);
        setSelection({ kind: "piece", pieceId: target.id });
        setStatus({ tone: "ok", text: ["A pence foi para o lugar novo, com o mesmo ângulo.", ...r.warnings].join(" ") });
        return;
      }
      if ((activeTool !== "line" && activeTool !== "hole") || !hit) return;
      const current = history.value;
      const target = current.pieces.find((p) => p.id === hit.pieceId);
      if (!target) return;
      const anchored: AnchoredPoint | null = hit.kind === "point" ? { anchor: hit.pointId, offset: { x: 0, y: 0 } } : anchorAt(target, at);
      if (!anchored) return;
      const base = target.points[anchored.anchor]!;
      const pos = { x: base.x + anchored.offset.x, y: base.y + anchored.offset.y };
      if (activeTool === "hole") {
        const r = addHole(current, target.id, anchored);
        if (r.holeId) apply(r.doc);
        return;
      }
      if (!lineStart || lineStart.pieceId !== target.id) {
        if (lineStart) setStatus({ tone: "error", text: "As duas pontas da linha precisam ficar na mesma parte. Começando de novo nesta." });
        setLineStart({ pieceId: target.id, at: anchored, pos });
        return;
      }
      const r = addInternalLine(current, target.id, { from: lineStart.at, to: anchored });
      if (r.lineId) apply(r.doc);
      setLineStart(null);
    },
    [activeTool, history.value, lineStart, apply, transferFrom],
  );
  const toolOverlay = useMemo(() => {
    if (activeTool === "line" && lineStart) {
      const p = lineStart.pos;
      // eslint-disable-next-line react/display-name
      return (px: (n: number) => number) => (
        <circle cx={p.x} cy={p.y} r={px(6)} fill="none" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" data-line-start />
      );
    }
    if (tool !== "measure" || !reading) return undefined;
    const r = reading;
    // eslint-disable-next-line react/display-name
    return (px: (n: number) => number) => <MeasureOverlay reading={r} px={px} />;
  }, [tool, activeTool, reading, lineStart]);

  // Avisa antes de sair com alterações não salvas.
  useEffect(() => {
    if (!dirty || !onSave) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, onSave]);

  /** O salvar mais recente, para o Ctrl+S depois de o campo aplicar o valor. */
  const saveNow = useRef(() => {});

  // Atalhos de teclado (fora de campos de texto).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        // Vale também dentro de um campo: sair dele aplica o valor digitado, e o salvar vem depois.
        e.preventDefault();
        if (e.repeat) return;
        el?.blur();
        requestAnimationFrame(() => saveNow.current());
        return;
      }
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        step(e.shiftKey ? "redo" : "undo");
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        step("redo");
      } else if (printing) {
        printMode.onKey(e);
      } else if (mod && e.key.toLowerCase() === "a" && doc.pieces.length > 0) {
        e.preventDefault();
        setSelection({ kind: "pieces", ids: doc.pieces.map((p) => p.id) });
      } else if ((e.key === "Delete" || e.key === "Backspace") && !readOnly && viewingBase && sel) {
        if (sel.kind === "point" || sel.kind === "points") {
          e.preventDefault();
          history.apply(pruneImages(removePoints(history.value, selectedPoints(sel))));
        } else if (sel.kind === "piece" && sel.finishId) {
          e.preventDefault();
          history.apply(pruneImages(removeFinish(history.value, sel.pieceId, sel.finishId)));
        }
      } else if (NUDGE[e.key] && !mod && !readOnly && viewingBase) {
        // As setas andam 1 mm (com Shift, 1 cm).
        const step = NUDGE[e.key]!;
        const mm = e.shiftKey ? 10 : 1;
        const next = nudged(history.value, { x: step.x * mm, y: step.y * mm });
        if (!next) return;
        e.preventDefault();
        setStatus(null);
        // Segurar a tecla é um movimento só: um Ctrl+Z desfaz tudo.
        if (e.repeat) history.preview(next);
        else history.apply(next);
      } else if (e.key === "Escape") {
        if (tool !== "select") setTool("select");
        else if (sewFrom) setSewFrom(null);
        else setSelection(null);
      } else if (!mod && e.key.toLowerCase() === "m") {
        setTool(tool === "measure" ? "select" : "measure");
      } else if (!mod && e.key.toLowerCase() === "s") {
        setTool(tool === "multi" ? "select" : "multi");
      } else if (!mod && e.key.toLowerCase() === "v") {
        setTool("select");
      } else if (!mod && e.key.toLowerCase() === "l" && !readOnly && viewingBase) {
        setTool(tool === "line" ? "select" : "line");
      } else if (!mod && e.key.toLowerCase() === "f" && !readOnly && viewingBase) {
        setTool(tool === "hole" ? "select" : "hole");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /**
   * Seleção vinda do quadro. No modo "Costurar com…", o próximo segmento
   * clicado vira o outro lado da costura; clicar em outra coisa cancela.
   */
  const onCanvasSelect = useCallback(
    (s: Selection) => {
      if (!sewFrom) {
        setSelection(s);
        return;
      }
      const from = sewFrom;
      setSewFrom(null);
      if (s?.kind !== "segment") {
        setSelection(s);
        return;
      }
      const { doc: next, seamId } = addSeam(history.value, { piece: from.pieceId, segment: from.index }, { piece: s.pieceId, segment: s.index });
      if (seamId) {
        apply(next);
      } else {
        setStatus({
          tone: "error",
          text: "Esse segmento não pode ser costurado: é o mesmo (use Costurar com o par numa parte de cortar par), é dobra ou já está em outra costura.",
        });
      }
      setSelection({ kind: "segment", pieceId: from.pieceId, index: from.index });
    },
    [sewFrom, history.value, apply],
  );

  // ---- arrastar ----
  const chosenPoints = selectedPoints(sel);
  const chosenPieces = selectedPieces(sel);
  const onDragStart = (t: DragTarget) => {
    dragStart.current = history.value;
    // Arrastar com Shift um item de fora da escolha: ele passa a ser o escolhido.
    if (t.kind === "point" && !chosenPoints.some((r) => r.pieceId === t.pieceId && r.pointId === t.pointId)) setSelection(t);
    if (t.kind === "piece" && !chosenPieces.includes(t.pieceId)) setSelection(t);
  };

  const onDragMove = (t: DragTarget, moved: Point, px: number, keys: DragKeys) => {
      const base = dragStart.current;
      if (!base || readOnly) return;
      const p = base.pieces.find((x) => x.id === t.pieceId);
      if (!p) return;
      const d = keys.lock && t.kind !== "finish" ? lockAxis(moved) : moved;
      const reach = Math.min(SNAP_PX * px, SNAP_MAX_MM);
      if (t.kind === "point") {
        const refs = chosenPoints.some((r) => r.pieceId === t.pieceId && r.pointId === t.pointId) ? chosenPoints : [{ pieceId: t.pieceId, pointId: t.pointId }];
        const snap = snapDrag(p.points[t.pointId]!, d, keys.free ? [] : snapTargets(base, refs), reach);
        setGuides(snap.guides);
        history.preview(movePoints(base, refs, snap.delta));
      } else if (t.kind === "handle") {
        const seg = p.outline[t.index];
        if (seg?.kind !== "cubic") return;
        const from = seg[t.handle];
        // A alça encaixa na altura e no prumo do ponto dela: a curva sai em esquadro.
        const anchor = p.points[t.handle === "c1" ? segmentStart(p, t.index) : seg.to]!;
        const snap = snapDrag(from, d, keys.free ? [] : [anchor], reach);
        setGuides(snap.guides);
        history.preview(moveHandle(base, t.pieceId, t.index, t.handle, { x: from.x + snap.delta.x, y: from.y + snap.delta.y }));
      } else if (t.kind === "finish") {
        const { pieceId, finishId, grip } = t;
        history.preview(
          grip === "body"
            ? moveArea(base, pieceId, finishId, d, 6 * px)
            : grip === "rotate"
              ? rotateArea(base, pieceId, finishId, t.from, { x: t.from.x + d.x, y: t.from.y + d.y })
              : resizeArea(base, pieceId, finishId, grip, d),
        );
      } else {
        history.preview(movePieces(base, chosenPieces.includes(t.pieceId) ? chosenPieces : [t.pieceId], { x: snapMm(d.x), y: snapMm(d.y) }));
      }
  };

  const onDragEnd = () => {
    if (dragStart.current) history.commit(dragStart.current);
    dragStart.current = null;
    setGuides([]);
    setStatus(null);
  };

  async function save(next = doc, text = note, resolved = marked.map((i) => i.id)) {
    if (!onSave || saving) return;
    setSaving(true);
    setStatus(null);
    // Sem internet, a ação falha com erro: a tela diz o que houve e as alterações continuam aqui.
    const result = await onSave(next, text, resolved).catch(() => ({ ok: false as const, error: "Não deu para salvar: sem resposta do servidor. As alterações continuam na tela; tente de novo." }));
    setSaving(false);
    if (result.ok) {
      setSaved(next);
      setMessage("");
      setNoteTyped(false);
      if (draftSlot) clearDraft(draftSlot);
      setStatus({ tone: "ok", text: `Versão ${result.version} salva.` });
    } else {
      setStatus({ tone: "error", text: result.error });
    }
  }
  useEffect(() => {
    saveNow.current = () => {
      if (readOnly) return;
      if (!onSave) setStatus({ tone: "ok", text: "Aqui o molde não é salvo em versões." });
      else if (errors.length > 0) setStatus({ tone: "error", text: "Corrija os erros do molde antes de salvar." });
      else if (!canSave) setStatus({ tone: "ok", text: "Nada para salvar: a versão já está em dia." });
      else void save();
    };
  });

  // O aviso de que deu certo some sozinho, para não cobrir o molde; o de erro fica até a próxima ação.
  useEffect(() => {
    if (status?.tone !== "ok") return;
    const timer = setTimeout(() => setStatus(null), 8000);
    return () => clearTimeout(timer);
  }, [status]);

  // ---- rascunho e versões (Fase 20) ----
  const openDraft = (d: Draft) => {
    history.apply(d.doc);
    setMessage(d.message);
    setNoteTyped(d.message !== "");
  };
  const drafted = useDraft({
    slot: readOnly ? undefined : draftSlot,
    doc,
    dirty,
    message,
    onRestore: (d) => {
      if (sameDocument(d.doc, saved)) return;
      openDraft(d);
      setStatus({ tone: "ok", text: `Recuperamos as alterações por salvar ${draftTime(d.savedAt)}. Para voltar à versão salva, use Desfazer.` });
    },
    onOld: (d) => {
      if (sameDocument(d.doc, saved)) clearDraft({ ...draftSlot!, version: d.version });
      else setOldDraft(d);
    },
  });
  const dropOldDraft = () => {
    if (oldDraft && draftSlot) clearDraft({ ...draftSlot, version: oldDraft.version });
    setOldDraft(null);
  };

  const compareShapes = useMemo(
    () => (compared ? (comparePieces(compared.doc, doc, viewSize) ?? []).map((p) => ({ key: p.id, d: piecePath(p) })) : undefined),
    [compared, doc, viewSize],
  );
  const restore = (v: Compared) => {
    const warn = dirty ? "\n\nAs alterações que você ainda não salvou ficam de fora." : "";
    if (!window.confirm(`Voltar para a v${v.number}?\n\nO molde ganha uma versão nova, igual à v${v.number}. Nenhuma versão é apagada.${warn}`)) return;
    apply(v.doc);
    setSelection(null);
    // Voltar a uma versão antiga não resolve ajuste nenhum.
    void save(v.doc, restoredMessage(v.number), []);
  };

  return (
    // Moldura da prancha "Produto" do manual (marca/README.md §9): barra com a trilha e a ação principal,
    // ferramentas, trilho de ícones à esquerda, o papel no centro e o painel de propriedades à direita.
    <div className="overflow-hidden rounded-2xl border border-tinta/10 bg-white shadow-[0_24px_50px_-36px_rgb(29_27_24/0.45)]" data-editor>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-tinta/10 px-4 py-3">
        <BrandSymbol small className="hidden size-7 shrink-0 sm:block" />
        <div className="min-w-0 flex-1">
          {trail && <div className="truncate text-xs text-tinta-suave">{trail}</div>}
          <h1 className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-display text-lg font-semibold tracking-tight">{title}</span>
            {subtitle && <span className="shrink-0 font-mono text-xs font-normal text-tinta-suave">{subtitle.replace(/^Versão /, "v")}</span>}
            <span className="hidden shrink-0 text-xs font-normal text-tinta-suave sm:inline">
              ·{" "}
              {readOnly
                ? "Somente leitura"
                : !onSave
                  ? "Demonstração: nada é salvo"
                  : dirty
                    ? `Alterações não salvas${drafted === "falhou" ? " (sem espaço para o rascunho: salve a versão)" : drafted ? ` · rascunho guardado ${draftTime(drafted)}` : ""}`
                    : "Tudo salvo"}
            </span>
          </h1>
          {headerNote}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {adjustments && adjustments.items.length > 0 && (
            <a href="#ajustes-da-prova" className={ui.buttonGhost} onClick={() => setSideTab("molde")} data-adjustments-link>
              {openItemsText(adjustments.items.length)}
            </a>
          )}
          {approvalHref && (
            <Link href={approvalHref} className={ui.buttonGhost} data-pedir-aprovacao>
              Pedir aprovação
            </Link>
          )}
          {onTryOn && (
            <button
              type="button"
              className={`${ui.buttonPrimary} py-1.5`}
              onClick={() => onTryOn(doc)}
              disabled={tryOnBlocked !== null}
              title={tryOnBlocked ?? "Ver o molde costurado no manequim"}
            >
              <ModuleIcon name="prova" className="size-4" />
              Provar
            </button>
          )}
          {sideProva && (
            <button
              type="button"
              // Tela dividida só a partir do lg; no celular a Prova iria para baixo do molde. Na Estampa ela fica em cima.
              className={`${ui.buttonGhost} ${printing ? "" : "max-lg:hidden"}`}
              aria-pressed={split}
              data-split-toggle
              onClick={() => {
                setSplit(!split);
                setSideTab(split ? "molde" : "prova");
                // Enquadra depois que o quadro mudou de largura.
                requestAnimationFrame(() => setFitKey((k) => k + 1));
              }}
              title="Editar o molde e ver a Prova 3D lado a lado"
            >
              {split ? "Fechar" : "Prova"}
              <span className="max-sm:sr-only">{split ? " a Prova" : " ao lado"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-tinta/10 bg-papel/60 px-4 py-2" role="toolbar" aria-label="Ferramentas do molde">
        <div className="inline-flex rounded-[10px] border border-tinta/25 bg-white p-0.5" role="radiogroup" aria-label="O que editar">
          {(["molde", "estampa"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              data-editor-mode={m}
              className={`rounded-lg px-3 py-1 text-sm font-medium transition ${mode === m ? "bg-tinta text-papel" : "text-tinta hover:bg-papel-escuro"}`}
              onClick={() => setMode(m)}
              title={m === "molde" ? "Desenhar o molde" : "Pôr a estampa nas peças abertas (o molde não muda)"}
            >
              {m === "molde" ? "Molde" : "Estampa"}
            </button>
          ))}
        </div>
        <button type="button" className={ui.buttonGhost} onClick={() => step("undo")} disabled={!history.canUndo || readOnly} title="Ctrl+Z">
          Desfazer
        </button>
        <button type="button" className={ui.buttonGhost} onClick={() => step("redo")} disabled={!history.canRedo || readOnly} title="Ctrl+Y">
          Refazer
        </button>
        <button type="button" className={ui.buttonGhost} onClick={() => setFitKey((k) => k + 1)}>
          Enquadrar
        </button>
        {!printing && <span className="mx-1 hidden h-6 w-px bg-tinta/15 sm:block" aria-hidden="true" />}
        {!printing && <ToolPicker tool={activeTool} onTool={setTool} editable={editTools} />}
        <span className="mx-1 hidden h-6 w-px bg-tinta/15 sm:block" aria-hidden="true" />
        <label className="flex items-center gap-1.5 text-sm">
          <span className="text-tinta-suave">Tamanho</span>
          <select className={ui.select} value={viewSize} onChange={(e) => setViewSize(e.target.value)} aria-label="Tamanho na tela">
            {doc.sizes.map((s) => (
              <option key={s} value={s}>
                {s}
                {s === doc.baseSize ? " (base)" : ""}
              </option>
            ))}
          </select>
        </label>
        {!printing && (
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={showGrade} onChange={(e) => setShowGrade(e.target.checked)} />
            Sobrepor grade
          </label>
        )}
        {!printing && versions && versions.current > 0 && (
          <button
            type="button"
            className={ui.buttonGhost}
            aria-pressed={versionsOpen}
            onClick={() => {
              setVersionsOpen(!versionsOpen);
              setCompared(null);
              setSideTab("molde");
            }}
            title="Ver as versões salvas, comparar e voltar"
            data-versoes-botao
          >
            Versões
          </button>
        )}
        <div className="ml-auto">
          <ExportMenu
            doc={doc}
            title={title}
            labelInfo={labelInfo}
            disabledReason={
              exportLocked
                ? exportLocked
                : doc.pieces.length === 0
                ? "Crie pelo menos uma parte para exportar."
                : errors.length > 0
                  ? "Corrija os erros do molde antes de exportar."
                  : null
            }
          />
        </div>
      </div>
      {oldDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-tinta/10 bg-linha/5 px-4 py-2 text-xs text-tinta" role="status" data-rascunho-antigo>
          <span>
            Há alterações por salvar {draftTime(oldDraft.savedAt)}, feitas sobre a v{oldDraft.version}. Depois disso o molde ganhou outra versão. Se você abrir o rascunho e salvar, a versão nova fica sem o que mudou desde a v
            {oldDraft.version}.
          </span>
          <span className="flex gap-3">
            <button
              type="button"
              className="underline"
              onClick={() => {
                openDraft(oldDraft);
                dropOldDraft();
              }}
            >
              Abrir o rascunho
            </button>
            <button type="button" className="underline" onClick={dropOldDraft}>
              Descartar
            </button>
          </span>
        </div>
      )}
      {tool === "multi" && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-tinta/10 bg-linha/5 px-4 py-2 text-xs text-tinta" role="status" data-tool-hint>
          <span>
            <strong>Vários</strong>: clique nos pontos ou nas partes, ou arraste um retângulo em volta dos pontos. Depois arraste um deles ou use as setas. Segurar Shift em Selecionar faz o mesmo.
          </span>
          <button type="button" className="underline" onClick={() => setTool("select")}>
            Sair (Esc)
          </button>
        </p>
      )}
      {tool === "measure" && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-tinta/10 bg-linha/5 px-4 py-2 text-xs text-tinta" role="status" data-measure-readout>
          <span>
            <strong>Medir</strong> ({viewSize}): {measureText(reading)}
          </span>
          <button type="button" className="underline" onClick={() => setTool("select")}>
            Sair (Esc)
          </button>
        </p>
      )}
      {activeTool === "transfer" && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-tinta/10 bg-linha/5 px-4 py-2 text-xs text-tinta" role="status" data-tool-hint>
          <span>
            <strong>Transferir pence</strong>: clique no lugar novo, no contorno da mesma parte. Ela gira em volta da ponta e abre lá com o mesmo ângulo.
          </span>
          <button type="button" className="underline" onClick={() => setTool("select")}>
            Cancelar (Esc)
          </button>
        </p>
      )}
      {(activeTool === "line" || activeTool === "hole") && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-tinta/10 bg-linha/5 px-4 py-2 text-xs text-tinta" role="status" data-tool-hint>
          <span>
            {activeTool === "hole" ? (
              <>
                <strong>Furo</strong>: clique na parte onde vai o furo. Ele fica preso ao ponto mais perto e segue a gradação dele.
              </>
            ) : (
              <>
                <strong>Linha</strong>:{" "}
                {lineStart ? "clique na outra ponta, na mesma parte." : "clique na primeira ponta, dentro de uma parte (num ponto, ela começa exatamente nele)."}
              </>
            )}
          </span>
          <button type="button" className="underline" onClick={() => setTool("select")}>
            Sair (Esc)
          </button>
        </p>
      )}
      {sewFrom && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-tinta/10 bg-costura/10 px-4 py-2 text-xs text-tinta" role="status">
          <span>
            Clique no segmento que será costurado com o segmento {sewFrom.index + 1} de{" "}
            <strong>{doc.pieces.find((p) => p.id === sewFrom.pieceId)?.name}</strong>. Esc cancela.
          </span>
          <button type="button" className="underline" onClick={() => setSewFrom(null)}>
            Cancelar
          </button>
        </p>
      )}
      {!viewingBase && (
        <p className="border-b border-tinta/10 bg-papel-escuro px-4 py-2 text-xs text-tinta" role="status">
          Vendo o tamanho <strong>{viewSize}</strong>, só para consulta. Para {printing ? "mexer na arte" : "editar pontos"}, volte ao base{" "}
          <button type="button" className="underline" onClick={() => setViewSize(doc.baseSize)}>
            {doc.baseSize}
          </button>
          .
        </p>
      )}

      <div
        className={`grid ${
          rail?.length
            ? split
              ? "lg:grid-cols-[3.5rem_1fr_1fr_21rem]"
              : "lg:grid-cols-[3.5rem_1fr_21rem]"
            : split
              ? "lg:grid-cols-[1fr_1fr_21rem]"
              : "lg:grid-cols-[1fr_21rem]"
        }`}
        data-split={split ? "on" : "off"}
      >
        {rail && rail.length > 0 && (
          <nav aria-label="Módulos" className="hidden border-r border-tinta/10 py-3 lg:block">
            <ul className="flex flex-col items-center gap-2">
              {rail.map((r) => {
                const cls = `grid size-10 place-items-center rounded-xl transition ${r.active ? "bg-linha/10 text-linha" : "text-tinta hover:bg-papel hover:text-linha"}`;
                return (
                  <li key={r.label}>
                    {r.href && !r.active ? (
                      <Link href={r.href} className={cls} title={r.label} aria-label={r.label}>
                        <ModuleIcon name={r.icon} className="size-6" />
                      </Link>
                    ) : (
                      <span className={cls} title={r.label} aria-label={r.label} aria-current={r.active ? "page" : undefined} role="img">
                        <ModuleIcon name={r.icon} className="size-6" />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        <div className={`relative overflow-hidden lg:h-[calc(100vh-15rem)] ${printing && split ? "h-[42vh] min-h-[16rem]" : "h-[60vh] min-h-[22rem]"}`}>
          {/* Sobre o quadro: quem usa o teclado (Ctrl+S) não vê o fim do painel. No celular ele fica junto do botão. */}
          {status && (
            <div className="pointer-events-none absolute bottom-3 left-4 z-10 max-w-md rounded-lg bg-white shadow-sm max-lg:hidden" data-aviso-quadro>
              <p className={status.tone === "ok" ? ui.success : ui.error} role={status.tone === "ok" ? "status" : "alert"}>
                {status.text}
              </p>
            </div>
          )}
          {printing ? (
          <PrintCanvas
            doc={doc}
            views={printMode.views}
            passive={printMode.passive}
            selection={printMode.selection}
            readOnly={!printMode.editable}
            fabricColor={fabricColor}
            fitKey={fitKey}
            onSelect={printMode.setSelection}
            onDragStart={printMode.onDragStart}
            onDragMove={printMode.onDragMove}
            onDragEnd={printMode.onDragEnd}
            onDropFile={(file, at) => {
              if (at) void printMode.addFile(file, at);
              else setStatus({ tone: "error", text: "Solte a arte em cima de uma peça." });
            }}
          />
          ) : (
          <PatternCanvas
            doc={doc}
            viewSize={viewSize}
            labelInfo={labelInfo}
            showGrade={showGrade}
            selection={sel}
            readOnly={readOnly}
            fitKey={fitKey}
            sewing={sewFrom !== null}
            tool={activeTool}
            onToolClick={onToolClick}
            overlay={
              pointNames
                ? (px) => (
                    <>
                      {toolOverlay?.(px)}
                      <PointNamesOverlay doc={doc} size={viewSize} marked={pointNames} px={px} />
                    </>
                  )
                : toolOverlay
            }
            onSelect={onCanvasSelect}
            onToggle={(hit) => setSelection(toggleSelection(sel, hit))}
            onBox={(a, b) => setSelection(selectInBox(shownDoc(doc, viewSize), sel, a, b))}
            guides={guides}
            compare={compareShapes}
            onDragStart={onDragStart}
            onDragMove={onDragMove}
            onDragEnd={onDragEnd}
          />
          )}
        </div>

        {split && sideProva && (
          // Na Estampa, no celular: o 3D em cima e as peças embaixo, com espaço para rolar a página. O lugar na árvore é o mesmo nos dois modos, senão o Acabado se perde.
          <div className={`border-tinta/10 lg:border-l ${printing ? "max-lg:order-first max-lg:border-b max-lg:[--prova-altura:32vh] max-lg:[--prova-minimo:13rem]" : "max-lg:border-t"}`}>
            <ProvaSide
              doc={doc}
              ready={tryOnBlocked === null}
              notReady={tryOnBlocked ?? ""}
              readOnly={readOnly}
              prova={sideProva}
              controlsTarget={provaControls}
              onApply={applyToPattern}
              onFabricColor={setFabricColor}
            />
          </div>
        )}

        <aside className="space-y-4 border-t border-tinta/10 bg-white p-4 lg:max-h-[calc(100vh-15rem)] lg:overflow-y-auto lg:border-t-0 lg:border-l" aria-label="Propriedades">
          {split && (
            <div className="grid grid-cols-2 gap-1" role="tablist" aria-label="Painel">
              {(["molde", "prova"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={sideTab === t}
                  data-side-tab={t}
                  className={`rounded-md border px-2 py-1.5 text-sm ${sideTab === t ? "border-tinta bg-tinta text-papel" : "border-tinta/20 hover:bg-papel-escuro"}`}
                  onClick={() => setSideTab(t)}
                >
                  {t === "prova" ? "Prova" : printing ? "Estampa" : "Molde"}
                </button>
              ))}
            </div>
          )}
          {split && <div ref={setProvaControls} className={sideTab === "prova" ? "" : "hidden"} data-prova-controls />}
          <div className={split && sideTab === "prova" ? "hidden" : "space-y-4"}>
          {adjustments && <FittingAdjustmentsPanel {...adjustments} canMark={!readOnly && !!onSave} dirty={dirty} onApply={!readOnly && onSave ? applyRequest : undefined} />}
          {printing && <PrintPanel doc={doc} mode={printMode} />}
          {versionsOpen && versions && (
            <VersionsPanel
              source={versions}
              doc={doc}
              viewSize={viewSize}
              compared={compared}
              onCompare={setCompared}
              onRestore={onSave && !readOnly ? restore : undefined}
              restoring={saving}
              onClose={() => {
                setVersionsOpen(false);
                setCompared(null);
              }}
            />
          )}
          {many && (
            <div className={`${ui.card} space-y-4 p-4`}>
              <button type="button" className="text-xs text-tinta-suave hover:text-tinta" onClick={() => setSelection(null)}>
                ← Todas as partes
              </button>
              {many.kind === "points" ? (
                <PointsInspector
                  count={many.refs.length}
                  readOnly={readOnly || !viewingBase}
                  onMove={(d) => apply(movePoints(doc, many.refs, d))}
                  onAlign={(line) => apply(alignPoints(doc, many.refs, line))}
                  onRemove={() => apply(removePoints(doc, many.refs))}
                />
              ) : (
                <PiecesInspector
                  names={many.ids.map((id) => doc.pieces.find((p) => p.id === id)?.name ?? "")}
                  readOnly={readOnly || !viewingBase}
                  onMove={(d) => apply(movePieces(doc, many.ids, d))}
                />
              )}
            </div>
          )}
          {idle && (
            <GradePanel
              doc={doc}
              readOnly={readOnly}
              onSizes={(sizes) => {
                const next = setSizes(doc, sizes);
                if (next === doc) return false;
                apply(next);
                return true;
              }}
              onBase={(base) => apply(setBaseSize(doc, base))}
              chartGrade={chartGrade}
              blocks={onSplitBlocks ? { onSplit: onSplitBlocks, blockedReason: splitBlocksLocked ?? (dirty ? "Salve as alterações antes de separar." : null) } : null}
              onApplyChart={(grade) => {
                if (!grade.baseSize) return "A tabela de medidas ainda não tem tamanho base.";
                const r = applyGrade(doc, grade.sizes, grade.baseSize);
                if ("error" in r) return r.error;
                apply(r.doc);
                return null;
              }}
              copyFrom={
                gradingSources && gradingSources.list.length > 0 && doc.pieces.length > 0 && !readOnly ? (
                  <CopyGradingFrom
                    doc={doc}
                    sources={gradingSources}
                    onShowNames={setPointNames}
                    onApply={(next, points) => {
                      apply(next);
                      setStatus({ tone: "ok", text: `Gradação copiada para ${points} ${points === 1 ? "ponto" : "pontos"}. O desenho do tamanho base não mudou.` });
                    }}
                  />
                ) : null
              }
            />
          )}

          {idle && (
            <PiecesPanel
              doc={doc}
              readOnly={readOnly}
              onSelect={(id) => setSelection({ kind: "piece", pieceId: id })}
              onAdd={(name, w, h) => {
                const { doc: next, pieceId } = addRectPiece(doc, { name, width: w, height: h, origin: freeSpot(doc) });
                apply(next);
                setSelection({ kind: "piece", pieceId });
                setFitKey((k) => k + 1);
              }}
            />
          )}

          {idle && <ShrinkagePanel key={doc.shrinkage?.appliedAt ?? "sem"} doc={doc} fabric={fabric} readOnly={readOnly} onApply={apply} />}

          {piece && sel && (
            <div className={`${ui.card} space-y-4 p-4`}>
              <div className="flex items-center justify-between gap-2">
                <button type="button" className="text-xs text-tinta-suave hover:text-tinta" onClick={() => setSelection(null)}>
                  ← Todas as partes
                </button>
                <span className="text-xs text-tinta-suave">{piece.outline.length} segmentos</span>
              </div>

              {sel.kind === "piece" && (
                <PieceInspector
                  doc={doc}
                  piece={piece}
                  readOnly={readOnly}
                  onRename={(n) => apply(renamePiece(doc, piece.id, n))}
                  onSeam={(mm) => apply(setSeamAllowance(doc, piece.id, mm))}
                  onFabricRole={(role) => apply(setPieceFabricRole(doc, piece.id, role))}
                  onPlacement={(p) => apply(setPlacement(doc, piece.id, p))}
                  onInternal={(on) => apply(setInternal(doc, piece.id, on))}
                  onCutPair={(on) => apply(setCutPair(doc, piece.id, on))}
                  onGrainAngle={(deg) => apply(setGrainlineAngle(doc, piece.id, deg))}
                  onSelectSegment={(i) => setSelection({ kind: "segment", pieceId: piece.id, index: i })}
                  onDuplicate={() => {
                    const r = duplicatePiece(doc, piece.id);
                    if (!r.pieceId) return;
                    apply(r.doc);
                    setSelection({ kind: "piece", pieceId: r.pieceId });
                    setFitKey((k) => k + 1);
                  }}
                  onMirror={(axis) => apply(mirrorPiece(doc, piece.id, axis))}
                  onRemove={() => {
                    apply(removePiece(doc, piece.id));
                    setSelection(null);
                  }}
                />
              )}

              {sel.kind === "piece" && (
                <InternalsPanel
                  piece={piece}
                  readOnly={readOnly || !viewingBase}
                  onLabel={(id, label) => apply(setInternalLineLabel(doc, piece.id, id, label))}
                  onRemoveLine={(id) => apply(removeInternalLine(doc, piece.id, id))}
                  onDiameter={(id, mm) => apply(setHoleDiameter(doc, piece.id, id, mm))}
                  onRemoveHole={(id) => apply(removeHole(doc, piece.id, id))}
                  onCutByLine={(lineId) => {
                    const r = cutPieceByLine(doc, piece.id, lineId);
                    if (r.error || !r.pieces) {
                      setStatus({ tone: "error", text: r.error ?? "Não deu para cortar." });
                      return;
                    }
                    apply(r.doc);
                    setSelection({ kind: "piece", pieceId: r.pieces[1] });
                    setStatus({ tone: "ok", text: ["A parte virou duas, costuradas pela borda nova.", ...r.warnings].join(" ") });
                  }}
                  onParallelPiece={(distance, name) => {
                    const r = parallelPiece(doc, piece.id, distance, name);
                    if (!r.pieceId) return;
                    apply(r.doc);
                    setSelection({ kind: "piece", pieceId: r.pieceId });
                    setFitKey((k) => k + 1);
                  }}
                />
              )}

              {sel.kind === "piece" && (
                <FinishesPanel
                  piece={piece}
                  readOnly={readOnly || !viewingBase}
                  composition={fabricComposition}
                  selectedId={sel.finishId}
                  onAdd={(f, edgeAllowanceMm) => {
                    const r = addFinish(doc, piece.id, f);
                    // Margem do segmento junto, numa edição só (o Ctrl+Z desfaz as duas).
                    if (r.finishId) apply(edgeAllowanceMm !== undefined && "segment" in f ? setEdgeSeamAllowance(r.doc, piece.id, f.segment, edgeAllowanceMm) : r.doc);
                    // Arte nova já escolhida, com as alças para arrastar.
                    if (r.finishId && "anchor" in f) setSelection({ kind: "piece", pieceId: piece.id, finishId: r.finishId });
                    return r.finishId !== null;
                  }}
                  onAddImage={(f, image) => {
                    const r = addImageFinish(doc, piece.id, f, image);
                    if (!r.finishId) return false;
                    apply(r.doc);
                    setSelection({ kind: "piece", pieceId: piece.id, finishId: r.finishId });
                    return true;
                  }}
                  onReplaceImage={(id, image) => {
                    const next = setFinishImage(doc, piece.id, id, image);
                    if (next !== doc) apply(next);
                    return next !== doc;
                  }}
                  onUpdate={(id, patch) => {
                    const next = updateFinish(doc, piece.id, id, patch);
                    if (next !== doc) apply(next);
                    return next !== doc;
                  }}
                  onRemove={(id) => apply(removeFinish(doc, piece.id, id))}
                />
              )}

              {sel.kind === "point" && (
                <PointInspector
                  piece={piece}
                  pointId={sel.pointId}
                  readOnly={readOnly || !viewingBase}
                  onMove={(p) => apply(movePoint(doc, piece.id, sel.pointId, p))}
                  onStep={(d) => apply(movePoints(doc, selectedPoints(sel), d))}
                  onRemove={() => apply(removePoint(doc, piece.id, sel.pointId))}
                />
              )}

              {sel.kind === "point" && (
                <PointGrading
                  doc={doc}
                  piece={piece}
                  pointId={sel.pointId}
                  readOnly={readOnly}
                  onStep={(step) => apply(setPointStepGrading(doc, piece.id, sel.pointId, step))}
                  onSize={(size, delta) => apply(setPointGrading(doc, piece.id, sel.pointId, size, delta))}
                  onShowNames={setPointNames}
                  onCopy={(next, count) => {
                    apply(next);
                    setStatus({ tone: "ok", text: `Gradação do ponto ${sel.pointId} copiada para ${count} ${count === 1 ? "ponto" : "pontos"}.` });
                  }}
                />
              )}

              {sel.kind === "segment" && (
                <SegmentInspector
                  doc={doc}
                  piece={piece}
                  index={sel.index}
                  readOnly={readOnly}
                  viewingBase={viewingBase}
                  onStartSew={() => setSewFrom({ pieceId: piece.id, index: sel.index })}
                  onSewPair={() => {
                    const r = addSeam(doc, { piece: piece.id, segment: sel.index }, { piece: piece.id, segment: sel.index });
                    if (r.seamId) apply(r.doc);
                  }}
                  onUnsew={(id) => apply(removeSeam(doc, id))}
                  onFlip={(id) => apply(flipSeam(doc, id))}
                  onEase={(id, mm) => {
                    const next = setSeamEase(doc, id, mm);
                    if (next !== doc) apply(next);
                  }}
                  onTolerance={(id, mm) => {
                    const next = setSeamTolerance(doc, id, mm);
                    if (next !== doc) apply(next);
                  }}
                  onJoin={(id) => {
                    const r = joinPieces(doc, id);
                    if (r.error || !r.pieceId) {
                      setStatus({ tone: "error", text: r.error ?? "Não deu para juntar." });
                      return;
                    }
                    apply(r.doc);
                    setSelection({ kind: "piece", pieceId: r.pieceId });
                    setFitKey((k) => k + 1);
                    setStatus({ tone: "ok", text: ["As duas partes viraram uma.", ...r.warnings].join(" ") });
                  }}
                  onFold={(on) => apply(setFold(doc, piece.id, on ? sel.index : null))}
                  onToggle={() => apply(toggleCurve(doc, piece.id, sel.index))}
                  onMirror={() => {
                    apply(mirrorPiece(doc, piece.id, { segment: sel.index }));
                    // O contorno anda ao contrário: o mesmo segmento passa a ser o n − 1 − i.
                    setSelection({ kind: "segment", pieceId: piece.id, index: piece.outline.length - 1 - sel.index });
                  }}
                  onSplit={() => {
                    const { doc: next, pointId } = splitSegment(doc, piece.id, sel.index);
                    apply(next);
                    if (pointId) setSelection({ kind: "point", pieceId: piece.id, pointId });
                  }}
                  onSeam={(mm) => apply(setEdgeSeamAllowance(doc, piece.id, sel.index, mm))}
                  onLength={(mm) => apply(setSegmentLength(doc, piece.id, sel.index, mm))}
                  onCurveLength={(mm, mode) => {
                    const r = setCurveLength(doc, piece.id, sel.index, mm, mode);
                    if (r.error) setStatus({ tone: "error", text: r.error });
                    else apply(r.doc);
                  }}
                  onStep={(d) => apply(movePoints(doc, edgeEnds(piece, sel.index), d))}
                  onOut={(mm) => {
                    const next = moveSegment(doc, piece.id, sel.index, mm);
                    if (next === doc) setStatus({ tone: "error", text: "Não deu para mover esta borda assim: ela passaria do outro lado da parte ou sairia da dobra." });
                    else apply(next);
                  }}
                  onAddNotch={(n) => {
                    const r = addNotch(doc, piece.id, n);
                    if (r.notchId) apply(r.doc);
                  }}
                  onUpdateNotch={(id, patch) => {
                    const next = updateNotch(doc, piece.id, id, patch);
                    if (next !== doc) apply(next);
                  }}
                  onRemoveNotch={(id) => apply(removeNotch(doc, piece.id, id))}
                  onPairNotch={(id) => {
                    const r = pairNotchAcrossSeam(doc, piece.id, id);
                    if (r.error) setStatus({ tone: "error", text: r.error });
                    else apply(r.doc);
                  }}
                  onUnlinkNotch={(id) => apply(unlinkNotch(doc, piece.id, id))}
                  onRealignNotch={(id) => {
                    const next = realignNotchPair(doc, piece.id, id);
                    if (next !== doc) apply(next);
                  }}
                  onAntiTwist={() => {
                    const r = addAntiTwistNotches(doc, piece.id);
                    if (r.error) {
                      setStatus({ tone: "error", text: r.error });
                      return;
                    }
                    if (r.doc !== doc) apply(r.doc);
                    const done =
                      r.added === 0 && r.paired === 0
                        ? "Os piques antitorção já estavam no lugar."
                        : `${r.added} ${r.added === 1 ? "pique novo" : "piques novos"} na lateral e na entreperna, ${r.paired} repetido${r.paired === 1 ? "" : "s"} do outro lado da costura.`;
                    setStatus({ tone: "ok", text: [done, ...r.warnings].join(" ") });
                  }}
                  onAddDart={(d) => {
                    const r = addDart(doc, piece.id, d);
                    if (r.dartId) apply(r.doc);
                  }}
                  onUpdateDart={(id, patch) => {
                    const next = updateDart(doc, piece.id, id, patch);
                    if (next !== doc) apply(next);
                  }}
                  onRemoveDart={(id) => apply(removeDart(doc, piece.id, id))}
                  onTransferDart={(id) => {
                    setTool("transfer");
                    setTransferFrom({ pieceId: piece.id, dartId: id });
                  }}
                />
              )}
              {sel.kind === "segment" && !readOnly && viewingBase && (
                <SpreadControl
                  key={`${piece.id}:${sel.index}`}
                  piece={piece}
                  segment={sel.index}
                  onSpread={(spec) => {
                    const r = spreadPiece(doc, piece.id, spec);
                    if (r.error) {
                      setStatus({ tone: "error", text: r.error });
                      return;
                    }
                    apply(r.doc);
                    setSelection({ kind: "piece", pieceId: piece.id });
                    setFitKey((k) => k + 1);
                    setStatus({ tone: "ok", text: r.warnings.join(" ") });
                  }}
                />
              )}
              {sel.kind === "segment" && !readOnly && viewingBase && (
                <ParallelLineControl
                  onCreate={(distance) => {
                    const r = addParallelLine(doc, piece.id, sel.index, distance);
                    if (r.lineId) apply(r.doc);
                    else setStatus({ tone: "error", text: "Não deu para criar a paralela com essa distância." });
                  }}
                />
              )}
            </div>
          )}

          {!printing && seamAlerts.length > 0 && (
            <div className="space-y-1.5 rounded-xl bg-linha/10 px-3.5 py-3 text-sm text-linha" role="status" data-costura-aberta>
              {seamAlerts.slice(0, 4).map((a) => (
                <p key={a}>{a}</p>
              ))}
              {seamAlerts.length > 4 && <p className="text-xs">E mais {seamAlerts.length - 4}.</p>}
            </div>
          )}

          {!printing && loose.map((a) => (
            <div key={a.kind} className="space-y-2 rounded-xl bg-linha/10 px-3.5 py-3 text-sm text-linha" role="status" data-parte-solta={a.kind}>
              <p>{a.text}</p>
              <ul className="space-y-1.5">
                {a.pieces.slice(0, 4).map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">{p.name}</span>
                    {!readOnly && (
                      <button type="button" className="text-xs underline underline-offset-2 hover:text-tinta" onClick={() => fixLoose(p.id, a.kind)} data-resolver={p.id}>
                        {a.kind === "sem-posicao" ? "Escolher o lado do corpo" : "Escolher a borda para costurar"}
                      </button>
                    )}
                    {!readOnly && a.kind === "sem-posicao" && (
                      <button
                        type="button"
                        className="text-xs underline underline-offset-2 hover:text-tinta"
                        title="Vista, pertingal, saco do bolso: é cortada e entra na ficha, mas fica por dentro da roupa"
                        onClick={() => apply(setInternal(doc, p.id, true))}
                      >
                        É peça interna
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {a.pieces.length > 4 && <p className="text-xs">E mais {a.pieces.length - 4}.</p>}
            </div>
          ))}

          {heavy && !readOnly && (
            <p className="rounded-xl bg-linha/10 px-3.5 py-3 text-sm text-linha" role="status" data-document-weight>
              {heavy}
            </p>
          )}

          {errors.length > 0 && (
            <div className={ui.error} role="alert">
              <p className="font-medium">Corrija antes de salvar:</p>
              <ul className="mt-1 list-disc pl-4">
                {errors.slice(0, 5).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {onSave && !readOnly && (
            <div className={`${ui.card} space-y-3 p-4`}>
              <label className="block text-xs">
                <span className="font-medium">Descrição da versão (opcional)</span>
                {(() => {
                  const field = {
                    className: `${ui.input} text-sm`,
                    value: note,
                    maxLength: 500,
                    placeholder: "Ex.: barra +4 cm depois da prova",
                    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                      setMessage(e.target.value);
                      setNoteTyped(true);
                    },
                  };
                  // Com ajustes marcados a nota é comprida: precisa aparecer inteira para conferir.
                  return marked.length > 0 ? <textarea {...field} rows={4} /> : <input {...field} />;
                })()}
              </label>
              {marked.length > 0 && (
                <p className="text-xs text-tinta-suave" data-adjustments-marked>
                  {marked.length === 1 ? "Esta versão marca 1 ajuste da prova como feito." : `Esta versão marca ${marked.length} ajustes da prova como feitos.`}
                </p>
              )}
              <button type="button" className={`${ui.buttonPrimary} w-full`} onClick={() => void save()} title="Ctrl+S" disabled={!canSave || saving || errors.length > 0}>
                {saving ? "Salvando…" : "Salvar nova versão"}
              </button>
            </div>
          )}

          {status && (
            <p className={`lg:hidden ${status.tone === "ok" ? ui.success : ui.error}`} role={status.tone === "ok" ? "status" : "alert"}>
              {status.text}
            </p>
          )}
          </div>
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PiecesPanel({
  doc,
  readOnly,
  onSelect,
  onAdd,
}: {
  doc: PatternDocument;
  readOnly: boolean;
  onSelect: (id: string) => void;
  onAdd: (name: string, widthMm: number, heightMm: number) => void;
}) {
  const [name, setName] = useState("");
  const [w, setW] = useState<number | null>(200);
  const [h, setH] = useState<number | null>(600);
  return (
    <div className="space-y-4">
      <div className={`${ui.card} p-4`}>
        <h2 className={ui.eyebrow}>Partes</h2>
        {doc.pieces.length === 0 ? (
          <p className="mt-2 text-xs text-tinta-suave">Nenhuma parte ainda. Comece por um retângulo e ajuste os pontos.</p>
        ) : (
          <ul className="mt-2 divide-y divide-tinta/10">
            {doc.pieces.map((p) => (
              <li key={p.id}>
                <button type="button" className="flex w-full items-center justify-between py-2 text-left text-sm hover:text-linha" onClick={() => onSelect(p.id)}>
                  <span>{p.name}</span>
                  <span className="text-xs text-tinta-suave">{Object.keys(p.points).length} pontos</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-tinta-suave">
          Grade: {doc.sizes.join(", ")} · base {doc.baseSize}
        </p>
      </div>

      {!readOnly && (
        <form
          className={`${ui.card} space-y-3 p-4`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!w || !h) return;
            onAdd(name || `Parte ${doc.pieces.length + 1}`, w, h);
            setName("");
          }}
        >
          <h2 className={ui.eyebrow}>Nova parte</h2>
          <label className="block text-xs">
            <span className="font-medium">Nome</span>
            <input className={`${ui.input} text-sm`} value={name} maxLength={120} placeholder="Ex.: Frente" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <CmField label="Largura" valueMm={w} min={10} max={3000} onCommit={setW} />
            <CmField label="Altura" valueMm={h} min={10} max={3000} onCommit={setH} />
          </div>
          <button type="submit" className={`${ui.buttonPrimary} w-full`}>
            Criar retângulo
          </button>
        </form>
      )}
    </div>
  );
}

/** Número da costura para mostrar (posição na lista, a partir de 1). */
const SIDE_LABEL: Record<BodySide, string> = { frente: "Frente", costas: "Costas", esquerda: "Lado esquerdo", direita: "Lado direito" };
const ANCHOR_LABEL: Record<BodyAnchor, string> = { ombro: "Ombro", busto: "Busto", cintura: "Cintura", quadril: "Quadril" };

function PieceInspector({
  doc,
  piece,
  readOnly,
  onRename,
  onSeam,
  onFabricRole,
  onPlacement,
  onInternal,
  onCutPair,
  onGrainAngle,
  onSelectSegment,
  onDuplicate,
  onMirror,
  onRemove,
}: {
  doc: PatternDocument;
  piece: Piece;
  readOnly: boolean;
  onRename: (n: string) => void;
  onSeam: (mm: number) => void;
  onFabricRole: (role: FabricRole) => void;
  onPlacement: (p: PiecePlacement | null) => void;
  /** Peça interna: cortada e na ficha, mas fora da Prova, do desenho técnico e das medidas. */
  onInternal: (on: boolean) => void;
  onCutPair: (on: boolean) => void;
  /** Fio em graus a partir do urdume (0° urdume, 90° trama, 45° viés); null tira o fio. */
  onGrainAngle: (deg: number | null) => void;
  /** Amplia a parte para compensar o encolhimento do tecido (% no urdume e % na trama). */
  onSelectSegment: (i: number) => void;
  onDuplicate: () => void;
  onMirror: (axis: MirrorAxis) => void;
  onRemove: () => void;
}) {
  const lengths = segmentLengths(piece);
  const cut = seamAllowanceOutline(piece);
  const placement = piece.placement;
  const grainDeg = grainAngleOf(piece);
  return (
    <div className="space-y-4">
      <TextField key={`nome-${piece.id}-${piece.name}`} label="Nome da parte" value={piece.name} disabled={readOnly} onCommit={onRename} />
      <label className="block text-xs">
        <span className="font-medium">Matéria-prima da parte</span>
        <select
          className={`${ui.input} text-sm`}
          value={piece.fabricRole ?? "principal"}
          disabled={readOnly}
          onChange={(e) => onFabricRole(e.target.value as FabricRole)}
          data-fabric-role
        >
          {FABRIC_ROLES.map((r) => (
            <option key={r} value={r}>
              {FABRIC_ROLE_PT[r]}
            </option>
          ))}
        </select>
      </label>
      <CmField
        key={`margem-${piece.id}-${piece.seamAllowance}`}
        label="Margem de costura padrão"
        valueMm={piece.seamAllowance}
        min={0}
        max={100}
        disabled={readOnly}
        onCommit={(mm) => mm !== null && onSeam(mm)}
      />
      <SeamPresetChips valueMm={piece.seamAllowance} disabled={readOnly} onPick={onSeam} />
      <label className="flex items-start gap-2 text-sm" title={piece.fold !== undefined ? "Parte cortada na dobra não é cortada em par" : undefined}>
        <input
          type="checkbox"
          className="mt-1"
          checked={!!piece.cutPair}
          disabled={readOnly || piece.fold !== undefined}
          onChange={(e) => onCutPair(e.target.checked)}
          data-cut-pair
        />
        <span>
          Cortar par (espelhado)
          <span className="block text-xs text-tinta-suave">
            {piece.fold !== undefined
              ? "Desmarque a dobra para cortar em par."
              : "Duas peças, a segunda espelhada (ex.: frente da calça). Na Prova, uma de cada lado."}
          </span>
        </span>
      </label>
      <fieldset className="space-y-2 border-t border-tinta/10 pt-3">
        <legend className="text-xs font-medium">Na Prova</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs">
            <span>Lado do corpo</span>
            <select
              className={`${ui.input} text-sm`}
              value={placement?.side ?? ""}
              disabled={readOnly}
              data-body-side
              onChange={(e) => {
                const side = e.target.value as BodySide | "";
                onPlacement(side ? { side, anchor: placement?.anchor ?? "cintura", offset: placement?.offset ?? 0 } : null);
              }}
            >
              <option value="">Não vai para a Prova</option>
              {BODY_SIDES.map((s) => (
                <option key={s} value={s}>
                  {SIDE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            <span>Borda de cima na altura do</span>
            <select
              className={`${ui.input} text-sm`}
              value={placement?.anchor ?? "cintura"}
              disabled={readOnly || !placement}
              onChange={(e) => placement && onPlacement({ ...placement, anchor: e.target.value as BodyAnchor })}
            >
              {BODY_ANCHORS.map((a) => (
                <option key={a} value={a}>
                  {ANCHOR_LABEL[a]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!placement && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={!!piece.internal} disabled={readOnly} onChange={(e) => onInternal(e.target.checked)} data-internal />
            <span>
              Peça interna
              <span className="block text-xs text-tinta-suave">
                Vista, pertingal, saco do bolso: é cortada e entra na ficha, mas não aparece na Prova, no desenho técnico nem na tabela de medidas.
              </span>
            </span>
          </label>
        )}
        {placement && (
          <label className="block text-xs">
            <span>Veste um membro</span>
            <select
              className={`${ui.input} text-sm`}
              value={placement.arm ? `braco:${placement.arm}` : placement.leg ? `perna:${placement.leg}` : ""}
              disabled={readOnly}
              onChange={(e) => {
                const [kind, side] = e.target.value.split(":") as ["perna" | "braco" | "", BodyLeg | undefined];
                const next: PiecePlacement = { ...placement };
                delete next.leg;
                delete next.arm;
                if (kind === "perna" && side) next.leg = side;
                if (kind === "braco" && side) next.arm = side;
                onPlacement(next);
              }}
              data-limb
            >
              <option value="">Nenhum (saia, blusa, corpo)</option>
              <option value="perna:esquerda">Perna esquerda, abaixo do gancho{piece.cutPair ? " (o par veste a direita)" : ""}</option>
              <option value="perna:direita">Perna direita, abaixo do gancho{piece.cutPair ? " (o par veste a esquerda)" : ""}</option>
              <option value="braco:esquerda">Braço esquerdo, manga{piece.cutPair ? " (o par veste o direito)" : ""}</option>
              <option value="braco:direita">Braço direito, manga{piece.cutPair ? " (o par veste o esquerdo)" : ""}</option>
            </select>
          </label>
        )}
        {placement && (
          <CmField
            key={`ajuste-${piece.id}-${placement.offset}`}
            label="Ajuste de altura (sobe com positivo)"
            valueMm={placement.offset}
            min={-1000}
            max={1000}
            disabled={readOnly}
            onCommit={(mm) => onPlacement({ ...placement, offset: mm ?? 0 })}
          />
        )}
      </fieldset>
      <fieldset className="space-y-2 border-t border-tinta/10 pt-3" data-fio>
        <legend className="text-xs font-medium">Fio do tecido</legend>
        <p className="text-xs text-tinta-suave">
          {grainDeg === null ? "Sem fio desenhado (o encaixe usa o vertical)." : `Fio a ${grainDeg}° do urdume.`}
        </p>
        {!readOnly && (
          <div className="grid grid-cols-2 gap-2">
            {GRAIN_PRESETS.map((g) => (
              <button
                key={g.deg}
                type="button"
                className={`${ui.buttonGhost} text-xs`}
                aria-pressed={grainDeg === g.deg}
                onClick={() => onGrainAngle(g.deg)}
                data-grain={g.deg}
              >
                {g.label}
              </button>
            ))}
            {piece.grainline && (
              <button type="button" className={`${ui.buttonGhost} text-xs`} onClick={() => onGrainAngle(null)}>
                Tirar fio
              </button>
            )}
          </div>
        )}
      </fieldset>
      <div data-segments>
        <h3 className={ui.eyebrow}>Segmentos</h3>
        <ul className="mt-1 divide-y divide-tinta/10 text-sm">
          {piece.outline.map((seg, i) => {
            const seam = seamAt(doc, { piece: piece.id, segment: i });
            return (
            <li key={i}>
              <button type="button" className="flex w-full justify-between py-1.5 text-left hover:text-linha" onClick={() => onSelectSegment(i)}>
                <span>
                  {i + 1}. {seg.kind === "cubic" ? "curva" : "reta"}
                  {piece.seamAllowanceByEdge?.[i] !== undefined && <span className="text-xs text-linha"> · margem própria</span>}
                  {piece.fold === i && <span className="text-xs text-tinta-suave"> · dobra</span>}
                  {seam && <span className="text-xs text-costura"> · costura {seamNumber(doc, seam)}</span>}
                </span>
                <span className="font-mono text-xs">{formatCm(lengths[i] ?? 0)} cm</span>
              </button>
            </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-tinta-suave">Contorno de corte com {cut.length} vértices.</p>
      </div>
      {!readOnly && (
        <div className="space-y-2" data-piece-actions>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" className={ui.buttonGhost} onClick={onDuplicate} title="Cria uma cópia ao lado, sem as costuras" data-duplicate-piece>
              Duplicar
            </button>
            <button type="button" className={ui.buttonGhost} onClick={() => onMirror("vertical")} title="Espelha da esquerda para a direita" data-mirror-piece="vertical">
              Espelhar ↔
            </button>
            <button type="button" className={ui.buttonGhost} onClick={() => onMirror("horizontal")} title="Espelha de cima para baixo" data-mirror-piece="horizontal">
              Espelhar ↕
            </button>
          </div>
          <button type="button" className={`${ui.buttonGhost} w-full text-linha`} onClick={onRemove}>
            Apagar parte
          </button>
        </div>
      )}
    </div>
  );
}

const GRAIN_PRESETS: { deg: number; label: string }[] = [
  { deg: 0, label: "0° urdume" },
  { deg: 90, label: "90° trama" },
  { deg: 45, label: "45° viés" },
];

/** Ângulo do fio da parte em graus a partir do urdume (eixo Y), de 0 a 179; null sem fio. */
function grainAngleOf(piece: Piece): number | null {
  const g = piece.grainline;
  if (!g) return null;
  const dx = g.to.x - g.from.x;
  const dy = g.to.y - g.from.y;
  if (Math.hypot(dx, dy) < 1e-6) return null;
  const deg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
  return ((deg % 180) + 180) % 180;
}

/**
 * Encolhimento com memória (Fase 12.9): amplia o molde inteiro pelo % do
 * tecido do produto (ou digitado), grava o registro e recusa aplicar de novo;
 * "Desfazer encolhimento" faz a conta inversa. Cada um é uma edição (Ctrl+Z).
 */
function ShrinkagePanel({
  doc,
  fabric,
  readOnly,
  onApply,
}: {
  doc: PatternDocument;
  fabric: EditorFabric | null;
  readOnly: boolean;
  onApply: (next: PatternDocument) => void;
}) {
  const initial = shrinkageDefaults(fabric);
  const [warp, setWarp] = useState(initial.warp);
  const [weft, setWeft] = useState(initial.weft);
  const [error, setError] = useState<string | null>(null);
  const record = doc.shrinkage;
  const warnings = shrinkageWarnings(record, fabric);
  return (
    <section className={`${ui.card} space-y-2 p-4`} data-encolhimento={record ? "aplicado" : "nao"}>
      <h3 className={ui.eyebrow}>Encolhimento</h3>
      {record ? (
        <>
          <p className="text-sm" data-encolhimento-texto>{shrinkageAppliedText(record, fabric)}</p>
          {!readOnly && (
            <button
              type="button"
              className={`${ui.buttonGhost} w-full`}
              onClick={() => {
                const r = undoShrinkage(doc);
                if (r.error) return setError(r.error);
                setError(null);
                onApply(r.doc);
              }}
            >
              Desfazer encolhimento
            </button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-tinta-suave">Molde sem compensação de encolhimento.</p>
          {!readOnly && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs">
                  <span>Urdume (%)</span>
                  <input className={`${ui.input} text-sm`} inputMode="decimal" value={warp} placeholder="0" onChange={(e) => setWarp(e.target.value)} />
                </label>
                <label className="block text-xs">
                  <span>Trama (%)</span>
                  <input className={`${ui.input} text-sm`} inputMode="decimal" value={weft} placeholder="0" onChange={(e) => setWeft(e.target.value)} />
                </label>
              </div>
              <button
                type="button"
                className={`${ui.buttonGhost} w-full`}
                onClick={() => {
                  const v = parseShrinkageFields(warp, weft);
                  if ("error" in v) return setError(v.error);
                  const fabricId = fieldsMatchFabric(fabric, v.warpPct, v.weftPct) ? fabric?.id : undefined;
                  const r = applyShrinkage(doc, { ...v, fabricId }, new Date().toISOString());
                  if (r.error) return setError(r.error);
                  setError(null);
                  onApply(r.doc);
                }}
              >
                Aplicar no molde inteiro
              </button>
              <p className="text-xs text-tinta-suave">
                {fabricHasShrinkage(fabric) ? `% do tecido ${fabric.name}. ` : ""}Amplia cada parte pelo fio dela para a peça voltar à medida depois de lavada. Fica gravado na versão; para trocar o %, desfaça antes.
              </p>
            </>
          )}
        </>
      )}
      {warnings.map((w) => (
        <p key={w} className="text-xs text-linha" role="status" data-encolhimento-aviso>
          {w}
        </p>
      ))}
      {error && <p className="text-xs text-linha">{error}</p>}
    </section>
  );
}

function PointInspector({
  piece,
  pointId,
  readOnly,
  onMove,
  onStep,
  onRemove,
}: {
  piece: Piece;
  pointId: string;
  readOnly: boolean;
  onMove: (p: Point) => void;
  /** Anda a partir de onde está. */
  onStep: (d: Point) => void;
  onRemove: () => void;
}) {
  const p = piece.points[pointId]!;
  const canRemove = piece.outline.length > 3;
  const out = outwardAt(piece, pointId);
  return (
    <div className="space-y-4">
      <div>
        <h3 className={ui.eyebrow}>Ponto selecionado</h3>
        <p className="mt-1 text-sm">
          <strong className="font-mono">{pointId}</strong> de {piece.name}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <CmField key={`x-${p.x}`} label="Horizontal (X)" valueMm={p.x} disabled={readOnly} onCommit={(mm) => mm !== null && onMove({ x: mm, y: p.y })} />
        <CmField key={`y-${p.y}`} label="Vertical (Y)" valueMm={p.y} disabled={readOnly} onCommit={(mm) => mm !== null && onMove({ x: p.x, y: mm })} />
      </div>
      {!readOnly && <MoveControl onMove={onStep} onOut={out ? (mm) => onStep({ x: out.x * mm, y: out.y * mm }) : undefined} />}
      {!readOnly && (
        <button type="button" className={`${ui.buttonGhost} w-full`} onClick={onRemove} disabled={!canRemove} title="Delete">
          {canRemove ? "Apagar ponto" : "A parte precisa de pelo menos 3 pontos"}
        </button>
      )}
    </div>
  );
}

function SegmentInspector({
  doc,
  piece,
  index,
  readOnly,
  viewingBase,
  onToggle,
  onMirror,
  onSplit,
  onSeam,
  onLength,
  onCurveLength,
  onStep,
  onOut,
  onStartSew,
  onSewPair,
  onUnsew,
  onFlip,
  onJoin,
  onFold,
  onAddNotch,
  onUpdateNotch,
  onRemoveNotch,
  onPairNotch,
  onUnlinkNotch,
  onRealignNotch,
  onAntiTwist,
  onEase,
  onTolerance,
  onAddDart,
  onUpdateDart,
  onRemoveDart,
  onTransferDart,
}: {
  doc: PatternDocument;
  piece: Piece;
  index: number;
  readOnly: boolean;
  /** Comprimento exato só no tamanho base (os outros vêm da gradação). */
  viewingBase: boolean;
  onLength: (mm: number) => void;
  onCurveLength: (mm: number, mode: CurveLengthMode) => void;
  /** A borda inteira anda (as duas pontas juntas). */
  onStep: (d: Point) => void;
  /** Para fora (positivo) ou para dentro da parte, com as pontas escorregando pelas vizinhas. */
  onOut: (mm: number) => void;
  onToggle: () => void;
  /** Espelha a parte inteira pela reta deste segmento (só segmento reto). */
  onMirror: () => void;
  onSplit: () => void;
  onSeam: (mm: number | null) => void;
  onStartSew: () => void;
  onSewPair: () => void;
  onUnsew: (seamId: string) => void;
  onFlip: (seamId: string) => void;
  onJoin?: (seamId: string) => void;
  onFold: (on: boolean) => void;
  onAddNotch: (n: NewNotch) => void;
  onUpdateNotch: (id: string, patch: Partial<NewNotch>) => void;
  onRemoveNotch: (id: string) => void;
  onPairNotch: (id: string) => void;
  onUnlinkNotch: (id: string) => void;
  onRealignNotch: (id: string) => void;
  onAntiTwist: () => void;
  onEase: (seamId: string, mm: number) => void;
  onTolerance: (seamId: string, mm: number | null) => void;
  onAddDart: (d: NewDart) => void;
  onUpdateDart: (id: string, patch: Partial<NewDart>) => void;
  onRemoveDart: (id: string) => void;
  onTransferDart?: (id: string) => void;
}) {
  const seg = piece.outline[index]!;
  const len = segmentLengths(piece)[index] ?? 0;
  const own = piece.seamAllowanceByEdge?.[index] ?? null;
  const isFold = piece.fold === index;
  const seam = seamAt(doc, { piece: piece.id, segment: index });
  const names = edgeNames(doc)[piece.id] ?? [];
  const isLeg = names.some((n) => n?.startsWith("lateral")) && names.some((n) => n?.startsWith("entrepernas"));
  const pairIssues = notchPairIssues(doc);
  const pairStates = Object.fromEntries((piece.notches ?? []).map((n) => [n.id, notchPairState(doc, piece.id, n.id, pairIssues)]));
  return (
    <div className="space-y-4">
      <p className="text-sm">
        Segmento {index + 1} de {piece.name}: <strong>{seg.kind === "cubic" ? "curva" : "reta"}</strong>, {formatCm(len)} cm
      </p>
      {seg.kind === "line" && !readOnly && viewingBase && (
        <CmField
          key={`comp-${piece.id}-${index}-${len}`}
          label="Comprimento exato (move o ponto final)"
          valueMm={Math.round(len * 10) / 10}
          min={1}
          max={10000}
          onCommit={(mm) => mm !== null && onLength(mm)}
        />
      )}
      {seg.kind === "cubic" && !readOnly && viewingBase && <CurveLength key={`curva-${piece.id}-${index}`} lengthMm={len} onLength={onCurveLength} />}
      {!readOnly && viewingBase && <MoveControl onMove={onStep} onOut={isFold ? undefined : onOut} />}
      {seam ? (
        <>
          <SeamInfo
            key={`${seam.id}:${piece.id}:${index}`}
            doc={doc}
            seam={seam}
            pieceId={piece.id}
            index={index}
            readOnly={readOnly}
            onUnsew={onUnsew}
            onFlip={onFlip}
            onEase={onEase}
            onTolerance={onTolerance}
          />
          {!readOnly && viewingBase && onJoin && seam.a.piece !== seam.b.piece && (
            <button
              type="button"
              className={`${ui.buttonGhost} w-full`}
              data-join-seam={seam.id}
              title="Une as duas partes numa só por esta costura (a outra parte gira até encostar)"
              onClick={() => onJoin(seam.id)}
            >
              Juntar as duas partes por esta costura
            </button>
          )}
        </>
      ) : (
        !readOnly && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={ui.buttonGhost} onClick={onStartSew} disabled={isFold} title={isFold ? "A dobra não é costurada" : undefined}>
              Costurar com…
            </button>
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={() => onFold(!isFold)}
              disabled={!isFold && (seg.kind !== "line" || !!piece.cutPair)}
              title={!isFold && piece.cutPair ? "Parte de cortar par não tem dobra" : !isFold && seg.kind !== "line" ? "A dobra precisa ser reta" : undefined}
            >
              {isFold ? "Desmarcar dobra" : "Marcar como dobra"}
            </button>
            {piece.cutPair && (
              <button type="button" className={`${ui.buttonGhost} col-span-2`} onClick={onSewPair} data-sew-pair>
                Costurar com o par (gancho)
              </button>
            )}
          </div>
        )
      )}
      {isFold && (
        <p className="text-xs text-tinta-suave">Dobra: a parte é cortada no tecido dobrado e, na Prova, vira inteira espelhada por este segmento.</p>
      )}
      {!readOnly && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={ui.buttonGhost} onClick={onToggle}>
            {seg.kind === "cubic" ? "Virar reta" : "Virar curva"}
          </button>
          <button type="button" className={ui.buttonGhost} onClick={onSplit}>
            Inserir ponto
          </button>
          {seg.kind === "line" && viewingBase && (
            <button type="button" className={`${ui.buttonGhost} col-span-2`} onClick={onMirror} data-mirror-segment title="A parte passa para o outro lado desta reta; o segmento fica onde está">
              Espelhar a parte por este segmento
            </button>
          )}
        </div>
      )}
      <CmField
        key={`seg-${index}-${own}`}
        label="Margem deste segmento"
        valueMm={own}
        allowEmpty
        min={0}
        max={100}
        placeholder={`padrão: ${formatCm(piece.seamAllowance)}`}
        disabled={readOnly}
        onCommit={onSeam}
      />
      <SeamPresetChips valueMm={own ?? undefined} disabled={readOnly} onPick={onSeam} />
      <SegmentNotchesAndDartsPanel
        piece={piece}
        segment={index}
        segmentLength={len}
        readOnly={readOnly || !viewingBase}
        onAddNotch={onAddNotch}
        onUpdateNotch={onUpdateNotch}
        onRemoveNotch={onRemoveNotch}
        pairStates={pairStates}
        onPairNotch={onPairNotch}
        onUnlinkNotch={onUnlinkNotch}
        onRealignNotch={onRealignNotch}
        onAntiTwist={isLeg ? onAntiTwist : undefined}
        onAddDart={onAddDart}
        onUpdateDart={onUpdateDart}
        onRemoveDart={onRemoveDart}
        onTransferDart={readOnly || !viewingBase ? undefined : onTransferDart}
      />
      {seg.kind === "cubic" && !readOnly && <p className="text-xs text-tinta-suave">Arraste os quadradinhos vermelhos para ajustar a curva.</p>}
    </div>
  );
}

/**
 * Com quem o segmento está costurado, a diferença de comprimento, o
 * embebimento combinado, a tolerância e o sentido (Fase 12.8).
 */
function SeamInfo({
  doc,
  seam,
  pieceId,
  index,
  readOnly,
  onUnsew,
  onFlip,
  onEase,
  onTolerance,
}: {
  doc: PatternDocument;
  seam: Seam;
  pieceId: string;
  index: number;
  readOnly: boolean;
  onUnsew: (seamId: string) => void;
  onFlip: (seamId: string) => void;
  onEase: (seamId: string, mm: number) => void;
  onTolerance: (seamId: string, mm: number | null) => void;
}) {
  const self = seam.a.piece === seam.b.piece && seam.a.segment === seam.b.segment;
  const here = seamFromHere(doc, seam, pieceId, index);
  const other = here.thisIsA ? seam.b : seam.a;
  const otherName = doc.pieces.find((p) => p.id === other.piece)?.name ?? other.piece;
  const { diff, ease, off, tolerance } = here;
  const fits = Math.abs(off) <= tolerance + 1e-9;
  // Quem embebe: o lado combinado, ou, sem embebimento, o lado que hoje é maior.
  const [thisSide, setThisSide] = useState(ease !== 0 ? ease > 0 : diff >= 0);
  const easeSide = ease !== 0 ? ease > 0 : thisSide;
  const setEase = (mm: number, side = easeSide) => onEase(seam.id, here.easeFor(mm, side));
  const tolPreset = SEAM_TOLERANCE_PRESETS.some((p) => p.mm === tolerance);
  return (
    <div className="space-y-2 rounded-md border border-costura/30 bg-costura/5 p-3 text-xs" data-seam-info={seam.id}>
      <p className="text-sm">
        <strong className="text-costura">Costura {seamNumber(doc, seam)}</strong>{" "}
        {self ? `com o mesmo segmento do par espelhado de ${otherName}.` : `com o segmento ${other.segment + 1} de ${otherName}.`}
      </p>
      <p>
        {Math.abs(diff) < 0.05
          ? "Os dois lados têm o mesmo comprimento."
          : `Este lado tem ${formatCm(Math.abs(diff))} cm a ${diff > 0 ? "mais" : "menos"} que o outro.`}
      </p>
      {ease !== 0 && (
        <p>
          Embebimento combinado: <strong>{formatCm(Math.abs(ease))} cm</strong> {ease > 0 ? "neste lado" : `em ${otherName}`}.
        </p>
      )}
      <p className={fits ? "text-tinta-suave" : "font-medium text-linha"} data-seam-fit={fits ? "ok" : "aberta"}>
        {fits
          ? `Fecha${ease !== 0 ? " com o embebimento" : ""} (tolerância ${formatSmall(tolerance)}).`
          : offWord(ease, off) === "falta"
            ? `${formatSmall(Math.abs(off)).startsWith("1 ") ? "Falta" : "Faltam"} ${formatSmall(Math.abs(off))} para o embebimento combinado: passa da tolerância de ${formatSmall(tolerance)}.`
            : `Sobra ${formatSmall(Math.abs(off))}${ease !== 0 ? " além do embebimento" : ""}: passa da tolerância de ${formatSmall(tolerance)}.`}
      </p>
      <p className="text-tinta-suave">
        {seam.direction === "opposite"
          ? "Junta o começo deste segmento com o fim do outro."
          : "Junta o começo deste segmento com o começo do outro."}
      </p>
      {!readOnly && !self && (
        <div className="space-y-2 border-t border-costura/20 pt-2">
          <div className="grid grid-cols-2 gap-2">
            <CmField
              key={`ease-${seam.id}-${ease}`}
              label="Embebimento"
              valueMm={Math.abs(ease)}
              min={0}
              max={100}
              onCommit={(mm) => mm !== null && setEase(mm)}
            />
            <label className="block text-xs">
              <span className="font-medium">Quem embebe</span>
              <select
                className={`${ui.input} mt-1 py-1.5 text-sm`}
                value={easeSide ? "este" : "outro"}
                data-ease-side
                onChange={(e) => {
                  const side = e.target.value === "este";
                  setThisSide(side);
                  if (ease !== 0) setEase(Math.abs(ease), side);
                }}
              >
                <option value="este">Este lado</option>
                <option value="outro">{otherName}</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5" data-ease-presets>
            {SEAM_EASE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.hint}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${Math.abs(ease) === p.mm ? "border-costura bg-costura/10" : "border-tinta/20 hover:border-tinta/50"}`}
                onClick={() => setEase(p.mm)}
              >
                {p.name}
              </button>
            ))}
            {Math.abs(off) > 0.05 && Math.abs(diff) >= 0.5 && (
              <button
                type="button"
                className="rounded-full border border-tinta/20 px-2 py-0.5 text-[11px] hover:border-tinta/50"
                title="Grava a diferença de agora, no tamanho base, como embebimento combinado"
                data-ease-from-diff
                onClick={() => {
                  setThisSide(diff >= 0);
                  setEase(Math.abs(diff), diff >= 0);
                }}
              >
                Usar a diferença ({formatCm(Math.abs(diff))} cm)
              </button>
            )}
          </div>
          <label className="block text-xs">
            <span className="font-medium">Tolerância</span>
            <select
              className={`${ui.input} mt-1 py-1.5 text-sm`}
              value={String(tolerance)}
              data-seam-tolerance
              onChange={(e) => onTolerance(seam.id, Number(e.target.value))}
            >
              {SEAM_TOLERANCE_PRESETS.map((p) => (
                <option key={p.id} value={String(p.mm)} title={p.hint}>
                  {p.name}
                  {p.id === "justa" ? " (padrão)" : ""}
                </option>
              ))}
              {!tolPreset && <option value={String(tolerance)}>{formatSmall(tolerance)}</option>}
            </select>
          </label>
        </div>
      )}
      {!readOnly && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={ui.buttonGhost} onClick={() => onFlip(seam.id)}>
            Inverter sentido
          </button>
          <button type="button" className={ui.buttonGhost} onClick={() => onUnsew(seam.id)}>
            Desfazer costura
          </button>
        </div>
      )}
    </div>
  );
}

function GradePanel({
  doc,
  readOnly,
  onSizes,
  onBase,
  chartGrade,
  onApplyChart,
  blocks,
  copyFrom,
}: {
  doc: PatternDocument;
  readOnly: boolean;
  /** "Copiar a gradação de outro molde" (Fase 12.13), no fim do painel. */
  copyFrom?: React.ReactNode;
  /** "Separar em dois blocos" (Fase 12.10). Sem ele, o alerta de quebra de bloco só avisa. */
  blocks?: { onSplit: () => Promise<string | null>; blockedReason: string | null } | null;
  /** Devolve false se a grade foi recusada. */
  onSizes: (sizes: string[]) => boolean;
  onBase: (base: string) => void;
  chartGrade: ChartGrade | null;
  /** Devolve o motivo se não deu para adotar a grade da tabela. */
  onApplyChart: (grade: ChartGrade) => string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const differsFromChart =
    chartGrade !== null &&
    (chartGrade.baseSize !== doc.baseSize ||
      chartGrade.sizes.length !== doc.sizes.length ||
      chartGrade.sizes.some((s, i) => s !== doc.sizes[i]));
  return (
    <div className={`${ui.card} space-y-3 p-4`}>
      <h2 className={ui.eyebrow}>Gradação</h2>
      {chartGrade && (
        <div className="rounded-md bg-papel-escuro px-3 py-2 text-xs">
          <p>
            Tabela ligada: <strong>{chartGrade.name}</strong> ({chartGrade.sizes.join(", ")}
            {chartGrade.baseSize ? `; base ${chartGrade.baseSize}` : ""})
          </p>
          {differsFromChart && !readOnly && (
            <button
              type="button"
              className="mt-1 underline"
              onClick={() => setError(onApplyChart(chartGrade))}
            >
              Usar a grade da tabela
            </button>
          )}
          {!differsFromChart && <p className="mt-1 text-tinta-suave">O molde já usa esta grade.</p>}
        </div>
      )}
      <TextField
        key={doc.sizes.join(",")}
        label="Tamanhos, do menor ao maior"
        value={doc.sizes.join(", ")}
        disabled={readOnly}
        onCommit={(text) => {
          const sizes = text.split(/[,;\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
          const ok = onSizes(sizes);
          setError(
            ok
              ? null
              : `A grade precisa incluir o tamanho base (${doc.baseSize}) e não pode repetir tamanhos.`,
          );
        }}
      />
      {error && <p className="text-xs text-linha">{error}</p>}
      <label className="block text-xs">
        <span className="font-medium">Tamanho base (o que você desenha)</span>
        <select
          className={`${ui.input} text-sm`}
          value={doc.baseSize}
          disabled={readOnly}
          onChange={(e) => onBase(e.target.value)}
        >
          {doc.sizes.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-tinta-suave">
        Trocar o base não muda nenhum tamanho: só passa a desenhar a partir dele.
      </p>
      {(() => {
        const warn = blockBreakWarning(doc.sizes);
        return warn ? (
          <div className="space-y-2 rounded-md border border-linha/30 bg-linha/5 px-3 py-2 text-xs text-linha" data-block-break-warning>
            <p>{warn}</p>
            {blocks && !readOnly && <SplitBlocksButton doc={doc} blocks={blocks} />}
          </div>
        ) : null;
      })()}
      {copyFrom}
    </div>
  );
}

/**
 * Fase 12.10: separa o molde em dois (regular e plus), cada um com o seu base.
 * Pede confirmação dizendo o que acontece; o servidor refaz a divisão pela versão salva.
 */
function SplitBlocksButton({ doc, blocks }: { doc: PatternDocument; blocks: { onSplit: () => Promise<string | null>; blockedReason: string | null } }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const split = splitBlocks(doc);
  if ("error" in split) return null;
  const regular = sizeRange(split.regularSizes);
  const plus = sizeRange(split.plusSizes);
  return (
    <div className="space-y-1 text-tinta">
      <button
        type="button"
        className={`${ui.buttonGhost} w-full`}
        disabled={pending || blocks.blockedReason !== null}
        data-split-blocks
        onClick={async () => {
          const ok = window.confirm(
            `Separar em dois blocos?\n\nEste molde fica com o bloco regular (${regular}, base ${split.regular.baseSize}) numa versão nova. Um molde novo nasce com o bloco plus (${plus}, base ${split.plus.baseSize}). Cada tamanho continua igual; daqui em diante cada bloco tem a sua gradação.`,
          );
          if (!ok) return;
          setPending(true);
          setError(await blocks.onSplit());
          setPending(false);
        }}
      >
        {pending ? "Separando…" : `Separar em dois blocos (${regular} · ${plus})`}
      </button>
      {blocks.blockedReason && <p className="text-tinta-suave">{blocks.blockedReason}</p>}
      {error && <p className="text-linha">{error}</p>}
    </div>
  );
}

function PointGrading({
  doc,
  piece,
  pointId,
  readOnly,
  onStep,
  onSize,
  onCopy,
  onShowNames,
}: {
  doc: PatternDocument;
  piece: Piece;
  pointId: string;
  readOnly: boolean;
  onStep: (step: Point) => void;
  onSize: (size: string, delta: Point | null) => void;
  /** A gradação deste ponto copiada para outros (Fase 12.13): o documento pronto e quantos pontos. */
  onCopy: (next: PatternDocument, count: number) => void;
  onShowNames: ShowPointNames;
}) {
  const step = linearStep(piece, pointId, doc.sizes, doc.baseSize);
  const deltas = piece.grading?.[pointId] ?? {};
  const others = doc.sizes.filter((s) => s !== doc.baseSize);
  if (others.length === 0) return null;

  return (
    <div className="space-y-3 border-t border-tinta/10 pt-4">
      <h3 className={ui.eyebrow}>Gradação do ponto {pointId}</h3>
      {!readOnly && <GradePresetChips piece={piece} pointId={pointId} step={step} onStep={onStep} />}
      {step ? (
        <div className="grid grid-cols-2 gap-2">
          <CmField
            key={`sx-${pointId}-${step.x}`}
            label="Anda por tamanho (X)"
            valueMm={step.x}
            min={-200}
            max={200}
            disabled={readOnly}
            onCommit={(mm) => mm !== null && onStep({ x: mm, y: step.y })}
          />
          <CmField
            key={`sy-${pointId}-${step.y}`}
            label="Anda por tamanho (Y)"
            valueMm={step.y}
            min={-200}
            max={200}
            disabled={readOnly}
            onCommit={(mm) => mm !== null && onStep({ x: step.x, y: mm })}
          />
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-tinta-suave">Gradação irregular (cada tamanho com seu valor).</span>
          {!readOnly && (
            <button type="button" className="underline" onClick={() => onStep({ x: 0, y: 0 })}>
              Zerar
            </button>
          )}
        </div>
      )}
      <table className="w-full table-fixed text-xs">
        <thead>
          <tr className="text-left text-tinta-suave">
            <th className="w-16 py-1 pr-2 font-normal">Tamanho</th>
            <th className="py-1 pr-1 font-normal">X (cm)</th>
            <th className="py-1 font-normal">Y (cm)</th>
          </tr>
        </thead>
        <tbody>
          {doc.sizes.map((s) => {
            const d = deltas[s] ?? { x: 0, y: 0 };
            if (s === doc.baseSize) {
              return (
                <tr key={s} className="text-tinta-suave">
                  <td className="py-1 pr-2">{s} (base)</td>
                  <td className="px-3 py-1 font-mono">0</td>
                  <td className="px-3 py-1 font-mono">0</td>
                </tr>
              );
            }
            return (
              <tr key={s}>
                <td className="py-1 pr-2">{s}</td>
                <td className="pr-1">
                  <CmField
                    key={`${s}-x-${d.x}`}
                    label={`${s}, X`}
                    hideLabel
                    valueMm={d.x}
                    min={-500}
                    max={500}
                    disabled={readOnly}
                    onCommit={(mm) => mm !== null && onSize(s, { x: mm, y: d.y })}
                  />
                </td>
                <td>
                  <CmField
                    key={`${s}-y-${d.y}`}
                    label={`${s}, Y`}
                    hideLabel
                    valueMm={d.y}
                    min={-500}
                    max={500}
                    disabled={readOnly}
                    onCommit={(mm) => mm !== null && onSize(s, { x: d.x, y: mm })}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!readOnly && <CopyPointGrading key={`${piece.id}-${pointId}`} doc={doc} from={{ pieceId: piece.id, pointId }} onApply={onCopy} onShowNames={onShowNames} />}
    </div>
  );
}

/** As duas pontas de uma borda. */
const edgeEnds = (piece: Piece, index: number) => [
  { pieceId: piece.id, pointId: segmentStart(piece, index) },
  { pieceId: piece.id, pointId: piece.outline[index]!.to },
];

/** O molde como está no quadro, no tamanho escolhido (o retângulo pega os pontos onde eles aparecem). */
const shownDoc = (doc: PatternDocument, size: string): PatternDocument =>
  size === doc.baseSize ? doc : { ...doc, pieces: doc.pieces.map((p) => pieceAtSize(p, size)) };

/** Lugar livre para uma parte nova: à direita da última. */
function freeSpot(doc: PatternDocument): Point {
  const xs = doc.pieces.flatMap((p) => Object.values(p.points).map((q) => q.x));
  return { x: xs.length ? Math.round(Math.max(...xs) + 80) : 0, y: 0 };
}

/** Ferramentas do quadro. Cada etapa da Fase 12 acrescenta as suas; as que editam (`edits`) só no tamanho base. */
const TOOLS: { id: EditorTool; label: string; key: string; hint: string; edits?: boolean }[] = [
  { id: "select", label: "Selecionar", key: "V", hint: "Selecionar e arrastar pontos, alças e partes" },
  { id: "multi", label: "Vários", key: "S", hint: "Escolher vários pontos ou partes para mexer juntos (ou Shift em Selecionar)" },
  { id: "measure", label: "Medir", key: "M", hint: "Medir entre dois pontos: reta, ΔX, ΔY e pelo contorno" },
  { id: "line", label: "Linha", key: "L", hint: "Linha interna: bolso, vinco, recorte (as duas pontas na mesma parte)", edits: true },
  { id: "hole", label: "Furo", key: "F", hint: "Furo de broca: ponta de pence, posição de bolso", edits: true },
];

function ToolPicker({ tool, onTool, editable }: { tool: EditorTool; onTool: (t: EditorTool) => void; editable: boolean }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Ferramenta">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={tool === t.id}
          title={`${t.hint} (${t.key})`}
          data-tool-button={t.id}
          disabled={t.edits && !editable}
          className={`rounded-md border px-2.5 py-1 text-sm disabled:opacity-40 ${tool === t.id ? "border-tinta bg-tinta text-papel" : "border-tinta/20 bg-white hover:bg-papel-escuro"}`}
          onClick={() => onTool(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** A medida desenhada no papel: os dois pontos, a reta e o valor. */
function MeasureOverlay({ reading, px }: { reading: NonNullable<ReturnType<typeof measureReading>>; px: (n: number) => number }) {
  const { a, b, straight } = reading;
  return (
    <g data-measure-overlay>
      <circle cx={a.x} cy={a.y} r={px(7)} fill="none" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      {b && straight && (
        <>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--linha)" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          <circle cx={b.x} cy={b.y} r={px(7)} fill="none" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <g transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - px(12)})`}>
            <rect x={-px(34)} y={-px(10)} width={px(68)} height={px(16)} rx={px(3)} fill="var(--linha)" />
            <text textAnchor="middle" y={px(2)} fontSize={px(11)} fill="white">
              {formatCm(straight.distance)} cm
            </text>
          </g>
        </>
      )}
    </g>
  );
}

