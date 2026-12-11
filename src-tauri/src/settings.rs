//! Small local settings file (default model, theme). Lives next to the
//! cached models in the app data directory; never leaves the device.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::models::{self, DEFAULT_MODEL_KEY};

/// Formats background-removal output can be saved in (see
/// [`crate::commands::write_output`]).
pub const EXPORT_FORMATS: &[&str] = &["png", "svg", "webp"];

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub selected_model: String,
    /// One of "system", "light", "dark".
    pub theme: String,
    /// One of [`EXPORT_FORMATS`]. Controls the format background-removal
    /// output is saved in (see [`crate::commands::write_output`]).
    #[serde(default = "default_export_format")]
    pub export_format: String,
    /// WebP quality (50-100; 100 = lossless, 85-90 = visually lossless with 5-10x smaller size).
    #[serde(default = "default_webp_quality")]
    pub webp_quality: u8,
}

fn default_export_format() -> String {
    "png".to_string()
}

fn default_webp_quality() -> u8 {
    88
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            selected_model: DEFAULT_MODEL_KEY.to_string(),
            theme: "system".to_string(),
            export_format: default_export_format(),
            webp_quality: default_webp_quality(),
        }
    }
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve the app data directory: {e}"))?;
    Ok(dir.join("settings.json"))
}

pub fn load_settings(app: &AppHandle) -> Result<Settings, String> {
    let path = settings_path(app)?;
    let Ok(bytes) = std::fs::read(&path) else {
        return Ok(Settings::default());
    };
    let mut settings: Settings = serde_json::from_slice(&bytes).unwrap_or_default();

    // A settings file naming a model that no longer exists in the catalog
    // (e.g. after an app update) falls back to the default rather than
    // leaving the app pointed at nothing.
    if models::find_model(&settings.selected_model).is_none() {
        settings.selected_model = DEFAULT_MODEL_KEY.to_string();
    }
    if !["system", "light", "dark"].contains(&settings.theme.as_str()) {
        settings.theme = "system".to_string();
    }
    if !EXPORT_FORMATS.contains(&settings.export_format.as_str()) {
        settings.export_format = default_export_format();
    }
    settings.webp_quality = settings.webp_quality.clamp(50, 100);
    Ok(settings)
}

async fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app)?;
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir)
            .await
            .map_err(|e| format!("could not create the app data directory: {e}"))?;
    }
    let bytes = serde_json::to_vec_pretty(settings)
        .map_err(|e| format!("could not serialize settings: {e}"))?;
    tokio::fs::write(&path, bytes)
        .await
        .map_err(|e| format!("could not write settings: {e}"))?;
    Ok(())
}

pub async fn set_selected_model(app: &AppHandle, key: &str) -> Result<Settings, String> {
    if models::find_model(key).is_none() {
        return Err(format!("unknown model \"{key}\""));
    }
    let mut settings = load_settings(app)?;
    settings.selected_model = key.to_string();
    save(app, &settings).await?;
    Ok(settings)
}

pub async fn set_theme(app: &AppHandle, theme: &str) -> Result<Settings, String> {
    if !["system", "light", "dark"].contains(&theme) {
        return Err(format!(
            "unknown theme \"{theme}\" (expected system, light, or dark)"
        ));
    }
    let mut settings = load_settings(app)?;
    settings.theme = theme.to_string();
    save(app, &settings).await?;
    Ok(settings)
}

pub async fn set_export_format(app: &AppHandle, export_format: &str) -> Result<Settings, String> {
    if !EXPORT_FORMATS.contains(&export_format) {
        return Err(format!(
            "unknown export format \"{export_format}\" (expected one of {EXPORT_FORMATS:?})"
        ));
    }
    let mut settings = load_settings(app)?;
    settings.export_format = export_format.to_string();
    save(app, &settings).await?;
    Ok(settings)
}

pub async fn set_webp_quality(app: &AppHandle, quality: u8) -> Result<Settings, String> {
    let mut settings = load_settings(app)?;
    settings.webp_quality = quality.clamp(50, 100);
    save(app, &settings).await?;
    Ok(settings)
}

// ---------------------------------------------------------------------------
// Saved presets ("templates")
// ---------------------------------------------------------------------------

/// One named set of look settings, stored so the user can jump back to it
/// after resetting the app. `data` is the frontend's own JSON blob (batch
/// options, shadow, overlays, watermark...) stored verbatim: the Rust side
/// never interprets it, it only persists and hands it back.
#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    /// Stable identifier, generated here.
    pub id: String,
    pub name: String,
    /// Unix milliseconds, for sorting newest first in the UI.
    #[serde(default)]
    pub created_at: u64,
    /// Opaque look settings (see the module comment).
    #[serde(default)]
    pub data: serde_json::Value,
}

#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct PresetFile {
    #[serde(default)]
    presets: Vec<Preset>,
    /// The preset last applied, restored at startup so a crash or reset
    /// doesn't lose the look the user settled on.
    #[serde(default)]
    last_applied: Option<String>,
}

fn presets_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve the app data directory: {e}"))?;
    Ok(dir.join("presets.json"))
}

fn load_preset_file(app: &AppHandle) -> PresetFile {
    let Ok(path) = presets_path(app) else {
        return PresetFile::default();
    };
    let Ok(bytes) = std::fs::read(&path) else {
        return PresetFile::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_preset_file_sync(app: &AppHandle, file: &PresetFile) -> Result<(), String> {
    let path = presets_path(app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| format!("could not create the app data directory: {e}"))?;
    }
    let bytes = serde_json::to_vec_pretty(file)
        .map_err(|e| format!("could not serialize presets: {e}"))?;
    std::fs::write(&path, bytes).map_err(|e| format!("could not write presets: {e}"))?;
    Ok(())
}

/// Every saved preset, newest first, plus the id of the last applied one.
pub fn list_presets(app: &AppHandle) -> (Vec<Preset>, Option<String>) {
    let file = load_preset_file(app);
    let mut presets = file.presets;
    presets.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    (presets, file.last_applied)
}

/// Saves (or replaces) a preset. A name that already exists is overwritten
/// rather than duplicated, so "save" twice with the same name updates it.
pub fn save_preset(
    app: &AppHandle,
    id: Option<String>,
    name: &str,
    data: serde_json::Value,
) -> Result<Preset, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("give the preset a name".to_string());
    }
    let mut file = load_preset_file(app);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let existing = id
        .as_deref()
        .and_then(|id| file.presets.iter().position(|p| p.id == id))
        .or_else(|| file.presets.iter().position(|p| p.name.eq_ignore_ascii_case(name)));

    let preset = Preset {
        id: existing
            .map(|i| file.presets[i].id.clone())
            .unwrap_or_else(|| format!("p{now}{}", file.presets.len())),
        name: name.to_string(),
        created_at: file
            .presets
            .get(existing.unwrap_or(usize::MAX))
            .map(|p| p.created_at)
            .filter(|t| *t > 0)
            .unwrap_or(now),
        data,
    };

    match existing {
        Some(i) => file.presets[i] = preset.clone(),
        None => file.presets.push(preset.clone()),
    }
    save_preset_file_sync(app, &file)?;
    Ok(preset)
}

pub fn delete_preset(app: &AppHandle, id: &str) -> Result<Vec<Preset>, String> {
    let mut file = load_preset_file(app);
    file.presets.retain(|p| p.id != id);
    if file.last_applied.as_deref() == Some(id) {
        file.last_applied = None;
    }
    save_preset_file_sync(app, &file)?;
    file.presets.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(file.presets)
}

/// Remembers which preset was applied last, so the startup restore knows
/// what to bring back.
pub fn set_last_applied_preset(app: &AppHandle, id: Option<&str>) -> Result<(), String> {
    let mut file = load_preset_file(app);
    file.last_applied = id.map(str::to_string);
    save_preset_file_sync(app, &file)
}
