"use client";

import { useEffect } from "react";
import { STEPS_COOKIE, STEPS_DAYS, type StepsTrack } from "@/lib/account";

/** Guarda no navegador o caminho dos primeiros passos que veio no endereço (`/painel?passos=`). Não desenha nada. */
export function RememberSteps({ track }: { track: StepsTrack }) {
  useEffect(() => {
    document.cookie = `${STEPS_COOKIE}=${track}; path=/painel; max-age=${STEPS_DAYS * 86_400}; samesite=lax`;
  }, [track]);
  return null;
}
