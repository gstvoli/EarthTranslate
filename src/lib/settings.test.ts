import { describe, expect, it } from "vitest";
import { defaultSettings } from "../types";
import { isTranslationProvider, providerRequiresApiKey } from "./providers";
import { parseSettings } from "./settings";

describe("preferências dos provedores", () => {
  it("descarta endpoints antigos e preserva as outras preferências", () => {
    const restored = parseSettings(JSON.stringify({
      provider: "googlecloud",
      endpoint: "https://example.com/legacy",
      theme: "dracula",
      pronunciationLanguage: "pt",
      closeToTray: false,
    }));
    expect(restored).not.toHaveProperty("endpoint");
    expect(restored).toMatchObject({
      provider: "googlecloud", theme: "dracula", pronunciationLanguage: "pt", closeToTray: false,
    });
  });

  it("carrega preferências antigas ou inválidas com padrões seguros", () => {
    for (const serialized of [null, "null", "[]", "{", '{"provider":"unknown"}']) {
      expect(parseSettings(serialized)).toEqual(defaultSettings);
    }
    expect(parseSettings('{"endpoint":"https://example.com"}')).toEqual(defaultSettings);
  });

  it("sabe quais provedores precisam de chave", () => {
    expect(providerRequiresApiKey("mymemory")).toBe(false);
    expect(providerRequiresApiKey("googlecloud")).toBe(true);
    expect(providerRequiresApiKey("libretranslate")).toBe(true);
    expect(isTranslationProvider("googlecloud")).toBe(true);
    expect(isTranslationProvider("toString")).toBe(false);
    expect(isTranslationProvider("__proto__")).toBe(false);
  });

  it("recupera idiomas salvos iguais sem perder as demais preferências", () => {
    const restored = parseSettings(JSON.stringify({
      sourceLanguage: "pt", targetLanguage: "pt", theme: "nord", pronunciationLanguage: "pt",
    }));
    expect(restored).toMatchObject({
      sourceLanguage: "pt", targetLanguage: "en", theme: "nord", pronunciationLanguage: "pt",
    });
    expect(parseSettings(JSON.stringify(restored))).toEqual(restored);
  });

  it("restaura hebraico como idioma de entrada ou de destino", () => {
    expect(parseSettings('{"sourceLanguage":"he","targetLanguage":"pt"}'))
      .toMatchObject({ sourceLanguage: "he", targetLanguage: "pt" });
    expect(parseSettings('{"sourceLanguage":"auto","targetLanguage":"he"}'))
      .toMatchObject({ sourceLanguage: "auto", targetLanguage: "he" });
  });
});
