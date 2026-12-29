mod contracts;
mod palette;
mod vault;

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use contracts::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{Manager, State};
use vault::{
    AuditEntry, AuditVerification, ProfileBackupRequest, ProfileBackupResult, ProfileCreateRequest,
    ProfileCreateResponse, ProfileIdRequest, ProfileListResponse, ProfileManager,
    ProfileRecoveryUnlockRequest, ProfileResetPasswordRequest, ProfileRestoreBackupRequest,
    ProfileRestoreResult, ProfileUnlockRequest, ProfileUnlockedResponse, Vault, VaultAuditRequest,
    VaultListFilesResponse, VaultReadFileRequest, VaultReadFileResponse, VaultWriteFileRequest,
    VaultWriteFileResponse,
};
use zeroize::Zeroize;

/* -------------------------------------------------------------------------- */
/* App paths and workspace roots                                              */
/* -------------------------------------------------------------------------- */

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

fn data_root(app: &tauri::AppHandle) -> Result<PathBuf, HiError> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("HI"))
        .map_err(|e| {
            HiError::backend_failure(
                "app.paths",
                format!("Could not resolve app data folder: {e}"),
            )
        })
}

fn workspaces_root(app: &tauri::AppHandle) -> Result<PathBuf, HiError> {
    let dir = data_root(app)?.join("workspaces");
    // Every workspace command takes WORKSPACE_IO_LOCK before calling this
    // helper, so recovery can safely run before the root is recreated/read.
    recover_interrupted_workspace_restore_locked(&dir)?;
    fs::create_dir_all(&dir).map_err(|e| {
        HiError::from_io("workspace.root", "Could not prepare workspace folder", &e)
    })?;
    Ok(dir)
}

fn workspace_dir(app: &tauri::AppHandle, workspace: &str) -> Result<PathBuf, HiError> {
    let ws = sanitize_workspace(workspace)?;
    let dir = workspaces_root(app)?.join(ws);
    fs::create_dir_all(&dir).map_err(|e| {
        HiError::from_io("workspace.root", "Could not prepare workspace folder", &e)
    })?;
    Ok(dir)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AppPaths {
    data_dir: String,
    repo_root: String,
    platform: String,
    desktop: bool,
}

#[tauri::command]
fn app_paths(app: tauri::AppHandle) -> Result<AppPaths, HiError> {
    let dir = data_root(&app)?;
    Ok(AppPaths {
        data_dir: dir.to_string_lossy().to_string(),
        repo_root: repo_root().to_string_lossy().to_string(),
        platform: std::env::consts::OS.to_string(),
        desktop: true,
    })
}

/* -------------------------------------------------------------------------- */
/* WorkspaceStore commands                                                    */
/* -------------------------------------------------------------------------- */

#[tauri::command]
fn list_workspace_files(
    app: tauri::AppHandle,
    request: WorkspaceListRequest,
) -> Result<WorkspaceListResponse, HiError> {
    let _guard = workspace_io_guard("workspace.list")?;
    let base = workspace_dir(&app, &request.workspace)?;
    let entries = list_files(&base)?;
    Ok(WorkspaceListResponse {
        workspace: request.workspace,
        entries,
    })
}

#[tauri::command]
fn read_workspace_text(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceReadTextResponse, HiError> {
    let _guard = workspace_io_guard("workspace.read-text")?;
    let base = workspace_dir(&app, &request.workspace)?;
    Ok(WorkspaceReadTextResponse {
        content: read_text(&base, &request.path)?,
    })
}

#[tauri::command]
fn read_workspace_binary(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceReadBinaryResponse, HiError> {
    let _guard = workspace_io_guard("workspace.read-binary")?;
    let base = workspace_dir(&app, &request.workspace)?;
    Ok(WorkspaceReadBinaryResponse {
        data_b64: read_binary(&base, &request.path)?,
    })
}

#[tauri::command]
fn extract_image_palette(
    app: tauri::AppHandle,
    request: palette::PaletteExtractRequest,
) -> Result<palette::PaletteExtractResponse, HiError> {
    let _guard = workspace_io_guard("design.extract-palette")?;
    let base = workspace_dir(&app, &request.workspace)?;
    let rel = safe_rel(&request.path)?;
    let bytes = fs::read(base.join(rel)).map_err(|error| {
        HiError::from_io(
            "design.extract-palette",
            &format!("Could not read {}", request.path),
            &error,
        )
    })?;
    let requested = request.swatches.unwrap_or(palette::DEFAULT_SWATCHES as u32) as usize;
    palette::extract_palette(&bytes, requested)
        .map_err(|message| HiError::malformed_input("design.extract-palette", message))
}

#[tauri::command]
fn write_workspace_text(
    app: tauri::AppHandle,
    request: WorkspaceWriteTextRequest,
) -> Result<WorkspaceWriteResponse, HiError> {
    let _guard = workspace_io_guard("workspace.write-text")?;
    let base = workspace_dir(&app, &request.workspace)?;
    let modified = write_text(&base, &request.path, &request.content, request.snapshot)?;
    Ok(WorkspaceWriteResponse { modified })
}

#[tauri::command]
fn write_workspace_binary(
    app: tauri::AppHandle,
    request: WorkspaceWriteBinaryRequest,
) -> Result<WorkspaceWriteResponse, HiError> {
    let _guard = workspace_io_guard("workspace.write-binary")?;
    let base = workspace_dir(&app, &request.workspace)?;
    let modified = write_binary(&base, &request.path, &request.data_b64, request.snapshot)?;
    Ok(WorkspaceWriteResponse { modified })
}

#[tauri::command]
fn create_workspace_folder(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let _guard = workspace_io_guard("workspace.create-folder")?;
    let base = workspace_dir(&app, &request.workspace)?;
    create_folder(&base, &request.path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn delete_workspace_entry(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let _guard = workspace_io_guard("workspace.delete")?;
    let base = workspace_dir(&app, &request.workspace)?;
    delete_entry(&base, &request.path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn rename_workspace_entry(
    app: tauri::AppHandle,
    request: WorkspaceRenameRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let _guard = workspace_io_guard("workspace.rename")?;
    let base = workspace_dir(&app, &request.workspace)?;
    rename_entry(&base, &request.from, &request.to)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn list_workspace_history(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceHistoryResponse, HiError> {
    let _guard = workspace_io_guard("workspace.history")?;
    let base = workspace_dir(&app, &request.workspace)?;
    Ok(WorkspaceHistoryResponse {
        snapshots: history(&base, &request.path)?,
    })
}

#[tauri::command]
fn restore_workspace_snapshot(
    app: tauri::AppHandle,
    request: WorkspaceRestoreRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let _guard = workspace_io_guard("workspace.restore-snapshot")?;
    let base = workspace_dir(&app, &request.workspace)?;
    restore_snapshot(&base, &request.path, &request.id)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn import_into_workspace(
    app: tauri::AppHandle,
    request: WorkspaceImportRequest,
) -> Result<WorkspaceImportResponse, HiError> {
    let _guard = workspace_io_guard("workspace.import")?;
    let base = workspace_dir(&app, &request.workspace)?;
    let imported = import_files(&base, &request.dest_dir, &request.source_paths)?;
    Ok(WorkspaceImportResponse { imported })
}

#[tauri::command]
fn export_from_workspace(
    app: tauri::AppHandle,
    request: WorkspaceExportRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let _guard = workspace_io_guard("workspace.export")?;
    let base = workspace_dir(&app, &request.workspace)?;
    export_file(&base, &request.path, &request.dest_path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn transfer_workspace_file(
    app: tauri::AppHandle,
    request: WorkspaceTransferRequest,
) -> Result<WorkspaceTransferResponse, HiError> {
    let _guard = workspace_io_guard("workspace.transfer")?;
    let from_base = workspace_dir(&app, &request.from_workspace)?;
    let to_base = workspace_dir(&app, &request.to_workspace)?;
    let path = transfer_file(
        &from_base,
        &request.from_path,
        &to_base,
        request.to_path.as_deref(),
    )?;
    Ok(WorkspaceTransferResponse { path })
}

#[tauri::command]
fn workspace_file_path(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceFilePathResponse, HiError> {
    let _guard = workspace_io_guard("workspace.file-path")?;
    let base = workspace_dir(&app, &request.workspace)?;
    Ok(WorkspaceFilePathResponse {
        path: file_path(&base, &request.path)?,
    })
}

/* -------------------------------------------------------------------------- */
/* Absolute folder browsing (Code workspace)                                  */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AbsListRequest {
    path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AbsReadRequest {
    path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AbsReadResponse {
    content: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AbsWriteRequest {
    path: String,
    content: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AbsWriteResponse {
    modified: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AbsEntry {
    path: String,
    name: String,
    is_dir: bool,
    size: u64,
    modified: u64,
}

#[tauri::command]
fn list_abs_dir(request: AbsListRequest) -> Result<Vec<AbsEntry>, HiError> {
    let dir = Path::new(&request.path);
    let mut out = Vec::new();
    let entries =
        fs::read_dir(dir).map_err(|e| HiError::from_io("abs.list", "Could not open folder", &e))?;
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
fn read_abs_text(request: AbsReadRequest) -> Result<AbsReadResponse, HiError> {
    let meta = fs::metadata(&request.path)
        .map_err(|e| HiError::from_io("abs.read", "Could not open file", &e))?;
    if meta.len() > 5 * 1024 * 1024 {
        return Err(HiError::malformed_input(
            "abs.read",
            "File is larger than 5 MB. Open it in an external editor.",
        ));
    }
    let bytes = fs::read(&request.path)
        .map_err(|e| HiError::from_io("abs.read", "File is not readable", &e))?;
    let content = String::from_utf8(bytes)
        .map_err(|_| HiError::malformed_input("abs.read", "File is not readable as UTF-8 text."))?;
    Ok(AbsReadResponse { content })
}

#[tauri::command]
fn write_abs_text(request: AbsWriteRequest) -> Result<AbsWriteResponse, HiError> {
    fs::write(&request.path, &request.content)
        .map_err(|e| HiError::from_io("abs.write", "Could not save file", &e))?;
    Ok(AbsWriteResponse { modified: now_ms() })
}

/* -------------------------------------------------------------------------- */
/* Git operations                                                             */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitPathRequest {
    path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitCommitRequest {
    path: String,
    message: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitDiffRequest {
    path: String,
    staged: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitBranchRequest {
    path: String,
    name: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitPatchRequest {
    path: String,
    patch: String,
    reverse: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitStashPushRequest {
    path: String,
    message: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitStashRefRequest {
    path: String,
    reference: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitStashEntry {
    reference: String,
    message: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitChange {
    status: String,
    path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitCommit {
    hash: String,
    subject: String,
    date: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitInfo {
    is_repo: bool,
    branch: String,
    changes: Vec<GitChange>,
    commits: Vec<GitCommit>,
}

fn ensure_git_folder(path: &str) -> Result<(), HiError> {
    if !Path::new(path).is_dir() {
        return Err(HiError::not_found("git", "Folder not found."));
    }
    Ok(())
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

fn git_run(dir: &str, args: &[&str]) -> Result<String, HiError> {
    let output = Command::new("git")
        .arg("-c")
        .arg("core.longpaths=true")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .env("GIT_EDITOR", "true")
        .output()
        .map_err(|e| {
            HiError::from_io_code(ErrorCode::BackendFailure, "git", "Could not run git", &e)
        })?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let out = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Err(HiError::backend_failure(
            "git",
            if err.is_empty() { out } else { err },
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[tauri::command]
fn git_info(request: GitPathRequest) -> Result<GitInfo, HiError> {
    ensure_git_folder(&request.path)?;
    let path = &request.path;
    let Some(branch) = git_output(path, &["rev-parse", "--abbrev-ref", "HEAD"]) else {
        return Ok(GitInfo {
            is_repo: false,
            branch: String::new(),
            changes: Vec::new(),
            commits: Vec::new(),
        });
    };
    let branch = branch.trim().to_string();
    let mut changes = Vec::new();
    if let Some(status) = git_output(path, &["status", "--short", "--untracked-files=no"]) {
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
        path,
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

#[tauri::command]
fn git_stage_all(request: GitPathRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    git_run(&request.path, &["add", "-A"])?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_commit(request: GitCommitRequest) -> Result<String, HiError> {
    ensure_git_folder(&request.path)?;
    let trimmed = request.message.trim();
    if trimmed.is_empty() {
        return Err(HiError::malformed_input(
            "git.commit",
            "Enter a commit message.",
        ));
    }
    git_run(&request.path, &["commit", "-m", trimmed])?;
    Ok(git_run(&request.path, &["log", "-1", "--oneline"])
        .unwrap_or_else(|_| "Committed".into())
        .trim()
        .to_string())
}

#[tauri::command]
fn git_diff(request: GitDiffRequest) -> Result<String, HiError> {
    ensure_git_folder(&request.path)?;
    let mut args = vec!["diff", "--no-color"];
    if request.staged {
        args.push("--cached");
    }
    let diff = git_run(&request.path, &args)?;
    Ok(clip(&diff, 120_000))
}

#[tauri::command]
fn git_apply_patch(request: GitPatchRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    if request.patch.trim().is_empty() {
        return Err(HiError::malformed_input("git.patch", "Nothing to apply."));
    }
    if request.patch.len() > 400_000 {
        return Err(HiError::malformed_input(
            "git.patch",
            "This patch is too large to apply from the diff view.",
        ));
    }
    // Patches are serialised and each call gets its own temp file: two overlapping
    // revert/apply calls must never share a patch path.
    static PATCH_LOCK: Mutex<()> = Mutex::new(());
    static PATCH_SEQUENCE: AtomicU64 = AtomicU64::new(1);
    let _patch_guard = PATCH_LOCK
        .lock()
        .map_err(|_| HiError::backend_failure("git.patch", "The patch queue was poisoned."))?;
    let sequence = PATCH_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let patch_path =
        std::env::temp_dir().join(format!("hi-git-{}-{}.patch", std::process::id(), sequence));
    std::fs::write(&patch_path, request.patch.as_bytes()).map_err(|e| {
        HiError::from_io_code(
            ErrorCode::BackendFailure,
            "git.patch",
            "Could not stage the patch file",
            &e,
        )
    })?;
    let patch_arg = patch_path.to_string_lossy().to_string();
    let mut args = vec!["apply", "--whitespace=nowarn"];
    if request.reverse {
        args.push("--reverse");
    }
    args.push(patch_arg.as_str());
    let result = git_run(&request.path, &args);
    let _ = std::fs::remove_file(&patch_path);
    result?;
    Ok(WorkspaceAckResponse { ok: true })
}

fn validate_stash_reference(reference: &str) -> Result<String, HiError> {
    let trimmed = reference.trim();
    let valid = trimmed.starts_with("stash@{")
        && trimmed.ends_with('}')
        && trimmed.len() > 8
        && trimmed[7..trimmed.len() - 1]
            .chars()
            .all(|c| c.is_ascii_digit());
    if !valid {
        return Err(HiError::malformed_input(
            "git.stash",
            "Choose a stash entry from the list.",
        ));
    }
    Ok(trimmed.to_string())
}

#[tauri::command]
fn git_merge(request: GitBranchRequest) -> Result<String, HiError> {
    ensure_git_folder(&request.path)?;
    let name = validate_branch_name(&request.path, &request.name)?;
    git_run(&request.path, &["merge", "--no-edit", &name])?;
    Ok(git_run(&request.path, &["log", "-1", "--oneline"])
        .unwrap_or_else(|_| format!("Merged {name}"))
        .trim()
        .to_string())
}

#[tauri::command]
fn git_rebase(request: GitBranchRequest) -> Result<String, HiError> {
    ensure_git_folder(&request.path)?;
    let name = validate_branch_name(&request.path, &request.name)?;
    let out = git_run(&request.path, &["rebase", &name])?;
    Ok(out.trim().to_string())
}

#[tauri::command]
fn git_merge_abort(request: GitPathRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    git_run(&request.path, &["merge", "--abort"])?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_rebase_abort(request: GitPathRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    git_run(&request.path, &["rebase", "--abort"])?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_stash_push(request: GitStashPushRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    let message = request.message.trim();
    if message.is_empty() {
        git_run(&request.path, &["stash", "push"])?;
    } else {
        git_run(&request.path, &["stash", "push", "-m", message])?;
    }
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_stash_list(request: GitPathRequest) -> Result<Vec<GitStashEntry>, HiError> {
    ensure_git_folder(&request.path)?;
    let out = git_output(
        &request.path,
        &["stash", "list", "--pretty=format:%gd%x1f%s"],
    )
    .unwrap_or_default();
    Ok(out
        .lines()
        .filter_map(|line| {
            let mut parts = line.splitn(2, '\u{1f}');
            let reference = parts.next().unwrap_or("").trim().to_string();
            if reference.is_empty() {
                return None;
            }
            let message = parts.next().unwrap_or("").to_string();
            Some(GitStashEntry { reference, message })
        })
        .collect())
}

#[tauri::command]
fn git_stash_apply(request: GitStashRefRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    let reference = validate_stash_reference(&request.reference)?;
    git_run(&request.path, &["stash", "apply", &reference])?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_stash_pop(request: GitStashRefRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    let reference = validate_stash_reference(&request.reference)?;
    git_run(&request.path, &["stash", "pop", &reference])?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_stash_drop(request: GitStashRefRequest) -> Result<WorkspaceAckResponse, HiError> {
    ensure_git_folder(&request.path)?;
    let reference = validate_stash_reference(&request.reference)?;
    git_run(&request.path, &["stash", "drop", &reference])?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn git_branches(request: GitPathRequest) -> Result<Vec<String>, HiError> {
    ensure_git_folder(&request.path)?;
    let out = git_run(&request.path, &["branch", "--format=%(refname:short)"])?;
    Ok(out
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect())
}

fn validate_branch_name(path: &str, name: &str) -> Result<String, HiError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(HiError::malformed_input(
            "git.branch",
            "Enter a branch name.",
        ));
    }
    git_run(path, &["check-ref-format", "--branch", trimmed])?;
    Ok(trimmed.to_string())
}

#[tauri::command]
fn git_create_branch(request: GitBranchRequest) -> Result<String, HiError> {
    ensure_git_folder(&request.path)?;
    let trimmed = validate_branch_name(&request.path, &request.name)?;
    git_run(&request.path, &["checkout", "-b", &trimmed])?;
    Ok(
        git_run(&request.path, &["rev-parse", "--abbrev-ref", "HEAD"])
            .unwrap_or_else(|_| trimmed.clone())
            .trim()
            .to_string(),
    )
}

#[tauri::command]
fn git_switch_branch(request: GitBranchRequest) -> Result<String, HiError> {
    ensure_git_folder(&request.path)?;
    let trimmed = request.name.trim();
    if trimmed.is_empty() {
        return Err(HiError::malformed_input("git.branch", "Choose a branch."));
    }
    git_run(&request.path, &["checkout", trimmed])?;
    Ok(
        git_run(&request.path, &["rev-parse", "--abbrev-ref", "HEAD"])
            .unwrap_or_else(|_| trimmed.to_string())
            .trim()
            .to_string(),
    )
}

/* -------------------------------------------------------------------------- */
/* EngineAdapter and ServiceAdapter commands                                  */
/* -------------------------------------------------------------------------- */

#[tauri::command]
fn detect_engines() -> EngineDiscoveryResponse {
    EngineDiscoveryResponse {
        engines: discover_engines(),
    }
}

#[tauri::command]
fn engine_preflight(request: EnginePreflightRequest) -> Result<EnginePreflightResponse, HiError> {
    contracts::engine_preflight(&request)
}

#[tauri::command]
fn run_command(request: EngineRunRequest) -> Result<CommandResult, HiError> {
    run_command_inner(&request)
}

fn run_command_inner(request: &EngineRunRequest) -> Result<CommandResult, HiError> {
    contracts::run_command(request)
}

#[tauri::command]
fn cancel_operation(request: EngineCancelRequest) -> Result<EngineCancelResponse, HiError> {
    let requested = cancel_command(&request.operation_id)?;
    Ok(EngineCancelResponse {
        operation_id: request.operation_id,
        requested,
    })
}

/* -------------------------------------------------------------------------- */
/* Terminal sessions (S7 CD-6)                                                */
/* -------------------------------------------------------------------------- */

struct TerminalSession {
    child: Child,
    /// Per-session stdin so a slow write never holds the global session registry.
    stdin: Arc<Mutex<ChildStdin>>,
    output: Arc<Mutex<Vec<u8>>>,
}

static TERMINAL_SESSIONS: OnceLock<Mutex<HashMap<String, TerminalSession>>> = OnceLock::new();
static TERMINAL_COUNTER: AtomicU64 = AtomicU64::new(0);
const TERMINAL_MAX_SESSIONS: usize = 8;
const TERMINAL_MAX_OUTPUT: usize = 200_000;

fn terminal_sessions() -> &'static Mutex<HashMap<String, TerminalSession>> {
    TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn terminal_lock(
) -> Result<std::sync::MutexGuard<'static, HashMap<String, TerminalSession>>, HiError> {
    terminal_sessions()
        .lock()
        .map_err(|_| HiError::backend_failure("terminal", "Terminal sessions are locked."))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TerminalOpenRequest {
    cwd: Option<String>,
    shell: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalSessionInfo {
    id: String,
    shell: String,
    cwd: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TerminalWriteRequest {
    id: String,
    data: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TerminalSessionRequest {
    id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalReadResponse {
    output: String,
    running: bool,
}

fn terminal_shell_command(shell: &str) -> (String, Vec<&'static str>) {
    match shell {
        "powershell" => (
            "powershell.exe".into(),
            vec!["-NoLogo", "-NoProfile", "-Command", "-"],
        ),
        "pwsh" => (
            "pwsh.exe".into(),
            vec!["-NoLogo", "-NoProfile", "-Command", "-"],
        ),
        _ => ("cmd.exe".into(), vec!["/Q"]),
    }
}

/// Drain a child pipe into the shared output buffer, keeping the newest bytes.
fn terminal_reader<R: Read + Send + 'static>(mut reader: R, sink: Arc<Mutex<Vec<u8>>>) {
    std::thread::spawn(move || {
        let mut buffer = [0u8; 4096];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(count) => {
                    if let Ok(mut guard) = sink.lock() {
                        if guard.len() + count > TERMINAL_MAX_OUTPUT {
                            let overflow =
                                (guard.len() + count - TERMINAL_MAX_OUTPUT).min(guard.len());
                            guard.drain(..overflow);
                        }
                        guard.extend_from_slice(&buffer[..count]);
                    }
                }
            }
        }
    });
}

#[tauri::command]
fn terminal_open(request: TerminalOpenRequest) -> Result<TerminalSessionInfo, HiError> {
    let cwd = match request.cwd.as_deref() {
        Some(value) if !value.trim().is_empty() => PathBuf::from(value),
        _ => std::env::current_dir().map_err(|e| {
            HiError::backend_failure(
                "terminal.open",
                format!("Could not resolve the working folder: {e}"),
            )
        })?,
    };
    if !cwd.is_dir() {
        return Err(HiError::not_found(
            "terminal.open",
            "Working folder not found.",
        ));
    }
    let requested_shell = request.shell.unwrap_or_else(|| "cmd".into());
    let (program, args) = terminal_shell_command(&requested_shell);
    let mut map = terminal_lock()?;
    if map.len() >= TERMINAL_MAX_SESSIONS {
        return Err(HiError::conflict(
            "terminal.open",
            format!("Close a terminal before opening more than {TERMINAL_MAX_SESSIONS}."),
        ));
    }
    let mut command = Command::new(&program);
    command
        .args(&args)
        .current_dir(&cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn().map_err(|e| {
        HiError::backend_failure("terminal.open", format!("Could not start {program}: {e}"))
    })?;
    let stdin = match child.stdin.take() {
        Some(stdin) => Arc::new(Mutex::new(stdin)),
        None => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(HiError::backend_failure(
                "terminal.open",
                "The shell did not provide a stdin pipe.",
            ));
        }
    };
    let output = Arc::new(Mutex::new(Vec::new()));
    if let Some(pipe) = child.stdout.take() {
        terminal_reader(pipe, output.clone());
    }
    if let Some(pipe) = child.stderr.take() {
        terminal_reader(pipe, output.clone());
    }
    let id = format!(
        "term-{}-{}",
        now_ms(),
        TERMINAL_COUNTER.fetch_add(1, Ordering::SeqCst)
    );
    map.insert(
        id.clone(),
        TerminalSession {
            child,
            stdin,
            output,
        },
    );
    Ok(TerminalSessionInfo {
        id,
        shell: program,
        cwd: cwd.display().to_string(),
    })
}

#[tauri::command]
fn terminal_write(request: TerminalWriteRequest) -> Result<(), HiError> {
    if request.data.len() > 8192 {
        return Err(HiError::malformed_input(
            "terminal.write",
            "Terminal input is limited to 8192 characters.",
        ));
    }
    let stdin = {
        let map = terminal_lock()?;
        let session = map.get(&request.id).ok_or_else(|| {
            HiError::not_found("terminal.write", "This terminal session has ended.")
        })?;
        session.stdin.clone()
    };
    // The registry lock is released before the blocking write.
    let mut stdin = stdin.lock().map_err(|_| {
        HiError::backend_failure("terminal.write", "The shell input pipe is locked.")
    })?;
    stdin
        .write_all(request.data.as_bytes())
        .and_then(|_| stdin.flush())
        .map_err(|e| {
            HiError::backend_failure(
                "terminal.write",
                format!("Could not write to the shell: {e}"),
            )
        })
}

#[tauri::command]
fn terminal_read(request: TerminalSessionRequest) -> Result<TerminalReadResponse, HiError> {
    let mut map = terminal_lock()?;
    let session = map
        .get_mut(&request.id)
        .ok_or_else(|| HiError::not_found("terminal.read", "This terminal session has ended."))?;
    let output = session
        .output
        .lock()
        .map(|mut guard| std::mem::take(&mut *guard))
        .unwrap_or_default();
    let running = matches!(session.child.try_wait(), Ok(None));
    Ok(TerminalReadResponse {
        output: String::from_utf8_lossy(&output).to_string(),
        running,
    })
}

#[tauri::command]
fn terminal_close(request: TerminalSessionRequest) -> Result<(), HiError> {
    let mut map = terminal_lock()?;
    if let Some(mut session) = map.remove(&request.id) {
        let _ = session.child.kill();
        let _ = session.child.wait();
    }
    Ok(())
}

/* -------------------------------------------------------------------------- */
/* Language Server Protocol sessions (S8 CD-3)                                */
/* -------------------------------------------------------------------------- */

struct LspSession {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    messages: Arc<Mutex<Vec<serde_json::Value>>>,
    stderr: Arc<Mutex<Vec<u8>>>,
}

static LSP_SESSIONS: OnceLock<Mutex<HashMap<String, LspSession>>> = OnceLock::new();
static LSP_COUNTER: AtomicU64 = AtomicU64::new(0);
const LSP_MAX_SESSIONS: usize = 4;
const LSP_MAX_MESSAGES: usize = 2000;
const LSP_MAX_MESSAGE_BYTES: usize = 8_000_000;

fn lsp_sessions() -> &'static Mutex<HashMap<String, LspSession>> {
    LSP_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn lsp_lock() -> Result<std::sync::MutexGuard<'static, HashMap<String, LspSession>>, HiError> {
    lsp_sessions()
        .lock()
        .map_err(|_| HiError::backend_failure("lsp", "Language server sessions are locked."))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LspOpenRequest {
    cwd: String,
    command: String,
    args: Option<Vec<String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LspSessionInfo {
    id: String,
    command: String,
    cwd: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LspSessionRequest {
    id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LspWriteRequest {
    id: String,
    message: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LspReadResponse {
    messages: Vec<serde_json::Value>,
    stderr: String,
    running: bool,
}

/// Parse Content-Length framed JSON-RPC messages. A malformed frame ends the reader
/// rather than guessing at message boundaries.
fn lsp_reader<R: Read + Send + 'static>(
    reader: R,
    messages: Arc<Mutex<Vec<serde_json::Value>>>,
) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(reader);
        loop {
            let mut content_length: Option<usize> = None;
            loop {
                let mut line = String::new();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => return,
                    Ok(_) => {}
                }
                if line == "\r\n" || line == "\n" {
                    break;
                }
                if let Some(value) = line.trim().strip_prefix("Content-Length:") {
                    content_length = value.trim().parse::<usize>().ok();
                }
            }
            let Some(length) = content_length else {
                continue;
            };
            if length == 0 || length > LSP_MAX_MESSAGE_BYTES {
                return;
            }
            let mut body = vec![0u8; length];
            if reader.read_exact(&mut body).is_err() {
                return;
            }
            let Ok(value) = serde_json::from_slice::<serde_json::Value>(&body) else {
                continue;
            };
            if let Ok(mut queue) = messages.lock() {
                if queue.len() >= LSP_MAX_MESSAGES {
                    let excess = queue.len() - LSP_MAX_MESSAGES + 1;
                    queue.drain(..excess);
                }
                queue.push(value);
            }
        }
    });
}

fn lsp_stderr_reader<R: Read + Send + 'static>(reader: R, sink: Arc<Mutex<Vec<u8>>>) {
    std::thread::spawn(move || {
        let mut reader = reader;
        let mut buffer = [0u8; 2048];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) | Err(_) => return,
                Ok(count) => {
                    if let Ok(mut guard) = sink.lock() {
                        if guard.len() + count > 32_768 {
                            let overflow = (guard.len() + count - 32_768).min(guard.len());
                            guard.drain(..overflow);
                        }
                        guard.extend_from_slice(&buffer[..count]);
                    }
                }
            }
        }
    });
}

#[tauri::command]
fn lsp_open(request: LspOpenRequest) -> Result<LspSessionInfo, HiError> {
    let cwd = PathBuf::from(request.cwd.trim());
    if !cwd.is_dir() {
        return Err(HiError::not_found("lsp.open", "Project folder not found."));
    }
    let program = request.command.trim();
    if program.is_empty() || program.len() > 1024 {
        return Err(HiError::malformed_input(
            "lsp.open",
            "A language server command is required.",
        ));
    }
    let args = request.args.unwrap_or_default();
    if args.len() > 64 || args.iter().any(|arg| arg.len() > 2048) {
        return Err(HiError::malformed_input(
            "lsp.open",
            "The language server argument list is too large.",
        ));
    }
    let mut map = lsp_lock()?;
    if map.len() >= LSP_MAX_SESSIONS {
        return Err(HiError::conflict(
            "lsp.open",
            format!("Close a language server before opening more than {LSP_MAX_SESSIONS}."),
        ));
    }
    let mut command = Command::new(program);
    command
        .args(&args)
        .current_dir(&cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn().map_err(|e| {
        HiError::backend_failure("lsp.open", format!("Could not start {program}: {e}"))
    })?;
    let stdin = match child.stdin.take() {
        Some(stdin) => Arc::new(Mutex::new(stdin)),
        None => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(HiError::backend_failure(
                "lsp.open",
                "The language server did not provide a stdin pipe.",
            ));
        }
    };
    let messages = Arc::new(Mutex::new(Vec::new()));
    let stderr = Arc::new(Mutex::new(Vec::new()));
    if let Some(pipe) = child.stdout.take() {
        lsp_reader(pipe, messages.clone());
    }
    if let Some(pipe) = child.stderr.take() {
        lsp_stderr_reader(pipe, stderr.clone());
    }
    let id = format!(
        "lsp-{}-{}",
        now_ms(),
        LSP_COUNTER.fetch_add(1, Ordering::SeqCst)
    );
    map.insert(
        id.clone(),
        LspSession {
            child,
            stdin,
            messages,
            stderr,
        },
    );
    Ok(LspSessionInfo {
        id,
        command: program.to_string(),
        cwd: cwd.display().to_string(),
    })
}

#[tauri::command]
fn lsp_write(request: LspWriteRequest) -> Result<(), HiError> {
    if request.message.len() > LSP_MAX_MESSAGE_BYTES {
        return Err(HiError::malformed_input(
            "lsp.write",
            "The language server message is too large.",
        ));
    }
    let value: serde_json::Value = serde_json::from_str(&request.message)
        .map_err(|_| HiError::malformed_input("lsp.write", "The message is not valid JSON."))?;
    let body = serde_json::to_vec(&value).map_err(|e| {
        HiError::backend_failure("lsp.write", format!("Could not encode the message: {e}"))
    })?;
    let stdin = {
        let map = lsp_lock()?;
        let session = map
            .get(&request.id)
            .ok_or_else(|| HiError::not_found("lsp.write", "This language server has ended."))?;
        session.stdin.clone()
    };
    let mut stdin = stdin
        .lock()
        .map_err(|_| HiError::backend_failure("lsp.write", "The language server pipe is locked."))?;
    write!(stdin, "Content-Length: {}\r\n\r\n", body.len())
        .and_then(|_| stdin.write_all(&body))
        .and_then(|_| stdin.flush())
        .map_err(|e| {
            HiError::backend_failure(
                "lsp.write",
                format!("Could not write to the language server: {e}"),
            )
        })
}

#[tauri::command]
fn lsp_read(request: LspSessionRequest) -> Result<LspReadResponse, HiError> {
    let mut map = lsp_lock()?;
    let session = map
        .get_mut(&request.id)
        .ok_or_else(|| HiError::not_found("lsp.read", "This language server has ended."))?;
    let messages = session
        .messages
        .lock()
        .map(|mut queue| std::mem::take(&mut *queue))
        .unwrap_or_default();
    let stderr = session
        .stderr
        .lock()
        .map(|mut buffer| String::from_utf8_lossy(&std::mem::take(&mut *buffer)).to_string())
        .unwrap_or_default();
    let running = matches!(session.child.try_wait(), Ok(None));
    Ok(LspReadResponse {
        messages,
        stderr,
        running,
    })
}

#[tauri::command]
fn lsp_close(request: LspSessionRequest) -> Result<(), HiError> {
    let mut map = lsp_lock()?;
    if let Some(mut session) = map.remove(&request.id) {
        let _ = session.child.kill();
        let _ = session.child.wait();
    }
    Ok(())
}

/* -------------------------------------------------------------------------- */
/* Debug Adapter Protocol sessions (S8 CD-8)                                  */
/* -------------------------------------------------------------------------- */

struct DapSession {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    messages: Arc<Mutex<Vec<serde_json::Value>>>,
    stderr: Arc<Mutex<Vec<u8>>>,
}

static DAP_SESSIONS: OnceLock<Mutex<HashMap<String, DapSession>>> = OnceLock::new();
static DAP_COUNTER: AtomicU64 = AtomicU64::new(0);
const DAP_MAX_SESSIONS: usize = 4;

fn dap_sessions() -> &'static Mutex<HashMap<String, DapSession>> {
    DAP_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn dap_lock() -> Result<std::sync::MutexGuard<'static, HashMap<String, DapSession>>, HiError> {
    dap_sessions()
        .lock()
        .map_err(|_| HiError::backend_failure("dap", "Debug adapter sessions are locked."))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DapOpenRequest {
    cwd: String,
    command: String,
    args: Option<Vec<String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DapSessionInfo {
    id: String,
    command: String,
    cwd: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DapWriteRequest {
    id: String,
    message: String,
}

#[tauri::command]
fn dap_open(request: DapOpenRequest) -> Result<DapSessionInfo, HiError> {
    let cwd = PathBuf::from(request.cwd.trim());
    if !cwd.is_dir() {
        return Err(HiError::not_found("dap.open", "Project folder not found."));
    }
    let program = request.command.trim();
    if program.is_empty() || program.len() > 1024 {
        return Err(HiError::malformed_input(
            "dap.open",
            "A debug adapter command is required.",
        ));
    }
    let args = request.args.unwrap_or_default();
    if args.len() > 64 || args.iter().any(|arg| arg.len() > 2048) {
        return Err(HiError::malformed_input(
            "dap.open",
            "The debug adapter argument list is too large.",
        ));
    }
    let mut map = dap_lock()?;
    if map.len() >= DAP_MAX_SESSIONS {
        return Err(HiError::conflict(
            "dap.open",
            format!("Close a debug session before opening more than {DAP_MAX_SESSIONS}."),
        ));
    }
    let mut command = Command::new(program);
    command
        .args(&args)
        .current_dir(&cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn().map_err(|e| {
        HiError::backend_failure("dap.open", format!("Could not start {program}: {e}"))
    })?;
    let stdin = match child.stdin.take() {
        Some(stdin) => Arc::new(Mutex::new(stdin)),
        None => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(HiError::backend_failure(
                "dap.open",
                "The debug adapter did not provide a stdin pipe.",
            ));
        }
    };
    let messages = Arc::new(Mutex::new(Vec::new()));
    let stderr = Arc::new(Mutex::new(Vec::new()));
    if let Some(pipe) = child.stdout.take() {
        lsp_reader(pipe, messages.clone());
    }
    if let Some(pipe) = child.stderr.take() {
        lsp_stderr_reader(pipe, stderr.clone());
    }
    let id = format!(
        "dap-{}-{}",
        now_ms(),
        DAP_COUNTER.fetch_add(1, Ordering::SeqCst)
    );
    map.insert(
        id.clone(),
        DapSession {
            child,
            stdin,
            messages,
            stderr,
        },
    );
    Ok(DapSessionInfo {
        id,
        command: program.to_string(),
        cwd: cwd.display().to_string(),
    })
}

#[tauri::command]
fn dap_write(request: DapWriteRequest) -> Result<(), HiError> {
    if request.message.len() > LSP_MAX_MESSAGE_BYTES {
        return Err(HiError::malformed_input(
            "dap.write",
            "The debug adapter message is too large.",
        ));
    }
    let value: serde_json::Value = serde_json::from_str(&request.message)
        .map_err(|_| HiError::malformed_input("dap.write", "The message is not valid JSON."))?;
    let body = serde_json::to_vec(&value).map_err(|e| {
        HiError::backend_failure("dap.write", format!("Could not encode the message: {e}"))
    })?;
    let stdin = {
        let map = dap_lock()?;
        let session = map
            .get(&request.id)
            .ok_or_else(|| HiError::not_found("dap.write", "This debug adapter has ended."))?;
        session.stdin.clone()
    };
    let mut stdin = stdin
        .lock()
        .map_err(|_| HiError::backend_failure("dap.write", "The debug adapter pipe is locked."))?;
    write!(stdin, "Content-Length: {}\r\n\r\n", body.len())
        .and_then(|_| stdin.write_all(&body))
        .and_then(|_| stdin.flush())
        .map_err(|e| {
            HiError::backend_failure(
                "dap.write",
                format!("Could not write to the debug adapter: {e}"),
            )
        })
}

#[tauri::command]
fn dap_read(request: LspSessionRequest) -> Result<LspReadResponse, HiError> {
    let mut map = dap_lock()?;
    let session = map
        .get_mut(&request.id)
        .ok_or_else(|| HiError::not_found("dap.read", "This debug adapter has ended."))?;
    let messages = session
        .messages
        .lock()
        .map(|mut queue| std::mem::take(&mut *queue))
        .unwrap_or_default();
    let stderr = session
        .stderr
        .lock()
        .map(|mut buffer| String::from_utf8_lossy(&std::mem::take(&mut *buffer)).to_string())
        .unwrap_or_default();
    let running = matches!(session.child.try_wait(), Ok(None));
    Ok(LspReadResponse {
        messages,
        stderr,
        running,
    })
}

#[tauri::command]
fn dap_close(request: LspSessionRequest) -> Result<(), HiError> {
    let mut map = dap_lock()?;
    if let Some(mut session) = map.remove(&request.id) {
        let _ = session.child.kill();
        let _ = session.child.wait();
    }
    Ok(())
}

#[tauri::command]
fn version_info() -> Result<VersionInfo, HiError> {
    contracts::version_info()
}

#[tauri::command]
fn probe_url(request: ServiceProbeRequest) -> Result<ServiceProbeResponse, HiError> {
    if !(request.url.starts_with("http://") || request.url.starts_with("https://")) {
        return Err(HiError::malformed_input(
            "service.probe",
            "Only http:// and https:// URLs are supported.",
        ));
    }
    let start = Instant::now();
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_millis(1500))
        .timeout(Duration::from_millis(3000))
        .build();
    match agent.get(&request.url).call() {
        Ok(resp) => Ok(ServiceProbeResponse {
            ok: true,
            status: resp.status(),
            latency_ms: start.elapsed().as_millis(),
            error: String::new(),
        }),
        Err(ureq::Error::Status(code, _)) => Ok(ServiceProbeResponse {
            ok: true,
            status: code,
            latency_ms: start.elapsed().as_millis(),
            error: String::new(),
        }),
        Err(err) => Ok(ServiceProbeResponse {
            ok: false,
            status: 0,
            latency_ms: start.elapsed().as_millis(),
            error: err.to_string(),
        }),
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), HiError> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(HiError::malformed_input(
            "external.open",
            "Only http:// and https:// URLs can be opened externally.",
        ));
    }
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut command = Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler").arg(&url);
        command
    };
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = Command::new("open");
        command.arg(&url);
        command
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = {
        let mut command = Command::new("xdg-open");
        command.arg(&url);
        command
    };
    command
        .spawn()
        .map_err(|e| HiError::backend_failure("external.open", format!("Could not launch the system browser: {e}")))?;
    Ok(())
}

#[tauri::command]
fn http_request(request: ServiceRequest) -> Result<HttpResult, HiError> {
    if !(request.url.starts_with("http://") || request.url.starts_with("https://")) {
        return Err(HiError::malformed_input(
            "service.request",
            "Only http:// and https:// URLs are supported.",
        ));
    }
    let verb = request.method.trim().to_uppercase();
    if !["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].contains(&verb.as_str()) {
        return Err(HiError::malformed_input(
            "service.request",
            "Unsupported HTTP method.",
        ));
    }
    let start = Instant::now();
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_millis(6000))
        .timeout(Duration::from_millis(30_000))
        .build();
    let mut req = agent.request(&verb, &request.url);
    for header in &request.headers {
        if !header.name.trim().is_empty() {
            req = req.set(header.name.trim(), header.value.trim());
        }
    }
    let response = if verb == "GET" || verb == "HEAD" {
        req.call()
    } else if let Some(encoded) = request.body_base64.as_deref() {
        let bytes = B64.decode(encoded).map_err(|_| {
            HiError::malformed_input("service.request", "Request body is not valid base64.")
        })?;
        req.send_bytes(&bytes)
    } else {
        match request.body.as_deref() {
            Some(text) if !text.is_empty() => req.send_string(text),
            _ => req.call(),
        }
    };
    let resp = match response {
        Ok(r) => r,
        Err(ureq::Error::Status(_, r)) => r,
        Err(err) => return Err(map_http_error(err)),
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
    reader
        .read_to_end(&mut raw)
        .map_err(|e| HiError::from_io("service.request", "Could not read response", &e))?;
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

/* -------------------------------------------------------------------------- */
/* Backup and restore                                                         */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct BackupCreateRequest {
    dest_path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct BackupRestoreRequest {
    archive_path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct BackupResult {
    path: String,
    files: u32,
    bytes: u64,
}

fn zip_walk(
    dir: &Path,
    prefix: &str,
    writer: &mut zip::ZipWriter<fs::File>,
    files: &mut u32,
    bytes: &mut u64,
) -> Result<(), HiError> {
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    let entries = fs::read_dir(dir)
        .map_err(|e| HiError::from_io("backup.create", "Could not read workspace folder", &e))?;
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let rel = format!("{prefix}/{name}");
        if path.is_dir() {
            zip_walk(&path, &rel, writer, files, bytes)?;
        } else if path.is_file() {
            let data = fs::read(&path)
                .map_err(|e| HiError::from_io("backup.create", "Could not read file", &e))?;
            writer
                .start_file::<_, ()>(rel, options)
                .map_err(|e| HiError::persistence_failure("backup.create", e.to_string()))?;
            writer
                .write_all(&data)
                .map_err(|e| HiError::persistence_failure("backup.create", e.to_string()))?;
            *files += 1;
            *bytes += data.len() as u64;
        }
    }
    Ok(())
}

#[tauri::command]
fn create_backup(
    app: tauri::AppHandle,
    request: BackupCreateRequest,
) -> Result<BackupResult, HiError> {
    let _guard = workspace_io_guard("backup.create")?;
    let root = workspaces_root(&app)?;
    let dest = Path::new(&request.dest_path);
    if let Some(parent) = dest.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let file = fs::File::create(dest)
        .map_err(|e| HiError::from_io("backup.create", "Could not create backup file", &e))?;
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
        .map_err(|e| HiError::persistence_failure("backup.create", e.to_string()))?;
    writer
        .write_all(
            serde_json::to_string_pretty(&manifest)
                .unwrap_or_default()
                .as_bytes(),
        )
        .map_err(|e| HiError::persistence_failure("backup.create", e.to_string()))?;
    let mut files = 0u32;
    let mut bytes = 0u64;
    zip_walk(&root, "workspaces", &mut writer, &mut files, &mut bytes)?;
    writer
        .finish()
        .map_err(|e| HiError::persistence_failure("backup.create", e.to_string()))?;
    Ok(BackupResult {
        path: request.dest_path,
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

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct RestoreResult {
    files: u32,
    safety_backup: String,
}

static WORKSPACE_IO_LOCK: Mutex<()> = Mutex::new(());
static WORKSPACE_PATH_COUNTER: AtomicU64 = AtomicU64::new(0);

fn workspace_io_guard(operation: &str) -> Result<std::sync::MutexGuard<'static, ()>, HiError> {
    WORKSPACE_IO_LOCK
        .lock()
        .map_err(|_| HiError::backend_failure(operation, "Workspace restore lock is unavailable."))
}

fn unique_absent_child(parent: &Path, prefix: &str) -> Result<PathBuf, HiError> {
    for _ in 0..128 {
        let candidate = parent.join(format!(
            "{prefix}-{}-{}",
            now_ms(),
            WORKSPACE_PATH_COUNTER.fetch_add(1, Ordering::SeqCst)
        ));
        match fs::symlink_metadata(&candidate) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(candidate),
            Ok(_) => continue,
            Err(error) => {
                return Err(HiError::from_io(
                    "backup.restore",
                    "Could not inspect restore path",
                    &error,
                ))
            }
        }
    }
    Err(HiError::persistence_failure(
        "backup.restore",
        "Could not allocate a unique restore path.",
    ))
}

const WORKSPACE_RESTORE_JOURNAL_FILE: &str = ".workspace-restore-journal.json";
const WORKSPACE_RESTORE_JOURNAL_VERSION: u32 = 1;
const WORKSPACE_RESTORE_JOURNAL_MAX_BYTES: u64 = 64 * 1024;

#[cfg(test)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum WorkspaceRestoreCrashPoint {
    AfterJournal,
    AfterRootRenamed,
    AfterStagingRenamed,
    AfterOldRemoved,
}

#[cfg(test)]
thread_local! {
    static WORKSPACE_RESTORE_CRASH_POINT: std::cell::Cell<Option<WorkspaceRestoreCrashPoint>> =
        const { std::cell::Cell::new(None) };
}

#[cfg(test)]
fn maybe_workspace_restore_crash(point: WorkspaceRestoreCrashPoint) {
    let should_crash = WORKSPACE_RESTORE_CRASH_POINT.with(|slot| slot.get() == Some(point));
    if should_crash {
        panic!("simulated workspace restore crash at {point:?}");
    }
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct WorkspaceRestoreJournal {
    version: u32,
    root: String,
    staging: String,
    old: Option<String>,
    safety: String,
}

struct WorkspaceRestorePaths {
    staging: PathBuf,
    old: Option<PathBuf>,
}

fn workspace_restore_journal_path(parent: &Path) -> PathBuf {
    parent.join(WORKSPACE_RESTORE_JOURNAL_FILE)
}

fn journal_relative_path(parent: &Path, path: &Path) -> Result<String, HiError> {
    let rel = path.strip_prefix(parent).map_err(|_| {
        HiError::persistence_failure(
            "backup.restore",
            "Workspace restore path is not under the workspace parent.",
        )
    })?;
    let mut names = Vec::new();
    for component in rel.components() {
        match component {
            Component::Normal(name) => names.push(name.to_string_lossy().to_string()),
            _ => {
                return Err(HiError::persistence_failure(
                    "backup.restore",
                    "Workspace restore path contains an unsafe component.",
                ))
            }
        }
    }
    if names.is_empty() {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore path is empty.",
        ));
    }
    Ok(names.join("/"))
}

fn journal_single_component<'a>(value: &'a str, label: &str) -> Result<&'a str, HiError> {
    let mut components = Path::new(value).components();
    let name = match components.next() {
        Some(Component::Normal(name)) => name,
        _ => {
            return Err(HiError::persistence_failure(
                "backup.restore",
                format!("Workspace restore journal {label} path is unsafe."),
            ))
        }
    };
    if components.next().is_some() {
        return Err(HiError::persistence_failure(
            "backup.restore",
            format!("Workspace restore journal {label} path is unsafe."),
        ));
    }
    name.to_str().ok_or_else(|| {
        HiError::persistence_failure(
            "backup.restore",
            format!("Workspace restore journal {label} path is not valid UTF-8."),
        )
    })
}

fn journal_prefixed_component<'a>(
    value: &'a str,
    label: &str,
    prefix: &str,
) -> Result<&'a str, HiError> {
    let name = journal_single_component(value, label)?;
    if !name.starts_with(prefix) {
        return Err(HiError::persistence_failure(
            "backup.restore",
            format!("Workspace restore journal {label} path has an unexpected name."),
        ));
    }
    Ok(name)
}

fn journal_safety_parts(value: &str) -> Result<(), HiError> {
    let mut components = Path::new(value).components();
    match components.next() {
        Some(Component::Normal(name)) if name == "restore-safety" => {}
        _ => {
            return Err(HiError::persistence_failure(
                "backup.restore",
                "Workspace restore journal safety path is unsafe.",
            ))
        }
    }
    let Some(Component::Normal(name)) = components.next() else {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal safety path is unsafe.",
        ));
    };
    if components.next().is_some()
        || !name
            .to_str()
            .map(|name| name.starts_with("workspace-"))
            .unwrap_or(false)
    {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal safety path is unsafe.",
        ));
    }
    Ok(())
}

fn sync_directory_for_restore(parent: &Path) -> Result<(), HiError> {
    #[cfg(unix)]
    {
        fs::File::open(parent)
            .and_then(|dir| dir.sync_all())
            .map_err(|error| {
                HiError::from_io(
                    "backup.restore",
                    "Could not synchronize the workspace parent directory",
                    &error,
                )
            })
    }
    #[cfg(not(unix))]
    {
        // Windows does not expose a portable way to fsync a directory handle.
        // The journal file itself is fsync'd before every rename.
        let _ = parent;
        Ok(())
    }
}

fn read_workspace_restore_journal(
    parent: &Path,
) -> Result<Option<WorkspaceRestoreJournal>, HiError> {
    let path = workspace_restore_journal_path(parent);
    let metadata = match fs::symlink_metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(HiError::from_io(
                "backup.restore",
                "Could not inspect the workspace restore journal",
                &error,
            ))
        }
    };
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal is not a regular file.",
        ));
    }
    if metadata.len() > WORKSPACE_RESTORE_JOURNAL_MAX_BYTES {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal is unexpectedly large.",
        ));
    }
    let text = fs::read_to_string(&path).map_err(|error| {
        HiError::from_io(
            "backup.restore",
            "Could not read the workspace restore journal",
            &error,
        )
    })?;
    let journal: WorkspaceRestoreJournal = serde_json::from_str(&text).map_err(|error| {
        HiError::persistence_failure(
            "backup.restore",
            format!("Workspace restore journal is malformed: {error}"),
        )
    })?;
    if journal.version != WORKSPACE_RESTORE_JOURNAL_VERSION {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal has an unsupported version.",
        ));
    }
    Ok(Some(journal))
}

fn write_workspace_restore_journal(
    parent: &Path,
    journal: &WorkspaceRestoreJournal,
) -> Result<(), HiError> {
    let path = workspace_restore_journal_path(parent);
    if let Ok(metadata) = fs::symlink_metadata(&path) {
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            return Err(HiError::persistence_failure(
                "backup.restore",
                "Workspace restore journal is not a regular file.",
            ));
        }
    }
    let temp = unique_absent_child(parent, ".workspace-restore-journal-tmp")?;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)
        .map_err(|error| {
            HiError::from_io(
                "backup.restore",
                "Could not create the workspace restore journal",
                &error,
            )
        })?;
    let write_result = (|| -> Result<(), HiError> {
        serde_json::to_writer_pretty(&mut file, journal).map_err(|error| {
            HiError::persistence_failure(
                "backup.restore",
                format!("Could not serialize the workspace restore journal: {error}"),
            )
        })?;
        file.write_all(b"\n").map_err(|error| {
            HiError::from_io(
                "backup.restore",
                "Could not write the workspace restore journal",
                &error,
            )
        })?;
        file.sync_all().map_err(|error| {
            HiError::from_io(
                "backup.restore",
                "Could not synchronize the workspace restore journal",
                &error,
            )
        })?;
        Ok(())
    })();
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temp);
        return Err(error);
    }
    if let Err(error) = fs::rename(&temp, &path) {
        let _ = fs::remove_file(&temp);
        return Err(HiError::from_io(
            "backup.restore",
            "Could not install the workspace restore journal",
            &error,
        ));
    }
    sync_directory_for_restore(parent)
}

fn remove_workspace_restore_journal(parent: &Path) -> Result<(), HiError> {
    let path = workspace_restore_journal_path(parent);
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            return Err(HiError::from_io(
                "backup.restore",
                "Could not remove the workspace restore journal",
                &error,
            ))
        }
    }
    sync_directory_for_restore(parent)
}

fn ensure_restore_path_is_dir(path: &Path, label: &str) -> Result<bool, HiError> {
    match fs::symlink_metadata(path) {
        Ok(metadata) => {
            if metadata.file_type().is_symlink() || !metadata.is_dir() {
                return Err(HiError::persistence_failure(
                    "backup.restore",
                    format!("Workspace restore {label} path is not a real directory."),
                ));
            }
            Ok(true)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(HiError::from_io(
            "backup.restore",
            "Could not inspect a workspace restore path",
            &error,
        )),
    }
}

fn validate_workspace_restore_journal(
    parent: &Path,
    root: &Path,
    journal: &WorkspaceRestoreJournal,
) -> Result<WorkspaceRestorePaths, HiError> {
    if journal.version != WORKSPACE_RESTORE_JOURNAL_VERSION {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal has an unsupported version.",
        ));
    }
    let root_name = journal_single_component(&journal.root, "root")?;
    let root_file_name = root
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| {
            HiError::persistence_failure(
                "backup.restore",
                "Workspace root has no valid directory name.",
            )
        })?;
    if root_name != root_file_name || parent.join(root_name) != root {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore journal root path does not match the workspace root.",
        ));
    }
    let staging_name =
        journal_prefixed_component(&journal.staging, "staging", ".workspaces-restore-")?;
    let old = match journal.old.as_deref() {
        Some(value) => Some(parent.join(journal_prefixed_component(
            value,
            "old",
            ".workspaces-old-",
        )?)),
        None => None,
    };
    journal_safety_parts(&journal.safety)?;
    // The safety snapshot must live below a real restore-safety directory.
    // Checking only the final snapshot child would accept a symlinked or
    // junctioned safety root, which could redirect writes outside app data.
    vault::ensure_real_directory(
        &parent.join("restore-safety"),
        false,
        "backup.restore",
        "restore-safety folder",
    )?;
    let staging = parent.join(staging_name);
    let safety = parent.join(&journal.safety);

    // Existence is validated with symlink_metadata so a symlinked staging,
    // old, or safety path can never redirect recovery outside the workspace
    // parent. The safety snapshot must still be present for a live journal.
    let _root_exists = ensure_restore_path_is_dir(root, "root")?;
    let _staging_exists = ensure_restore_path_is_dir(&staging, "staging")?;
    if let Some(old) = &old {
        let _old_exists = ensure_restore_path_is_dir(old, "old")?;
    }
    if !ensure_restore_path_is_dir(&safety, "safety")? {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Workspace restore safety snapshot is missing from an active journal.",
        ));
    }
    Ok(WorkspaceRestorePaths { staging, old })
}

fn remove_restore_directory(path: &Path, _label: &str) -> Result<(), HiError> {
    match fs::remove_dir_all(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(HiError::from_io(
            "backup.restore",
            "Could not remove a workspace restore directory",
            &error,
        )),
    }
}

/// Recover a crash-interrupted workspace restore while the caller holds the
/// global workspace lock. Journal paths are resolved only as direct children
/// of the workspace parent and are rejected if any of them is a symlink.
fn recover_interrupted_workspace_restore_locked(root: &Path) -> Result<(), HiError> {
    let parent = root.parent().ok_or_else(|| {
        HiError::persistence_failure("backup.restore", "Workspace root has no parent directory.")
    })?;
    let Some(journal) = read_workspace_restore_journal(parent)? else {
        return Ok(());
    };
    let paths = validate_workspace_restore_journal(parent, root, &journal)?;
    let root_exists = ensure_restore_path_is_dir(root, "root")?;
    let staging_exists = ensure_restore_path_is_dir(&paths.staging, "staging")?;
    let old_exists = match paths.old.as_deref() {
        Some(old) => ensure_restore_path_is_dir(old, "old")?,
        None => false,
    };

    if root_exists {
        if staging_exists {
            if old_exists {
                return Err(HiError::persistence_failure(
                    "backup.restore",
                    "Workspace restore journal is in an ambiguous state: both the live root, staging, and old root exist.",
                ));
            }
            // The swap had not started. The previous root is still live.
            remove_restore_directory(&paths.staging, "staging")?;
            remove_workspace_restore_journal(parent)?;
            return Ok(());
        }
        // The new root is live. Finish the cleanup that the crash interrupted.
        if let Some(old) = &paths.old {
            if old_exists {
                remove_restore_directory(old, "old")?;
            }
        }
        remove_workspace_restore_journal(parent)?;
        return Ok(());
    }

    // The live root is missing. If an old root exists, roll back to it. This
    // is the only safe choice when the restored root has not been installed.
    if let Some(old) = &paths.old {
        if !old_exists {
            return Err(HiError::persistence_failure(
                "backup.restore",
                "Workspace restore journal is corrupt: the live root and the previous root are both missing.",
            ));
        }
        fs::rename(old, root).map_err(|error| {
            HiError::from_io(
                "backup.restore",
                "Could not roll back an interrupted workspace restore",
                &error,
            )
        })?;
        if staging_exists {
            remove_restore_directory(&paths.staging, "staging")?;
        }
        remove_workspace_restore_journal(parent)?;
        return Ok(());
    }

    // There was no previous root, so the staged restore can be completed.
    if staging_exists {
        fs::rename(&paths.staging, root).map_err(|error| {
            HiError::from_io(
                "backup.restore",
                "Could not complete an interrupted workspace restore",
                &error,
            )
        })?;
        remove_workspace_restore_journal(parent)?;
        return Ok(());
    }

    Err(HiError::persistence_failure(
        "backup.restore",
        "Workspace restore journal is corrupt: no live root, old root, or staging directory remains.",
    ))
}

fn recover_interrupted_workspace_restore(root: &Path) -> Result<(), HiError> {
    let _guard = workspace_io_guard("workspace.restore.recover")?;
    recover_interrupted_workspace_restore_locked(root)
}

/// Extract a workspace backup into a sibling staging directory, validate every
/// file, then commit by swapping the complete workspace root. A durable journal
/// is written before the first destructive rename so startup can roll the
/// transaction back or finish its cleanup. A late malformed or oversized entry
/// therefore cannot leave the live workspace partially overwritten. The
/// pre-restore snapshot is only exposed after a successful commit.
fn restore_workspace_archive(
    archive: &mut zip::ZipArchive<fs::File>,
    root: &Path,
    limits: &vault::RestoreLimits,
) -> Result<(u32, PathBuf), HiError> {
    if vault::path_is_symlink(root) {
        return Err(HiError::persistence_failure(
            "backup.restore",
            "Refusing to replace a symlinked workspace root.",
        ));
    }
    if archive.len() > limits.entries_max {
        return Err(HiError::malformed_input(
            "backup.restore",
            "Backup archive contains too many entries.",
        ));
    }
    let parent = root.parent().ok_or_else(|| {
        HiError::malformed_input("backup.restore", "Workspace root has no parent directory.")
    })?;
    let staging = vault::create_unique_child_dir(parent, ".workspaces-restore", "backup.restore")?;
    let result = (|| -> Result<(u32, PathBuf), HiError> {
        let mut restored = 0u32;
        let mut actual_total = 0u64;
        for index in 0..archive.len() {
            let mut entry = archive
                .by_index(index)
                .map_err(|e| HiError::persistence_failure("backup.restore", e.to_string()))?;
            let Some(path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                return Err(HiError::malformed_input(
                    "backup.restore",
                    "Backup contains an unsafe path.",
                ));
            };
            if entry.is_dir() {
                continue;
            }
            let name = path.to_string_lossy().replace('\\', "/");
            if name == "manifest.json" {
                continue;
            }
            let Some(rest) = name.strip_prefix("workspaces/") else {
                return Err(HiError::malformed_input(
                    "backup.restore",
                    "Backup contains an unexpected entry.",
                ));
            };
            let mut parts = rest.splitn(2, '/');
            let workspace_name = parts.next().unwrap_or("");
            let rel = match parts.next() {
                Some(rel) if !rel.is_empty() => rel,
                _ => {
                    return Err(HiError::malformed_input(
                        "backup.restore",
                        "Backup contains an invalid workspace entry.",
                    ))
                }
            };
            let workspace = sanitize_workspace(workspace_name).map_err(|_| {
                HiError::malformed_input(
                    "backup.restore",
                    format!("Backup contains an unsupported workspace '{workspace_name}'."),
                )
            })?;
            let relative = safe_rel(rel)?;
            if entry.size() > limits.entry_max {
                return Err(HiError::malformed_input(
                    "backup.restore",
                    "Backup archive contains an oversized entry.",
                ));
            }
            let mut data = Vec::new();
            (&mut entry)
                .take(limits.entry_max + 1)
                .read_to_end(&mut data)
                .map_err(|e| HiError::persistence_failure("backup.restore", e.to_string()))?;
            if data.len() as u64 > limits.entry_max {
                return Err(HiError::malformed_input(
                    "backup.restore",
                    "Backup archive contains an oversized entry.",
                ));
            }
            actual_total = actual_total.checked_add(data.len() as u64).ok_or_else(|| {
                HiError::malformed_input("backup.restore", "Entry sizes overflow.")
            })?;
            if actual_total > limits.total_max {
                return Err(HiError::malformed_input(
                    "backup.restore",
                    "Backup archive expands beyond the maximum allowed total size.",
                ));
            }
            let target = staging.join(&workspace).join(&relative);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| {
                    HiError::from_io(
                        "backup.restore",
                        "Could not create restore staging folder",
                        &e,
                    )
                })?;
            }
            fs::write(&target, data).map_err(|e| {
                HiError::from_io("backup.restore", "Could not restore staged file", &e)
            })?;
            restored += 1;
        }
        if restored == 0 {
            return Err(HiError::malformed_input(
                "backup.restore",
                "The backup did not contain any workspace files.",
            ));
        }

        // All archive bytes have now been decoded and validated into staging.
        // Preserve the complete current root before the destructive swap.
        let safety_root = parent.join("restore-safety");
        vault::ensure_real_directory(
            &safety_root,
            true,
            "backup.restore",
            "restore-safety folder",
        )?;
        let safety = vault::create_unique_child_dir(&safety_root, "workspace", "backup.restore")?;
        let had_root = root.exists();
        if had_root {
            if !root.is_dir() {
                return Err(HiError::persistence_failure(
                    "backup.restore",
                    "The workspace root is not a directory.",
                ));
            }
            copy_dir_all(root, &safety).map_err(|e| {
                HiError::from_io("backup.restore", "Could not make safety backup", &e)
            })?;
        }
        let old = if had_root {
            Some(unique_absent_child(parent, ".workspaces-old")?)
        } else {
            None
        };
        let journal = WorkspaceRestoreJournal {
            version: WORKSPACE_RESTORE_JOURNAL_VERSION,
            root: journal_relative_path(parent, root)?,
            staging: journal_relative_path(parent, &staging)?,
            old: old
                .as_deref()
                .map(|path| journal_relative_path(parent, path))
                .transpose()?,
            safety: journal_relative_path(parent, &safety)?,
        };
        write_workspace_restore_journal(parent, &journal)?;
        #[cfg(test)]
        maybe_workspace_restore_crash(WorkspaceRestoreCrashPoint::AfterJournal);

        if let Some(old) = &old {
            fs::rename(root, old).map_err(|e| {
                HiError::from_io(
                    "backup.restore",
                    "Could not stage the current workspace root",
                    &e,
                )
            })?;
            #[cfg(test)]
            maybe_workspace_restore_crash(WorkspaceRestoreCrashPoint::AfterRootRenamed);
        }
        if let Err(error) = fs::rename(&staging, root) {
            if let Some(old) = &old {
                if let Err(rollback_error) = fs::rename(old, root) {
                    return Err(HiError::persistence_failure(
                        "backup.restore",
                        format!(
                            "Could not commit the restored workspace and the rollback failed. The previous workspace remains at '{}'. Commit error: {error}. Rollback error: {rollback_error}. The restore journal was kept for recovery.",
                            old.display()
                        ),
                    ));
                }
            }
            if let Err(journal_error) = remove_workspace_restore_journal(parent) {
                return Err(HiError::persistence_failure(
                    "backup.restore",
                    format!(
                        "Could not commit the restored workspace: {error}; the rollback completed but the restore journal could not be cleared: {journal_error}."
                    ),
                ));
            }
            return Err(HiError::from_io(
                "backup.restore",
                "Could not commit the restored workspace",
                &error,
            ));
        }
        #[cfg(test)]
        maybe_workspace_restore_crash(WorkspaceRestoreCrashPoint::AfterStagingRenamed);
        if let Some(old) = &old {
            remove_restore_directory(old, "old")?;
            #[cfg(test)]
            maybe_workspace_restore_crash(WorkspaceRestoreCrashPoint::AfterOldRemoved);
        }
        remove_workspace_restore_journal(parent)?;
        Ok((restored, safety))
    })();
    match result {
        Ok(value) => Ok(value),
        Err(error) => {
            if let Err(cleanup_error) = fs::remove_dir_all(&staging) {
                if cleanup_error.kind() != std::io::ErrorKind::NotFound {
                    return Err(HiError::persistence_failure(
                        "backup.restore",
                        format!(
                            "Workspace restore failed: {}. The staging directory could not be removed: {cleanup_error}. Recovery state was retained for inspection.",
                            error.message
                        ),
                    ));
                }
            }
            Err(error)
        }
    }
}

#[tauri::command]
fn restore_backup(
    app: tauri::AppHandle,
    request: BackupRestoreRequest,
) -> Result<RestoreResult, HiError> {
    let limits = vault::RestoreLimits::default();
    let archive_meta = fs::metadata(&request.archive_path)
        .map_err(|e| HiError::from_io("backup.restore", "Could not open backup", &e))?;
    if archive_meta.len() > limits.archive_max {
        return Err(HiError::malformed_input(
            "backup.restore",
            "Backup archive exceeds the maximum allowed size.",
        ));
    }
    let archive_file = fs::File::open(&request.archive_path)
        .map_err(|e| HiError::from_io("backup.restore", "Could not open backup", &e))?;
    let mut archive = zip::ZipArchive::new(archive_file).map_err(|e| {
        HiError::malformed_input("backup.restore", format!("Not a valid zip backup: {e}"))
    })?;
    if archive.len() > limits.entries_max {
        return Err(HiError::malformed_input(
            "backup.restore",
            "Backup archive contains too many entries.",
        ));
    }
    let manifest_ok = archive
        .by_name("manifest.json")
        .ok()
        .and_then(|f| {
            if f.size() > limits.manifest_max {
                return None;
            }
            let mut text = String::new();
            let mut limited = f.take(limits.manifest_max + 1);
            limited.read_to_string(&mut text).ok()?;
            if text.len() as u64 > limits.manifest_max {
                return None;
            }
            serde_json::from_str::<serde_json::Value>(&text).ok()
        })
        .map(|v| v.get("format").and_then(|f| f.as_str()) == Some("hi-workspace-backup"))
        .unwrap_or(false);
    if !manifest_ok {
        return Err(HiError::malformed_input(
            "backup.restore",
            "This zip file is not an HI workspace backup.",
        ));
    }
    let _guard = workspace_io_guard("backup.restore")?;
    let root = workspaces_root(&app)?;
    let (files, safety_dir) = restore_workspace_archive(&mut archive, &root, &limits)?;
    Ok(RestoreResult {
        files,
        safety_backup: safety_dir.to_string_lossy().to_string(),
    })
}

/* -------------------------------------------------------------------------- */
/* S2 profile vault commands (keys stay in the Rust process)                  */
/* -------------------------------------------------------------------------- */

/// Active profile sessions keyed by profile_id.
///
/// Sessions are not time-limited. This is intentional for a single-user
/// desktop application where the OS account is the security boundary. The
/// vault is unlocked when the user authenticates and stays unlocked until the
/// app process exits or the user explicitly calls `profile_lock`. Idle-timeout
/// / auto-lock after inactivity is tracked as future work (SI-class task).
#[derive(Default)]
struct VaultSessions(Mutex<HashMap<String, Vault>>);

fn profile_manager(app: &tauri::AppHandle) -> Result<ProfileManager, HiError> {
    Ok(ProfileManager::new(&data_root(app)?))
}

fn locked_profile(operation: &str, profile_id: &str) -> HiError {
    HiError::new(
        ErrorCode::PermissionDenied,
        operation,
        format!("Profile '{profile_id}' is locked. Unlock it first."),
    )
}

fn unlocked_summary(
    manager: &ProfileManager,
    vault: Vault,
) -> Result<(Vault, ProfileUnlockedResponse), HiError> {
    let profile_id = vault.profile_id().to_string();
    let profile = manager
        .list_profiles()?
        .into_iter()
        .find(|item| item.profile_id == profile_id)
        .ok_or_else(|| HiError::not_found("profile.unlock", "Profile metadata not found."))?;
    let file_count = vault.list_files()?.len();
    let audit = vault.verify_audit();
    Ok((
        vault,
        ProfileUnlockedResponse {
            profile,
            file_count,
            audit,
        },
    ))
}

#[tauri::command]
fn profile_create(
    app: tauri::AppHandle,
    request: ProfileCreateRequest,
) -> Result<ProfileCreateResponse, HiError> {
    let manager = profile_manager(&app)?;
    let mut password = request.password;
    let result = manager.create_profile(&request.profile_id, &request.display_name, &password);
    password.zeroize();
    let created = result?;
    Ok(ProfileCreateResponse {
        profile: created.profile,
        recovery_key: created.recovery_key,
    })
}

#[tauri::command]
fn profile_list(app: tauri::AppHandle) -> Result<ProfileListResponse, HiError> {
    let manager = profile_manager(&app)?;
    manager.recover_pending()?;
    Ok(ProfileListResponse {
        profiles: manager.list_profiles()?,
    })
}

#[tauri::command]
fn profile_unlock(
    app: tauri::AppHandle,
    state: State<'_, VaultSessions>,
    request: ProfileUnlockRequest,
) -> Result<ProfileUnlockedResponse, HiError> {
    let manager = profile_manager(&app)?;
    manager.recover_pending()?;
    let mut password = request.password;
    let result = manager.unlock(&request.profile_id, &password);
    password.zeroize();
    let (vault, summary) = unlocked_summary(&manager, result?)?;
    let mut sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("profile.unlock", "Session store is locked."))?;
    sessions.insert(request.profile_id, vault);
    Ok(summary)
}

#[tauri::command]
fn profile_unlock_recovery(
    app: tauri::AppHandle,
    state: State<'_, VaultSessions>,
    request: ProfileRecoveryUnlockRequest,
) -> Result<ProfileUnlockedResponse, HiError> {
    let manager = profile_manager(&app)?;
    manager.recover_pending()?;
    let mut recovery_key = request.recovery_key;
    let result = manager.unlock_with_recovery_key(&request.profile_id, &recovery_key);
    recovery_key.zeroize();
    let (vault, summary) = unlocked_summary(&manager, result?)?;
    let mut sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("profile.unlock", "Session store is locked."))?;
    sessions.insert(request.profile_id, vault);
    Ok(summary)
}

#[tauri::command]
fn profile_reset_password(
    app: tauri::AppHandle,
    state: State<'_, VaultSessions>,
    request: ProfileResetPasswordRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let manager = profile_manager(&app)?;
    let mut recovery_key = request.recovery_key;
    let mut new_password = request.new_password;
    {
        let mut sessions = state.0.lock().map_err(|_| {
            HiError::backend_failure("profile.reset-password", "Session store is locked.")
        })?;
        sessions.remove(&request.profile_id);
    }
    let result = manager.reset_password(&request.profile_id, &recovery_key, &new_password);
    recovery_key.zeroize();
    new_password.zeroize();
    result?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn profile_lock(
    state: State<'_, VaultSessions>,
    request: ProfileIdRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let mut sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("profile.lock", "Session store is locked."))?;
    if sessions.remove(&request.profile_id).is_none() {
        return Err(HiError::not_found(
            "profile.lock",
            format!("Profile '{}' is not unlocked.", request.profile_id),
        ));
    }
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn profile_backup(
    app: tauri::AppHandle,
    request: ProfileBackupRequest,
) -> Result<ProfileBackupResult, HiError> {
    let manager = profile_manager(&app)?;
    manager.create_backup(&request.profile_id, &request.dest_path)
}

#[tauri::command]
fn profile_restore_backup(
    app: tauri::AppHandle,
    state: State<'_, VaultSessions>,
    request: ProfileRestoreBackupRequest,
) -> Result<ProfileRestoreResult, HiError> {
    let manager = profile_manager(&app)?;
    // Identify the profile this archive replaces WITHOUT touching profile
    // data, then invalidate its active session and hold the session-store
    // lock for the whole restore: no vault command can start or run against
    // the profile while its directory is being replaced, so no stale session
    // (old DEK / old paths) can operate on the swapped-in profile.
    let profile_id = manager.peek_backup_profile_id(&request.archive_path)?;
    let mut sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("profile.restore", "Session store is locked."))?;
    sessions.remove(&profile_id);
    // The guard is intentionally held across the entire restore: every vault
    // command needs this lock, so nothing can unlock or operate the profile
    // while its directory is being replaced.
    let result = manager.restore_backup(&request.archive_path)?;
    sessions.remove(&result.profile_id);
    Ok(result)
}

#[tauri::command]
fn vault_write_file(
    state: State<'_, VaultSessions>,
    request: VaultWriteFileRequest,
) -> Result<VaultWriteFileResponse, HiError> {
    let bytes = B64
        .decode(&request.data_b64)
        .map_err(|e| HiError::malformed_input("vault.write", format!("Invalid base64: {e}")))?;
    let sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("vault.write", "Session store is locked."))?;
    let vault = sessions
        .get(&request.profile_id)
        .ok_or_else(|| locked_profile("vault.write", &request.profile_id))?;
    let bytes = vault.write_file(&request.path, &bytes)?;
    Ok(VaultWriteFileResponse { bytes })
}

#[tauri::command]
fn vault_read_file(
    state: State<'_, VaultSessions>,
    request: VaultReadFileRequest,
) -> Result<VaultReadFileResponse, HiError> {
    let sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("vault.read", "Session store is locked."))?;
    let vault = sessions
        .get(&request.profile_id)
        .ok_or_else(|| locked_profile("vault.read", &request.profile_id))?;
    let data = vault.read_file(&request.path)?;
    Ok(VaultReadFileResponse {
        data_b64: B64.encode(data),
    })
}

#[tauri::command]
fn vault_list_files(
    state: State<'_, VaultSessions>,
    request: ProfileIdRequest,
) -> Result<VaultListFilesResponse, HiError> {
    let sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("vault.list", "Session store is locked."))?;
    let vault = sessions
        .get(&request.profile_id)
        .ok_or_else(|| locked_profile("vault.list", &request.profile_id))?;
    Ok(VaultListFilesResponse {
        files: vault.list_files()?,
    })
}

#[tauri::command]
fn vault_delete_file(
    state: State<'_, VaultSessions>,
    request: VaultReadFileRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("vault.delete", "Session store is locked."))?;
    let vault = sessions
        .get(&request.profile_id)
        .ok_or_else(|| locked_profile("vault.delete", &request.profile_id))?;
    vault.delete_file(&request.path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn vault_append_audit(
    state: State<'_, VaultSessions>,
    request: VaultAuditRequest,
) -> Result<AuditEntry, HiError> {
    let sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("audit.append", "Session store is locked."))?;
    let vault = sessions
        .get(&request.profile_id)
        .ok_or_else(|| locked_profile("audit.append", &request.profile_id))?;
    vault.append_audit(&request.event, "local", &request.detail)
}

#[tauri::command]
fn vault_verify_audit(
    state: State<'_, VaultSessions>,
    request: ProfileIdRequest,
) -> Result<AuditVerification, HiError> {
    let sessions = state
        .0
        .lock()
        .map_err(|_| HiError::backend_failure("audit.verify", "Session store is locked."))?;
    let vault = sessions
        .get(&request.profile_id)
        .ok_or_else(|| locked_profile("audit.verify", &request.profile_id))?;
    Ok(vault.verify_audit())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(VaultSessions::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Recover interrupted workspace and profile restores before the UI
            // can list, unlock, or replace any data. A recovery failure aborts
            // startup and leaves the journal in place for an operator to
            // inspect; it is never swallowed.
            let handle = app.handle().clone();
            let root = data_root(&handle)
                .map_err(|error| Box::new(error) as Box<dyn std::error::Error>)?;
            recover_interrupted_workspace_restore(&root.join("workspaces"))
                .map_err(|error| Box::new(error) as Box<dyn std::error::Error>)?;
            crate::vault::recover_interrupted_restores(&root.join("profiles"))
                .map_err(|error| Box::new(error) as Box<dyn std::error::Error>)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_paths,
            list_workspace_files,
            read_workspace_text,
            read_workspace_binary,
            extract_image_palette,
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
            workspace_file_path,
            list_abs_dir,
            read_abs_text,
            write_abs_text,
            git_info,
            git_stage_all,
            git_commit,
            git_diff,
            git_apply_patch,
            git_stash_push,
            git_stash_list,
            git_stash_apply,
            git_stash_pop,
            git_stash_drop,
            git_merge,
            git_rebase,
            git_merge_abort,
            git_rebase_abort,
            terminal_open,
            terminal_write,
            terminal_read,
            terminal_close,
            lsp_open,
            lsp_write,
            lsp_read,
            lsp_close,
            dap_open,
            dap_write,
            dap_read,
            dap_close,
            git_branches,
            git_create_branch,
            git_switch_branch,
            detect_engines,
            engine_preflight,
            run_command,
            cancel_operation,
            version_info,
            probe_url,
            http_request,
            open_external_url,
            create_backup,
            restore_backup,
            profile_create,
            profile_list,
            profile_unlock,
            profile_unlock_recovery,
            profile_reset_password,
            profile_lock,
            profile_backup,
            profile_restore_backup,
            vault_write_file,
            vault_read_file,
            vault_list_files,
            vault_delete_file,
            vault_append_audit,
            vault_verify_audit
        ])
        .build(tauri::generate_context!())
        .expect("error while building HI")
        .run(|_handle, event| {
            if let tauri::RunEvent::Exit = event {
                close_all_terminals();
            }
        });
}

/// Kill every terminal shell when HI exits so no child process outlives the app.
fn close_all_terminals() {
    if let Ok(mut map) = terminal_sessions().lock() {
        for (_, mut session) in map.drain() {
            let _ = session.child.kill();
            let _ = session.child.wait();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::temp_workspace;
    use zip::write::SimpleFileOptions;

    fn write_workspace_archive(path: &Path, files: &[(&str, &[u8])]) {
        let file = fs::File::create(path).expect("create archive");
        let mut writer = zip::ZipWriter::new(file);
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        writer
            .start_file("manifest.json", options)
            .expect("manifest entry");
        writer
            .write_all(br#"{"format":"hi-workspace-backup","version":1}"#)
            .expect("write manifest");
        for (name, data) in files {
            writer.start_file(*name, options).expect("file entry");
            writer.write_all(data).expect("write file");
        }
        writer.finish().expect("finish archive");
    }

    fn open_archive(path: &Path) -> zip::ZipArchive<fs::File> {
        zip::ZipArchive::new(fs::File::open(path).expect("open archive")).expect("read archive")
    }

    fn tiny_limits() -> vault::RestoreLimits {
        vault::RestoreLimits {
            entry_max: 8,
            total_max: 64,
            entries_max: 32,
            ..vault::RestoreLimits::default()
        }
    }

    fn crash_workspace_restore(
        archive_path: &Path,
        root: &Path,
        limits: &vault::RestoreLimits,
        point: WorkspaceRestoreCrashPoint,
    ) {
        WORKSPACE_RESTORE_CRASH_POINT.with(|slot| slot.set(Some(point)));
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let mut archive = open_archive(archive_path);
            restore_workspace_archive(&mut archive, root, limits)
        }));
        WORKSPACE_RESTORE_CRASH_POINT.with(|slot| slot.set(None));
        assert!(
            result.is_err(),
            "expected the simulated crash at {point:?} to interrupt the restore"
        );
    }

    #[test]
    fn workspace_restore_recovers_after_journal_before_swap() {
        let data = temp_workspace("workspace-journal-before-swap");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("old.txt"), b"old").expect("seed old");
        let archive_path = data.join("restore.zip");
        write_workspace_archive(&archive_path, &[("workspaces/office/new.txt", b"new")]);
        crash_workspace_restore(
            &archive_path,
            &root,
            &tiny_limits(),
            WorkspaceRestoreCrashPoint::AfterJournal,
        );
        assert!(workspace_restore_journal_path(&data).is_file());
        assert_eq!(
            fs::read(root.join("office").join("old.txt")).expect("read old"),
            b"old"
        );

        recover_interrupted_workspace_restore(&root).expect("recover journal");
        assert_eq!(
            fs::read(root.join("office").join("old.txt")).expect("read old after recovery"),
            b"old"
        );
        assert!(!root.join("office").join("new.txt").exists());
        assert!(!workspace_restore_journal_path(&data).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_recovers_after_root_rename_before_commit() {
        let data = temp_workspace("workspace-journal-after-root-rename");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("old.txt"), b"old").expect("seed old");
        let archive_path = data.join("restore.zip");
        write_workspace_archive(&archive_path, &[("workspaces/office/new.txt", b"new")]);
        crash_workspace_restore(
            &archive_path,
            &root,
            &tiny_limits(),
            WorkspaceRestoreCrashPoint::AfterRootRenamed,
        );
        assert!(!root.exists(), "the crash left the live root moved aside");
        assert!(workspace_restore_journal_path(&data).is_file());

        recover_interrupted_workspace_restore(&root).expect("roll back root rename");
        assert_eq!(
            fs::read(root.join("office").join("old.txt")).expect("read old after rollback"),
            b"old"
        );
        assert!(!root.join("office").join("new.txt").exists());
        assert!(!workspace_restore_journal_path(&data).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_recovers_after_staging_rename_before_cleanup() {
        let data = temp_workspace("workspace-journal-after-staging-rename");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("old.txt"), b"old").expect("seed old");
        let archive_path = data.join("restore.zip");
        write_workspace_archive(&archive_path, &[("workspaces/office/new.txt", b"new")]);
        crash_workspace_restore(
            &archive_path,
            &root,
            &tiny_limits(),
            WorkspaceRestoreCrashPoint::AfterStagingRenamed,
        );
        assert_eq!(
            fs::read(root.join("office").join("new.txt")).expect("read new"),
            b"new"
        );
        assert!(workspace_restore_journal_path(&data).is_file());

        recover_interrupted_workspace_restore(&root).expect("finish commit cleanup");
        assert_eq!(
            fs::read(root.join("office").join("new.txt")).expect("read new after recovery"),
            b"new"
        );
        assert!(!root.join("office").join("old.txt").exists());
        assert!(!workspace_restore_journal_path(&data).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_recovers_after_old_root_cleanup_before_journal_removal() {
        let data = temp_workspace("workspace-journal-after-old-removed");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("old.txt"), b"old").expect("seed old");
        let archive_path = data.join("restore.zip");
        write_workspace_archive(&archive_path, &[("workspaces/office/new.txt", b"new")]);
        crash_workspace_restore(
            &archive_path,
            &root,
            &tiny_limits(),
            WorkspaceRestoreCrashPoint::AfterOldRemoved,
        );
        assert_eq!(
            fs::read(root.join("office").join("new.txt")).expect("read new"),
            b"new"
        );
        assert!(workspace_restore_journal_path(&data).is_file());

        recover_interrupted_workspace_restore(&root).expect("remove completed journal");
        assert_eq!(
            fs::read(root.join("office").join("new.txt")).expect("read new after recovery"),
            b"new"
        );
        assert!(!workspace_restore_journal_path(&data).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_fresh_root_completes_after_journal_crash() {
        let data = temp_workspace("workspace-journal-fresh-root");
        let root = data.join("workspaces");
        let archive_path = data.join("restore.zip");
        write_workspace_archive(&archive_path, &[("workspaces/office/new.txt", b"new")]);
        crash_workspace_restore(
            &archive_path,
            &root,
            &tiny_limits(),
            WorkspaceRestoreCrashPoint::AfterJournal,
        );
        assert!(!root.exists());
        assert!(workspace_restore_journal_path(&data).is_file());

        recover_interrupted_workspace_restore(&root).expect("finish fresh restore");
        assert_eq!(
            fs::read(root.join("office").join("new.txt")).expect("read new"),
            b"new"
        );
        assert!(!workspace_restore_journal_path(&data).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_journal_rejects_path_traversal() {
        let data = temp_workspace("workspace-journal-traversal");
        let root = data.join("workspaces");
        fs::create_dir_all(&root).expect("create root");
        fs::create_dir_all(data.join("restore-safety").join("workspace-safe"))
            .expect("create safety");
        let journal = WorkspaceRestoreJournal {
            version: WORKSPACE_RESTORE_JOURNAL_VERSION,
            root: "workspaces".into(),
            staging: "../escape".into(),
            old: None,
            safety: "restore-safety/workspace-safe".into(),
        };
        write_workspace_restore_journal(&data, &journal).expect("write crafted journal");
        let error = recover_interrupted_workspace_restore(&root)
            .expect_err("traversal journal path must be rejected");
        assert!(
            error.message.contains("unsafe"),
            "expected unsafe-path rejection, got: {}",
            error.message
        );
        assert!(workspace_restore_journal_path(&data).is_file());
        let _ = fs::remove_dir_all(&data);
    }

    fn try_create_dir_link(target: &Path, link: &Path) -> bool {
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(target, link).is_ok()
        }
        #[cfg(windows)]
        {
            if std::os::windows::fs::symlink_dir(target, link).is_ok() {
                return true;
            }
            // Symlink creation can require Windows developer mode or
            // elevation. An NTFS directory junction is an unprivileged
            // reparse point that `symlink_metadata` reports as a symlink, so
            // it still exercises the restore path rejection.
            std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(link)
                .arg(target)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .map(|status| status.success())
                .unwrap_or(false)
        }
        #[cfg(not(any(unix, windows)))]
        {
            let _ = (target, link);
            false
        }
    }

    #[test]
    fn workspace_restore_journal_rejects_symlinked_staging() {
        let data = temp_workspace("workspace-journal-symlink");
        let root = data.join("workspaces");
        fs::create_dir_all(&root).expect("create root");
        fs::create_dir_all(data.join("restore-safety").join("workspace-safe"))
            .expect("create safety");
        let target = data.join("outside");
        fs::create_dir_all(&target).expect("create outside target");
        let link = data.join(".workspaces-restore-symlink");
        if !try_create_dir_link(&target, &link) {
            // The host could not create either a symlink or a junction; the
            // implementation check remains, but this test cannot exercise it.
            let _ = fs::remove_dir_all(&data);
            return;
        }
        assert!(
            fs::symlink_metadata(&link)
                .expect("inspect test link")
                .file_type()
                .is_symlink(),
            "the test link must be reported as a symlink"
        );
        let staging = link
            .file_name()
            .and_then(|name| name.to_str())
            .expect("staging name")
            .to_string();
        let journal = WorkspaceRestoreJournal {
            version: WORKSPACE_RESTORE_JOURNAL_VERSION,
            root: "workspaces".into(),
            staging,
            old: None,
            safety: "restore-safety/workspace-safe".into(),
        };
        write_workspace_restore_journal(&data, &journal).expect("write crafted journal");
        let error = recover_interrupted_workspace_restore(&root)
            .expect_err("symlinked staging path must be rejected");
        assert!(
            error.message.contains("real directory"),
            "expected symlink rejection, got: {}",
            error.message
        );
        let _ = fs::remove_dir(&link);
        let _ = fs::remove_file(&link);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_journal_rejects_symlinked_safety_root() {
        let data = temp_workspace("workspace-journal-safety-root-link");
        let root = data.join("workspaces");
        fs::create_dir_all(&root).expect("create root");
        let target = data.join("outside-safety");
        fs::create_dir_all(target.join("workspace-safe")).expect("create outside safety");
        let link = data.join("restore-safety");
        if !try_create_dir_link(&target, &link) {
            let _ = fs::remove_dir_all(&data);
            return;
        }
        assert!(
            fs::symlink_metadata(&link)
                .expect("inspect test link")
                .file_type()
                .is_symlink(),
            "the test link must be reported as a symlink"
        );
        let journal = WorkspaceRestoreJournal {
            version: WORKSPACE_RESTORE_JOURNAL_VERSION,
            root: "workspaces".into(),
            staging: ".workspaces-restore-crafted".into(),
            old: None,
            safety: "restore-safety/workspace-safe".into(),
        };
        write_workspace_restore_journal(&data, &journal).expect("write crafted journal");
        let error = recover_interrupted_workspace_restore(&root)
            .expect_err("symlinked restore-safety root must be rejected");
        assert!(
            error.message.contains("restore-safety folder"),
            "expected safety-root rejection, got: {}",
            error.message
        );
        let _ = fs::remove_dir(&link);
        let _ = fs::remove_file(&link);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_io_lock_serializes_until_the_restore_scope_releases() {
        let data = temp_workspace("workspace-lock-serialization");
        let target = data.join("live.txt");
        fs::create_dir_all(&data).expect("create data");
        fs::write(&target, b"old").expect("seed");
        let held = workspace_io_guard("test.hold").expect("hold workspace lock");
        let (attempt_tx, attempt_rx) = std::sync::mpsc::channel();
        let (done_tx, done_rx) = std::sync::mpsc::channel();
        let target_for_thread = target.clone();
        let worker = std::thread::spawn(move || {
            attempt_tx.send(()).expect("signal attempt");
            let _guard = workspace_io_guard("test.operation").expect("acquire workspace lock");
            fs::write(&target_for_thread, b"new").expect("write after lock");
            done_tx.send(()).expect("signal completion");
        });
        attempt_rx.recv().expect("worker attempted lock");
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(
            fs::read(&target).expect("read while blocked"),
            b"old",
            "a workspace writer must wait while another operation holds the lock"
        );
        assert!(
            done_rx.try_recv().is_err(),
            "the blocked workspace operation must not complete early"
        );
        drop(held);
        done_rx
            .recv_timeout(Duration::from_secs(2))
            .expect("operation must complete after the lock is released");
        worker.join().expect("worker");
        assert_eq!(fs::read(&target).expect("read after release"), b"new");
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_late_failure_leaves_live_workspace_untouched() {
        let data = temp_workspace("workspace-restore-late-failure");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("existing.txt"), b"original").expect("seed original");

        let archive_path = data.join("late.zip");
        write_workspace_archive(
            &archive_path,
            &[
                ("workspaces/office/good.txt", b"good"),
                ("workspaces/office/bad.txt", b"this entry is oversized"),
            ],
        );
        let mut archive = open_archive(&archive_path);
        let error = restore_workspace_archive(&mut archive, &root, &tiny_limits())
            .expect_err("oversized late entry must fail");
        assert!(
            error.message.contains("oversized"),
            "expected oversized rejection, got: {}",
            error.message
        );
        assert_eq!(
            fs::read(root.join("office").join("existing.txt")).expect("read original"),
            b"original",
            "live workspace must not be partially overwritten"
        );
        assert!(
            !root.join("office").join("good.txt").exists(),
            "no staged file may leak into the live workspace before commit"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_rejects_traversal_before_live_mutation() {
        let data = temp_workspace("workspace-restore-traversal");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("old.txt"), b"old").expect("seed old");

        let archive_path = data.join("traversal.zip");
        write_workspace_archive(
            &archive_path,
            &[("workspaces/office/../escape.txt", b"escape")],
        );
        let mut archive = open_archive(&archive_path);
        let error = restore_workspace_archive(&mut archive, &root, &tiny_limits())
            .expect_err("traversal entry must be rejected");
        assert!(
            error.message.to_lowercase().contains("path"),
            "expected path rejection, got: {}",
            error.message
        );
        assert_eq!(
            fs::read(root.join("office").join("old.txt")).expect("read old"),
            b"old"
        );
        assert!(!data.join("escape.txt").exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn workspace_restore_commits_only_after_full_staging() {
        let data = temp_workspace("workspace-restore-commit");
        let root = data.join("workspaces");
        fs::create_dir_all(root.join("office")).expect("create office");
        fs::write(root.join("office").join("old.txt"), b"old").expect("seed old");

        let archive_path = data.join("commit.zip");
        write_workspace_archive(&archive_path, &[("workspaces/office/new.txt", b"new")]);
        let mut archive = open_archive(&archive_path);
        let (files, safety) =
            restore_workspace_archive(&mut archive, &root, &tiny_limits()).expect("restore");
        assert_eq!(files, 1);
        assert!(
            !root.join("office").join("old.txt").exists(),
            "committed restore replaces the prior workspace root"
        );
        assert_eq!(
            fs::read(root.join("office").join("new.txt")).expect("read new"),
            b"new"
        );
        assert_eq!(
            fs::read(safety.join("office").join("old.txt")).expect("read safety"),
            b"old",
            "pre-restore safety snapshot must preserve the previous content"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn stash_reference_must_be_an_index() {
        assert!(validate_stash_reference("stash@{0}").is_ok());
        assert!(validate_stash_reference("stash@{12}").is_ok());
        assert!(validate_stash_reference("--include-untracked").is_err());
        assert!(validate_stash_reference("stash@{x}").is_err());
        assert!(validate_stash_reference("stash@{}").is_err());
        assert!(validate_stash_reference("").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn terminal_session_runs_commands_and_closes() {
        let dir = std::env::temp_dir();
        let info = terminal_open(TerminalOpenRequest {
            cwd: Some(dir.display().to_string()),
            shell: Some("cmd".into()),
        })
        .expect("open terminal session");
        assert!(info.id.starts_with("term-"));
        assert_eq!(info.shell, "cmd.exe");

        terminal_write(TerminalWriteRequest {
            id: info.id.clone(),
            data: "echo hi-terminal\r\n".into(),
        })
        .expect("write command");

        let mut collected = String::new();
        let deadline = Instant::now() + Duration::from_secs(15);
        while Instant::now() < deadline && !collected.contains("hi-terminal") {
            std::thread::sleep(Duration::from_millis(60));
            let response = terminal_read(TerminalSessionRequest {
                id: info.id.clone(),
            })
            .expect("read terminal output");
            collected.push_str(&response.output);
        }
        assert!(
            collected.contains("hi-terminal"),
            "expected command output, got: {collected:?}"
        );

        terminal_close(TerminalSessionRequest {
            id: info.id.clone(),
        })
        .expect("close session");
        assert!(
            terminal_read(TerminalSessionRequest { id: info.id }).is_err(),
            "closed sessions are rejected"
        );
    }

    #[test]
    fn terminal_accepts_oversized_input_rejected() {
        let long = "x".repeat(9000);
        let result = terminal_write(TerminalWriteRequest {
            id: "term-missing".into(),
            data: long,
        });
        assert!(result.is_err());
    }

    #[test]
    fn lsp_reader_parses_content_length_frames() {
        let body = br#"{"jsonrpc":"2.0","id":1,"result":{"capabilities":{}}}"#;
        let frame = format!(
            "Content-Length: {}\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n{}",
            body.len(),
            String::from_utf8_lossy(body)
        );
        let messages = Arc::new(Mutex::new(Vec::new()));
        lsp_reader(std::io::Cursor::new(frame.into_bytes()), messages.clone());
        let deadline = Instant::now() + Duration::from_secs(2);
        while messages.lock().map(|queue| queue.is_empty()).unwrap_or(false)
            && Instant::now() < deadline
        {
            std::thread::sleep(Duration::from_millis(10));
        }
        let queue = messages.lock().expect("message queue");
        assert_eq!(queue.len(), 1);
        assert_eq!(queue[0]["id"], 1);
    }
}
