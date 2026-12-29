import { ui } from "@/components/ui";
import { FOUNDER } from "@/lib/plans";

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

/** O preço fundador para o dono: garantido até quando, ou a oferta enquanto há vaga. Fora disso, nada. */
export function FounderNote({ number, until, active }: { number: number | null; until: string | null; active: boolean }) {
  if (!active) return null;
  return (
    <p className={`${ui.success} max-w-xl`} data-fundador={number ?? "vaga"}>
      {number !== null && until !== null ? (
        <>
          <b>Cliente fundador nº {number}.</b> O preço de lançamento por pessoa está garantido até {dia.format(new Date(until))}, também se a equipe crescer ou você
          trocar de plano.
        </>
      ) : (
        <>
          <b>Preço fundador.</b> Os {FOUNDER.clientes} primeiros clientes mantêm o preço de lançamento por {FOUNDER.meses} meses, e ainda há vaga. Ela é sua quando o
          pagamento for confirmado.
        </>
      )}
    </p>
  );
}
