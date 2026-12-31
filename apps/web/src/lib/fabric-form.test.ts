import { noAccessText } from "./member-access";
import { describe, expect, it } from "vitest";
import { readFabricForm as read } from "./fabric-form";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};
const FOTO = "data:image/jpeg;base64,/9j/4AAQ";

/** O formulário de quem vê valores; o de quem não vê tem o teste dele no fim. */
const readFabricForm = (f: FormData) => read(f, true);

describe("formulário de tecido", () => {
  it("cadastro simples: só o nome; o resto fica vazio", () => {
    const r = readFabricForm(form({ name: "Sarja 2/1" }));
    expect(r).toEqual({
      fields: {
        name: "Sarja 2/1",
        composition: null,
        width_mm: null,
        weight_gsm: null,
        shrinkage_warp_pct: null,
        shrinkage_weft_pct: null,
        preset: null,
        stretch_pct: null,
        drape: null,
        thickness_mm: null,
        texture: null,
        texture_cm: null,
        rapport_warp_mm: null,
        rapport_weft_mm: null,
        selvage_mm: null,
        tubular: false,
        ruler_overhang_mm: null,
        ruler_drop_warp_mm: null,
        ruler_drop_weft_mm: null,
        ruler_measured_on: null,
        bending_length_mm: null,
      },
    });
  });

  it("edição completa, com vírgula, preset novo e foto", () => {
    const r = readFabricForm(
      form({ name: "Viscose floral", width: "145", weight: "130,5", price: "29,90", preset: "viscose", stretch: "6", drape: "5", thickness: "0,4", texture: FOTO, textureCm: "20" }),
    );
    expect("fields" in r && r.fields).toMatchObject({
      width_mm: 1450,
      weight_gsm: 130.5,
      price_cents: 2990,
      preset: "viscose",
      stretch_pct: 6,
      drape: 5,
      thickness_mm: 0.4,
      texture: FOTO,
      texture_cm: 20,
    });
  });

  it("no Encaixe: rapport com centésimo de mm, ourela e tubo", () => {
    const r = readFabricForm(form({ name: "Malha listrada", rapportWarp: "0,635", rapportWeft: "8", selvage: "1,5", tubular: "sim" }));
    expect("fields" in r && r.fields).toMatchObject({ rapport_warp_mm: 6.35, rapport_weft_mm: 80, selvage_mm: 15, tubular: true });
    const bads: Record<string, string>[] = [{ rapportWarp: "0,1" }, { rapportWeft: "101" }, { rapportWarp: "abc" }];
    for (const bad of bads) expect(readFabricForm(form({ name: "X", ...bad }))).toEqual({ error: expect.stringMatching(/Repetição/) });
    expect(readFabricForm(form({ name: "X", selvage: "11" }))).toEqual({ error: expect.stringMatching(/Ourela/) });
  });

  it("teste da régua: as medidas em cm e o resultado vão juntos; apagar limpa as cinco colunas", () => {
    const medida = { name: "X", rulerOverhang: "15", rulerDropWarp: "9,5", rulerDropWeft: "10,2", rulerMeasuredOn: "2026-12-20", bendingLength: "61.3" };
    const r = readFabricForm(form({ ...medida, drape: "4" }));
    // O caimento de 1 a 5 continua guardado: volta a valer se a medida for apagada.
    expect("fields" in r && r.fields).toMatchObject({ ruler_overhang_mm: 150, ruler_drop_warp_mm: 95, ruler_drop_weft_mm: 102, ruler_measured_on: "2026-12-20", bending_length_mm: 61.3, drape: 4 });
    const apagada = readFabricForm(form({ name: "X", rulerOverhang: "", rulerDropWarp: "", rulerDropWeft: "", rulerMeasuredOn: "2026-12-20", bendingLength: "61.3" }));
    expect("fields" in apagada && apagada.fields).toMatchObject({ ruler_overhang_mm: null, ruler_measured_on: null, bending_length_mm: null });
    const semDia = readFabricForm(form({ ...medida, rulerMeasuredOn: "" }));
    expect("fields" in semDia && semDia.fields.ruler_measured_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const erro = (e: Record<string, string>) => readFabricForm(form({ ...medida, ...e }));
    expect(erro({ bendingLength: "" })).toEqual({ error: expect.stringMatching(/Falta calcular/) });
    expect(erro({ bendingLength: "200" })).toEqual({ error: expect.stringMatching(/Falta calcular/) });
    expect(erro({ rulerDropWeft: "" })).toEqual({ error: expect.stringMatching(/três medidas/) });
    expect(erro({ rulerDropWarp: "16" })).toEqual({ error: expect.stringMatching(/no fio/) });
    expect(erro({ rulerMeasuredOn: "2999-01-01" })).toEqual({ error: expect.stringMatching(/dia da medida/) });
    expect(erro({ rulerMeasuredOn: "2026-02-31" })).toEqual({ error: expect.stringMatching(/dia da medida/) });
  });

  it("foto sem largura usa 10 cm; sem foto, a largura some", () => {
    const a = readFabricForm(form({ name: "X", texture: FOTO }));
    expect("fields" in a && a.fields.texture_cm).toBe(10);
    const b = readFabricForm(form({ name: "X", textureCm: "20" }));
    expect("fields" in b && b.fields.texture_cm).toBeNull();
  });

  it("recusa com a mensagem certa", () => {
    const err = (e: Record<string, string>) => ("error" in readFabricForm(form({ name: "X", ...e })) ? (readFabricForm(form({ name: "X", ...e })) as { error: string }).error : "");
    expect(err({ name: "" })).toMatch(/nome/);
    expect(err({ width: "5" })).toMatch(/Largura/);
    expect(err({ width: "abc" })).toMatch(/Largura/);
    expect(err({ stretch: "0" })).toMatch(/Elasticidade/);
    expect(err({ drape: "2,5" })).toMatch(/Caimento/);
    expect(err({ drape: "6" })).toMatch(/Caimento/);
    expect(err({ thickness: "3" })).toMatch(/Espessura/);
    expect(err({ texture: "https://x/y.jpg" })).toMatch(/foto/);
    expect(err({ texture: FOTO, textureCm: "0" })).toMatch(/foto mostra/);
    // Preset desconhecido não é erro: fica sem preset.
    const r = readFabricForm(form({ name: "X", preset: "lycra" }));
    expect("fields" in r && r.fields.preset).toBeNull();
  });

  it("converte preço por quilo (R$/kg) em preço por metro quando tem largura e gramatura e guarda encolhimento", () => {
    const r = readFabricForm(
      form({ name: "Meia malha 30/1", width: "160", weight: "160", pricePerKg: "50,00", shrinkageWarp: "5", shrinkageWeft: "3,5" }),
    );
    expect("fields" in r && r.fields).toMatchObject({
      width_mm: 1600,
      weight_gsm: 160,
      price_per_kg_cents: 5000,
      price_cents: 1280, // 50,00 * 1,6 m * 0,16 kg/m² = R$ 12,80/m
      shrinkage_warp_pct: 5,
      shrinkage_weft_pct: 3.5,
    });
  });
});

describe("preço só com \"Ver valores\" (Fase 18.5)", () => {
  it("sem os campos, as duas colunas ficam de fora, com ou sem o acesso", () => {
    for (const sees of [true, false]) {
      const r = read(form({ name: "X" }), sees);
      expect("fields" in r && Object.keys(r.fields).filter((k) => k.startsWith("price"))).toEqual([]);
    }
  });

  it("recusa o preço enviado por quem não vê valores, mesmo em branco", () => {
    const enviados: Record<string, string>[] = [{ price: "39,90" }, { pricePerKg: "" }];
    for (const sent of enviados) {
      expect(read(form({ name: "X", ...sent }), false)).toEqual({ error: noAccessText("valores") });
    }
  });

  it("para quem vê, o campo em branco apaga o preço", () => {
    expect(read(form({ name: "X", price: "", pricePerKg: "" }), true)).toMatchObject({ fields: { price_cents: null, price_per_kg_cents: null } });
  });
});
