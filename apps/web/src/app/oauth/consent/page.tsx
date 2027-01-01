import type { Metadata } from "next";
import { Suspense } from "react";
import { Container, Loading, NotConfigured, PageHeader, PageShell } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { connectorReady } from "@/lib/connector/config";
import { CONNECTOR_PRODUCT, returnPlace, safeReturnUrl } from "@/lib/connector/info";
import { oneLine } from "@/lib/connector/tools";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { ConsentForm, GoTo } from "./consent-form";

export const metadata: Metadata = { title: `Permitir acesso `, robots: { index: false }, referrer: "no-referrer" };

type Props = PageProps<"/oauth/consent">;

/** Aonde o Supabase manda a pessoa quando uma IA pede acesso à conta dela (o caminho está no projeto do Supabase). */
export default function ConsentPage({ searchParams }: Props) {
  return (
    <PageShell>
      <Container size="form">
        <PageHeader eyebrow="Na sua IA" title="Permitir o acesso?" />
        <div className={`mt-8 ${ui.card}`}>
          {getSupabaseConfig() ? (
            <Suspense fallback={<Loading />}>
              <Consent searchParams={searchParams} />
            </Suspense>
          ) : (
            <NotConfigured />
          )}
        </div>
      </Container>
    </PageShell>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-sm">{children}</p>;

async function Consent({ searchParams }: Pick<Props, "searchParams">) {
  const id = (await searchParams).authorization_id;
  if (typeof id !== "string" || !/^[\w-]{1,200}$/.test(id)) return <Note>Esta página abre pela sua IA, quando você conecta a {CONNECTOR_PRODUCT} a ela.</Note>;
  const user = await requireUser(`/oauth/consent?authorization_id=${id}`);
  if (!connectorReady()) return <Note>O conector ainda não está disponível.</Note>;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) {
    console.error("[conector] pedido de permissão não lido:", error?.code ?? error?.status);
    return <Note>Este pedido venceu ou já foi respondido. Volte à sua IA e conecte de novo.</Note>;
  }
  if (!("authorization_id" in data)) {
    // A pessoa já tinha permitido este aplicativo.
    const back = safeReturnUrl(data.redirect_url);
    return back ? <GoTo url={back} /> : <Note>O endereço de volta deste aplicativo não é seguro. Nada foi permitido.</Note>;
  }

  const { data: rows, error: orgError } = await supabase.from("org_members").select("role, orgs(name, ai_connector_enabled)").eq("user_id", user.id).order("created_at");
  const on = (rows ?? []).filter((m) => m.orgs.ai_connector_enabled && m.role !== "leitura").map((m) => m.orgs.name);

  return (
    <div className="space-y-5">
      <p>
        <strong className="font-medium">{oneLine(data.client.name || "Um aplicativo sem nome", 80)}</strong> quer consultar a {CONNECTOR_PRODUCT} com a sua conta, {user.email}.
      </p>
      <p className={ui.muted}>
        Depois de permitir, você volta para <strong className="font-medium text-tinta">{returnPlace(data.redirect_uri)}</strong>. Se você não pediu isso agora, cancele.
      </p>
      <div className="space-y-2">
        <h2 className={ui.eyebrow}>O que ele pode ver</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Ordens de produção, produtos, moldes, riscos, provas das peças, lacre e exceções, variantes de cor, tecidos em estoque, aviamentos, coleções e prazos, só o que você já vê na {CONNECTOR_PRODUCT}</li>
          <li>Os dados do seu login: nome, e-mail e telefone, se houver</li>
        </ul>
      </div>
      <div className="space-y-2">
        <h2 className={ui.eyebrow}>O que ele não pode</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Criar, mudar ou apagar qualquer coisa</li>
          <li>Ver a sua senha, os contatos e documentos das facções ou a cobrança da assinatura</li>
        </ul>
      </div>
      {!orgError && (
        <p className={ui.muted}>
          {on.length > 0
            ? `Vai funcionar em: ${on.join(", ")}.`
            : "O conector ainda não está ligado em nenhuma organização em que você pode usá-lo. O dono liga em Configurações; até lá, a IA não consegue consultar nada."}
        </p>
      )}
      <ConsentForm authorizationId={id} />
      <p className={ui.muted}>O que a IA ler segue as regras de uso da empresa dela. Você desliga este acesso quando quiser, em Minha conta.</p>
    </div>
  );
}
