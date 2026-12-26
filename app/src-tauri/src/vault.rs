//! S2 vertical slice: local profile vault.
//!
//! Implements:
//! - per-profile directories under `<data-root>/profiles/<profile-id>`
//! - Argon2id password verification and Argon2id DEK wrapping with separate
//!   domain-separated salts
//! - recovery-key DEK wrapping (HKDF-SHA256) and password reset
//! - AES-256-GCM chunked encrypted file store with per-file, per-chunk AAD
//! - per-profile audit hash chain (SHA-256)
//!
//! The data-encryption key never leaves the Rust process. Tests use the real
//! cryptographic code paths and real filesystem operations.

use crate::contracts::{clip, now_ms, safe_rel, ErrorCode, HiError};
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use hkdf::Hkdf;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use zeroize::{Zeroize, Zeroizing};

/* -------------------------------------------------------------------------- */
/* Parameters and constants                                                   */
/* -------------------------------------------------------------------------- */

/// Argon2id memory cost (KiB). Intentionally set to the OWASP 2024 *minimum*
/// of 19 MiB (1 × 19 456 KiB) rather than the server-side recommendation of
/// 64 MiB.  Rationale: single-user desktop app; KDF parameters are stored
/// per-profile in the keystore, so a future increase only applies to newly
/// created profiles or after a voluntary password-change migration—it does not
/// invalidate existing keystores.  Increasing to 64 MiB is tracked as a
/// separate task once a keystore-migration helper is in place.
pub const ARGON2_MEMORY_KIB: u32 = 19_456;
pub const ARGON2_ITERATIONS: u32 = 2;
pub const ARGON2_PARALLELISM: u32 = 1;
pub const ARGON2_OUTPUT_LEN: usize = 32;

const KEY_LEN: usize = 32;
const NONCE_LEN: usize = 12;
const CHUNK_SIZE: usize = 64 * 1024;
const FILE_MAGIC: &[u8; 8] = b"HIENC1\0\0";
const GENESIS_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";
const AUTH_DOMAIN: &[u8] = b"hi.pw.auth.v1|";
const WRAP_DOMAIN: &[u8] = b"hi.dek.wrap.v1|";
const RECOVERY_INFO_PREFIX: &str = "hi.dek.recovery.v1|";
const FILE_AAD_PREFIX: &str = "hi.file.v1|";
static AUDIT_LOCK: Mutex<()> = Mutex::new(());

/// Magic marker stored as the ZIP archive comment so HI backups are
/// distinguishable from arbitrary ZIP files at a glance. This is a format
/// identifier, not a cryptographic authenticity guarantee. The archive's
/// integrity is guaranteed by the AES-256-GCM blobs it contains and by the
/// manifest.json + keystore.bin inside the archive.
const BACKUP_ZIP_COMMENT: &str = "HI-PROFILE-BACKUP-V1";

/// Maximum number of entries allowed in a backup archive. Prevents DoS from
/// crafted archives with an enormous file count.
const BACKUP_MAX_ENTRIES: usize = 50_000;

/// Maximum uncompressed size for a single entry in a backup archive (256 MiB).
/// Encrypted blobs are always larger than plaintext but this bounds memory use.
const BACKUP_ENTRY_MAX_BYTES: u64 = 256 * 1024 * 1024;

/* -------------------------------------------------------------------------- */
/* Small encoding helpers                                                     */
/* -------------------------------------------------------------------------- */

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

fn hex_decode(text: &str) -> Option<Vec<u8>> {
    if text.len() % 2 != 0 {
        return None;
    }
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks(2) {
        let hi = (pair[0] as char).to_digit(16)?;
        let lo = (pair[1] as char).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
    }
    Some(out)
}

fn random_bytes(len: usize) -> Result<Vec<u8>, HiError> {
    let mut buf = vec![0u8; len];
    getrandom::getrandom(&mut buf).map_err(|e| {
        HiError::backend_failure("vault.random", format!("No secure randomness: {e}"))
    })?;
    Ok(buf)
}

fn random_array<const N: usize>() -> Result<[u8; N], HiError> {
    let bytes = random_bytes(N)?;
    let mut out = [0u8; N];
    out.copy_from_slice(&bytes);
    Ok(out)
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/* -------------------------------------------------------------------------- */
/* Error helpers                                                              */
/* -------------------------------------------------------------------------- */

fn crypto_failure(operation: &str, context: &str) -> HiError {
    HiError::backend_failure(operation, context)
}

fn corrupt_file(operation: &str, message: &str) -> HiError {
    HiError::malformed_input(operation, message)
}

/* -------------------------------------------------------------------------- */
/* Cryptography wrappers                                                      */
/* -------------------------------------------------------------------------- */

fn derive_argon2(
    operation: &str,
    password: &[u8],
    salt: &[u8],
    params: &KdfParams,
    out: &mut [u8; KEY_LEN],
) -> Result<(), HiError> {
    if params.algorithm != "argon2id"
        || params.output_len as usize != KEY_LEN
        || params.memory_kib < 8 * 1024
        || params.memory_kib > 1024 * 1024
        || params.iterations == 0
        || params.iterations > 10
        || params.parallelism == 0
        || params.parallelism > 8
    {
        return Err(corrupt_file(
            operation,
            "Keystore KDF parameters are invalid.",
        ));
    }
    let argon_params = Params::new(
        params.memory_kib,
        params.iterations,
        params.parallelism,
        Some(params.output_len as usize),
    )
    .map_err(|_| corrupt_file(operation, "Keystore KDF parameters are invalid."))?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, argon_params);
    argon
        .hash_password_into(password, salt, out)
        .map_err(|_| crypto_failure(operation, "Key derivation failed."))
}

fn seal(
    key: &[u8; KEY_LEN],
    nonce: &[u8; NONCE_LEN],
    plaintext: &[u8],
    aad: &[u8],
) -> Result<Vec<u8>, HiError> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| crypto_failure("vault.seal", "Could not initialize encryption."))?;
    cipher
        .encrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| crypto_failure("vault.seal", "Could not encrypt content."))
}

fn open(
    operation: &str,
    key: &[u8; KEY_LEN],
    nonce: &[u8; NONCE_LEN],
    ciphertext: &[u8],
    aad: &[u8],
) -> Result<Vec<u8>, HiError> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| crypto_failure(operation, "Could not initialize decryption."))?;
    cipher
        .decrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: ciphertext,
                aad,
            },
        )
        .map_err(|_| corrupt_file(operation, "Encrypted data is corrupt or was tampered with."))
}

/* -------------------------------------------------------------------------- */
/* Profile metadata and keystore                                              */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct KdfParams {
    pub algorithm: String,
    pub memory_kib: u32,
    pub iterations: u32,
    pub parallelism: u32,
    pub output_len: u32,
}

impl Default for KdfParams {
    fn default() -> Self {
        Self {
            algorithm: "argon2id".into(),
            memory_kib: ARGON2_MEMORY_KIB,
            iterations: ARGON2_ITERATIONS,
            parallelism: ARGON2_PARALLELISM,
            output_len: ARGON2_OUTPUT_LEN as u32,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SealedBytes {
    pub nonce: String,
    pub ciphertext: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileMetadata {
    pub schema_version: u32,
    pub profile_id: String,
    pub display_name: String,
    pub roles: Vec<String>,
    pub created_at_ms: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Keystore {
    pub schema_version: u32,
    pub kdf: KdfParams,
    pub auth_salt: String,
    pub auth_hash: String,
    pub wrap_salt: String,
    pub wrapped_dek: SealedBytes,
    pub recovery_salt: String,
    pub recovery_wrapped_dek: SealedBytes,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSummary {
    pub profile_id: String,
    pub display_name: String,
    pub roles: Vec<String>,
    pub created_at_ms: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileCreated {
    pub profile: ProfileSummary,
    pub recovery_key: String,
}

pub fn validate_profile_id(profile_id: &str) -> Result<(), HiError> {
    if profile_id.is_empty()
        || profile_id.len() > 64
        || !profile_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(HiError::invalid_path(
            "profile.validate",
            "Invalid profile id. Use letters, digits, dash or underscore.",
        ));
    }
    Ok(())
}

fn validate_password(password: &str) -> Result<(), HiError> {
    let length = password.chars().count();
    if length < 10 || length > 256 {
        return Err(HiError::malformed_input(
            "profile.password",
            "Password must be between 10 and 256 characters.",
        ));
    }
    Ok(())
}

fn validate_display_name(name: &str) -> Result<String, HiError> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 80 {
        return Err(HiError::malformed_input(
            "profile.create",
            "Enter a display name of at most 80 characters.",
        ));
    }
    Ok(trimmed.to_string())
}

fn profile_dir(root: &Path, profile_id: &str) -> Result<PathBuf, HiError> {
    validate_profile_id(profile_id)?;
    Ok(root.join(profile_id))
}

fn read_metadata(dir: &Path, profile_id: &str) -> Result<ProfileMetadata, HiError> {
    let path = dir.join("profile.json");
    let text = fs::read_to_string(&path)
        .map_err(|e| HiError::from_io("profile.read", "Could not read profile metadata", &e))?;
    let metadata: ProfileMetadata = serde_json::from_str(&text)
        .map_err(|_| corrupt_file("profile.read", "Profile metadata is malformed."))?;
    if metadata.profile_id != profile_id {
        return Err(corrupt_file(
            "profile.read",
            "Profile metadata does not match its directory.",
        ));
    }
    Ok(metadata)
}

fn read_keystore(dir: &Path) -> Result<Keystore, HiError> {
    let path = dir.join("keystore.bin");
    let bytes = fs::read(&path)
        .map_err(|e| HiError::from_io("profile.read", "Could not read keystore", &e))?;
    let keystore: Keystore = serde_json::from_slice(&bytes)
        .map_err(|_| corrupt_file("profile.read", "Keystore is malformed."))?;
    if keystore.schema_version != 1 {
        return Err(corrupt_file(
            "profile.read",
            "Unsupported keystore version.",
        ));
    }
    Ok(keystore)
}

fn write_json_file(path: &Path, value: &impl Serialize) -> Result<(), HiError> {
    let bytes = serde_json::to_vec_pretty(value)
        .map_err(|e| HiError::backend_failure("profile.write", e.to_string()))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            HiError::from_io("profile.write", "Could not create profile folder", &e)
        })?;
    }
    fs::write(path, bytes)
        .map_err(|e| HiError::from_io("profile.write", "Could not write profile file", &e))
}

fn decode_sealed(
    operation: &str,
    sealed: &SealedBytes,
) -> Result<([u8; NONCE_LEN], Vec<u8>), HiError> {
    let nonce_bytes = hex_decode(&sealed.nonce)
        .ok_or_else(|| corrupt_file(operation, "Keystore nonce is malformed."))?;
    if nonce_bytes.len() != NONCE_LEN {
        return Err(corrupt_file(operation, "Keystore nonce is malformed."));
    }
    let mut nonce = [0u8; NONCE_LEN];
    nonce.copy_from_slice(&nonce_bytes);
    let ciphertext = hex_decode(&sealed.ciphertext)
        .ok_or_else(|| corrupt_file(operation, "Keystore ciphertext is malformed."))?;
    Ok((nonce, ciphertext))
}

fn seal_to_hex(key: &[u8; KEY_LEN], plaintext: &[u8], aad: &[u8]) -> Result<SealedBytes, HiError> {
    let nonce = random_array::<NONCE_LEN>()?;
    let ciphertext = seal(key, &nonce, plaintext, aad)?;
    Ok(SealedBytes {
        nonce: hex_encode(&nonce),
        ciphertext: hex_encode(&ciphertext),
    })
}

fn password_wrap_aad(profile_id: &str) -> String {
    format!("hi.dek.wrap.v1|{profile_id}")
}

fn recovery_aad(profile_id: &str) -> String {
    format!("{RECOVERY_INFO_PREFIX}{profile_id}")
}

fn derive_password_kek(
    operation: &str,
    password: &str,
    wrap_salt: &[u8],
    params: &KdfParams,
) -> Result<[u8; KEY_LEN], HiError> {
    let mut kek = [0u8; KEY_LEN];
    derive_argon2(operation, password.as_bytes(), wrap_salt, params, &mut kek)?;
    Ok(kek)
}

fn derive_password_auth(
    password: &str,
    auth_salt: &[u8],
    params: &KdfParams,
) -> Result<[u8; KEY_LEN], HiError> {
    let mut out = [0u8; KEY_LEN];
    derive_argon2(
        "profile.create",
        password.as_bytes(),
        auth_salt,
        params,
        &mut out,
    )?;
    Ok(out)
}

fn parse_recovery_key(recovery_key: &str) -> Result<[u8; KEY_LEN], HiError> {
    let normalized = recovery_key.trim().to_lowercase();
    let bytes = hex_decode(&normalized)
        .ok_or_else(|| corrupt_file("profile.recovery", "Recovery key format is invalid."))?;
    if bytes.len() != KEY_LEN {
        return Err(corrupt_file(
            "profile.recovery",
            "Recovery key format is invalid.",
        ));
    }
    let mut key = [0u8; KEY_LEN];
    key.copy_from_slice(&bytes);
    Ok(key)
}

fn derive_recovery_kek(
    profile_id: &str,
    recovery_salt: &[u8],
    recovery_key: &[u8; KEY_LEN],
) -> Result<[u8; KEY_LEN], HiError> {
    let hk = Hkdf::<Sha256>::new(Some(recovery_salt), recovery_key);
    let mut kek = [0u8; KEY_LEN];
    hk.expand(recovery_aad(profile_id).as_bytes(), &mut kek)
        .map_err(|_| crypto_failure("profile.recovery", "Could not derive recovery key."))?;
    Ok(kek)
}

/* -------------------------------------------------------------------------- */
/* Audit hash chain                                                           */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuditEntry {
    pub seq: u64,
    pub timestamp_ms: u64,
    pub event: String,
    pub actor: String,
    pub detail: String,
    pub prev_hash: String,
    pub hash: String,
}

#[derive(Serialize)]
struct AuditPayload<'a> {
    seq: u64,
    timestamp_ms: u64,
    event: &'a str,
    actor: &'a str,
    detail: &'a str,
    prev_hash: &'a str,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuditVerification {
    pub valid: bool,
    pub entries: u64,
    pub first_bad_seq: Option<u64>,
    pub detail: String,
}

fn audit_entry_hash(entry: &AuditEntry) -> Result<String, HiError> {
    let payload = AuditPayload {
        seq: entry.seq,
        timestamp_ms: entry.timestamp_ms,
        event: &entry.event,
        actor: &entry.actor,
        detail: &entry.detail,
        prev_hash: &entry.prev_hash,
    };
    let bytes = serde_json::to_vec(&payload)
        .map_err(|e| HiError::backend_failure("audit.hash", e.to_string()))?;
    Ok(hex_encode(&Sha256::digest(&bytes)))
}

fn audit_file(profile_dir: &Path) -> PathBuf {
    profile_dir.join("audit").join("chain.jsonl")
}

fn verify_audit_file(path: &Path) -> AuditVerification {
    if !path.is_file() {
        return AuditVerification {
            valid: true,
            entries: 0,
            first_bad_seq: None,
            detail: "No audit entries yet.".into(),
        };
    }
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(_) => {
            return AuditVerification {
                valid: false,
                entries: 0,
                first_bad_seq: Some(1),
                detail: "Audit file could not be read.".into(),
            }
        }
    };
    let mut expected_seq = 1u64;
    let mut expected_prev = GENESIS_HASH.to_string();
    let mut count = 0u64;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let entry: AuditEntry = match serde_json::from_str(trimmed) {
            Ok(entry) => entry,
            Err(_) => {
                return AuditVerification {
                    valid: false,
                    entries: count,
                    first_bad_seq: Some(expected_seq),
                    detail: format!("Audit entry {expected_seq} is malformed."),
                }
            }
        };
        if entry.seq != expected_seq || entry.prev_hash != expected_prev {
            return AuditVerification {
                valid: false,
                entries: count,
                first_bad_seq: Some(expected_seq),
                detail: format!("Audit chain is broken at entry {expected_seq}."),
            };
        }
        match audit_entry_hash(&entry) {
            Ok(hash) if hash == entry.hash => {}
            _ => {
                return AuditVerification {
                    valid: false,
                    entries: count,
                    first_bad_seq: Some(expected_seq),
                    detail: format!("Audit entry {expected_seq} hash does not match its content."),
                }
            }
        }
        expected_prev = entry.hash;
        expected_seq += 1;
        count += 1;
    }
    AuditVerification {
        valid: true,
        entries: count,
        first_bad_seq: None,
        detail: format!("Audit chain verified ({count} entries)."),
    }
}

fn append_audit_inner(
    profile_id: &str,
    profile_dir: &Path,
    event: &str,
    actor: &str,
    detail: &str,
) -> Result<AuditEntry, HiError> {
    let _guard = AUDIT_LOCK
        .lock()
        .map_err(|_| HiError::persistence_failure("audit.append", "Audit lock is unavailable."))?;
    let path = audit_file(profile_dir);
    // If the profile metadata exists but the audit file does not, the audit chain
    // has been deleted after profile creation—treat this as tampering.
    let profile_json = profile_dir.join("profile.json");
    if profile_json.exists() && !path.is_file() {
        // Allow creation of the first entry (seq=1) only during profile.created event,
        // which runs before the metadata file exists on disk.
        // For all subsequent appends the absence of the audit file is an error.
        if event != "profile.created" {
            return Err(HiError::persistence_failure(
                "audit.append",
                "Audit file is missing for an existing profile — possible tampering.",
            ));
        }
    }
    let verification = verify_audit_file(&path);
    if !verification.valid {
        return Err(HiError::persistence_failure(
            "audit.append",
            format!(
                "Refusing to append to an invalid audit chain: {}",
                verification.detail
            ),
        ));
    }
    let mut prev_hash = GENESIS_HASH.to_string();
    let mut next_seq = 1u64;
    if path.is_file() {
        let text = fs::read_to_string(&path)
            .map_err(|e| HiError::from_io("audit.append", "Could not read audit chain", &e))?;
        for line in text.lines().filter(|line| !line.trim().is_empty()) {
            if let Ok(entry) = serde_json::from_str::<AuditEntry>(line) {
                prev_hash = entry.hash;
                next_seq = entry.seq + 1;
            }
        }
    }
    let mut entry = AuditEntry {
        seq: next_seq,
        timestamp_ms: now_ms(),
        event: event.to_string(),
        actor: actor.to_string(),
        detail: clip(detail, 1000),
        prev_hash,
        hash: String::new(),
    };
    entry.hash = audit_entry_hash(&entry)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| HiError::from_io("audit.append", "Could not create audit folder", &e))?;
    }
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| HiError::from_io("audit.append", "Could not open audit file", &e))?;
    let line = serde_json::to_string(&entry)
        .map_err(|e| HiError::backend_failure("audit.append", e.to_string()))?;
    file.write_all(format!("{line}\n").as_bytes())
        .map_err(|e| HiError::from_io("audit.append", "Could not write audit entry", &e))?;
    file.sync_data()
        .map_err(|e| HiError::from_io("audit.append", "Could not flush audit entry", &e))?;
    let _ = profile_id; // profile id is bound through the directory and AAD
    Ok(entry)
}

/* -------------------------------------------------------------------------- */
/* Encrypted file store                                                       */
/* -------------------------------------------------------------------------- */

fn files_dir(profile_dir: &Path) -> PathBuf {
    profile_dir.join("files")
}

fn normalized_rel(path: &str) -> Result<(PathBuf, String), HiError> {
    let rel = safe_rel(path)?;
    let text = rel.to_string_lossy().replace('\\', "/");
    Ok((rel, text))
}

fn blob_path(profile_dir: &Path, rel: &Path) -> PathBuf {
    files_dir(profile_dir).join(format!("{}.blob", rel.to_string_lossy().replace('\\', "/")))
}

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

fn atomic_write_inner(profile_dir: &Path, target: &Path, bytes: &[u8]) -> Result<(), HiError> {
    let staging = profile_dir.join("staging");
    fs::create_dir_all(&staging)
        .map_err(|e| HiError::from_io("vault.write", "Could not prepare staging area", &e))?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| HiError::from_io("vault.write", "Could not create file folder", &e))?;
    }
    let tmp = staging.join(format!(
        "op-{}-{}-{}.tmp",
        std::process::id(),
        now_ms(),
        TEMP_COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    {
        let mut file = File::create(&tmp)
            .map_err(|e| HiError::from_io("vault.write", "Could not create staging file", &e))?;
        file.write_all(bytes)
            .map_err(|e| HiError::from_io("vault.write", "Could not write staging file", &e))?;
        file.sync_all()
            .map_err(|e| HiError::from_io("vault.write", "Could not flush staging file", &e))?;
    }
    if target.exists() {
        fs::remove_file(target)
            .map_err(|e| HiError::from_io("vault.write", "Could not replace target file", &e))?;
    }
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        HiError::from_io("vault.write", "Could not commit file", &e)
    })
}

fn file_chunk_aad(profile_id: &str, rel: &str, total_chunks: usize, index: usize) -> Vec<u8> {
    format!("{FILE_AAD_PREFIX}{profile_id}|{rel}|{total_chunks}|{index}").into_bytes()
}

fn encrypt_file(
    profile_id: &str,
    dek: &[u8; KEY_LEN],
    rel: &str,
    plaintext: &[u8],
) -> Result<Vec<u8>, HiError> {
    let total_chunks = if plaintext.is_empty() {
        1
    } else {
        (plaintext.len() + CHUNK_SIZE - 1) / CHUNK_SIZE
    };
    if total_chunks > u32::MAX as usize {
        return Err(corrupt_file("vault.write", "File is too large."));
    }
    let mut out = Vec::with_capacity(
        FILE_MAGIC.len() + 4 + plaintext.len() + total_chunks * (NONCE_LEN + 4 + 16),
    );
    out.extend_from_slice(FILE_MAGIC);
    out.extend_from_slice(&(total_chunks as u32).to_le_bytes());
    for index in 0..total_chunks {
        let start = index * CHUNK_SIZE;
        let end = (start + CHUNK_SIZE).min(plaintext.len());
        let chunk = if start <= plaintext.len() {
            &plaintext[start..end]
        } else {
            &[][..]
        };
        let nonce = random_array::<NONCE_LEN>()?;
        let aad = file_chunk_aad(profile_id, rel, total_chunks, index);
        let ciphertext = seal(dek, &nonce, chunk, &aad)?;
        out.extend_from_slice(&nonce);
        out.extend_from_slice(&(ciphertext.len() as u32).to_le_bytes());
        out.extend_from_slice(&ciphertext);
    }
    Ok(out)
}

fn decrypt_file(
    profile_id: &str,
    dek: &[u8; KEY_LEN],
    rel: &str,
    bytes: &[u8],
) -> Result<Vec<u8>, HiError> {
    if bytes.len() < FILE_MAGIC.len() + 4 || &bytes[..FILE_MAGIC.len()] != FILE_MAGIC {
        return Err(corrupt_file(
            "vault.read",
            "Encrypted file header is invalid.",
        ));
    }
    let mut cursor = FILE_MAGIC.len();
    let total_chunks = u32::from_le_bytes(
        bytes[cursor..cursor + 4]
            .try_into()
            .map_err(|_| corrupt_file("vault.read", "Encrypted file header is invalid."))?,
    ) as usize;
    cursor += 4;
    if total_chunks == 0 {
        return Err(corrupt_file(
            "vault.read",
            "Encrypted file header is invalid.",
        ));
    }
    let mut out = Vec::new();
    for index in 0..total_chunks {
        if cursor + NONCE_LEN + 4 > bytes.len() {
            return Err(corrupt_file(
                "vault.read",
                "Encrypted file is truncated or corrupt.",
            ));
        }
        let mut nonce = [0u8; NONCE_LEN];
        nonce.copy_from_slice(&bytes[cursor..cursor + NONCE_LEN]);
        cursor += NONCE_LEN;
        let ct_len = u32::from_le_bytes(
            bytes[cursor..cursor + 4]
                .try_into()
                .map_err(|_| corrupt_file("vault.read", "Encrypted file is corrupt."))?,
        ) as usize;
        cursor += 4;
        if cursor
            .checked_add(ct_len)
            .map_or(true, |end| end > bytes.len())
        {
            return Err(corrupt_file(
                "vault.read",
                "Encrypted file is truncated or corrupt.",
            ));
        }
        let aad = file_chunk_aad(profile_id, rel, total_chunks, index);
        let plaintext = open(
            "vault.read",
            dek,
            &nonce,
            &bytes[cursor..cursor + ct_len],
            &aad,
        )?;
        out.extend_from_slice(&plaintext);
        cursor += ct_len;
    }
    if cursor != bytes.len() {
        return Err(corrupt_file(
            "vault.read",
            "Encrypted file has unexpected trailing data.",
        ));
    }
    Ok(out)
}

/* -------------------------------------------------------------------------- */
/* Profile manager and unlocked vault                                         */
/* -------------------------------------------------------------------------- */

pub struct Vault {
    profile_id: String,
    profile_dir: PathBuf,
    dek: Zeroizing<[u8; KEY_LEN]>,
}

impl std::fmt::Debug for Vault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Vault")
            .field("profile_id", &self.profile_id)
            .field("profile_dir", &self.profile_dir)
            .field("dek", &"[redacted]")
            .finish()
    }
}

impl Vault {
    fn from_dek(profile_id: String, profile_dir: PathBuf, dek: [u8; KEY_LEN]) -> Self {
        Self {
            profile_id,
            profile_dir,
            dek: Zeroizing::new(dek),
        }
    }

    pub fn profile_id(&self) -> &str {
        &self.profile_id
    }

    pub fn write_file(&self, path: &str, plaintext: &[u8]) -> Result<usize, HiError> {
        let (rel, rel_text) = normalized_rel(path)?;
        if rel_text.starts_with(".history/") || rel_text == ".history" {
            return Err(HiError::invalid_path(
                "vault.write",
                "Reserved or invalid path.",
            ));
        }
        let encrypted = encrypt_file(&self.profile_id, &self.dek, &rel_text, plaintext)?;
        let target = blob_path(&self.profile_dir, &rel);
        atomic_write_inner(&self.profile_dir, &target, &encrypted)?;
        Ok(plaintext.len())
    }

    pub fn read_file(&self, path: &str) -> Result<Vec<u8>, HiError> {
        let (rel, rel_text) = normalized_rel(path)?;
        let target = blob_path(&self.profile_dir, &rel);
        let bytes = fs::read(&target)
            .map_err(|e| HiError::from_io("vault.read", &format!("Could not read {path}"), &e))?;
        decrypt_file(&self.profile_id, &self.dek, &rel_text, &bytes)
    }

    pub fn delete_file(&self, path: &str) -> Result<(), HiError> {
        let (rel, _) = normalized_rel(path)?;
        let target = blob_path(&self.profile_dir, &rel);
        if !target.is_file() {
            return Err(HiError::not_found(
                "vault.delete",
                format!("{path} was not found."),
            ));
        }
        fs::remove_file(&target)
            .map_err(|e| HiError::from_io("vault.delete", "Could not delete encrypted file", &e))
    }

    pub fn list_files(&self) -> Result<Vec<String>, HiError> {
        let root = files_dir(&self.profile_dir);
        let mut out = Vec::new();
        if root.is_dir() {
            walk_blobs(&root, &root, &mut out).map_err(|e| {
                HiError::from_io("vault.list", "Could not list encrypted files", &e)
            })?;
        }
        out.sort();
        Ok(out)
    }

    pub fn append_audit(
        &self,
        event: &str,
        actor: &str,
        detail: &str,
    ) -> Result<AuditEntry, HiError> {
        if event.trim().is_empty() {
            return Err(HiError::malformed_input(
                "audit.append",
                "Audit event is empty.",
            ));
        }
        append_audit_inner(
            &self.profile_id,
            &self.profile_dir,
            event.trim(),
            actor.trim(),
            detail,
        )
    }

    pub fn verify_audit(&self) -> AuditVerification {
        verify_audit_file(&audit_file(&self.profile_dir))
    }
}

fn walk_blobs(dir: &Path, base: &Path, out: &mut Vec<String>) -> std::io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_dir() {
            walk_blobs(&path, base, out)?;
        } else if path.is_file() {
            let rel = path
                .strip_prefix(base)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");
            if let Some(name) = rel.strip_suffix(".blob") {
                out.push(name.to_string());
            }
        }
    }
    Ok(())
}

pub struct ProfileManager {
    root: PathBuf,
}

impl ProfileManager {
    pub fn new(data_root: &Path) -> Self {
        Self {
            root: data_root.join("profiles"),
        }
    }

    pub fn list_profiles(&self) -> Result<Vec<ProfileSummary>, HiError> {
        let mut out = Vec::new();
        if !self.root.is_dir() {
            return Ok(out);
        }
        let entries = fs::read_dir(&self.root)
            .map_err(|e| HiError::from_io("profile.list", "Could not list profiles", &e))?;
        for entry in entries.filter_map(|e| e.ok()) {
            if !entry.path().is_dir() {
                continue;
            }
            let Some(id) = entry.file_name().to_str().map(|s| s.to_string()) else {
                continue;
            };
            if validate_profile_id(&id).is_err() {
                continue;
            }
            if let Ok(metadata) = read_metadata(&entry.path(), &id) {
                out.push(ProfileSummary {
                    profile_id: metadata.profile_id,
                    display_name: metadata.display_name,
                    roles: metadata.roles,
                    created_at_ms: metadata.created_at_ms,
                });
            }
        }
        out.sort_by(|a, b| a.profile_id.cmp(&b.profile_id));
        Ok(out)
    }

    pub fn create_profile(
        &self,
        profile_id: &str,
        display_name: &str,
        password: &str,
    ) -> Result<ProfileCreated, HiError> {
        validate_profile_id(profile_id)?;
        let display_name = validate_display_name(display_name)?;
        validate_password(password)?;
        let dir = profile_dir(&self.root, profile_id)?;
        if dir.exists() {
            return Err(HiError::conflict(
                "profile.create",
                format!("Profile '{profile_id}' already exists."),
            ));
        }
        fs::create_dir_all(&dir).map_err(|e| {
            HiError::from_io("profile.create", "Could not create profile folder", &e)
        })?;

        let result = self.create_profile_inner(profile_id, &display_name, password, &dir);
        if result.is_err() {
            let _ = fs::remove_dir_all(&dir);
        }
        result
    }

    fn create_profile_inner(
        &self,
        profile_id: &str,
        display_name: &str,
        password: &str,
        dir: &Path,
    ) -> Result<ProfileCreated, HiError> {
        let params = KdfParams::default();
        let auth_random = random_bytes(16)?;
        let wrap_random = random_bytes(16)?;
        let recovery_random = random_bytes(16)?;
        let mut auth_salt = Vec::with_capacity(AUTH_DOMAIN.len() + auth_random.len());
        auth_salt.extend_from_slice(AUTH_DOMAIN);
        auth_salt.extend_from_slice(&auth_random);
        let mut wrap_salt = Vec::with_capacity(WRAP_DOMAIN.len() + wrap_random.len());
        wrap_salt.extend_from_slice(WRAP_DOMAIN);
        wrap_salt.extend_from_slice(&wrap_random);
        let mut recovery_salt =
            Vec::with_capacity(RECOVERY_INFO_PREFIX.len() + recovery_random.len());
        recovery_salt.extend_from_slice(RECOVERY_INFO_PREFIX.as_bytes());
        recovery_salt.extend_from_slice(&recovery_random);

        let mut auth_hash = derive_password_auth(password, &auth_salt, &params)?;
        let dek = random_array::<KEY_LEN>()?;
        let mut kek = derive_password_kek("profile.create", password, &wrap_salt, &params)?;
        let wrapped_dek = seal_to_hex(&kek, &dek, password_wrap_aad(profile_id).as_bytes())?;
        kek.zeroize();

        let recovery_key_bytes = random_array::<KEY_LEN>()?;
        let recovery_kek = derive_recovery_kek(profile_id, &recovery_salt, &recovery_key_bytes)?;
        let recovery_wrapped_dek =
            seal_to_hex(&recovery_kek, &dek, recovery_aad(profile_id).as_bytes())?;
        let mut recovery_kek = recovery_kek;
        recovery_kek.zeroize();

        let created_at = now_ms();
        let metadata = ProfileMetadata {
            schema_version: 1,
            profile_id: profile_id.to_string(),
            display_name: display_name.to_string(),
            roles: vec!["owner".into()],
            created_at_ms: created_at,
        };
        let keystore = Keystore {
            schema_version: 1,
            kdf: params,
            auth_salt: hex_encode(&auth_salt),
            auth_hash: hex_encode(&auth_hash),
            wrap_salt: hex_encode(&wrap_salt),
            wrapped_dek,
            recovery_salt: hex_encode(&recovery_salt),
            recovery_wrapped_dek,
        };
        auth_hash.zeroize();
        write_json_file(&dir.join("profile.json"), &metadata)?;
        write_json_file(&dir.join("keystore.bin"), &keystore)?;

        append_audit_inner(
            profile_id,
            dir,
            "profile.created",
            "local",
            "Profile created with password and recovery key.",
        )?;
        let mut dek_for_vault = dek;
        let vault = Vault::from_dek(profile_id.to_string(), dir.to_path_buf(), dek_for_vault);
        dek_for_vault.zeroize();
        let _ = vault;
        Ok(ProfileCreated {
            profile: ProfileSummary {
                profile_id: metadata.profile_id,
                display_name: metadata.display_name,
                roles: metadata.roles,
                created_at_ms: metadata.created_at_ms,
            },
            recovery_key: hex_encode(&recovery_key_bytes),
        })
    }

    fn unlock_inner(&self, profile_id: &str, password: &str) -> Result<Vault, HiError> {
        validate_profile_id(profile_id)?;
        let dir = profile_dir(&self.root, profile_id)?;
        if !dir.is_dir() {
            return Err(HiError::not_found(
                "profile.unlock",
                format!("Profile '{profile_id}' was not found."),
            ));
        }
        let _metadata = read_metadata(&dir, profile_id)?;
        let keystore = read_keystore(&dir)?;
        let auth_salt = hex_decode(&keystore.auth_salt)
            .ok_or_else(|| corrupt_file("profile.unlock", "Keystore salt is malformed."))?;
        let expected_auth = hex_decode(&keystore.auth_hash).ok_or_else(|| {
            corrupt_file("profile.unlock", "Keystore password hash is malformed.")
        })?;
        let wrap_salt = hex_decode(&keystore.wrap_salt)
            .ok_or_else(|| corrupt_file("profile.unlock", "Keystore salt is malformed."))?;
        let mut computed_auth = derive_password_auth(password, &auth_salt, &keystore.kdf)?;
        let auth_ok = constant_time_eq(&computed_auth, &expected_auth);
        computed_auth.zeroize();
        if !auth_ok {
            return Err(HiError::new(
                ErrorCode::PermissionDenied,
                "profile.unlock",
                "Wrong password or corrupted keystore.",
            ));
        }
        let (nonce, ciphertext) = decode_sealed("profile.unlock", &keystore.wrapped_dek)?;
        let mut kek = derive_password_kek("profile.unlock", password, &wrap_salt, &keystore.kdf)?;
        let dek_bytes = open(
            "profile.unlock",
            &kek,
            &nonce,
            &ciphertext,
            password_wrap_aad(profile_id).as_bytes(),
        );
        kek.zeroize();
        let dek_bytes = dek_bytes?;
        if dek_bytes.len() != KEY_LEN {
            return Err(corrupt_file("profile.unlock", "Decrypted key is invalid."));
        }
        let mut dek = [0u8; KEY_LEN];
        dek.copy_from_slice(&dek_bytes);
        let vault = Vault::from_dek(profile_id.to_string(), dir, dek);
        dek.zeroize();
        vault.append_audit(
            "profile.unlocked",
            "local",
            "Profile unlocked with password.",
        )?;
        Ok(vault)
    }

    pub fn unlock(&self, profile_id: &str, password: &str) -> Result<Vault, HiError> {
        self.unlock_inner(profile_id, password)
    }

    fn unwrap_dek_with_recovery_key(
        profile_id: &str,
        keystore: &Keystore,
        recovery_key: &str,
    ) -> Result<[u8; KEY_LEN], HiError> {
        let recovery_salt = hex_decode(&keystore.recovery_salt)
            .ok_or_else(|| corrupt_file("profile.recovery", "Keystore salt is malformed."))?;
        let mut recovery_bytes = parse_recovery_key(recovery_key)?;
        let recovery_kek = derive_recovery_kek(profile_id, &recovery_salt, &recovery_bytes);
        recovery_bytes.zeroize();
        let recovery_kek = recovery_kek?;
        let (nonce, ciphertext) =
            decode_sealed("profile.recovery", &keystore.recovery_wrapped_dek)?;
        let dek_bytes = open(
            "profile.recovery",
            &recovery_kek,
            &nonce,
            &ciphertext,
            recovery_aad(profile_id).as_bytes(),
        )
        .map_err(|_| {
            HiError::new(
                ErrorCode::PermissionDenied,
                "profile.recovery",
                "Wrong recovery key or corrupted keystore.",
            )
        })?;
        if dek_bytes.len() != KEY_LEN {
            return Err(corrupt_file(
                "profile.recovery",
                "Decrypted key is invalid.",
            ));
        }
        let mut dek = [0u8; KEY_LEN];
        dek.copy_from_slice(&dek_bytes);
        Ok(dek)
    }

    pub fn unlock_with_recovery_key(
        &self,
        profile_id: &str,
        recovery_key: &str,
    ) -> Result<Vault, HiError> {
        validate_profile_id(profile_id)?;
        let dir = profile_dir(&self.root, profile_id)?;
        if !dir.is_dir() {
            return Err(HiError::not_found(
                "profile.recovery",
                format!("Profile '{profile_id}' was not found."),
            ));
        }
        let _metadata = read_metadata(&dir, profile_id)?;
        let keystore = read_keystore(&dir)?;
        let dek = Self::unwrap_dek_with_recovery_key(profile_id, &keystore, recovery_key)?;
        let vault = Vault::from_dek(profile_id.to_string(), dir, dek);
        vault.append_audit(
            "profile.unlocked.recovery",
            "local",
            "Profile unlocked with recovery key.",
        )?;
        Ok(vault)
    }

    pub fn reset_password(
        &self,
        profile_id: &str,
        recovery_key: &str,
        new_password: &str,
    ) -> Result<(), HiError> {
        validate_profile_id(profile_id)?;
        validate_password(new_password)?;
        let dir = profile_dir(&self.root, profile_id)?;
        if !dir.is_dir() {
            return Err(HiError::not_found(
                "profile.reset-password",
                format!("Profile '{profile_id}' was not found."),
            ));
        }
        let _metadata = read_metadata(&dir, profile_id)?;
        let mut keystore = read_keystore(&dir)?;
        let mut dek = Self::unwrap_dek_with_recovery_key(profile_id, &keystore, recovery_key)?;
        let auth_random = random_bytes(16)?;
        let wrap_random = random_bytes(16)?;
        let mut auth_salt = Vec::with_capacity(AUTH_DOMAIN.len() + auth_random.len());
        auth_salt.extend_from_slice(AUTH_DOMAIN);
        auth_salt.extend_from_slice(&auth_random);
        let mut wrap_salt = Vec::with_capacity(WRAP_DOMAIN.len() + wrap_random.len());
        wrap_salt.extend_from_slice(WRAP_DOMAIN);
        wrap_salt.extend_from_slice(&wrap_random);
        let mut auth_hash = derive_password_auth(new_password, &auth_salt, &keystore.kdf)?;
        let mut kek = derive_password_kek(
            "profile.reset-password",
            new_password,
            &wrap_salt,
            &keystore.kdf,
        )?;
        let wrapped_dek = seal_to_hex(&kek, &dek, password_wrap_aad(profile_id).as_bytes());
        kek.zeroize();
        dek.zeroize();
        let wrapped_dek = wrapped_dek?;
        keystore.auth_salt = hex_encode(&auth_salt);
        keystore.auth_hash = hex_encode(&auth_hash);
        keystore.wrap_salt = hex_encode(&wrap_salt);
        keystore.wrapped_dek = wrapped_dek;
        auth_hash.zeroize();
        write_json_file(&dir.join("keystore.bin"), &keystore)?;
        append_audit_inner(
            profile_id,
            &dir,
            "profile.password.reset",
            "local",
            "Password reset with recovery key; recovery key remains valid.",
        )?;
        Ok(())
    }
}

/* -------------------------------------------------------------------------- */
/* Encrypted profile backup and restore with safety snapshot                  */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ProfileBackupManifest {
    format: String,
    version: u32,
    profile_id: String,
    created_at_ms: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileBackupResult {
    pub path: String,
    pub files: u32,
    pub bytes: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRestoreResult {
    pub profile_id: String,
    pub files: u32,
    pub safety_backup: Option<String>,
}

fn collect_backup_files(
    dir: &Path,
    base: &Path,
    out: &mut Vec<(String, PathBuf)>,
) -> Result<(), HiError> {
    let entries = fs::read_dir(dir)
        .map_err(|e| HiError::from_io("profile.backup", "Could not read profile folder", &e))?;
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name == "staging" {
            continue;
        }
        if path.is_dir() {
            collect_backup_files(&path, base, out)?;
        } else if path.is_file() {
            let rel = path
                .strip_prefix(base)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");
            out.push((rel, path));
        }
    }
    Ok(())
}

fn restore_allowed_entry(name: &str) -> bool {
    name == "profile.json"
        || name == "keystore.bin"
        || name == "audit/chain.jsonl"
        || (name.starts_with("files/") && name.ends_with(".blob"))
}

impl ProfileManager {
    /// Write an encrypted profile backup archive. File blobs stay encrypted
    /// with the profile DEK; the keystore keeps the password/recovery wraps.
    pub fn create_backup(
        &self,
        profile_id: &str,
        dest_path: &str,
    ) -> Result<ProfileBackupResult, HiError> {
        validate_profile_id(profile_id)?;
        let dir = profile_dir(&self.root, profile_id)?;
        if !dir.is_dir() {
            return Err(HiError::not_found(
                "profile.backup",
                format!("Profile '{profile_id}' was not found."),
            ));
        }
        let _metadata = read_metadata(&dir, profile_id)?;
        let _keystore = read_keystore(&dir)?;
        let verification = verify_audit_file(&audit_file(&dir));
        if !verification.valid {
            return Err(HiError::persistence_failure(
                "profile.backup",
                format!(
                    "Refusing to back up an invalid audit chain: {}",
                    verification.detail
                ),
            ));
        }
        let dest = Path::new(dest_path);
        if dest_path.trim().is_empty() {
            return Err(HiError::malformed_input(
                "profile.backup",
                "Choose a backup file path.",
            ));
        }
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| {
                HiError::from_io("profile.backup", "Could not create backup folder", &e)
            })?;
        }
        let file = File::create(dest).map_err(|e| {
            HiError::from_io("profile.backup", "Could not create backup archive", &e)
        })?;
        let mut writer = zip::ZipWriter::new(file);
        // Set the archive comment before writing any files.
        writer.set_comment(BACKUP_ZIP_COMMENT);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        let manifest = ProfileBackupManifest {
            format: "hi-profile-backup".into(),
            version: 1,
            profile_id: profile_id.to_string(),
            created_at_ms: now_ms(),
        };
        let manifest_bytes = serde_json::to_vec_pretty(&manifest)
            .map_err(|e| HiError::backend_failure("profile.backup", e.to_string()))?;
        writer
            .start_file::<_, ()>("manifest.json", options)
            .map_err(|e| HiError::persistence_failure("profile.backup", e.to_string()))?;
        writer
            .write_all(&manifest_bytes)
            .map_err(|e| HiError::persistence_failure("profile.backup", e.to_string()))?;

        let mut entries = Vec::new();
        collect_backup_files(&dir, &dir, &mut entries)?;
        entries.sort_by(|a, b| a.0.cmp(&b.0));
        let mut files = 0u32;
        let mut bytes = 0u64;
        for (rel, path) in entries {
            let data = fs::read(&path).map_err(|e| {
                HiError::from_io("profile.backup", "Could not read profile file", &e)
            })?;
            writer
                .start_file::<_, ()>(format!("profile/{rel}"), options)
                .map_err(|e| HiError::persistence_failure("profile.backup", e.to_string()))?;
            writer
                .write_all(&data)
                .map_err(|e| HiError::persistence_failure("profile.backup", e.to_string()))?;
            files += 1;
            bytes += data.len() as u64;
        }
        writer
            .finish()
            .map_err(|e| HiError::persistence_failure("profile.backup", e.to_string()))?;
        // The comment was set before the first file; the finished archive contains it.
        Ok(ProfileBackupResult {
            path: dest_path.to_string(),
            files,
            bytes,
        })
    }

    /// Restore an encrypted profile backup. Existing profile data is copied to
    /// a safety snapshot first; malformed or unsupported archives are rejected.
    pub fn restore_backup(&self, archive_path: &str) -> Result<ProfileRestoreResult, HiError> {
        let archive_file = File::open(archive_path)
            .map_err(|e| HiError::from_io("profile.restore", "Could not open backup", &e))?;
        let mut archive = zip::ZipArchive::new(archive_file).map_err(|e| {
            HiError::malformed_input("profile.restore", format!("Not a valid zip backup: {e}"))
        })?;
        // Verify format identifier comment before reading any entries.
        if archive.comment() != BACKUP_ZIP_COMMENT.as_bytes() {
            return Err(HiError::malformed_input(
                "profile.restore",
                "This archive is not a valid HI profile backup (wrong format marker).",
            ));
        }
        // Guard against archives with an enormous entry count (zip bomb / DoS).
        if archive.len() > BACKUP_MAX_ENTRIES {
            return Err(HiError::malformed_input(
                "profile.restore",
                format!(
                    "Backup archive contains too many entries ({} > {BACKUP_MAX_ENTRIES}).",
                    archive.len()
                ),
            ));
        }
        let manifest_text = {
            let mut entry = archive
                .by_name("manifest.json")
                .map_err(|_| corrupt_file("profile.restore", "Backup manifest is missing."))?;
            let mut text = String::new();
            entry
                .read_to_string(&mut text)
                .map_err(|_| corrupt_file("profile.restore", "Backup manifest is unreadable."))?;
            text
        };
        let manifest: ProfileBackupManifest = serde_json::from_str(&manifest_text)
            .map_err(|_| corrupt_file("profile.restore", "Backup manifest is malformed."))?;
        if manifest.format != "hi-profile-backup" || manifest.version != 1 {
            return Err(corrupt_file(
                "profile.restore",
                "This archive is not a supported HI profile backup.",
            ));
        }
        validate_profile_id(&manifest.profile_id)?;

        let mut entries: Vec<(String, Vec<u8>)> = Vec::new();
        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| HiError::persistence_failure("profile.restore", e.to_string()))?;
            if entry.is_dir() {
                continue;
            }
            let Some(path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                return Err(corrupt_file(
                    "profile.restore",
                    "Backup contains an unsafe path.",
                ));
            };
            let name = path.to_string_lossy().replace('\\', "/");
            if name == "manifest.json" {
                continue;
            }
            let Some(rest) = name.strip_prefix("profile/") else {
                return Err(corrupt_file(
                    "profile.restore",
                    "Backup contains an unexpected entry.",
                ));
            };
            if !restore_allowed_entry(rest) || safe_rel(rest).is_err() {
                return Err(corrupt_file(
                    "profile.restore",
                    "Backup contains an unsupported or unsafe entry.",
                ));
            }
            let mut data = Vec::new();
            entry
                .read_to_end(&mut data)
                .map_err(|e| HiError::persistence_failure("profile.restore", e.to_string()))?;
            // Guard against decompression bombs: reject entries that claim to expand
            // beyond the per-entry limit.
            if data.len() as u64 > BACKUP_ENTRY_MAX_BYTES {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    format!("Backup entry '{name}' exceeds maximum allowed size."),
                ));
            }
            entries.push((rest.to_string(), data));
        }
        if !entries.iter().any(|(name, _)| name == "profile.json")
            || !entries.iter().any(|(name, _)| name == "keystore.bin")
        {
            return Err(corrupt_file(
                "profile.restore",
                "Backup is missing profile metadata or keystore.",
            ));
        }

        let profiles_dir = self.root.clone();
        fs::create_dir_all(&profiles_dir).map_err(|e| {
            HiError::from_io("profile.restore", "Could not prepare profiles folder", &e)
        })?;
        let temp_dir = profiles_dir.join(format!(
            ".restore-{}-{}-{}",
            manifest.profile_id,
            now_ms(),
            TEMP_COUNTER.fetch_add(1, Ordering::SeqCst)
        ));
        fs::create_dir_all(&temp_dir).map_err(|e| {
            HiError::from_io("profile.restore", "Could not create restore staging", &e)
        })?;
        let write_result = (|| -> Result<(), HiError> {
            for (rel, data) in &entries {
                let safe = safe_rel(rel)?;
                let target = temp_dir.join(&safe);
                if let Some(parent) = target.parent() {
                    fs::create_dir_all(parent).map_err(|e| {
                        HiError::from_io("profile.restore", "Could not create restore folder", &e)
                    })?;
                }
                fs::write(&target, data).map_err(|e| {
                    HiError::from_io("profile.restore", "Could not restore profile file", &e)
                })?;
            }
            // The restored profile metadata must name the manifest profile id.
            let restored = read_metadata(&temp_dir, &manifest.profile_id)?;
            if restored.profile_id != manifest.profile_id {
                return Err(corrupt_file(
                    "profile.restore",
                    "Backup profile metadata does not match its manifest.",
                ));
            }
            let _ = read_keystore(&temp_dir)?;
            let audit = verify_audit_file(&audit_file(&temp_dir));
            if !audit.valid {
                return Err(corrupt_file(
                    "profile.restore",
                    &format!("Backup audit chain is invalid: {}", audit.detail),
                ));
            }
            Ok(())
        })();
        if let Err(error) = write_result {
            let _ = fs::remove_dir_all(&temp_dir);
            return Err(error);
        }

        let target_dir = profiles_dir.join(&manifest.profile_id);
        let mut safety_backup: Option<String> = None;
        if target_dir.is_dir() {
            let safety_root = profiles_dir
                .parent()
                .unwrap_or(&profiles_dir)
                .join("backups")
                .join("restore-safety");
            let safety_dir = safety_root.join(format!("{}-{}", manifest.profile_id, now_ms()));
            if let Err(error) = crate::contracts::copy_dir_all(&target_dir, &safety_dir) {
                let _ = fs::remove_dir_all(&temp_dir);
                return Err(HiError::from_io(
                    "profile.restore",
                    "Could not create safety snapshot",
                    &error,
                ));
            }
            safety_backup = Some(safety_dir.to_string_lossy().to_string());
            if let Err(error) = fs::remove_dir_all(&target_dir) {
                let _ = fs::remove_dir_all(&temp_dir);
                return Err(HiError::from_io(
                    "profile.restore",
                    "Could not replace existing profile",
                    &error,
                ));
            }
        }
        if let Err(error) = fs::rename(&temp_dir, &target_dir) {
            let _ = fs::remove_dir_all(&temp_dir);
            if let Some(safety) = &safety_backup {
                let _ = crate::contracts::copy_dir_all(Path::new(safety), &target_dir);
            }
            return Err(HiError::from_io(
                "profile.restore",
                "Could not commit restored profile",
                &error,
            ));
        }
        Ok(ProfileRestoreResult {
            profile_id: manifest.profile_id,
            files: entries.len() as u32,
            safety_backup,
        })
    }
}

/* -------------------------------------------------------------------------- */
/* Tauri-facing request/response structures                                   */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileCreateRequest {
    pub profile_id: String,
    pub display_name: String,
    pub password: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileCreateResponse {
    pub profile: ProfileSummary,
    pub recovery_key: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileListResponse {
    pub profiles: Vec<ProfileSummary>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileUnlockRequest {
    pub profile_id: String,
    pub password: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRecoveryUnlockRequest {
    pub profile_id: String,
    pub recovery_key: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileResetPasswordRequest {
    pub profile_id: String,
    pub recovery_key: String,
    pub new_password: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileUnlockedResponse {
    pub profile: ProfileSummary,
    pub file_count: usize,
    pub audit: AuditVerification,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileIdRequest {
    pub profile_id: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VaultWriteFileRequest {
    pub profile_id: String,
    pub path: String,
    pub data_b64: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VaultWriteFileResponse {
    pub bytes: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VaultReadFileRequest {
    pub profile_id: String,
    pub path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VaultReadFileResponse {
    pub data_b64: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VaultListFilesResponse {
    pub files: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VaultAuditRequest {
    pub profile_id: String,
    pub event: String,
    pub detail: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileBackupRequest {
    pub profile_id: String,
    pub dest_path: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRestoreBackupRequest {
    pub archive_path: String,
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::temp_workspace;

    const PASSWORD_A: &str = "correct horse battery staple";
    const PASSWORD_B: &str = "another long unique passphrase";

    fn manager(tag: &str) -> (PathBuf, ProfileManager) {
        let data = temp_workspace(tag);
        let manager = ProfileManager::new(&data);
        (data, manager)
    }

    #[test]
    fn profile_creation_unlock_and_isolation() {
        let (data, manager) = manager("vault-isolation");
        assert!(manager.list_profiles().expect("list empty").is_empty());

        let created = manager
            .create_profile("alice", "Alice Example", PASSWORD_A)
            .expect("create alice");
        assert_eq!(created.profile.profile_id, "alice");
        assert_eq!(created.recovery_key.len(), 64);
        assert!(created.profile.roles.contains(&"owner".to_string()));

        // Duplicate ids, invalid ids and weak passwords are structured failures.
        assert_eq!(
            manager
                .create_profile("alice", "Duplicate", PASSWORD_A)
                .unwrap_err()
                .code,
            ErrorCode::Conflict
        );
        assert_eq!(
            manager
                .create_profile("../escape", "Bad", PASSWORD_A)
                .unwrap_err()
                .code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            manager
                .create_profile("weak", "Weak", "short")
                .unwrap_err()
                .code,
            ErrorCode::MalformedInput
        );

        // Wrong password is denied; correct password unlocks.
        let wrong = manager.unlock("alice", "wrong password value").unwrap_err();
        assert_eq!(wrong.code, ErrorCode::PermissionDenied);
        let alice = manager.unlock("alice", PASSWORD_A).expect("unlock alice");
        assert_eq!(alice.profile_id(), "alice");

        // Encrypted file store: plaintext is not present on disk.
        let secret = b"alice private document contents";
        alice
            .write_file("notes/plan.txt", secret)
            .expect("write alice file");
        assert_eq!(
            alice.read_file("notes/plan.txt").expect("read alice file"),
            secret
        );
        assert_eq!(
            alice.list_files().expect("list alice"),
            vec!["notes/plan.txt"]
        );
        let blob = fs::read(alice_blob_path(&data, "alice", "notes/plan.txt")).expect("read blob");
        assert!(blob.starts_with(FILE_MAGIC));
        assert!(!blob.windows(secret.len()).any(|window| window == secret));
        assert_eq!(
            alice.write_file("../escape.txt", b"x").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            alice.read_file("missing.txt").unwrap_err().code,
            ErrorCode::NotFound
        );

        // Second profile has its own directory and key.
        let bob = {
            manager
                .create_profile("bob", "Bob Example", PASSWORD_B)
                .expect("create bob");
            manager.unlock("bob", PASSWORD_B).expect("unlock bob")
        };
        assert_eq!(
            bob.read_file("notes/plan.txt").unwrap_err().code,
            ErrorCode::NotFound
        );
        bob.write_file("notes/plan.txt", b"bob own note")
            .expect("write bob");
        assert_eq!(
            bob.read_file("notes/plan.txt").expect("read bob"),
            b"bob own note"
        );
        assert_eq!(
            alice.read_file("notes/plan.txt").expect("read alice"),
            secret
        );
        assert!(!alice
            .list_files()
            .expect("list alice")
            .contains(&"_".to_string()));

        // Cross-profile blob swap must fail authentication because of key and AAD.
        let alice_blob =
            fs::read(alice_blob_path(&data, "alice", "notes/plan.txt")).expect("read alice blob");
        fs::write(alice_blob_path(&data, "bob", "notes/plan.txt"), &alice_blob).expect("swap blob");
        assert_eq!(
            bob.read_file("notes/plan.txt").unwrap_err().code,
            ErrorCode::MalformedInput
        );

        // Tampering with ciphertext is detected.
        let mut tampered = alice_blob.clone();
        let last = tampered.len() - 1;
        tampered[last] ^= 0x01;
        fs::write(alice_blob_path(&data, "alice", "notes/plan.txt"), &tampered)
            .expect("write tampered blob");
        assert_eq!(
            alice.read_file("notes/plan.txt").unwrap_err().code,
            ErrorCode::MalformedInput
        );

        // Truncation is detected.
        let truncated = &alice_blob[..alice_blob.len() - 5];
        fs::write(alice_blob_path(&data, "alice", "notes/plan.txt"), truncated)
            .expect("write truncated blob");
        assert_eq!(
            alice.read_file("notes/plan.txt").unwrap_err().code,
            ErrorCode::MalformedInput
        );

        assert_eq!(manager.list_profiles().expect("list").len(), 2);
        let _ = fs::remove_dir_all(&data);
    }

    fn alice_blob_path(data: &Path, profile_id: &str, rel: &str) -> PathBuf {
        data.join("profiles")
            .join(profile_id)
            .join("files")
            .join(format!("{rel}.blob"))
    }

    #[test]
    fn chunked_large_file_round_trip_and_delete() {
        let (data, manager) = manager("vault-chunks");
        manager
            .create_profile("chunk", "Chunk Tester", PASSWORD_A)
            .expect("create profile");
        let vault = manager.unlock("chunk", PASSWORD_A).expect("unlock");

        let mut payload = Vec::with_capacity(200_000);
        for i in 0..200_000u32 {
            payload.push((i % 251) as u8);
        }
        vault
            .write_file("big/data.bin", &payload)
            .expect("write large");
        assert_eq!(
            vault.read_file("big/data.bin").expect("read large"),
            payload
        );

        // Empty file is valid and round-trips.
        vault.write_file("empty.txt", b"").expect("write empty");
        assert_eq!(vault.read_file("empty.txt").expect("read empty"), b"");
        let mut files = vault.list_files().expect("list files");
        files.sort();
        assert_eq!(
            files,
            vec!["big/data.bin".to_string(), "empty.txt".to_string()]
        );

        vault.delete_file("big/data.bin").expect("delete file");
        assert_eq!(
            vault.delete_file("big/data.bin").unwrap_err().code,
            ErrorCode::NotFound
        );
        assert_eq!(
            vault.list_files().expect("list after delete"),
            vec!["empty.txt"]
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn recovery_key_unlocks_and_resets_password() {
        let (data, manager) = manager("vault-recovery");
        let created = manager
            .create_profile("recover", "Recovery Tester", PASSWORD_A)
            .expect("create profile");
        let recovery_key = created.recovery_key.clone();
        {
            let vault = manager.unlock("recover", PASSWORD_A).expect("unlock");
            vault
                .write_file("doc.txt", b"recoverable data")
                .expect("write");
        }

        // Recovery key unlocks and reads the same data.
        let vault = manager
            .unlock_with_recovery_key("recover", &recovery_key)
            .expect("recovery unlock");
        assert_eq!(
            vault.read_file("doc.txt").expect("read"),
            b"recoverable data"
        );

        // Wrong or malformed recovery keys are structured failures.
        let wrong_key = "0".repeat(64);
        assert_eq!(
            manager
                .unlock_with_recovery_key("recover", &wrong_key)
                .unwrap_err()
                .code,
            ErrorCode::PermissionDenied
        );
        assert_eq!(
            manager
                .unlock_with_recovery_key("recover", "not-a-key")
                .unwrap_err()
                .code,
            ErrorCode::MalformedInput
        );
        assert_eq!(
            manager
                .unlock_with_recovery_key("missing", &recovery_key)
                .unwrap_err()
                .code,
            ErrorCode::NotFound
        );

        // Reset password with recovery key; old password stops working.
        manager
            .reset_password("recover", &recovery_key, PASSWORD_B)
            .expect("reset password");
        assert_eq!(
            manager.unlock("recover", PASSWORD_A).unwrap_err().code,
            ErrorCode::PermissionDenied
        );
        let vault = manager
            .unlock("recover", PASSWORD_B)
            .expect("unlock new password");
        assert_eq!(
            vault.read_file("doc.txt").expect("read"),
            b"recoverable data"
        );
        assert!(vault.verify_audit().valid);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_hash_chain_detects_tampering_and_blocks_append() {
        let (data, manager) = manager("vault-audit");
        manager
            .create_profile("auditor", "Audit Tester", PASSWORD_A)
            .expect("create profile");
        let vault = manager.unlock("auditor", PASSWORD_A).expect("unlock");
        let before = vault.verify_audit();
        assert!(before.valid);
        assert_eq!(before.entries, 2, "profile.created + profile.unlocked");

        let first = vault
            .append_audit("document.saved", "local", "Saved document.")
            .expect("append 1");
        assert_eq!(first.seq, 3);
        let second = vault
            .append_audit("document.restored", "local", "Restored snapshot.")
            .expect("append 2");
        assert_eq!(second.seq, 4);
        assert_eq!(second.prev_hash, first.hash);
        let verified = vault.verify_audit();
        assert!(verified.valid, "{}", verified.detail);
        assert_eq!(verified.entries, 4);

        // Tamper with the content of an existing entry.
        let audit_path = data
            .join("profiles")
            .join("auditor")
            .join("audit")
            .join("chain.jsonl");
        let text = fs::read_to_string(&audit_path).expect("read audit");
        let tampered = text.replacen("Saved document.", "Saved tampered.", 1);
        assert_ne!(text, tampered);
        fs::write(&audit_path, tampered).expect("write tampered audit");

        let after = vault.verify_audit();
        assert!(!after.valid);
        assert_eq!(after.first_bad_seq, Some(3));
        let blocked = vault
            .append_audit("document.saved", "local", "Should fail")
            .unwrap_err();
        assert_eq!(blocked.code, ErrorCode::PersistenceFailure);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn encrypted_profile_backup_restore_and_safety_snapshot_round_trip() {
        let (data, manager) = manager("vault-backup");
        manager
            .create_profile("backup", "Backup Tester", PASSWORD_A)
            .expect("create profile");
        let archive = data.join("exports").join("backup.hi.zip");
        let archive_text = archive.to_string_lossy().to_string();
        {
            let vault = manager.unlock("backup", PASSWORD_A).expect("unlock");
            vault
                .write_file("docs/letter.txt", b"original secret letter")
                .expect("write");
            vault
                .append_audit("document.saved", "local", "Saved letter.")
                .expect("audit");
        }

        // Backup keeps encrypted blobs; plaintext must not appear in the file.
        let backup = manager
            .create_backup("backup", &archive_text)
            .expect("create backup");
        assert!(backup.files >= 3);
        assert!(backup.bytes > 0);
        let raw = fs::read(&archive).expect("read archive");
        let secret = b"original secret letter";
        assert!(!raw.windows(secret.len()).any(|window| window == secret));

        // Mutate the profile after the backup, then restore it.
        let vault = manager.unlock("backup", PASSWORD_A).expect("unlock again");
        vault
            .write_file("docs/letter.txt", b"changed letter")
            .expect("write changed");
        vault
            .write_file("docs/extra.txt", b"extra file")
            .expect("write extra");
        drop(vault);

        let restored = manager
            .restore_backup(&archive_text)
            .expect("restore backup");
        assert_eq!(restored.profile_id, "backup");
        assert!(restored.files >= 3);
        let safety = restored.safety_backup.expect("safety snapshot path");
        let safety_dir = Path::new(&safety);
        assert!(safety_dir.join("profile.json").is_file());
        assert!(safety_dir
            .join("files")
            .join("docs")
            .join("extra.txt.blob")
            .is_file());

        // Restored data opens with the original password and has the original content.
        let vault = manager
            .unlock("backup", PASSWORD_A)
            .expect("unlock restored");
        assert_eq!(
            vault.read_file("docs/letter.txt").expect("read letter"),
            b"original secret letter"
        );
        assert_eq!(
            vault.read_file("docs/extra.txt").unwrap_err().code,
            ErrorCode::NotFound
        );
        assert_eq!(
            vault.list_files().expect("list restored"),
            vec!["docs/letter.txt"]
        );
        let audit = vault.verify_audit();
        assert!(audit.valid, "{}", audit.detail);
        // archived: created, unlocked, saved; then this unlock appends one entry.
        assert_eq!(audit.entries, 4);

        // Restoring into an absent profile works and creates no safety snapshot.
        fs::remove_dir_all(data.join("profiles").join("backup")).expect("remove profile dir");
        let restored_fresh = manager
            .restore_backup(&archive_text)
            .expect("restore fresh");
        assert!(restored_fresh.safety_backup.is_none());
        let vault = manager
            .unlock("backup", PASSWORD_A)
            .expect("unlock fresh restore");
        assert_eq!(
            vault.read_file("docs/letter.txt").expect("read fresh"),
            b"original secret letter"
        );

        // Invalid inputs are structured failures.
        assert_eq!(
            manager
                .restore_backup(&data.join("missing.zip").to_string_lossy())
                .unwrap_err()
                .code,
            ErrorCode::NotFound
        );
        let not_zip = data.join("not-a-backup.zip");
        fs::write(&not_zip, b"not a zip archive").expect("write not zip");
        assert_eq!(
            manager
                .restore_backup(&not_zip.to_string_lossy())
                .unwrap_err()
                .code,
            ErrorCode::MalformedInput
        );
        assert_eq!(
            manager
                .create_backup("missing", &archive_text)
                .unwrap_err()
                .code,
            ErrorCode::NotFound
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn keystore_tamper_and_schema_checks_are_rejected() {
        let (data, manager) = manager("vault-keystore");
        manager
            .create_profile("schema", "Schema Tester", PASSWORD_A)
            .expect("create profile");
        let keystore_path = data.join("profiles").join("schema").join("keystore.bin");
        let original = fs::read_to_string(&keystore_path).expect("read keystore");
        let tampered = original.replacen("\"memoryKib\": 19456", "\"memoryKib\": 1", 1);
        fs::write(&keystore_path, tampered).expect("write tampered keystore");
        assert_eq!(
            manager.unlock("schema", PASSWORD_A).unwrap_err().code,
            ErrorCode::MalformedInput
        );
        fs::write(&keystore_path, "{ not json").expect("write corrupt keystore");
        assert_eq!(
            manager.unlock("schema", PASSWORD_A).unwrap_err().code,
            ErrorCode::MalformedInput
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_genesis_hash_tamper_detected_at_entry_one() {
        let (data, manager) = manager("vault-genesis");
        manager
            .create_profile("genesis", "Genesis Tester", PASSWORD_A)
            .expect("create profile");
        let vault = manager.unlock("genesis", PASSWORD_A).expect("unlock");
        // Baseline: chain is valid.
        assert!(vault.verify_audit().valid);

        let audit_path = data
            .join("profiles")
            .join("genesis")
            .join("audit")
            .join("chain.jsonl");
        let text = fs::read_to_string(&audit_path).expect("read audit");
        // Replace the prev_hash of the first entry (genesis hash).
        let replaced =
            text.replacen(GENESIS_HASH, "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef", 1);
        assert_ne!(text, replaced, "genesis hash replacement must change the file");
        fs::write(&audit_path, replaced).expect("write tampered audit");
        let after = vault.verify_audit();
        assert!(!after.valid, "tampered genesis hash must be detected");
        assert_eq!(
            after.first_bad_seq,
            Some(1),
            "first bad entry must be seq=1"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn unicode_and_null_profile_ids_rejected() {
        // validate_profile_id only allows ASCII alphanumeric, dash and underscore.
        let cases = [
            "café",
            "日本語",
            "emoji🎉",
            "user name",
            "user@domain",
            "",
        ];
        for id in &cases {
            assert_eq!(
                validate_profile_id(id).unwrap_err().code,
                ErrorCode::InvalidPath,
                "expected InvalidPath for profile id: {id:?}"
            );
        }
        // Null byte (embedded in a valid-looking string).
        let null_id = "user\0null";
        assert_eq!(
            validate_profile_id(null_id).unwrap_err().code,
            ErrorCode::InvalidPath
        );
        // Valid id continues to pass.
        assert!(validate_profile_id("valid-user-123").is_ok());
        assert!(validate_profile_id("alice_01").is_ok());
    }

    #[test]
    fn backup_magic_marker_checked_on_restore() {
        let (data, manager) = manager("vault-magic");
        manager
            .create_profile("magic", "Magic Tester", PASSWORD_A)
            .expect("create profile");
        let archive = data.join("exports").join("real.hi.zip");
        let archive_text = archive.to_string_lossy().to_string();
        {
            let vault = manager.unlock("magic", PASSWORD_A).expect("unlock");
            vault.write_file("doc.txt", b"content").expect("write");
        }
        // Create a valid backup.
        manager
            .create_backup("magic", &archive_text)
            .expect("create backup");
        // Verify the archive carries the HI format comment.
        {
            let f = std::fs::File::open(&archive).expect("open archive");
            let arch = zip::ZipArchive::new(f).expect("parse archive");
            assert_eq!(
                arch.comment(),
                BACKUP_ZIP_COMMENT.as_bytes(),
                "backup must carry HI-PROFILE-BACKUP-V1 comment"
            );
        }
        // A plain ZIP without the comment must be rejected.
        let fake_zip = data.join("exports").join("fake.zip");
        {
            let f = std::fs::File::create(&fake_zip).expect("create fake zip");
            let mut writer = zip::ZipWriter::new(f);
            // Deliberately do NOT set the comment.
            let opts = zip::write::SimpleFileOptions::default();
            writer.start_file::<_, ()>("test.txt", opts).expect("start");
            writer.write_all(b"not a backup").expect("write");
            writer.finish().expect("finish");
        }
        assert_eq!(
            manager
                .restore_backup(&fake_zip.to_string_lossy())
                .unwrap_err()
                .code,
            ErrorCode::MalformedInput,
            "archive without HI comment must be rejected"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn deleted_audit_file_blocks_subsequent_appends() {
        let (data, manager) = manager("vault-deleted-audit");
        manager
            .create_profile("delaudit", "Delete Audit Tester", PASSWORD_A)
            .expect("create profile");
        let vault = manager.unlock("delaudit", PASSWORD_A).expect("unlock");
        assert!(vault.verify_audit().valid);

        // Delete the audit file to simulate an attacker removing it.
        let audit_path = data
            .join("profiles")
            .join("delaudit")
            .join("audit")
            .join("chain.jsonl");
        assert!(audit_path.is_file(), "audit file must exist after unlock");
        fs::remove_file(&audit_path).expect("delete audit file");

        // Appending to an existing profile with no audit file must fail.
        let err = vault
            .append_audit("document.saved", "local", "Should fail")
            .unwrap_err();
        assert_eq!(
            err.code,
            ErrorCode::PersistenceFailure,
            "append after audit deletion must return PersistenceFailure"
        );
        assert!(
            err.message.to_lowercase().contains("audit"),
            "error message must mention audit"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn backup_entry_count_limit_is_enforced() {
        // Build a crafted archive that exceeds BACKUP_MAX_ENTRIES.
        let (data, manager) = manager("vault-entry-limit");
        let crafted = data.join("crafted.zip");
        {
            let f = std::fs::File::create(&crafted).expect("create");
            let mut writer = zip::ZipWriter::new(f);
            writer.set_comment(BACKUP_ZIP_COMMENT);
            let opts = zip::write::SimpleFileOptions::default();
            // Write just enough entries to exceed the limit (use a large but
            // feasible number; the test only needs to exceed BACKUP_MAX_ENTRIES).
            // For speed, write a small file header without real data.
            // We write BACKUP_MAX_ENTRIES+1 entries.
            for i in 0..=BACKUP_MAX_ENTRIES {
                writer
                    .start_file::<_, ()>(format!("profile/files/f{i}.blob"), opts)
                    .expect("start file");
                // Write empty content — we only need the entry count to exceed the limit.
            }
            writer.finish().expect("finish");
        }
        let err = manager
            .restore_backup(&crafted.to_string_lossy())
            .unwrap_err();
        assert_eq!(
            err.code,
            ErrorCode::MalformedInput,
            "over-entry-count archive must be rejected"
        );
        let _ = fs::remove_dir_all(&data);
    }
}
