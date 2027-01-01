/** Sem internet, prazo, cronograma e estágio sugerido avisam no próprio formulário, em vez de derrubar a página. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NO_CONNECTION } from "@/lib/form-connection";
import type { FormState } from "@/components/ui";

type Action = (prev: FormState, data: FormData) => Promise<FormState>;
const wired = vi.hoisted(() => ({ actions: [] as unknown[] }));

vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useActionState: (action: unknown) => {
    wired.actions.push(action);
    return [undefined, () => {}, false];
  },
}));
vi.mock("./actions", async () => {
  const offline = async () => {
    throw new TypeError("Failed to fetch");
  };
  const names = ["acceptSuggestedStatus", "changeProductStatus", "createCollection", "createMilestone", "createProduct", "deleteMilestone", "linkProductPattern", "setProductDue", "setProductSketchBoard", "toggleMilestone", "updateCollection"];
  return Object.fromEntries(names.map((n) => [n, offline]));
});

const { ProductDueForm, SuggestedStatusForm, MilestoneToggleForm, DeleteMilestoneForm } = await import("./product-forms");
const { CreateMilestoneForm } = await import("./forms");

describe("formulários sem resposta do servidor", () => {
  it.each<[string, ReactElement]>([
    ["prazo", <ProductDueForm key="a" orgId="o" productId="p" back="/b" dueOn={null} />],
    ["estágio sugerido", <SuggestedStatusForm key="b" orgId="o" productId="p" back="/b" status="prova" message="m" button="ok" pendingText="…" />],
    ["concluir etapa", <MilestoneToggleForm key="c" orgId="o" back="/b" milestoneId="m" title="Piloto" done={false} />],
    ["apagar etapa", <DeleteMilestoneForm key="d" orgId="o" back="/b" milestoneId="m" />],
    ["nova etapa", <CreateMilestoneForm key="e" orgId="o" collectionId="c" team={[]} />],
  ])("%s", async (_name, element) => {
    wired.actions.length = 0;
    renderToStaticMarkup(element);
    expect(wired.actions).toHaveLength(1);
    expect(await (wired.actions[0] as Action)(undefined, new FormData())).toEqual({ error: NO_CONNECTION });
  });
});
