"use client";

import { useState } from "react";

/** Quem assina muitas vezes não é quem está lendo: manda a página para o resto da equipe. */
export function SharePage({
  className = "",
  path = "/estilistas",
  title = "Sartelia para estilistas",
  text = "Olha este software para a nossa coleção: cartela, prova 3D e ordem de corte com as variantes de cor.",
}: {
  className?: string;
  path?: string;
  title?: string;
  text?: string;
}) {
  const [aviso, setAviso] = useState("");

  async function enviar() {
    const url = `${window.location.origin}${path}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // a pessoa fechou a janela
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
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
