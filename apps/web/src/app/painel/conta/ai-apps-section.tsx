import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { connectorReady } from "@/lib/connector/config";
import { oneLine } from "@/lib/connector/tools";
import { createClient } from "@/lib/supabase/server";
import { removeAiApp } from "./actions";

const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

/** Os aplicativos de IA que a pessoa ligou à conta. Some onde o conector não está disponível. */
export async function AiAppsSection({ cardClass }: { cardClass: string }) {
  if (!connectorReady()) return null;
  const { data, error } = await (await createClient()).auth.oauth.listGrants();
  if (error) console.error("[conector] aplicativos não lidos:", error.code ?? error.status);
  return (
    <section className={cardClass} aria-labelledby="conta-ia">
      <h2 id="conta-ia" className={ui.eyebrow}>
        Aplicativos de IA ligados
      </h2>
      {error ? (
        <p className={ui.muted}>Não conseguimos carregar a lista agora. Atualize a página em instantes.</p>
      ) : !data?.length ? (
        <p className={ui.muted}>Nenhum. O endereço para ligar a sua IA fica em Configurações da organização, quando o dono liga o conector.</p>
      ) : (
        <>
          <ul className="divide-y divide-tinta/10">
            {data.map((g) => (
              <li key={g.client.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="break-words font-medium">{oneLine(g.client.name || "Aplicativo sem nome", 80)}</p>
                  <p className="text-sm text-tinta-suave">Ligado em {day.format(new Date(g.granted_at))}</p>
                </div>
                <form action={removeAiApp}>
                  <input type="hidden" name="clientId" value={g.client.id} />
                  <SubmitButton variant="ghost" pendingText="Desligando…">
                    Desligar
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
          <p className={ui.muted}>Desligar corta o acesso na hora. Para usar de novo, conecte outra vez pela IA.</p>
        </>
      )}
    </section>
  );
}
