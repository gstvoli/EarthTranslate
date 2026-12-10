import { FormEvent, KeyboardEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  matchesShortcut,
  shortcutFromEvent,
  validateShortcutConfiguration,
} from "./lib/shortcuts";
import { formatPronunciation, isShortPronunciationText } from "./lib/pronunciation";
import {
  defaultSettings,
  providerDefaultEndpoints,
  Settings,
  AppMetadata,
  TranslationProvider,
  TranslationResponse,
} from "./types";

const settingsKey = "earthtranslate.settings";
const voiceSetupKey = "earthtranslate.voice-setup-offered";
type Layout = "standard" | "compact";
type VoiceLanguage = "pt" | "en" | "ja";
type VoiceProgress = {
  language: VoiceLanguage;
  phase: string;
  message: string;
  percent: number | null;
};
const voices: { language: VoiceLanguage; label: string; size: string }[] = [
  { language: "pt", label: "Português (Brasil)", size: "63 MB" },
  { language: "en", label: "Inglês (EUA)", size: "63 MB" },
  { language: "ja", label: "Japonês", size: "77 MB + dicionário" },
];
const updateCheckTimeout = 4_000;
const updateDownloadTimeout = 30_000;
const languageOptions = [
  { value: "pt", label: "Português", shortLabel: "PT" },
  { value: "en", label: "Inglês", shortLabel: "EN" },
  { value: "es", label: "Espanhol", shortLabel: "ES" },
  { value: "fr", label: "Francês", shortLabel: "FR" },
  { value: "de", label: "Alemão", shortLabel: "DE" },
  { value: "it", label: "Italiano", shortLabel: "IT" },
  { value: "ja", label: "Japonês", shortLabel: "JA" },
];

function loadSettings(): Settings {
  try {
    const storedSettings = JSON.parse(localStorage.getItem(settingsKey) ?? "{}") as Partial<Settings>;
    if (!storedSettings.provider) {
      return {
        ...defaultSettings,
        ...storedSettings,
        provider: "mymemory",
        endpoint: providerDefaultEndpoints.mymemory,
      };
    }
    return { ...defaultSettings, ...storedSettings };
  } catch {
    return defaultSettings;
  }
}

function ShortcutInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (shortcut: string) => void;
  label: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="shortcut-input"
        value={value}
        readOnly
        aria-label={label}
        onKeyDown={(event) => {
          event.preventDefault();
          const shortcut = shortcutFromEvent(event);
          if (shortcut && shortcut !== "Escape") onChange(shortcut);
        }}
      />
    </label>
  );
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [draftSettings, setDraftSettings] = useState<Settings>(settings);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasSavedApiKey, setHasSavedApiKey] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<Partial<Record<VoiceLanguage, boolean>>>({});
  const [showVoiceSetup, setShowVoiceSetup] = useState(() => localStorage.getItem(voiceSetupKey) !== "done");
  const [voiceBusy, setVoiceBusy] = useState("");
  const [voiceMessage, setVoiceMessage] = useState("");
  const [voiceProgress, setVoiceProgress] = useState<VoiceProgress | null>(null);
  const [playingVoice, setPlayingVoice] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [text, setText] = useState("");
  const [translation, setTranslation] = useState("");
  const [pronunciationTarget, setPronunciationTarget] = useState<{ text: string; language: string } | null>(null);
  const [writtenPronunciation, setWrittenPronunciation] = useState("");
  const [pronunciationHint, setPronunciationHint] = useState("");
  const [detectedLanguage, setDetectedLanguage] = useState<string>();
  const [alternativeTranslations, setAlternativeTranslations] = useState<string[]>([]);
  const [moreTranslations, setMoreTranslations] = useState<string[]>([]);
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const [layout, setLayout] = useState<Layout>("standard");
  const [appMetadata, setAppMetadata] = useState<AppMetadata>();
  const [startupUpdate, setStartupUpdate] = useState<{
    message: string;
    installing?: boolean;
  } | null>(() => import.meta.env.DEV ? null : { message: "Verificando atualizações..." });
  const skipStartupUpdate = useRef(false);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void invoke<Pick<Settings, "globalShortcut" | "quickTranslateShortcut">>("get_shortcut_settings")
      .then((shortcuts) => {
        setSettings((current) => ({ ...current, ...shortcuts }));
      })
      .catch((reason) => {
        setError(`Não foi possível carregar os atalhos globais: ${String(reason)}`);
      });
  }, []);

  useEffect(() => {
    if (!showSettings || draftSettings.provider === "mymemory") {
      setHasSavedApiKey(false);
      return;
    }

    let isActive = true;
    void invoke<boolean>("has_translation_api_key", { provider: draftSettings.provider })
      .then((hasKey) => {
        if (isActive) setHasSavedApiKey(hasKey);
      })
      .catch(() => {
        if (isActive) setHasSavedApiKey(false);
      });

    return () => {
      isActive = false;
    };
  }, [showSettings, draftSettings.provider]);

  async function refreshVoices() {
    try {
      const result = await invoke<string>("manage_piper", { action: "list" });
      setVoiceStatus(JSON.parse(result) as Record<VoiceLanguage, boolean>);
    } catch (reason) {
      setVoiceMessage(String(reason));
    }
  }

  useEffect(() => {
    if (showSettings) void refreshVoices();
  }, [showSettings]);

  useEffect(() => {
    const unregister = listen<VoiceProgress>("piper:progress", (event) => {
      setVoiceProgress(event.payload);
    });
    return () => { void unregister.then((unlisten) => unlisten()); };
  }, []);

  useEffect(() => () => {
    audioRef.current?.pause();
    audioRef.current = null;
  }, []);

  async function changeVoice(action: "install" | "remove", language: VoiceLanguage) {
    setVoiceBusy(language);
    setVoiceMessage(action === "install"
      ? "Baixando e instalando. Isso pode levar vários minutos..."
      : "Removendo voz...");
    setVoiceProgress(action === "install"
      ? { language, phase: "prepare", message: "Iniciando instalação...", percent: null }
      : null);
    try {
      await invoke("manage_piper", { action, language });
      await refreshVoices();
      setVoiceMessage(action === "install" ? "Voz instalada." : "Voz removida.");
    } catch (reason) {
      setVoiceMessage(String(reason));
    } finally {
      setVoiceBusy("");
      setVoiceProgress(null);
    }
  }

  async function speakText(content: string, language?: string) {
    if (playingVoice) {
      audioRef.current?.pause();
      audioRef.current = null;
      setPlayingVoice(false);
      return;
    }
    const lang = language?.toLowerCase().split(/[-_]/)[0];
    if (!lang || !["pt", "en", "ja"].includes(lang)) {
      setError("Selecione português, inglês ou japonês. Para detecção automática, traduza o texto primeiro.");
      return;
    }
    setVoiceBusy("speak");
    setError("");
    try {
      const audioData = await invoke<string>("manage_piper", {
        action: "speak", language: lang, text: content,
      });
      const audio = new Audio(`data:audio/wav;base64,${audioData}`);
      audioRef.current = audio;
      audio.onended = () => { audioRef.current = null; setPlayingVoice(false); };
      audio.onerror = () => { audioRef.current = null; setPlayingVoice(false); setError("Não foi possível reproduzir o áudio."); };
      await audio.play();
      setPlayingVoice(true);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setVoiceBusy("");
    }
  }

  useEffect(() => {
    let isActive = true;
    const shouldUpdate = () => isActive && !skipStartupUpdate.current;

    async function updateOnStartup() {
      let update: Update | null = null;
      try {
        const metadata = await invoke<AppMetadata>("get_app_metadata");
        if (!isActive) return;
        setAppMetadata(metadata);
        if (import.meta.env.DEV || !metadata.installedOnWindows || !shouldUpdate()) return;

        update = await check({ timeout: updateCheckTimeout });
        if (!update || !shouldUpdate()) return;

        const message = `Baixando atualização ${update.version}`;
        setStartupUpdate({ message: `${message}...` });
        let downloadedBytes = 0;
        await update.download((event) => {
          if (shouldUpdate() && event.event === "Progress") {
            downloadedBytes += event.data.chunkLength;
            setStartupUpdate({ message: `${message} (${Math.round(downloadedBytes / 1024)} KB)...` });
          }
        }, { timeout: updateDownloadTimeout });

        if (shouldUpdate()) {
          setStartupUpdate({ message: "Instalando atualização...", installing: true });
          // No Windows, o instalador encerra o processo atual e reabre o aplicativo.
          await update.install({ restartAfterInstall: true });
        }
      } catch (reason) {
        if (shouldUpdate()) console.warn("Não foi possível atualizar na inicialização:", reason);
      } finally {
        if (isActive) setStartupUpdate(null);
        if (update) void update.close().catch(() => {});
      }
    }

    void updateOnStartup();
    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    const focusInput = () => {
      if (layout === "compact") {
        quickInputRef.current?.focus();
      } else {
        textAreaRef.current?.focus();
      }
    };
    window.addEventListener("focus", focusInput);
    focusInput();
    return () => window.removeEventListener("focus", focusInput);
  }, [layout, startupUpdate === null]);

  useEffect(() => {
    const unregisterQuick = listen("earthtranslate:open-quick", () => {
      setLayout("compact");
      setText("");
      setTranslation("");
      setPronunciationTarget(null);
      setDetectedLanguage(undefined);
      setAlternativeTranslations([]);
      setMoreTranslations([]);
      setError("");
    });
    const unregisterStandard = listen("earthtranslate:open-standard", () => {
      setLayout("standard");
    });

    return () => {
      void unregisterQuick.then((unlisten) => unlisten());
      void unregisterStandard.then((unlisten) => unlisten());
    };
  }, []);

  useEffect(() => {
    let active = true;
    setWrittenPronunciation("");
    setPronunciationHint("");
    if (!pronunciationTarget || !isShortPronunciationText(pronunciationTarget.text, pronunciationTarget.language)) {
      return () => { active = false; };
    }

    const { text: targetText, language } = pronunciationTarget;
    setPronunciationHint("Preparando pronúncia escrita...");
    void invoke<string>("manage_piper", { action: "pronunciation", language, text: targetText })
      .then((result) => {
        if (!active) return;
        const formatted = formatPronunciation(result, language);
        setWrittenPronunciation(formatted);
        setPronunciationHint(formatted ? "" : "Pronúncia escrita indisponível.");
      })
      .catch(() => {
        if (active) {
          setPronunciationHint(language === "ja"
            ? "Para ver romaji offline, instale a voz japonesa nas configurações."
            : "Para ver a pronúncia offline, instale uma voz nas configurações.");
        }
      });
    return () => { active = false; };
  }, [pronunciationTarget]);

  async function translate(event?: FormEvent) {
    event?.preventDefault();
    const content = text.trim();
    if (!content || isTranslating) return;

    setIsTranslating(true);
    setError("");
    setCopyFeedback("");
    setPronunciationTarget(null);
    try {
      const result = await invoke<TranslationResponse>("translate", {
        request: {
          text: content,
          source: settings.sourceLanguage,
          target: settings.targetLanguage,
          provider: settings.provider,
          endpoint: settings.endpoint,
        },
      });
      setTranslation(result.translatedText);
      setPronunciationTarget({ text: result.translatedText, language: settings.targetLanguage });
      setDetectedLanguage(result.detectedLanguage);
      setAlternativeTranslations(result.alternativeTranslations);
      setMoreTranslations(result.moreTranslations);
    } catch (reason) {
      setError(`Não foi possível traduzir o texto. ${String(reason)}`);
    } finally {
      setIsTranslating(false);
    }
  }

  async function copyTranslation() {
    if (!translation) return;
    await navigator.clipboard.writeText(translation);
    setCopyFeedback("Tradução copiada.");
  }

  async function hideApplication() {
    await invoke("hide_main_window");
  }

  async function saveSettings() {
    const shortcuts = [
      draftSettings.globalShortcut,
      draftSettings.quickTranslateShortcut,
      draftSettings.translateShortcut,
      draftSettings.copyShortcut,
      draftSettings.hideShortcut,
    ];
    const validationError = validateShortcutConfiguration(shortcuts);
    if (validationError) {
      setError(validationError);
      return;
    }

    let savedApiKey = false;
    try {
      if (apiKeyInput.trim()) {
        await invoke("save_translation_api_key", {
          provider: draftSettings.provider,
          apiKey: apiKeyInput.trim(),
        });
        savedApiKey = true;
        setHasSavedApiKey(true);
      }
      await invoke("set_global_shortcuts", {
        globalShortcut: draftSettings.globalShortcut,
        quickTranslateShortcut: draftSettings.quickTranslateShortcut,
      });
      localStorage.setItem(settingsKey, JSON.stringify(draftSettings));
      setSettings(draftSettings);
      setApiKeyInput("");
      setShowSettings(false);
      setError("");
    } catch (reason) {
      const prefix = savedApiKey
        ? "A chave foi salva no Windows, mas as demais configurações não puderam ser aplicadas"
        : "Não foi possível salvar as configurações";
      setError(`${prefix}: ${String(reason)}`);
    }
  }

  function updateTargetLanguage(targetLanguage: string) {
    const nextSettings = { ...settings, targetLanguage };
    setSettings(nextSettings);
    localStorage.setItem(settingsKey, JSON.stringify(nextSettings));
  }

  function updateSourceLanguage(sourceLanguage: string) {
    const nextSettings = { ...settings, sourceLanguage };
    setSettings(nextSettings);
    localStorage.setItem(settingsKey, JSON.stringify(nextSettings));
  }

  function updateProvider(provider: TranslationProvider) {
    setDraftSettings({
      ...draftSettings,
      provider,
      endpoint: providerDefaultEndpoints[provider],
    });
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
    if (matchesShortcut(event, settings.translateShortcut)) {
      event.preventDefault();
      void translate();
    }
    if (matchesShortcut(event, settings.hideShortcut)) {
      event.preventDefault();
      void hideApplication();
    }
  }

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      const keyboardEvent = event as unknown as KeyboardEvent;
      if (matchesShortcut(keyboardEvent, settings.copyShortcut) && translation) {
        event.preventDefault();
        void copyTranslation();
      }
      if (matchesShortcut(keyboardEvent, settings.hideShortcut)) {
        event.preventDefault();
        void hideApplication();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  function openSettings() {
    setDraftSettings(settings);
    setApiKeyInput("");
    setShowSettings(true);
  }

  async function toggleWindowMaximize() {
    const appWindow = getCurrentWindow();
    if (await appWindow.isMaximized()) {
      await appWindow.unmaximize();
    } else {
      await appWindow.maximize();
    }
  }

  function startWindowDrag(event: MouseEvent<HTMLElement>) {
    if (event.button === 0) {
      void getCurrentWindow().startDragging();
    }
  }

  return (
    <div className="app-frame">
      <header className="window-titlebar">
        <div className="window-title" data-tauri-drag-region onMouseDown={startWindowDrag} onDoubleClick={() => void toggleWindowMaximize()}>
          <span className="window-mark" data-tauri-drag-region>ET</span>
          <span data-tauri-drag-region>EarthTranslate</span>
        </div>
        <div className="window-controls">
          <button type="button" aria-label="Minimizar" onClick={() => void getCurrentWindow().minimize()}>−</button>
          {layout !== "compact" && (
            <button type="button" aria-label="Maximizar ou restaurar" onClick={() => void toggleWindowMaximize()}>□</button>
          )}
          <button className="window-close" type="button" aria-label="Fechar" onClick={() => void getCurrentWindow().close()}>×</button>
        </div>
      </header>
      <main className={`app-shell ${layout === "compact" ? "compact-mode" : ""}`}>
      {startupUpdate ? (
        <section className="startup-update" aria-label="Atualização do EarthTranslate">
          <p role="status">{startupUpdate.message}</p>
          {!startupUpdate.installing && (
            <button className="link-button" type="button" onClick={() => {
              skipStartupUpdate.current = true;
              setStartupUpdate(null);
            }}>
              Continuar sem atualizar
            </button>
          )}
        </section>
      ) : layout === "compact" ? (
        <section className="compact-translator">
          <header className="compact-topbar">
            <p className="eyebrow">TRADUÇÃO RÁPIDA</p>
            <button className="icon-button" type="button" aria-label="Abrir configurações" onClick={openSettings}>⚙</button>
          </header>
          <div className="compact-language-selects">
            <select aria-label="Idioma de entrada" value={settings.sourceLanguage} onChange={(event) => updateSourceLanguage(event.target.value)}>
              <option value="auto">AUTO</option>
              {languageOptions.map((language) => <option key={language.value} value={language.value}>{language.shortLabel}</option>)}
            </select>
            <span>→</span>
            <select aria-label="Idioma de saída" value={settings.targetLanguage} onChange={(event) => updateTargetLanguage(event.target.value)}>
              {languageOptions.map((language) => <option key={language.value} value={language.value}>{language.shortLabel}</option>)}
            </select>
          </div>
          <form onSubmit={translate}>
            <div className="compact-entry">
              <button className="secondary-button voice-button" type="button" aria-label="Ouvir texto original" disabled={!text.trim() || !!voiceBusy} onClick={() => void speakText(text, settings.sourceLanguage === "auto" ? detectedLanguage : settings.sourceLanguage)}>🔊</button>
              <input
                ref={quickInputRef}
                value={text}
                onChange={(event) => { setText(event.target.value); setDetectedLanguage(undefined); }}
                onKeyDown={handleEditorKeyDown}
                placeholder="Palavra ou frase..."
                aria-label="Texto para traduzir"
              />
              <button className="primary-button" type="submit" disabled={!text.trim() || isTranslating}>
                {isTranslating ? "..." : "Traduzir"}
              </button>
            </div>
          </form>
          <div className="compact-result">
            <output>{error || translation || "A tradução aparecerá aqui."}</output>
            {writtenPronunciation && <p className="written-pronunciation">{pronunciationTarget?.language === "ja" ? "Romaji" : "Pronúncia"}: {writtenPronunciation}</p>}
            {!writtenPronunciation && pronunciationHint && <p className="written-pronunciation">{pronunciationHint}</p>}
            {alternativeTranslations.length > 0 && (
              <p className="compact-alternatives">Também: {alternativeTranslations.join(" · ")}</p>
            )}
            {translation && (
              <div className="voice-actions">
                <button className="text-button" type="button" disabled={!!voiceBusy} onClick={() => void speakText(translation, settings.targetLanguage)}>{playingVoice ? "Parar" : "🔊 Ouvir"}</button>
                <button className="text-button" type="button" onClick={() => void copyTranslation()}>Copiar</button>
              </div>
            )}
          </div>
          <footer className="compact-footer">
            <span>{voiceBusy === "speak" ? "Preparando áudio..." : settings.quickTranslateShortcut}</span>
            <button className="link-button" type="button" onClick={() => void hideApplication()}>Ocultar</button>
          </footer>
        </section>
      ) : (
        <>
          <header className="topbar">
            <div>
              <p className="eyebrow">EARTHTRANSLATE</p>
              <h1>Tradução rápida, sem sair do ritmo.</h1>
            </div>
            <button className="icon-button" type="button" aria-label="Abrir configurações" onClick={openSettings}>⚙</button>
          </header>

          <form onSubmit={translate} className="translator">
            <section className="panel input-panel">
              <div className="panel-heading">
                <label htmlFor="source-text">Texto original</label>
                <select aria-label="Idioma de entrada" value={settings.sourceLanguage} onChange={(event) => updateSourceLanguage(event.target.value)}>
                  <option value="auto">Detectar idioma</option>
                  {languageOptions.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
                </select>
              </div>
              <textarea
                id="source-text"
                ref={textAreaRef}
                value={text}
                onChange={(event) => { setText(event.target.value); setDetectedLanguage(undefined); }}
                onKeyDown={handleEditorKeyDown}
                placeholder="Digite ou cole algo para traduzir..."
                spellCheck
              />
              <div className="panel-footer">
                <span>{text.length} caracteres</span>
                <button className="text-button" type="button" disabled={!text.trim() || !!voiceBusy} onClick={() => void speakText(text, settings.sourceLanguage === "auto" ? detectedLanguage : settings.sourceLanguage)}>{playingVoice ? "Parar" : "🔊 Ouvir"}</button>
                <button className="primary-button" type="submit" disabled={!text.trim() || isTranslating}>
                  {isTranslating ? "Traduzindo..." : `Traduzir · ${settings.translateShortcut}`}
                </button>
              </div>
            </section>

            <section className="panel result-panel">
              <div className="panel-heading">
                <span>Tradução</span>
                <select
                  aria-label="Idioma de destino"
                  value={settings.targetLanguage}
                  onChange={(event) => updateTargetLanguage(event.target.value)}
                >
                  {languageOptions.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
                </select>
              </div>
              <div className={`translation-details ${moreTranslations.length > 0 ? "has-more" : ""}`}>
                <div className="translation-main">
                  <output className="translation-output">
                    {translation || "A tradução aparecerá aqui."}
                  </output>
                  {writtenPronunciation && <p className="written-pronunciation">{pronunciationTarget?.language === "ja" ? "Romaji" : "Pronúncia"}: {writtenPronunciation}</p>}
                  {!writtenPronunciation && pronunciationHint && <p className="written-pronunciation">{pronunciationHint}</p>}
                  {alternativeTranslations.length > 0 && (
                    <section className="alternative-translations" aria-label="Outras traduções e expressões">
                      <p>Outras traduções e expressões</p>
                      <div>
                        {alternativeTranslations.map((alternative) => (
                          <span key={alternative}>{alternative}</span>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
                {moreTranslations.length > 0 && (
                  <aside className="more-translations">
                    <p>Mais</p>
                    <ul>
                      {moreTranslations.map((alternative) => (
                        <li key={alternative}>{alternative}</li>
                      ))}
                    </ul>
                  </aside>
                )}
              </div>
              <div className="panel-footer">
                <span>{detectedLanguage ? `Idioma detectado: ${detectedLanguage}` : ""}</span>
                <button className="text-button" type="button" disabled={!translation || !!voiceBusy} onClick={() => void speakText(translation, settings.targetLanguage)}>{playingVoice ? "Parar" : "🔊 Ouvir"}</button>
                <button className="secondary-button" type="button" onClick={copyTranslation} disabled={!translation}>
                  Copiar · {settings.copyShortcut}
                </button>
              </div>
            </section>
          </form>

          <footer className="statusbar">
            <span>{error || (voiceBusy === "speak" ? "Preparando áudio..." : copyFeedback || `Mostrar/ocultar: ${settings.globalShortcut}`)}</span>
            <button className="link-button" type="button" onClick={() => void hideApplication()}>
              Ocultar · {settings.hideShortcut}
            </button>
          </footer>
        </>
      )}

      {showSettings && (
        <div className="modal-backdrop" role="presentation">
          <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PREFERÊNCIAS</p>
                <h2 id="settings-title">Configurações</h2>
              </div>
              <button className="icon-button" type="button" aria-label="Fechar configurações" onClick={() => setShowSettings(false)}>
                ×
              </button>
            </div>

            <div className="settings-grid">
              <ShortcutInput label="Mostrar ou ocultar o app (global)" value={draftSettings.globalShortcut} onChange={(globalShortcut) => setDraftSettings({ ...draftSettings, globalShortcut })} />
              <ShortcutInput label="Abrir tradução rápida (global)" value={draftSettings.quickTranslateShortcut} onChange={(quickTranslateShortcut) => setDraftSettings({ ...draftSettings, quickTranslateShortcut })} />
              <ShortcutInput label="Traduzir" value={draftSettings.translateShortcut} onChange={(translateShortcut) => setDraftSettings({ ...draftSettings, translateShortcut })} />
              <ShortcutInput label="Copiar resultado" value={draftSettings.copyShortcut} onChange={(copyShortcut) => setDraftSettings({ ...draftSettings, copyShortcut })} />
              <ShortcutInput label="Ocultar janela" value={draftSettings.hideShortcut} onChange={(hideShortcut) => setDraftSettings({ ...draftSettings, hideShortcut })} />
              <label className="field">
                <span>Idioma de entrada padrão</span>
                <select value={draftSettings.sourceLanguage} onChange={(event) => setDraftSettings({ ...draftSettings, sourceLanguage: event.target.value })}>
                  <option value="auto">Detectar idioma</option>
                  {languageOptions.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Idioma de destino padrão</span>
                <select value={draftSettings.targetLanguage} onChange={(event) => setDraftSettings({ ...draftSettings, targetLanguage: event.target.value })}>
                  {languageOptions.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Provedor de tradução</span>
                <select
                  value={draftSettings.provider}
                  onChange={(event) => updateProvider(event.target.value as TranslationProvider)}
                >
                  <option value="mymemory">MyMemory — gratuito</option>
                  <option value="libretranslate">LibreTranslate — requer chave</option>
                  <option value="googlecloud">Google Cloud Translation — requer chave</option>
                </select>
              </label>
              <label className="field field-wide">
                <span>Endpoint do provedor</span>
                <input value={draftSettings.endpoint} onChange={(event) => setDraftSettings({ ...draftSettings, endpoint: event.target.value })} />
              </label>
              {draftSettings.provider !== "mymemory" && (
                <label className="field field-wide">
                  <span>
                    {draftSettings.provider === "googlecloud"
                      ? "Chave de API do Google Cloud Translation"
                      : "Chave de API LibreTranslate"}
                  </span>
                  <input
                    type="password"
                    value={apiKeyInput}
                    autoComplete="off"
                    placeholder="Deixe vazio para manter a chave já salva no Windows"
                    onChange={(event) => setApiKeyInput(event.target.value)}
                  />
                  <small className="field-hint">
                    {hasSavedApiKey
                      ? "Uma chave já está salva com segurança no Windows."
                      : "Nenhuma chave salva para este provedor."}
                  </small>
                </label>
              )}
            </div>
            <section className="voice-settings" aria-label="Vozes offline">
              <h3>Vozes offline · Piper</h3>
              <p>Instalação opcional. Requer Python 3.10+ de 64 bits com pip e internet apenas para instalar. O motor e as dependências ocupam espaço adicional.</p>
              {voices.map(({ language, label, size }) => (
                <div className="voice-row" key={language}>
                  <span>{label} · {size} · {voiceStatus[language] ? "instalada" : "não instalada"}</span>
                  <button className="secondary-button" type="button" disabled={!!voiceBusy} onClick={() => void changeVoice(voiceStatus[language] ? "remove" : "install", language)}>
                    {voiceStatus[language] ? "Remover" : "Instalar"}
                  </button>
                </div>
              ))}
              <p>O Piper é GPL-3.0+. A voz japonesa é CC BY-NC-SA 4.0; consulte as licenças antes de uso comercial.</p>
              {voiceProgress ? (
                <div className="voice-progress" role="status" aria-live="polite">
                  <span>
                    {voiceProgress.message}
                    {voiceProgress.phase === "download" && voiceProgress.percent !== null
                      ? ` ${voiceProgress.percent}% do modelo`
                      : ""}
                  </span>
                  <progress
                    aria-label={`Instalação da voz ${voiceProgress.language.toUpperCase()}`}
                    max={100}
                    value={voiceProgress.percent ?? undefined}
                  />
                </div>
              ) : voiceMessage && <p role="status">{voiceMessage}</p>}
            </section>
            <p className="settings-note">Para alterar um atalho, clique no campo e pressione a nova combinação. Atalhos globais precisam de pelo menos uma tecla modificadora.</p>
            <div className="app-metadata">
              <span>Versão {appMetadata?.version ?? "…"}</span>
              <span>Atualizado em {appMetadata?.commitDate ?? "…"}</span>
              <span>Commit {appMetadata?.commit ?? "…"}</span>
            </div>
            <div className="modal-actions">
              <button className="secondary-button" type="button" onClick={() => setDraftSettings(defaultSettings)}>
                Restaurar padrões
              </button>
              <div>
                <button className="text-button" type="button" onClick={() => setShowSettings(false)}>Cancelar</button>
                <button className="primary-button" type="button" onClick={() => void saveSettings()}>Salvar</button>
              </div>
            </div>
          </section>
        </div>
      )}
      {!startupUpdate && showVoiceSetup && !showSettings && (
        <div className="modal-backdrop" role="presentation">
          <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="voice-setup-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PRIMEIRO ACESSO</p>
                <h2 id="voice-setup-title">Vozes offline opcionais</h2>
              </div>
            </div>
            <p className="settings-note">Escolha se deseja instalar vozes Piper para português, inglês e japonês. A instalação requer internet, Python 3.10+ com pip e espaço adicional no disco. Depois de instaladas, as vozes funcionam offline.</p>
            <p className="settings-note">Você pode instalar ou remover vozes a qualquer momento nas configurações. A voz japonesa tem licença não comercial.</p>
            <div className="modal-actions">
              <button className="text-button" type="button" onClick={() => { localStorage.setItem(voiceSetupKey, "done"); setShowVoiceSetup(false); }}>Agora não</button>
              <button className="primary-button" type="button" onClick={() => { localStorage.setItem(voiceSetupKey, "done"); setShowVoiceSetup(false); openSettings(); }}>Escolher vozes</button>
            </div>
          </section>
        </div>
      )}
      </main>
    </div>
  );
}
