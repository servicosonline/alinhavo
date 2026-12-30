import { describe, expect, it, vi } from "vitest";
import { blankDraft, blankItem, fittingFormData, type FittingPatternBlock } from "./fitting-draft";
import { registerFittingWith } from "./fitting-register";

const ORG = "00000000-0000-4000-8000-000000000001";
const PRODUCT = "00000000-0000-4000-8000-000000000002";
const ID = "00000000-0000-4000-8000-000000000003";
const PATTERN = "00000000-0000-4000-8000-000000000004";
const photo = (n: number) => `${ORG}/${PRODUCT}/1/foto${n}.webp`;

const block: FittingPatternBlock = { patternId: PATTERN, label: "", currentVersion: 6, baseSize: "M", sizes: ["P", "M"], regions: [], shrunk: [6] };

/** 3 ajustes e 2 fotos, como a tela monta. */
const form = () =>
  fittingFormData(
    {
      ...blankDraft(ID),
      washed: true,
      note: "Provada em pé",
      criteria: { grain: "ok" },
      items: [
        { ...blankItem("a", "f1"), region: "quadril", action: "soltar", cm: "2", x: 0.5, y: 0.25 },
        { ...blankItem("b", "f2"), region: "barra", side: "frente", action: "encurtar", cm: "1,5" },
        { ...blankItem("c"), region: "cintura", action: "apertar", note: "um pouco" },
      ],
    },
    { blocks: [block], paths: new Map([["f1", photo(1)], ["f2", photo(2)]]), sealed: false },
  );

type Answer = { data: unknown; error: { code?: string; message?: string } | null };

function fake(rpcAnswer: Answer, found: Answer = { data: null, error: null }) {
  const rpc = vi.fn(async () => rpcAnswer);
  const remove = vi.fn(async () => ({ error: null }));
  const chain: Record<string, unknown> = {};
  Object.assign(chain, { select: () => chain, eq: () => chain, maybeSingle: async () => found });
  const supabase = { rpc, from: () => chain, storage: { from: () => ({ remove }) } } as never;
  return { supabase, rpc, remove };
}

const saved = { data: { number: 1, photos: [photo(1), photo(2)] }, error: null };

describe("registrar a prova", () => {
  it("manda a prova, as 2 fotos e os 3 ajustes numa chamada só", async () => {
    const f = fake(saved);
    const state = await registerFittingWith(f.supabase, ORG, PRODUCT, form());
    expect(state).toEqual({ ok: "Prova 1 registrada. 3 ajustes foram anotados para o molde.", photos: [photo(1), photo(2)] });
    expect(f.rpc).toHaveBeenCalledTimes(1);
    expect(f.rpc).toHaveBeenCalledWith("register_fitting", {
      p_id: ID,
      p_product_id: PRODUCT,
      p_result: "ajustar",
      p_size: "M",
      p_note: "Provada em pé",
      p_criteria: { grain_note: "ok", hang_note: null, line_note: null, balance_note: null, ease_note: null, donning_note: null },
      p_photos: [photo(1), photo(2)],
      p_pattern_id: PATTERN,
      p_pattern_version: 6,
      p_pilot_washed: true,
      p_checks: [],
      p_items: [
        { region: "quadril", side: "ambos", action: "soltar", mm: 20, photo: photo(1), x: 0.5, y: 0.25 },
        { region: "barra", side: "frente", action: "encurtar", mm: 15, photo: photo(2) },
        { region: "cintura", side: "ambos", action: "apertar", note: "um pouco" },
      ],
    });
    expect(f.remove).not.toHaveBeenCalled();
  });

  it("o banco recusou e a prova não existe: apaga os arquivos", async () => {
    const f = fake({ data: null, error: { code: "22023", message: "A terceira prova é o limite: descarte ou lacre a piloto." } });
    const state = await registerFittingWith(f.supabase, ORG, PRODUCT, form());
    expect(state).toEqual({ error: "A terceira prova é o limite: descarte ou lacre a piloto.", removed: true });
    expect(f.remove).toHaveBeenCalledWith([photo(1), photo(2)]);
  });

  it("a resposta se perdeu mas a prova existe: é sucesso e nada é apagado", async () => {
    const f = fake({ data: null, error: { message: "fetch failed" } }, saved);
    expect((await registerFittingWith(f.supabase, ORG, PRODUCT, form())).ok).toContain("Prova 1 registrada");
    expect(f.remove).not.toHaveBeenCalled();
  });

  it("sem saber se gravou, não apaga", async () => {
    for (const [rpcError, found] of [
      [{ message: "fetch failed" }, { data: null, error: null }],
      [{ code: "22023", message: "x" }, { data: null, error: { message: "caiu" } }],
    ] as const) {
      const f = fake({ data: null, error: rpcError }, found);
      expect((await registerFittingWith(f.supabase, ORG, PRODUCT, form())).removed).toBeUndefined();
      expect(f.remove).not.toHaveBeenCalled();
    }
  });

  it("recusa antes do banco não apaga (num reenvio a prova pode já existir)", async () => {
    const f = fake(saved);
    const fd = form();
    fd.set("result", "talvez");
    expect((await registerFittingWith(f.supabase, ORG, PRODUCT, fd)).error).toContain("Escolha o resultado");
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
  });
});
