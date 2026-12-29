import { describe, expect, it } from "vitest";
import {
  baseLanguageCode, getDetectedLanguage, languageOptions, normalizeLanguagePair,
  prepareTranslationSwap, selectTranslationLanguage,
} from "./languages";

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

  it("só usa a detecção do texto atual", () => {
    const detection = { text: "hello", language: "en-US" };
    expect(getDetectedLanguage(" hello ", detection)).toBe("en-US");
    expect(getDetectedLanguage("goodbye", detection)).toBeUndefined();
  });
});

describe("inversão dos idiomas", () => {
  const pair = { sourceLanguage: "pt", targetLanguage: "en" };
  const translated = { text: "Hello", language: "en", sourceText: "Olá", sourceLanguage: "pt" };

  it("troca os idiomas mesmo com os campos vazios", () => {
    expect(prepareTranslationSwap(pair, ""))
      .toEqual({ pair: { sourceLanguage: "en", targetLanguage: "pt" }, text: "" });
  });

  it("troca os dois textos junto com os idiomas e permite inverter de novo", () => {
    expect(prepareTranslationSwap(pair, " Olá ", undefined, translated))
      .toEqual({
        pair: { sourceLanguage: "en", targetLanguage: "pt" },
        text: "Hello",
        translated: { text: " Olá ", language: "pt", sourceText: "Hello", sourceLanguage: "en" },
      });

    const hebrewPair = { sourceLanguage: "he", targetLanguage: "pt" };
    const result = { text: "Feliz ano novo", language: "pt", sourceText: "שנה טובה", sourceLanguage: "he" };
    const swapped = prepareTranslationSwap(hebrewPair, "שנה טובה", undefined, result);
    if (!swapped || swapped === "needs-translation") throw new Error("A tradução atual deveria permitir a inversão");
    expect(swapped).toEqual({
      pair: { sourceLanguage: "pt", targetLanguage: "he" },
      text: "Feliz ano novo",
      translated: { text: "שנה טובה", language: "he", sourceText: "Feliz ano novo", sourceLanguage: "pt" },
    });
    expect(prepareTranslationSwap(swapped.pair, swapped.text, undefined, swapped.translated))
      .toEqual({ pair: hebrewPair, text: "שנה טובה", translated: result });
  });

  it("não muda os idiomas quando falta uma tradução atual para o texto preenchido", () => {
    expect(prepareTranslationSwap(pair, "Até logo", undefined, translated)).toBe("needs-translation");
    expect(prepareTranslationSwap(pair, "Olá")).toBe("needs-translation");
    expect(prepareTranslationSwap(pair, "Olá", undefined, { ...translated, text: " " })).toBe("needs-translation");
    expect(prepareTranslationSwap({ ...pair, targetLanguage: "fr" }, "Olá", undefined, translated)).toBe("needs-translation");
    expect(prepareTranslationSwap({ ...pair, sourceLanguage: "es" }, "Olá", undefined, translated)).toBe("needs-translation");
  });

  it("não inverte uma resposta em hebraico rotulada como português", () => {
    const hebrewPair = { sourceLanguage: "he", targetLanguage: "pt" };
    const unchanged = { text: "שנה טובה", language: "pt", sourceText: "שנה טובה", sourceLanguage: "he" };
    expect(prepareTranslationSwap(hebrewPair, "שנה טובה", undefined, unchanged)).toBe("needs-translation");
  });

  it("aceita detecção automática apenas para um idioma disponível e diferente do destino", () => {
    const automatic = { ...pair, sourceLanguage: "auto" };
    const result = { text: "Hello", language: "en", sourceText: "שלום", sourceLanguage: "auto" };
    expect(prepareTranslationSwap(automatic, "שלום", "iw-IL", result)).toEqual({
      pair: { sourceLanguage: "en", targetLanguage: "he" },
      text: "Hello",
      translated: { text: "שלום", language: "he", sourceText: "Hello", sourceLanguage: "en" },
    });
    for (const detection of [undefined, "ar", "en-US"]) {
      expect(prepareTranslationSwap(automatic, "hello", detection)).toBeNull();
    }
  });
});
