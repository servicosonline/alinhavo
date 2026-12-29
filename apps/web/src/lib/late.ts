/**
 * O que passou do prazo, numa regra só para as telas e para o conector de IA (Fase 20.1). Puro. Quem chama
 * escreve o texto. Coleção arquivada e produto descartado na banca ficam de fora.
 */
import { activeProducts, daysLate, milestoneState, productDueState } from "./collection";
import { isOrderLate, laundryDaysLate, orderDaysLate, type ProductionStage } from "./production";
import type { ProductStatus, SketchBoardDecision } from "./supabase/database.types";

export type InCollection = { collections: { name: string; archived_at: string | null } | null };
export type OrderDates = { stage: ProductionStage; due_on: string | null; laundry_due_on: string | null };
export type ProductDates = InCollection & { status: ProductStatus; due_on: string | null; sketch_board_decision: SketchBoardDecision };
export type MilestoneDates = InCollection & { due_on: string; done_at: string | null };

const inOpenCollection = (x: InCollection) => !x.collections?.archived_at;

/** As OPs atrasadas na entrega ou na volta da lavanderia, a mais atrasada primeiro. */
export function lateOrders<T extends OrderDates>(orders: readonly T[], today: string): { row: T; daysLate: number; laundryDaysLate: number }[] {
  return orders
    .map((row) => ({
      row,
      daysLate: orderDaysLate({ stage: row.stage, dueOn: row.due_on }, today),
      laundryDaysLate: laundryDaysLate({ stage: row.stage, laundryDueOn: row.laundry_due_on }, today),
    }))
    .filter(isOrderLate)
    .sort((a, b) => Math.max(b.daysLate, b.laundryDaysLate) - Math.max(a.daysLate, a.laundryDaysLate));
}

/** Os produtos com o prazo vencido, na ordem em que vieram. */
export function lateProducts<T extends ProductDates>(products: readonly T[], today: string): { row: T; daysLate: number }[] {
  return activeProducts(products)
    .filter((p) => inOpenCollection(p) && productDueState(p.due_on, p.status, today) === "atrasada")
    .map((row) => ({ row, daysLate: daysLate(row.due_on!, null, today) }));
}

/** As etapas do cronograma com o prazo vencido, na ordem em que vieram. */
export function lateMilestones<T extends MilestoneDates>(milestones: readonly T[], today: string): { row: T; daysLate: number }[] {
  return milestones
    .filter((m) => inOpenCollection(m) && milestoneState(m.due_on, m.done_at, today) === "atrasada")
    .map((row) => ({ row, daysLate: daysLate(row.due_on, row.done_at, today) }));
}
