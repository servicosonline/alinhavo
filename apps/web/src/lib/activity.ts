/**
 * Texto das linhas do registro de atividade (activity_log) para a tela. Puro.
 * A ação vem dos gatilhos do banco (migração registro_atividade) e do log_event.
 */

const PRODUCT_STATUS: Record<string, string> = {
  ideia: "ideia",
  modelagem: "modelagem",
  prova: "prova",
  aprovado: "aprovado",
  producao: "produção",
};

const str = (v: unknown) => (typeof v === "string" ? v : "");
const adjustments = (n: unknown) => (n === 1 ? "1 ajuste da prova" : typeof n === "number" ? `${n} ajustes da prova` : "ajustes da prova");
const OP_STAGE: Record<string, string> = {
  corte: "o corte",
  costura: "a costura interna",
  faccao: "a facção",
  lavanderia: "a lavanderia",
  acabamento: "o acabamento",
  pronto: "pronto",
  cancelada: "cancelada",
};
const money = (cents: unknown) =>
  typeof cents === "number" ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100) : "";

export function activityText(action: string, meta: Record<string, unknown>): string {
  switch (action) {
    case "molde_criado":
      return `criou o molde ${str(meta.nome)}`.trim();
    case "versao_salva":
      return `salvou a versão ${String(meta.versao ?? "")} de um molde${meta.origem === "prova" ? " (ajuste da Prova)" : meta.origem === "scan" ? " (Scan)" : meta.origem === "importacao" ? " (importado de DXF)" : ""}`;
    case "molde_blocos":
      return "separou um molde em dois blocos (regular e plus)";
    case "molde_base":
      return `marcou o molde ${str(meta.nome)} como base`;
    case "molde_base_desfeita":
      return `tirou o molde ${str(meta.nome)} das bases`;
    case "tabela_estendida":
      return `estendeu a tabela de medidas ${str(meta.nome)} com tamanhos estimados`;
    case "colecao_criada":
      return `criou a coleção ${str(meta.nome)}`.trim();
    case "produto_criado":
      return `criou o produto ${str(meta.nome)}`.trim();
    case "produto_status":
      return `mudou um produto de ${PRODUCT_STATUS[str(meta.de)] ?? str(meta.de)} para ${PRODUCT_STATUS[str(meta.para)] ?? str(meta.para)}`;
    case "aprovacao_pedida":
      return "pediu uma aprovação à cliente";
    case "aprovacao_decidida":
      return meta.status === "aprovado" ? "aprovou a peça pelo link" : "pediu ajustes pelo link";
    case "risco_salvo":
      return `salvou o risco ${String(meta.risco ?? "")}`.trim();
    case "ficha_gerada":
      return `gerou a ficha técnica ${String(meta.ficha ?? "")}`.trim();
    case "conector_ligado":
      return "ligou o conector de IA";
    case "conector_desligado":
      return "desligou o conector de IA";
    case "membro_entrou":
      return "entrou na organização";
    case "membro_saiu":
      return "saiu da organização";
    case "papel_mudou":
      return "teve o papel alterado";
    case "acessos_mudaram":
      return "mudou os acessos de uma pessoa da equipe";
    case "convite_criado":
      return "convidou uma pessoa";
    case "acompanhamento_criado":
      return "mandou um link de acompanhamento para a cliente";
    case "prova_aberta":
      return "abriu a Prova 3D";
    case "molde_exportado":
      return "exportou um molde";
    case "risco_exportado":
      return "baixou um risco";
    case "ficha_baixada":
      return "baixou uma ficha técnica";
    case "grade_aberta":
      return "provou a grade inteira";
    case "ordem_corte_baixada":
      return "baixou uma ordem de corte";
    // Ajustes da prova (Fase 21): só contagens; o recado e o motivo não vêm para o registro.
    case "ajustes_pedidos":
      return `pediu ${adjustments(meta.quantidade)} ao molde${meta.origem === "prova_3d" ? " pela Prova 3D" : " na prova"}`;
    case "ajustes_feitos":
      return `marcou ${adjustments(meta.quantidade)} como ${meta.quantidade === 1 ? "feito" : "feitos"}${typeof meta.versao === "number" ? ` na versão ${meta.versao} do molde` : ""}`;
    case "ajuste_recusado":
      return "avisou que não vai fazer um ajuste da prova";
    case "ajuste_cancelado":
      return "cancelou um ajuste da prova";
    case "ajustes_conferidos": {
      const parts = [
        Number(meta.resolveu) > 0 ? `${meta.resolveu} resolvido${Number(meta.resolveu) === 1 ? "" : "s"}` : "",
        Number(meta.ainda_nao) > 0 ? `${meta.ainda_nao} ainda não` : "",
      ].filter(Boolean);
      return `conferiu ajustes da prova${parts.length ? `: ${parts.join(", ")}` : ""}`;
    }
    case "ajustes_encerrados":
      return `encerrou ${adjustments(meta.quantidade)} em aberto ao lacrar a peça-piloto`;
    case "prova_registrada":
      return `registrou a ${String(meta.rodada ?? "")}ª prova de caimento (${str(meta.resultado) || "prova"})`;
    // Ordens de produção (Fase 11.8).
    case "op_criada":
      return `criou a OP nº ${String(meta.numero ?? "")}`.trim();
    case "op_etapa": {
      const etapa = str(meta.etapa);
      const op = `a OP nº ${String(meta.numero ?? "")}`;
      if (etapa === "cancelada") return `cancelou ${op}`;
      if (etapa === "pronto") return `marcou ${op} como pronta`;
      return `passou ${op} para ${OP_STAGE[etapa] ?? "outra etapa"}`;
    }
    case "op_apagada":
      return `apagou a OP nº ${String(meta.numero ?? "")}`.trim();
    // Estoque de rolos (Fase 11.11): só números (a partida fica fora do registro).
    case "rolo_cadastrado":
      return `cadastrou um rolo de ${String(meta.metros ?? "").replace(".", ",")} m`.replace("de  m", "de tecido");
    case "rolo_reservado":
      return `reservou um rolo na OP nº ${String(meta.numero ?? "")}`.trim();
    case "rolo_baixa":
      return `confirmou ${String(meta.metros ?? "").replace(".", ",")} m usados de um rolo na OP nº ${String(meta.numero ?? "")}`.trim();
    // Facções (Fase 11.7): sem o nome da facção no registro (muitas são pessoa física).
    case "faccao_cadastrada":
      return "cadastrou uma facção";
    case "faccao_editada":
      return "editou os dados de uma facção";
    case "faccao_desativada":
      return "desativou uma facção";
    case "faccao_reativada":
      return "reativou uma facção";
    case "pagamento_faccao":
      return `registrou um pagamento de ${money(meta.amount_cents)} a uma facção`.replace("de  a", "a");
    case "pagamento_faccao_apagado":
      return `apagou um pagamento de ${money(meta.amount_cents)} a uma facção`.replace("de  a", "a");
    // Link da facção (Fase 11.9): quem informa é a facção, sem conta (activityWho diz "A facção").
    case "faccao_link_criado":
      return "criou o link de uma facção";
    case "faccao_link_revogado":
      return "cancelou o link de uma facção";
    case "faccao_confirmou_recebimento":
      return `confirmou o recebimento do romaneio nº ${String(meta.remessa ?? "")}${meta.divergencia === true ? ", com diferença" : ""}`;
    case "faccao_informou_retorno":
      return `informou o retorno do romaneio nº ${String(meta.remessa ?? "")} (a conferir)`;
    case "prova_virtual_registrada":
      return `registrou a prova virtual ${String(meta.rodada ?? "")} (molde v${String(meta.versao ?? "")})`;
    case "piloto_lacrada":
      return `lacrou a peça-piloto (revisão ${String(meta.revisao ?? "")})`.trim();
    case "piloto_destravada":
      return `destravou a peça-piloto (revisão ${String(meta.revisao ?? "")})`.trim();
    // Registro de exceções (Fase 13.3): o motivo fica só no histórico do produto.
    case "excecao_registrada":
      if (meta.tipo === "op_sem_piloto") return `criou a OP nº ${String(meta.numero ?? "")} sem a piloto lacrada, com o motivo`.replace("  ", " ");
      if (meta.tipo === "producao_sem_piloto") return "mandou um produto para a produção sem a piloto lacrada, com o motivo";
      if (meta.tipo === "rolo_estreito") return `deu baixa num rolo mais estreito que o risco na OP nº ${String(meta.numero ?? "")}, com o motivo`;
      return meta.tipo === "lacre_fora_tolerancia"
        ? `lacrou a peça-piloto com ${String(meta.medidas ?? "")} ${meta.medidas === 1 ? "medida" : "medidas"} fora da tolerância, com o motivo`.replace("  ", " ")
        : "seguiu fora da regra, com o motivo";
    default:
      return action.replace(/_/g, " ");
  }
}

/** Quem fez: o e-mail curto da equipe, "A cliente" ou "A facção" (sem conta) ou "Alguém" (pessoa que saiu). */
export type ActivityPerson = { email: string; first_name?: string | null; last_name?: string | null };

/** Quem fez: nome e sobrenome do perfil; sem nome, o começo do e-mail; quem saiu da equipe, "Alguém". */
export function activityWho(userId: string | null, people: Map<string, ActivityPerson>, action?: string): string {
  if (!userId) return action === "faccao_confirmou_recebimento" || action === "faccao_informou_retorno" ? "A facção" : "A cliente";
  const p = people.get(userId);
  if (!p) return "Alguém";
  const name = [p.first_name, p.last_name].map((x) => x?.trim()).filter(Boolean).join(" ");
  return name || p.email.split("@")[0]!;
}
