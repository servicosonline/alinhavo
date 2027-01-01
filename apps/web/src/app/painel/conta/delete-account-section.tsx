import { ui } from "@/components/ui";
import { BLOCK_TEXT, listNames, readAccountDeletion } from "@/lib/account-deletion";
import { formatDay } from "@/lib/collection";
import { createClient } from "@/lib/supabase/server";
import { CancelDeletionForm, DeleteAccountForm } from "./delete-account-forms";

const day = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" });

/** Excluir a conta: o que sai, o que fica, o que impede e, com o pedido correndo, o dia e o "desistir". */
/** `paidYears`: as organizações dela com um ano pago no Pix. Não impede (o pagamento já foi feito), mas a pessoa precisa saber antes. */
export async function DeleteAccountSection({ cardClass, email, paidYears }: { cardClass: string; email: string; paidYears: { name: string; until: string }[] }) {
  const { data, error } = await (await createClient()).rpc("my_account_deletion");
  const deletion = error ? null : readAccountDeletion(data);
  const lost = paidYears.filter((p) => deletion?.orgsDeleted.includes(p.name));
  const lostText = lost.length > 0 && (
    <>
      Há um ano pago no Pix em {listNames(lost.map((p) => `${p.name} (até ${formatDay(p.until)})`))}. Ele acaba com a exclusão. Para pedir a devolução prevista nos Termos de
      Uso, escreva antes para contato@sartelia.com.
    </>
  );

  return (
    <section className={cardClass} aria-labelledby="conta-excluir" id="excluir">
      <h2 id="conta-excluir" className={ui.eyebrow}>
        Excluir a conta
      </h2>
      {!deletion ? (
        <p className={ui.muted}>Não conseguimos carregar esta parte agora. Para excluir a conta, escreva para contato@sartelia.com.</p>
      ) : deletion.runAt ? (
        <div className="max-w-2xl space-y-4">
          <p className={ui.error} role="status">
            A sua conta será excluída a partir de <strong>{day.format(new Date(deletion.runAt))}</strong>.
            {deletion.orgsDeleted.length > 0 && ` Junto com ela: ${listNames(deletion.orgsDeleted)}.`}
          </p>
          <p className={ui.muted}>Até lá, tudo funciona como antes. Baixe os moldes que quiser guardar: depois da exclusão, não há como recuperar.</p>
          {lostText && <p className={ui.error}>{lostText}</p>}
          <CancelDeletionForm />
        </div>
      ) : (
        <div className="max-w-2xl space-y-4">
          {deletion.stopped && <p className={ui.error}>O seu pedido anterior parou porque algo mudou durante a espera. Peça de novo para continuar.</p>}
          <ul className="list-disc space-y-2 pl-5 text-sm text-tinta-suave marker:text-linha">
            <li>Você tem 7 dias para desistir. Depois disso, não há como recuperar.</li>
            {deletion.orgsDeleted.length > 0 && (
              <li>
                Você é a única pessoa em <strong className="text-tinta">{listNames(deletion.orgsDeleted)}</strong>. Moldes, produtos e arquivos também serão apagados: baixe antes o que
                quiser guardar.
              </li>
            )}
            {deletion.orgsKept.length > 0 && (
              <li>
                Você sai de <strong className="text-tinta">{listNames(deletion.orgsKept)}</strong>. O que você fez continua com a equipe, sem o seu nome como autor.
              </li>
            )}
            <li>Alguns registros ficam pelo prazo da lei, como os de acesso e de cobrança.</li>
          </ul>
          {lostText && <p className={ui.error}>{lostText}</p>}
          {deletion.block ? <p className={ui.error}>{BLOCK_TEXT[deletion.block]}</p> : <DeleteAccountForm email={email} />}
        </div>
      )}
    </section>
  );
}
