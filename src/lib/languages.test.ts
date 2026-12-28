import { describe, expect, it } from "vitest";
import { baseLanguageCode, languageOptions, normalizeLanguagePair, selectTranslationLanguage } from "./languages";

describe("seleção dos idiomas de tradução", () => {
  it("avança a saída quando a entrada escolhida é igual à saída", () => {
    expect(selectTranslationLanguage({ sourceLanguage: "en", targetLanguage: "pt" }, "source", "pt"))
      .toEqual({ sourceLanguage: "pt", targetLanguage: "en" });
    expect(selectTranslationLanguage({ sourceLanguage: "pt", targetLanguage: "fr" }, "source", "fr"))
      .toEqual({ sourceLanguage: "fr", targetLanguage: "de" });
  });

  it("recua a entrada quando a saída escolhida é igual à entrada", () => {
    expect(selectTranslationLanguage({ sourceLanguage: "fr", targetLanguage: "pt" }, "target", "fr"))
      .toEqual({ sourceLanguage: "es", targetLanguage: "fr" });
    expect(selectTranslationLanguage({ sourceLanguage: "en", targetLanguage: "fr" }, "target", "en"))
      .toEqual({ sourceLanguage: "pt", targetLanguage: "en" });
  });

  it("respeita os extremos e inclui Detectar idioma apenas na entrada", () => {
    expect(selectTranslationLanguage({ sourceLanguage: "en", targetLanguage: "he" }, "source", "he"))
      .toEqual({ sourceLanguage: "he", targetLanguage: "pt" });
    expect(selectTranslationLanguage({ sourceLanguage: "pt", targetLanguage: "en" }, "target", "pt"))
      .toEqual({ sourceLanguage: "auto", targetLanguage: "pt" });
    expect(selectTranslationLanguage({ sourceLanguage: "ja", targetLanguage: "ja" }, "source", "ja"))
      .toEqual({ sourceLanguage: "ja", targetLanguage: "he" });
    expect(selectTranslationLanguage({ sourceLanguage: "he", targetLanguage: "pt" }, "target", "he"))
      .toEqual({ sourceLanguage: "ja", targetLanguage: "he" });
  });

  it("preserva o outro campo quando não há colisão e mantém a detecção automática", () => {
    const pair = { sourceLanguage: "en", targetLanguage: "pt" };
    expect(selectTranslationLanguage(pair, "source", "fr")).toEqual({ sourceLanguage: "fr", targetLanguage: "pt" });
    expect(selectTranslationLanguage(pair, "target", "es")).toEqual({ sourceLanguage: "en", targetLanguage: "es" });
    expect(selectTranslationLanguage(pair, "source", "auto")).toEqual({ sourceLanguage: "auto", targetLanguage: "pt" });
    expect(selectTranslationLanguage({ sourceLanguage: "auto", targetLanguage: "pt" }, "target", "en"))
      .toEqual({ sourceLanguage: "auto", targetLanguage: "en" });
    expect(pair).toEqual({ sourceLanguage: "en", targetLanguage: "pt" });
  });

  it("ignora seleções indisponíveis e corrige pares antigos", () => {
    const pair = { sourceLanguage: "en", targetLanguage: "pt" };
    expect(selectTranslationLanguage(pair, "source", "xx")).toEqual(pair);
    expect(selectTranslationLanguage(pair, "target", "auto")).toEqual(pair);
    expect(normalizeLanguagePair({ sourceLanguage: "pt", targetLanguage: "pt" }))
      .toEqual({ sourceLanguage: "pt", targetLanguage: "en" });
    expect(normalizeLanguagePair({ sourceLanguage: "xx", targetLanguage: "xx" }))
      .toEqual({ sourceLanguage: "auto", targetLanguage: "pt" });
  });

  it("mantém idiomas diferentes e preserva o campo selecionado em todas as combinações", () => {
    const targets = languageOptions.map((language) => language.value);
    const sources = ["auto", ...targets];
    for (const sourceLanguage of sources) {
      for (const targetLanguage of targets) {
        for (const field of ["source", "target"] as const) {
          for (const value of field === "source" ? sources : targets) {
            const result = selectTranslationLanguage({ sourceLanguage, targetLanguage }, field, value);
            expect(result.sourceLanguage).not.toBe(result.targetLanguage);
            expect(result[field === "source" ? "sourceLanguage" : "targetLanguage"]).toBe(value);
          }
        }
      }
    }
  });
});

describe("código do idioma detectado", () => {
  it("normaliza variantes do hebraico, inclusive o código legado iw", () => {
    for (const code of ["he", "he-IL", "iw", "IW_il"]) {
      expect(baseLanguageCode(code)).toBe("he");
    }
    expect(baseLanguageCode("pt-BR")).toBe("pt");
    expect(baseLanguageCode(undefined)).toBeUndefined();
  });
});
