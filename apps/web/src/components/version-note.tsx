"use client";

import { useState } from "react";
import { versionNoteText, VERSION_NOTE_SHORT } from "@/lib/version-note";

/**
 * A nota da versão do molde (`pattern_versions.message`), no topo do molde e da Prova: quem recebe o molde
 * lê o que mudou. Longa, mostra duas linhas e o botão para ler inteira. Sem nota, nada.
 */
export function VersionNote({ version, message, className = "" }: { version: number; message: string | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  const text = versionNoteText(message);
  if (!text || version < 1) return null;
  const long = text.length > VERSION_NOTE_SHORT;
  return (
    <p className={`text-xs text-tinta-suave ${className}`} data-version-note>
      <span className={open || !long ? "" : "line-clamp-2"}>
        <span className="font-medium text-tinta">O que mudou na v{version}:</span> {text}
      </span>
      {long && (
        <button type="button" className="ml-1 underline underline-offset-2 hover:text-tinta" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Mostrar menos" : "Ler a nota inteira"}
        </button>
      )}
    </p>
  );
}
