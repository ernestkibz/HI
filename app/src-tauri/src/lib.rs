use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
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
    // Windows canonicalize() returns a verbatim path (\\?\C:\...). Strip it
    // so path strings work correctly with external CLI tools.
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
    format!("{}\nâ€¦ output clipped at {} bytes", &text[..end], max)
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

#[tauri::command]
fn detect_engines(app: tauri::AppHandle) -> Vec<EngineInfo> {
    let mut out = Vec::new();

    // CLI tools with safe version flags (legitimate optional developer toolchains / services).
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

    let _ = app; // reserved for future HI-owned engine registration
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

#[cfg(test)]
mod platform_contract_tests {
    use super::*;

    #[test]
    fn safe_rel_rejects_absolute_traversal_and_history_root() {
        assert!(safe_rel("notes/doc.md").is_ok());
        assert!(safe_rel("../outside.md").is_err());
        assert!(safe_rel(".history/doc.md").is_err());
        assert!(safe_rel("").is_err());
    }

    #[test]
    fn workspace_ids_are_validated() {
        assert!(sanitize_workspace("office").is_ok());
        assert!(sanitize_workspace("architecture-drawing").is_ok());
        assert!(sanitize_workspace("../clinical").is_err());
        assert!(sanitize_workspace("").is_err());
    }

    /// S1 XLSX feature: workspace_file_path resolver must refuse traversal
    /// regardless of the caller — an attacker supplying "../../secret" through
    /// the XLSX import path must not reach outside the workspace root.
    #[test]
    fn workspace_file_path_resolver_rejects_traversal() {
        // safe_rel is the resolver used by workspace_file_path; these paths
        // must all be rejected before they reach the filesystem.
        assert!(
            safe_rel("../../etc/passwd").is_err(),
            "parent traversal must be rejected"
        );
        assert!(
            safe_rel("../sibling/file.txt").is_err(),
            "sibling traversal must be rejected"
        );
        assert!(
            safe_rel("workbook.xlsx").is_ok(),
            "plain filename must be accepted"
        );
        assert!(
            safe_rel("exports/Budget.xlsx").is_ok(),
            "nested name must be accepted"
        );
        // The .history root is reserved and must not be reached via workspace_file_path.
        assert!(
            safe_rel(".history/workbook.xlsx").is_err(),
            "history root must be blocked"
        );
        // Windows-style separators are normalised then checked.
        assert!(
            safe_rel("..\\outside.xlsx").is_err(),
            "Windows backslash traversal must be rejected"
        );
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
            workspace_file_path,
            list_abs_dir,
            read_abs_text,
            write_abs_text,
            git_info,
            run_command,
            detect_engines,
            probe_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running HI");
}
