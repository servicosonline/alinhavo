import { createElement, type ComponentProps } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActionForm } from "./action-form";
import { SubmitButton } from "./submit-button";

/** O HTML que o celular lento mostra antes de a página hidratar (Fase 14.4). */
type FormProps = ComponentProps<typeof ActionForm>;
// As props sem `children`, que vão como argumentos (regra do lint).
const formProps: Omit<FormProps, "children"> = { action: () => {}, state: undefined, pending: false };

function serverHtml() {
  return renderToString(
    createElement(
      ActionForm,
      formProps as FormProps,
      createElement("input", { name: "first", defaultValue: "10" }),
      createElement(SubmitButton, {} as ComponentProps<typeof SubmitButton>, "Informar retorno"),
    ),
  );
}

describe("formulário antes de hidratar", () => {
  it("envia por POST, nunca com os campos no endereço", () => {
    expect(serverHtml()).toMatch(/<form[^>]*method="post"/);
  });

  it("o botão espera a página ficar pronta", () => {
    const html = serverHtml();
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).toContain("Carregando…");
    expect(html).not.toContain("Informar retorno");
  });
});
