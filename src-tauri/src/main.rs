#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

#[cfg_attr(not(windows), path = "system_credentials.rs")]
mod credentials;

use std::{fs, io::{BufRead, BufReader, Read, Write}, path::PathBuf, process::{Child, ChildStdin, ChildStdout, Command, Stdio}, sync::{Arc, Mutex}, time::Duration};

use credentials::CredentialStore;
use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::json;
#[cfg(windows)]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri::{AppHandle, Emitter, LogicalSize, LogicalUnit, Manager, State, WindowSizeConstraints};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const DEFAULT_GLOBAL_SHORTCUT: &str = "Ctrl+Alt+T";
const DEFAULT_QUICK_TRANSLATE_SHORTCUT: &str = "Ctrl+Alt+Q";
const TRANSLATION_CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const TRANSLATION_REQUEST_TIMEOUT: Duration = Duration::from_secs(15);

struct AppState {
    shortcuts: Mutex<NativeSettings>,
    global_shortcuts_available: bool,
    window_presentation: Mutex<WindowPresentation>,
    credentials: Result<CredentialStore, String>,
    translation_client: Client,
    voice_operation: Arc<Mutex<()>>,
    voice_worker: Arc<Mutex<Option<PiperWorker>>>,
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum WindowLayout {
    #[default]
    Standard,
    Compact,
}

#[derive(Clone, Copy, Serialize)]
struct WindowOpening {
    id: u32,
    layout: WindowLayout,
}

#[derive(Default)]
struct WindowPresentation {
    last_id: u32,
    pending: Option<WindowOpening>,
    shown_layout: WindowLayout,
}

impl WindowPresentation {
    fn begin(&mut self, layout: WindowLayout) -> WindowOpening {
        self.last_id += 1;
        let opening = WindowOpening { id: self.last_id, layout };
        self.pending = Some(opening);
        opening
    }

    fn complete(&mut self, id: u32) -> bool {
        if let Some(opening) = self.pending.filter(|opening| opening.id == id) {
            self.shown_layout = opening.layout;
            self.pending = None;
            return true;
        }
        false
    }

    fn shortcut_hides(&self, requested: WindowLayout, visible: bool) -> bool {
        let active_layout = self.pending.map(|opening| opening.layout)
            .or_else(|| visible.then_some(self.shown_layout));
        active_layout.is_some_and(|layout| requested == WindowLayout::Standard || requested == layout)
    }
}

const PIPER_SCRIPT: &str = include_str!("../../scripts/piper_voices.py");

struct PiperWorker {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
}

#[derive(Debug, PartialEq, Eq)]
enum PiperRequestError {
    Operation(String),
    Communication(String),
}

impl PiperWorker {
    fn start() -> Result<Self, String> {
        let base = std::env::var_os("LOCALAPPDATA")
            .ok_or("Não foi possível localizar a pasta de dados do Windows.")?;
        let python = PathBuf::from(base)
            .join("EarthTranslate").join("piper").join("runtime")
            .join("Scripts").join("python.exe");
        if !python.is_file() {
            return Err("Instale uma voz Piper nas configurações antes de ouvir.".into());
        }
        let mut command = Command::new(python);
        command.args(["-u", "-c", PIPER_SCRIPT, "worker"])
            .env("PYTHONUTF8", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn()
            .map_err(|error| format!("Não foi possível iniciar o motor de voz: {error}"))?;
        let input = child.stdin.take().ok_or("Não foi possível abrir a entrada do Piper.")?;
        let output = BufReader::new(child.stdout.take().ok_or("Não foi possível abrir a saída do Piper.")?);
        Ok(Self { child, input, output })
    }

    fn request(
        &mut self, operation: &str, language: &str, text: &str,
    ) -> Result<String, PiperRequestError> {
        let request = json!({ "operation": operation, "language": language, "text": text });
        writeln!(self.input, "{request}")
            .and_then(|_| self.input.flush())
            .map_err(|error| PiperRequestError::Communication(format!(
                "Não foi possível enviar o texto ao Piper: {error}"
            )))?;
        read_piper_response(&mut self.output, operation)
    }
}

fn read_piper_response(
    output: &mut impl BufRead, operation: &str,
) -> Result<String, PiperRequestError> {
    use PiperRequestError::{Communication, Operation};

    let mut line = String::new();
    let bytes = output.read_line(&mut line).map_err(|error| Communication(format!(
        "Não foi possível receber a resposta do Piper: {error}"
    )))?;
    if bytes == 0 {
        return Err(Communication("O motor de voz foi encerrado inesperadamente. Tente novamente.".into()));
    }
    let response: serde_json::Value = serde_json::from_str(&line)
        .map_err(|_| Communication("O motor de voz retornou uma resposta inválida.".into()))?;
    if let Some(error) = response.get("error").and_then(|value| value.as_str()) {
        return Err(Operation(error.to_string()));
    }
    let field = if operation == "pronunciation" { "pronunciation" } else { "audio" };
    response.get(field).and_then(|value| value.as_str())
        .map(str::to_owned)
        .ok_or_else(|| Communication("O motor de voz não retornou um resultado válido.".into()))
}

impl Drop for PiperWorker {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[tauri::command]
async fn manage_piper(
    app: AppHandle,
    state: State<'_, AppState>,
    action: String,
    language: Option<String>,
    text: Option<String>,
) -> Result<String, String> {
    if !cfg!(windows) {
        return Err("Vozes offline ainda não estão disponíveis nesta plataforma.".into());
    }

    let lock = state.voice_operation.clone();
    let worker = state.voice_worker.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = lock.lock().map_err(|_| "Não foi possível acessar as vozes.".to_string())?;
        let mut arguments = Vec::new();
        match action.as_str() {
            "list" => arguments.extend(["list", "--json"]),
            "install" | "remove" | "speak" | "pronunciation" => {
                let lang = language.as_deref().ok_or("Informe o idioma.")?;
                let supported = if action == "pronunciation" {
                    matches!(lang, "pt" | "en" | "ja" | "es" | "fr" | "de" | "it" | "he")
                } else {
                    matches!(lang, "pt" | "en" | "ja" | "he")
                };
                if !supported {
                    return Err("Idioma de voz não suportado.".into());
                }
                arguments.extend([action.as_str(), lang]);
                if action == "install" {
                    arguments.push("--progress-json");
                }
                if action == "speak" || action == "pronunciation" {
                    let content = text.as_deref().unwrap_or("");
                    if content.trim().is_empty() || content.len() > 20_000 {
                        return Err("Informe um texto de até 20.000 bytes para ouvir.".into());
                    }
                    let mut current = worker.lock()
                        .map_err(|_| "Não foi possível acessar o motor de voz.".to_string())?;
                    if current.is_none() {
                        *current = Some(PiperWorker::start()?);
                    }
                    return match current.as_mut().unwrap().request(&action, lang, content) {
                        Ok(result) => Ok(result),
                        Err(PiperRequestError::Operation(message)) => Err(message),
                        Err(PiperRequestError::Communication(message)) => {
                            *current = None;
                            Err(message)
                        }
                    };
                }
                if action == "install" || action == "remove" {
                    // Liberar os arquivos do modelo antes de alterá-los no Windows.
                    *worker.lock().map_err(|_| "Não foi possível acessar o motor de voz.".to_string())? = None;
                }
            }
            _ => return Err("Operação de voz não suportada.".into()),
        }
        let mut command = Command::new("py");
        command.args(["-3", "-c", PIPER_SCRIPT]).args(arguments);
        command.env("PYTHONUTF8", "1");
        command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|error| format!(
            "Não foi possível iniciar o Python. Instale Python 3.10 ou superior para usar o Piper: {error}"
        ))?;
        drop(child.stdin.take());
        if action == "install" {
            let stdout = child.stdout.take().ok_or("Não foi possível acompanhar a instalação.")?;
            let mut stderr = child.stderr.take().ok_or("Não foi possível acompanhar os erros da instalação.")?;
            // Consumir stderr em paralelo evita travar o pip quando o buffer enche.
            let errors = std::thread::spawn(move || {
                let mut collected = Vec::new();
                let mut buffer = [0u8; 8192];
                while let Ok(count) = stderr.read(&mut buffer) {
                    if count == 0 { break; }
                    collected.extend_from_slice(&buffer[..count]);
                    if collected.len() > 65_536 {
                        collected.drain(..collected.len() - 65_536);
                    }
                }
                collected
            });
            for line in BufReader::new(stdout).lines() {
                if let Ok(line) = line {
                    if let Ok(progress) = serde_json::from_str::<serde_json::Value>(&line) {
                        let _ = app.emit("piper:progress", progress);
                    }
                }
            }
            let status = child.wait().map_err(|error| format!("Falha ao aguardar a instalação: {error}"))?;
            let details = errors.join().unwrap_or_default();
            if !status.success() {
                return Err(format!("Falha na operação de voz: {}", String::from_utf8_lossy(&details).trim()));
            }
            return Ok(String::new());
        }
        let output = child.wait_with_output()
            .map_err(|error| format!("Falha ao executar o Piper: {error}"))?;
        if !output.status.success() {
            let details = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Falha na operação de voz: {}", details.trim()));
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    }).await.map_err(|error| format!("Falha na tarefa de voz: {error}"))?
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeSettings {
    global_shortcut: String,
    #[serde(default = "default_quick_translate_shortcut")]
    quick_translate_shortcut: String,
    #[serde(default = "default_close_to_tray")]
    close_to_tray: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppMetadata {
    version: String,
    commit: String,
    commit_date: String,
    installed_on_windows: bool,
    platform: &'static str,
    global_shortcuts_available: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TranslationRequest {
    text: String,
    source: String,
    target: String,
    provider: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProviderResponse {
    translated_text: String,
    detected_language: Option<DetectedLanguage>,
}

#[derive(Deserialize)]
struct DetectedLanguage {
    language: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MyMemoryResponse {
    response_data: MyMemoryData,
    response_status: u16,
    response_details: String,
    #[serde(default)]
    matches: Vec<MyMemoryMatch>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MyMemoryData {
    translated_text: String,
    detected_language: Option<String>,
}

#[derive(Deserialize)]
struct MyMemoryMatch {
    translation: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleTranslationResponse {
    data: GoogleTranslationData,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleTranslationData {
    translations: Vec<GoogleTranslation>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleTranslation {
    translated_text: String,
    detected_source_language: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TranslationResponse {
    translated_text: String,
    detected_language: Option<String>,
    alternative_translations: Vec<String>,
    more_translations: Vec<String>,
}

impl TranslationResponse {
    fn require_primary_translation(self) -> Result<Self, String> {
        if self.translated_text.trim().is_empty() {
            return Err(
                "O provedor não retornou uma tradução completa. Tente novamente ou escolha outro provedor nas configurações."
                    .into(),
            );
        }
        Ok(self)
    }
}

fn toggle_main_window(app: &AppHandle, layout: WindowLayout) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let visible = window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false);
    let should_hide = app.state::<AppState>().window_presentation.lock()
        .is_ok_and(|presentation| presentation.shortcut_hides(layout, visible));
    if should_hide {
        hide_main_window(app.clone());
    } else {
        open_window(app, layout);
    }
}

fn open_window(app: &AppHandle, layout: WindowLayout) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let state = app.state::<AppState>();
    let Ok(mut presentation) = state.window_presentation.lock() else {
        return;
    };
    let opening = presentation.begin(layout);
    drop(presentation);

    #[cfg(windows)]
    let _ = window.hide();
    let _ = window.unminimize();
    if layout == WindowLayout::Compact && window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    }
    let (width, height, min_width, min_height, resizable) = match layout {
        WindowLayout::Standard => (990.0, 640.0, 700.0, 540.0, true),
        WindowLayout::Compact => (620.0, 360.0, 620.0, 360.0, false),
    };
    let _ = window.set_resizable(resizable);
    let _ = window.set_size_constraints(WindowSizeConstraints {
        min_width: Some(LogicalUnit(min_width).into()),
        min_height: Some(LogicalUnit(min_height).into()),
        max_width: (!resizable).then_some(LogicalUnit(width).into()),
        max_height: (!resizable).then_some(LogicalUnit(height).into()),
    });
    let _ = window.set_size(LogicalSize::new(width, height));

    // O WebView confirma que já montou o layout antes de a janela voltar a aparecer.
    let _ = window.emit("earthtranslate:prepare-window", opening);
}

#[tauri::command]
fn show_window_layout(app: AppHandle, layout: WindowLayout) {
    open_window(&app, layout);
}

#[tauri::command]
fn pending_window_open(state: State<AppState>) -> Option<WindowOpening> {
    state.window_presentation.lock().ok()?.pending
}

#[tauri::command]
fn complete_window_open(window: tauri::WebviewWindow, state: State<AppState>, id: u32) {
    let is_current = state
        .window_presentation
        .lock()
        .is_ok_and(|mut presentation| presentation.complete(id));
    if is_current {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn default_quick_translate_shortcut() -> String {
    DEFAULT_QUICK_TRANSLATE_SHORTCUT.into()
}

fn default_close_to_tray() -> bool {
    true
}

fn parse_shortcut(value: &str) -> Result<Shortcut, String> {
    if !value.contains('+') {
        return Err("O atalho global precisa conter Ctrl, Alt, Shift ou Meta.".into());
    }

    value
        .parse::<Shortcut>()
        .map_err(|_| "Combinação de teclas inválida ou não suportada.".into())
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| format!("Não foi possível localizar as configurações: {error}"))?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Não foi possível criar a pasta de configurações: {error}"))?;
    Ok(directory.join("settings.json"))
}

fn default_shortcut_settings() -> NativeSettings {
    NativeSettings {
        global_shortcut: DEFAULT_GLOBAL_SHORTCUT.into(),
        quick_translate_shortcut: DEFAULT_QUICK_TRANSLATE_SHORTCUT.into(),
        close_to_tray: default_close_to_tray(),
    }
}

fn read_shortcut_settings(app: &AppHandle) -> Result<NativeSettings, String> {
    let path = settings_path(app)?;
    match fs::read_to_string(path) {
        Ok(contents) => serde_json::from_str::<NativeSettings>(&contents)
            .map_err(|error| format!("Não foi possível ler as configurações: {error}")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(default_shortcut_settings()),
        Err(error) => Err(format!("Não foi possível ler as configurações: {error}")),
    }
}

fn save_shortcut_settings(app: &AppHandle, shortcuts: &NativeSettings) -> Result<(), String> {
    let contents = serde_json::to_string_pretty(shortcuts)
        .map_err(|error| format!("Não foi possível preparar as configurações: {error}"))?;
    fs::write(settings_path(app)?, contents)
        .map_err(|error| format!("Não foi possível salvar as configurações: {error}"))
}

fn validate_shortcuts(shortcuts: &NativeSettings) -> Result<(), String> {
    if shortcuts
        .global_shortcut
        .eq_ignore_ascii_case(&shortcuts.quick_translate_shortcut)
    {
        return Err("Use combinações diferentes para os atalhos globais.".into());
    }

    parse_shortcut(&shortcuts.global_shortcut)?;
    parse_shortcut(&shortcuts.quick_translate_shortcut)?;
    Ok(())
}

fn register_shortcuts(app: &AppHandle, shortcuts: &NativeSettings) -> Result<(), String> {
    let manager = app.global_shortcut();
    manager
        .register(parse_shortcut(&shortcuts.global_shortcut)?)
        .map_err(|error| format!("O atalho principal não está disponível: {error}"))?;
    manager
        .register(parse_shortcut(&shortcuts.quick_translate_shortcut)?)
        .map_err(|error| format!("O atalho rápido não está disponível: {error}"))
}

async fn translation_api_key(state: &AppState, provider: String) -> Result<Option<String>, String> {
    let store = state.credentials.clone()?;
    tauri::async_runtime::spawn_blocking(move || store.load(provider.trim()))
        .await
        .map_err(|_| "Não foi possível consultar a chave de API.".to_string())?
}

fn split_match_translations(
    primary_translation: &str,
    matches: Vec<MyMemoryMatch>,
) -> (Vec<String>, Vec<String>) {
    let mut unique_translations = Vec::new();

    for item in matches {
        let translation = item.translation.trim();
        if translation.is_empty()
            || translation.eq_ignore_ascii_case(primary_translation)
            || unique_translations
                .iter()
                .any(|existing: &String| existing.eq_ignore_ascii_case(translation))
        {
            continue;
        }
        unique_translations.push(translation.to_string());
    }

    let more_translations = unique_translations
        .iter()
        .skip(3)
        .take(5)
        .cloned()
        .collect();
    let alternative_translations = unique_translations.into_iter().take(3).collect();

    (alternative_translations, more_translations)
}

#[tauri::command]
async fn save_translation_api_key(
    state: State<'_, AppState>,
    provider: String,
    api_key: String,
) -> Result<(), String> {
    let store = state.credentials.clone()?;
    tauri::async_runtime::spawn_blocking(move || store.save(provider.trim(), &api_key))
        .await
        .map_err(|_| "Não foi possível salvar a chave de API.".to_string())?
}

#[cfg(any(test, target_os = "linux"))]
fn supports_linux_global_shortcuts(
    session_type: Option<&str>, wayland_display: Option<&str>, x11_display: Option<&str>,
) -> bool {
    !session_type.is_some_and(|session| session.eq_ignore_ascii_case("wayland"))
        && !wayland_display.is_some_and(|display| !display.is_empty())
        && x11_display.is_some_and(|display| !display.is_empty())
}

fn supports_global_shortcuts() -> bool {
    #[cfg(target_os = "linux")]
    {
        supports_linux_global_shortcuts(
            std::env::var("XDG_SESSION_TYPE").ok().as_deref(),
            std::env::var("WAYLAND_DISPLAY").ok().as_deref(),
            std::env::var("DISPLAY").ok().as_deref(),
        )
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

#[tauri::command]
async fn has_translation_api_key(state: State<'_, AppState>, provider: String) -> Result<bool, String> {
    Ok(translation_api_key(&state, provider).await?.is_some())
}

#[tauri::command]
fn get_shortcut_settings(state: State<AppState>) -> Result<NativeSettings, String> {
    state
        .shortcuts
        .lock()
        .map(|shortcuts| shortcuts.clone())
        .map_err(|_| "Não foi possível acessar as configurações de atalho.".into())
}

#[tauri::command]
fn get_app_metadata(state: State<AppState>) -> AppMetadata {
    // O instalador NSIS grava o desinstalador ao lado do executável; o ZIP portátil não.
    let installed_on_windows = cfg!(windows)
        && std::env::current_exe()
            .is_ok_and(|executable| executable.with_file_name("uninstall.exe").is_file());
    AppMetadata {
        version: env!("CARGO_PKG_VERSION").into(),
        commit: env!("EARTHTRANSLATE_COMMIT").into(),
        commit_date: env!("EARTHTRANSLATE_COMMIT_DATE").into(),
        installed_on_windows,
        platform: std::env::consts::OS,
        global_shortcuts_available: state.global_shortcuts_available,
    }
}

#[tauri::command]
fn set_global_shortcuts(
    app: AppHandle,
    state: State<AppState>,
    global_shortcut: String,
    quick_translate_shortcut: String,
    close_to_tray: bool,
) -> Result<(), String> {
    let requested_shortcuts = NativeSettings {
        global_shortcut: global_shortcut.trim().to_string(),
        quick_translate_shortcut: quick_translate_shortcut.trim().to_string(),
        close_to_tray,
    };
    validate_shortcuts(&requested_shortcuts)?;

    let mut active_shortcuts = state
        .shortcuts
        .lock()
        .map_err(|_| "Não foi possível acessar as configurações de atalho.".to_string())?;

    let shortcuts_unchanged = active_shortcuts
        .global_shortcut
        .eq_ignore_ascii_case(&requested_shortcuts.global_shortcut)
        && active_shortcuts
            .quick_translate_shortcut
            .eq_ignore_ascii_case(&requested_shortcuts.quick_translate_shortcut);
    if shortcuts_unchanged && active_shortcuts.close_to_tray == requested_shortcuts.close_to_tray {
        return Ok(());
    }

    let update_registration = state.global_shortcuts_available && !shortcuts_unchanged;
    if update_registration {
        let manager = app.global_shortcut();
        manager
            .unregister_all()
            .map_err(|error| format!("Não foi possível atualizar os atalhos: {error}"))?;

        if let Err(error) = register_shortcuts(&app, &requested_shortcuts) {
            let _ = manager.unregister_all();
            let _ = register_shortcuts(&app, &active_shortcuts);
            return Err(error);
        }
    }

    if let Err(error) = save_shortcut_settings(&app, &requested_shortcuts) {
        if update_registration {
            let _ = app.global_shortcut().unregister_all();
            let _ = register_shortcuts(&app, &active_shortcuts);
        }
        return Err(error);
    }

    *active_shortcuts = requested_shortcuts;
    Ok(())
}

#[tauri::command]
fn hide_main_window(app: AppHandle) {
    if let Ok(mut presentation) = app.state::<AppState>().window_presentation.lock() {
        presentation.pending = None;
    }
    if let Some(window) = app.get_webview_window("main") {
        #[cfg(windows)]
        let _ = window.hide();
        #[cfg(not(windows))]
        let _ = window.minimize();
    }
}

#[tauri::command]
async fn translate(
    request: TranslationRequest,
    state: State<'_, AppState>,
) -> Result<TranslationResponse, String> {
    if request.text.trim().is_empty() {
        return Err("Digite algum texto antes de traduzir.".into());
    }

    let response = match request.provider.as_str() {
        "mymemory" => translate_with_mymemory(&state.translation_client, &request).await,
        "libretranslate" => {
            translate_with_libretranslate(&state, &request).await
        }
        "googlecloud" => translate_with_google_cloud(&state, &request).await,
        _ => Err("O provedor de tradução selecionado não é suportado.".into()),
    }?;
    response.require_primary_translation()
}

fn translation_http_error(error: reqwest::Error, context: &str) -> String {
    if error.is_timeout() {
        "O serviço de tradução demorou para responder. Tente novamente.".into()
    } else {
        format!("{context}: {}", error.without_url())
    }
}

fn translation_endpoint(provider: &str) -> Result<&'static str, String> {
    match provider {
        "mymemory" => Ok("https://api.mymemory.translated.net/get"),
        "libretranslate" => Ok("https://libretranslate.com/translate"),
        "googlecloud" => Ok("https://translation.googleapis.com/language/translate/v2"),
        _ => Err("O provedor de tradução selecionado não é suportado.".into()),
    }
}

fn mymemory_language_pair(source: &str, target: &str) -> String {
    let source = match (source, target) {
        ("auto", _) => "autodetect",
        // O MyMemory pode deixar a tradução principal vazia para pt|he.
        ("pt", "he") => "pt-BR",
        _ => source,
    };
    format!("{source}|{target}")
}

async fn translate_with_mymemory(
    client: &Client,
    request: &TranslationRequest,
) -> Result<TranslationResponse, String> {
    if request.text.as_bytes().len() > 500 {
        return Err(
            "O MyMemory aceita até 500 bytes por tradução. Divida o texto em partes menores."
                .into(),
        );
    }

    let endpoint = translation_endpoint("mymemory")?;
    let langpair = mymemory_language_pair(&request.source, &request.target);

    let response = client
        .get(endpoint)
        .query(&[("q", request.text.as_str()), ("langpair", langpair.as_str())])
        .send()
        .await
        .map_err(|error| {
            translation_http_error(error, "Não foi possível alcançar o serviço de tradução")
        })?;

    if !response.status().is_success() {
        let status = response.status();
        let details = response.text().await.unwrap_or_default();
        return Err(format!(
            "O serviço de tradução retornou o status {status}. {details}",
        ));
    }

    let payload = response
        .json::<MyMemoryResponse>()
        .await
        .map_err(|error| translation_http_error(error, "Resposta inválida do MyMemory"))?;

    if payload.response_status != 200 {
        return Err(format!("O MyMemory recusou a tradução. {}", payload.response_details));
    }

    let (alternative_translations, more_translations) =
        split_match_translations(&payload.response_data.translated_text, payload.matches);

    Ok(TranslationResponse {
        translated_text: payload.response_data.translated_text,
        detected_language: payload.response_data.detected_language,
        alternative_translations,
        more_translations,
    })
}

async fn translate_with_libretranslate(
    state: &AppState,
    request: &TranslationRequest,
) -> Result<TranslationResponse, String> {
    let endpoint = translation_endpoint("libretranslate")?;
    let mut body = json!({
        "q": request.text,
        "source": request.source,
        "target": request.target,
        "format": "text"
    });
    if let Some(api_key) = translation_api_key(state, "libretranslate".into()).await? {
        body["api_key"] = json!(api_key);
    }

    let response = state
        .translation_client
        .post(endpoint)
        .json(&body)
        .send()
        .await
        .map_err(|error| {
            translation_http_error(error, "Não foi possível alcançar o serviço de tradução")
        })?;

    if !response.status().is_success() {
        let status = response.status();
        let details = response.text().await.unwrap_or_default();
        return Err(format!(
            "O serviço de tradução retornou o status {status}. {details}",
        ));
    }

    let payload = response
        .json::<ProviderResponse>()
        .await
        .map_err(|error| {
            translation_http_error(error, "Resposta inválida do serviço de tradução")
        })?;

    Ok(TranslationResponse {
        translated_text: payload.translated_text,
        detected_language: payload.detected_language.map(|language| language.language),
        alternative_translations: Vec::new(),
        more_translations: Vec::new(),
    })
}

#[tauri::command]
fn get_system_locale() -> Result<String, String> {
    #[cfg(windows)]
    {
        #[link(name = "kernel32")]
        extern "system" {
            fn GetUserDefaultLocaleName(locale_name: *mut u16, locale_name_count: i32) -> i32;
        }
        // LOCALE_NAME_MAX_LENGTH, incluindo o terminador UTF-16.
        let mut name = [0u16; 85];
        // O buffer tem exatamente a capacidade informada à API do Windows.
        let count = unsafe { GetUserDefaultLocaleName(name.as_mut_ptr(), name.len() as i32) };
        if count <= 1 || count as usize > name.len() {
            return Err("Não foi possível ler o idioma/região do Windows.".into());
        }
        String::from_utf16(&name[..count as usize - 1])
            .map_err(|_| "O Windows retornou um idioma inválido.".into())
    }
    #[cfg(not(windows))]
    {
        Err("Use o idioma informado pelo navegador nesta plataforma.".into())
    }
}

fn google_translation_error(status: StatusCode, payload: &serde_json::Value) -> String {
    const QUOTA_MESSAGE: &str = "O limite de uso foi atingido. Confira as cotas no projeto do Google Cloud.";

    let error = &payload["error"];
    let guidance = ["details", "errors"]
        .into_iter()
        .filter_map(|field| error[field].as_array())
        .flatten()
        .filter_map(|entry| entry["reason"].as_str())
        // Exibir apenas mensagens conhecidas, sem repassar o corpo do provedor.
        .find_map(|reason| match reason {
            "SERVICE_DISABLED" | "accessNotConfigured" => {
                Some("Ative a Cloud Translation API no projeto da chave.")
            }
            "BILLING_DISABLED" | "PROJECT_BILLING_DISABLED" | "billingNotEnabled" => {
                Some("Verifique se o faturamento está ativo no projeto da chave.")
            }
            "API_KEY_SERVICE_BLOCKED" => {
                Some("Em Restrições de API da chave, permita a Cloud Translation API.")
            }
            "API_KEY_HTTP_REFERRER_BLOCKED" | "API_KEY_IP_ADDRESS_BLOCKED"
            | "API_KEY_ANDROID_APP_BLOCKED" | "API_KEY_IOS_APP_BLOCKED" => {
                Some("As restrições de aplicativo da chave bloquearam a chamada. Use uma chave compatível com chamadas do EarthTranslate.")
            }
            "API_KEY_INVALID" | "API_KEY_EXPIRED" => {
                Some("Cadastre uma chave de API válida nas configurações do EarthTranslate.")
            }
            "dailyLimitExceeded" | "userRateLimitExceeded" | "rateLimitExceeded"
            | "QUOTA_EXCEEDED" | "RATE_LIMIT_EXCEEDED" => Some(QUOTA_MESSAGE),
            _ => None,
        })
        .or(match status {
            StatusCode::FORBIDDEN => Some(
                "Acesso negado. No projeto da chave, confira se a Cloud Translation API e o faturamento estão ativos e se a chave permite chamadas do EarthTranslate.",
            ),
            StatusCode::TOO_MANY_REQUESTS => Some(QUOTA_MESSAGE),
            _ => None,
        });
    let status = format!("O Google Cloud Translation retornou HTTP {}.", status.as_u16());
    match guidance {
        Some(message) => format!("{status} {message}"),
        None => status,
    }
}

async fn translate_with_google_cloud(
    state: &AppState,
    request: &TranslationRequest,
) -> Result<TranslationResponse, String> {
    let api_key = translation_api_key(state, "googlecloud".into()).await?.ok_or_else(|| {
        "Cadastre uma chave do Google Cloud Translation nas configurações antes de traduzir."
            .to_string()
    })?;
    let endpoint = translation_endpoint("googlecloud")?;
    let mut body = json!({
        "q": request.text,
        "target": request.target,
        "format": "text"
    });
    if request.source != "auto" && !request.source.trim().is_empty() {
        body["source"] = json!(request.source);
    }

    let response = state
        .translation_client
        .post(endpoint)
        .query(&[("key", api_key)])
        .json(&body)
        .send()
        .await
        .map_err(|error| {
            translation_http_error(error, "Não foi possível alcançar o Google Cloud Translation")
        })?;

    if !response.status().is_success() {
        let status = response.status();
        let payload = response.json::<serde_json::Value>().await.unwrap_or_default();
        return Err(google_translation_error(status, &payload));
    }

    let payload = response
        .json::<GoogleTranslationResponse>()
        .await
        .map_err(|error| {
            translation_http_error(error, "Resposta inválida do Google Cloud Translation")
        })?;
    let translation = payload
        .data
        .translations
        .into_iter()
        .next()
        .ok_or_else(|| "O Google Cloud Translation não retornou uma tradução.".to_string())?;

    Ok(TranslationResponse {
        translated_text: translation.translated_text,
        detected_language: translation.detected_source_language,
        alternative_translations: Vec::new(),
        more_translations: Vec::new(),
    })
}

fn main() {
    let global_shortcuts_available = supports_global_shortcuts();
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_updater::Builder::new().build());
    if global_shortcuts_available {
        builder = builder.plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        let is_quick_shortcut = app
                            .state::<AppState>()
                            .shortcuts
                            .lock()
                            .ok()
                            .and_then(|shortcuts| {
                                parse_shortcut(&shortcuts.quick_translate_shortcut).ok()
                            })
                            .is_some_and(|configured| shortcut == &configured);

                        let layout = if is_quick_shortcut {
                            WindowLayout::Compact
                        } else {
                            WindowLayout::Standard
                        };
                        toggle_main_window(app, layout);
                    }
                })
                .build(),
        );
    }
    builder
        .setup(move |app| {
            let translation_client = Client::builder()
                .connect_timeout(TRANSLATION_CONNECT_TIMEOUT)
                .timeout(TRANSLATION_REQUEST_TIMEOUT)
                .build()?;
            let saved_shortcuts =
                read_shortcut_settings(app.handle()).unwrap_or_else(|_| default_shortcut_settings());
            let shortcuts = if validate_shortcuts(&saved_shortcuts).is_ok() {
                saved_shortcuts
            } else {
                NativeSettings {
                    close_to_tray: saved_shortcuts.close_to_tray,
                    ..default_shortcut_settings()
                }
            };
            if global_shortcuts_available {
                if let Err(error) = register_shortcuts(app.handle(), &shortcuts) {
                    let _ = app.global_shortcut().unregister_all();
                    #[cfg(windows)]
                    return Err(std::io::Error::other(error).into());
                    #[cfg(not(windows))]
                    eprintln!("{error}");
                }
            }
            #[cfg(windows)]
            let credentials = app.path().app_local_data_dir().map(CredentialStore::new)
                .map_err(|_| "Não foi possível localizar a pasta do banco de chaves de API.".into());
            #[cfg(not(windows))]
            let credentials = Ok(CredentialStore);
            app.manage(AppState {
                shortcuts: Mutex::new(shortcuts),
                global_shortcuts_available,
                window_presentation: Mutex::default(),
                credentials,
                translation_client,
                voice_operation: Arc::new(Mutex::new(())),
                voice_worker: Arc::new(Mutex::new(None)),
            });
            #[cfg(windows)]
            configure_tray(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    let close_to_tray = cfg!(windows) && window.state::<AppState>().shortcuts.lock()
                        .map(|settings| settings.close_to_tray)
                        .unwrap_or(true);
                    api.prevent_close();
                    if close_to_tray {
                        hide_main_window(window.app_handle().clone());
                    } else {
                        window.app_handle().exit(0);
                    }
                }
                #[cfg(windows)]
                tauri::WindowEvent::Resized(_) => {
                    if window.is_minimized().unwrap_or(false) {
                        let _ = window.hide();
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_metadata,
            get_system_locale,
            get_shortcut_settings,
            pending_window_open,
            complete_window_open,
            show_window_layout,
            set_global_shortcuts,
            save_translation_api_key,
            has_translation_api_key,
            manage_piper,
            hide_main_window,
            translate
        ])
        .run(tauri::generate_context!())
        .expect("erro ao executar EarthTranslate");
}

#[cfg(windows)]
fn configure_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let icon = app.default_window_icon().cloned()
        .ok_or_else(|| std::io::Error::other("Ícone do aplicativo não encontrado."))?;
    TrayIconBuilder::new()
        .icon(icon)
        .tooltip("EarthTranslate")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => open_window(app, WindowLayout::Standard),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event {
                open_window(tray.app_handle(), WindowLayout::Standard);
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linux_requires_x11_without_a_wayland_session_for_global_shortcuts() {
        assert!(supports_linux_global_shortcuts(Some("x11"), None, Some(":0")));
        assert!(supports_linux_global_shortcuts(None, Some(""), Some(":1")));
        assert!(!supports_linux_global_shortcuts(Some("wayland"), None, Some(":0")));
        assert!(!supports_linux_global_shortcuts(None, Some("wayland-0"), Some(":0")));
        assert!(!supports_linux_global_shortcuts(None, None, None));
    }

    #[test]
    fn piper_reports_missing_voice_without_losing_the_response_stream() {
        let mut output = concat!(
            "{\"error\":\"Voz HE não instalada.\"}\n",
            "{\"audio\":\"YXVkaW8=\"}\n",
            "{\"pronunciation\":\"ipa\"}\n",
        ).as_bytes();

        assert_eq!(
            read_piper_response(&mut output, "speak"),
            Err(PiperRequestError::Operation("Voz HE não instalada.".into()))
        );
        assert_eq!(read_piper_response(&mut output, "speak"), Ok("YXVkaW8=".into()));
        assert_eq!(read_piper_response(&mut output, "pronunciation"), Ok("ipa".into()));
    }

    #[test]
    fn piper_classifies_eof_and_invalid_replies_as_communication_errors() {
        for mut output in ["", "invalido\n", "{\"pronunciation\":\"ipa\"}\n"].map(str::as_bytes) {
            assert!(matches!(
                read_piper_response(&mut output, "speak"),
                Err(PiperRequestError::Communication(_))
            ));
        }
    }

    #[test]
    fn only_current_window_opening_can_show_the_window() {
        let mut presentation = WindowPresentation::default();
        let compact = presentation.begin(WindowLayout::Compact);
        let standard = presentation.begin(WindowLayout::Standard);

        assert!(!presentation.complete(compact.id));
        assert!(presentation.complete(standard.id));
        assert!(!presentation.complete(standard.id));

        let cancelled = presentation.begin(WindowLayout::Compact);
        presentation.pending = None;
        assert!(!presentation.complete(cancelled.id));
    }

    #[test]
    fn quick_shortcut_hides_compact_mode_and_opens_it_from_standard_mode() {
        let mut presentation = WindowPresentation::default();
        assert!(!presentation.shortcut_hides(WindowLayout::Compact, true));
        assert!(presentation.shortcut_hides(WindowLayout::Standard, true));

        let compact = presentation.begin(WindowLayout::Compact);
        assert!(presentation.shortcut_hides(WindowLayout::Compact, false));
        assert!(presentation.complete(compact.id));
        assert!(presentation.shortcut_hides(WindowLayout::Compact, true));
        assert!(presentation.shortcut_hides(WindowLayout::Standard, true));
        assert!(!presentation.shortcut_hides(WindowLayout::Compact, false));
    }

    #[test]
    fn provider_endpoints_are_automatic() {
        assert_eq!(translation_endpoint("mymemory").unwrap(), "https://api.mymemory.translated.net/get");
        assert_eq!(translation_endpoint("libretranslate").unwrap(), "https://libretranslate.com/translate");
        assert_eq!(translation_endpoint("googlecloud").unwrap(), "https://translation.googleapis.com/language/translate/v2");
        assert!(translation_endpoint("unknown").is_err());
    }

    #[test]
    fn mymemory_uses_brazilian_portuguese_for_portuguese_to_hebrew() {
        assert_eq!(mymemory_language_pair("pt", "he"), "pt-BR|he");
        assert_eq!(mymemory_language_pair("he", "pt"), "he|pt");
        assert_eq!(mymemory_language_pair("auto", "he"), "autodetect|he");
        assert_eq!(mymemory_language_pair("pt", "en"), "pt|en");
    }

    #[test]
    fn partial_matches_do_not_replace_a_missing_primary_translation() {
        for text in ["", " \n\t"] {
            let response = TranslationResponse {
                translated_text: text.into(),
                detected_language: None,
                alternative_translations: vec!["יום".into()],
                more_translations: Vec::new(),
            };
            assert!(response.require_primary_translation().is_err());
        }

        let response = TranslationResponse {
            translated_text: "בוקר טוב".into(),
            detected_language: None,
            alternative_translations: vec!["יום טוב".into()],
            more_translations: Vec::new(),
        };
        let response = response.require_primary_translation().unwrap();
        assert_eq!(response.translated_text, "בוקר טוב");
        assert_eq!(response.alternative_translations, ["יום טוב"]);
    }

    #[test]
    fn translation_requests_do_not_require_or_override_endpoints() {
        let request: TranslationRequest = serde_json::from_value(json!({
            "text": "hello", "source": "en", "target": "pt", "provider": "googlecloud",
        })).unwrap();
        assert_eq!(translation_endpoint(&request.provider).unwrap(), "https://translation.googleapis.com/language/translate/v2");
        let legacy: TranslationRequest = serde_json::from_value(json!({
            "text": "hello", "source": "en", "target": "pt", "provider": "googlecloud",
            "endpoint": "https://example.com/legacy",
        })).unwrap();
        assert_eq!(translation_endpoint(&legacy.provider).unwrap(), translation_endpoint(&request.provider).unwrap());
    }

    #[test]
    fn google_access_denied_guides_user_without_exposing_provider_details() {
        let payload = json!({"error": {
            "message": "Permission denied on the service.",
            "errors": [{"reason": "forbidden"}],
            "details": [{
                "@type": "type.googleapis.com/google.rpc.ErrorInfo",
                "reason": "ACCESS_DENIED",
                "metadata": {"service": "translate.googleapis.com"}
            }],
        }});
        let message = google_translation_error(StatusCode::FORBIDDEN, &payload);
        assert!(message.contains("HTTP 403"));
        assert!(message.contains("Acesso negado"));
        assert!(message.contains("faturamento"));
        assert!(!message.contains("Permission denied"));
        assert!(!message.contains("translate.googleapis.com"));
    }

    #[test]
    fn google_reports_configuration_errors_and_legacy_quota_errors() {
        let cases = [
            ("details", "SERVICE_DISABLED", "Ative a Cloud Translation API"),
            ("details", "BILLING_DISABLED", "faturamento está ativo"),
            ("details", "API_KEY_SERVICE_BLOCKED", "Restrições de API"),
            ("details", "API_KEY_HTTP_REFERRER_BLOCKED", "restrições de aplicativo"),
            ("errors", "dailyLimitExceeded", "limite de uso foi atingido"),
        ];
        for (field, reason, guidance) in cases {
            let payload = json!({"error": {(field): [{"reason": reason}]}});
            let message = google_translation_error(StatusCode::FORBIDDEN, &payload);
            assert!(message.contains(guidance), "{message}");
            assert!(!message.contains("Acesso negado"));
        }
        assert!(google_translation_error(StatusCode::TOO_MANY_REQUESTS, &json!(null))
            .contains("limite de uso foi atingido"));
    }

    #[test]
    fn google_unrecognized_errors_use_only_the_http_status() {
        assert_eq!(
            google_translation_error(StatusCode::BAD_GATEWAY, &json!("Resposta inesperada")),
            "O Google Cloud Translation retornou HTTP 502."
        );
    }

    #[cfg(windows)]
    #[test]
    fn reads_windows_user_locale() {
        let locale = get_system_locale().expect("Idioma/região do Windows");
        assert!(!locale.is_empty());
        assert!(!locale.contains('\0'));
        assert!(locale.is_ascii());
    }

    #[test]
    fn old_settings_default_to_close_to_tray() {
        let settings: NativeSettings = serde_json::from_str(
            r#"{"globalShortcut":"Ctrl+Alt+T","quickTranslateShortcut":"Ctrl+Alt+Q"}"#,
        ).unwrap();
        assert!(settings.close_to_tray);
    }

    #[test]
    fn close_preference_survives_serialization() {
        let mut settings = default_shortcut_settings();
        settings.close_to_tray = false;
        let json = serde_json::to_string(&settings).unwrap();
        let restored: NativeSettings = serde_json::from_str(&json).unwrap();
        assert!(!restored.close_to_tray);
        assert_eq!(restored.global_shortcut, settings.global_shortcut);
    }
}
