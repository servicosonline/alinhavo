import { useState } from "react";
import { keepSame, type Kept } from "./same-value";

/**
 * O mesmo objeto de antes enquanto o conteúdo for igual (`keepSame`). Passe só
 * props ou resultado de `useMemo`: um objeto criado a cada desenho nunca para de mudar.
 */
export function useKept<T>(value: T): T {
  const [state, setState] = useState<Kept<T>>(() => ({ seen: value, kept: value }));
  const next = keepSame(state, value);
  if (next !== state) setState(next);
  return next.kept;
}
