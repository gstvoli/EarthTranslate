import { defaultSettings, type Settings } from "../types";
import { normalizeTheme } from "./themes";
import { normalizePronunciationPreference } from "./pronunciation";
import { isTranslationProvider } from "./providers";
import { normalizeLanguagePair } from "./languages";

export function parseSettings(serialized: string | null): Settings {
  try {
    const parsed = JSON.parse(serialized ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return defaultSettings;
    // Endpoints de versões anteriores não são mais configuráveis nem usados.
    const { endpoint: _legacyEndpoint, ...stored } = parsed;
    const storedSettings = stored as Partial<Settings>;
    return {
      ...defaultSettings,
      ...storedSettings,
      ...normalizeLanguagePair({
        sourceLanguage: storedSettings.sourceLanguage ?? defaultSettings.sourceLanguage,
        targetLanguage: storedSettings.targetLanguage ?? defaultSettings.targetLanguage,
      }),
      provider: isTranslationProvider(storedSettings.provider) ? storedSettings.provider : "mymemory",
      theme: normalizeTheme(storedSettings.theme),
      pronunciationLanguage: normalizePronunciationPreference(storedSettings.pronunciationLanguage),
    };
  } catch {
    return defaultSettings;
  }
}
