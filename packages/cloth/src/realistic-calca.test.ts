import { describe, expect, it } from "vitest";
import { FABRICS } from "./fabrics";
import { dressMannequin, dressRealistic, easeOf, movingRealistic, pressureSummary } from "./realistic-test-run";
import { calca } from "./test-garments";

// Corpo realista (MakeHuman) com a calça de teste: em pé e nos 7 movimentos,
// com os limites de motion-run.test.ts (tecido até 8 mm dentro, costura até 5 mm, calça descendo até 5 cm).
describe("calça no corpo realista", () => {
  it("em pé: assenta, não entra no corpo e as costuras fecham", () => {
    const dressed = dressRealistic(calca(), FABRICS.jeans);
    const { standing } = dressed;
    expect(standing.inside).toBeLessThan(8);
    expect(standing.insideShare).toBeLessThan(0.02);
    expect(standing.gap).toBeLessThan(5);
    // Gancho (Fase 10.5): a costura do gancho, sem franzir, não fica mais curta que o corpo entre onde as
    // pontas dela pararam; então a falta até a cintura é no máximo o quanto a calça desceu, na frente e nas costas.
    const { readings } = easeOf(dressed);
    const gancho = readings.find((r) => r.region === "gancho");
    const cintura = readings.find((r) => r.region === "cintura");
    expect(gancho).toBeDefined();
    expect(gancho!.garment).toBeGreaterThan(600);
    expect(gancho!.garment).toBeLessThan(660);
    expect(gancho!.ease + 2 * (cintura?.below ?? 0)).toBeGreaterThan(-25);
  }, 120_000);

  it("em linho, o mapa de pressão bate com o do manequim (a calça solta não aparece esticada)", () => {
    // docs/13 (15/12/2026): no realista a Prova marcava 25–44% de pressão alta e
    // 53–65% da área perto do limite numa calça de linho solta; no manequim, 3%.
    const linho = FABRICS.linho;
    const real = pressureSummary(dressRealistic(calca(), linho, 300), linho);
    const mannequin = pressureSummary(dressMannequin(calca(), linho, 300), linho);
    expect(real.highStretch).toBeLessThan(Math.max(0.06, mannequin.highStretch * 2));
    expect(real.areaNearLimit).toBeLessThan(Math.max(0.1, mannequin.areaNearLimit * 3));
  }, 120_000);

  it("andando", () => {
    const { worst } = movingRealistic(calca(), FABRICS.jeans, "andar", 2.5);
    expect(worst.frames).toBe(76);
    expect(worst.inside).toBeLessThan(8);
    expect(worst.insideShare).toBeLessThan(0.02);
    expect(worst.gap).toBeLessThan(5);
    expect(worst.drop).toBeLessThan(50);
  }, 240_000);

  it("correndo", () => {
    const { worst } = movingRealistic(calca(), FABRICS.jeans, "correr", 2);
    expect(worst.inside).toBeLessThan(8);
    expect(worst.gap).toBeLessThan(5);
    expect(worst.drop).toBeLessThan(50);
  }, 240_000);

  it("dançando", () => {
    const { worst } = movingRealistic(calca(), FABRICS.jeans, "dancar", 2);
    expect(worst.inside).toBeLessThan(8);
    expect(worst.gap).toBeLessThan(5);
    expect(worst.drop).toBeLessThan(50);
  }, 240_000);

  it("acenando", () => {
    const { worst } = movingRealistic(calca(), FABRICS.jeans, "acenar", 2);
    expect(worst.inside).toBeLessThan(8);
    expect(worst.gap).toBeLessThan(5);
    expect(worst.drop).toBeLessThan(50);
  }, 240_000);

  it("sentando no banco", () => {
    const { worst, run } = movingRealistic(calca(), FABRICS.jeans, "sentar");
    expect(run.seat).not.toBeNull();
    expect(worst.seatedFrames).toBeGreaterThan(20);
    expect(worst.inside).toBeLessThan(8);
    expect(worst.insideShare).toBeLessThan(0.02);
    expect(worst.gap).toBeLessThan(5);
  }, 240_000);

  it("agachando: a calça fica no quadril", () => {
    const { worst } = movingRealistic(calca(), FABRICS.jeans, "agachar");
    expect(worst.inside).toBeLessThan(8);
    expect(worst.gap).toBeLessThan(5);
    expect(worst.drop).toBeLessThan(50);
  }, 240_000);

  it("deitando", () => {
    // Deitado, "descer em relação ao quadril" não tem sentido (o corpo gira); valem o tecido e as costuras.
    const { worst } = movingRealistic(calca(), FABRICS.jeans, "deitar");
    expect(worst.inside).toBeLessThan(8);
    expect(worst.gap).toBeLessThan(5);
  }, 240_000);
});
