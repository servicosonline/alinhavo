/** A exclusão de conta como a tela mostra. Quem decide é o banco (`my_account_deletion`). */
export type DeletionBlock = "equipe" | "assinatura" | "plataforma";
export type AccountDeletion = {
  /** Dia em que a conta sai (ISO); null = nenhum pedido correndo. */
  runAt: string | null;
  /** Um pedido parou porque algo mudou na espera. */
  stopped: boolean;
  block: DeletionBlock | null;
  orgsDeleted: string[];
  orgsKept: string[];
};

const BLOCKS: readonly string[] = ["equipe", "assinatura", "plataforma"];
const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** null = resposta que não dá para ler: a tela não oferece a exclusão às cegas. */
export function readAccountDeletion(data: unknown): AccountDeletion | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.block !== null && !BLOCKS.includes(d.block as string)) return null;
  return {
    runAt: d.status === "pendente" && typeof d.run_at === "string" ? d.run_at : null,
    stopped: d.status === "parada",
    block: d.block as DeletionBlock | null,
    orgsDeleted: names(d.orgs_deleted),
    orgsKept: names(d.orgs_kept),
  };
}

/** "A", "A e B", "A, B e C". */
export const listNames = (list: string[]) => new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(list);

export const BLOCK_TEXT: Record<DeletionBlock, string> = {
  equipe: "Você é a única pessoa dona de uma organização com mais gente. Antes, passe a posse para alguém ou tire as pessoas, em Configurações → Equipe.",
  assinatura: "Uma organização sua tem assinatura ativa. Cancele em Plano e pagamento e espere o fim do período pago para excluir a conta.",
  plataforma: "Esta conta cuida da plataforma. Tire o acesso de superadmin antes de excluir.",
};
