import type { TranslationProvider } from "../types";

export const translationProviders: Record<TranslationProvider, { label: string; apiKeyLabel: string | null }> = {
  mymemory: { label: "MyMemory — gratuito", apiKeyLabel: null },
  libretranslate: { label: "LibreTranslate — requer chave", apiKeyLabel: "Chave de API LibreTranslate" },
  googlecloud: { label: "Google Cloud Translation — requer chave", apiKeyLabel: "Chave de API do Google Cloud Translation" },
};

export function isTranslationProvider(value: unknown): value is TranslationProvider {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(translationProviders, value);
}

export function providerRequiresApiKey(provider: TranslationProvider): boolean {
  return translationProviders[provider].apiKeyLabel !== null;
}
