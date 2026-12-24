use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Manager;

const HISTORY_ROOT: &str = ".history";
const MAX_HISTORY_SNAPSHOTS: usize = 30;
const MAX_PROCESS_OUTPUT: usize = 200_000;

static ACTIVE_OPERATIONS: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();

fn active_operations() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    ACTIVE_OPERATIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn copy_dir_all(src: &Path, dst: &Path) -> std::io::Result<()> {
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

fn repo_root() -> PathBuf {
    if let Ok(path) = std::env::var("HI_REPO_ROOT") {
        return PathBuf::from(path);
    }
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let resolved = manifest
        .join("..")
        .join("..")
        .canonicalize()
        .unwrap_or_else(|_| manifest.join("..").join(".."));
    // Windows canonicalize() returns a verbatim path (\\?\C:\...). Some
    // engines, notably the JVM used for Synthea, cannot open files through
    // that prefix, so strip it for normal use.
    #[cfg(windows)]
    {
        let text = resolved.to_string_lossy();
        if let Some(stripped) = text.strip_prefix(r"\\?\") {
            return PathBuf::from(stripped);
        }
    }
    resolved
}

fn sanitize_workspace(workspace: &str) -> Result<String, String> {
    if workspace.is_empty()
        || workspace.len() > 64
        || !workspace
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid workspace id.".into());
    }
    Ok(workspace.to_string())
}

fn sanitize_label(label: &str) -> Result<String, String> {
    if label.is_empty()
        || label.len() > 80
        || !label
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err("Invalid name. Use letters, numbers, dash, underscore or dot.".into());
    }
    Ok(label.to_string())
}

fn safe_rel(path: &str) -> Result<PathBuf, String> {
    let normalized = path.replace('\\', "/");
    let p = Path::new(&normalized);
    if p.is_absolute() {
        return Err("Absolute paths are not allowed here.".into());
    }
    let mut out = PathBuf::new();
    for component in p.components() {
        match component {
            Component::Normal(part) => {
                let name = part.to_string_lossy();
                if name == HISTORY_ROOT || name.is_empty() {
                    return Err("Reserved or invalid path.".into());
                }
                out.push(part);
            }
            Component::CurDir => {}
            _ => return Err("Invalid path.".into()),
        }
    }
    if out.as_os_str().is_empty() {
        return Err("Path is empty.".into());
    }
    Ok(out)
}

fn safe_operation_id(operation_id: &str) -> Result<(), String> {
    if operation_id.is_empty()
        || operation_id.len() > 100
        || !operation_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid engine operation id.".into());
    }
    Ok(())
}

fn resolve_workspace_file(workspace_root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    let root = workspace_root
        .canonicalize()
        .map_err(|e| format!("Could not resolve workspace folder: {e}"))?;
    let rel = safe_rel(relative_path)?;
    let file = root
        .join(rel)
        .canonicalize()
        .map_err(|e| format!("Workspace file was not found: {e}"))?;
    if !file.starts_with(&root) {
        return Err("Workspace file resolves outside the HI workspace.".into());
    }
    if !file.is_file() {
        return Err("Choose a file in the HI workspace.".into());
    }
    Ok(file)
}

struct OperationRegistration(String);

impl Drop for OperationRegistration {
    fn drop(&mut self) {
        if let Ok(mut active) = active_operations().lock() {
            active.remove(&self.0);
        }
    }
}

fn read_capped(mut stream: impl Read, limit: usize) -> Vec<u8> {
    let mut captured = Vec::with_capacity(limit.min(16_384));
    let mut chunk = [0u8; 8_192];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(read) => {
                let remaining = limit.saturating_sub(captured.len());
                if remaining > 0 {
                    captured.extend_from_slice(&chunk[..read.min(remaining)]);
                }
            }
        }
    }
    captured
}

fn run_managed_process(
    operation_id: &str,
    command: &mut Command,
    timeout: Duration,
) -> Result<Output, String> {
    safe_operation_id(operation_id)?;
    let cancelled = Arc::new(AtomicBool::new(false));
    {
        let mut active = active_operations()
            .lock()
            .map_err(|_| "Engine operation registry is unavailable.".to_string())?;
        if active.contains_key(operation_id) {
            return Err("An engine operation with this id is already running.".into());
        }
        active.insert(operation_id.to_string(), Arc::clone(&cancelled));
    }
    let _registration = OperationRegistration(operation_id.to_string());

    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start engine process: {e}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Could not capture engine output.".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Could not capture engine error output.".to_string())?;
    let stdout_reader = thread::spawn(move || read_capped(stdout, MAX_PROCESS_OUTPUT));
    let stderr_reader = thread::spawn(move || read_capped(stderr, MAX_PROCESS_OUTPUT));
    let started = Instant::now();

    let status = loop {
        if cancelled.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            break Err("Engine operation was cancelled.".to_string());
        }
        if started.elapsed() >= timeout {
            let _ = child.kill();
            let _ = child.wait();
            break Err(format!(
                "Engine operation timed out after {} seconds.",
                timeout.as_secs()
            ));
        }
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) => thread::sleep(Duration::from_millis(40)),
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                break Err(format!("Could not monitor engine process: {e}"));
            }
        }
    };
    let stdout = stdout_reader.join().unwrap_or_default();
    let stderr = stderr_reader.join().unwrap_or_default();
    let status = status?;
    Ok(Output {
        status,
        stdout,
        stderr,
    })
}

fn request_operation_cancel(operation_id: &str) -> Result<bool, String> {
    safe_operation_id(operation_id)?;
    let active = active_operations()
        .lock()
        .map_err(|_| "Engine operation registry is unavailable.".to_string())?;
    if let Some(cancelled) = active.get(operation_id) {
        cancelled.store(true, Ordering::Relaxed);
        Ok(true)
    } else {
        Ok(false)
    }
}

fn workspaces_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("HI")
        .join("workspaces");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn workspace_dir(app: &tauri::AppHandle, workspace: &str) -> Result<PathBuf, String> {
    let ws = sanitize_workspace(workspace)?;
    let dir = workspaces_root(app)?.join(ws);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppPaths {
    data_dir: String,
    repo_root: String,
    platform: String,
    desktop: bool,
}

#[tauri::command]
fn app_paths(app: tauri::AppHandle) -> Result<AppPaths, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("HI");
    Ok(AppPaths {
        data_dir: dir.to_string_lossy().to_string(),
        repo_root: repo_root().to_string_lossy().to_string(),
        platform: std::env::consts::OS.to_string(),
        desktop: true,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileEntry {
    path: String,
    name: String,
    is_dir: bool,
    size: u64,
    modified: u64,
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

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

#[tauri::command]
fn list_workspace_files(
    app: tauri::AppHandle,
    workspace: String,
) -> Result<Vec<FileEntry>, String> {
    let base = workspace_dir(&app, &workspace)?;
    let mut out = Vec::new();
    walk_workspace(&base, &base, &mut out, 0).map_err(|e| e.to_string())?;
    Ok(out)
}

#[tauri::command]
fn read_workspace_text(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<String, String> {
    let base = workspace_dir(&app, &workspace)?;
    let target = base.join(safe_rel(&path)?);
    fs::read_to_string(&target).map_err(|e| format!("Could not read {path}: {e}"))
}

#[tauri::command]
fn read_workspace_binary(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<String, String> {
    let base = workspace_dir(&app, &workspace)?;
    let target = base.join(safe_rel(&path)?);
    let bytes = fs::read(&target).map_err(|e| format!("Could not read {path}: {e}"))?;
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

fn snapshot_if_needed(base: &Path, rel: &Path, target: &Path) -> Result<(), String> {
    if !target.is_file() {
        return Ok(());
    }
    let hdir = history_dir(base, rel);
    fs::create_dir_all(&hdir).map_err(|e| e.to_string())?;
    let snapshot = hdir.join(format!("{:013}", now_ms()));
    fs::copy(target, snapshot).map_err(|e| e.to_string())?;
    prune_history(&hdir);
    Ok(())
}

fn write_bytes_inner(base: &Path, rel: &Path, bytes: &[u8], snapshot: bool) -> Result<u64, String> {
    let target = base.join(rel);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if snapshot {
        snapshot_if_needed(base, rel, &target)?;
    }
    fs::write(&target, bytes).map_err(|e| e.to_string())?;
    Ok(now_ms())
}

#[tauri::command]
fn write_workspace_text(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
    content: String,
    snapshot: bool,
) -> Result<u64, String> {
    let base = workspace_dir(&app, &workspace)?;
    let rel = safe_rel(&path)?;
    write_bytes_inner(&base, &rel, content.as_bytes(), snapshot)
}

#[tauri::command]
fn write_workspace_binary(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
    data_b64: String,
    snapshot: bool,
) -> Result<u64, String> {
    let base = workspace_dir(&app, &workspace)?;
    let rel = safe_rel(&path)?;
    let bytes = B64.decode(data_b64).map_err(|e| e.to_string())?;
    write_bytes_inner(&base, &rel, &bytes, snapshot)
}

#[tauri::command]
fn create_workspace_folder(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<(), String> {
    let base = workspace_dir(&app, &workspace)?;
    let target = base.join(safe_rel(&path)?);
    fs::create_dir_all(&target).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_workspace_entry(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<(), String> {
    let base = workspace_dir(&app, &workspace)?;
    let rel = safe_rel(&path)?;
    let target = base.join(&rel);
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| e.to_string())?;
    } else if target.is_file() {
        fs::remove_file(&target).map_err(|e| e.to_string())?;
    }
    let shadow = history_dir(&base, &rel);
    if shadow.exists() {
        let _ = fs::remove_dir_all(&shadow);
    }
    Ok(())
}

#[tauri::command]
fn rename_workspace_entry(
    app: tauri::AppHandle,
    workspace: String,
    from: String,
    to: String,
) -> Result<(), String> {
    let base = workspace_dir(&app, &workspace)?;
    let src = base.join(safe_rel(&from)?);
    let rel_to = safe_rel(&to)?;
    let dst = base.join(&rel_to);
    if dst.exists() {
        return Err("A file or folder with that name already exists.".into());
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(&src, &dst).map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    id: String,
    modified: u64,
    size: u64,
}

#[tauri::command]
fn list_workspace_history(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<Vec<Snapshot>, String> {
    let base = workspace_dir(&app, &workspace)?;
    let rel = safe_rel(&path)?;
    let hdir = history_dir(&base, &rel);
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

#[tauri::command]
fn restore_workspace_snapshot(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
    id: String,
) -> Result<(), String> {
    let base = workspace_dir(&app, &workspace)?;
    let rel = safe_rel(&path)?;
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Invalid snapshot id.".into());
    }
    let snapshot = history_dir(&base, &rel).join(&id);
    if !snapshot.is_file() {
        return Err("Snapshot not found.".into());
    }
    let target = base.join(&rel);
    // Keep the current version before restoring, so a restore can also be undone.
    snapshot_if_needed(&base, &rel, &target)?;
    let bytes = fs::read(&snapshot).map_err(|e| e.to_string())?;
    write_bytes_inner(&base, &rel, &bytes, false)?;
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

#[tauri::command]
fn import_into_workspace(
    app: tauri::AppHandle,
    workspace: String,
    dest_dir: String,
    source_paths: Vec<String>,
) -> Result<Vec<String>, String> {
    let base = workspace_dir(&app, &workspace)?;
    let dest_rel = if dest_dir.trim().is_empty() || dest_dir == "." {
        PathBuf::new()
    } else {
        safe_rel(&dest_dir)?
    };
    let dest = base.join(&dest_rel);
    fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
    let mut imported = Vec::new();
    for source in source_paths {
        let src = Path::new(&source);
        if !src.is_file() {
            continue;
        }
        let Some(name) = src.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let target_name = unique_name(&dest, name);
        fs::copy(src, dest.join(&target_name)).map_err(|e| e.to_string())?;
        let rel = dest_rel
            .join(&target_name)
            .to_string_lossy()
            .replace('\\', "/");
        imported.push(rel);
    }
    Ok(imported)
}

#[tauri::command]
fn export_from_workspace(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
    dest_path: String,
) -> Result<(), String> {
    let base = workspace_dir(&app, &workspace)?;
    let src = base.join(safe_rel(&path)?);
    if !src.is_file() {
        return Err("Source file not found.".into());
    }
    let dest = Path::new(&dest_path);
    if let Some(parent) = dest.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::copy(&src, dest).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn transfer_workspace_file(
    app: tauri::AppHandle,
    from_workspace: String,
    from_path: String,
    to_workspace: String,
    to_path: Option<String>,
) -> Result<String, String> {
    let from_base = workspace_dir(&app, &from_workspace)?;
    let to_base = workspace_dir(&app, &to_workspace)?;
    let src = from_base.join(safe_rel(&from_path)?);
    if !src.is_file() {
        return Err("Source file not found.".into());
    }
    let desired = match to_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(value) => safe_rel(value)?,
        None => {
            let name = src
                .file_name()
                .and_then(|n| n.to_str())
                .ok_or_else(|| "Invalid file name.".to_string())?;
            safe_rel(name)?
        }
    };
    let parent = desired
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_default();
    let dest_dir = to_base.join(&parent);
    fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    let file_name = desired
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid file name.".to_string())?;
    let final_name = if desired.exists() {
        unique_name(&dest_dir, file_name)
    } else {
        file_name.to_string()
    };
    let rel = parent.join(&final_name);
    let bytes = fs::read(&src).map_err(|e| format!("Could not read source file: {e}"))?;
    write_bytes_inner(&to_base, &rel, &bytes, true)?;
    Ok(rel.to_string_lossy().replace('\\', "/"))
}

#[tauri::command]
fn workspace_file_path(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<String, String> {
    let base = workspace_dir(&app, &workspace)?;
    Ok(base.join(safe_rel(&path)?).to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AbsEntry {
    path: String,
    name: String,
    is_dir: bool,
    size: u64,
    modified: u64,
}

#[tauri::command]
fn list_abs_dir(path: String) -> Result<Vec<AbsEntry>, String> {
    let dir = Path::new(&path);
    let mut out = Vec::new();
    let entries = fs::read_dir(dir).map_err(|e| format!("Could not open folder: {e}"))?;
    for entry in entries.filter_map(|e| e.ok()) {
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".git" {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        let p = entry.path();
        out.push(AbsEntry {
            path: p.to_string_lossy().to_string(),
            name,
            is_dir: meta.is_dir(),
            size: if meta.is_dir() { 0 } else { meta.len() },
            modified: modified_ms(&meta),
        });
        if out.len() >= 3000 {
            break;
        }
    }
    out.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

#[tauri::command]
fn read_abs_text(path: String) -> Result<String, String> {
    let meta = fs::metadata(&path).map_err(|e| format!("Could not open file: {e}"))?;
    if meta.len() > 5 * 1024 * 1024 {
        return Err("File is larger than 5 MB. Open it in an external editor.".into());
    }
    fs::read_to_string(&path).map_err(|e| format!("File is not readable as text: {e}"))
}

#[tauri::command]
fn write_abs_text(path: String, content: String) -> Result<u64, String> {
    fs::write(&path, content).map_err(|e| format!("Could not save file: {e}"))?;
    Ok(now_ms())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitChange {
    status: String,
    path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitCommit {
    hash: String,
    subject: String,
    date: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitInfo {
    is_repo: bool,
    branch: String,
    changes: Vec<GitChange>,
    commits: Vec<GitCommit>,
}

fn git_output(dir: &str, args: &[&str]) -> Option<String> {
    let output = Command::new("git")
        .arg("-c")
        .arg("core.longpaths=true")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

#[tauri::command]
fn git_info(path: String) -> Result<GitInfo, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    let Some(branch) = git_output(&path, &["rev-parse", "--abbrev-ref", "HEAD"]) else {
        return Ok(GitInfo {
            is_repo: false,
            branch: String::new(),
            changes: Vec::new(),
            commits: Vec::new(),
        });
    };
    let branch = branch.trim().to_string();
    let mut changes = Vec::new();
    if let Some(status) = git_output(&path, &["status", "--short", "--untracked-files=no"]) {
        for line in status.lines().take(250) {
            if line.len() < 4 {
                continue;
            }
            let code = line[..2].trim().to_string();
            let file_path = line[3..].to_string();
            changes.push(GitChange {
                status: code,
                path: file_path,
            });
        }
    }
    let mut commits = Vec::new();
    if let Some(log) = git_output(
        &path,
        &[
            "log",
            "-n",
            "25",
            "--date=short",
            "--pretty=format:%h%x1f%s%x1f%ad",
        ],
    ) {
        for line in log.lines() {
            let mut parts = line.splitn(3, '\u{1f}');
            let hash = parts.next().unwrap_or("").to_string();
            let subject = parts.next().unwrap_or("").to_string();
            let date = parts.next().unwrap_or("").to_string();
            if !hash.is_empty() {
                commits.push(GitCommit {
                    hash,
                    subject,
                    date,
                });
            }
        }
    }
    Ok(GitInfo {
        is_repo: true,
        branch,
        changes,
        commits,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CommandResult {
    exit_code: i32,
    stdout: String,
    stderr: String,
    duration_ms: u128,
}

fn clip(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n… output clipped at {} bytes", &text[..end], max)
}

fn git_run(dir: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .arg("-c")
        .arg("core.longpaths=true")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .output()
        .map_err(|e| format!("Could not run git: {e}"))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let out = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Err(if err.is_empty() { out } else { err });
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[tauri::command]
fn git_stage_all(path: String) -> Result<(), String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    git_run(&path, &["add", "-A"])?;
    Ok(())
}

#[tauri::command]
fn git_commit(path: String, message: String) -> Result<String, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err("Enter a commit message.".into());
    }
    git_run(&path, &["commit", "-m", trimmed])?;
    Ok(git_run(&path, &["log", "-1", "--oneline"])
        .unwrap_or_else(|_| "Committed".into())
        .trim()
        .to_string())
}

#[tauri::command]
fn git_diff(path: String, staged: bool) -> Result<String, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    let mut args = vec!["diff", "--no-color"];
    if staged {
        args.push("--cached");
    }
    let diff = git_run(&path, &args)?;
    Ok(clip(&diff, 120_000))
}

#[tauri::command]
fn git_branches(path: String) -> Result<Vec<String>, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    let out = git_run(&path, &["branch", "--format=%(refname:short)"])?;
    Ok(out
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect())
}

fn validate_branch_name(path: &str, name: &str) -> Result<(), String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Enter a branch name.".into());
    }
    git_run(path, &["check-ref-format", "--branch", trimmed])?;
    Ok(())
}

#[tauri::command]
fn git_create_branch(path: String, name: String) -> Result<String, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    let trimmed = name.trim();
    validate_branch_name(&path, trimmed)?;
    git_run(&path, &["checkout", "-b", trimmed])?;
    Ok(git_run(&path, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_else(|_| trimmed.to_string())
        .trim()
        .to_string())
}

#[tauri::command]
fn git_switch_branch(path: String, name: String) -> Result<String, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Err("Folder not found.".into());
    }
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Choose a branch.".into());
    }
    git_run(&path, &["checkout", trimmed])?;
    Ok(git_run(&path, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_else(|_| trimmed.to_string())
        .trim()
        .to_string())
}

#[tauri::command]
fn run_command(cwd: String, command: String) -> Result<CommandResult, String> {
    let dir = Path::new(&cwd);
    if !dir.is_dir() {
        return Err("Working folder not found.".into());
    }
    if command.trim().is_empty() {
        return Err("Enter a command.".into());
    }
    let start = Instant::now();
    let output = if cfg!(windows) {
        Command::new("cmd")
            .arg("/C")
            .arg(&command)
            .current_dir(dir)
            .output()
    } else {
        Command::new("sh")
            .arg("-lc")
            .arg(&command)
            .current_dir(dir)
            .output()
    }
    .map_err(|e| format!("Could not run command: {e}"))?;
    Ok(CommandResult {
        exit_code: output.status.code().unwrap_or(-1),
        stdout: clip(&String::from_utf8_lossy(&output.stdout), 200_000),
        stderr: clip(&String::from_utf8_lossy(&output.stderr), 200_000),
        duration_ms: start.elapsed().as_millis(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EngineInfo {
    id: String,
    name: String,
    project: String,
    workspace: String,
    kind: String,
    available: bool,
    version: String,
    command: String,
    detail: String,
}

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

fn find_binary(names: &[&str], absolute: &[&str]) -> Option<String> {
    for name in names {
        if let Some(found) = which_binary(name) {
            return Some(found);
        }
    }
    for path in absolute {
        if Path::new(path).is_file() {
            return Some(path.to_string());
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

fn find_sculta_binary() -> Option<String> {
    if let Ok(path) = std::env::var("HI_SCULTA_BIN") {
        if Path::new(&path).is_file() {
            return Some(path);
        }
    }
    if let Some(found) = which_binary("sculta") {
        return Some(found);
    }
    let root = repo_root().join("projects/design/sculta");
    let exe = if cfg!(windows) {
        "sculta.exe"
    } else {
        "sculta"
    };
    for profile in ["release", "debug"] {
        let candidate = root.join("target").join(profile).join(exe);
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }
    None
}

fn engine_from_binary(
    id: &str,
    name: &str,
    project: &str,
    workspace: &str,
    names: &[&str],
    absolute: &[&str],
    version_args: Option<&[&str]>,
    kind: &str,
    missing_detail: &str,
) -> EngineInfo {
    match find_binary(names, absolute) {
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

fn engine_python_module(id: &str, name: &str, workspace: &str, module: &str) -> EngineInfo {
    let python = which_binary("python").unwrap_or_else(|| "python".to_string());
    let script = format!(
        "import {m}; print(getattr({m}, 'version', getattr({m}, '__version__', 'detected')))",
        m = module
    );
    let probed = probe_stdout(&python, &["-c", &script]);
    match probed {
        Some(version) => EngineInfo {
            id: id.into(),
            name: name.into(),
            project: if module == "ifcopenshell" {
                "IfcOpenShell/IfcOpenShell".into()
            } else {
                "mcneel/rhino3dm".into()
            },
            workspace: workspace.into(),
            kind: "python".into(),
            available: true,
            version,
            command: python.clone(),
            detail: format!("Python module '{module}' is importable."),
        },
        None => EngineInfo {
            id: id.into(),
            name: name.into(),
            project: if module == "ifcopenshell" {
                "IfcOpenShell/IfcOpenShell".into()
            } else {
                "mcneel/rhino3dm".into()
            },
            workspace: workspace.into(),
            kind: "python".into(),
            available: false,
            version: String::new(),
            command: python,
            detail: format!("Install with: python -m pip install {module}"),
        },
    }
}

#[tauri::command]
fn detect_engines(app: tauri::AppHandle) -> Vec<EngineInfo> {
    let mut out = Vec::new();
    let root = repo_root();

    // Bundled engines (no external install needed).
    let drawio_index = root.join("projects/office/drawio/src/main/webapp/index.html");
    let drawio_ok = drawio_index.is_file();
    out.push(EngineInfo {
        id: "drawio".into(),
        name: "draw.io".into(),
        project: "jgraph/drawio".into(),
        workspace: "office".into(),
        kind: "bundled".into(),
        available: drawio_ok,
        version: String::new(),
        command: "bundled".into(),
        detail: if drawio_ok {
            "Diagram engine served from the pinned draw.io submodule.".into()
        } else {
            "Run git submodule update --init projects/office/drawio.".into()
        },
    });

    for (id, name, project, ws, detail) in [
        (
            "pdfjs",
            "PDF.js",
            "mozilla/pdf.js",
            "research",
            "PDF rendering library (pdfjs-dist) used by Office and Research.",
        ),
        (
            "monaco",
            "Monaco Editor",
            "microsoft/vscode",
            "code",
            "Editor component from the VS Code codebase (monaco-editor).",
        ),
    ] {
        out.push(EngineInfo {
            id: id.into(),
            name: name.into(),
            project: project.into(),
            workspace: ws.into(),
            kind: "bundled".into(),
            available: true,
            version: String::new(),
            command: "bundled".into(),
            detail: detail.into(),
        });
    }

    // Synthea jar (built from the pinned submodule with ./gradlew shadowJar).
    let synthea_jar = std::env::var("HI_SYNTHEA_JAR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            root.join("projects/clinical/synthea/build/libs/synthea-with-dependencies.jar")
        });
    let java = find_binary(&["java"], &[]);
    let synthea_ok = synthea_jar.is_file() && java.is_some();
    out.push(EngineInfo {
        id: "synthea".into(),
        name: "Synthea".into(),
        project: "synthetichealth/synthea".into(),
        workspace: "clinical".into(),
        kind: "jar".into(),
        available: synthea_ok,
        version: String::new(),
        command: java.unwrap_or_default(),
        detail: if synthea_ok {
            format!(
                "Synthetic patient generator and Java runtime detected: {}",
                synthea_jar.to_string_lossy()
            )
        } else {
            "Build once: cd projects/clinical/synthea && ./gradlew shadowJar (needs Java 17+)."
                .into()
        },
    });

    // Python libraries from upstream projects.
    out.push(engine_python_module(
        "ifcopenshell",
        "IfcOpenShell",
        "architecture-drawing",
        "ifcopenshell",
    ));
    out.push(engine_python_module(
        "rhino3dm",
        "rhino3dm",
        "architecture-drawing",
        "rhino3dm",
    ));

    // CLI tools with safe version flags.
    out.push(engine_from_binary(
        "quarto",
        "Quarto",
        "quarto-dev/quarto-cli",
        "research",
        &["quarto"],
        &[],
        Some(&["--version"]),
        "binary",
        "Install the Quarto CLI to render .qmd documents.",
    ));
    out.push(engine_from_binary(
        "dotnet",
        ".NET SDK",
        "dotnet/sdk",
        "code",
        &["dotnet"],
        &[],
        Some(&["--version"]),
        "binary",
        "Install the .NET SDK for C# builds.",
    ));
    out.push(engine_from_binary(
        "gitea",
        "Gitea",
        "go-gitea/gitea",
        "code",
        &["gitea"],
        &[],
        Some(&["--version"]),
        "binary",
        "Run Gitea as a local service for repositories and review.",
    ));
    out.push(engine_from_binary(
        "syncthing",
        "Syncthing",
        "syncthing/syncthing",
        "shared-infrastructure",
        &["syncthing"],
        &[],
        Some(&["--version"]),
        "binary",
        "Install Syncthing for device-to-device sync.",
    ));
    out.push(engine_from_binary(
        "restic",
        "Restic",
        "restic/restic",
        "shared-infrastructure",
        &["restic"],
        &[],
        Some(&["version"]),
        "binary",
        "Install Restic for local backups.",
    ));
    out.push(engine_from_binary(
        "node-red",
        "Node-RED",
        "node-red/node-red",
        "shared-infrastructure",
        &["node-red"],
        &[],
        Some(&["--version"]),
        "binary",
        "Install Node-RED (npm install -g node-red) or run it as a local service.",
    ));

    // Sculta: pure-Rust 3D modelling and render engine (built from its pinned submodule or on PATH).
    match find_sculta_binary() {
        Some(command) => {
            let version = probe_stdout(&command, &["--version"]).unwrap_or_default();
            out.push(EngineInfo {
                id: "sculta".into(),
                name: "Sculta".into(),
                project: "wrong-nebula/sculta".into(),
                workspace: "design".into(),
                kind: "binary".into(),
                available: true,
                version,
                command,
                detail: "3D modelling, rendering and CAD export engine detected.".into(),
            });
        }
        None => out.push(EngineInfo {
            id: "sculta".into(),
            name: "Sculta".into(),
            project: "wrong-nebula/sculta".into(),
            workspace: "design".into(),
            kind: "binary".into(),
            available: false,
            version: String::new(),
            command: String::new(),
            detail: "Build once: cd projects/design/sculta && cargo build --release -p sculta-cli (or put sculta on PATH).".into(),
        }),
    }

    // Desktop applications that can receive files from HI as sidecars.
    out.push(engine_from_binary(
        "soffice",
        "LibreOffice",
        "LibreOffice/core",
        "office",
        &["soffice", "libreoffice"],
        &[
            r"C:\Program Files\LibreOffice\program\soffice.exe",
            r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
        ],
        None,
        "binary",
        "Install LibreOffice to edit Office formats with the upstream suite.",
    ));
    out.push(engine_from_binary(
        "gimp",
        "GIMP",
        "GNOME/gimp",
        "design",
        &["gimp-3.0", "gimp-2.10", "gimp"],
        &[
            r"C:\Program Files\GIMP 3\bin\gimp-3.exe",
            r"C:\Program Files\GIMP 2\bin\gimp-2.10.exe",
        ],
        None,
        "binary",
        "Install GIMP for advanced photo editing.",
    ));
    out.push(engine_from_binary(
        "krita",
        "Krita",
        "KDE/krita",
        "design",
        &["krita"],
        &[r"C:\Program Files\Krita (x64)\bin\krita.exe"],
        None,
        "binary",
        "Install Krita for painting and illustration.",
    ));
    out.push(engine_from_binary(
        "inkscape",
        "Inkscape",
        "inkscape/inkscape",
        "design",
        &["inkscape"],
        &[r"C:\Program Files\Inkscape\bin\inkscape.exe"],
        None,
        "binary",
        "Install Inkscape for vector illustration.",
    ));
    out.push(engine_from_binary(
        "scribus",
        "Scribus",
        "scribusproject/scribus",
        "design",
        &["scribus"],
        &[],
        None,
        "binary",
        "Install Scribus for page layout and publishing.",
    ));
    out.push(engine_from_binary(
        "librecad",
        "LibreCAD",
        "LibreCAD/LibreCAD",
        "architecture-drawing",
        &["librecad", "LibreCAD"],
        &[r"C:\Program Files\LibreCAD\LibreCAD.exe"],
        None,
        "binary",
        "Install LibreCAD for 2D CAD drafting.",
    ));
    out.push(engine_from_binary(
        "freecad",
        "FreeCAD",
        "FreeCAD/FreeCAD",
        "architecture-drawing",
        &["freecad", "FreeCAD"],
        &[r"C:\Program Files\FreeCAD 1.0\bin\FreeCAD.exe"],
        None,
        "binary",
        "Install FreeCAD for parametric modelling.",
    ));
    out.push(engine_from_binary(
        "zotero",
        "Zotero",
        "zotero/zotero",
        "research",
        &["zotero"],
        &[],
        None,
        "binary",
        "Install Zotero for full reference management.",
    ));
    out.push(engine_from_binary(
        "jabref",
        "JabRef",
        "JabRef/jabref",
        "research",
        &["jabref"],
        &[],
        None,
        "binary",
        "Install JabRef for bibliography management.",
    ));

    let _ = app;
    out
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProbeResult {
    ok: bool,
    status: u16,
    latency_ms: u128,
    error: String,
}

#[tauri::command]
fn probe_url(url: String) -> Result<ProbeResult, String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Only http:// and https:// URLs are supported.".into());
    }
    let start = Instant::now();
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_millis(1500))
        .timeout(Duration::from_millis(3000))
        .build();
    match agent.get(&url).call() {
        Ok(resp) => Ok(ProbeResult {
            ok: true,
            status: resp.status(),
            latency_ms: start.elapsed().as_millis(),
            error: String::new(),
        }),
        Err(ureq::Error::Status(code, _)) => Ok(ProbeResult {
            ok: true,
            status: code,
            latency_ms: start.elapsed().as_millis(),
            error: String::new(),
        }),
        Err(err) => Ok(ProbeResult {
            ok: false,
            status: 0,
            latency_ms: start.elapsed().as_millis(),
            error: err.to_string(),
        }),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupResult {
    path: String,
    files: u32,
    bytes: u64,
}

fn zip_walk(
    root: &Path,
    dir: &Path,
    prefix: &str,
    writer: &mut zip::ZipWriter<fs::File>,
    files: &mut u32,
    bytes: &mut u64,
) -> Result<(), String> {
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let rel = format!("{prefix}/{name}");
        if path.is_dir() {
            zip_walk(root, &path, &rel, writer, files, bytes)?;
        } else if path.is_file() {
            let data = fs::read(&path).map_err(|e| e.to_string())?;
            writer
                .start_file::<_, ()>(rel, options)
                .map_err(|e| e.to_string())?;
            writer.write_all(&data).map_err(|e| e.to_string())?;
            *files += 1;
            *bytes += data.len() as u64;
        }
    }
    let _ = root;
    Ok(())
}

#[tauri::command]
fn create_backup(app: tauri::AppHandle, dest_path: String) -> Result<BackupResult, String> {
    let root = workspaces_root(&app)?;
    let dest = Path::new(&dest_path);
    if let Some(parent) = dest.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let file = fs::File::create(dest).map_err(|e| format!("Could not create backup file: {e}"))?;
    let mut writer = zip::ZipWriter::new(file);
    let manifest = serde_json::json!({
        "format": "hi-workspace-backup",
        "version": 1,
        "createdAt": chrono_like_now(),
        "dataDir": root.to_string_lossy(),
    });
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    writer
        .start_file::<_, ()>("manifest.json", options)
        .map_err(|e| e.to_string())?;
    writer
        .write_all(
            serde_json::to_string_pretty(&manifest)
                .unwrap_or_default()
                .as_bytes(),
        )
        .map_err(|e| e.to_string())?;
    let mut files = 0u32;
    let mut bytes = 0u64;
    zip_walk(
        &root,
        &root,
        "workspaces",
        &mut writer,
        &mut files,
        &mut bytes,
    )?;
    writer.finish().map_err(|e| e.to_string())?;
    Ok(BackupResult {
        path: dest_path,
        files,
        bytes,
    })
}

fn chrono_like_now() -> String {
    // ISO-like UTC timestamp without an extra date crate.
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = secs / 86_400;
    let rem = secs % 86_400;
    let mut year = 1970i64;
    let mut d = days as i64;
    loop {
        let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
        let len = if leap { 366 } else { 365 };
        if d < len {
            break;
        }
        d -= len;
        year += 1;
    }
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    let month_len = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    let mut month = 1;
    for len in month_len {
        if d < len {
            break;
        }
        d -= len;
        month += 1;
    }
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        year,
        month,
        d + 1,
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RestoreResult {
    files: u32,
    safety_backup: String,
}

#[tauri::command]
fn restore_backup(app: tauri::AppHandle, archive_path: String) -> Result<RestoreResult, String> {
    let archive_file =
        fs::File::open(&archive_path).map_err(|e| format!("Could not open backup: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(archive_file).map_err(|e| format!("Not a valid zip backup: {e}"))?;
    let manifest_ok = archive
        .by_name("manifest.json")
        .ok()
        .and_then(|mut f| {
            let mut text = String::new();
            f.read_to_string(&mut text).ok()?;
            serde_json::from_str::<serde_json::Value>(&text).ok()
        })
        .map(|v| v.get("format").and_then(|f| f.as_str()) == Some("hi-workspace-backup"))
        .unwrap_or(false);
    if !manifest_ok {
        return Err("This zip file is not an HI workspace backup.".into());
    }
    let root = workspaces_root(&app)?;
    let data_root = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("HI");
    let stamp = format!("{:013}", now_ms());
    let safety_dir = data_root.join("restore-safety").join(&stamp);
    copy_dir_all(&root, &safety_dir).map_err(|e| format!("Could not make safety backup: {e}"))?;

    let mut restored = 0u32;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(name) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let text = name.to_string_lossy().replace('\\', "/");
        let rest = match text.strip_prefix("workspaces/") {
            Some(r) => r,
            None => continue,
        };
        let mut parts = rest.splitn(2, '/');
        let ws = parts.next().unwrap_or("");
        let rel = match parts.next() {
            Some(r) if !r.is_empty() => r,
            _ => continue,
        };
        let ws_ok = sanitize_workspace(ws)?;
        let rel_path = match safe_rel(rel) {
            Ok(p) => p,
            Err(_) => continue,
        };
        if entry.is_dir() {
            continue;
        }
        let target = root.join(&ws_ok).join(&rel_path);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut data = Vec::new();
        entry.read_to_end(&mut data).map_err(|e| e.to_string())?;
        fs::write(&target, data).map_err(|e| e.to_string())?;
        restored += 1;
    }
    if restored == 0 {
        return Err("The backup did not contain any workspace files.".into());
    }
    Ok(RestoreResult {
        files: restored,
        safety_backup: safety_dir.to_string_lossy().to_string(),
    })
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HttpHeader {
    name: String,
    value: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HttpResult {
    status: u16,
    headers: Vec<HttpHeader>,
    body: String,
    truncated: bool,
    duration_ms: u128,
}

#[tauri::command]
fn http_request(
    method: String,
    url: String,
    headers: Vec<HttpHeader>,
    body: Option<String>,
) -> Result<HttpResult, String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Only http:// and https:// URLs are supported.".into());
    }
    let verb = method.trim().to_uppercase();
    if !["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].contains(&verb.as_str()) {
        return Err("Unsupported HTTP method.".into());
    }
    let start = Instant::now();
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_millis(6000))
        .timeout(Duration::from_millis(30_000))
        .build();
    let mut request = agent.request(&verb, &url);
    for header in &headers {
        if !header.name.trim().is_empty() {
            request = request.set(header.name.trim(), header.value.trim());
        }
    }
    let response = if verb == "GET" || verb == "HEAD" {
        request.call()
    } else {
        match body.as_deref() {
            Some(text) if !text.is_empty() => request.send_string(text),
            _ => request.call(),
        }
    };
    let resp = match response {
        Ok(r) => r,
        Err(ureq::Error::Status(_, r)) => r,
        Err(err) => return Err(err.to_string()),
    };
    let status = resp.status();
    let headers: Vec<HttpHeader> = resp
        .headers_names()
        .into_iter()
        .filter_map(|name| {
            resp.header(&name).map(|value| HttpHeader {
                name,
                value: value.to_string(),
            })
        })
        .collect();
    let mut raw = Vec::new();
    let limit = 2 * 1024 * 1024;
    let mut reader = resp.into_reader().take((limit + 1) as u64);
    reader.read_to_end(&mut raw).map_err(|e| e.to_string())?;
    let truncated = raw.len() > limit;
    if truncated {
        raw.truncate(limit);
    }
    let body = String::from_utf8_lossy(&raw).to_string();
    Ok(HttpResult {
        status,
        headers,
        body,
        truncated,
        duration_ms: start.elapsed().as_millis(),
    })
}

static DRAWIO_SERVER: OnceLock<Result<String, String>> = OnceLock::new();

fn content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("svg") => "image/svg+xml",
        Some("ico") => "image/x-icon",
        Some("woff") => "font/woff",
        Some("woff2") => "font/woff2",
        Some("ttf") => "font/ttf",
        Some("txt") => "text/plain; charset=utf-8",
        Some("xml") => "application/xml",
        _ => "application/octet-stream",
    }
}

#[tauri::command]
fn start_drawio_server() -> Result<String, String> {
    let cached = DRAWIO_SERVER.get_or_init(|| {
        let webapp = repo_root().join("projects/office/drawio/src/main/webapp");
        if !webapp.join("index.html").is_file() {
            return Err("draw.io web app is not available. Run git submodule update --init projects/office/drawio.".to_string());
        }
        let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
        let port = server
            .server_addr()
            .to_ip()
            .map(|addr| addr.port())
            .ok_or_else(|| "Could not read server port.".to_string())?;
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let raw_url = request.url().split('?').next().unwrap_or("/");
                let rel = raw_url.trim_start_matches('/');
                let rel = if rel.is_empty() { "index.html" } else { rel };
                if rel.contains("..") {
                    let _ = request.respond(tiny_http::Response::from_string("Forbidden").with_status_code(403));
                    continue;
                }
                let file_path = webapp.join(rel);
                match fs::read(&file_path) {
                    Ok(bytes) => {
                        let header = tiny_http::Header::from_bytes(
                            &b"Content-Type"[..],
                            content_type(&file_path).as_bytes(),
                        )
                        .unwrap();
                        let cache = tiny_http::Header::from_bytes(
                            &b"Cache-Control"[..],
                            &b"no-store"[..],
                        )
                        .unwrap();
                        let cors = tiny_http::Header::from_bytes(
                            &b"Access-Control-Allow-Origin"[..],
                            &b"*"[..],
                        )
                        .unwrap();
                        let response = tiny_http::Response::from_data(bytes)
                            .with_header(header)
                            .with_header(cache)
                            .with_header(cors);
                        let _ = request.respond(response);
                    }
                    Err(_) => {
                        let _ = request.respond(
                            tiny_http::Response::from_string("Not found").with_status_code(404),
                        );
                    }
                }
            }
        });
        Ok(format!("http://127.0.0.1:{port}"))
    });
    cached.clone()
}

fn engine_script(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("engines").join("inspect_model.py");
        if bundled.is_file() {
            return bundled;
        }
    }
    repo_root()
        .join("app")
        .join("engines")
        .join("inspect_model.py")
}

#[tauri::command]
async fn inspect_model(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<serde_json::Value, String> {
    let base = workspace_dir(&app, &workspace)?;
    let target = base.join(safe_rel(&path)?);
    if !target.is_file() {
        return Err("Model file not found.".into());
    }
    let script = engine_script(&app);
    if !script.is_file() {
        return Err("Model inspection script is missing.".into());
    }
    let python = which_binary("python").unwrap_or_else(|| "python".to_string());
    let script_arg = script.to_string_lossy().to_string();
    let target_arg = target.to_string_lossy().to_string();
    let output = tauri::async_runtime::spawn_blocking(move || {
        Command::new(python)
            .arg(&script_arg)
            .arg(&target_arg)
            .output()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| {
        format!("Could not run Python: {e}. Install Python 3 with ifcopenshell and rhino3dm.")
    })?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    match serde_json::from_str::<serde_json::Value>(stdout.trim()) {
        Ok(value) => {
            if let Some(err) = value.get("error").and_then(|v| v.as_str()) {
                return Err(err.to_string());
            }
            Ok(value)
        }
        Err(_) => Err(if stderr.trim().is_empty() {
            format!("Model inspection failed: {}", clip(&stdout, 500))
        } else {
            format!("Model inspection failed: {}", clip(&stderr, 800))
        }),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyntheaResult {
    exit_code: i32,
    csv_files: Vec<String>,
    directory: String,
    stdout_tail: String,
}

#[tauri::command]
async fn run_synthea(
    app: tauri::AppHandle,
    count: u32,
    seed: Option<u64>,
    folder: String,
    operation_id: String,
) -> Result<SyntheaResult, String> {
    if count == 0 || count > 100 {
        return Err("Choose between 1 and 100 patients for one run.".into());
    }
    let label = sanitize_label(&folder)?;
    let base = workspace_dir(&app, "clinical")?;
    let jar = std::env::var("HI_SYNTHEA_JAR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            repo_root().join("projects/clinical/synthea/build/libs/synthea-with-dependencies.jar")
        });
    if !jar.is_file() {
        return Err(
            "Synthea jar is not built. Run: cd projects/clinical/synthea && ./gradlew shadowJar"
                .into(),
        );
    }
    let java =
        which_binary("java").ok_or_else(|| "Java is not installed or not on PATH.".to_string())?;

    let base = base
        .canonicalize()
        .map_err(|e| format!("Could not resolve Clinical workspace: {e}"))?;
    let synthea_root = base.join("synthea");
    fs::create_dir_all(&synthea_root).map_err(|e| e.to_string())?;
    let synthea_root = synthea_root
        .canonicalize()
        .map_err(|e| format!("Could not resolve Synthea output folder: {e}"))?;
    if !synthea_root.starts_with(&base) {
        return Err("Synthea output folder resolves outside the Clinical workspace.".into());
    }
    let out_dir = synthea_root.join(&label);
    if fs::symlink_metadata(&out_dir).is_ok() {
        return Err(format!(
            "The Synthea folder '{label}' already exists. Choose a new run name to preserve the existing data."
        ));
    }
    fs::create_dir(&out_dir).map_err(|e| e.to_string())?;
    let out_dir = out_dir
        .canonicalize()
        .map_err(|e| format!("Could not resolve Synthea run folder: {e}"))?;
    if !out_dir.starts_with(&synthea_root) {
        return Err("Synthea run folder resolves outside the Clinical workspace.".into());
    }
    let jar_arg = jar.to_string_lossy().to_string();
    let out_arg = out_dir.to_string_lossy().to_string();

    let output = tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&java);
        cmd.arg("-jar")
            .arg(&jar_arg)
            .arg("-p")
            .arg(count.to_string());
        if let Some(s) = seed {
            cmd.arg("-s").arg(s.to_string());
        }
        cmd.arg(format!("--exporter.baseDirectory={out_arg}"))
            .arg("--exporter.csv.export=true")
            .arg("--exporter.fhir.export=false")
            .arg("--exporter.hospital.fhir.export=false")
            .arg("--exporter.practitioner.fhir.export=false")
            .arg("--exporter.hospital.csv.export=false")
            .arg("--exporter.practitioner.csv.export=false")
            .arg("--exporter.symptoms.csv.export=false");
        run_managed_process(&operation_id, &mut cmd, Duration::from_secs(300))
    })
    .await
    .map_err(|e| e.to_string())??;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !output.status.success() {
        return Err(format!(
            "Synthea failed (code {:?}). {}",
            output.status.code(),
            clip(&stderr, 1200)
        ));
    }
    let mut csv_files = Vec::new();
    let csv_dir = out_dir.join("csv");
    if let Ok(entries) = fs::read_dir(&csv_dir) {
        for entry in entries.filter_map(|e| e.ok()) {
            if let Some(name) = entry.file_name().to_str() {
                if name.ends_with(".csv") {
                    csv_files.push(format!("synthea/{label}/csv/{name}"));
                }
            }
        }
    }
    csv_files.sort();
    let tail_lines: Vec<&str> = stdout.lines().rev().take(6).collect();
    let tail = tail_lines.into_iter().rev().collect::<Vec<_>>().join("\n");
    Ok(SyntheaResult {
        exit_code: output.status.code().unwrap_or(0),
        csv_files,
        directory: format!("synthea/{label}/csv"),
        stdout_tail: tail,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ScultaResult {
    exit_code: i32,
    stdout: String,
    stderr: String,
    outputs: Vec<String>,
}

/// Evaluate a `.sculta` script from the Design workspace with the Sculta CLI.
/// Writes `<stem>.glb` and `<stem>.png` next to the script (same folder).
#[tauri::command]
async fn run_sculta(
    app: tauri::AppHandle,
    path: String,
    operation_id: String,
) -> Result<ScultaResult, String> {
    let base = workspace_dir(&app, "design")?;
    let rel = safe_rel(&path)?;
    let is_script = rel
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("sculta"))
        .unwrap_or(false);
    if !is_script {
        return Err("Choose a .sculta script in the Design workspace.".into());
    }
    let script = resolve_workspace_file(&base, &path)?;
    let sculta = find_sculta_binary().ok_or_else(|| {
        "Sculta is not built. Run: cd projects/design/sculta && cargo build --release -p sculta-cli".to_string()
    })?;
    let parent_rel = rel.parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let stem = rel
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("model")
        .to_string();
    let glb_rel = parent_rel.join(format!("{stem}.glb"));
    let png_rel = parent_rel.join(format!("{stem}.png"));
    let output_dir = script
        .parent()
        .ok_or_else(|| "Sculta script has no parent folder.".to_string())?
        .to_path_buf();
    let root = base
        .canonicalize()
        .map_err(|e| format!("Could not resolve Design workspace: {e}"))?;
    if !output_dir.starts_with(&root) {
        return Err("Sculta output folder resolves outside the Design workspace.".into());
    }
    let glb_abs = output_dir.join(format!("{stem}.glb"));
    let png_abs = output_dir.join(format!("{stem}.png"));
    for candidate in [&glb_abs, &png_abs] {
        if candidate.exists() {
            let resolved = candidate
                .canonicalize()
                .map_err(|e| format!("Could not validate Sculta output path: {e}"))?;
            if !resolved.starts_with(&root) {
                return Err("Sculta output resolves outside the Design workspace.".into());
            }
        }
    }
    let script_arg = script.to_string_lossy().to_string();
    let glb_arg = glb_abs.to_string_lossy().to_string();
    let png_arg = png_abs.to_string_lossy().to_string();
    let cwd = output_dir;
    let output = tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&sculta);
        cmd.current_dir(&cwd)
            .arg("eval")
            .arg("--strict")
            .arg("--out")
            .arg(&glb_arg)
            .arg("--render")
            .arg(&png_arg)
            .arg(&script_arg);
        run_managed_process(&operation_id, &mut cmd, Duration::from_secs(120))
    })
    .await
    .map_err(|e| e.to_string())??;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !output.status.success() {
        return Err(format!(
            "Sculta failed (code {:?}). {}",
            output.status.code(),
            clip(&stderr, 1200)
        ));
    }
    let mut outputs = Vec::new();
    for (rel_path, abs) in [(&glb_rel, &glb_abs), (&png_rel, &png_abs)] {
        if abs.is_file() {
            let resolved = abs
                .canonicalize()
                .map_err(|e| format!("Could not validate Sculta output: {e}"))?;
            if !resolved.starts_with(&root) {
                return Err("Sculta created an output outside the Design workspace.".into());
            }
            outputs.push(rel_path.to_string_lossy().replace('\\', "/"));
        }
    }
    Ok(ScultaResult {
        exit_code: output.status.code().unwrap_or(-1),
        stdout: clip(&stdout, 6000),
        stderr: clip(&stderr, 6000),
        outputs,
    })
}

struct SidecarSpec {
    workspace: &'static str,
    names: &'static [&'static str],
    absolute: &'static [&'static str],
}

fn sidecar_spec(engine_id: &str) -> Option<SidecarSpec> {
    let spec = match engine_id {
        "soffice" => SidecarSpec {
            workspace: "office",
            names: &["soffice", "libreoffice"],
            absolute: &[
                r"C:\Program Files\LibreOffice\program\soffice.exe",
                r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
            ],
        },
        "gimp" => SidecarSpec {
            workspace: "design",
            names: &["gimp-3.0", "gimp-2.10", "gimp"],
            absolute: &[
                r"C:\Program Files\GIMP 3\bin\gimp-3.exe",
                r"C:\Program Files\GIMP 2\bin\gimp-2.10.exe",
            ],
        },
        "krita" => SidecarSpec {
            workspace: "design",
            names: &["krita"],
            absolute: &[r"C:\Program Files\Krita (x64)\bin\krita.exe"],
        },
        "inkscape" => SidecarSpec {
            workspace: "design",
            names: &["inkscape"],
            absolute: &[r"C:\Program Files\Inkscape\bin\inkscape.exe"],
        },
        "scribus" => SidecarSpec {
            workspace: "design",
            names: &["scribus"],
            absolute: &[],
        },
        "librecad" => SidecarSpec {
            workspace: "architecture-drawing",
            names: &["librecad", "LibreCAD"],
            absolute: &[r"C:\Program Files\LibreCAD\LibreCAD.exe"],
        },
        "freecad" => SidecarSpec {
            workspace: "architecture-drawing",
            names: &["freecad", "FreeCAD"],
            absolute: &[r"C:\Program Files\FreeCAD 1.0\bin\FreeCAD.exe"],
        },
        "zotero" => SidecarSpec {
            workspace: "research",
            names: &["zotero"],
            absolute: &[],
        },
        "jabref" => SidecarSpec {
            workspace: "research",
            names: &["jabref"],
            absolute: &[],
        },
        _ => return None,
    };
    Some(spec)
}

#[tauri::command]
fn cancel_engine_operation(operation_id: String) -> Result<bool, String> {
    request_operation_cancel(&operation_id)
}

#[tauri::command]
fn launch_app(
    app: tauri::AppHandle,
    engine_id: String,
    workspace: String,
    path: String,
) -> Result<(), String> {
    let spec = sidecar_spec(&engine_id)
        .ok_or_else(|| "This engine is not an approved file sidecar.".to_string())?;
    if workspace != spec.workspace {
        return Err("This sidecar cannot open files from the requested workspace.".into());
    }
    let command = find_binary(spec.names, spec.absolute)
        .ok_or_else(|| format!("{} is not installed or not on PATH.", engine_id))?;
    let root = workspace_dir(&app, spec.workspace)?;
    let file = resolve_workspace_file(&root, &path)?;
    Command::new(command)
        .arg(&file)
        .current_dir(&root)
        .spawn()
        .map_err(|e| format!("Could not start {engine_id}: {e}"))?;
    Ok(())
}

fn model_tools_script(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("engines").join("model_tools.py");
        if bundled.is_file() {
            return bundled;
        }
    }
    repo_root()
        .join("app")
        .join("engines")
        .join("model_tools.py")
}

fn run_model_tool(app: &tauri::AppHandle, args: Vec<String>) -> Result<serde_json::Value, String> {
    let script = model_tools_script(app);
    if !script.is_file() {
        return Err("Model tools script is missing.".into());
    }
    let python = which_binary("python").unwrap_or_else(|| "python".to_string());
    let script_arg = script.to_string_lossy().to_string();
    let output = Command::new(python)
        .arg(&script_arg)
        .args(&args)
        .output()
        .map_err(|e| {
            format!("Could not run Python: {e}. Install Python 3 with ifcopenshell and rhino3dm.")
        })?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    match serde_json::from_str::<serde_json::Value>(stdout.trim()) {
        Ok(value) => {
            if let Some(err) = value.get("error").and_then(|v| v.as_str()) {
                return Err(err.to_string());
            }
            Ok(value)
        }
        Err(_) => Err(if stderr.trim().is_empty() {
            format!("Model tool failed: {}", clip(&stdout, 500))
        } else {
            format!("Model tool failed: {}", clip(&stderr, 1000))
        }),
    }
}

#[tauri::command]
async fn create_model(
    app: tauri::AppHandle,
    workspace: String,
    kind: String,
    path: String,
    spec: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let base = workspace_dir(&app, &workspace)?;
    let target = base.join(safe_rel(&path)?);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let kind = kind.to_lowercase();
    if !["ifc", "3dm", "dxf"].contains(&kind.as_str()) {
        return Err("Unsupported model type. Use ifc, 3dm or dxf.".into());
    }
    let app_for_task = app.clone();
    let target_arg = target.to_string_lossy().to_string();
    let spec_arg = spec.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        run_model_tool(
            &app_for_task,
            vec![
                "create".into(),
                "--kind".into(),
                kind,
                "--output".into(),
                target_arg,
                "--spec".into(),
                spec_arg,
            ],
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn model_takeoff(
    app: tauri::AppHandle,
    workspace: String,
    path: String,
) -> Result<serde_json::Value, String> {
    let base = workspace_dir(&app, &workspace)?;
    let target = base.join(safe_rel(&path)?);
    if !target.is_file() {
        return Err("Model file not found.".into());
    }
    let app_for_task = app.clone();
    let target_arg = target.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        run_model_tool(
            &app_for_task,
            vec!["takeoff".into(), "--input".into(), target_arg],
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod platform_contract_tests {
    use super::*;

    fn sleep_command(milliseconds: u64) -> Command {
        #[cfg(windows)]
        {
            let mut command = Command::new("powershell");
            command
                .arg("-NoProfile")
                .arg("-Command")
                .arg(format!("Start-Sleep -Milliseconds {milliseconds}"));
            command
        }
        #[cfg(not(windows))]
        {
            let mut command = Command::new("sh");
            command
                .arg("-c")
                .arg(format!("sleep {}", milliseconds as f64 / 1000.0));
            command
        }
    }

    fn exit_command(code: i32) -> Command {
        #[cfg(windows)]
        {
            let mut command = Command::new("cmd");
            command.arg("/C").arg(format!("exit {code}"));
            command
        }
        #[cfg(not(windows))]
        {
            let mut command = Command::new("sh");
            command.arg("-c").arg(format!("exit {code}"));
            command
        }
    }

    #[test]
    fn sidecar_registry_only_allows_known_workspace_tools() {
        assert_eq!(
            sidecar_spec("gimp").map(|spec| spec.workspace),
            Some("design")
        );
        assert_eq!(
            sidecar_spec("librecad").map(|spec| spec.workspace),
            Some("architecture-drawing")
        );
        assert!(sidecar_spec("powershell").is_none());
        assert!(sidecar_spec("unknown-editor").is_none());
    }

    #[test]
    fn workspace_file_resolver_rejects_traversal_and_missing_files() {
        let root = std::env::temp_dir().join(format!("hi-platform-test-{}", now_ms()));
        fs::create_dir_all(&root).expect("create test root");
        fs::write(root.join("inside.txt"), "safe").expect("write test file");

        assert!(resolve_workspace_file(&root, "inside.txt").is_ok());
        assert!(resolve_workspace_file(&root, "../outside.txt").is_err());
        assert!(resolve_workspace_file(&root, "missing.txt").is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn managed_process_preserves_exit_status() {
        let operation_id = format!("test-failure-{}", now_ms());
        let mut command = exit_command(7);
        let output = run_managed_process(&operation_id, &mut command, Duration::from_secs(2))
            .expect("process should finish without timing out");
        assert_eq!(output.status.code(), Some(7));
    }

    #[test]
    fn managed_process_times_out_and_stops_child() {
        let operation_id = format!("test-timeout-{}", now_ms());
        let mut command = sleep_command(2_000);
        let error = run_managed_process(&operation_id, &mut command, Duration::from_millis(100))
            .expect_err("long process should time out");
        assert!(error.contains("timed out"));
    }

    #[test]
    fn managed_process_can_be_cancelled() {
        let operation_id = format!("test-cancel-{}", now_ms());
        let worker_id = operation_id.clone();
        let worker = thread::spawn(move || {
            let mut command = sleep_command(10_000);
            run_managed_process(&worker_id, &mut command, Duration::from_secs(15))
        });
        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            let active = active_operations().lock().expect("lock operation registry");
            if active.contains_key(&operation_id) {
                break;
            }
            drop(active);
            assert!(Instant::now() < deadline, "engine process did not register");
            thread::sleep(Duration::from_millis(10));
        }
        assert!(request_operation_cancel(&operation_id).expect("request cancellation"));
        let result = worker.join().expect("join process worker");
        assert!(result
            .expect_err("cancelled process should return an error")
            .contains("cancelled"));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            app_paths,
            list_workspace_files,
            read_workspace_text,
            read_workspace_binary,
            write_workspace_text,
            write_workspace_binary,
            create_workspace_folder,
            delete_workspace_entry,
            rename_workspace_entry,
            list_workspace_history,
            restore_workspace_snapshot,
            import_into_workspace,
            export_from_workspace,
            transfer_workspace_file,
            create_backup,
            restore_backup,
            http_request,
            git_stage_all,
            git_commit,
            git_diff,
            git_branches,
            git_create_branch,
            git_switch_branch,
            create_model,
            model_takeoff,
            workspace_file_path,
            list_abs_dir,
            read_abs_text,
            write_abs_text,
            git_info,
            run_command,
            detect_engines,
            probe_url,
            start_drawio_server,
            inspect_model,
            run_synthea,
            run_sculta,
            cancel_engine_operation,
            launch_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running HI");
}
