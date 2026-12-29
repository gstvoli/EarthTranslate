import { FormEvent, KeyboardEvent, MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  matchesShortcut,
  shortcutFromEvent,
  validateShortcutConfiguration,
} from "./lib/shortcuts";
import {
  getPronunciationTarget,
  isShortPronunciationText,
  pronunciationLanguages,
  resolvePronunciationLanguage,
  type PronunciationPreference,
} from "./lib/pronunciation";
import { themes, type Theme } from "./lib/themes";
import { parseSettings } from "./lib/settings";
import { smoothSettingsWheel } from "./lib/settingsScroll";
import { providerRequiresApiKey } from "./lib/providers";
import {
  baseLanguageCode, getDetectedLanguage, hasMismatchedHebrewScript, prepareTranslationSwap,
  selectTranslationLanguage, type LanguageField, type LanguagePair, type SourceDetection, type TranslatedText,
} from "./lib/languages";
import { signalStartupReadyAfterPaint, startupReadyEvent } from "./lib/startup";
import { revealWindow } from "./lib/windowReveal";
import { ProviderSettingsFields, type ApiKeyStatus } from "./components/ProviderSettingsFields";
import { SettingsInfo } from "./components/SettingsInfo";
import { BusyLabel, StatusToast, TranslationLoading } from "./components/Feedback";
import { LanguageSelect } from "./components/LanguageSelect";
import { SwapLanguagesButton } from "./components/SwapLanguagesButton";
import { WrittenPronunciation } from "./components/WrittenPronunciation";
import {
  defaultSettings,
  Settings,
  AppMetadata,
  TranslationProvider,
  TranslationResponse,
} from "./types";

const settingsKey = "earthtranslate.settings";
const voiceSetupKey = "earthtranslate.voice-setup-offered";
type Layout = "standard" | "compact";
type WindowOpening = { id: number; layout: Layout };
type DisplayedTranslation = TranslatedText & Pick<TranslationResponse, "alternativeTranslations" | "moreTranslations">;
type VoiceProgress = {
  language: VoiceLanguage;
  phase: string;
  message: string;
  percent: number | null;
};
const voices = [
  { language: "pt", label: "Português (Brasil)", size: "63 MB" },
  { language: "en", label: "Inglês (EUA)", size: "63 MB" },
  { language: "ja", label: "Japonês", size: "77 MB + dicionário" },
  { language: "he", label: "Hebraico (Israel)", size: "63 MB · uso não comercial" },
] as const;
type VoiceLanguage = (typeof voices)[number]["language"];
const updateCheckTimeout = 4_000;
const updateDownloadTimeout = 30_000;

function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(settingsKey));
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
          const shortcut = shortcutFromEvent(event);
          if (shortcut === "Escape") return;
          event.preventDefault();
          if (shortcut) onChange(shortcut);
        }}
      />
    </label>
  );
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [translationLanguages, setTranslationLanguages] = useState<LanguagePair>(() => ({
    sourceLanguage: settings.sourceLanguage,
    targetLanguage: settings.targetLanguage,
  }));
  const { sourceLanguage, targetLanguage } = translationLanguages;
  const [draftSettings, setDraftSettings] = useState<Settings>(settings);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus>("checking");
  const [settingsError, setSettingsError] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<Partial<Record<VoiceLanguage, boolean>>>({});
  const [showVoiceSetup, setShowVoiceSetup] = useState(() => localStorage.getItem(voiceSetupKey) !== "done");
  const [voiceBusy, setVoiceBusy] = useState("");
  const [voiceMessage, setVoiceMessage] = useState("");
  const [voiceProgress, setVoiceProgress] = useState<VoiceProgress | null>(null);
  const [playingVoice, setPlayingVoice] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [text, setText] = useState("");
  const [translated, setTranslated] = useState<DisplayedTranslation>();
  const [translationError, setTranslationError] = useState("");
  const translation = translated?.text ?? "";
  const resultText = translationError || translation || "A tradução aparecerá aqui.";
  const translationLanguage = translated?.language;
  const translationDirection = translationLanguage === "he" ? "rtl" : undefined;
  const alternativeTranslations = translated?.alternativeTranslations ?? [];
  const moreTranslations = translated?.moreTranslations ?? [];
  const [translationRevision, setTranslationRevision] = useState(0);
  const [systemLocale, setSystemLocale] = useState(() => navigator.language || "en");
  const [pronunciationRevision, setPronunciationRevision] = useState(0);
  const [detectedSource, setDetectedSource] = useState<SourceDetection>();
  const detectedLanguage = getDetectedLanguage(text, detectedSource);
  const sourceTextLanguage = sourceLanguage === "auto"
    ? baseLanguageCode(detectedLanguage)
    : sourceLanguage;
  const sourceTextDirection = sourceTextLanguage === "he" ? "rtl"
    : sourceLanguage === "auto" ? "auto" : undefined;
  const readingLanguage = resolvePronunciationLanguage(settings.pronunciationLanguage, systemLocale);
  const pendingDetection = sourceLanguage === "auto" && !detectedLanguage;
  const swap = prepareTranslationSwap(translationLanguages, text, detectedLanguage, translated);
  const [isTranslating, setIsTranslating] = useState(false);
  const pendingTranslation = useRef<symbol | null>(null);
  const canSwap = !!swap && swap !== "needs-translation" && !isTranslating && voiceBusy !== "speak";
  const [error, setError] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const [showSavedSettingsNotice, setShowSavedSettingsNotice] = useState(false);
  const [{ id: openingId, layout }, setWindowOpening] = useState<WindowOpening>({ id: 0, layout: "standard" });
  const latestOpeningId = useRef(0);
  const [appMetadata, setAppMetadata] = useState<AppMetadata>();
  const windows = (appMetadata?.platform ?? "windows") === "windows";
  const globalShortcutsAvailable = appMetadata?.globalShortcutsAvailable !== false;
  const piperAvailable = appMetadata !== undefined && windows;
  const [startupUpdate, setStartupUpdate] = useState<{
    message: string;
    installing?: boolean;
  } | null>(() => import.meta.env.DEV ? null : { message: "Verificando atualizações..." });
  const skipStartupUpdate = useRef(false);
  const appShellRef = useRef<HTMLElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const settingsDialogRef = useRef<HTMLDialogElement>(null);
  const settingsCloseRef = useRef<HTMLButtonElement>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement>(null);
  const settingsScrollRef = useRef<HTMLDivElement>(null);

  useEffect(signalStartupReadyAfterPaint, []);

  useLayoutEffect(() => {
    const dialog = settingsDialogRef.current;
    if (!dialog) return;
    if (showSettings && !dialog.open) {
      dialog.showModal();
      settingsCloseRef.current?.focus({ preventScroll: true });
      settingsScrollRef.current?.scrollTo({ top: 0, behavior: "instant" });
    } else if (!showSettings && dialog.open) {
      dialog.close();
      settingsTriggerRef.current?.focus({ preventScroll: true });
    }
  }, [showSettings]);

  useEffect(() => {
    const scrollArea = settingsScrollRef.current;
    if (showSettings && scrollArea) return smoothSettingsWheel(scrollArea);
  }, [showSettings]);

  useEffect(() => {
    if (!showSavedSettingsNotice) return;
    const timer = window.setTimeout(() => setShowSavedSettingsNotice(false), 5000);
    return () => window.clearTimeout(timer);
  }, [showSavedSettingsNotice]);

  useEffect(() => {
    let active = true;
    void invoke<string>("get_system_locale").then((locale) => {
      if (active) setSystemLocale(locale);
    }).catch(() => { /* WebView/navegador já fornece um idioma de contingência. */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    void invoke<Pick<Settings, "globalShortcut" | "quickTranslateShortcut" | "closeToTray">>("get_shortcut_settings")
      .then((shortcuts) => {
        setSettings((current) => ({ ...current, ...shortcuts }));
      })
      .catch((reason) => {
        setError(`Não foi possível carregar os atalhos globais: ${String(reason)}`);
      });
  }, []);

  useEffect(() => {
    if (!showSettings || savingSettings || !providerRequiresApiKey(draftSettings.provider)) return;

    let isActive = true;
    setApiKeyStatus("checking");
    void invoke<boolean>("has_translation_api_key", { provider: draftSettings.provider })
      .then((hasKey) => {
        if (isActive) setApiKeyStatus(hasKey ? "saved" : "missing");
      })
      .catch(() => {
        if (isActive) setApiKeyStatus("unavailable");
      });

    return () => {
      isActive = false;
    };
  }, [showSettings, draftSettings.provider, savingSettings]);

  async function refreshVoices() {
    try {
      const result = await invoke<string>("manage_piper", { action: "list" });
      setVoiceStatus(JSON.parse(result) as Record<VoiceLanguage, boolean>);
    } catch (reason) {
      setVoiceMessage(String(reason));
    }
  }

  useEffect(() => {
    if (showSettings && piperAvailable) void refreshVoices();
  }, [showSettings, piperAvailable]);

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
      setPronunciationRevision((revision) => revision + 1);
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
    if (!language || !voices.some((voice) => voice.language === language)) {
      setError("Selecione português, inglês, japonês ou hebraico. Para detecção automática, traduza o texto primeiro.");
      return;
    }
    if (hasMismatchedHebrewScript(content, language)) {
      setError("O idioma selecionado não corresponde à escrita do texto. Confira os idiomas antes de ouvir.");
      return;
    }
    setVoiceBusy("speak");
    setError("");
    try {
      const audioData = await invoke<string>("manage_piper", {
        action: "speak", language, text: content,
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
      if (settingsDialogRef.current?.open) return;
      if (layout === "compact") {
        quickInputRef.current?.focus({ preventScroll: true });
      } else {
        textAreaRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("focus", focusInput);
    window.addEventListener(startupReadyEvent, focusInput);
    focusInput();
    return () => {
      window.removeEventListener("focus", focusInput);
      window.removeEventListener(startupReadyEvent, focusInput);
    };
  }, [layout, startupUpdate === null]);

  useEffect(() => {
    let active = true;
    const prepareOpening = (opening: WindowOpening | null) => {
      if (!active || !opening || opening.id <= latestOpeningId.current) return;
      latestOpeningId.current = opening.id;
      setWindowOpening(opening);
      if (opening.layout === "compact") {
        pendingTranslation.current = null;
        setIsTranslating(false);
        setText("");
        setTranslated(undefined);
        setTranslationError("");
        setDetectedSource(undefined);
        setError("");
        setCopyFeedback("");
      }
    };

    const registration = listen<WindowOpening>("earthtranslate:prepare-window", ({ payload }) => prepareOpening(payload));
    void registration
      .then(() => active ? invoke<WindowOpening | null>("pending_window_open") : null)
      .then(prepareOpening)
      .catch(() => { /* Prévia web sem IPC. */ });
    return () => {
      active = false;
      void registration.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  useLayoutEffect(() => {
    const shell = appShellRef.current;
    if (!openingId || !shell) return;
    const elements = [shell];
    if (settingsDialogRef.current?.open) elements.push(settingsDialogRef.current);
    return revealWindow(elements, () => invoke("complete_window_open", { id: openingId }));
  }, [openingId]);

  async function translate(event?: FormEvent) {
    event?.preventDefault();
    const content = text.trim();
    if (!content || pendingTranslation.current !== null) return;

    const requestId = Symbol();
    pendingTranslation.current = requestId;
    setIsTranslating(true);
    setError("");
    setTranslationError("");
    setCopyFeedback("");
    try {
      const result = await invoke<TranslationResponse>("translate", {
        request: {
          text: content,
          source: sourceLanguage,
          target: targetLanguage,
          provider: settings.provider,
        },
      });
      if (pendingTranslation.current !== requestId) return;
      setTranslated({
        text: result.translatedText, language: targetLanguage,
        sourceText: content, sourceLanguage,
        alternativeTranslations: result.alternativeTranslations, moreTranslations: result.moreTranslations,
      });
      setTranslationRevision((revision) => revision + 1);
      setDetectedSource(result.detectedLanguage ? { text: content, language: result.detectedLanguage } : undefined);
    } catch (reason) {
      if (pendingTranslation.current === requestId) {
        setTranslated(undefined);
        setTranslationError(`Não foi possível traduzir o texto. ${String(reason)}`);
      }
    } finally {
      if (pendingTranslation.current === requestId) {
        pendingTranslation.current = null;
        setIsTranslating(false);
      }
    }
  }

  async function copyTranslation() {
    if (!translation || isTranslating) return;
    try {
      await navigator.clipboard.writeText(translation);
      setCopyFeedback("Tradução copiada.");
    } catch {
      setCopyFeedback("Não foi possível copiar. Selecione o texto da tradução para copiá-lo.");
    }
  }

  async function hideApplication() {
    await invoke("hide_main_window");
  }

  async function saveSettings() {
    setShowSavedSettingsNotice(false);
    setSettingsError("");
    const shortcuts = [
      draftSettings.globalShortcut,
      draftSettings.quickTranslateShortcut,
      draftSettings.translateShortcut,
      draftSettings.copyShortcut,
      draftSettings.hideShortcut,
    ];
    const validationError = validateShortcutConfiguration(shortcuts);
    if (validationError) {
      setSettingsError(validationError);
      return;
    }

    let savedApiKey = false;
    setSavingSettings(true);
    try {
      if (providerRequiresApiKey(draftSettings.provider) && apiKeyInput.trim()) {
        await invoke("save_translation_api_key", {
          provider: draftSettings.provider,
          apiKey: apiKeyInput.trim(),
        });
        savedApiKey = true;
        setApiKeyInput("");
        setApiKeyStatus("saved");
      }
      await invoke("set_global_shortcuts", {
        globalShortcut: draftSettings.globalShortcut,
        quickTranslateShortcut: draftSettings.quickTranslateShortcut,
        closeToTray: draftSettings.closeToTray,
      });
      localStorage.setItem(settingsKey, JSON.stringify(draftSettings));
      setSettings(draftSettings);
      closeSettings();
      setError("");
      setShowSavedSettingsNotice(true);
    } catch (reason) {
      const prefix = savedApiKey
        ? "A chave foi salva no banco local, mas as demais configurações não puderam ser aplicadas"
        : "Não foi possível salvar as configurações";
      setSettingsError(`${prefix}: ${String(reason)}`);
    } finally {
      setSavingSettings(false);
    }
  }

  function updateSourceText(value: string) {
    setText(value);
    setDetectedSource(undefined);
    setTranslationError("");
  }

  function updateTargetLanguage(value: string) {
    const nextLanguages = selectTranslationLanguage(translationLanguages, "target", value);
    if (nextLanguages.sourceLanguage !== sourceLanguage) setDetectedSource(undefined);
    setTranslationError("");
    setTranslationLanguages(nextLanguages);
  }

  function updateSourceLanguage(value: string) {
    setDetectedSource(undefined);
    setTranslationError("");
    setTranslationLanguages((current) => selectTranslationLanguage(current, "source", value));
  }

  function swapLanguages() {
    if (!swap || swap === "needs-translation" || !canSwap) return;
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayingVoice(false);
    const nextText = layout === "compact" ? swap.text.replace(/[\r\n]+/g, " ") : swap.text;
    setText(nextText);
    setDetectedSource(undefined);
    setTranslated(swap.translated && {
      ...swap.translated,
      sourceText: nextText.trim(),
      alternativeTranslations: [],
      moreTranslations: [],
    });
    setCopyFeedback("");
    setError("");
    setTranslationError("");
    setTranslationLanguages(swap.pair);
  }

  function updateDraftLanguage(field: LanguageField, value: string) {
    setDraftSettings((current) => ({ ...current, ...selectTranslationLanguage(current, field, value) }));
  }

  function updateProvider(provider: TranslationProvider) {
    // Nunca reaproveitar uma chave digitada para outro provedor.
    setApiKeyInput("");
    setApiKeyStatus("checking");
    setSettingsError("");
    setDraftSettings({ ...draftSettings, provider });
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
    if (showSettings) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      // Escape e as setas devem continuar controlando apenas a lista nativa aberta.
      const select = event.target instanceof Element ? event.target.closest("select") : null;
      if (select && CSS.supports("selector(select:open)") && select.matches(":open")) return;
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
    setShowSavedSettingsNotice(false);
    setDraftSettings(settings);
    setApiKeyInput("");
    setShowSettings(true);
  }

  function closeSettings() {
    setApiKeyInput("");
    setApiKeyStatus("checking");
    setSettingsError("");
    setShowSettings(false);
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

  const swapButton = (
    <SwapLanguagesButton
      title={swap === "needs-translation"
        ? "Traduza o texto atual com os idiomas corretos antes de inverter"
        : swap ? "Inverter idiomas" : pendingDetection
        ? "Selecione um idioma de entrada ou traduza para detectá-lo"
        : "Escolha um idioma de entrada disponível e diferente do destino"}
      disabled={!canSwap}
      onClick={swapLanguages}
    />
  );
  const sourcePronunciation = piperAvailable && (
    <WrittenPronunciation
      target={getPronunciationTarget(text, sourceTextLanguage)}
      readingLanguage={readingLanguage}
      voiceRevision={pronunciationRevision}
      delay={350}
      emptyHint={pendingDetection && isShortPronunciationText(text, "en")
        ? "Selecione o idioma de entrada ou traduza para detectar o idioma e mostrar a pronúncia."
        : undefined}
    />
  );
  const resultPronunciation = piperAvailable && (
    <WrittenPronunciation
      target={getPronunciationTarget(translation, translationLanguage)}
      readingLanguage={readingLanguage}
      voiceRevision={pronunciationRevision}
    />
  );

  return (
    <div className="app-frame" data-theme={showSettings ? draftSettings.theme : settings.theme}>
      <header className="window-titlebar">
        <div className="window-title" data-tauri-drag-region onMouseDown={startWindowDrag} onDoubleClick={() => void toggleWindowMaximize()}>
          <span className="window-mark" data-tauri-drag-region>ET</span>
          <span data-tauri-drag-region>EarthTranslate</span>
        </div>
        <div className="window-controls">
          {!windows && (
            <button
              type="button"
              aria-label={layout === "compact" ? "Abrir modo padrão" : "Abrir modo compacto"}
              title={layout === "compact" ? "Abrir modo padrão" : "Abrir modo compacto"}
              onClick={() => void invoke("show_window_layout", { layout: layout === "compact" ? "standard" : "compact" })}
            >{layout === "compact" ? "⇱" : "⇲"}</button>
          )}
          <button type="button" aria-label={windows ? "Minimizar para a bandeja" : "Minimizar"} onClick={() => void hideApplication()}>−</button>
          {layout !== "compact" && (
            <button type="button" aria-label="Maximizar ou restaurar" onClick={() => void toggleWindowMaximize()}>□</button>
          )}
          <button className="window-close" type="button" aria-label="Fechar" onClick={() => void getCurrentWindow().close()}>×</button>
        </div>
      </header>
      <main ref={appShellRef} className={`app-shell ${layout === "compact" ? "compact-mode" : ""}`}>
      {startupUpdate ? (
        <section className="startup-update" aria-label="Atualização do EarthTranslate">
          <div className="startup-brand" aria-hidden="true">ET</div>
          <strong>EarthTranslate</strong>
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
            <button ref={settingsTriggerRef} className="icon-button" type="button" aria-label="Abrir configurações" onClick={openSettings}>⚙</button>
          </header>
          <div className="compact-language-selects">
            <LanguageSelect label="Idioma de entrada" value={sourceLanguage} onChange={updateSourceLanguage} allowDetection />
            {swapButton}
            <LanguageSelect label="Idioma de saída" value={targetLanguage} onChange={updateTargetLanguage} />
          </div>
          <form onSubmit={translate}>
            <div className="compact-entry">
              {piperAvailable && <button className="secondary-button voice-button" type="button" aria-label="Ouvir texto original" disabled={!text.trim() || !!voiceBusy} onClick={() => void speakText(text, sourceTextLanguage)}>🔊</button>}
              <input
                ref={quickInputRef}
                value={text}
                lang={sourceTextLanguage}
                dir={sourceTextDirection}
                onChange={(event) => updateSourceText(event.target.value)}
                onKeyDown={handleEditorKeyDown}
                placeholder="Palavra ou frase..."
                aria-label="Texto para traduzir"
              />
              <button className="primary-button" type="submit" disabled={!text.trim() || isTranslating} aria-busy={isTranslating}>
                {isTranslating ? <BusyLabel>Traduzindo...</BusyLabel> : "Traduzir"}
              </button>
            </div>
            {sourcePronunciation}
          </form>
          <div className="compact-result">
            {isTranslating ? <TranslationLoading compact /> : (
              <div className="compact-result-content result-enter" key={translationRevision}>
                <output lang={error ? undefined : translationLanguage} dir={error ? undefined : translationDirection}>
                  {error || resultText}
                </output>
                {!error && resultPronunciation}
                {alternativeTranslations.length > 0 && (
                  <p className="compact-alternatives">
                    Também: <bdi lang={translationLanguage} dir={translationDirection}>{alternativeTranslations.join(" · ")}</bdi>
                  </p>
                )}
                {translation && (
                  <div className="voice-actions">
                    {piperAvailable && <button className="text-button" type="button" disabled={!!voiceBusy} onClick={() => void speakText(translation, translationLanguage)}>{playingVoice ? "Parar" : "🔊 Ouvir"}</button>}
                    <button className="text-button" type="button" onClick={() => void copyTranslation()}>Copiar</button>
                  </div>
                )}
              </div>
            )}
          </div>
          <footer className="compact-footer">
            <span role="status">{copyFeedback || (voiceBusy === "speak" ? "Preparando áudio..." : globalShortcutsAvailable ? settings.quickTranslateShortcut : "")}</span>
            <button className="link-button" type="button" onClick={() => void hideApplication()}>{windows ? "Ocultar" : "Minimizar"}</button>
          </footer>
        </section>
      ) : (
        <>
          <header className="topbar">
            <div>
              <p className="eyebrow">EARTHTRANSLATE</p>
              <h1>Tradução rápida, sem sair do ritmo.</h1>
            </div>
            <button ref={settingsTriggerRef} className="icon-button" type="button" aria-label="Abrir configurações" onClick={openSettings}>⚙</button>
          </header>

          <form onSubmit={translate} className="translator">
            <section className="panel input-panel">
              <div className="panel-heading">
                <label htmlFor="source-text">Texto original</label>
                <LanguageSelect label="Idioma de entrada" value={sourceLanguage} onChange={updateSourceLanguage} allowDetection />
              </div>
              <textarea
                id="source-text"
                ref={textAreaRef}
                value={text}
                lang={sourceTextLanguage}
                dir={sourceTextDirection}
                onChange={(event) => updateSourceText(event.target.value)}
                onKeyDown={handleEditorKeyDown}
                placeholder="Digite ou cole algo para traduzir..."
                spellCheck
              />
              {sourcePronunciation}
              <div className="panel-footer">
                <span>{text.length} caracteres</span>
                {piperAvailable && <button className="text-button" type="button" disabled={!text.trim() || !!voiceBusy} onClick={() => void speakText(text, sourceTextLanguage)}>{playingVoice ? "Parar" : "🔊 Ouvir"}</button>}
                <button className="primary-button" type="submit" disabled={!text.trim() || isTranslating} aria-busy={isTranslating}>
                  {isTranslating ? <BusyLabel>Traduzindo...</BusyLabel> : `Traduzir · ${settings.translateShortcut}`}
                </button>
              </div>
            </section>

            {swapButton}

            <section className="panel result-panel">
              <div className="panel-heading">
                <span>Tradução</span>
                <LanguageSelect label="Idioma de destino" value={targetLanguage} onChange={updateTargetLanguage} />
              </div>
              {isTranslating ? <TranslationLoading /> : (
                <div key={translationRevision} className={`translation-details result-enter ${moreTranslations.length > 0 ? "has-more" : ""}`}>
                  <div className="translation-main">
                    <div className="translation-reading">
                      <output className="translation-output" lang={translationLanguage} dir={translationDirection}>
                        {resultText}
                      </output>
                      {resultPronunciation}
                    </div>
                    {alternativeTranslations.length > 0 && (
                      <section className="alternative-translations" aria-label="Outras traduções e expressões">
                        <p>Outras traduções e expressões</p>
                        <div lang={translationLanguage} dir={translationDirection}>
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
                      <ul lang={translationLanguage} dir={translationDirection}>
                        {moreTranslations.map((alternative) => (
                          <li key={alternative}>{alternative}</li>
                        ))}
                      </ul>
                    </aside>
                  )}
                </div>
              )}
              <div className="panel-footer">
                <span>{detectedLanguage ? `Idioma detectado: ${detectedLanguage}` : ""}</span>
                {piperAvailable && <button className="text-button" type="button" disabled={!translation || !!voiceBusy || isTranslating} onClick={() => void speakText(translation, translationLanguage)}>{playingVoice ? "Parar" : "🔊 Ouvir"}</button>}
                <button className="secondary-button" type="button" onClick={copyTranslation} disabled={!translation || isTranslating}>
                  Copiar · {settings.copyShortcut}
                </button>
              </div>
            </section>
          </form>

          <footer className="statusbar">
            <span>{error || (voiceBusy === "speak" ? "Preparando áudio..." : copyFeedback || (globalShortcutsAvailable ? `Mostrar/ocultar: ${settings.globalShortcut}` : ""))}</span>
            <button className="link-button" type="button" onClick={() => void hideApplication()}>
              {windows ? "Ocultar" : "Minimizar"} · {settings.hideShortcut}
            </button>
          </footer>
        </>
      )}

      <dialog
        ref={settingsDialogRef}
        className="modal-backdrop settings-backdrop"
        aria-labelledby="settings-title"
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (!savingSettings) closeSettings();
        }}
      >
        <section className="settings-modal settings-panel">
          <div className="settings-scroll" ref={settingsScrollRef}>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PREFERÊNCIAS</p>
                <h2 id="settings-title">Configurações</h2>
              </div>
              <button ref={settingsCloseRef} className="icon-button" type="button" aria-label="Fechar configurações" disabled={savingSettings} onClick={closeSettings}>
                ×
              </button>
            </div>

            <div className="settings-grid">
              {piperAvailable && <label className="field">
                <span>Seu idioma para a pronúncia escrita</span>
                <select
                  value={draftSettings.pronunciationLanguage}
                  onChange={(event) => setDraftSettings({ ...draftSettings, pronunciationLanguage: event.target.value as PronunciationPreference })}
                >
                  <option value="system">Usar Windows ({systemLocale} → {pronunciationLanguages.find((language) => language.value === resolvePronunciationLanguage("system", systemLocale))!.label})</option>
                  {pronunciationLanguages.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
                </select>
                <small className="field-hint">Leitura aproximada do texto original e da tradução, até 3 palavras cada. Padrão: idioma/região do Windows; inglês se não houver perfil. Sons sem equivalente são aproximados; confira pelo áudio. Não altera o idioma da tradução.</small>
              </label>}
              <label className="field">
                <span>Tema da aplicação</span>
                <select value={draftSettings.theme} onChange={(event) => setDraftSettings({ ...draftSettings, theme: event.target.value as Theme })}>
                  {themes.map((theme) => <option key={theme.value} value={theme.value}>{theme.label}</option>)}
                </select>
              </label>
              {globalShortcutsAvailable ? (
                <>
                  <ShortcutInput label="Mostrar ou ocultar o app (global)" value={draftSettings.globalShortcut} onChange={(globalShortcut) => setDraftSettings({ ...draftSettings, globalShortcut })} />
                  <ShortcutInput label="Abrir tradução rápida (global)" value={draftSettings.quickTranslateShortcut} onChange={(quickTranslateShortcut) => setDraftSettings({ ...draftSettings, quickTranslateShortcut })} />
                </>
              ) : <p className="field-hint field-wide">Atalhos globais não estão disponíveis nesta sessão. Use o botão na barra da janela para alternar os modos.</p>}
              <ShortcutInput label="Traduzir" value={draftSettings.translateShortcut} onChange={(translateShortcut) => setDraftSettings({ ...draftSettings, translateShortcut })} />
              <ShortcutInput label="Copiar resultado" value={draftSettings.copyShortcut} onChange={(copyShortcut) => setDraftSettings({ ...draftSettings, copyShortcut })} />
              <ShortcutInput label={windows ? "Ocultar janela" : "Minimizar janela"} value={draftSettings.hideShortcut} onChange={(hideShortcut) => setDraftSettings({ ...draftSettings, hideShortcut })} />
              {windows && <label className="field">
                <span>Ao fechar a janela</span>
                <select value={draftSettings.closeToTray ? "tray" : "exit"} onChange={(event) => setDraftSettings({ ...draftSettings, closeToTray: event.target.value === "tray" })}>
                  <option value="tray">Manter na bandeja do Windows</option>
                  <option value="exit">Encerrar o aplicativo</option>
                </select>
              </label>}
              <label className="field">
                <span>Idioma de entrada padrão</span>
                <LanguageSelect value={draftSettings.sourceLanguage} onChange={(value) => updateDraftLanguage("source", value)} allowDetection />
              </label>
              <label className="field">
                <span>Idioma de destino padrão</span>
                <LanguageSelect value={draftSettings.targetLanguage} onChange={(value) => updateDraftLanguage("target", value)} />
                <small className="field-hint">Os idiomas padrão de entrada e destino são aplicados na próxima vez que o app for iniciado.</small>
              </label>
              <ProviderSettingsFields
                provider={draftSettings.provider}
                apiKeyInput={apiKeyInput}
                apiKeyStatus={apiKeyStatus}
                disabled={savingSettings}
                onProviderChange={updateProvider}
                onApiKeyChange={setApiKeyInput}
              />
            </div>
            {piperAvailable && <section className="voice-settings" aria-label="Vozes offline">
              <h3>Vozes offline · Piper</h3>
              <p>Instalação opcional. Requer Python 3.10+ de 64 bits com pip e internet apenas para instalar. O motor e as dependências ocupam espaço adicional.</p>
              {voices.map(({ language, label, size }) => (
                <div className="voice-row" key={language}>
                  <span>{label} · {size} · {voiceStatus[language] ? "instalada" : "não instalada"}</span>
                  <button className="secondary-button" type="button" aria-label={`${voiceStatus[language] ? "Remover" : "Instalar"} voz: ${label}`} disabled={!!voiceBusy} onClick={() => void changeVoice(voiceStatus[language] ? "remove" : "install", language)}>
                    {voiceStatus[language] ? "Remover" : "Instalar"}
                  </button>
                </div>
              ))}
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
            </section>}
            <div className="app-metadata">
              <span>Versão {appMetadata?.version ?? "…"}</span>
              <span>Atualizado em {appMetadata?.commitDate ?? "…"}</span>
              <span>Commit {appMetadata?.commit ?? "…"}</span>
            </div>
            {settingsError && <p className="settings-note" role="alert">{settingsError}</p>}
            <div className="modal-actions">
              <div className="settings-secondary-actions">
                <button className="secondary-button" type="button" disabled={savingSettings} onClick={() => { setDraftSettings(defaultSettings); setApiKeyInput(""); setSettingsError(""); }}>
                  Restaurar padrões
                </button>
                <SettingsInfo windows={windows} />
              </div>
              <div>
                <button className="text-button cancel-button" type="button" disabled={savingSettings} onClick={closeSettings}>Cancelar</button>
                <button className="primary-button" type="button" disabled={savingSettings} aria-busy={savingSettings} onClick={() => void saveSettings()}>
                  {savingSettings ? <BusyLabel>Salvando...</BusyLabel> : "Salvar"}
                </button>
              </div>
            </div>
          </div>
        </section>
      </dialog>
      {!startupUpdate && piperAvailable && showVoiceSetup && !showSettings && (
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
      <StatusToast message="Configurações salvas." visible={showSavedSettingsNotice} onDismiss={() => setShowSavedSettingsNotice(false)} />
      </main>
    </div>
  );
}
