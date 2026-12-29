import { baseLanguageCode, hasMismatchedHebrewScript } from "./languages";
import { respellIpa, respellKana } from "./respelling";

export const pronunciationLanguages = [
  { value: "pt", label: "Português" },
  { value: "en", label: "Inglês" },
  { value: "es", label: "Espanhol" },
  { value: "fr", label: "Francês" },
  { value: "de", label: "Alemão" },
  { value: "it", label: "Italiano" },
  { value: "ja", label: "Japonês (katakana)" },
] as const;
export type PronunciationLanguage = (typeof pronunciationLanguages)[number]["value"];
export type PronunciationPreference = "system" | PronunciationLanguage;
export type PronunciationTarget = { text: string; language: PronunciationLanguage | "he" };

function supportedReadingLanguage(value: string): PronunciationLanguage | undefined {
  const base = baseLanguageCode(value);
  return pronunciationLanguages.find((language) => language.value === base)?.value;
}

export function normalizePronunciationPreference(value: unknown): PronunciationPreference {
  return typeof value === "string" ? supportedReadingLanguage(value) ?? "system" : "system";
}

export function resolvePronunciationLanguage(
  preference: PronunciationPreference, systemLocale: string,
): PronunciationLanguage {
  return preference === "system" ? supportedReadingLanguage(systemLocale) ?? "en" : preference;
}

type Segment = { isWordLike?: boolean };
type SegmenterConstructor = new (
  locales: string,
  options: { granularity: "word" },
) => { segment(input: string): Iterable<Segment> };

/** Evita gerar leitura para textos longos; palavras japonesas usam segmentação quando disponível. */
export function isShortPronunciationText(text: string, language: string): boolean {
  const value = text.trim();
  if (!value || [...value].length > 120) return false;
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterConstructor }).Segmenter;
  if (Segmenter) {
    const locale = language === "he" ? "he" : supportedReadingLanguage(language) ?? "en";
    const segments = new Segmenter(locale, { granularity: "word" }).segment(value);
    let count = 0;
    for (const segment of segments) {
      if (segment.isWordLike && ++count > 3) return false;
    }
    return count > 0;
  }
  const words = value.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’\-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu) ?? [];
  // Sem segmentador japonês, aplicar limite conservador de tamanho.
  if (language === "ja" && [...value].length > 18) return false;
  return words.length > 0 && words.length <= 3;
}

export function getPronunciationTarget(text: string, language?: string): PronunciationTarget | null {
  const content = text.trim();
  const base = baseLanguageCode(language);
  const supported = base === "he" ? base : supportedReadingLanguage(base ?? "");
  if (!supported || hasMismatchedHebrewScript(content, supported) || !isShortPronunciationText(content, supported)) return null;
  return { text: content, language: supported };
}

export function formatPronunciation(
  value: string, sourceLanguage: string, readingLanguage: PronunciationLanguage,
): string {
  const result = value.trim();
  if (!result) return "";
  if (sourceLanguage === "ja") return respellKana(result, readingLanguage);
  // Aproximar o χ pelo som de x e omitir a oclusão glotal no hebraico.
  const ipa = sourceLanguage === "he" ? result.replace(/χ/g, "x").replace(/ʦ/g, "ts").replace(/ʔ/g, "") : result;
  return respellIpa(ipa, readingLanguage);
}
