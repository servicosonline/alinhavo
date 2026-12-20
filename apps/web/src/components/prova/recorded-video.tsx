"use client";

import { useEffect, useRef, useState } from "react";

/** Tipo do vídeo pela extensão do caminho (o endereço assinado leva `…/video.mp4` ou `…/video.webm`). */
export function videoTypeOf(src: string): string | null {
  let path = src;
  try {
    path = new URL(src, "http://x").pathname;
  } catch {
    // endereço estranho: segue sem tipo
  }
  if (/\.mp4$/i.test(path)) return "video/mp4";
  if (/\.webm$/i.test(path)) return "video/webm";
  return null;
}

/**
 * O vídeo 360° gravado na Prova, para quem só assiste (link de aprovação, diário de provas). Com a capa
 * (`poster`, a captura de frente) a tela não fica preta antes do play; o navegador que não toca o formato
 * (WebM no iPhone antigo, por exemplo) ganha um aviso e o link para baixar, em vez de um quadro preto mudo.
 */
export function RecordedVideo({
  src,
  poster,
  label,
  className,
  preload = "metadata",
  loop = false,
  dataAttr,
}: {
  src: string;
  poster?: string;
  label: string;
  className?: string;
  preload?: "metadata" | "none";
  loop?: boolean;
  /** Atributo `data-*` para os testes de tela. */
  dataAttr?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const type = videoTypeOf(src);
    // canPlayType "" = não toca de jeito nenhum; "maybe"/"probably" = tenta.
    if (type && ref.current && ref.current.canPlayType(type) === "") setFailed(true);
  }, [src]);

  if (failed) {
    return (
      <div className={`${className ?? ""} grid place-items-center p-4 text-center text-sm text-tinta-suave`} role="note" {...(dataAttr ? { [dataAttr]: "sem-suporte" } : {})}>
        <p>
          Este aparelho não abre o vídeo 360°. As imagens mostram a peça;{" "}
          <a href={src} download className="underline underline-offset-4 hover:text-tinta">
            baixe o vídeo
          </a>{" "}
          para ver em outro aparelho.
        </p>
      </div>
    );
  }
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      controls
      loop={loop}
      playsInline
      preload={preload}
      onError={() => setFailed(true)}
      className={className}
      aria-label={label}
      {...(dataAttr ? { [dataAttr]: "" } : {})}
    />
  );
}
