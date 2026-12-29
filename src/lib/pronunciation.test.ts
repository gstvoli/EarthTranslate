import { describe, expect, it } from "vitest";
import {
  formatPronunciation,
  getPronunciationTarget,
  isShortPronunciationText,
  normalizePronunciationPreference,
  pronunciationLanguages,
  resolvePronunciationLanguage,
} from "./pronunciation";

describe("pronúncia escrita", () => {
  it("aceita palavras e frases de até três palavras", () => {
    expect(isShortPronunciationText("thought", "en")).toBe(true);
    expect(isShortPronunciationText("hello, my friend!", "en")).toBe(true);
    expect(isShortPronunciationText("this is four words", "en")).toBe(false);
    expect(isShortPronunciationText("...", "en")).toBe(false);
    expect(isShortPronunciationText("x".repeat(121), "en")).toBe(false);
  });

  it("usa grafia aproximada, sem barras ou símbolos IPA", () => {
    expect(formatPronunciation("/sˈɛɾəl ðə ɹˈʌbəl/", "en", "pt")).toBe("SÉ-ral da RÂ-bal");
    expect(formatPronunciation("θˈɔːt", "en", "pt")).toBe("TÓT");
    expect(formatPronunciation("θˈɔːt", "en", "en")).toBe("THAWT");
    expect(formatPronunciation("həlˈoʊ", "en", "pt")).toBe("ra-LÔU");
    expect(formatPronunciation("həlˈoʊ", "en", "en")).toBe("huh-LOH");
    expect(formatPronunciation("", "en", "pt")).toBe("");
    expect(formatPronunciation("☃", "en", "pt")).toBe("");
  });

  it("adapta a leitura japonesa para o idioma do usuário", () => {
    expect(isShortPronunciationText("こんにちは", "ja")).toBe(true);
    expect(formatPronunciation("コンニチワ", "ja", "pt")).toBe("kôn-ni-tchi-ua");
    expect(formatPronunciation("ニホンゴ", "ja", "pt")).toBe("ni-rôn-gô");
    expect(formatPronunciation("ニホンゴ", "ja", "en")).toBe("nee-hohn-goh");
    expect(formatPronunciation("ニホンゴ", "ja", "ja")).toBe("ニホンゴ");
    expect(formatPronunciation("θˈɔːt", "en", "ja")).toBe("ソート");
  });

  it("seleciona o idioma/região do Windows ou a preferência explícita", () => {
    expect(resolvePronunciationLanguage("system", "pt-BR")).toBe("pt");
    expect(resolvePronunciationLanguage("system", "de-DE")).toBe("de");
    expect(resolvePronunciationLanguage("en", "pt-BR")).toBe("en");
    expect(resolvePronunciationLanguage("system", "zh-CN")).toBe("en");
    expect(normalizePronunciationPreference(undefined)).toBe("system");
    expect(normalizePronunciationPreference("invalid")).toBe("system");
    expect(normalizePronunciationPreference("PT_br")).toBe("pt");
  });

  it("seleciona textos curtos com idioma conhecido, no original ou na tradução", () => {
    expect(getPronunciationTarget(" thought ", "en")).toEqual({ text: "thought", language: "en" });
    expect(getPronunciationTarget("thought")).toBeNull();
    expect(getPronunciationTarget("thought", "en-US"))
      .toEqual({ text: "thought", language: "en" });
    expect(getPronunciationTarget("this is four words", "en")).toBeNull();
    expect(getPronunciationTarget("hello", "xx")).toBeNull();
  });

  it("mostra a pronúncia aproximada do hebraico nos perfis atuais", () => {
    expect(getPronunciationTarget("שָׁלוֹם עוֹלָם", "iw-IL"))
      .toEqual({ text: "שָׁלוֹם עוֹלָם", language: "he" });
    expect(formatPronunciation("ʃˈalom ʔˈolam", "he", "pt")).toBe("XA-lôm Ô-lam");
    for (const { value: reading } of pronunciationLanguages) {
      const result = formatPronunciation("χˈeveʁ", "he", reading);
      expect(result).not.toBe("");
      expect(result).not.toMatch(/[χˈʁ]/u);
    }
  });

  it("ignora hebraico rotulado como português e texto latino rotulado como hebraico", () => {
    expect(getPronunciationTarget("שָׁנָה טוֹבָה!", "pt-BR")).toBeNull();
    expect(getPronunciationTarget("Feliz ano novo", "he")).toBeNull();
    expect(getPronunciationTarget("שלום EarthTranslate", "he"))
      .toEqual({ text: "שלום EarthTranslate", language: "he" });
  });

  it("oferece leituras sem IPA nos sete perfis de idioma", () => {
    for (const { value: language } of pronunciationLanguages) {
      const result = formatPronunciation("həlˈoʊ wˈɜːld", "en", language);
      expect(result).not.toBe("");
      expect(result).not.toMatch(/[əɜɪʊʌθðˈː/]/u);
    }
  });

  it("converte fonemas reais do eSpeak, inclusive Unicode decomposto", () => {
    const samples = [
      ["pt", "olˈa mˈũndʊ"],
      ["es", "aðjˈos"],
      ["fr", "bɔ̃ʒˈuʁ"],
      ["de", "ɪç lˈiːbə dˈɪç"],
      ["it", "ɡɾˈatsje"],
    ];
    for (const [source, ipa] of samples) {
      for (const { value: reading } of pronunciationLanguages) {
        const result = formatPronunciation(ipa, source, reading);
        expect(result, `${source} → ${reading}`).not.toBe("");
        expect(result).not.toMatch(/[əɜɪʊʌθðˈːɡɾʒʁ/]/u);
      }
    }
    expect(formatPronunciation("θˈɔːt ☃", "en", "pt")).toBe("");
    expect(formatPronunciation("ˈbʌtn̩", "en", "pt")).not.toBe("");
  });
});
