/**
 * A leitura de `remessas_da_faccao`. As tabelas de facção são fechadas ao login de IA: tudo vem de `ai_contractor_lots`,
 * que confere o acesso no banco e não devolve contato, documento, observação nem valor. Falha interrompe, nunca vira
 * "nenhuma remessa".
 */
import { todayInBrazil } from "../collection";
import { lotsText } from "./lots";
import { DbFailure, must, start, type ConnectorDb } from "./read";
import { ToolError, type Membership } from "./tools";

export async function contractorLots(db: ConnectorDb, list: Membership[], args: { faccao?: string; organizacao?: string }, origin: string): Promise<string> {
  const org = await start(db, list, args.organizacao, "remessas_da_faccao");
  const res = await db.rpc("ai_contractor_lots", { p_org_id: org.orgId });
  if (res.error?.code === "22023") throw new ToolError(res.error.message);
  const data = must(res);
  if (!Array.isArray(data.contractors) || !Array.isArray(data.lots)) throw new DbFailure("resposta-estranha");
  return lotsText(org.name, data, args.faccao, `${origin}/painel/${org.orgId}/faccoes`, todayInBrazil());
}
