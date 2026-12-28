import type { TranslationProvider } from "../types";
import { providerRequiresApiKey, translationProviders } from "../lib/providers";

const apiKeyMessages = {
  checking: "Verificando se há uma chave salva…",
  saved: "Chave salva no banco local com criptografia do Windows.",
  missing: "Nenhuma chave salva para este provedor.",
  unavailable: "Não foi possível consultar a chave salva. Você pode cadastrá-la novamente.",
};
export type ApiKeyStatus = keyof typeof apiKeyMessages;

type Props = {
  provider: TranslationProvider;
  apiKeyInput: string;
  apiKeyStatus: ApiKeyStatus;
  disabled?: boolean;
  onProviderChange: (provider: TranslationProvider) => void;
  onApiKeyChange: (value: string) => void;
};

export function ProviderSettingsFields({
  provider, apiKeyInput, apiKeyStatus, disabled, onProviderChange, onApiKeyChange,
}: Props) {
  return (
    <>
      <label className="field">
        <span>Provedor de tradução</span>
        <select value={provider} disabled={disabled} onChange={(event) => onProviderChange(event.target.value as TranslationProvider)}>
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
            disabled={disabled}
            aria-describedby="api-key-status"
            placeholder="Deixe vazio para manter a chave já salva"
            onChange={(event) => onApiKeyChange(event.target.value)}
          />
          <small className="field-hint" id="api-key-status" role="status">
            {apiKeyMessages[apiKeyStatus]}
          </small>
        </label>
      )}
    </>
  );
}
