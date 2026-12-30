/**
 * Repetir OP (Fase 20.3): o que vai preenchido na OP nova e o que mudou desde a antiga. Leva produto, cor, grade e
 * risco; entrega, observação, rolos e o motivo da piloto nunca vêm. Nada é trocado em silêncio: cada diferença
 * vira um aviso, e a OP só nasce quando a pessoa confirma. Puro.
 */
import { readSizeCounts, type OrderProductOption } from "./production";

export type RepeatDraft = {
  orderNumber: number;
  colorwayId: string;
  markerId: string;
  quantities: Record<string, number>;
  /** O que mudou desde a OP antiga, em frases prontas. */
  notices: string[];
};

type Version = { id: string; current_version: number };

export function repeatDraft({
  order,
  product,
  marker,
  pattern,
  block,
}: {
  order: { number: number; colorway_id: string | null; colorway_name: string | null; marker_id: string | null; quantities: unknown };
  product: OrderProductOption;
  /** O risco da OP, como está hoje. */
  marker: { number: number; pattern_id: string | null; pattern_version: number; block_pattern_id: string | null; block_version: number | null } | null;
  /** O molde ligado ao produto hoje. */
  pattern: Version | null;
  /** O outro bloco que entrou no risco, se houver. */
  block: Version | null;
}): RepeatDraft {
  const quantities = readSizeCounts(order.quantities);
  const notices: string[] = [];

  const colorway = order.colorway_id ? product.colorways.find((c) => c.id === order.colorway_id) : undefined;
  if (!colorway && order.colorway_name) {
    notices.push(`A cor "${order.colorway_name}" foi apagada do produto. A OP está sem variante de cor: escolha outra, se for o caso.`);
  }

  if (!marker) {
    // O banco solta o risco apagado da OP sem guardar o número: não dá para saber se ela já nasceu sem.
    notices.push(`A OP nº ${order.number} está sem risco: ou foi criada assim, ou o risco foi apagado. ${product.markers.length > 0 ? "Escolha um risco para ter folhas e metros." : "Sem ele, a Ordem de Corte fica sem folhas e metros."}`);
  } else if (pattern && marker.pattern_id !== pattern.id) {
    notices.push(`O risco nº ${marker.number} foi feito com outro molde, não com o que está ligado ao produto hoje. Troque o risco ou rode o encaixe de novo.`);
  } else if (pattern && marker.pattern_version !== pattern.current_version) {
    notices.push(
      `O risco nº ${marker.number} é da versão ${marker.pattern_version} do molde, e a atual é a ${pattern.current_version}. Troque o risco ou rode o encaixe de novo antes de cortar.`,
    );
  } else if (marker.block_pattern_id && block?.current_version !== marker.block_version) {
    notices.push(`O outro bloco do molde mudou depois do risco nº ${marker.number}. Troque o risco ou rode o encaixe de novo antes de cortar.`);
  }

  // Só dá para dizer que um tamanho saiu quando a grade do molde foi lida.
  const gone = product.patternSizes ? Object.keys(quantities).filter((s) => !product.patternSizes!.includes(s)) : [];
  if (gone.length > 0) {
    const list = gone.map((s) => `${quantities[s]} do ${s}`).join(", ");
    notices.push(
      gone.length === 1
        ? `O tamanho ${gone[0]} não está na grade atual do molde. As peças dele (${quantities[gone[0]!]}) continuam no formulário: zere se não for produzir.`
        : `Os tamanhos ${gone.join(", ")} não estão na grade atual do molde (${list}). As peças continuam no formulário: zere o que não for produzir.`,
    );
  }

  return { orderNumber: order.number, colorwayId: colorway?.id ?? "", markerId: marker && order.marker_id ? order.marker_id : "", quantities, notices };
}
