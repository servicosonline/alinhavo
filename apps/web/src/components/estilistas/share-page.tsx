"use client";

import { useState } from "react";

const TEXTO = "Olha este software para a nossa coleção: cartela, prova 3D e ordem de corte com as variantes de cor.";

/** Quem assina muitas vezes não é a estilista: manda a página para a modelista ou para a dona da confecção. */
export function SharePage({ className = "" }: { className?: string }) {
  const [aviso, setAviso] = useState("");

  async function enviar() {
    const url = `${window.location.origin}/estilistas`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Sartelia para estilistas", text: TEXTO, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // a pessoa fechou a janela
      }
    }
    try {
      await navigator.clipboard.writeText(`${TEXTO} ${url}`);
      setAviso("Link copiado. Cole na conversa.");
    } catch {
      setAviso(`Copie o endereço: ${url}`);
    }
  }

  return (
    <div>
      <button type="button" onClick={enviar} className={className}>
        Mandar para a minha equipe
      </button>
      <p role="status" className="mt-2 min-h-5 text-sm">
        {aviso}
      </p>
    </div>
  );
}
