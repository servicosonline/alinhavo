import { describe, expect, it } from "vitest";
import { bodyPanelTitle } from "./body-kind";

describe("bodyPanelTitle", () => {
  it("chama o corpo pelo que está escolhido", () => {
    expect(bodyPanelTitle("manequim")).toBe("Manequim");
    expect(bodyPanelTitle("makehuman")).toBe("Corpo realista");
  });
});
