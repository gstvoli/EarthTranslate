import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationProvider } from "../types";
import { ProviderSettingsFields, type ApiKeyStatus } from "./ProviderSettingsFields";
import { SettingsInfo } from "./SettingsInfo";

function providerMarkup(provider: TranslationProvider, apiKeyStatus: ApiKeyStatus = "missing") {
  return renderToStaticMarkup(
    <ProviderSettingsFields
      provider={provider}
      apiKeyInput=""
      apiKeyStatus={apiKeyStatus}
      onProviderChange={() => {}}
      onApiKeyChange={() => {}}
    />,
  );
}

describe("campos do provedor", () => {
  it("não mostra chave de API para MyMemory", () => {
    const markup = providerMarkup("mymemory");
    expect(markup).not.toContain('type="password"');
    expect(markup).not.toContain("Chave de API");
  });

  it("mostra a chave apenas para provedores que precisam dela", () => {
    expect(providerMarkup("googlecloud")).toContain("Chave de API do Google Cloud Translation");
    expect(providerMarkup("libretranslate")).toContain("Chave de API LibreTranslate");
    for (const provider of ["googlecloud", "libretranslate"] as const) {
      expect(providerMarkup(provider)).toContain('type="password"');
    }
  });

  it("não renderiza endpoint em nenhum provedor", () => {
    for (const provider of ["mymemory", "googlecloud", "libretranslate"] as const) {
      expect(providerMarkup(provider).toLowerCase()).not.toContain("endpoint");
    }
  });

  it("distingue chave salva, chave ausente e falha de leitura", () => {
    expect(providerMarkup("googlecloud", "saved")).toContain("Chave salva no armazenamento seguro do sistema");
    expect(providerMarkup("googlecloud", "missing")).toContain("Nenhuma chave salva");
    const unavailable = providerMarkup("googlecloud", "unavailable");
    expect(unavailable).toContain("Não foi possível consultar a chave salva");
    expect(unavailable).not.toContain("Nenhuma chave salva");
    expect(unavailable).toContain('aria-describedby="api-key-status"');
  });
});

describe("informações das configurações", () => {
  it("mantém avisos em um diálogo inicialmente fechado, aberto por Info", () => {
    const markup = renderToStaticMarkup(<SettingsInfo />);
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('aria-controls="settings-info-dialog"');
    expect(markup).toContain("<svg");
    expect(markup).toContain("Info");
    const dialog = markup.slice(markup.indexOf("<dialog"));
    expect(dialog).not.toMatch(/<dialog[^>]*\sopen(?:[=>\s])/);
    expect(dialog).toContain("O Piper é GPL-3.0+");
    expect(dialog).toContain("A voz hebraica SASpeech");
    expect(dialog).toContain("licença não comercial");
    expect(dialog).toContain("Ao minimizar, o app permanece na bandeja");
    expect(dialog).toContain("Fechar informações");
  });

  it("omite os recursos exclusivos do Windows nas outras plataformas", () => {
    const markup = renderToStaticMarkup(<SettingsInfo windows={false} />);
    expect(markup).not.toContain("Piper");
    expect(markup).not.toContain("Bandeja do Windows");
    expect(markup).toContain("Atalhos");
  });
});
