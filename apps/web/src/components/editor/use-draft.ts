"use client";

import type { PatternDocument } from "@alinhavo/geometry";
import { useEffect, useRef, useState } from "react";
import { clearDraft, pruneDrafts, readDraft, readOldDraft, writeDraft, type Draft, type DraftSlot } from "@/lib/editor/draft";

/** Quanto esperar a edição parar antes de guardar. */
const DELAY_MS = 700;

type Options = {
  slot: DraftSlot | undefined;
  doc: PatternDocument;
  dirty: boolean;
  message: string;
  /** Ao abrir: há alterações por salvar desta versão. */
  onRestore: (draft: Draft) => void;
  /** Ao abrir: há alterações por salvar que partiram de outra versão. */
  onOld: (draft: Draft) => void;
};

/** Guarda as alterações por salvar enquanto a pessoa edita. Devolve a hora do último rascunho, ou "falhou". */
export function useDraft({ slot, doc, dirty, message, onRestore, onOld }: Options): number | "falhou" | null {
  const [state, setState] = useState<number | "falhou" | null>(null);
  const opened = useRef(false);
  /** Já houve alteração nesta tela: só então "nada por salvar" apaga o rascunho (na abertura, não). */
  const touched = useRef(false);
  const latest = useRef({ slot, doc, dirty, message, onRestore, onOld });
  useEffect(() => {
    latest.current = { slot, doc, dirty, message, onRestore, onOld };
  });

  useEffect(() => {
    const now = latest.current;
    if (opened.current || !now.slot) return;
    opened.current = true;
    pruneDrafts();
    const draft = readDraft(now.slot);
    if (draft) now.onRestore(draft);
    else {
      const old = readOldDraft(now.slot);
      if (old) now.onOld(old);
    }
  }, []);

  const userId = slot?.userId;
  const patternId = slot?.patternId;
  const version = slot?.version;
  useEffect(() => {
    if (userId === undefined || patternId === undefined || version === undefined) return;
    const here = { userId, patternId, version };
    if (!dirty) {
      if (touched.current) clearDraft(here);
      touched.current = false;
      return;
    }
    touched.current = true;
    const timer = setTimeout(() => {
      const at = Date.now();
      setState(writeDraft(here, doc, message, at) ? at : "falhou");
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [userId, patternId, version, doc, dirty, message]);

  // Sair da tela, trocar de aba ou fechar antes da espera: guarda na hora.
  useEffect(() => {
    const flush = () => {
      const now = latest.current;
      if (now.slot && now.dirty) writeDraft(now.slot, now.doc, now.message);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);

  return dirty ? state : null;
}
