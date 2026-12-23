use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Manager;

const HISTORY_ROOT: &str = ".history";
const MAX_HISTORY_SNAPSHOTS: usize = 30;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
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
fn list_workspace_files(app: tauri::AppHandle, workspace: String) -> Result<Vec<FileEntry>, String> {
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

fn write_bytes_inner(
    base: &Path,
    rel: &Path,
    bytes: &[u8],
    snapshot: bool,
) -> Result<u64, String> {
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
        let rel = dest_rel.join(&target_name).to_string_lossy().replace('\\', "/");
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
        &["log", "-n", "25", "--date=short", "--pretty=format:%h%x1f%s%x1f%ad"],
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
    let first_line = text.lines().find(|l| !l.trim().is_empty())?.trim().to_string();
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
        version: if synthea_ok { "shadowJar".into() } else { String::new() },
        command: java.unwrap_or_default(),
        detail: if synthea_ok {
            format!("Synthetic patient generator: {}", synthea_jar.to_string_lossy())
        } else {
            "Build once: cd projects/clinical/synthea && ./gradlew shadowJar (needs Java 17+).".into()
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
        &["freecad", "FreeCADCmd"],
        &[r"C:\Program Files\FreeCAD 1.0\bin\FreeCADCmd.exe"],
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
    repo_root().join("app").join("engines").join("inspect_model.py")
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
    .map_err(|e| format!("Could not run Python: {e}. Install Python 3 with ifcopenshell and rhino3dm."))?;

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
) -> Result<SyntheaResult, String> {
    if count == 0 || count > 100 {
        return Err("Choose between 1 and 100 patients for one run.".into());
    }
    let label = sanitize_label(&folder)?;
    let base = workspace_dir(&app, "clinical")?;
    let out_dir = base.join("synthea").join(&label);
    if out_dir.exists() {
        fs::remove_dir_all(&out_dir).map_err(|e| e.to_string())?;
    }
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let jar = std::env::var("HI_SYNTHEA_JAR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            repo_root().join("projects/clinical/synthea/build/libs/synthea-with-dependencies.jar")
        });
    if !jar.is_file() {
        return Err("Synthea jar is not built. Run: cd projects/clinical/synthea && ./gradlew shadowJar".into());
    }
    let java = which_binary("java").ok_or_else(|| "Java is not installed or not on PATH.".to_string())?;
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
        cmd.output()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("Could not run Synthea: {e}"))?;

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

#[tauri::command]
fn launch_app(command: String, args: Vec<String>) -> Result<(), String> {
    if command.trim().is_empty() {
        return Err("No application command was given.".into());
    }
    Command::new(&command)
        .args(&args)
        .spawn()
        .map_err(|e| format!("Could not start {command}: {e}"))?;
    Ok(())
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
            launch_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running HI");
}
