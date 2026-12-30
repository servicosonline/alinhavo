"use client";

import { useEffect } from "react";

/**
 * Leva a tela até `id` quando o endereço termina em `#id`. As páginas do painel chegam em partes (`<Suspense>`):
 * na troca de página o alvo ainda não existe quando o Next procura a âncora, e a pessoa ficava no alto. Ponha ao
 * lado do alvo, dentro da mesma parte.
 */
export function ScrollOnHash({ id }: { id: string }) {
  useEffect(() => {
    if (location.hash !== `#${id}`) return;
    // O Next guarda a página anterior escondida (`cacheComponents`): duas OPs abertas em seguida têm o mesmo id.
    const targets = document.querySelectorAll(`[id="${id}"]`);
    [...targets].find((el) => el.getClientRects().length > 0)?.scrollIntoView();
  }, [id]);
  return null;
}
