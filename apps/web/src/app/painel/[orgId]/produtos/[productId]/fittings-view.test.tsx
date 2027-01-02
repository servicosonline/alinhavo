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
const { TechPackAccess } = await import("./tech-pack-parts");
const { TECH_PACK_NEEDS_VALUES } = await import("@/lib/member-access");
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

describe("piloto lacrada sem a ficha", () => {
  const lacre = { id: "s1", org_id: "o", product_id: "p", revision: 1, action: "lacre", reason: null, tech_pack_id: null, pattern_version: 1, created_by: null, created_at: "2026-12-30T12:00:00Z" };
  const html = (canSeeValues: boolean, canEdit = true) =>
    renderToStaticMarkup(
      <TechPackAccess canSeeValues={canSeeValues}>
        <FittingsView
          orgId="o"
          productId="p"
          userId="u"
          sealedAt="2026-12-30T12:00:00Z"
          fittings={[]}
          seals={[lacre] as unknown as Props["seals"]}
          names={{}}
          blocks={[]}
          adjustments={NO_ADJUSTMENTS}
          canEdit={canEdit}
          patternChangedAfterSeal={false}
          check={sealCheck}
          outcome={{ hasPattern: true, missing: null, gradeMissing: false }}
          overrides={[]}
        />
      </TechPackAccess>,
    );
  const times = (text: string, part: string) => text.split(part).length - 1;
  const escaped = TECH_PACK_NEEDS_VALUES.replaceAll('"', "&quot;");

  it("sem o acesso, o motivo sai uma vez só, sem botão nem convite a gerar", () => {
    const out = html(false);
    expect(times(out, "a ficha não saiu")).toBe(1);
    expect(times(out, escaped)).toBe(1);
    expect(out).not.toContain("Gere de novo");
    expect(out).not.toContain("Gerar ficha técnica");
  });

  it("com o acesso, um aviso e o botão", () => {
    const out = html(true);
    expect(times(out, "a ficha não saiu")).toBe(1);
    expect(times(out, "Gere de novo")).toBe(1);
    expect(out).toContain("Gerar ficha técnica");
    expect(out).not.toContain(escaped);
  });

  it("quem não edita vê o aviso sem ser chamado a gerar", () => {
    const out = html(true, false);
    expect(times(out, "a ficha não saiu")).toBe(1);
    expect(out).not.toContain("Gere de novo");
    expect(out).not.toContain("Gerar ficha técnica");
  });
});
