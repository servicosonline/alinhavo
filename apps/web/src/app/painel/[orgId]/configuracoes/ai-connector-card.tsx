import { ui } from "@/components/ui";
import { claudeClientId } from "@/lib/connector/config";
import { connectorUrl, CONNECTOR_PRODUCT } from "@/lib/connector/info";
import { getOrigin } from "@/lib/origin";
import { CopyLink } from "../copy-link";
import { AiConnectorForm } from "./settings-forms";

/** O conector de IA da organização: o dono liga e desliga; ligado, mostra o endereço para colar na IA. */
export async function AiConnectorCard({ orgId, enabled, isOwner, inPlan }: { orgId: string; enabled: boolean; isOwner: boolean; inPlan: boolean }) {
  const clientId = claudeClientId();
  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="conector-ia">
      <h2 id="conector-ia" className={ui.eyebrow}>
        {CONNECTOR_PRODUCT} na sua IA
      </h2>
      <p className={ui.muted}>
        A equipe pergunta sobre atrasos, ordens de produção, o que já aconteceu com uma peça, o que comprar para as OPs, se dá para aceitar um pedido, o que está com cada facção (para a IA escrever a cobrança, que você confere e envia) e quanto a peça custaria com outro preço (só quem vê valores), direto no Claude. Cada pessoa entra com a própria conta e só consulta o que já vê aqui. A IA não muda nada, e o papel Só leitura
        ainda não usa.
      </p>
      {enabled && inPlan && (
        clientId ? (
          <ol className="list-decimal space-y-4 pl-5 text-sm">
            <li>No Claude, abra os conectores e escolha adicionar um conector personalizado. No plano de equipe, quem faz isso é o dono da conta do Claude.</li>
            <li className="space-y-2">
              <p>Cole este endereço e continue:</p>
              <CopyLink link={connectorUrl(await getOrigin())} label="Endereço do conector" />
            </li>
            <li className="space-y-2">
              <p>
                Na forma de entrar, escolha usar o seu próprio cliente OAuth (<span lang="en">Your own OAuth client</span>) e cole este código. Deixe o campo do segredo (
                <span lang="en">secret</span>) em branco.
              </p>
              <CopyLink link={clientId} label="Código do conector" />
            </li>
            <li>Conecte, entre com a sua conta da {CONNECTOR_PRODUCT} e toque em Permitir.</li>
          </ol>
        ) : (
          <div className="space-y-2">
            <p className="text-sm">Este é o endereço do conector. Para conectar, falta o código, que é a nossa parte: peça pelo botão Ajuda, no alto da página.</p>
            <CopyLink link={connectorUrl(await getOrigin())} label="Endereço do conector" />
          </div>
        )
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
