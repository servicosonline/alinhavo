import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * `false` no HTML do servidor e enquanto a página hidrata; `true` depois.
 * Antes disso, os botões do React ainda não respondem: um envio nessa hora
 * não passa pela Server Action (Fase 14.4).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}
