/**
 * Os arquivos de um envio que não se confirmou (Fase 21.3). Só se apaga o que certamente não está em prova
 * nenhuma: na dúvida, o arquivo fica. Recebe o cliente do navegador.
 */
/** Só o que se usa. O tipo do Supabase é fundo demais para o TypeScript comparar: quem chama converte. */
export type FittingFilesClient = {
  from: (table: "product_fittings") => {
    select: (columns: string) => {
      eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> };
    };
  };
  storage: { from: (bucket: "provas") => { remove: (paths: string[]) => PromiseLike<{ error: unknown }> } };
};

/** Apaga os arquivos; `false` = continuam lá (o Supabase devolve o erro em vez de lançar). */
export async function removeFittingFiles(client: FittingFilesClient, paths: string[]): Promise<boolean> {
  if (paths.length === 0) return true;
  try {
    return !(await client.storage.from("provas").remove(paths)).error;
  } catch {
    return false;
  }
}

/**
 * Antes de "Começar de novo": a prova pode ter sido gravada e só a resposta se perdido. `registrada` e
 * `sem-resposta` não apagam nada.
 */
export async function discardFittingFiles(client: FittingFilesClient, id: string, sent: string[]): Promise<"livre" | "registrada" | "sem-resposta"> {
  if (sent.length === 0) return "livre";
  try {
    const { data, error } = await client.from("product_fittings").select("id").eq("id", id).maybeSingle();
    if (error) return "sem-resposta";
    if (data) return "registrada";
  } catch {
    return "sem-resposta";
  }
  await removeFittingFiles(client, sent);
  return "livre";
}
