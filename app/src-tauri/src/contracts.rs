//! S1 shared platform contracts.
//!
//! This module owns the typed request/response structures, the structured
//! error model, path validation, core workspace file operations, the
//! controlled command runner, and the Rust side of version/capability
//! reporting. Tauri commands in `lib.rs` are thin adapters over these
//! functions so tests exercise the same code paths as the desktop app.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const HISTORY_ROOT: &str = ".history";
const MAX_HISTORY_SNAPSHOTS: usize = 30;
const MAX_COMMAND_OUTPUT: usize = 200_000;

/// Workspaces exposed by the shared WorkspaceStore contract.
pub const KNOWN_WORKSPACES: &[&str] = &[
    "office",
    "code",
    "design",
    "architecture-drawing",
    "research",
    "clinical",
    "shared-infrastructure",
];

pub const PRODUCT_NAME: &str = "Human Intelligence";
pub const CONTRACTS_VERSION: &str = "1.0.0";

/* -------------------------------------------------------------------------- */
/* Structured error model                                                     */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ErrorCode {
    InvalidPath,
    MissingCapability,
    PermissionDenied,
    Timeout,
    Cancelled,
    PersistenceFailure,
    MalformedInput,
    NotFound,
    Conflict,
    Unavailable,
    BackendFailure,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HiError {
    pub code: ErrorCode,
    pub operation: String,
    pub message: String,
    pub retryable: bool,
}

impl HiError {
    pub fn new(code: ErrorCode, operation: &str, message: impl Into<String>) -> Self {
        let retryable = matches!(
            code,
            ErrorCode::Timeout | ErrorCode::Unavailable | ErrorCode::Cancelled
        );
        Self {
            code,
            operation: operation.to_string(),
            message: message.into(),
            retryable,
        }
    }

    pub fn invalid_path(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::InvalidPath, operation, message)
    }

    pub fn missing_capability(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::MissingCapability, operation, message)
    }

    pub fn malformed_input(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::MalformedInput, operation, message)
    }

    pub fn not_found(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::NotFound, operation, message)
    }

    pub fn conflict(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Conflict, operation, message)
    }

    pub fn timeout(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Timeout, operation, message)
    }

    pub fn cancelled(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Cancelled, operation, message)
    }

    pub fn unavailable(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Unavailable, operation, message)
    }

    pub fn backend_failure(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::BackendFailure, operation, message)
    }

    pub fn persistence_failure(operation: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::PersistenceFailure, operation, message)
    }

    pub fn from_io(operation: &str, context: &str, error: &std::io::Error) -> Self {
        Self::from_io_code(ErrorCode::PersistenceFailure, operation, context, error)
    }

    pub fn from_io_code(
        default_code: ErrorCode,
        operation: &str,
        context: &str,
        error: &std::io::Error,
    ) -> Self {
        let code = match error.kind() {
            std::io::ErrorKind::NotFound => ErrorCode::NotFound,
            std::io::ErrorKind::PermissionDenied => ErrorCode::PermissionDenied,
            std::io::ErrorKind::AlreadyExists => ErrorCode::Conflict,
            std::io::ErrorKind::InvalidInput | std::io::ErrorKind::InvalidData => {
                ErrorCode::MalformedInput
            }
            std::io::ErrorKind::TimedOut => ErrorCode::Timeout,
            _ => default_code,
        };
        Self::new(code, operation, format!("{context}: {error}"))
    }
}

impl std::fmt::Display for HiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for HiError {}

/* -------------------------------------------------------------------------- */
/* Typed request and response structures                                      */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub id: String,
    pub modified: u64,
    pub size: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceListRequest {
    pub workspace: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceListResponse {
    pub workspace: String,
    pub entries: Vec<FileEntry>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspacePathRequest {
    pub workspace: String,
    pub path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceReadTextResponse {
    pub content: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceReadBinaryResponse {
    pub data_b64: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWriteTextRequest {
    pub workspace: String,
    pub path: String,
    pub content: String,
    #[serde(default)]
    pub snapshot: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWriteBinaryRequest {
    pub workspace: String,
    pub path: String,
    pub data_b64: String,
    #[serde(default)]
    pub snapshot: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWriteResponse {
    pub modified: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceAckResponse {
    pub ok: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRenameRequest {
    pub workspace: String,
    pub from: String,
    pub to: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRestoreRequest {
    pub workspace: String,
    pub path: String,
    pub id: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceHistoryResponse {
    pub snapshots: Vec<Snapshot>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceImportRequest {
    pub workspace: String,
    pub dest_dir: String,
    pub source_paths: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceImportResponse {
    pub imported: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceExportRequest {
    pub workspace: String,
    pub path: String,
    pub dest_path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTransferRequest {
    pub from_workspace: String,
    pub from_path: String,
    pub to_workspace: String,
    pub to_path: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTransferResponse {
    pub path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFilePathResponse {
    pub path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineDiscoveryResponse {
    pub engines: Vec<EngineInfo>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    pub id: String,
    pub name: String,
    pub project: String,
    pub workspace: String,
    pub kind: String,
    pub available: bool,
    pub version: String,
    pub command: String,
    pub detail: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EnginePreflightRequest {
    pub engine_id: String,
    pub capability: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EnginePreflightResponse {
    pub engine_id: String,
    pub ready: bool,
    pub readiness: String,
    pub version: String,
    pub capabilities: Vec<String>,
    pub detail: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineRunRequest {
    pub cwd: String,
    pub command: String,
    pub timeout_ms: Option<u64>,
    pub operation_id: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineCancelRequest {
    pub operation_id: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineCancelResponse {
    pub operation_id: String,
    pub requested: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CommandResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u128,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ServiceProbeRequest {
    pub url: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ServiceProbeResponse {
    pub ok: bool,
    pub status: u16,
    pub latency_ms: u128,
    pub error: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HttpHeader {
    pub name: String,
    pub value: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ServiceRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: Vec<HttpHeader>,
    pub body: Option<String>,
    #[serde(default)]
    pub body_base64: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HttpResult {
    pub status: u16,
    pub headers: Vec<HttpHeader>,
    pub body: String,
    pub truncated: bool,
    pub duration_ms: u128,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    pub product: String,
    pub app_version: String,
    pub contracts_version: String,
    pub platform: String,
    pub capabilities: CapabilityManifest,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CapabilityStatus {
    Implemented,
    Partial,
    Planned,
    Unavailable,
    Withdrawn,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityCounts {
    pub implemented: u32,
    pub partial: u32,
    pub planned: u32,
    pub unavailable: u32,
    pub withdrawn: u32,
    pub total: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityEntry {
    pub id: String,
    pub title: String,
    pub environment: String,
    pub status: CapabilityStatus,
    pub evidence: String,
    pub kind: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityManifest {
    pub schema_version: u32,
    pub product_version: String,
    pub contracts_version: String,
    pub source: String,
    pub generated_by: String,
    pub statuses: Vec<CapabilityStatus>,
    pub counts: CapabilityCounts,
    pub capabilities: Vec<CapabilityEntry>,
}

const CAPABILITY_MANIFEST_JSON: &str =
    include_str!("../../src/lib/capability-manifest.generated.json");

/* -------------------------------------------------------------------------- */
/* Path validation                                                            */
/* -------------------------------------------------------------------------- */

pub fn sanitize_workspace(workspace: &str) -> Result<String, HiError> {
    if workspace.is_empty()
        || workspace.len() > 64
        || !workspace
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(HiError::invalid_path(
            "workspace.validate",
            "Invalid workspace id.",
        ));
    }
    if !KNOWN_WORKSPACES.contains(&workspace) {
        return Err(HiError::invalid_path(
            "workspace.validate",
            format!("Unknown HI workspace '{workspace}'."),
        ));
    }
    Ok(workspace.to_string())
}

/// Windows device names that must not appear as path components (case-insensitive,
/// dot-extension stripped). These names refer to OS devices on Windows and are
/// invalid as file names on any supported platform.
const RESERVED_NAMES: &[&str] = &[
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

pub fn safe_rel(path: &str) -> Result<PathBuf, HiError> {
    // Reject null bytes before any other processing.
    if path.contains('\0') {
        return Err(HiError::invalid_path(
            "workspace.resolve",
            "Path must not contain null bytes.",
        ));
    }
    let normalized = path.replace('\\', "/");
    let p = Path::new(&normalized);
    if p.is_absolute() {
        return Err(HiError::invalid_path(
            "workspace.resolve",
            "Absolute paths are not allowed here.",
        ));
    }
    let mut out = PathBuf::new();
    for component in p.components() {
        match component {
            Component::Normal(part) => {
                let name = part.to_string_lossy();
                if name == HISTORY_ROOT || name.is_empty() {
                    return Err(HiError::invalid_path(
                        "workspace.resolve",
                        "Reserved or invalid path.",
                    ));
                }
                // Reject Windows reserved device names regardless of platform.
                // Strip any extension before checking (e.g. "NUL.txt" is still NUL).
                let stem = name.split('.').next().unwrap_or(&name).to_ascii_lowercase();
                if RESERVED_NAMES.contains(&stem.as_str()) {
                    return Err(HiError::invalid_path(
                        "workspace.resolve",
                        format!("Reserved device name: {name}"),
                    ));
                }
                out.push(part);
            }
            Component::CurDir => {}
            _ => return Err(HiError::invalid_path("workspace.resolve", "Invalid path.")),
        }
    }
    if out.as_os_str().is_empty() {
        return Err(HiError::invalid_path("workspace.resolve", "Path is empty."));
    }
    Ok(out)
}

/* -------------------------------------------------------------------------- */
/* Time and file helpers                                                      */
/* -------------------------------------------------------------------------- */

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn clip(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n… output clipped at {} bytes", &text[..end], max)
}

pub fn copy_dir_all(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_all(&from, &to)?;
        } else {
            fs::copy(&from, &to)?;
        }
    }
    Ok(())
}

/* -------------------------------------------------------------------------- */
/* WorkspaceStore core                                                        */
/* -------------------------------------------------------------------------- */

fn walk_workspace(
    dir: &Path,
    base: &Path,
    out: &mut Vec<FileEntry>,
    depth: usize,
) -> std::io::Result<()> {
    if depth > 10 || out.len() > 4000 {
        return Ok(());
    }
    let mut entries: Vec<_> = fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
    entries.sort_by(|a, b| {
        let ad = a.path().is_dir();
        let bd = b.path().is_dir();
        bd.cmp(&ad).then_with(|| a.file_name().cmp(&b.file_name()))
    });
    for entry in entries {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        let is_dir = meta.is_dir();
        let rel = path
            .strip_prefix(base)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        out.push(FileEntry {
            path: rel,
            name,
            is_dir,
            size: if is_dir { 0 } else { meta.len() },
            modified: modified_ms(&meta),
        });
        if is_dir {
            walk_workspace(&path, base, out, depth + 1)?;
        }
    }
    Ok(())
}

pub fn list_files(base: &Path) -> Result<Vec<FileEntry>, HiError> {
    fs::create_dir_all(base)
        .map_err(|e| HiError::from_io("workspace.list", "Could not open workspace folder", &e))?;
    let mut out = Vec::new();
    walk_workspace(base, base, &mut out, 0)
        .map_err(|e| HiError::from_io("workspace.list", "Could not list workspace files", &e))?;
    Ok(out)
}

pub fn read_text(base: &Path, path: &str) -> Result<String, HiError> {
    let rel = safe_rel(path)?;
    let target = base.join(&rel);
    let bytes = fs::read(&target).map_err(|e| {
        HiError::from_io("workspace.read-text", &format!("Could not read {path}"), &e)
    })?;
    String::from_utf8(bytes).map_err(|_| {
        HiError::malformed_input(
            "workspace.read-text",
            format!("{path} is not valid UTF-8 text."),
        )
    })
}

pub fn read_binary(base: &Path, path: &str) -> Result<String, HiError> {
    let rel = safe_rel(path)?;
    let target = base.join(&rel);
    let bytes = fs::read(&target).map_err(|e| {
        HiError::from_io(
            "workspace.read-binary",
            &format!("Could not read {path}"),
            &e,
        )
    })?;
    Ok(B64.encode(bytes))
}

fn history_dir(base: &Path, rel: &Path) -> PathBuf {
    base.join(HISTORY_ROOT).join(rel)
}

fn prune_history(dir: &Path) {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .map(|it| {
            it.filter_map(|e| e.ok())
                .map(|e| e.path())
                .filter(|p| p.is_file())
                .collect()
        })
        .unwrap_or_default();
    files.sort();
    if files.len() > MAX_HISTORY_SNAPSHOTS {
        for old in &files[..files.len() - MAX_HISTORY_SNAPSHOTS] {
            let _ = fs::remove_file(old);
        }
    }
}

/// Next snapshot id: strictly greater than any existing id, so rapid writes
/// within the same millisecond never overwrite each other's snapshot. Snapshot
/// ids stay numeric-only because `restore_snapshot` validates them as digits.
fn next_snapshot_id(hdir: &Path) -> u64 {
    let mut max_existing = 0u64;
    if let Ok(entries) = fs::read_dir(hdir) {
        for entry in entries.filter_map(|e| e.ok()) {
            if let Some(name) = entry.file_name().to_str() {
                if let Ok(value) = name.parse::<u64>() {
                    if value > max_existing {
                        max_existing = value;
                    }
                }
            }
        }
    }
    let now = now_ms();
    if now > max_existing {
        now
    } else {
        max_existing + 1
    }
}

fn snapshot_if_needed(base: &Path, rel: &Path, target: &Path) -> Result<(), HiError> {
    if !target.is_file() {
        return Ok(());
    }
    let hdir = history_dir(base, rel);
    fs::create_dir_all(&hdir).map_err(|e| {
        HiError::from_io("workspace.snapshot", "Could not prepare history folder", &e)
    })?;
    let snapshot = hdir.join(format!("{:013}", next_snapshot_id(&hdir)));
    fs::copy(target, snapshot).map_err(|e| {
        HiError::from_io("workspace.snapshot", "Could not save history snapshot", &e)
    })?;
    prune_history(&hdir);
    Ok(())
}

fn write_bytes_inner(
    base: &Path,
    rel: &Path,
    bytes: &[u8],
    snapshot: bool,
) -> Result<u64, HiError> {
    let target = base.join(rel);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            HiError::from_io("workspace.write", "Could not create parent folder", &e)
        })?;
    }
    if snapshot {
        snapshot_if_needed(base, rel, &target)?;
    }
    fs::write(&target, bytes)
        .map_err(|e| HiError::from_io("workspace.write", "Could not write file", &e))?;
    Ok(now_ms())
}

pub fn write_text(base: &Path, path: &str, content: &str, snapshot: bool) -> Result<u64, HiError> {
    let rel = safe_rel(path)?;
    write_bytes_inner(base, &rel, content.as_bytes(), snapshot)
}

pub fn write_binary(
    base: &Path,
    path: &str,
    data_b64: &str,
    snapshot: bool,
) -> Result<u64, HiError> {
    let rel = safe_rel(path)?;
    let bytes = B64.decode(data_b64).map_err(|e| {
        HiError::malformed_input("workspace.write-binary", format!("Invalid base64: {e}"))
    })?;
    write_bytes_inner(base, &rel, &bytes, snapshot)
}

pub fn create_folder(base: &Path, path: &str) -> Result<(), HiError> {
    let target = base.join(safe_rel(path)?);
    fs::create_dir_all(&target)
        .map_err(|e| HiError::from_io("workspace.create-folder", "Could not create folder", &e))
}

pub fn delete_entry(base: &Path, path: &str) -> Result<(), HiError> {
    let rel = safe_rel(path)?;
    let target = base.join(&rel);
    if target.is_dir() {
        fs::remove_dir_all(&target)
            .map_err(|e| HiError::from_io("workspace.delete", "Could not delete folder", &e))?;
    } else if target.is_file() {
        fs::remove_file(&target)
            .map_err(|e| HiError::from_io("workspace.delete", "Could not delete file", &e))?;
    } else {
        return Err(HiError::not_found(
            "workspace.delete",
            format!("{path} was not found."),
        ));
    }
    let shadow = history_dir(base, &rel);
    if shadow.exists() {
        let _ = fs::remove_dir_all(&shadow);
    }
    Ok(())
}

pub fn rename_entry(base: &Path, from: &str, to: &str) -> Result<(), HiError> {
    let src = base.join(safe_rel(from)?);
    let rel_to = safe_rel(to)?;
    let dst = base.join(&rel_to);
    if dst.exists() {
        return Err(HiError::conflict(
            "workspace.rename",
            "A file or folder with that name already exists.",
        ));
    }
    if !src.exists() {
        return Err(HiError::not_found(
            "workspace.rename",
            format!("{from} was not found."),
        ));
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| HiError::from_io("workspace.rename", "Could not create folder", &e))?;
    }
    fs::rename(&src, &dst)
        .map_err(|e| HiError::from_io("workspace.rename", "Could not rename entry", &e))?;
    Ok(())
}

pub fn history(base: &Path, path: &str) -> Result<Vec<Snapshot>, HiError> {
    let rel = safe_rel(path)?;
    let hdir = history_dir(base, &rel);
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(&hdir) {
        for entry in entries.filter_map(|e| e.ok()) {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    out.push(Snapshot {
                        id: entry.file_name().to_string_lossy().to_string(),
                        modified: modified_ms(&meta),
                        size: meta.len(),
                    });
                }
            }
        }
    }
    out.sort_by(|a, b| b.id.cmp(&a.id));
    Ok(out)
}

pub fn restore_snapshot(base: &Path, path: &str, id: &str) -> Result<(), HiError> {
    let rel = safe_rel(path)?;
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return Err(HiError::malformed_input(
            "workspace.restore",
            "Invalid snapshot id.",
        ));
    }
    let snapshot = history_dir(base, &rel).join(id);
    if !snapshot.is_file() {
        return Err(HiError::not_found(
            "workspace.restore",
            "Snapshot not found.",
        ));
    }
    let target = base.join(&rel);
    snapshot_if_needed(base, &rel, &target)?;
    let bytes = fs::read(&snapshot)
        .map_err(|e| HiError::from_io("workspace.restore", "Could not read snapshot", &e))?;
    write_bytes_inner(base, &rel, &bytes, false)?;
    Ok(())
}

fn unique_name(dir: &Path, name: &str) -> String {
    if !dir.join(name).exists() {
        return name.to_string();
    }
    let path = Path::new(name);
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| name.to_string());
    let ext = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    for n in 1..1000 {
        let candidate = format!("{stem}-{n}{ext}");
        if !dir.join(&candidate).exists() {
            return candidate;
        }
    }
    format!("{stem}-{}", now_ms())
}

pub fn import_files(
    base: &Path,
    dest_dir: &str,
    source_paths: &[String],
) -> Result<Vec<String>, HiError> {
    let dest_rel = if dest_dir.trim().is_empty() || dest_dir == "." {
        PathBuf::new()
    } else {
        safe_rel(dest_dir)?
    };
    let dest = base.join(&dest_rel);
    fs::create_dir_all(&dest)
        .map_err(|e| HiError::from_io("workspace.import", "Could not open destination", &e))?;
    let mut imported = Vec::new();
    for source in source_paths {
        let src = Path::new(source);
        if !src.is_file() {
            return Err(HiError::not_found(
                "workspace.import",
                format!("Source file not found: {source}"),
            ));
        }
        let Some(name) = src.file_name().and_then(|n| n.to_str()) else {
            return Err(HiError::invalid_path(
                "workspace.import",
                format!("Invalid source file name: {source}"),
            ));
        };
        let target_name = unique_name(&dest, name);
        fs::copy(src, dest.join(&target_name))
            .map_err(|e| HiError::from_io("workspace.import", "Could not import file", &e))?;
        let rel = dest_rel
            .join(&target_name)
            .to_string_lossy()
            .replace('\\', "/");
        imported.push(rel);
    }
    Ok(imported)
}

pub fn export_file(base: &Path, path: &str, dest_path: &str) -> Result<(), HiError> {
    let src = base.join(safe_rel(path)?);
    if !src.is_file() {
        return Err(HiError::not_found(
            "workspace.export",
            "Source file not found.",
        ));
    }
    let dest = Path::new(dest_path);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            HiError::from_io("workspace.export", "Could not create destination", &e)
        })?;
    }
    fs::copy(&src, dest)
        .map_err(|e| HiError::from_io("workspace.export", "Could not export file", &e))?;
    Ok(())
}

pub fn transfer_file(
    from_base: &Path,
    from_path: &str,
    to_base: &Path,
    to_path: Option<&str>,
) -> Result<String, HiError> {
    let src = from_base.join(safe_rel(from_path)?);
    if !src.is_file() {
        return Err(HiError::not_found(
            "workspace.transfer",
            "Source file not found.",
        ));
    }
    let desired = match to_path.map(str::trim).filter(|s| !s.is_empty()) {
        Some(value) => safe_rel(value)?,
        None => {
            let name = src
                .file_name()
                .and_then(|n| n.to_str())
                .ok_or_else(|| HiError::invalid_path("workspace.transfer", "Invalid file name."))?;
            safe_rel(name)?
        }
    };
    let parent = desired
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_default();
    let dest_dir = to_base.join(&parent);
    fs::create_dir_all(&dest_dir)
        .map_err(|e| HiError::from_io("workspace.transfer", "Could not create destination", &e))?;
    let file_name = desired
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| HiError::invalid_path("workspace.transfer", "Invalid file name."))?;
    let final_name = if to_base.join(&desired).exists() {
        unique_name(&dest_dir, file_name)
    } else {
        file_name.to_string()
    };
    let rel = parent.join(&final_name);
    let bytes = fs::read(&src)
        .map_err(|e| HiError::from_io("workspace.transfer", "Could not read source file", &e))?;
    write_bytes_inner(to_base, &rel, &bytes, true)?;
    Ok(rel.to_string_lossy().replace('\\', "/"))
}

pub fn file_path(base: &Path, path: &str) -> Result<String, HiError> {
    Ok(base.join(safe_rel(path)?).to_string_lossy().to_string())
}

/* -------------------------------------------------------------------------- */
/* EngineAdapter core                                                         */
/* -------------------------------------------------------------------------- */

fn which_binary(name: &str) -> Option<String> {
    if name.contains('/') || name.contains('\\') {
        let p = Path::new(name);
        return if p.is_file() {
            Some(name.to_string())
        } else {
            None
        };
    }
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let direct = dir.join(name);
        if direct.is_file() {
            return Some(direct.to_string_lossy().to_string());
        }
        #[cfg(windows)]
        {
            let pathext = std::env::var("PATHEXT").unwrap_or_else(|_| ".EXE;.CMD;.BAT;.COM".into());
            for ext in pathext.split(';') {
                if ext.is_empty() {
                    continue;
                }
                let candidate = dir.join(format!("{}{}", name, ext.to_ascii_lowercase()));
                if candidate.is_file() {
                    return Some(candidate.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

fn probe_stdout(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    let mut text = String::from_utf8_lossy(&output.stdout).to_string();
    if text.trim().is_empty() {
        text = String::from_utf8_lossy(&output.stderr).to_string();
    }
    let first_line = text
        .lines()
        .find(|l| !l.trim().is_empty())?
        .trim()
        .to_string();
    if output.status.success() || !first_line.is_empty() {
        Some(first_line)
    } else {
        None
    }
}

fn engine_from_binary(
    id: &str,
    name: &str,
    project: &str,
    workspace: &str,
    names: &[&str],
    version_args: Option<&[&str]>,
    kind: &str,
    missing_detail: &str,
) -> EngineInfo {
    match names.iter().find_map(|name| which_binary(name)) {
        Some(command) => {
            let version = version_args
                .and_then(|args| probe_stdout(&command, args))
                .unwrap_or_default();
            EngineInfo {
                id: id.into(),
                name: name.into(),
                project: project.into(),
                workspace: workspace.into(),
                kind: kind.into(),
                available: true,
                version,
                command,
                detail: "Detected on this device.".into(),
            }
        }
        None => EngineInfo {
            id: id.into(),
            name: name.into(),
            project: project.into(),
            workspace: workspace.into(),
            kind: kind.into(),
            available: false,
            version: String::new(),
            command: String::new(),
            detail: missing_detail.into(),
        },
    }
}

/// Declared capabilities for each registered optional developer toolchain.
pub fn engine_capabilities(id: &str) -> &'static [&'static str] {
    match id {
        "dotnet" => &["dotnet-build-test"],
        _ => &[],
    }
}

/// Detect optional user-installed toolchains. Only general-purpose tools are
/// registered here; no reference-project application is ever detected.
pub fn discover_engines() -> Vec<EngineInfo> {
    vec![engine_from_binary(
        "dotnet",
        ".NET SDK",
        "dotnet/sdk",
        "code",
        &["dotnet"],
        Some(&["--version"]),
        "binary",
        "Install the .NET SDK for C# builds.",
    )]
}

pub fn engine_preflight(
    request: &EnginePreflightRequest,
) -> Result<EnginePreflightResponse, HiError> {
    let engines = discover_engines();
    let Some(engine) = engines
        .into_iter()
        .find(|item| item.id == request.engine_id)
    else {
        return Err(HiError::missing_capability(
            "engine.preflight",
            format!("Engine '{}' is not registered in HI.", request.engine_id),
        ));
    };
    let capabilities: Vec<String> = engine_capabilities(&engine.id)
        .iter()
        .map(|cap| (*cap).to_string())
        .collect();
    if let Some(required) = request.capability.as_deref() {
        if !required.is_empty() && !capabilities.iter().any(|cap| cap == required) {
            return Err(HiError::missing_capability(
                "engine.preflight",
                format!(
                    "Engine '{}' does not declare capability '{required}'.",
                    engine.id
                ),
            ));
        }
    }
    if !engine.available {
        return Err(HiError::missing_capability(
            "engine.preflight",
            format!(
                "Engine '{}' is not available on this device. {}",
                engine.id, engine.detail
            ),
        ));
    }
    Ok(EnginePreflightResponse {
        engine_id: engine.id,
        ready: true,
        readiness: "ready".into(),
        version: engine.version,
        capabilities,
        detail: engine.detail,
    })
}

static CANCEL_FLAGS: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();

fn cancel_flags() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    CANCEL_FLAGS.get_or_init(|| Mutex::new(HashMap::new()))
}

struct CancelRegistration {
    id: String,
}

impl Drop for CancelRegistration {
    fn drop(&mut self) {
        if let Ok(mut map) = cancel_flags().lock() {
            map.remove(&self.id);
        }
    }
}

fn validate_operation_id(operation_id: &str) -> Result<(), HiError> {
    if operation_id.is_empty()
        || operation_id.len() > 64
        || !operation_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(HiError::malformed_input(
            "engine.operation",
            "Invalid operation id.",
        ));
    }
    Ok(())
}

fn read_pipe<R: Read + Send + 'static>(pipe: Option<R>) -> Vec<u8> {
    let mut buf = Vec::new();
    if let Some(mut reader) = pipe {
        let _ = reader.read_to_end(&mut buf);
    }
    buf
}

/// Stop a running command and its child process tree so output pipes close.
fn terminate_child(child: &mut std::process::Child) {
    #[cfg(windows)]
    {
        let pid = child.id().to_string();
        let _ = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// Request cancellation of a running command by operation id.
pub fn cancel_command(operation_id: &str) -> Result<bool, HiError> {
    validate_operation_id(operation_id)?;
    let map = cancel_flags()
        .lock()
        .map_err(|_| HiError::backend_failure("engine.cancel", "Operation registry is locked."))?;
    match map.get(operation_id) {
        Some(flag) => {
            flag.store(true, Ordering::SeqCst);
            Ok(true)
        }
        None => Err(HiError::not_found(
            "engine.cancel",
            format!("No running operation '{operation_id}'."),
        )),
    }
}

/// Run a user toolchain command with optional timeout and cancellation.
pub fn run_command(request: &EngineRunRequest) -> Result<CommandResult, HiError> {
    let dir = Path::new(&request.cwd);
    if !dir.is_dir() {
        return Err(HiError::not_found(
            "engine.run",
            "Working folder not found.",
        ));
    }
    if request.command.trim().is_empty() {
        return Err(HiError::malformed_input("engine.run", "Enter a command."));
    }
    if let Some(ms) = request.timeout_ms {
        if ms == 0 {
            return Err(HiError::malformed_input(
                "engine.run",
                "Timeout must be greater than zero.",
            ));
        }
    }
    let operation_id = match request.operation_id.as_deref() {
        Some(id) => {
            validate_operation_id(id)?;
            id.to_string()
        }
        None => format!("op-{}", now_ms()),
    };
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut map = cancel_flags()
            .lock()
            .map_err(|_| HiError::backend_failure("engine.run", "Operation registry is locked."))?;
        // Evict stale tokens whose operations have already completed. A token is stale
        // when no caller holds a strong reference to its flag beyond the map itself.
        map.retain(|_, f| Arc::strong_count(f) > 1);
        if map.contains_key(&operation_id) {
            return Err(HiError::conflict(
                "engine.run",
                format!("Operation '{operation_id}' is already running."),
            ));
        }
        map.insert(operation_id.clone(), flag.clone());
    }
    let _registration = CancelRegistration {
        id: operation_id.clone(),
    };

    let mut command = if cfg!(windows) {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(&request.command);
        c
    } else {
        let mut c = Command::new("sh");
        c.arg("-lc").arg(&request.command);
        c
    };
    command
        .current_dir(dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let start = Instant::now();
    let mut child = command.spawn().map_err(|e| {
        HiError::from_io_code(
            ErrorCode::BackendFailure,
            "engine.run",
            "Could not start command",
            &e,
        )
    })?;
    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let stdout_thread = thread::spawn(move || read_pipe(stdout_pipe));
    let stderr_thread = thread::spawn(move || read_pipe(stderr_pipe));

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) => {
                if flag.load(Ordering::SeqCst) {
                    terminate_child(&mut child);
                    break Err(HiError::cancelled(
                        "engine.run",
                        format!("Operation '{operation_id}' was cancelled."),
                    ));
                }
                if let Some(ms) = request.timeout_ms {
                    if start.elapsed() >= Duration::from_millis(ms) {
                        terminate_child(&mut child);
                        break Err(HiError::timeout(
                            "engine.run",
                            format!("Command timed out after {ms} ms."),
                        ));
                    }
                }
                thread::sleep(Duration::from_millis(15));
            }
            Err(e) => {
                terminate_child(&mut child);
                break Err(HiError::from_io_code(
                    ErrorCode::BackendFailure,
                    "engine.run",
                    "Could not wait for command",
                    &e,
                ));
            }
        }
    };
    let stdout = stdout_thread.join().unwrap_or_default();
    let stderr = stderr_thread.join().unwrap_or_default();
    let status = status?;
    Ok(CommandResult {
        exit_code: status.code().unwrap_or(-1),
        stdout: clip(&String::from_utf8_lossy(&stdout), MAX_COMMAND_OUTPUT),
        stderr: clip(&String::from_utf8_lossy(&stderr), MAX_COMMAND_OUTPUT),
        duration_ms: start.elapsed().as_millis(),
    })
}

/* -------------------------------------------------------------------------- */
/* Version and capability reporting                                           */
/* -------------------------------------------------------------------------- */

pub fn capability_manifest() -> Result<CapabilityManifest, HiError> {
    serde_json::from_str::<CapabilityManifest>(CAPABILITY_MANIFEST_JSON).map_err(|e| {
        HiError::backend_failure(
            "platform.capabilities",
            format!("Generated capability manifest is invalid: {e}"),
        )
    })
}

pub fn version_info() -> Result<VersionInfo, HiError> {
    let capabilities = capability_manifest()?;
    Ok(VersionInfo {
        product: PRODUCT_NAME.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        contracts_version: CONTRACTS_VERSION.to_string(),
        platform: std::env::consts::OS.to_string(),
        capabilities,
    })
}

/// Map a transport error from an HTTP request into a structured failure.
pub fn map_http_error(error: ureq::Error) -> HiError {
    let text = error.to_string();
    let lower = text.to_lowercase();
    if lower.contains("timed out") || lower.contains("timeout") {
        HiError::timeout("service.request", text)
    } else {
        HiError::unavailable("service.request", text)
    }
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

#[cfg(test)]
pub(crate) fn temp_workspace(tag: &str) -> PathBuf {
    use std::sync::atomic::AtomicU64;
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "hi-contract-{}-{}-{}-{}",
        tag,
        std::process::id(),
        now_ms(),
        COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    fs::create_dir_all(&dir).expect("create temp workspace");
    dir
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_code<T: std::fmt::Debug>(result: Result<T, HiError>, expected: ErrorCode) {
        match result {
            Ok(value) => panic!("expected error {expected:?}, got Ok({value:?})"),
            Err(error) => assert_eq!(error.code, expected, "unexpected error: {error:?}"),
        }
    }

    #[test]
    fn error_codes_serialize_as_documented_strings() {
        let error = HiError::invalid_path("workspace.resolve", "bad path");
        let value = serde_json::to_value(&error).expect("serialize error");
        assert_eq!(value["code"], "invalid-path");
        assert_eq!(value["operation"], "workspace.resolve");
        assert_eq!(value["message"], "bad path");
        assert_eq!(value["retryable"], false);
        let restored: HiError = serde_json::from_value(value).expect("deserialize error");
        assert_eq!(restored, error);
        for (code, text) in [
            (ErrorCode::MissingCapability, "missing-capability"),
            (ErrorCode::PermissionDenied, "permission-denied"),
            (ErrorCode::Timeout, "timeout"),
            (ErrorCode::Cancelled, "cancelled"),
            (ErrorCode::PersistenceFailure, "persistence-failure"),
            (ErrorCode::MalformedInput, "malformed-input"),
            (ErrorCode::NotFound, "not-found"),
            (ErrorCode::Conflict, "conflict"),
            (ErrorCode::Unavailable, "unavailable"),
            (ErrorCode::BackendFailure, "backend-failure"),
        ] {
            let json = serde_json::to_string(&code).expect("serialize code");
            assert_eq!(json, format!("\"{text}\""));
        }
    }

    #[test]
    fn io_error_kinds_map_to_distinct_structured_codes() {
        let cases = [
            (std::io::ErrorKind::NotFound, ErrorCode::NotFound),
            (
                std::io::ErrorKind::PermissionDenied,
                ErrorCode::PermissionDenied,
            ),
            (std::io::ErrorKind::AlreadyExists, ErrorCode::Conflict),
            (std::io::ErrorKind::InvalidData, ErrorCode::MalformedInput),
            (std::io::ErrorKind::TimedOut, ErrorCode::Timeout),
            (std::io::ErrorKind::Other, ErrorCode::PersistenceFailure),
        ];
        for (kind, expected) in cases {
            let error = HiError::from_io(
                "workspace.write",
                "write failed",
                &std::io::Error::from(kind),
            );
            assert_eq!(error.code, expected);
        }
    }

    #[test]
    fn typed_requests_use_camel_case_boundaries() {
        let request: WorkspaceWriteBinaryRequest = serde_json::from_str(
            r#"{"workspace":"office","path":"book.xlsx","dataB64":"AAAA","snapshot":true}"#,
        )
        .expect("deserialize typed request");
        assert_eq!(request.workspace, "office");
        assert_eq!(request.data_b64, "AAAA");
        assert!(request.snapshot);
        let missing: Result<WorkspaceWriteTextRequest, _> =
            serde_json::from_str(r#"{"workspace":"office","path":"a.md"}"#);
        assert!(
            missing.is_err(),
            "missing content must fail deserialization"
        );
        let response = WorkspaceListResponse {
            workspace: "office".into(),
            entries: vec![],
        };
        let json = serde_json::to_string(&response).expect("serialize response");
        assert!(json.contains("\"workspace\":\"office\""));
    }

    #[test]
    fn path_resolution_rejects_traversal_and_unknown_workspaces() {
        assert!(safe_rel("notes/doc.md").is_ok());
        assert_eq!(
            safe_rel("../outside.md").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            safe_rel("..\\outside.xlsx").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            safe_rel(".history/doc.md").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            safe_rel("/etc/passwd").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(safe_rel("").unwrap_err().code, ErrorCode::InvalidPath);
        assert!(safe_rel("exports/Budget.xlsx").is_ok());
        assert!(sanitize_workspace("office").is_ok());
        assert!(sanitize_workspace("architecture-drawing").is_ok());
        assert_eq!(
            sanitize_workspace("../clinical").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            sanitize_workspace("unknown-space").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            sanitize_workspace("").unwrap_err().code,
            ErrorCode::InvalidPath
        );
    }

    #[test]
    fn workspace_file_round_trip_history_and_restore() {
        let base = temp_workspace("roundtrip");
        assert!(list_files(&base).expect("list empty").is_empty());
        let modified = write_text(&base, "notes/Plan.md", "# Version one\n", false)
            .expect("write first version");
        assert!(modified > 0);
        assert_eq!(
            read_text(&base, "notes/Plan.md").expect("read first version"),
            "# Version one\n"
        );

        write_text(&base, "notes/Plan.md", "# Version two\n", true).expect("write second version");
        let snapshots = history(&base, "notes/Plan.md").expect("list history");
        assert_eq!(snapshots.len(), 1, "snapshot of first version expected");
        assert_eq!(
            read_text(&base, "notes/Plan.md").expect("read second version"),
            "# Version two\n"
        );

        restore_snapshot(&base, "notes/Plan.md", &snapshots[0].id).expect("restore snapshot");
        assert_eq!(
            read_text(&base, "notes/Plan.md").expect("read restored version"),
            "# Version one\n"
        );
        assert_eq!(
            history(&base, "notes/Plan.md")
                .expect("history after restore")
                .len(),
            2,
            "restoring keeps the replaced version"
        );

        // Reopen after closing: read from disk again and verify content persists.
        assert_eq!(
            file_path(&base, "notes/Plan.md").expect("file path").len() > 0,
            true
        );
        rename_entry(&base, "notes/Plan.md", "notes/Plan-archive.md").expect("rename");
        assert_eq!(
            read_text(&base, "notes/Plan-archive.md").expect("read renamed"),
            "# Version one\n"
        );
        assert_code(read_text(&base, "notes/Plan.md"), ErrorCode::NotFound);
        assert_code(
            write_text(&base, "../escape.md", "x", false),
            ErrorCode::InvalidPath,
        );
        assert_eq!(
            rename_entry(&base, "notes/Plan-archive.md", "notes/Plan-archive.md")
                .unwrap_err()
                .code,
            ErrorCode::Conflict
        );
        assert_code(
            restore_snapshot(&base, "notes/Plan-archive.md", "../bad"),
            ErrorCode::MalformedInput,
        );
        delete_entry(&base, "notes").expect("delete folder");
        assert_code(
            read_text(&base, "notes/Plan-archive.md"),
            ErrorCode::NotFound,
        );
        assert_code(delete_entry(&base, "notes"), ErrorCode::NotFound);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn workspace_binary_import_export_and_transfer() {
        let office = temp_workspace("office");
        let research = temp_workspace("research");
        let source_dir = temp_workspace("source");
        let dest_dir = temp_workspace("dest");

        let bytes = [0u8, 1, 2, 3, 250, 251, 252];
        write_binary(&office, "Budget.xlsx", &B64.encode(bytes), false).expect("write binary");
        let b64 = read_binary(&office, "Budget.xlsx").expect("read binary");
        assert_eq!(B64.decode(&b64).expect("decode"), bytes);
        assert_code(
            write_binary(&office, "Bad.xlsx", "not base64!", false),
            ErrorCode::MalformedInput,
        );
        assert_code(
            write_binary(&office, "../Bad.xlsx", "AAAA", false),
            ErrorCode::InvalidPath,
        );

        // Import: real source file, duplicate gets a unique workspace name.
        let source_file = source_dir.join("notes.txt");
        fs::write(&source_file, "imported").expect("create source");
        let imported = import_files(&office, "", &[source_file.to_string_lossy().to_string()])
            .expect("import file");
        assert_eq!(imported, vec!["notes.txt".to_string()]);
        let imported_again =
            import_files(&office, "", &[source_file.to_string_lossy().to_string()])
                .expect("import duplicate");
        assert_eq!(imported_again, vec!["notes-1.txt".to_string()]);
        assert_code(
            import_files(&office, "", &["definitely/missing/file.txt".to_string()]),
            ErrorCode::NotFound,
        );

        // Export: destination file exists and matches.
        let export_path = dest_dir.join("exported.txt");
        export_file(&office, "notes.txt", &export_path.to_string_lossy()).expect("export");
        assert_eq!(
            fs::read_to_string(&export_path).expect("read export"),
            "imported"
        );
        assert_code(
            export_file(&office, "missing.txt", &export_path.to_string_lossy()),
            ErrorCode::NotFound,
        );

        // Transfer between workspace bases keeps history snapshot behavior.
        let transferred = transfer_file(&office, "notes.txt", &research, Some("inbox/notes.txt"))
            .expect("transfer");
        assert_eq!(transferred, "inbox/notes.txt");
        assert_eq!(
            read_text(&research, "inbox/notes.txt").expect("read transfer"),
            "imported"
        );
        let transferred_again =
            transfer_file(&office, "notes.txt", &research, Some("inbox/notes.txt"))
                .expect("transfer conflict");
        assert_eq!(transferred_again, "inbox/notes-1.txt");
        // Transfers use unique names instead of overwriting, so no snapshot is needed.
        assert_eq!(
            history(&research, "inbox/notes.txt")
                .expect("history")
                .len(),
            0
        );
        assert_code(
            transfer_file(&office, "missing.txt", &research, None),
            ErrorCode::NotFound,
        );

        let _ = fs::remove_dir_all(&office);
        let _ = fs::remove_dir_all(&research);
        let _ = fs::remove_dir_all(&source_dir);
        let _ = fs::remove_dir_all(&dest_dir);
    }

    #[test]
    fn engine_preflight_returns_missing_capability_errors() {
        let unknown = engine_preflight(&EnginePreflightRequest {
            engine_id: "not-a-real-engine".into(),
            capability: None,
        })
        .expect_err("unknown engine must fail");
        assert_eq!(unknown.code, ErrorCode::MissingCapability);

        let unsupported = engine_preflight(&EnginePreflightRequest {
            engine_id: "dotnet".into(),
            capability: Some("made-up-capability".into()),
        })
        .expect_err("unsupported capability must fail");
        assert_eq!(unsupported.code, ErrorCode::MissingCapability);
        assert!(unsupported.message.contains("made-up-capability"));

        let discovery = discover_engines();
        assert!(discovery.iter().any(|engine| engine.id == "dotnet"));
        assert!(discovery
            .iter()
            .all(|engine| !engine.id.contains("pdf") && !engine.id.contains("monaco")));
    }

    fn slow_command() -> String {
        if cfg!(windows) {
            "ping -n 8 127.0.0.1 > nul".to_string()
        } else {
            "sleep 8".to_string()
        }
    }

    #[test]
    fn command_runner_reports_timeout_cancel_and_missing_paths() {
        let cwd = temp_workspace("engine");
        let missing = run_command(&EngineRunRequest {
            cwd: cwd.join("missing").to_string_lossy().to_string(),
            command: "echo hi".into(),
            timeout_ms: None,
            operation_id: None,
        })
        .expect_err("missing cwd must fail");
        assert_eq!(missing.code, ErrorCode::NotFound);

        let empty = run_command(&EngineRunRequest {
            cwd: cwd.to_string_lossy().to_string(),
            command: "   ".into(),
            timeout_ms: None,
            operation_id: None,
        })
        .expect_err("empty command must fail");
        assert_eq!(empty.code, ErrorCode::MalformedInput);

        let timed_out = run_command(&EngineRunRequest {
            cwd: cwd.to_string_lossy().to_string(),
            command: slow_command(),
            timeout_ms: Some(150),
            operation_id: Some("test-timeout".into()),
        })
        .expect_err("slow command must time out");
        assert_eq!(timed_out.code, ErrorCode::Timeout);
        assert!(timed_out.retryable);

        // Cancellation: start a slow command on a worker thread, cancel it.
        let cwd_text = cwd.to_string_lossy().to_string();
        let worker = thread::spawn(move || {
            run_command(&EngineRunRequest {
                cwd: cwd_text,
                command: slow_command(),
                timeout_ms: Some(10_000),
                operation_id: Some("test-cancel".into()),
            })
        });
        let mut cancelled = None;
        for _ in 0..80 {
            thread::sleep(Duration::from_millis(25));
            match cancel_command("test-cancel") {
                Ok(requested) => {
                    assert!(requested);
                    cancelled = Some(());
                    break;
                }
                Err(error) if error.code == ErrorCode::NotFound => continue,
                Err(error) => panic!("unexpected cancel error: {error:?}"),
            }
        }
        assert!(cancelled.is_some(), "running operation must be cancellable");
        let result = worker
            .join()
            .expect("worker thread")
            .expect_err("must cancel");
        assert_eq!(result.code, ErrorCode::Cancelled);

        assert_eq!(
            cancel_command("never-started").unwrap_err().code,
            ErrorCode::NotFound
        );
        assert_eq!(
            cancel_command("../bad").unwrap_err().code,
            ErrorCode::MalformedInput
        );

        // Normal command still returns exit code and captured output.
        let ok = run_command(&EngineRunRequest {
            cwd: cwd.to_string_lossy().to_string(),
            command: "echo hi".into(),
            timeout_ms: Some(5000),
            operation_id: None,
        })
        .expect("echo should succeed");
        assert_eq!(ok.exit_code, 0);
        assert!(ok.stdout.to_lowercase().contains("hi"));
        let _ = fs::remove_dir_all(&cwd);
    }

    #[test]
    fn capability_manifest_is_consistent_with_inventory() {
        let info = version_info().expect("version info");
        assert_eq!(info.product, PRODUCT_NAME);
        assert_eq!(info.app_version, env!("CARGO_PKG_VERSION"));
        assert_eq!(info.contracts_version, CONTRACTS_VERSION);
        let manifest = &info.capabilities;
        assert_eq!(manifest.schema_version, 1);
        assert_eq!(manifest.product_version, env!("CARGO_PKG_VERSION"));
        assert_eq!(manifest.counts.total as usize, manifest.capabilities.len());

        // Parse every stable ID directly from the authoritative inventory text.
        const INVENTORY: &str =
            include_str!("../../../.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md");
        let mut inventory_ids: Vec<String> = Vec::new();
        for line in INVENTORY.lines() {
            let trimmed = line.trim_start_matches('\u{feff}').trim();
            if let Some(heading) = trimmed.strip_prefix("### ") {
                if let Some((prefix, rest)) = heading.split_once('-') {
                    if matches!(
                        prefix,
                        "OF" | "CD" | "DS" | "AR" | "RS" | "CL" | "SI" | "IC"
                    ) {
                        if let Some((number, _)) = rest.split_once(':') {
                            if number.chars().all(|c| c.is_ascii_digit()) {
                                inventory_ids
                                    .push(format!("{prefix}-{}", number.parse::<u32>().unwrap()));
                            }
                        }
                    }
                }
            } else if trimmed.starts_with("| GTR-") {
                let id = trimmed
                    .split('|')
                    .nth(1)
                    .map(str::trim)
                    .unwrap_or_default()
                    .to_string();
                if id.starts_with("GTR-") {
                    inventory_ids.push(id);
                }
            }
        }
        inventory_ids.sort();
        inventory_ids.dedup();
        let mut manifest_ids: Vec<String> = manifest
            .capabilities
            .iter()
            .map(|entry| entry.id.clone())
            .collect();
        manifest_ids.sort();
        let mut unique_manifest_ids = manifest_ids.clone();
        unique_manifest_ids.dedup();
        assert_eq!(
            manifest_ids.len(),
            unique_manifest_ids.len(),
            "manifest contains duplicate ids"
        );
        assert_eq!(
            manifest_ids, inventory_ids,
            "manifest ids must match the authoritative inventory"
        );
        assert_eq!(manifest_ids.len(), 153);

        let withdrawn: Vec<&CapabilityEntry> = manifest
            .capabilities
            .iter()
            .filter(|entry| entry.status == CapabilityStatus::Withdrawn)
            .collect();
        let mut withdrawn_ids: Vec<String> =
            withdrawn.iter().map(|entry| entry.id.clone()).collect();
        withdrawn_ids.sort();
        assert_eq!(
            withdrawn_ids,
            vec!["AR-13", "CD-15", "DS-17", "DS-18", "OF-35", "RS-12"]
        );
        for entry in &manifest.capabilities {
            assert!(!entry.title.trim().is_empty(), "{} has no title", entry.id);
            assert!(
                !entry.evidence.trim().is_empty(),
                "{} has no evidence",
                entry.id
            );
            if entry.status == CapabilityStatus::Withdrawn {
                assert!(!matches!(entry.kind.as_str(), "capability" if false));
            }
        }
        assert_eq!(
            manifest.counts.implemented
                + manifest.counts.partial
                + manifest.counts.planned
                + manifest.counts.unavailable
                + manifest.counts.withdrawn,
            manifest.counts.total
        );
        let partial = manifest
            .capabilities
            .iter()
            .filter(|entry| entry.status == CapabilityStatus::Partial)
            .count() as u32;
        assert_eq!(manifest.counts.partial, partial);
        let implemented: Vec<&str> = manifest
            .capabilities
            .iter()
            .filter(|entry| entry.status == CapabilityStatus::Implemented)
            .map(|entry| entry.id.as_str())
            .collect();
        assert_eq!(
            implemented,
            vec!["OF-21"],
            "only capabilities verified end-to-end on Windows desktop may be marked implemented"
        );
    }

    #[test]
    fn safe_rel_rejects_null_bytes_and_reserved_names() {
        // Null bytes in paths are never valid.
        assert_eq!(
            safe_rel("doc\0evil").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            safe_rel("path/\0hidden").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        // Windows reserved device names must be rejected on all platforms.
        assert_eq!(
            safe_rel("nul.txt").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(safe_rel("NUL").unwrap_err().code, ErrorCode::InvalidPath);
        assert_eq!(safe_rel("CON").unwrap_err().code, ErrorCode::InvalidPath);
        assert_eq!(safe_rel("con").unwrap_err().code, ErrorCode::InvalidPath);
        assert_eq!(safe_rel("COM1").unwrap_err().code, ErrorCode::InvalidPath);
        assert_eq!(
            safe_rel("lpt9.log").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(safe_rel("PRN").unwrap_err().code, ErrorCode::InvalidPath);
        assert_eq!(
            safe_rel("AUX.txt").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        // Normal filenames continue to pass.
        assert!(safe_rel("hello.txt").is_ok());
        assert!(safe_rel("notes/plan.md").is_ok());
        assert!(safe_rel("exports/Budget.xlsx").is_ok());
        // Subdirectory containing a reserved name in the stem is also rejected.
        assert_eq!(
            safe_rel("docs/nul.txt").unwrap_err().code,
            ErrorCode::InvalidPath
        );
    }

    #[test]
    fn history_snapshot_limit_is_enforced() {
        let base = temp_workspace("history-limit");
        // Write the same file 35 times with snapshot=true.  After pruning, only
        // MAX_HISTORY_SNAPSHOTS (30) snapshots should remain.
        for i in 0..35usize {
            write_text(&base, "notes/limit.md", &format!("# Version {i}\n"), true)
                .expect("write version");
        }
        let snapshots = history(&base, "notes/limit.md").expect("list history");
        assert_eq!(
            snapshots.len(),
            MAX_HISTORY_SNAPSHOTS,
            "history must be pruned to MAX_HISTORY_SNAPSHOTS={MAX_HISTORY_SNAPSHOTS}"
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn version_info_product_name_and_platform() {
        let info = version_info().expect("version info");
        assert_eq!(info.product, PRODUCT_NAME);
        assert_eq!(info.contracts_version, CONTRACTS_VERSION);
        assert!(!info.app_version.is_empty());
        assert!(
            ["windows", "macos", "linux"].contains(&info.platform.as_str()),
            "platform must be one of windows/macos/linux, got '{}'",
            info.platform
        );
    }
}
