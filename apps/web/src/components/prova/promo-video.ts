/**
 * A segunda metade do vídeo de divulgação: os quadros já calculados tocam em tempo real num canvas próprio, com o
 * acabamento de cor, e o navegador grava esse canvas. O gravador do navegador só trabalha em tempo real, e calcular
 * cada quadro leva mais que isso.
 */

/** Quadros abertos com antecedência, para o relógio não esperar a imagem. */
const AHEAD = 12;

/** O que está desenhado no canvas, em JPEG, na hora. */
export function jpegBlob(canvas: HTMLCanvasElement): Blob {
  const [head, data] = canvas.toDataURL("image/jpeg", 0.95).split(",");
  if (!data || !head?.includes("image/jpeg")) throw new Error("O navegador não guardou os quadros do vídeo.");
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/jpeg" });
}

/** Contraste leve e um tom quente, sobre a imagem pronta. Muda a cor do tecido: só para divulgação. De olho. */
function finish(ctx: CanvasRenderingContext2D, image: CanvasImageSource, width: number, height: number) {
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.drawImage(image, 0, 0, width, height);
  ctx.globalCompositeOperation = "soft-light";
  ctx.globalAlpha = 0.3;
  ctx.drawImage(image, 0, 0, width, height);
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = "#ffb366";
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

const visible = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (!document.hidden || signal.aborted) return resolve();
    const check = () => {
      if (document.hidden && !signal.aborted) return;
      document.removeEventListener("visibilitychange", check);
      signal.removeEventListener("abort", check);
      resolve();
    };
    document.addEventListener("visibilitychange", check);
    signal.addEventListener("abort", check);
  });

type Options = { width: number; height: number; fps: number; bitrate: number; type: string; signal: AbortSignal; onProgress: (fraction: number) => void };

/** Grava os quadros. Com a aba escondida o navegador quase para o relógio: espera ela voltar e começa de novo. */
export async function recordFrames(frames: readonly Blob[], opts: Options): Promise<Blob> {
  for (;;) {
    await visible(opts.signal);
    opts.signal.throwIfAborted();
    const video = await recordOnce(frames, opts);
    if (video) return video;
  }
}

/** Uma passada; null se a aba foi escondida no meio. */
async function recordOnce(frames: readonly Blob[], { width, height, fps, bitrate, type, signal, onProgress }: Options): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Este navegador não monta o vídeo.");
  const open = new Map<number, Promise<ImageBitmap>>();
  const load = (i: number) => {
    if (i < frames.length && !open.has(i)) open.set(i, createImageBitmap(frames[i]!));
  };
  const drop = (i: number) => {
    void open.get(i)?.then((b) => b.close());
    open.delete(i);
  };
  for (let i = 0; i < AHEAD; i++) load(i);
  const draw = async (i: number) => finish(ctx, await open.get(i)!, width, height);
  await draw(0);

  const recorder = new MediaRecorder(canvas.captureStream(fps), { mimeType: type, videoBitsPerSecond: bitrate });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error("A gravação falhou."));
  });
  stopped.catch(() => {});
  let hidden = false;
  try {
    recorder.start(250);
    const start = performance.now();
    for (let shown = 0; ; ) {
      await new Promise((r) => setTimeout(r, 4));
      signal.throwIfAborted();
      hidden ||= document.hidden;
      if (hidden) break;
      const due = Math.floor(((performance.now() - start) / 1000) * fps);
      if (due >= frames.length) break;
      if (due === shown) continue;
      for (let i = shown; i < due; i++) drop(i);
      for (let i = due; i < due + AHEAD; i++) load(i);
      shown = due;
      await draw(due);
      onProgress(due / frames.length);
    }
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    [...open.keys()].forEach(drop);
  }
  await stopped;
  if (hidden) return null;
  if (chunks.length === 0) throw new Error("A gravação saiu vazia.");
  return new Blob(chunks, { type: type.split(";")[0] });
}
