/** Até quantos caracteres a nota da versão aparece inteira; mais longa, fica em duas linhas e abre no botão. */
export const VERSION_NOTE_SHORT = 160;

/** O texto da nota da versão para mostrar (null sem nota: versões antigas ou salvas sem descrição). */
export function versionNoteText(message: string | null | undefined): string | null {
  if (typeof message !== "string") return null;
  const text = message.replace(/\s+/g, " ").trim();
  return text === "" ? null : text;
}

/** A nota que o banco guarda para o texto digitado ao salvar (o mesmo corte de `savePatternVersion`). */
export function savedVersionNote(message: string): string | null {
  return versionNoteText(message.trim().slice(0, 500));
}
