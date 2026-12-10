import { describe, expect, it } from "vitest";
import { formatPronunciation, isShortPronunciationText } from "./pronunciation";

describe("pronúncia escrita", () => {
  it("aceita palavras e frases de até três palavras", () => {
    expect(isShortPronunciationText("thought", "en")).toBe(true);
    expect(isShortPronunciationText("hello, my friend!", "en")).toBe(true);
    expect(isShortPronunciationText("this is four words", "en")).toBe(false);
    expect(isShortPronunciationText("...", "en")).toBe(false);
    expect(isShortPronunciationText("x".repeat(121), "en")).toBe(false);
  });

  it("identifica texto japonês e converte a leitura kana em romaji", () => {
    expect(isShortPronunciationText("こんにちは", "ja")).toBe(true);
    expect(formatPronunciation("コンニチワ", "ja")).toBe("konnichiwa");
    expect(formatPronunciation("ニホンゴ", "ja")).toBe("nihongo");
    expect(formatPronunciation("θˈɔːt", "en")).toBe("/θˈɔːt/");
  });
});
