import type { Theme } from "./lib/themes";
import type { PronunciationPreference } from "./lib/pronunciation";

export type TranslationProvider = "mymemory" | "libretranslate" | "googlecloud";

export type Settings = {
  globalShortcut: string;
  quickTranslateShortcut: string;
  translateShortcut: string;
  copyShortcut: string;
  hideShortcut: string;
  closeToTray: boolean;
  theme: Theme;
  pronunciationLanguage: PronunciationPreference;
  sourceLanguage: string;
  targetLanguage: string;
  provider: TranslationProvider;
};

export type TranslationResponse = {
  translatedText: string;
  detectedLanguage?: string;
  alternativeTranslations: string[];
  moreTranslations: string[];
};

export type AppMetadata = {
  version: string;
  commit: string;
  commitDate: string;
  installedOnWindows: boolean;
  platform: "windows" | "linux" | "macos";
  globalShortcutsAvailable: boolean;
};

export const defaultSettings: Settings = {
  globalShortcut: "Ctrl+Alt+T",
  quickTranslateShortcut: "Ctrl+Alt+Q",
  translateShortcut: "Ctrl+Enter",
  copyShortcut: "Ctrl+Shift+C",
  hideShortcut: "Escape",
  closeToTray: true,
  theme: "earth",
  pronunciationLanguage: "system",
  sourceLanguage: "auto",
  targetLanguage: "pt",
  provider: "mymemory",
};
