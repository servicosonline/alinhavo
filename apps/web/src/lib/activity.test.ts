import { describe, expect, it } from "vitest";
import { activityText, activityWho } from "./activity";

describe("registro de atividade na tela", () => {
  it("frases para as ações dos gatilhos", () => {
    expect(activityText("molde_criado", { nome: "Saia" })).toBe("criou o molde Saia");
    expect(activityText("acessos_mudaram", { de: {}, para: { encaixe: false } })).toBe("mudou os acessos de uma pessoa da equipe");
    expect(activityText("molde_blocos", { plus: "x" })).toBe("separou um molde em dois blocos (regular e plus)");
    expect(activityText("molde_base", { nome: "Calça" })).toBe("marcou o molde Calça como base");
    expect(activityText("molde_base_desfeita", { nome: "Calça" })).toBe("tirou o molde Calça das bases");
    expect(activityText("versao_salva", { versao: 3, origem: "prova" })).toBe("salvou a versão 3 de um molde (ajuste da Prova)");
    expect(activityText("produto_status", { de: "prova", para: "producao" })).toBe("mudou um produto de prova para produção");
    expect(activityText("aprovacao_decidida", { status: "aprovado" })).toBe("aprovou a peça pelo link");
    expect(activityText("aprovacao_decidida", { status: "ajustes" })).toBe("pediu ajustes pelo link");
    expect(activityText("excecao_registrada", { tipo: "lacre_fora_tolerancia", medidas: 2 })).toBe("lacrou a peça-piloto com 2 medidas fora da tolerância, com o motivo");
    expect(activityText("excecao_registrada", { tipo: "op_sem_piloto", numero: 3 })).toBe("criou a OP nº 3 sem a piloto lacrada, com o motivo");
    expect(activityText("excecao_registrada", { tipo: "rolo_estreito", numero: 3 })).toBe("deu baixa num rolo mais estreito que o risco na OP nº 3, com o motivo");
    expect(activityText("excecao_registrada", { tipo: "producao_sem_piloto" })).toBe("mandou um produto para a produção sem a piloto lacrada, com o motivo");
    expect(activityText("prova_registrada", { rodada: 2, resultado: "aprovada" })).toBe("registrou a 2ª prova de caimento (aprovada)");
    expect(activityText("prova_virtual_registrada", { rodada: 1, versao: 4 })).toBe("registrou a prova virtual 1 (molde v4)");
    expect(activityText("faccao_cadastrada", {})).toBe("cadastrou uma facção");
    expect(activityText("faccao_confirmou_recebimento", { remessa: 4, divergencia: true })).toBe("confirmou o recebimento do romaneio nº 4, com diferença");
    expect(activityText("faccao_informou_retorno", { remessa: 4 })).toBe("informou o retorno do romaneio nº 4 (a conferir)");
    expect(activityWho(null, new Map(), "faccao_informou_retorno")).toBe("A facção");
    expect(activityWho(null, new Map())).toBe("A cliente");
    expect(activityText("op_criada", { numero: 3 })).toBe("criou a OP nº 3");
    expect(activityText("rolo_cadastrado", { metros: 50.5 })).toBe("cadastrou um rolo de 50,5 m");
    expect(activityText("rolo_reservado", { numero: 3 })).toBe("reservou um rolo na OP nº 3");
    expect(activityText("rolo_baixa", { numero: 3, metros: 31.4 })).toBe("confirmou 31,4 m usados de um rolo na OP nº 3");
    expect(activityText("op_etapa", { numero: 3, etapa: "faccao" })).toBe("passou a OP nº 3 para a facção");
    expect(activityText("op_etapa", { numero: 3, etapa: "lavanderia" })).toBe("passou a OP nº 3 para a lavanderia");
    expect(activityText("op_etapa", { numero: 3, etapa: "pronto" })).toBe("marcou a OP nº 3 como pronta");
    expect(activityText("op_etapa", { numero: 3, etapa: "cancelada" })).toBe("cancelou a OP nº 3");
    expect(activityText("pagamento_faccao", { amount_cents: 35000 })).toBe("registrou um pagamento de R$\u00a0350,00 a uma facção");
    expect(activityText("pagamento_faccao_apagado", {})).toBe("apagou um pagamento a uma facção");
    expect(activityText("piloto_lacrada", { revisao: 1 })).toBe("lacrou a peça-piloto (revisão 1)");
    expect(activityText("piloto_destravada", { revisao: 2 })).toBe("destravou a peça-piloto (revisão 2)");
    expect(activityText("acao_nova", {})).toBe("acao nova");
  });

  it("quem fez", () => {
    const people = new Map([
      ["u1", { email: "rita@ateliê.com" }],
      ["u3", { email: "ana@ateliê.com", first_name: " Ana ", last_name: "Souza Lima" }],
      ["u4", { email: "bia@ateliê.com", first_name: "Bia", last_name: null }],
    ]);
    expect(activityWho("u3", people)).toBe("Ana Souza Lima");
    expect(activityWho("u4", people)).toBe("Bia");
    expect(activityWho("u1", people)).toBe("rita");
    expect(activityWho(null, people)).toBe("A cliente");
    expect(activityWho("u2", people)).toBe("Alguém");
  });
});

describe("ajustes da prova", () => {
  it("diz só contagens e a versão", () => {
    expect(activityText("ajustes_pedidos", { quantidade: 3, origem: "prova" })).toBe("pediu 3 ajustes da prova ao molde na prova");
    expect(activityText("ajustes_pedidos", { quantidade: 1, origem: "prova_3d" })).toBe("pediu 1 ajuste da prova ao molde pela Prova 3D");
    expect(activityText("ajustes_feitos", { quantidade: 2, versao: 6 })).toBe("marcou 2 ajustes da prova como feitos na versão 6 do molde");
    expect(activityText("ajuste_recusado", {})).toBe("avisou que não vai fazer um ajuste da prova");
    expect(activityText("ajuste_cancelado", {})).toBe("cancelou um ajuste da prova");
    expect(activityText("ajustes_conferidos", { resolveu: 2, ainda_nao: 1 })).toBe("conferiu ajustes da prova: 2 resolvidos, 1 ainda não");
    expect(activityText("ajustes_encerrados", { quantidade: 1, revisao: 1 })).toBe("encerrou 1 ajuste da prova em aberto ao lacrar a peça-piloto");
  });
});
