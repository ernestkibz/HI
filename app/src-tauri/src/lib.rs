mod contracts;
mod vault;

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use contracts::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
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
    let base = workspace_dir(&app, &request.workspace)?;
    Ok(WorkspaceReadBinaryResponse {
        data_b64: read_binary(&base, &request.path)?,
    })
}

#[tauri::command]
fn write_workspace_text(
    app: tauri::AppHandle,
    request: WorkspaceWriteTextRequest,
) -> Result<WorkspaceWriteResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    let modified = write_text(&base, &request.path, &request.content, request.snapshot)?;
    Ok(WorkspaceWriteResponse { modified })
}

#[tauri::command]
fn write_workspace_binary(
    app: tauri::AppHandle,
    request: WorkspaceWriteBinaryRequest,
) -> Result<WorkspaceWriteResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    let modified = write_binary(&base, &request.path, &request.data_b64, request.snapshot)?;
    Ok(WorkspaceWriteResponse { modified })
}

#[tauri::command]
fn create_workspace_folder(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    create_folder(&base, &request.path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn delete_workspace_entry(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    delete_entry(&base, &request.path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn rename_workspace_entry(
    app: tauri::AppHandle,
    request: WorkspaceRenameRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    rename_entry(&base, &request.from, &request.to)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn list_workspace_history(
    app: tauri::AppHandle,
    request: WorkspacePathRequest,
) -> Result<WorkspaceHistoryResponse, HiError> {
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
    let base = workspace_dir(&app, &request.workspace)?;
    restore_snapshot(&base, &request.path, &request.id)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn import_into_workspace(
    app: tauri::AppHandle,
    request: WorkspaceImportRequest,
) -> Result<WorkspaceImportResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    let imported = import_files(&base, &request.dest_dir, &request.source_paths)?;
    Ok(WorkspaceImportResponse { imported })
}

#[tauri::command]
fn export_from_workspace(
    app: tauri::AppHandle,
    request: WorkspaceExportRequest,
) -> Result<WorkspaceAckResponse, HiError> {
    let base = workspace_dir(&app, &request.workspace)?;
    export_file(&base, &request.path, &request.dest_path)?;
    Ok(WorkspaceAckResponse { ok: true })
}

#[tauri::command]
fn transfer_workspace_file(
    app: tauri::AppHandle,
    request: WorkspaceTransferRequest,
) -> Result<WorkspaceTransferResponse, HiError> {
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
    let root = workspaces_root(&app)?;
    let stamp = format!("{:013}", now_ms());
    let safety_dir = data_root(&app)?.join("restore-safety").join(&stamp);
    copy_dir_all(&root, &safety_dir)
        .map_err(|e| HiError::from_io("backup.restore", "Could not make safety backup", &e))?;

    let mut restored = 0u32;
    let mut actual_total = 0u64;
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| HiError::persistence_failure("backup.restore", e.to_string()))?;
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
        let ws_ok = match sanitize_workspace(ws) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let rel_path = match safe_rel(rel) {
            Ok(p) => p,
            Err(_) => continue,
        };
        if entry.is_dir() {
            continue;
        }
        if entry.size() > limits.entry_max {
            return Err(HiError::malformed_input(
                "backup.restore",
                "Backup archive contains an oversized entry.",
            ));
        }
        let target = root.join(&ws_ok).join(&rel_path);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| {
                HiError::from_io("backup.restore", "Could not create restore folder", &e)
            })?;
        }
        let mut data = Vec::new();
        entry
            .by_ref()
            .take(limits.entry_max + 1)
            .read_to_end(&mut data)
            .map_err(|e| HiError::persistence_failure("backup.restore", e.to_string()))?;
        if data.len() as u64 > limits.entry_max {
            return Err(HiError::malformed_input(
                "backup.restore",
                "Backup archive contains an oversized entry.",
            ));
        }
        actual_total = actual_total.saturating_add(data.len() as u64);
        if actual_total > limits.total_max {
            return Err(HiError::malformed_input(
                "backup.restore",
                "Backup archive expands beyond the maximum allowed total size.",
            ));
        }
        fs::write(&target, data)
            .map_err(|e| HiError::from_io("backup.restore", "Could not restore file", &e))?;
        restored += 1;
    }
    if restored == 0 {
        return Err(HiError::malformed_input(
            "backup.restore",
            "The backup did not contain any workspace files.",
        ));
    }
    Ok(RestoreResult {
        files: restored,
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
            // Recover any interrupted profile restore (journal + safety
            // snapshot) before the UI can list, unlock or replace profiles.
            // Recovery failures are surfaced on stderr rather than swallowed;
            // the journal is retained for manual review so no silent data
            // loss can occur.
            let handle = app.handle().clone();
            match data_root(&handle) {
                Ok(root) => {
                    if let Err(error) =
                        crate::vault::recover_interrupted_restores(&root.join("profiles"))
                    {
                        eprintln!("HI restore recovery failed: {error:?}");
                    }
                }
                Err(error) => eprintln!("HI could not resolve app data folder: {error:?}"),
            }
            Ok(())
        })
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
            workspace_file_path,
            list_abs_dir,
            read_abs_text,
            write_abs_text,
            git_info,
            git_stage_all,
            git_commit,
            git_diff,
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
        .run(tauri::generate_context!())
        .expect("error while running HI");
}
