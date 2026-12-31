/** O diário na tela já hidratada: o aviso de que as provas acabaram e o formulário da prova seguinte (Fase 21.6). */
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NO_ADJUSTMENTS } from "@/lib/fitting-diary";
import type { FittingResult } from "@/lib/supabase/database.types";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => null }));
vi.mock("@/components/use-hydrated", () => ({ useHydrated: () => true }));

const { FittingsView } = await import("./fittings-view");
type Props = ComponentProps<typeof FittingsView>;

const sealCheck: Props["check"] = { measured: false, out: [], notCompared: [] };

const screen = (results: FittingResult[], sealed = false) => {
  const fittings = results.map((result, i) => ({
    id: `f${i + 1}`,
    org_id: "o",
    product_id: "p",
    number: i + 1,
    fitted_on: "2026-12-30",
    fitted_by: null,
    size: "M",
    result,
    photos: [],
    photoUrls: [],
    created_at: "2026-12-30T12:00:00Z",
    updated_at: "2026-12-30T12:00:00Z",
  })) as unknown as Props["fittings"];
  const html = renderToStaticMarkup(
    <FittingsView
      orgId="o"
      productId="p"
      userId="u"
      sealedAt={sealed ? "2026-12-30T12:00:00Z" : null}
      fittings={fittings}
      seals={[]}
      names={{}}
      blocks={[]}
      adjustments={NO_ADJUSTMENTS}
      canEdit
      patternChangedAfterSeal={false}
      check={sealCheck}
      outcome={{ hasPattern: true, missing: null, gradeMissing: false }}
      overrides={[]}
    />,
  );
  return { warned: html.includes("data-fittings-limit"), next: /Registrar (\d)ª prova/.exec(html)?.[1] ?? null };
};

describe("depois da 3ª prova", () => {
  it("avisa só quando a última ainda pediu ajustes e a piloto não foi lacrada", () => {
    expect(screen(["ajustar", "ajustar"])).toEqual({ warned: false, next: "3" });
    expect(screen(["ajustar", "ajustar", "ajustar"])).toEqual({ warned: true, next: null });
    expect(screen(["ajustar", "ajustar", "aprovada"])).toEqual({ warned: false, next: null });
    expect(screen(["ajustar", "ajustar", "aprovada"], true)).toEqual({ warned: false, next: null });
  });
});
