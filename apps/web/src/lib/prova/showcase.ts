import type { BodyKind } from "@alinhavo/cloth";
import { EXAMPLES, isExampleId, type ExampleId } from "../examples";
import { isFabricPreset } from "./fabric-options";
import type { FabricId } from "./protocol";

/**
 * A Prova de demonstração já montada pelo endereço: `?peca=vestido&corpo=realista&tecido=viscose`. Só valores das
 * listas fechadas do app; sem uma peça válida, a página abre como sempre (o molde do editor ou a saia).
 */
export type Showcase = { piece: ExampleId; name: string } & ProvaStart;

/** Com que corpo e tecido a Prova começa (a pessoa troca depois, nos controles). */
export type ProvaStart = { bodyKind?: BodyKind; fabric?: FabricId };

const BODIES: Record<string, BodyKind> = { realista: "makehuman", manequim: "manequim" };

type Params = Record<string, string | string[] | undefined>;

export function readShowcase(params: Params): Showcase | null {
  const { peca, corpo, tecido } = params;
  if (!isExampleId(peca)) return null;
  return {
    piece: peca,
    name: EXAMPLES.find((e) => e.id === peca)!.name,
    ...(typeof corpo === "string" && Object.hasOwn(BODIES, corpo) ? { bodyKind: BODIES[corpo] } : {}),
    ...(isFabricPreset(tecido) ? { fabric: tecido } : {}),
  };
}
