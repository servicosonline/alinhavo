import { artPrints, type GarmentArt } from "@alinhavo/cloth";
import { garmentAtSize, pruneImages, type PatternDocument } from "@alinhavo/geometry";
import { sameValue } from "../same-value";

/**
 * A estampa é cor do tecido (Fase 17.1): mover a arte não muda a roupa. Então o Worker costura o molde
 * sem as estampas (`withoutPrints`) e a tela põe as estampas de agora sobre a roupa que já está nela
 * (`liveArt`), sem recosturar e sem perder o Acabado.
 */

/**
 * O molde sem as estampas e sem as imagens que só elas usam: o que decide a costura e a simulação. O próprio
 * molde se não houver nenhuma. Imagem de estampa que ficasse aqui faria a Prova recosturar ao trocar a arte.
 */
export function withoutPrints(doc: PatternDocument): PatternDocument {
  if (!doc.pieces.some((p) => p.finishes?.some((f) => f.kind === "estampa"))) return pruneImages(doc);
  return pruneImages({
    ...doc,
    pieces: doc.pieces.map((p) => {
      if (!p.finishes?.some((f) => f.kind === "estampa")) return p;
      const { finishes, ...piece } = p;
      const kept = finishes.filter((f) => f.kind !== "estampa");
      return kept.length > 0 ? { ...piece, finishes: kept } : piece;
    }),
  });
}

/** Só as estampas mudaram de um molde para o outro (ou nada)? */
export function onlyPrintsDiffer(a: PatternDocument, b: PatternDocument): boolean {
  return a === b || sameValue(withoutPrints(a), withoutPrints(b));
}

/**
 * As estampas da roupa inteira: as do molde em prova, como ele está agora, e as das outras roupas do
 * look, que vêm do Worker (`sewn`). `worn` é o molde que o corpo veste, com o encolhimento.
 */
export function liveArt(sewn: GarmentArt, worn: PatternDocument, size: string): GarmentArt {
  return { parts: sewn.parts, prints: [...artPrints(garmentAtSize(worn, size).finishes, sewn.parts), ...sewn.prints] };
}
