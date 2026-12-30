import type { PatternDocument } from "@alinhavo/geometry";

/** O teto do banco para o documento do molde (a trava de `pattern_versions.document`), em caracteres. */
export const DOCUMENT_MAX = 2_000_000;
/** A partir daqui o editor avisa, antes de o banco recusar. */
export const DOCUMENT_WARN = 1_600_000;

/** Tamanho do documento salvo, em caracteres. As imagens são somadas à parte: quase todo o peso é delas, e elas não mudam enquanto a pessoa arrasta. */
export function documentWeight(doc: PatternDocument): number {
  const { images = [], ...rest } = doc;
  return JSON.stringify(rest).length + images.reduce((sum, i) => sum + i.data.length, 0);
}

/** O aviso para a tela, ou null enquanto há folga. */
export function weightWarning(doc: PatternDocument): string | null {
  const weight = documentWeight(doc);
  if (weight < DOCUMENT_WARN) return null;
  const mb = (weight / 1_000_000).toFixed(1).replace(".", ",");
  return weight < DOCUMENT_MAX
    ? `O molde está com ${mb} MB, perto do limite de 2 MB. Quase tudo é imagem: repetir a mesma arte não pesa, uma arte diferente sim.`
    : `O molde está com ${mb} MB e passou do limite de 2 MB: talvez não dê para salvar. Tire uma das artes diferentes.`;
}
