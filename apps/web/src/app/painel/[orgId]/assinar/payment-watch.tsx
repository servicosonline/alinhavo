"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ui } from "@/components/ui";

const EVERY_MS = 3000;
const TRIES = 20;

/** A pessoa voltou do Stripe antes do aviso dele: relê a página até o plano entrar (até 1 min). */
export function PaymentWatch() {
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
    <p className={ui.success} role="status">
      {done
        ? "O pagamento ainda não foi confirmado. Pode levar alguns minutos: atualize a página daqui a pouco. Se o plano não entrar, fale com o suporte e não pague de novo."
        : "Estamos confirmando o pagamento. O plano entra em instantes…"}
    </p>
  );
}
