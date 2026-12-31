"use client";

import {
  addPrint,
  alignPrint,
  copyToOpposite,
  duplicatePrint,
  fitArt,
  garmentAtSize,
  movePrint,
  movePrintLayer,
  printOnView,
  printPlaces,
  printsOf,
  printViews,
  pruneImages,
  removeFinish,
  renamePrint,
  resizePrint,
  rotatePrint,
  scalePrint,
  sendPrintTo,
  setFinishImage,
  setPrintHidden,
  turnPrint,
  updateFinish,
  PRINT_NAME_MAX,
  type FinishShape,
  type PairMode,
  type PatternDocument,
  type Point,
  type PrintAlign,
  type PrintPlaceId,
  type PrintSpot,
  type PrintView,
} from "@alinhavo/geometry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prepareFinishImage } from "@/lib/finish-image";
import { withoutPrints } from "@/lib/prova/live-art";
import { useKept } from "@/lib/use-kept";
import type { PrintSelection, PrintTarget } from "./print-canvas";

/** Onde a arte nova entra: num lugar pronto, numa peça (no ponto em que foi solta) ou onde fizer sentido (null). */
export type PrintDrop = { place: PrintPlaceId } | { key: string; center?: Point } | null;

type History = { value: PatternDocument; preview: (d: PatternDocument) => void; commit: (before: PatternDocument) => void };

type Options = {
  active: boolean;
  history: History;
  viewSize: string;
  readOnly: boolean;
  /** Uma ação, um passo do Desfazer. */
  apply: (next: PatternDocument) => void;
  onError: (text: string | null) => void;
};

/** Seta do teclado e arraste param no meio da peça a menos disto, em pixels da tela. */
const SNAP_PX = 6;
/** Arte solta numa peça, sem lugar pronto: até esta parte da largura dela, e nunca mais que isto em mm. */
const DROP_SHARE = 0.55;
const DROP_MAX_MM = 280;

/** O nome do arquivo, sem a extensão, vira o nome da camada. */
const layerName = (file: File) => file.name.replace(/\.[a-z0-9]+$/i, "").trim().slice(0, PRINT_NAME_MAX);

/** O estado e as ações do modo Estampa. O molde só muda pelas estampas: a Prova nunca recostura por aqui. */
export function usePrintMode({ active, history, viewSize, readOnly, apply, onError }: Options) {
  const doc = history.value;
  const editable = active && !readOnly && viewSize === doc.baseSize;
  const [chosen, setSelection] = useState<PrintSelection>(null);
  const [busy, setBusy] = useState(false);
  const views = useMemo(() => (active ? printViews(doc, viewSize) : []), [active, doc, viewSize]);

  // Muda só com o molde: arrastar a arte não refaz os lugares nem os outros acabamentos.
  const bare = useKept(useMemo(() => (active ? withoutPrints(doc) : null), [active, doc]));
  const placeIds = useMemo(() => (bare ? printPlaces(bare, 1).map((p) => p.id) : []), [bare]);
  const passive = useMemo(() => {
    const by = new Map<string, FinishShape[]>();
    if (bare) for (const f of garmentAtSize(bare, viewSize).finishes) by.set(f.piece, [...(by.get(f.piece) ?? []), f.shape]);
    return by;
  }, [bare, viewSize]);

  // A escolha vale enquanto existe; arte que passou para a outra peça do par leva a escolha junto.
  const selection = useMemo<PrintSelection>(() => {
    const view = views.find((v) => v.key === chosen?.key);
    if (!view || !chosen) return null;
    if (!chosen.finishId) return { key: view.key };
    if (printOnView(view, chosen.finishId)) return chosen;
    const other = views.find((v) => v.pieceId === view.pieceId && printOnView(v, chosen.finishId!));
    return other ? { key: other.key, finishId: chosen.finishId } : { key: view.key };
  }, [chosen, views]);
  const view = views.find((v) => v.key === selection?.key) ?? null;
  const print = (view && selection?.finishId && printsOf(view.source).find((f) => f.id === selection.finishId)) || null;

  // A imagem leva um instante para ficar pronta: ela entra no molde como ele estiver então.
  const latest = useRef({ doc, view });
  useEffect(() => {
    latest.current = { doc, view };
  });

  /** Lê o arquivo e põe a arte. Devolve quando terminou. */
  const addFile = useCallback(
    async (file: File, drop: PrintDrop) => {
      if (!editable) return;
      setBusy(true);
      onError(null);
      const r = await prepareFinishImage(file);
      setBusy(false);
      if ("error" in r) return onError(r.error);
      const now = latest.current.doc;
      const aspect = r.width / r.height;
      const at = target(now, drop, latest.current.view, aspect);
      if (!at) return onError("Este molde ainda não tem uma peça para a arte.");
      const added = addPrint(now, at.view, at.spot, { data: r.image, width: r.width, height: r.height }, { name: layerName(file), pairMode: at.pairMode });
      if (!added.finishId) return onError("Não foi possível pôr essa imagem.");
      apply(added.doc);
      setSelection({ key: at.view.key, finishId: added.finishId });
    },
    [editable, apply, onError],
  );

  const replaceFile = async (file: File) => {
    if (!editable || !view || !print) return;
    setBusy(true);
    onError(null);
    const r = await prepareFinishImage(file);
    setBusy(false);
    if ("error" in r) return onError(r.error);
    const now = latest.current.doc;
    const next = setFinishImage(now, view.pieceId, print.id, { data: r.image, width: r.width, height: r.height });
    // A arte nova entra na largura da antiga, com a proporção dela.
    const seen = printViews(next, next.baseSize).find((v) => v.key === view.key);
    const kept = seen && printsOf(seen.source).find((f) => f.id === print.id);
    if (next === now || !kept) return onError("Não foi possível trocar essa imagem.");
    const size = fitArt(r.width / r.height, kept.width, 1000);
    apply(updateFinish(next, view.pieceId, print.id, size));
  };

  // Colar do computador (Ctrl+V), fora de campo de texto. Arquivo solto fora do quadro não abre no lugar da página.
  useEffect(() => {
    if (!active) return;
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      void addFile(file, null);
    };
    const hold = (e: DragEvent) => e.preventDefault();
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", hold);
    window.addEventListener("drop", hold);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", hold);
      window.removeEventListener("drop", hold);
    };
  }, [active, addFile]);

  // ---- gestos: sempre a partir do molde e da peça do começo ----
  const gesture = useRef<{ doc: PatternDocument; view: PrintView } | null>(null);
  const onDragStart = (t: PrintTarget) => {
    const from = views.find((v) => v.key === t.key);
    gesture.current = editable && from ? { doc, view: from } : null;
  };
  const onDragMove = (t: PrintTarget, d: Point, px: number, free: boolean) => {
    const g = gesture.current;
    if (!g) return;
    history.preview(
      t.grip === "body"
        ? movePrint(g.doc, g.view, t.finishId, d, free ? 0 : SNAP_PX * px)
        : t.grip === "rotate"
          ? rotatePrint(g.doc, g.view, t.finishId, t.from, { x: t.from.x + d.x, y: t.from.y + d.y })
          : resizePrint(g.doc, g.view, t.finishId, t.grip, d),
    );
  };
  const onDragEnd = () => {
    if (gesture.current) history.commit(gesture.current.doc);
    gesture.current = null;
  };

  /** Uma ação na arte escolhida. */
  const act = (fn: (doc: PatternDocument, view: PrintView, id: string) => PatternDocument) => {
    if (!editable || !view || !print) return;
    onError(null);
    const next = fn(doc, view, print.id);
    if (next !== doc) apply(next);
  };
  const actions = {
    turn: () => act(turnPrint),
    align: (to: PrintAlign) => act((d, v, id) => alignPrint(d, v, id, to)),
    scale: (side: "width" | "height", mm: number) => act((d, v, id) => scalePrint(d, v, id, side, mm)),
    pairMode: (mode: PairMode | undefined) => act((d, v, id) => updateFinish(d, v.pieceId, id, { pairMode: mode })),
    rename: (name: string) => act((d, v, id) => renamePrint(d, v.pieceId, id, name)),
    sendTo: (id: PrintPlaceId) => {
      if (!editable || !view || !print) return;
      const r = sendPrintTo(doc, view.pieceId, print.id, id);
      if (!r.view) return onError("Este molde não tem esse lugar.");
      if (r.doc !== doc) apply(r.doc);
      setSelection({ key: r.view.key, finishId: r.finishId });
    },
    copyAcross: () => {
      if (!editable || !view || !print) return;
      const r = copyToOpposite(doc, view, print.id);
      if (!r.finishId || !r.view) return onError("Não achamos a peça do outro lado do corpo.");
      apply(r.doc);
      setSelection({ key: r.view.key, finishId: r.finishId });
    },
  };
  /** Ações da lista de camadas: valem para qualquer estampa, escolhida ou não. */
  const layers = {
    hide: (pieceId: string, id: string, hidden: boolean) => editable && apply(setPrintHidden(doc, pieceId, id, hidden)),
    move: (pieceId: string, id: string, to: "cima" | "baixo") => editable && apply(movePrintLayer(doc, pieceId, id, to)),
    remove: (pieceId: string, id: string) => editable && apply(removeFinish(doc, pieceId, id)),
    duplicate: (pieceId: string, id: string) => {
      const from = views.find((v) => v.pieceId === pieceId && printOnView(v, id));
      if (!editable || !from) return;
      const r = duplicatePrint(doc, from, id);
      if (!r.finishId) return onError("Não foi possível copiar essa arte.");
      apply(r.doc);
      setSelection({ key: from.key, finishId: r.finishId });
    },
  };

  /** Tecla do modo Estampa. true: era para cá. */
  const onKey = (e: KeyboardEvent): boolean => {
    if (e.key === "Escape") {
      setSelection(null);
      return true;
    }
    if (!editable || !view || !print || e.ctrlKey || e.metaKey) return false;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      apply(removeFinish(doc, view.pieceId, print.id));
      return true;
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || print.hidden) return false;
    e.preventDefault();
    const mm = e.shiftKey ? 10 : 1;
    const next = movePrint(doc, view, print.id, { x: step[0]! * mm, y: step[1]! * mm });
    // Segurar a tecla é um movimento só: um Ctrl+Z desfaz tudo.
    if (e.repeat) history.preview(pruneImages(next));
    else apply(next);
    return true;
  };

  return { views, passive, placeIds, selection, setSelection, view, print, busy, editable, addFile, replaceFile, actions, layers, onKey, onDragStart, onDragMove, onDragEnd };
}

export type PrintMode = ReturnType<typeof usePrintMode>;

/** Onde a arte nova entra. Sem lugar dito: no peito, se a peça escolhida é a dele (ou nenhuma), senão no meio dela. */
function target(doc: PatternDocument, drop: PrintDrop, chosen: PrintView | null, aspect: number): { view: PrintView; spot: PrintSpot; pairMode?: PairMode } | null {
  const places = printPlaces(doc, aspect);
  if (drop && "place" in drop) return places.find((p) => p.id === drop.place) ?? null;
  const key = drop?.key ?? chosen?.key;
  if (!drop?.center) {
    const ready = places.find((p) => (p.id === "peito" || p.id === "costas") && (!key || p.view.key === key));
    if (ready) return ready;
  }
  const views = printViews(doc, doc.baseSize);
  const view = views.find((v) => v.key === key) ?? views[0];
  if (!view) return null;
  const { minX, minY, maxX, maxY } = view.box;
  const size = fitArt(aspect, Math.min(DROP_MAX_MM, (maxX - minX) * DROP_SHARE), Math.min(DROP_MAX_MM, (maxY - minY) * DROP_SHARE));
  return { view, spot: { center: drop?.center ?? { x: view.centerX, y: (minY + maxY) / 2 }, ...size, rotation: 0 } };
}
