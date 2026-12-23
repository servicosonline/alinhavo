import { ui } from "@/components/ui";
import { connectorUrl, CONNECTOR_PRODUCT } from "@/lib/connector/info";
import { getOrigin } from "@/lib/origin";
import { CopyLink } from "../copy-link";
import { AiConnectorForm } from "./settings-forms";

/** O conector de IA da organização: o dono liga e desliga; ligado, mostra o endereço para colar na IA. */
export async function AiConnectorCard({ orgId, enabled, isOwner, inPlan }: { orgId: string; enabled: boolean; isOwner: boolean; inPlan: boolean }) {
  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="conector-ia">
      <h2 id="conector-ia" className={ui.eyebrow}>
        {CONNECTOR_PRODUCT} na sua IA
      </h2>
      <p className={ui.muted}>
        A equipe pergunta sobre atrasos e ordens de produção direto na IA que já usa. Cada pessoa entra com a própria conta e só consulta o que já vê aqui. A IA não muda nada, e o papel Só leitura
        ainda não usa.
      </p>
      {enabled && inPlan && (
        <div className="space-y-2">
          <p className="text-sm">Na sua IA, adicione um conector com este endereço e entre com a sua conta:</p>
          <CopyLink link={connectorUrl(await getOrigin())} />
        </div>
      )}
      {!inPlan && <p className={ui.muted}>O conector de IA é do plano Confecção.</p>}
      {isOwner && (inPlan || enabled) ? (
        <AiConnectorForm orgId={orgId} enabled={enabled} />
      ) : (
        inPlan && <p className={ui.muted}>{enabled ? "Está ligado." : "Está desligado."} Só o dono da organização muda.</p>
      )}
    </section>
  );
}
