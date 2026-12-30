import { addFinish, updateFinish, type NewFinish } from "./finishes";
import type { Finish, PatternDocument, PatternImage } from "./pattern";

/**
 * Imagens do molde (formato 9): cada arte fica uma vez em `doc.images`, e a estampa e o bordado apontam para
 * ela pelo id. O id sai do conteúdo: a mesma arte tem o mesmo id em qualquer versão do molde, então comparar
 * duas versões antigas, convertidas cada uma por si, não acusa troca onde não houve. Funções puras.
 */

/** Tamanho máximo de cada imagem em data URL, em caracteres (cerca de 150 KB). */
export const FINISH_IMAGE_MAX = 200_000;

const IMAGE_PREFIX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** A imagem que entra no molde: o data URL e, se conhecido, o tamanho do arquivo original em pontos. */
export type NewImage = Omit<PatternImage, "id">;

const isImageData = (v: unknown): v is string => typeof v === "string" && v.length <= FINISH_IMAGE_MAX && IMAGE_PREFIX.test(v);

/** Resumo de 53 bits do conteúdo (cyrb53, domínio público). Não é segurança: só dá nome à imagem. */
function digest(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** A imagem na lista: a que já está lá com o mesmo conteúdo, ou uma nova no fim. */
export function withImage(images: readonly PatternImage[], image: NewImage): { images: readonly PatternImage[]; id: string } {
  const same = images.find((i) => i.data === image.data);
  if (same) return { images, id: same.id };
  const base = `img-${digest(image.data)}`;
  let id = base;
  for (let n = 2; images.some((i) => i.id === id); n++) id = `${base}-${n}`;
  return { images: [...images, { ...image, id }], id };
}

type ImageFinish = Extract<Finish, { imageId: string }>;
/** Estampa ou bordado novo, antes de a imagem entrar no molde. */
export type NewImageFinish = ImageFinish extends infer F ? (F extends ImageFinish ? Omit<F, "id" | "imageId"> : never) : never;

/** Põe uma estampa ou um bordado com a imagem dele. Recusa (o mesmo documento e id null) se um dos dois não validar. */
export function addImageFinish(doc: PatternDocument, pieceId: string, finish: NewImageFinish, image: NewImage): { doc: PatternDocument; finishId: string | null } {
  if (imageErrors(image).length > 0) return { doc, finishId: null };
  const { images, id } = withImage(doc.images ?? [], image);
  const r = addFinish({ ...doc, images: [...images] }, pieceId, { ...finish, imageId: id } as NewFinish);
  return r.finishId ? r : { doc, finishId: null };
}

/** Troca a imagem de uma estampa ou de um bordado. Recusa (o mesmo documento) o que não validar. */
export function setFinishImage(doc: PatternDocument, pieceId: string, finishId: string, image: NewImage): PatternDocument {
  const finish = doc.pieces.find((p) => p.id === pieceId)?.finishes?.find((f) => f.id === finishId);
  if (!finish || !("imageId" in finish) || imageErrors(image).length > 0) return doc;
  const { images, id } = withImage(doc.images ?? [], image);
  const listed = { ...doc, images: [...images] };
  const next = updateFinish(listed, pieceId, finishId, { imageId: id });
  return next === listed ? doc : next;
}

/** O data URL da imagem; undefined se ela não estiver no molde. */
export function imageData(images: readonly PatternImage[] | undefined, id: string): string | undefined {
  return images?.find((i) => i.id === id)?.data;
}

/** Tira do documento as imagens que nenhum acabamento usa. O próprio documento se não houver nenhuma. */
export function pruneImages(doc: PatternDocument): PatternDocument {
  if (!doc.images) return doc;
  const used = new Set(doc.pieces.flatMap((p) => (p.finishes ?? []).flatMap((f) => ("imageId" in f ? [f.imageId] : []))));
  const kept = doc.images.filter((i) => used.has(i.id));
  if (kept.length === doc.images.length && kept.length > 0) return doc;
  const { images: _images, ...rest } = doc;
  return kept.length > 0 ? { ...rest, images: kept } : rest;
}

function imageErrors(image: NewImage): string[] {
  const erros: string[] = [];
  if (!isImageData(image.data)) erros.push(`precisa ser PNG, JPEG ou WebP de até ${Math.round((FINISH_IMAGE_MAX * 3) / 4 / 1000)} KB.`);
  for (const side of [image.width, image.height]) {
    if (side !== undefined && (!Number.isInteger(side) || side < 1 || side > 100_000)) erros.push("tamanho original inválido.");
  }
  if (image.path !== undefined && (typeof image.path !== "string" || image.path === "" || image.path.length > 300)) erros.push("caminho do original inválido.");
  return erros;
}

/** Problemas da lista de imagens e das estampas e bordados que apontam para ela, em português. */
export function validateImages(doc: PatternDocument): string[] {
  if (doc.images !== undefined && !Array.isArray(doc.images)) return ["A lista de imagens do molde é inválida."];
  const erros: string[] = [];
  const ids = new Set<string>();
  (doc.images ?? []).forEach((image: PatternImage | null, n) => {
    const qual = `Imagem ${n + 1} do molde`;
    if (!image || typeof image !== "object" || typeof image.id !== "string" || image.id === "" || image.id.length > 64) {
      erros.push(`${qual}: formato inválido.`);
      return;
    }
    if (ids.has(image.id)) erros.push(`${qual}: id repetido (${image.id}).`);
    ids.add(image.id);
    erros.push(...imageErrors(image).map((e) => `${qual}: ${e}`));
  });
  for (const piece of doc.pieces) {
    if (!Array.isArray(piece.finishes)) continue;
    piece.finishes.forEach((f, n) => {
      if (f && (f.kind === "estampa" || f.kind === "bordado") && typeof f.imageId === "string" && !ids.has(f.imageId)) {
        erros.push(`${piece.name || piece.id}: acabamento ${n + 1}: a imagem ${f.kind === "bordado" ? "do bordado" : "da estampa"} não está no molde.`);
      }
    });
  }
  return erros;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * 8 → 9: a imagem sai de dentro da estampa e do bordado para a lista do documento, uma vez cada, e a estampa
 * de parte de cortar par fica marcada como espelhada (era o único jeito de sair, e a versão antiga abre
 * igual). Recebe documento ainda não validado: o que não tem a forma esperada passa como está, e a validação acusa.
 */
export function liftImages(pieces: unknown): { pieces: unknown; images?: PatternImage[] } {
  if (!Array.isArray(pieces)) return { pieces };
  let images: readonly PatternImage[] = [];
  const next = pieces.map((p: unknown) => {
    if (!isRecord(p) || !Array.isArray(p.finishes)) return p;
    return {
      ...p,
      finishes: p.finishes.map((f: unknown) => {
        if (!isRecord(f) || (f.kind !== "estampa" && f.kind !== "bordado")) return f;
        const { image, ...rest } = f;
        if (f.kind === "estampa" && p.cutPair === true) rest.pairMode = "espelhar";
        if (typeof image !== "string") return rest;
        const listed = withImage(images, { data: image });
        images = listed.images;
        return { ...rest, imageId: listed.id };
      }),
    };
  });
  return images.length > 0 ? { pieces: next, images: [...images] } : { pieces: next };
}
