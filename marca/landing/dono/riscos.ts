/** Os riscos das roupas de exemplo, calculados pelo motor de encaixe do app (não são desenhados à mão). */
import fs from "node:fs";
import { nestSearch } from "@alinhavo/nesting";
import { exampleDocument, type ExampleId } from "@/lib/examples";
import { layoutFromRun, type MarkerInput } from "@/lib/encaixe/marker";
import { nestSetup } from "@/lib/encaixe/setup";

const [, , id, largura] = process.argv as string[];
const doc = exampleDocument(id as ExampleId);
const input = { demand: { P: 1, M: 2, G: 1 }, widthMm: Number(largura), gapMm: 2, oneWay: false, rotationMode: "two_way" } as MarkerInput;
const { pieces, links, options } = nestSetup(doc, null, input);
const r = layoutFromRun(pieces, nestSearch(pieces, { ...options, iterations: 400, timeLimitMs: 40_000 }), input, links);
if ("error" in r) throw new Error(r.error);
fs.writeFileSync(`risco-${id}.json`, JSON.stringify({ doc, layout: r.layout }));
console.log(id, `${(r.layout.lengthMm / 1000).toFixed(2)} m`, `${(r.layout.efficiency * 100).toFixed(1)}%`);
