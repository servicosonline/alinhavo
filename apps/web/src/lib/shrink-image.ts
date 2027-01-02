const MAX_SIDE = 1600;
const MAX_BYTES = 1024 * 1024;

/** Reduz a imagem (lado maior até 1600 px) e grava WebP (ou JPEG) até 1 MB. Só no navegador. */
export async function shrinkImage(file: File): Promise<{ blob: Blob; ext: "webp" | "jpg" }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  for (const q of [0.86, 0.72, 0.6]) {
    const w = await toBlob("image/webp", q);
    if (w && w.type === "image/webp" && w.size <= MAX_BYTES) return { blob: w, ext: "webp" };
    // JPEG não tem transparência: sem o branco por baixo, o fundo sairia preto.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
    const j = await toBlob("image/jpeg", q);
    if (j && j.size <= MAX_BYTES) return { blob: j, ext: "jpg" };
  }
  throw new Error("grande demais");
}
