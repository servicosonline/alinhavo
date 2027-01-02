"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Character } from "@/components/character";
import { ui } from "@/components/ui";

const EVERY_MS = 3000;
const TRIES = 20;

const TEXTS = {
  pagamento: {
    wait: "Estamos confirmando o pagamento. O plano entra em instantes…",
    late: "O pagamento ainda não foi confirmado. Pode levar alguns minutos: atualize a página daqui a pouco. Se o plano não entrar, fale com o suporte e não pague de novo.",
  },
  pix: {
    wait: "Estamos confirmando o Pix. O que você pagou entra em instantes…",
    late: "O Pix ainda não foi confirmado. Se você já pagou, atualize a página daqui a pouco; se não entrar, fale com o suporte e não pague de novo.",
  },
  troca: {
    wait: "Troca feita. O plano novo entra em instantes…",
    late: "O plano novo ainda não apareceu aqui. Atualize a página daqui a pouco; se não mudar, fale com o suporte.",
  },
};

/** O Stripe já confirmou para a pessoa, mas o aviso dele ainda não chegou: relê a página até o plano entrar (até 1 min). */
export function PaymentWatch({ kind = "pagamento" }: { kind?: keyof typeof TEXTS }) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const done = tries >= TRIES;
  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, EVERY_MS);
    return () => clearTimeout(t);
  }, [tries, done, router]);
  return (
    <div className="space-y-4">
      <Character name="tesourinha" />
      <p className={ui.success} role="status">
        {done ? TEXTS[kind].late : TEXTS[kind].wait}
      </p>
    </div>
  );
}
