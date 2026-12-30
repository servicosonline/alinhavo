import { FINISH_IMAGE_MAX } from "@alinhavo/geometry";

/** Maior lado da imagem da estampa e do bordado guardada no molde, em px. */
export const FINISH_IMAGE_SIDE = 1024;
/** Maior lado da foto do tecido, em px (ela se repete pela roupa). */
export const FABRIC_IMAGE_SIDE = 512;

/** Tamanho em px que cabe em `max` no maior lado, mantendo a proporção (nunca aumenta). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Tentativas de formato, em ordem: PNG (guarda a transparência), WebP e JPEG
 * cada vez mais comprimidos. A primeira que couber no limite fica.
 */
export const ENCODINGS: readonly { type: "image/png" | "image/webp" | "image/jpeg"; quality?: number }[] = [
  { type: "image/png" },
  { type: "image/webp", quality: 0.9 },
  { type: "image/webp", quality: 0.75 },
  { type: "image/jpeg", quality: 0.8 },
  { type: "image/jpeg", quality: 0.6 },
];

/** As tentativas para a imagem. Com transparência, nunca JPEG: o fundo sairia preto (há navegador que não grava WebP). */
export function encodingsFor(transparent: boolean): typeof ENCODINGS {
  return transparent ? ENCODINGS.filter((e) => e.type !== "image/jpeg") : ENCODINGS;
}

/** Algum ponto deixa ver o fundo? `rgba`: 4 bytes por ponto. */
export function hasTransparency(rgba: ArrayLike<number>): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < 255) return true;
  return false;
}

/**
 * Lê a imagem escolhida e devolve um data URL que cabe no molde (até
 * `maxSide` px e FINISH_IMAGE_MAX caracteres), ou a mensagem do que
 * deu errado. `width` e `height` são os do arquivo original. Só no navegador.
 */
export async function prepareFinishImage(
  file: File,
  /** Para a mensagem de erro ("da estampa", "da foto do tecido"). */
  what = "da estampa",
  maxSide = FINISH_IMAGE_SIDE,
): Promise<{ image: string; width: number; height: number } | { error: string }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return { error: "Escolha uma imagem PNG, JPEG ou WebP." };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { error: "Não foi possível abrir essa imagem." };
  }
  try {
    let encodings: typeof ENCODINGS | undefined;
    for (let side = maxSide; side >= 128; side = Math.round(side * 0.75)) {
      const size = fitWithin(bitmap.width, bitmap.height, side);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      // JPEG não tem transparência: nem vale ler os pontos.
      encodings ??= encodingsFor(file.type !== "image/jpeg" && hasTransparency(ctx.getImageData(0, 0, size.width, size.height).data));
      for (const enc of encodings) {
        const url = canvas.toDataURL(enc.type, enc.quality);
        // O navegador sem o formato devolve PNG: não conta como a tentativa pedida.
        if (!url.startsWith(`data:${enc.type};`)) continue;
        if (url.length <= FINISH_IMAGE_MAX) return { image: url, width: bitmap.width, height: bitmap.height };
      }
    }
    return { error: `A imagem não coube no limite ${what} (cerca de 150 KB), mesmo reduzida.` };
  } finally {
    bitmap.close();
  }
}
