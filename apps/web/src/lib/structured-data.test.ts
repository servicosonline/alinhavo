import { describe, expect, it } from "vitest";
import { planById } from "./plans";
import { homeStructuredData } from "./structured-data";

describe("dados estruturados da inicial", () => {
  const data = homeStructuredData("https://exemplo.test");
  const app = data["@graph"].find((n) => n["@type"] === "SoftwareApplication") as { offers: { name: string; price: string }[] };

  it("tira os preços de lib/plans.ts, só dos planos publicados", () => {
    expect(app.offers.map((o) => [o.name, Number(o.price) * 100])).toEqual(
      (["gratis", "modelista", "confeccao"] as const).map((id) => [planById(id).nome, planById(id).precoPorUsuarioCents]),
    );
  });

  it("não inventa avaliação nem nota", () => {
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|"review/i);
  });
});
