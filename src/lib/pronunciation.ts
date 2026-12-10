import { toRomaji } from "wanakana";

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
    const segments = new Segmenter(language, { granularity: "word" }).segment(value);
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

export function formatPronunciation(value: string, language: string): string {
  const result = value.trim();
  if (!result) return "";
  return language === "ja" ? toRomaji(result) : `/${result}/`;
}
