/**
 * Roda o benchmark da Prova e grava um JSON por caso em `bench/resultados/`;
 * no fim, junta todos os que existem em `bench/tabela.md`.
 *
 *   npm run bench -w @alinhavo/cloth
 *
 * Filtros por variável de ambiente (vírgulas): BENCH_CASOS (calca, saia,
 * disco), BENCH_MALHAS (mm), BENCH_ITERACOES, BENCH_SOLVERS, BENCH_SEGUNDOS
 * (padrão 6) e BENCH_LIMITE (s de parede por caso, padrão 900: passou, para e
 * estima pelo ms por quadro). Rodar vários processos com filtros diferentes ao
 * mesmo tempo é seguro (um arquivo por caso), mas o tempo por quadro sobe se
 * os núcleos forem disputados. Fora do `npm test` (o nome não termina em .test.ts).
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { it } from "vitest";
import { SOLVER_IDS, type SolverId } from "../solver";
import { runDisc, runGarment, type DiscResult, type GarmentId, type GarmentResult } from "./cases";

const dir = new URL("../../bench/", import.meta.url);
const out = new URL("resultados/", dir);

const list = (name: string, fallback: string) => (process.env[name] ?? fallback).split(",").map((s) => s.trim()).filter(Boolean);

it("mede malha × iterações × resolvedor", () => {
  mkdirSync(out, { recursive: true });
  const casos = list("BENCH_CASOS", "calca,saia,disco");
  const malhas = list("BENCH_MALHAS", "30,20,15,10").map(Number);
  const iteracoes = list("BENCH_ITERACOES", "2,4,8").map(Number);
  const solvers = list("BENCH_SOLVERS", "xpbd") as SolverId[];
  for (const s of solvers) if (!SOLVER_IDS.includes(s)) throw new Error(`Resolvedor desconhecido: ${s}`);
  const seconds = Number(process.env.BENCH_SEGUNDOS ?? 6);
  const budget = Number(process.env.BENCH_LIMITE ?? 900);

  for (const solver of solvers) {
    for (const spacing of malhas) {
      for (const iterations of iteracoes) {
        for (const caso of casos) {
          if (caso === "disco") {
            for (const fabric of ["viscose", "sarja"] as const) {
              const r = runDisc({ fabric, spacing, iterations, solver });
              save(`disco-${fabric}-${spacing}-${iterations}-${solver}`, r);
              console.log(`disco ${fabric} ${spacing} mm × ${iterations} (${solver}): cc ${r.cc.toFixed(2)}, ${r.wallSeconds.toFixed(1)} s`);
            }
            continue;
          }
          const r = runGarment({ garment: caso as GarmentId, spacing, iterations, solver, seconds }, budget);
          save(`${caso}-${spacing}-${iterations}-${solver}`, r);
          console.log(
            `${caso} ${spacing} mm × ${iterations} (${solver}): ${r.vertices} vértices, ${r.msPerFrame.toFixed(0)} ms/quadro, ` +
              `${r.wallSeconds.toFixed(0)} s para ${seconds} s, alto − cintura ${r.topVsWaist.toFixed(0)} mm, esticamento ${r.meanStretchPct.toFixed(2)}% (p98 ${r.p98StretchPct.toFixed(2)}%), ${r.holds ? "segura" : "NÃO segura"}`,
          );
        }
      }
    }
  }
  writeFileSync(new URL("tabela.md", dir), table());
});

function save(id: string, r: GarmentResult | DiscResult) {
  writeFileSync(new URL(`${id}.json`, out), JSON.stringify({ ...r, machine: `${cpus()[0]?.model ?? "?"} (${cpus().length} núcleos)`, at: new Date().toISOString() }, null, 2));
}

const n0 = (v: number) => (Number.isFinite(v) ? v.toFixed(0) : "—");
const n2 = (v: number) => v.toFixed(2).replace(".", ",");

/** Junta todos os resultados gravados numa tabela em markdown. */
function table(): string {
  const all = readdirSync(out)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(new URL(f, out), "utf8")) as (GarmentResult | DiscResult) & { machine: string });
  const garments = all.filter((r): r is GarmentResult & { machine: string } => "garment" in r);
  const discs = all.filter((r): r is DiscResult & { machine: string } => "cc" in r);
  const sort = <T extends { spacing: number; iterations: number; solver: string }>(a: T, b: T) =>
    a.solver.localeCompare(b.solver) || b.spacing - a.spacing || a.iterations - b.iterations;
  const lines = [`# Benchmark da Prova (gerado por \`npm run bench -w @alinhavo/cloth\`)`, "", `Máquina: ${all[0]?.machine ?? "?"}`, ""];
  lines.push("## Roupas (6 s simulados, quadros de 1/60 s, 20 subpassos)", "");
  lines.push("| Roupa | Resolvedor | Malha | Iterações | Vértices | ms/quadro | s para 6 s | Alto − cintura (mm) | Alto − quadril (mm) | Segura | Mexeu no último 0,5 s (mm) | Esticamento médio / p98 (%) | Costura aberta (mm) |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of garments.sort((a, b) => a.garment.localeCompare(b.garment) || sort(a, b))) {
    const est = r.stoppedEarly ? " (estimado)" : "";
    lines.push(
      `| ${r.garment} | ${r.solver} | ${r.spacing} | ${r.iterations} | ${r.vertices} | ${n0(r.msPerFrame)} | ${n0(r.wallSeconds)}${est} | ` +
        `${r.stoppedEarly ? "—" : n0(r.topVsWaist)} | ${r.stoppedEarly ? "—" : n0(r.topVsHip)} | ${r.stoppedEarly ? "não terminou" : r.holds ? "sim" : "**não**"} | ` +
        `${n0(r.lastHalfSecondMm)} | ${r.stoppedEarly ? "—" : `${n2(r.meanStretchPct)} / ${n2(r.p98StretchPct)}`} | ${r.stoppedEarly ? "—" : r.seamGap.toFixed(1)} |`,
    );
  }
  lines.push("", "## Disco de caimento (coeficiente: 1 = armado, 0 = cai reto)", "");
  lines.push("| Tecido | Resolvedor | Malha | Iterações | Coeficiente | Assentou em (s) | Parede (s) |", "|---|---|---|---|---|---|---|");
  for (const r of discs.sort((a, b) => a.fabric.localeCompare(b.fabric) || sort(a, b))) {
    lines.push(`| ${r.fabric} | ${r.solver} | ${r.spacing} | ${r.iterations} | ${n2(r.cc)} | ${r.settled ? n2(r.seconds) : "não assentou"} | ${r.wallSeconds.toFixed(1)} |`);
  }
  return lines.join("\n") + "\n";
}
