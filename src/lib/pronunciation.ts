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
export type SourceDetection = { text: string; language: string };

function supportedLanguage(value: string): PronunciationLanguage | undefined {
  const base = value.toLowerCase().split(/[-_]/)[0];
  return pronunciationLanguages.find((language) => language.value === base)?.value;
}

export function normalizePronunciationPreference(value: unknown): PronunciationPreference {
  return typeof value === "string" ? supportedLanguage(value) ?? "system" : "system";
}

export function resolvePronunciationLanguage(
  preference: PronunciationPreference, systemLocale: string,
): PronunciationLanguage {
  return preference === "system" ? supportedLanguage(systemLocale) ?? "en" : preference;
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
    const segments = new Segmenter(supportedLanguage(language) ?? "en", { granularity: "word" }).segment(value);
    let count = 0;
    for (const segment of segments) {
      if (segment.isWordLike && ++count > 3) return false;
    }
    return count > 0;
  }
  const words = value.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? [];
  // Sem segmentador japonês, aplicar limite conservador de tamanho.
  if (language === "ja" && [...value].length > 18) return false;
  return words.length > 0 && words.length <= 3;
}

export function getSourcePronunciationTarget(
  text: string, sourceLanguage: string, detectedSource?: SourceDetection,
): { text: string; language: PronunciationLanguage } | null {
  const content = text.trim();
  const source = sourceLanguage === "auto"
    ? detectedSource?.text === content ? detectedSource.language : ""
    : sourceLanguage;
  const language = supportedLanguage(source);
  return language && isShortPronunciationText(content, language) ? { text: content, language } : null;
}

export function formatPronunciation(
  value: string, sourceLanguage: string, readingLanguage: PronunciationLanguage,
): string {
  const result = value.trim();
  if (!result) return "";
  return sourceLanguage === "ja" ? respellKana(result, readingLanguage) : respellIpa(result, readingLanguage);
}
