import { unstable_rethrow } from "next/navigation";
import type { FormState } from "@/components/ui";

export const NO_CONNECTION = "A conexão falhou e não deu para confirmar a mudança. Confira a internet e tente de novo.";

/**
 * Para o `useActionState` de um formulário: se a chamada cai no caminho (sem internet, servidor fora), o aviso sai
 * no próprio formulário. Sem isto, o React entrega a falha ao `app/error.tsx` e a página inteira dá lugar à tela de
 * erro. O redirecionamento do Next (a sessão que caiu) também chega como erro e segue o caminho dele.
 */
export function keepFormOnFailure(action: (prev: FormState, formData: FormData) => Promise<FormState>) {
  return async (prev: FormState, formData: FormData): Promise<FormState> => {
    try {
      return await action(prev, formData);
    } catch (e) {
      unstable_rethrow(e);
      return { error: NO_CONNECTION };
    }
  };
}
