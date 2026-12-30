"use client";

import { useState, useTransition } from "react";
import { ui } from "@/components/ui";
import { lotMessageText, whatsappUrl, type LotMessage } from "@/lib/contractor-link";
import { ensureContractorLink } from "../faccoes/actions";

/**
 * "Avisar no WhatsApp" de uma remessa (Fase 20.5): abre a conversa pronta; quem envia é a pessoa. Sem link
 * ativo da facção, o botão cria um antes (`ensureContractorLink`, que nunca troca um link ativo).
 */
export function LotWhatsappButton({
  orgId,
  contractorId,
  contact,
  message,
  link,
}: {
  orgId: string;
  contractorId: string;
  contact: string | null;
  message: LotMessage;
  /** O link ativo da facção; null = ainda não há. */
  link: string | null;
}) {
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const url = link ?? created;
  const href = (u: string) => whatsappUrl(lotMessageText(message, u), contact);

  if (url) {
    return (
      <a href={href(url)} target="_blank" rel="noreferrer" className={ui.buttonGhost} data-lot-whatsapp={message.number}>
        Avisar no WhatsApp
      </a>
    );
  }
  return (
    <>
      <button
        type="button"
        className={ui.buttonGhost}
        disabled={pending}
        data-lot-whatsapp={message.number}
        onClick={() => {
          // A aba é aberta já no toque: depois de esperar o servidor, o navegador bloquearia.
          const tab = window.open("", "_blank");
          if (tab) tab.opener = null;
          setError(null);
          start(async () => {
            const res = await ensureContractorLink(orgId, contractorId).catch(() => ({ error: "Não foi possível criar o link. Tente de novo." }));
            if ("error" in res) {
              tab?.close();
              setError(res.error);
              return;
            }
            setCreated(res.url);
            if (tab) tab.location.href = href(res.url);
          });
        }}
      >
        {pending ? "Criando o link…" : "Criar o link e avisar"}
      </button>
      {error && (
        <p className={`${ui.error} w-full text-sm`} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * O "Conferir" que abre dentro da remessa. Começa aberto quando há retorno da facção a conferir e não fecha
 * sozinho depois de conferir, para a confirmação continuar na tela.
 */
export function LotCheckPanel({ label, startOpen, children }: { label: string; startOpen: boolean; children: React.ReactNode }) {
  const [initialOpen] = useState(startOpen);
  return (
    <details open={initialOpen} className="w-full">
      <summary className={`${ui.buttonGhost} inline-flex cursor-pointer`}>{label}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
