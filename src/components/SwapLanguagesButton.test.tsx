import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SwapLanguagesButton } from "./SwapLanguagesButton";

describe("botão de inverter idiomas", () => {
  it("tem nome acessível e usa um ícone decorativo com a cor do tema", () => {
    const markup = renderToStaticMarkup(
      <SwapLanguagesButton disabled={false} title="Inverter idiomas" onClick={() => {}} />,
    );
    expect(markup).toContain('type="button"');
    expect(markup).toContain('aria-label="Inverter idiomas"');
    expect(markup).toMatch(/<svg [^>]*fill="currentColor" aria-hidden="true"/);
    expect(markup).not.toContain("disabled");
  });

  it("explica quando a inversão não está disponível", () => {
    const markup = renderToStaticMarkup(
      <SwapLanguagesButton disabled title="Selecione um idioma de entrada" onClick={() => {}} />,
    );
    expect(markup).toContain('disabled=""');
    expect(markup).toContain('title="Selecione um idioma de entrada"');
  });
});
