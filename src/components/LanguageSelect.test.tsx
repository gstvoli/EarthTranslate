import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { languageOptions } from "../lib/languages";
import { LanguageSelect } from "./LanguageSelect";

describe("seletor compartilhado de idiomas", () => {
  it("permite detectar idioma na entrada e mantém o nome acessível", () => {
    const markup = renderToStaticMarkup(
      <LanguageSelect label="Idioma de entrada" value="auto" onChange={() => {}} allowDetection />,
    );
    expect(markup).toContain('aria-label="Idioma de entrada"');
    expect(markup).toContain('<option value="auto" selected="">Detectar idioma</option>');
  });

  it("mantém todos os idiomas na ordem do catálogo e não oferece detecção na saída", () => {
    const markup = renderToStaticMarkup(
      <LanguageSelect value="he" onChange={() => {}} />,
    );
    const options = [...markup.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]);
    expect(options).toEqual(languageOptions.map(({ value }) => value));
    expect(markup).toContain('<option value="he" selected="">Hebraico</option>');
  });
});
