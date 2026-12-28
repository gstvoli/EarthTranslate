export const languageOptions = [
  { value: "pt", label: "Português" },
  { value: "en", label: "Inglês" },
  { value: "es", label: "Espanhol" },
  { value: "fr", label: "Francês" },
  { value: "de", label: "Alemão" },
  { value: "it", label: "Italiano" },
  { value: "ja", label: "Japonês" },
  { value: "he", label: "Hebraico" },
] as const;

export function baseLanguageCode(language?: string): string | undefined {
  const code = language?.toLowerCase().split(/[-_]/)[0];
  return code === "iw" ? "he" : code;
}

export type LanguagePair = { sourceLanguage: string; targetLanguage: string };
export type LanguageField = "source" | "target";
export type SourceDetection = { text: string; language: string };
export type TranslatedText = {
  text: string;
  language: string;
  sourceText: string;
  sourceLanguage: string;
};
const targetLanguages: readonly string[] = languageOptions.map((language) => language.value);
const sourceLanguages = ["auto", ...targetLanguages];

export function getDetectedLanguage(text: string, detection?: SourceDetection): string | undefined {
  return detection?.text === text.trim() ? detection.language : undefined;
}

export function prepareTranslationSwap(
  pair: LanguagePair, text: string, detectedLanguage?: string, translated?: TranslatedText,
): { pair: LanguagePair; text: string } | null {
  const source = pair.sourceLanguage === "auto" ? baseLanguageCode(detectedLanguage) : pair.sourceLanguage;
  const target = pair.targetLanguage;
  if (!source || source === target || !targetLanguages.includes(source) || !targetLanguages.includes(target)) return null;

  const matchesCurrentInput = translated?.sourceText === text.trim()
    && translated.sourceLanguage === pair.sourceLanguage && translated.language === target;
  return {
    pair: { sourceLanguage: target, targetLanguage: source },
    text: matchesCurrentInput && translated.text.trim() ? translated.text : text,
  };
}

function adjacentLanguage(languages: readonly string[], value: string, direction: 1 | -1): string {
  const index = languages.indexOf(value);
  return languages[(index + direction + languages.length) % languages.length];
}

/** Preserva a escolha do usuário e ajusta apenas o outro campo em caso de colisão. */
export function selectTranslationLanguage(pair: LanguagePair, field: LanguageField, value: string): LanguagePair {
  if (field === "source") {
    if (!sourceLanguages.includes(value)) return pair;
    return {
      sourceLanguage: value,
      targetLanguage: value === pair.targetLanguage
        ? adjacentLanguage(targetLanguages, value, 1)
        : pair.targetLanguage,
    };
  }
  if (!targetLanguages.includes(value)) return pair;
  return {
    targetLanguage: value,
    sourceLanguage: value === pair.sourceLanguage
      ? adjacentLanguage(sourceLanguages, value, -1)
      : pair.sourceLanguage,
  };
}

/** Recupera preferências antigas, inclusive pares iguais ou idiomas não disponíveis. */
export function normalizeLanguagePair(pair: LanguagePair): LanguagePair {
  const sourceLanguage = sourceLanguages.includes(pair.sourceLanguage) ? pair.sourceLanguage : "auto";
  const targetLanguage = targetLanguages.includes(pair.targetLanguage) ? pair.targetLanguage : "pt";
  return selectTranslationLanguage({ sourceLanguage, targetLanguage }, "source", sourceLanguage);
}
