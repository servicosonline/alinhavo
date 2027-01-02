"use client";

import { useEffect, useRef } from "react";
import { ui } from "@/components/ui";
import type { Question } from "@/lib/blog/editor";

/** A pergunta antes de uma ação que o público vê ou que apaga. Esc e "Voltar" não fazem nada. */
export function ConfirmDialog({ question, onConfirm, onCancel }: { question: Question; onConfirm: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="pergunta"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(94vw,30rem)] space-y-4 rounded-2xl border border-tinta/10 bg-white p-6 text-tinta shadow-[0_40px_90px_-30px_rgb(0_0_0/0.7)] backdrop:bg-tinta/50"
    >
      <h2 id="pergunta" className={ui.h2}>
        {question.title}
      </h2>
      {question.lines.map((line) => (
        <p key={line} className="text-sm break-words text-tinta-suave">
          {line}
        </p>
      ))}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={ui.buttonSecondary} onClick={onCancel}>
          Voltar
        </button>
        <button type="button" className={ui.buttonPrimary} onClick={onConfirm}>
          {question.action}
        </button>
      </div>
    </dialog>
  );
}
