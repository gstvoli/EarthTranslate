import type { TranslationProvider } from "../types";
import { providerRequiresApiKey, translationProviders } from "../lib/providers";

type Props = {
  provider: TranslationProvider;
  apiKeyInput: string;
  hasSavedApiKey: boolean;
  onProviderChange: (provider: TranslationProvider) => void;
  onApiKeyChange: (value: string) => void;
};

export function ProviderSettingsFields({
  provider, apiKeyInput, hasSavedApiKey, onProviderChange, onApiKeyChange,
}: Props) {
  return (
    <>
      <label className="field">
        <span>Provedor de tradução</span>
        <select value={provider} onChange={(event) => onProviderChange(event.target.value as TranslationProvider)}>
          {Object.entries(translationProviders).map(([value, option]) => (
            <option key={value} value={value}>{option.label}</option>
          ))}
        </select>
      </label>
      {providerRequiresApiKey(provider) && (
        <label className="field field-wide">
          <span>{translationProviders[provider].apiKeyLabel}</span>
          <input
            type="password"
            value={apiKeyInput}
            autoComplete="off"
            placeholder="Deixe vazio para manter a chave já salva no Windows"
            onChange={(event) => onApiKeyChange(event.target.value)}
          />
          <small className="field-hint">
            {hasSavedApiKey
              ? "Uma chave já está salva com segurança no Windows."
              : "Nenhuma chave salva para este provedor."}
          </small>
        </label>
      )}
    </>
  );
}
