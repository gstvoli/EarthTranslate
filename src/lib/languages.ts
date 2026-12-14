export const languageOptions = [
  { value: "pt", label: "Português", shortLabel: "PT" },
  { value: "en", label: "Inglês", shortLabel: "EN" },
  { value: "es", label: "Espanhol", shortLabel: "ES" },
  { value: "fr", label: "Francês", shortLabel: "FR" },
  { value: "de", label: "Alemão", shortLabel: "DE" },
  { value: "it", label: "Italiano", shortLabel: "IT" },
  { value: "ja", label: "Japonês", shortLabel: "JA" },
] as const;

export type LanguagePair = { sourceLanguage: string; targetLanguage: string };
export type LanguageField = "source" | "target";
const targetLanguages: readonly string[] = languageOptions.map((language) => language.value);
const sourceLanguages = ["auto", ...targetLanguages];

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
