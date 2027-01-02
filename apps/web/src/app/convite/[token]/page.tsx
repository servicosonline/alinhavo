import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Container, Loading, NotConfigured, PageHeader, PageShell } from "@/components/page-shell";
import { SubmitButton } from "@/components/submit-button";
import { ROLE_LABEL, ui } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { ACCESS_HINT, ACCESS_KEYS, ACCESS_NAME, readAccess, roleCan } from "@/lib/member-access";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { AcceptForm } from "./accept-form";
import { switchAccount } from "./actions";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Convite", robots: { index: false }, referrer: "no-referrer" };

export default function ConvitePage({ params }: PageProps<"/convite/[token]">) {
  return (
    <PageShell>
      <Container size="form">
        <PageHeader eyebrow="Convite" title="Chamaram você para a equipe" />
        <div className={`mt-8 ${ui.card}`}>
          {getSupabaseConfig() ? (
            <Suspense fallback={<Loading />}>
              <Convite params={params} />
            </Suspense>
          ) : (
            <NotConfigured />
          )}
        </div>
      </Container>
    </PageShell>
  );
}

async function Convite({ params }: { params: PageProps<"/convite/[token]">["params"] }) {
  const { token } = await params;
  if (!isUuid(token)) notFound();
  const user = await getCurrentUser();
  const { data, error } = await (await createClient()).rpc("public_invite", { p_token: token });
  if (error) {
    // Sem os dados do convite, ainda dá para aceitar: quem confere é o accept_invite.
    console.error(`[convite] Leitura falhou: code=${error.code}`);
    if (user) return <AcceptForm token={token} />;
    return (
      <div className="space-y-4">
        <p className="text-sm">Entre, ou crie a conta, com o e-mail que recebeu o convite.</p>
        <Link href={`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`} className={ui.buttonPrimary}>
          Entrar para aceitar
        </Link>
      </div>
    );
  }
  const invite = data[0];
  if (!invite) notFound();

  if (invite.state !== "aberto" || !invite.email || !invite.role) {
    return (
      <div className="space-y-4">
        <p className="text-sm">
          {invite.state === "usado"
            ? "Este convite já foi usado. Se foi você, é só entrar com a sua conta."
            : "Este convite venceu. Peça um novo a quem convidou você."}
        </p>
        <Link href={user ? "/painel" : "/entrar"} className={ui.buttonPrimary}>
          {user ? "Ir para o painel" : "Entrar"}
        </Link>
      </div>
    );
  }

  const role = invite.role;
  const access = readAccess(invite.access);
  const can = ACCESS_KEYS.filter((k) => roleCan(role, access, k));
  const resumo = (
    <div className="space-y-3">
      <p>
        <strong className="font-medium">{invite.org_name}</strong> convidou você para trabalhar na Sartelia. Seu papel:{" "}
        <strong className="font-medium">{ROLE_LABEL[role]}</strong>.
      </p>
      <div className="rounded-lg border border-tinta/10 bg-papel px-4 py-3 text-sm" data-convite-acessos>
        <p className="font-medium">O que você vai poder fazer, conforme o plano da organização</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            Ver o trabalho da equipe e comentar
            {!roleCan(role, access, "valores") && <span className="block text-xs text-tinta-suave">Preços, custos e outros valores em reais ficam ocultos</span>}
          </li>
          {can.map((k) => (
            <li key={k}>
              {ACCESS_NAME[k]} <span className="block text-xs text-tinta-suave">{ACCESS_HINT[k]}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  if (!user) {
    return (
      <div className="space-y-5">
        {resumo}
        <JoinForm token={token} email={invite.email} hasAccount={invite.has_account === true} />
      </div>
    );
  }

  if (user.email?.toLowerCase() !== invite.email) {
    return (
      <div className="space-y-4">
        {resumo}
        <p className="text-sm">
          O convite é para <strong className="font-medium">{invite.email}</strong>, e você está com a conta{" "}
          <strong className="font-medium">{user.email}</strong>.
        </p>
        <form action={switchAccount.bind(null, token)}>
          <SubmitButton pendingText="Saindo…">Trocar de conta</SubmitButton>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {resumo}
      <p className="text-sm">
        Você está entrando como <strong className="font-medium">{user.email}</strong>.
      </p>
      <AcceptForm token={token} />
    </div>
  );
}
