/**
 * "Escreve uma mensagem cobrando a Maria" (conector de IA): o que está com cada facção e o que atrasou. Puro: quem lê é
 * `lots-read.ts`. As contas são as da tela de Facções (`contractorSummaries`, `lotState`), pelo que a confecção conferiu.
 * O que a facção só informou pelo link aparece à parte e serve para **não** cobrar peça que ela diz já ter devolvido:
 * nunca aumenta a cobrança. Nada aqui envia mensagem, e a resposta não traz valores.
 */
import { brDayOf } from "@alinhavo/export/dates";
import { formatDay } from "../collection";
import { returnToCheck } from "../contractor-link";
import { contractorSummaries, lotFromRow, lotState, type LotState } from "../contractors";
import { readReturnBySize, sizesText } from "../lot-return";
import { sumCounts } from "../production";
import type { AiContractorLot, AiContractorLots } from "../supabase/database.types";
import { label, norm, oneLine, SHOW, ToolError } from "./tools";

type Contractor = AiContractorLots["contractors"][number];
/** Quantos nomes uma pergunta mostra. */
const CHOICES = 10;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pieces = (n: number) => plural(n, "peça", "peças");
const lots = (n: number) => plural(n, "remessa", "remessas");
const days = (n: number) => `${plural(n, "dia", "dias")} de atraso`;
const sized = (n: number, bySize: Record<string, number> | null) => {
  const sizes = oneLine(sizesText(bySize), 300);
  return `${pieces(n)}${n > 0 && sizes ? ` (${sizes})` : ""}`;
};

/**
 * A facção pelo nome que a pessoa disse: igual como está escrito, igual sem acento, depois pelo começo das palavras ("ana" não é
 * Mariana). `others` são as de nome parecido quando o nome igual decidiu.
 */
export function findContractor(list: readonly Contractor[], asked: string): { found: Contractor; others: Contractor[] } {
  const want = norm(asked);
  if (!want) throw new ToolError("Diga o nome da facção.");
  const words = want.split(/\s+/);
  const similar = list.filter((c) => {
    const own = norm(c.name).split(/\s+/);
    return words.every((w) => own.some((o) => o.startsWith(w)));
  });
  const tries = [list.filter((c) => c.name.trim().toLowerCase() === asked.trim().toLowerCase()), list.filter((c) => norm(c.name) === want), similar];
  for (const match of tries) {
    if (match.length === 1) return { found: match[0]!, others: similar.filter((c) => c !== match[0]) };
    if (match.length > 1) {
      const more = match.length > CHOICES ? `; e mais ${match.length - CHOICES}` : "";
      throw new ToolError(`Há ${match.length} facções com nome parecido. Pergunte à pessoa qual é e repita com o nome inteiro: ${match.slice(0, CHOICES).map((c) => oneLine(c.name)).join("; ")}${more}.`);
    }
  }
  throw new ToolError(
    `Não achei a facção "${oneLine(asked, 60)}". Isso não quer dizer que não há remessa atrasada: confira o nome com a pessoa, ou consulte sem nome para ver as facções com remessa aberta.`,
  );
}

type Declared = { first: number; second: number; lost: number; on: string; state: LotState };
export type OpenLot = {
  row: AiContractorLot;
  /** Pelo conferido: os números da tela. */
  state: LotState;
  /** O que a facção informou depois da última conferência; null se não há retorno a conferir. */
  declared: Declared | null;
  /** Peças que dá para cobrar: as que estão com ela pelo conferido **e** pelo que ela informou. */
  claimQty: number;
  claimBySize: Record<string, number> | null;
};

/** As contas de uma remessa. O valor e a % da 2ª não vêm do banco e não mudam a contagem de peças. */
const asLot = (r: AiContractorLot) => lotFromRow({ ...r, id: "", rate_cents: null, second_quality_pct: 0 });

export function openLot(row: AiContractorLot, today: string): OpenLot {
  const lot = asLot(row);
  const state = lotState(lot, today);
  if (!returnToCheck({ declaredAt: row.declared_at, checkedAt: row.return_checked_at, status: row.status }))
    return { row, state, declared: null, claimQty: state.pendingQty, claimBySize: state.pendingBySize };
  // Os informados são os totais até agora, não um acréscimo: entram no lugar dos conferidos, também por tamanho.
  const [first, second, lost] = [row.declared_first_qty ?? 0, row.declared_second_qty ?? 0, row.declared_lost_qty ?? 0];
  const said = lotState({ ...lot, returnedFirstQty: first, returnedSecondQty: second, lostQty: lost, returnedBySize: readReturnBySize(row.declared_by_size) }, today);
  const less = said.pendingQty < state.pendingQty;
  return {
    row,
    state,
    declared: { first, second, lost, on: brDayOf(row.declared_at), state: said },
    claimQty: less ? said.pendingQty : state.pendingQty,
    claimBySize: less ? said.pendingBySize : state.pendingBySize,
  };
}

/** As remessas com peça na facção, as mais atrasadas primeiro, depois pelo prazo; sem data no fim. */
function openLots(rows: readonly AiContractorLot[], today: string): OpenLot[] {
  return rows
    .map((r) => openLot(r, today))
    .filter((l) => l.state.pendingQty > 0)
    .sort((a, b) => b.state.daysLate - a.state.daysLate || (a.row.due_on ?? "9999").localeCompare(b.row.due_on ?? "9999") || a.row.number - b.row.number);
}

const split = (first: number, second: number, lost: number) =>
  `${first + second === 0 ? "nenhuma peça devolvida" : `${plural(first + second, "peça devolvida", "peças devolvidas")} (${first} de 1ª, ${second} de 2ª)`}${lost > 0 ? ` e ${plural(lost, "extraviada", "extraviadas")}` : ""}`;

function lotLines({ row, state, declared, claimQty, claimBySize }: OpenLot): string {
  const lot = asLot(row);
  const sent = sumCounts(lot.sentQuantities);
  const arrived = lot.receivedQuantities ? sumCounts(Object.fromEntries(Object.keys(lot.sentQuantities).map((s) => [s, lot.receivedQuantities![s] ?? lot.sentQuantities[s]!]))) : null;
  return [
    `- ${label({ name: row.product_name, reference: row.product_reference })} · romaneio nº ${row.number}${row.order_number === null ? "" : ` · OP ${row.order_number}`}${row.colorway_name ? ` · cor ${oneLine(row.colorway_name)}` : ""}`,
    `Enviada em ${formatDay(row.sent_on)}: ${sized(sent, lot.sentQuantities)}. Prazo: ${row.due_on ? formatDay(row.due_on) : "sem data combinada"}${state.late ? `, ${days(state.daysLate)}` : ""}.`,
    arrived === null
      ? "Recebimento: a facção não confirmou pelo link; a conta usa as peças enviadas."
      : `Recebimento informado pela facção: ${pieces(arrived)}.${state.notArrivedQty > 0 ? ` Não chegaram a ela: ${sized(state.notArrivedQty, state.notArrivedBySize)}; não entram na cobrança.` : ""}`,
    `Conferido pela confecção: ${split(lot.returnedFirstQty, lot.returnedSecondQty, lot.lostQty)}. Ainda com a facção: ${sized(state.pendingQty, state.pendingBySize)}.`,
    declared &&
      `Só informado pela facção em ${declared.on}, ainda sem conferência: ${split(declared.first, declared.second, declared.lost)} até agora. Se estiver certo, ${declared.state.pendingQty === 0 ? "não falta nenhuma" : `${declared.state.pendingQty === 1 ? "falta" : "faltam"} ${sized(declared.state.pendingQty, declared.state.pendingBySize)}`}.`,
    state.late && claimQty > 0 && `Para cobrar: ${sized(claimQty, claimBySize)}.`,
  ]
    .filter(Boolean)
    .join("\n  ");
}

const NOT_SENT = "Nenhuma mensagem foi enviada: a Sartelia só deu os dados.";
/** O fim de toda resposta. Sem atraso, não fala em escrever cobrança. */
const closing = (claim: boolean) =>
  `${NOT_SENT}${claim ? " Quem escreve o texto é você, a partir destes números, e a pessoa confere e envia." : " Se for falar com a facção, a pessoa confere e envia."} Valores, saldo e pagamentos não entram nesta consulta.`;

/** Uma facção: cada remessa com peça nela, separada pelo que se pode dizer a ela. */
function oneContractor(org: string, { found, others }: ReturnType<typeof findContractor>, data: AiContractorLots, link: string, today: string): string {
  const rows = data.lots.filter((l) => l.contractor_id === found.id);
  const s = contractorSummaries([found.id], rows.map(asLot), [], today).get(found.id)!;
  const all = openLots(rows, today);
  const late = all.filter((l) => l.state.late);
  const claim = late.filter((l) => l.claimQty > 0);
  // O corte vale para a resposta inteira; a ordem dos grupos é a da urgência.
  let room = SHOW;
  const group = (title: string, list: OpenLot[]) => {
    if (list.length === 0) return null;
    const shown = list.slice(0, room);
    room -= shown.length;
    const rest = list.length - shown.length;
    return [`${title}: ${lots(list.length)}`, ...shown.map(lotLines), rest > 0 && `- e mais ${rest}, que não couberam nesta resposta. Veja na tela.`].filter(Boolean).join("\n");
  };
  return [
    `Remessas com a facção ${oneLine(found.name)}${found.active ? "" : " (desativada)"}, de ${oneLine(org)}, em ${formatDay(today)}.`,
    others.length > 0 &&
      `Há outras facções de nome parecido: ${others.slice(0, CHOICES).map((c) => oneLine(c.name)).join("; ")}${others.length > CHOICES ? `; e mais ${others.length - CHOICES}` : ""}. Confirme com a pessoa se é mesmo ${oneLine(found.name)}.`,
    all.length === 0
      ? "Nenhuma peça com ela agora, pelo que a confecção conferiu."
      : `Com ela agora, pelo que a confecção conferiu: ${pieces(s.piecesHeld)} em ${lots(s.openLots)}. ${s.lateLots > 0 ? `Atrasadas: ${lots(s.lateLots)}.` : "Nenhuma remessa atrasada."}`,
    group("Atrasadas, com peças para cobrar", claim),
    group("Atrasadas, mas a facção informou que não tem mais peças (confira o retorno antes de cobrar)", late.filter((l) => l.claimQty === 0)),
    group("No prazo", all.filter((l) => !l.state.late && l.row.due_on !== null)),
    group("Sem data combinada (não contam como atraso)", all.filter((l) => l.row.due_on === null)),
    closing(claim.length > 0),
    `Abrir: ${link}/${found.id}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Todas as facções com remessa aberta, a mais atrasada primeiro. */
function everyContractor(org: string, data: AiContractorLots, link: string, today: string): string {
  const sums = contractorSummaries(data.contractors.map((c) => c.id), data.lots.map(asLot), [], today);
  const byId = Map.groupBy(data.lots, (l) => l.contractor_id);
  const list = data.contractors
    .filter((c) => sums.get(c.id)!.openLots > 0)
    .map((c) => {
      const open = openLots(byId.get(c.id) ?? [], today);
      return { c, s: sums.get(c.id)!, open, late: open.filter((l) => l.state.late), worst: open[0]!.state.daysLate };
    })
    .sort((a, b) => b.worst - a.worst || b.s.piecesHeld - a.s.piecesHeld || a.c.name.localeCompare(b.c.name, "pt-BR"));
  const lateLots = list.reduce((n, x) => n + x.s.lateLots, 0);
  const claim = list.some((x) => x.late.some((l) => l.claimQty > 0));
  const line = ({ c, s, open, late, worst }: (typeof list)[number]) => {
    const told = late.filter((l) => l.claimQty === 0).length;
    const toCheck = open.filter((l) => l.declared).length;
    const qty = (pick: (l: OpenLot) => number) => late.reduce((n, l) => n + pick(l), 0);
    const held = qty((l) => l.state.pendingQty);
    const claimable = qty((l) => l.claimQty);
    return [
      `- ${oneLine(c.name)}: ${pieces(s.piecesHeld)} em ${lots(s.openLots)}`,
      late.length > 0 ? `${plural(late.length, "atrasada", "atrasadas")}, com ${pieces(held)}, até ${days(worst)}` : "nenhuma atrasada",
      toCheck > 0 && `retorno informado por ela e ainda sem conferência em ${lots(toCheck)}`,
      claimable < held && `pelo que ela informou, só dá para cobrar ${pieces(claimable)} das atrasadas${told > 0 ? ` (${told === 1 ? "1 atrasada não teria" : `${told} atrasadas não teriam`} mais peças com ela)` : ""}`,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const rest = list.length - SHOW;
  return [
    `Remessas com as facções de ${oneLine(org)}, em ${formatDay(today)}, pelo que a confecção conferiu.`,
    list.length === 0
      ? "Nenhuma facção tem peças agora."
      : [
          `Facções com peças agora: ${list.length}. ${lateLots > 0 ? `Remessas atrasadas: ${lateLots}.` : "Nenhuma remessa atrasada."}`,
          ...list.slice(0, SHOW).map(line),
          rest > 0 && `- e mais ${plural(rest, "facção", "facções")}, que não couberam nesta resposta. Veja na tela.`,
        ]
          .filter(Boolean)
          .join("\n"),
    claim && "Antes de escrever uma cobrança, consulte de novo com o nome da facção: aí vêm as remessas, as peças e os prazos dela.",
    "Remessa sem data combinada não conta como atraso.",
    closing(claim),
    `Abrir: ${link}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function lotsText(org: string, data: AiContractorLots, asked: string | undefined, link: string, today: string): string {
  return asked?.trim() ? oneContractor(org, findContractor(data.contractors, asked), data, link, today) : everyContractor(org, data, link, today);
}
