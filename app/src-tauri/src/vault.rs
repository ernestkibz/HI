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

/// Restore resource limits. Defaults are the production caps; tests inject
/// tiny values through `restore_backup_with_limits` to exercise every
/// rejection path without crafting multi-gigabyte archives.
#[derive(Clone, Copy, Debug)]
pub struct RestoreLimits {
    /// Maximum compressed archive size accepted on disk.
    pub archive_max: u64,
    /// Maximum number of entries allowed in the archive.
    pub entries_max: usize,
    /// Maximum decompressed size of any single entry.
    pub entry_max: u64,
    /// Maximum decompressed size of the manifest entry.
    pub manifest_max: u64,
    /// Maximum aggregate decompressed size across all entries.
    pub total_max: u64,
}

impl Default for RestoreLimits {
    fn default() -> Self {
        Self {
            archive_max: 512 * 1024 * 1024,
            entries_max: 50_000,
            entry_max: 256 * 1024 * 1024,
            manifest_max: 1024 * 1024,
            total_max: 1024 * 1024 * 1024,
        }
    }
}

/// Domain separation for the audit MAC key derived from the profile DEK.
const AUDIT_MAC_DOMAIN: &[u8] = b"hi.audit.mac.v1|";
/// Domain separation for the keystore tail-anchor binding the audit chain to
/// the profile key material AND its current tail (last keyed seq + hash).
/// Prevents both MAC-strip attacks (anchor checks the key binding) and
/// tail-truncation attacks (anchor encodes the last keyed entry identity).
const AUDIT_ANCHOR_DOMAIN: &[u8] = b"hi.audit.tail-anchor.v1|";
/// Legacy anchor domain used before the tail-anchor format. The old anchor
/// bound only the profile id and key material (never the last keyed entry), so
/// it cannot detect tail truncation. It is accepted only so pre-upgrade
/// profiles can migrate to the tail-anchor format on their next keyed append;
/// current code never writes it. See docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md
/// decision D-12 for the documented limitation of this static format.
const AUDIT_ANCHOR_DOMAIN_V1_LEGACY: &[u8] = b"hi.audit.anchor.v1|";
/// Authenticated intent for a first-time profile creation. It is written
/// before any profile state that could be mistaken for an established profile,
/// and is consumed only by the internal recovery path after the initial
/// `profile.created` audit entry is durable.
const PROFILE_CREATION_INTENT_DOMAIN: &[u8] = b"hi.profile.creation.v1|";
const PROFILE_CREATION_INTENT_FILE: &str = ".profile-creation.v1.json";
const PROFILE_CREATION_INTENT_VERSION: u32 = 1;
const PROFILE_CREATION_INTENT_MAX_BYTES: u64 = 256 * 1024;

/* -------------------------------------------------------------------------- */
/* Test-only failure injection                                                */
/* -------------------------------------------------------------------------- */

/// Failure-injection registry used by crash-safety tests. Outside `cfg(test)`
/// this compiles to a no-op so production behaviour is untouched.
#[cfg(test)]
static FAIL_POINTS: std::sync::LazyLock<Mutex<std::collections::HashSet<String>>> =
    std::sync::LazyLock::new(|| Mutex::new(std::collections::HashSet::new()));

#[cfg(test)]
pub(crate) fn set_fail_points(names: &[&str]) {
    if let Ok(mut set) = FAIL_POINTS.lock() {
        for name in names {
            set.insert((*name).to_string());
        }
    }
}

#[cfg(test)]
pub(crate) fn clear_fail_points() {
    if let Ok(mut set) = FAIL_POINTS.lock() {
        set.clear();
    }
}

#[allow(unused_variables)]
fn fail_point(name: &str) -> Result<(), HiError> {
    #[cfg(test)]
    {
        if let Ok(mut set) = FAIL_POINTS.lock() {
            if set.contains(name) {
                return Err(HiError::backend_failure(
                    "profile.restore",
                    format!("Injected failure at stage '{name}'."),
                ));
            }
        }
    }
    #[cfg(not(test))]
    {
        let _ = name;
    }
    Ok(())
}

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

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SealedBytes {
    pub nonce: String,
    pub ciphertext: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProfileMetadata {
    pub schema_version: u32,
    pub profile_id: String,
    pub display_name: String,
    pub roles: Vec<String>,
    pub created_at_ms: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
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
    /// Keyed-audit anchor: HMAC-SHA256(audit MAC key, anchor domain) stored
    /// inside the password-protected keystore. Its presence binds the audit
    /// chain to the profile key material; chains that carry keyed entries
    /// must also carry this anchor or verification fails. Absent for legacy
    /// profiles created before keyed audit authentication.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audit_mac_anchor: Option<String>,
    /// Write-ahead intent for a keyed audit append. Set to the new tail-anchor
    /// BEFORE the audit entry is written to disk, then cleared (and
    /// `audit_mac_anchor` advanced) after the entry is durable. On recovery,
    /// if the chain tail matches this pending anchor the append is rolled
    /// forward; otherwise it is rolled back. This makes the two-file update
    /// (chain.jsonl + keystore.bin) crash-safe without ever silently repairing
    /// a tampered chain: the pending value can only match an entry whose MAC
    /// verifies under the profile key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pending_audit_anchor: Option<String>,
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

/// Durable, authenticated record of a first-time profile creation that has
/// not yet durably committed its initial `profile.created` audit entry.
///
/// The whole keystore is included so recovery can finish a creation that was
/// interrupted after `profile.json` was written but before `keystore.bin` was
/// written. It is never trusted for authorization until the MAC below has been
/// verified with the audit key derived from the unlocked profile DEK.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProfileCreationIntent {
    version: u32,
    profile_id: String,
    metadata: ProfileMetadata,
    keystore: Keystore,
    mac: String,
}

#[derive(Serialize)]
struct ProfileCreationIntentPayload<'a> {
    version: u32,
    profile_id: &'a str,
    metadata: &'a ProfileMetadata,
    keystore: &'a Keystore,
}

struct ProfileUnlockMaterial {
    intent: Option<ProfileCreationIntent>,
    metadata: ProfileMetadata,
    keystore: Keystore,
    metadata_missing: bool,
    keystore_missing: bool,
}

/// Test-only crash injection for the creation transaction. Using a
/// thread-local avoids interfering with the global failure-injection points
/// used by restore tests.
#[cfg(test)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum ProfileCreationCrashPoint {
    AfterIntent,
    AfterMetadata,
    AfterKeystore,
    BeforeFirstAudit,
    AfterInitialAudit,
}

#[cfg(test)]
thread_local! {
    static PROFILE_CREATION_CRASH_POINT: std::cell::Cell<Option<ProfileCreationCrashPoint>> =
        const { std::cell::Cell::new(None) };
}

#[cfg(test)]
fn set_profile_creation_crash(point: ProfileCreationCrashPoint) {
    PROFILE_CREATION_CRASH_POINT.with(|cell| cell.set(Some(point)));
}

#[cfg(test)]
fn clear_profile_creation_crash() {
    PROFILE_CREATION_CRASH_POINT.with(|cell| cell.set(None));
}

#[cfg(test)]
fn injected_profile_creation_crash(point: ProfileCreationCrashPoint) {
    let should_panic = PROFILE_CREATION_CRASH_POINT.with(|cell| cell.get() == Some(point));
    if should_panic {
        panic!("simulated power loss at profile creation stage {point:?}");
    }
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

fn profile_creation_intent_path(profile_dir: &Path) -> PathBuf {
    profile_dir.join(PROFILE_CREATION_INTENT_FILE)
}

fn profile_creation_intent_mac(
    intent: &ProfileCreationIntent,
    audit_key: &[u8; KEY_LEN],
) -> Result<String, HiError> {
    let payload = ProfileCreationIntentPayload {
        version: intent.version,
        profile_id: &intent.profile_id,
        metadata: &intent.metadata,
        keystore: &intent.keystore,
    };
    let mut message = PROFILE_CREATION_INTENT_DOMAIN.to_vec();
    message.extend_from_slice(
        &serde_json::to_vec(&payload)
            .map_err(|e| HiError::backend_failure("profile.create", e.to_string()))?,
    );
    Ok(hex_encode(&hmac_sha256(audit_key, &message)))
}

/// Write the creation intent to a brand-new file and fsync it. This happens
/// before metadata/keystore state, so a crash cannot leave a partially-created
/// profile without a durable authenticated record of how to finish it.
fn write_profile_creation_intent(
    profile_dir: &Path,
    intent: &ProfileCreationIntent,
) -> Result<(), HiError> {
    let path = profile_creation_intent_path(profile_dir);
    if path.exists() {
        return Err(HiError::conflict(
            "profile.create",
            "A profile creation intent already exists for this profile.",
        ));
    }
    let bytes = serde_json::to_vec_pretty(intent)
        .map_err(|e| HiError::backend_failure("profile.create", e.to_string()))?;
    let tmp = profile_dir.join(format!(
        ".profile-creation.v1.{}.{}.tmp",
        std::process::id(),
        TEMP_COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp)
        .map_err(|e| {
            HiError::from_io(
                "profile.create",
                "Could not create the profile creation intent",
                &e,
            )
        })?;
    file.write_all(&bytes).map_err(|e| {
        HiError::from_io(
            "profile.create",
            "Could not write the profile creation intent",
            &e,
        )
    })?;
    file.sync_all().map_err(|e| {
        HiError::from_io(
            "profile.create",
            "Could not flush the profile creation intent",
            &e,
        )
    })?;
    drop(file);
    if path.exists() {
        let _ = fs::remove_file(&tmp);
        return Err(HiError::conflict(
            "profile.create",
            "A profile creation intent already exists for this profile.",
        ));
    }
    fs::rename(&tmp, &path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        HiError::from_io(
            "profile.create",
            "Could not commit the profile creation intent",
            &e,
        )
    })
}

fn read_profile_creation_intent(
    profile_dir: &Path,
    profile_id: &str,
) -> Result<Option<ProfileCreationIntent>, HiError> {
    let path = profile_creation_intent_path(profile_dir);
    let metadata = match fs::symlink_metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(HiError::from_io(
                "profile.read",
                "Could not inspect the profile creation intent",
                &error,
            ))
        }
    };
    if metadata.file_type().is_symlink() || !metadata.file_type().is_file() {
        return Err(corrupt_file(
            "profile.read",
            "The profile creation intent is not a regular file.",
        ));
    }
    if metadata.len() > PROFILE_CREATION_INTENT_MAX_BYTES {
        return Err(corrupt_file(
            "profile.read",
            "The profile creation intent is too large.",
        ));
    }
    let bytes = fs::read(&path).map_err(|e| {
        HiError::from_io(
            "profile.read",
            "Could not read the profile creation intent",
            &e,
        )
    })?;
    let intent: ProfileCreationIntent = serde_json::from_slice(&bytes).map_err(|_| {
        corrupt_file(
            "profile.read",
            "The profile creation intent is malformed or contains unexpected fields.",
        )
    })?;
    if intent.version != PROFILE_CREATION_INTENT_VERSION {
        return Err(corrupt_file(
            "profile.read",
            "The profile creation intent version is unsupported.",
        ));
    }
    if intent.profile_id != profile_id {
        return Err(corrupt_file(
            "profile.read",
            "The profile creation intent does not match this profile.",
        ));
    }
    if intent.metadata.profile_id != profile_id {
        return Err(corrupt_file(
            "profile.read",
            "The profile creation intent metadata does not match this profile.",
        ));
    }
    if intent.metadata.schema_version != 1 || intent.keystore.schema_version != 1 {
        return Err(corrupt_file(
            "profile.read",
            "The profile creation intent has an unsupported schema.",
        ));
    }
    Ok(Some(intent))
}

fn remove_profile_creation_intent(profile_dir: &Path) -> Result<(), HiError> {
    let path = profile_creation_intent_path(profile_dir);
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(HiError::from_io(
            "profile.create",
            "Could not finalize the profile creation intent",
            &error,
        )),
    }
}

/// Compare the immutable cryptographic creation material. Audit anchors are
/// deliberately excluded: after the first audit entry they legitimately
/// advance, and a crash can leave a pending anchor in the on-disk keystore.
fn profile_creation_keystore_material(actual: &Keystore, intended: &Keystore) -> bool {
    actual.schema_version == intended.schema_version
        && actual.kdf == intended.kdf
        && actual.auth_salt == intended.auth_salt
        && actual.auth_hash == intended.auth_hash
        && actual.wrap_salt == intended.wrap_salt
        && actual.wrapped_dek == intended.wrapped_dek
        && actual.recovery_salt == intended.recovery_salt
        && actual.recovery_wrapped_dek == intended.recovery_wrapped_dek
}

fn load_profile_unlock_material(
    profile_dir: &Path,
    profile_id: &str,
) -> Result<ProfileUnlockMaterial, HiError> {
    let intent = read_profile_creation_intent(profile_dir, profile_id)?;
    if let Some(intent) = &intent {
        if intent.metadata.display_name.trim().is_empty()
            || intent.metadata.created_at_ms == 0
            || intent.metadata.roles.is_empty()
        {
            return Err(corrupt_file(
                "profile.read",
                "The profile creation intent metadata is incomplete.",
            ));
        }
    }

    let metadata_path = profile_dir.join("profile.json");
    let metadata_missing = !metadata_path.exists();
    let metadata = if !metadata_missing {
        let metadata = read_metadata(profile_dir, profile_id)?;
        if let Some(intent) = &intent {
            if metadata != intent.metadata {
                return Err(corrupt_file(
                    "profile.read",
                    "Profile metadata is inconsistent with the creation intent.",
                ));
            }
        }
        metadata
    } else if let Some(intent) = &intent {
        intent.metadata.clone()
    } else {
        return Err(HiError::not_found(
            "profile.read",
            "Profile metadata was not found.",
        ));
    };

    let keystore_path = profile_dir.join("keystore.bin");
    let keystore_missing = !keystore_path.exists();
    let keystore = if !keystore_missing {
        let keystore = read_keystore(profile_dir)?;
        if let Some(intent) = &intent {
            if !profile_creation_keystore_material(&keystore, &intent.keystore) {
                return Err(corrupt_file(
                    "profile.read",
                    "The keystore is inconsistent with the creation intent.",
                ));
            }
        }
        keystore
    } else if let Some(intent) = &intent {
        intent.keystore.clone()
    } else {
        return Err(HiError::not_found(
            "profile.read",
            "Keystore was not found.",
        ));
    };

    Ok(ProfileUnlockMaterial {
        intent,
        metadata,
        keystore,
        metadata_missing,
        keystore_missing,
    })
}

fn verify_profile_creation_intent(
    intent: &ProfileCreationIntent,
    profile_id: &str,
    audit_key: &[u8; KEY_LEN],
) -> Result<(), HiError> {
    let expected_genesis = audit_anchor_hex(profile_id, audit_key, 0, "genesis");
    if intent.keystore.audit_mac_anchor.as_deref() != Some(expected_genesis.as_str()) {
        return Err(corrupt_file(
            "profile.create",
            "The profile creation intent is not bound to the authenticated genesis anchor.",
        ));
    }
    if intent.keystore.pending_audit_anchor.is_some() {
        return Err(corrupt_file(
            "profile.create",
            "The profile creation intent carries an unexpected pending audit anchor.",
        ));
    }
    let expected = profile_creation_intent_mac(intent, audit_key)?;
    if !constant_time_eq(expected.as_bytes(), intent.mac.as_bytes()) {
        return Err(corrupt_file(
            "profile.create",
            "The profile creation intent failed authentication.",
        ));
    }
    Ok(())
}

fn first_audit_entry(path: &Path) -> Result<Option<AuditEntry>, HiError> {
    if !path.is_file() {
        return Ok(None);
    }
    let text = fs::read_to_string(path)
        .map_err(|e| HiError::from_io("profile.create", "Could not read audit chain", &e))?;
    for line in text.lines().map(str::trim).filter(|line| !line.is_empty()) {
        let entry: AuditEntry = serde_json::from_str(line).map_err(|_| {
            corrupt_file(
                "profile.create",
                "The audit chain is malformed during creation recovery.",
            )
        })?;
        return Ok(Some(entry));
    }
    Ok(None)
}

/// Verify a password against the profile keystore and unwrap the DEK. This
/// supports an interrupted creation where one of the pre-audit files may only
/// exist inside the authenticated creation intent.
fn authenticate_profile_password(
    profile_dir: &Path,
    profile_id: &str,
    password: &str,
    operation: &str,
) -> Result<(ProfileUnlockMaterial, [u8; KEY_LEN]), HiError> {
    let material = load_profile_unlock_material(profile_dir, profile_id)?;
    let auth_salt = hex_decode(&material.keystore.auth_salt)
        .ok_or_else(|| corrupt_file(operation, "Keystore salt is malformed."))?;
    let expected_auth = hex_decode(&material.keystore.auth_hash)
        .ok_or_else(|| corrupt_file(operation, "Keystore password hash is malformed."))?;
    let wrap_salt = hex_decode(&material.keystore.wrap_salt)
        .ok_or_else(|| corrupt_file(operation, "Keystore salt is malformed."))?;
    let mut computed_auth = derive_password_auth(password, &auth_salt, &material.keystore.kdf)?;
    let auth_ok = constant_time_eq(&computed_auth, &expected_auth);
    computed_auth.zeroize();
    if !auth_ok {
        return Err(HiError::new(
            ErrorCode::PermissionDenied,
            operation,
            "Wrong password or corrupted keystore.",
        ));
    }
    let (nonce, ciphertext) = decode_sealed(operation, &material.keystore.wrapped_dek)?;
    let mut kek = derive_password_kek(operation, password, &wrap_salt, &material.keystore.kdf)?;
    let dek_bytes = open(
        operation,
        &kek,
        &nonce,
        &ciphertext,
        password_wrap_aad(profile_id).as_bytes(),
    );
    kek.zeroize();
    let dek_bytes = dek_bytes?;
    if dek_bytes.len() != KEY_LEN {
        return Err(corrupt_file(operation, "Decrypted key is invalid."));
    }
    let mut dek = [0u8; KEY_LEN];
    dek.copy_from_slice(&dek_bytes);
    Ok((material, dek))
}

/// Complete a genuinely interrupted first-time profile creation. The caller
/// must have authenticated the profile (password or recovery key) and derived
/// the audit MAC key. This function is the only place that may append the
/// bootstrap `profile.created` entry, and it requires a MAC-verified intent
/// plus either an authenticated existing chain or the authenticated genesis
/// anchor.
fn recover_authenticated_profile_creation(
    profile_id: &str,
    profile_dir: &Path,
    material: &ProfileUnlockMaterial,
    audit_key: &[u8; KEY_LEN],
) -> Result<bool, HiError> {
    let Some(intent) = material.intent.as_ref() else {
        return Ok(false);
    };
    verify_profile_creation_intent(intent, profile_id, audit_key)?;

    // Only after the intent is authenticated may missing pre-audit state be
    // reinstalled from it.
    if material.metadata_missing {
        write_json_file(&profile_dir.join("profile.json"), &material.metadata)?;
    }
    if material.keystore_missing {
        write_json_file(&profile_dir.join("keystore.bin"), &material.keystore)?;
    }

    let chain_path = audit_file(profile_dir);
    let anchor = recover_pending_audit_anchor(profile_dir, profile_id, audit_key, &chain_path)?;
    let verification = verify_audit_file_keyed(
        &chain_path,
        Some(profile_id),
        Some(audit_key),
        anchor.as_deref(),
    );
    if !verification.valid {
        return Err(HiError::persistence_failure(
            "profile.create",
            format!(
                "Refusing to recover profile creation over an invalid audit chain: {}",
                verification.detail
            ),
        ));
    }

    if let Some(first) = first_audit_entry(&chain_path)? {
        if first.event != "profile.created" {
            return Err(HiError::persistence_failure(
                "profile.create",
                "The profile has an audit chain that does not begin with a creation entry.",
            ));
        }
        // The initial entry is already durable. This covers a crash between
        // that commit and intent removal, making recovery idempotent.
        remove_profile_creation_intent(profile_dir)?;
        return Ok(true);
    }

    // No initial entry has been committed. This is only a recoverable
    // first-time creation when the keystore still authenticates the genesis
    // anchor. A profile whose chain was deleted after establishment has an
    // advanced tail anchor and is rejected here (and by the verifier above).
    let genesis = audit_anchor_hex(profile_id, audit_key, 0, "genesis");
    if anchor.as_deref() != Some(genesis.as_str()) {
        return Err(HiError::persistence_failure(
            "profile.create",
            "The audit chain is missing for an established profile - possible tampering.",
        ));
    }

    append_audit_inner(
        profile_id,
        profile_dir,
        "profile.created",
        "local",
        "Profile created with password and recovery key.",
        Some(audit_key),
        AuditWriteAuthority::ProfileCreation,
    )?;
    remove_profile_creation_intent(profile_dir)?;
    Ok(true)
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
    /// Keyed authentication tag (HMAC-SHA256 over the same canonical payload)
    /// computed with the profile-derived audit MAC key. Absent on legacy
    /// entries written before keyed audit authentication; verification treats
    /// such entries as a tolerated legacy prefix only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mac: Option<String>,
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

fn audit_payload_bytes(entry: &AuditEntry) -> Result<Vec<u8>, HiError> {
    let payload = AuditPayload {
        seq: entry.seq,
        timestamp_ms: entry.timestamp_ms,
        event: &entry.event,
        actor: &entry.actor,
        detail: &entry.detail,
        prev_hash: &entry.prev_hash,
    };
    serde_json::to_vec(&payload).map_err(|e| HiError::backend_failure("audit.hash", e.to_string()))
}

fn audit_entry_hash(entry: &AuditEntry) -> Result<String, HiError> {
    Ok(hex_encode(&Sha256::digest(&audit_payload_bytes(entry)?)))
}

/// Minimal HMAC-SHA256 (FIPS 198) over the audit MAC key. The key is always
/// 32 bytes - shorter than the 64-byte block - so key pre-hashing never
/// applies and ipad/opad alone are sufficient.
fn hmac_sha256(key: &[u8; KEY_LEN], message: &[u8]) -> [u8; 32] {
    const BLOCK: usize = 64;
    let mut ipad = [0u8; BLOCK];
    let mut opad = [0u8; BLOCK];
    for i in 0..BLOCK {
        let byte = if i < key.len() { key[i] } else { 0 };
        ipad[i] = byte ^ 0x36;
        opad[i] = byte ^ 0x5c;
    }
    let mut inner = Sha256::new();
    inner.update(&ipad);
    inner.update(message);
    let inner_digest = inner.finalize();
    let mut outer = Sha256::new();
    outer.update(&opad);
    outer.update(&inner_digest);
    let tag: [u8; 32] = outer.finalize().into();
    ipad.zeroize();
    opad.zeroize();
    tag
}

fn audit_entry_mac(entry: &AuditEntry, key: &[u8; KEY_LEN]) -> Result<String, HiError> {
    Ok(hex_encode(&hmac_sha256(key, &audit_payload_bytes(entry)?)))
}

/// Derive the per-profile audit MAC key from the DEK with HKDF-SHA256 and
/// domain separation, so the audit key is distinct from the file-encryption
/// DEK and knowledge of one cannot forge the other.
fn derive_audit_mac_key(profile_id: &str, dek: &[u8; KEY_LEN]) -> Zeroizing<[u8; KEY_LEN]> {
    let hk = Hkdf::<Sha256>::new(Some(AUDIT_MAC_DOMAIN), dek);
    let mut out = [0u8; KEY_LEN];
    let _ = hk.expand(profile_id.as_bytes(), &mut out);
    Zeroizing::new(out)
}

/// Keystore tail-anchor binding the audit chain to this profile's key
/// material AND the identity of the last keyed entry (seq + hash).
/// Encoding: HMAC-SHA256(audit_key, domain || profile_id || NUL ||
///           last_keyed_seq_decimal || NUL || last_keyed_hash_hex)
/// Updated after every keyed append so tail truncation is detected.
/// A new profile with no entries yet uses seq=0 and hash="genesis".
fn audit_anchor_hex(
    profile_id: &str,
    audit_key: &[u8; KEY_LEN],
    last_keyed_seq: u64,
    last_keyed_hash: &str,
) -> String {
    let mut message = AUDIT_ANCHOR_DOMAIN.to_vec();
    message.extend_from_slice(profile_id.as_bytes());
    message.push(0u8);
    message.extend_from_slice(last_keyed_seq.to_string().as_bytes());
    message.push(0u8);
    message.extend_from_slice(last_keyed_hash.as_bytes());
    hex_encode(&hmac_sha256(audit_key, &message))
}

/// Compute the legacy (pre-tail-anchor) anchor value for a profile. Used only
/// to recognise and migrate pre-upgrade keystores; never written by current
/// code. Because it encodes only profile_id it is identical for every tail,
/// which is exactly why the old format cannot detect truncation.
fn audit_anchor_hex_legacy(profile_id: &str, audit_key: &[u8; KEY_LEN]) -> String {
    let mut message = AUDIT_ANCHOR_DOMAIN_V1_LEGACY.to_vec();
    message.extend_from_slice(profile_id.as_bytes());
    hex_encode(&hmac_sha256(audit_key, &message))
}

fn audit_file(profile_dir: &Path) -> PathBuf {
    profile_dir.join("audit").join("chain.jsonl")
}

fn verify_audit_file(path: &Path) -> AuditVerification {
    verify_audit_file_keyed(path, None, None, None)
}

/// Verify only the structural integrity of the audit chain (sequence numbers,
/// hash continuity, JSON wellformedness). Does NOT validate HMAC tags or the
/// keystore anchor. Used by backup, restore and legacy contexts that do not
/// have the DEK available.
fn verify_audit_chain_structure(path: &Path) -> AuditVerification {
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
            Ok(e) => e,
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
        // MAC presence is noted but not validated without the DEK.
        expected_prev = entry.hash;
        expected_seq += 1;
        count += 1;
    }
    AuditVerification {
        valid: true,
        entries: count,
        first_bad_seq: None,
        detail: format!("Audit chain structure verified ({count} entries)."),
    }
}

/// Verify the audit chain. With an audit key supplied the verifier also
/// authenticates keyed entries (HMAC tags), rejects unkeyed entries after the
/// first keyed entry, and enforces the keystore anchor: a chain carrying
/// keyed entries must also carry the anchor stored inside the
/// password-protected keystore. Legacy chains (no keyed entries and no
/// anchor) remain hash-chain-verified only - tamper-evident, not
/// tamper-resistant against an attacker who can rewrite the entire file.
fn verify_audit_file_keyed(
    path: &Path,
    profile_id: Option<&str>,
    audit_key: Option<&[u8; KEY_LEN]>,
    anchor: Option<&str>,
) -> AuditVerification {
    if !path.is_file() {
        // A missing chain file is only legitimate before the first keyed
        // entry, when the keystore still holds the genesis anchor. A legacy
        // static anchor does not authenticate the chain tail: accepting it
        // here would let an existing legacy-anchored profile have its whole
        // chain deleted and still verify. Legitimate migration only applies
        // when the legacy chain itself is present.
        let keyed_context = profile_id.is_some() || audit_key.is_some();
        if !keyed_context {
            // Legacy structural verification (no profile/key supplied) keeps
            // its historical meaning and does not make a keyed-profile claim.
            return AuditVerification {
                valid: true,
                entries: 0,
                first_bad_seq: None,
                detail: "No audit entries yet.".into(),
            };
        }
        let authenticated_genesis = match (profile_id, audit_key, anchor) {
            (Some(profile_id), Some(key), Some(stored)) => {
                let genesis_anchor = audit_anchor_hex(profile_id, key, 0, "genesis");
                constant_time_eq(stored.as_bytes(), genesis_anchor.as_bytes())
            }
            _ => false,
        };
        if authenticated_genesis {
            return AuditVerification {
                valid: true,
                entries: 0,
                first_bad_seq: None,
                detail: "No audit entries yet (genesis anchor).".into(),
            };
        }
        let detail = match (audit_key, anchor) {
            (Some(_), None) => {
                "Audit chain file is missing and the keystore has no anchor (possible chain or anchor removal)."
            }
            (Some(_), Some(_)) => {
                "Audit chain file is missing but the keystore holds a non-genesis anchor (possible deletion)."
            }
            _ => {
                "Audit chain file is missing and the keyed verification context is incomplete."
            }
        };
        return AuditVerification {
            valid: false,
            entries: 0,
            first_bad_seq: Some(1),
            detail: detail.into(),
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
    let mut keyed_entries = 0u64;
    let mut last_keyed_seq = 0u64;
    let mut last_keyed_hash = String::new();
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
        if let Some(mac) = entry.mac.as_deref() {
            keyed_entries += 1;
            last_keyed_seq = entry.seq;
            last_keyed_hash = entry.hash.clone();
            let Some(key) = audit_key else {
                return AuditVerification {
                    valid: false,
                    entries: count,
                    first_bad_seq: Some(expected_seq),
                    detail: format!(
                        "Audit entry {expected_seq} is keyed but no audit key is available."
                    ),
                };
            };
            match audit_entry_mac(&entry, key) {
                Ok(computed) if constant_time_eq(computed.as_bytes(), mac.as_bytes()) => {}
                _ => {
                    return AuditVerification {
                        valid: false,
                        entries: count,
                        first_bad_seq: Some(expected_seq),
                        detail: format!(
                            "Audit entry {expected_seq} authentication tag does not verify."
                        ),
                    }
                }
            }
        } else if keyed_entries > 0 {
            return AuditVerification {
                valid: false,
                entries: count,
                first_bad_seq: Some(expected_seq),
                detail: format!(
                    "Audit entry {expected_seq} is unkeyed but appears after keyed entries."
                ),
            };
        }
        expected_prev = entry.hash;
        expected_seq += 1;
        count += 1;
    }
    if let (Some(profile_id), Some(key)) = (profile_id, audit_key) {
        let new_anchor = audit_anchor_hex(profile_id, key, last_keyed_seq, &last_keyed_hash);
        let genesis_anchor = audit_anchor_hex(profile_id, key, 0, "genesis");
        let legacy_anchor = audit_anchor_hex_legacy(profile_id, key);
        match anchor {
            None => {
                // A chain carrying keyed entries MUST also carry a keystore
                // anchor. A missing anchor with keyed entries is treated as
                // anchor removal (tampering), never silently re-anchored.
                if keyed_entries > 0 {
                    return AuditVerification {
                        valid: false,
                        entries: count,
                        first_bad_seq: None,
                        detail: "Audit chain carries keyed entries but the keystore has no anchor (possible anchor removal).".into(),
                    };
                }
                // Legacy unkeyed history (or an empty chain) with no anchor:
                // valid, and preserved as-is. The first keyed append writes a
                // tail-anchor.
            }
            Some(stored) => {
                let stored_bytes = stored.as_bytes();
                if constant_time_eq(stored_bytes, new_anchor.as_bytes()) {
                    // Tail-anchor matches the last keyed entry: authenticated.
                } else if keyed_entries == 0
                    && constant_time_eq(stored_bytes, genesis_anchor.as_bytes())
                {
                    // Genesis anchor with no keyed entries yet: pre-first-append.
                } else if count > 0 && constant_time_eq(stored_bytes, legacy_anchor.as_bytes()) {
                    // Legacy static anchor: accepted while the legacy chain is
                    // present so the profile can migrate to the tail-anchor
                    // format on its next keyed append. This format cannot
                    // detect tail truncation of a non-empty legacy chain (D-12),
                    // but an empty chain with a legacy anchor is rejected above:
                    // no legitimate migration begins with an empty file.
                } else {
                    return AuditVerification {
                        valid: false,
                        entries: count,
                        first_bad_seq: None,
                        detail: "Audit chain is not authenticated for this profile key (anchor mismatch).".into(),
                    };
                }
            }
        }
    }
    AuditVerification {
        valid: true,
        entries: count,
        first_bad_seq: None,
        detail: format!("Audit chain verified ({count} entries, {keyed_entries} keyed)."),
    }
}

/// Reconcile an interrupted keyed audit append. A pending anchor is written to
/// the keystore BEFORE the audit entry is persisted, then the anchor is
/// advanced and the pending marker cleared AFTER the entry is durable. If a
/// crash occurs in between, this reconciles the two files:
/// - the chain tail matches the pending anchor  -> roll forward (advance anchor),
/// - otherwise (entry never landed)             -> roll back (discard pending).
/// The pending value can only match an entry whose MAC verifies under the
/// profile key, so this never silently repairs a tampered chain.
///
/// Returns the effective tail-anchor to verify against.
fn recover_pending_audit_anchor(
    profile_dir: &Path,
    profile_id: &str,
    audit_key: &[u8; KEY_LEN],
    chain_path: &Path,
) -> Result<Option<String>, HiError> {
    let mut keystore = read_keystore(profile_dir)?;
    let Some(pending) = keystore.pending_audit_anchor.clone() else {
        return Ok(keystore.audit_mac_anchor);
    };
    let check = verify_audit_file_keyed(
        chain_path,
        Some(profile_id),
        Some(audit_key),
        Some(&pending),
    );
    if check.valid {
        keystore.audit_mac_anchor = Some(pending);
    }
    keystore.pending_audit_anchor = None;
    write_json_file(&profile_dir.join("keystore.bin"), &keystore)?;
    Ok(keystore.audit_mac_anchor)
}

/// Record the write-ahead intent for a keyed append. The current anchor is
/// kept until the entry is durable; only `pending_audit_anchor` changes.
fn write_pending_audit_anchor(profile_dir: &Path, pending_anchor: &str) -> Result<(), HiError> {
    let mut keystore = read_keystore(profile_dir)?;
    keystore.pending_audit_anchor = Some(pending_anchor.to_string());
    write_json_file(&profile_dir.join("keystore.bin"), &keystore)
}

/// Commit a keyed append: advance the anchor to the new tail and clear the
/// pending intent in a single keystore write.
fn commit_audit_anchor(profile_dir: &Path, new_anchor: &str) -> Result<(), HiError> {
    let mut keystore = read_keystore(profile_dir)?;
    keystore.audit_mac_anchor = Some(new_anchor.to_string());
    keystore.pending_audit_anchor = None;
    write_json_file(&profile_dir.join("keystore.bin"), &keystore)
}
/// Authority under which an audit entry may be appended. A missing chain is
/// only bootstrappable by the internal profile-creation path; every
/// caller-reachable append (including a forged `profile.created` event) must
/// verify an existing chain.
#[derive(Clone, Copy, PartialEq, Eq)]
enum AuditWriteAuthority {
    ExistingProfile,
    ProfileCreation,
}

fn append_audit_inner(
    profile_id: &str,
    profile_dir: &Path,
    event: &str,
    actor: &str,
    detail: &str,
    audit_key: Option<&[u8; KEY_LEN]>,
    authority: AuditWriteAuthority,
) -> Result<AuditEntry, HiError> {
    let _guard = AUDIT_LOCK
        .lock()
        .map_err(|_| HiError::persistence_failure("audit.append", "Audit lock is unavailable."))?;
    let path = audit_file(profile_dir);
    // A missing audit file is tampering for an existing profile. The event
    // name is caller-controlled and is therefore never used as authorization;
    // only profile creation (which owns the initialization of the chain) may
    // bootstrap a missing file.
    if authority == AuditWriteAuthority::ExistingProfile && !path.is_file() {
        return Err(HiError::persistence_failure(
            "audit.append",
            "Audit file is missing for an existing profile - possible tampering.",
        ));
    }
    // Resolve the stored tail-anchor (reconciling any interrupted prior
    // append) BEFORE verifying. Keystore read/parse failures are hard errors:
    // we never fall back to "no anchor" and skip the tail check. A chain with
    // keyed entries but no anchor is rejected by the verifier (possible anchor
    // removal), never silently re-anchored.
    let stored_anchor: Option<String> = if let Some(key) = audit_key {
        recover_pending_audit_anchor(profile_dir, profile_id, key, &path)?
    } else {
        None
    };
    let verification =
        verify_audit_file_keyed(&path, Some(profile_id), audit_key, stored_anchor.as_deref());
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
        mac: None,
    };
    entry.hash = audit_entry_hash(&entry)?;
    if let Some(key) = audit_key {
        entry.mac = Some(audit_entry_mac(&entry, key)?);
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| HiError::from_io("audit.append", "Could not create audit folder", &e))?;
    }
    // Write-ahead intent: record the pending anchor for the entry about to be
    // persisted. If we crash after the entry lands but before the anchor is
    // committed, the next append/unlock reconciles via this pending value.
    let new_anchor = if let Some(key) = audit_key {
        let anchor = audit_anchor_hex(profile_id, key, entry.seq, &entry.hash);
        write_pending_audit_anchor(profile_dir, &anchor)?;
        Some(anchor)
    } else {
        None
    };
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
    // Commit the anchor only after the entry is durable. For unkeyed
    // (bootstrap) appends there is no anchor to commit.
    if let Some(anchor) = new_anchor {
        commit_audit_anchor(profile_dir, &anchor)?;
    }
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
    audit_key: Zeroizing<[u8; KEY_LEN]>,
}

impl std::fmt::Debug for Vault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Vault")
            .field("profile_id", &self.profile_id)
            .field("profile_dir", &self.profile_dir)
            .field("dek", &"[redacted]")
            .field("audit_key", &"[redacted]")
            .finish()
    }
}

impl Vault {
    fn from_dek(profile_id: String, profile_dir: PathBuf, dek: [u8; KEY_LEN]) -> Self {
        let audit_key = derive_audit_mac_key(&profile_id, &dek);
        Self {
            profile_id,
            profile_dir,
            dek: Zeroizing::new(dek),
            audit_key,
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
            Some(&self.audit_key),
            AuditWriteAuthority::ExistingProfile,
        )
    }

    pub fn verify_audit(&self) -> AuditVerification {
        let anchor = match read_keystore(&self.profile_dir) {
            Ok(keystore) => keystore.audit_mac_anchor,
            Err(error) => {
                // Never fall back to "no anchor" on a keystore read/parse
                // failure - that would skip the tail-anchor check.
                return AuditVerification {
                    valid: false,
                    entries: 0,
                    first_bad_seq: None,
                    detail: format!(
                        "Could not read keystore to verify the audit anchor: {}",
                        error.message
                    ),
                };
            }
        };
        verify_audit_file_keyed(
            &audit_file(&self.profile_dir),
            Some(&self.profile_id),
            Some(&self.audit_key),
            anchor.as_deref(),
        )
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
        if result.is_err() && !profile_creation_intent_path(&dir).exists() {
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

        // Keyed audit authentication: derive the profile audit MAC key and
        // store its anchor in the keystore so the chain is keyed from birth.
        // A new profile has no keyed entries yet, so the tail is (seq=0, hash="genesis").
        let audit_key = derive_audit_mac_key(profile_id, &dek);
        let audit_anchor = audit_anchor_hex(profile_id, &audit_key, 0, "genesis");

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
            audit_mac_anchor: Some(audit_anchor),
            pending_audit_anchor: None,
        };
        auth_hash.zeroize();
        let mut intent = ProfileCreationIntent {
            version: PROFILE_CREATION_INTENT_VERSION,
            profile_id: profile_id.to_string(),
            metadata: metadata.clone(),
            keystore: keystore.clone(),
            mac: String::new(),
        };
        intent.mac = profile_creation_intent_mac(&intent, &audit_key)?;
        write_profile_creation_intent(dir, &intent)?;
        #[cfg(test)]
        injected_profile_creation_crash(ProfileCreationCrashPoint::AfterIntent);
        write_json_file(&dir.join("profile.json"), &metadata)?;
        #[cfg(test)]
        injected_profile_creation_crash(ProfileCreationCrashPoint::AfterMetadata);
        write_json_file(&dir.join("keystore.bin"), &keystore)?;
        #[cfg(test)]
        injected_profile_creation_crash(ProfileCreationCrashPoint::AfterKeystore);
        #[cfg(test)]
        injected_profile_creation_crash(ProfileCreationCrashPoint::BeforeFirstAudit);

        append_audit_inner(
            profile_id,
            dir,
            "profile.created",
            "local",
            "Profile created with password and recovery key.",
            Some(&audit_key),
            AuditWriteAuthority::ProfileCreation,
        )?;
        #[cfg(test)]
        injected_profile_creation_crash(ProfileCreationCrashPoint::AfterInitialAudit);
        remove_profile_creation_intent(dir)?;
        drop(audit_key);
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
        let (material, dek) =
            authenticate_profile_password(&dir, profile_id, password, "profile.unlock")?;
        let audit_key = derive_audit_mac_key(profile_id, &dek);
        recover_authenticated_profile_creation(profile_id, &dir, &material, &audit_key)?;
        drop(audit_key);
        let vault = Vault::from_dek(profile_id.to_string(), dir, dek);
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

    /// Complete an interrupted first-time profile creation without unlocking
    /// the vault. The same verification runs automatically during unlock, so
    /// this entry point exists for recovery callers and tests.
    pub fn recover_interrupted_profile_creation(
        &self,
        profile_id: &str,
        password: &str,
    ) -> Result<bool, HiError> {
        validate_profile_id(profile_id)?;
        let dir = profile_dir(&self.root, profile_id)?;
        if !dir.is_dir() {
            return Err(HiError::not_found(
                "profile.recovery",
                format!("Profile '{profile_id}' was not found."),
            ));
        }
        let (material, dek) =
            authenticate_profile_password(&dir, profile_id, password, "profile.recovery")?;
        let audit_key = derive_audit_mac_key(profile_id, &dek);
        let recovered =
            recover_authenticated_profile_creation(profile_id, &dir, &material, &audit_key)?;
        drop(audit_key);
        Ok(recovered)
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
        let material = load_profile_unlock_material(&dir, profile_id)?;
        let dek = Self::unwrap_dek_with_recovery_key(profile_id, &material.keystore, recovery_key)?;
        let audit_key = derive_audit_mac_key(profile_id, &dek);
        recover_authenticated_profile_creation(profile_id, &dir, &material, &audit_key)?;
        drop(audit_key);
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
        let material = load_profile_unlock_material(&dir, profile_id)?;
        let mut dek =
            Self::unwrap_dek_with_recovery_key(profile_id, &material.keystore, recovery_key)?;
        let audit_key = derive_audit_mac_key(profile_id, &dek);
        recover_authenticated_profile_creation(profile_id, &dir, &material, &audit_key)?;
        drop(audit_key);
        let mut keystore = read_keystore(&dir)?;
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
        let wrapped_dek = wrapped_dek?;
        keystore.auth_salt = hex_encode(&auth_salt);
        keystore.auth_hash = hex_encode(&auth_hash);
        keystore.wrap_salt = hex_encode(&wrap_salt);
        keystore.wrapped_dek = wrapped_dek;
        auth_hash.zeroize();
        write_json_file(&dir.join("keystore.bin"), &keystore)?;
        // The DEK is unwrapped here, so derive the audit MAC key and append
        // the reset entry with keyed authentication (the anchor persists).
        let audit_key = derive_audit_mac_key(profile_id, &dek);
        append_audit_inner(
            profile_id,
            &dir,
            "profile.password.reset",
            "local",
            "Password reset with recovery key; recovery key remains valid.",
            Some(&audit_key),
            AuditWriteAuthority::ExistingProfile,
        )?;
        drop(audit_key);
        dek.zeroize();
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
        // Verify the audit chain structure only (hash-chain, not keyed authentication)
        // before creating a backup.  The backup operation does not have the unlocked DEK,
        // so keyed authentication cannot be evaluated here; structural integrity is enough
        // to confirm the chain was not truncated or corrupted before archiving.
        let verification = verify_audit_chain_structure(&audit_file(&dir));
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

    /// Restore an encrypted profile backup using a journal-backed transaction.
    /// Existing profile data is copied to a safety snapshot first; the old
    /// profile directory is only removed after the staged replacement has
    /// been validated, and a journal on disk lets the next start-up recover
    /// an interrupted restore. Rollback failures are surfaced, never
    /// swallowed. Malformed or unsupported archives are rejected before any
    /// profile data is touched.
    pub fn restore_backup(&self, archive_path: &str) -> Result<ProfileRestoreResult, HiError> {
        self.restore_backup_with_limits(archive_path, RestoreLimits::default())
    }

    /// Restore with explicit resource limits. Tests inject tiny limits here
    /// to exercise every rejection path; production uses the defaults.
    pub fn restore_backup_with_limits(
        &self,
        archive_path: &str,
        limits: RestoreLimits,
    ) -> Result<ProfileRestoreResult, HiError> {
        self.recover_pending()?;
        let archive_file = File::open(archive_path)
            .map_err(|e| HiError::from_io("profile.restore", "Could not open backup", &e))?;
        let archive_len = archive_file
            .metadata()
            .map_err(|e| HiError::from_io("profile.restore", "Could not read backup size", &e))?
            .len();
        if archive_len > limits.archive_max {
            return Err(HiError::malformed_input(
                "profile.restore",
                format!(
                    "Backup archive is too large ({archive_len} bytes > {} bytes).",
                    limits.archive_max
                ),
            ));
        }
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
        if archive.len() > limits.entries_max {
            return Err(HiError::malformed_input(
                "profile.restore",
                format!(
                    "Backup archive contains too many entries ({} > {}).",
                    archive.len(),
                    limits.entries_max
                ),
            ));
        }
        // Bounded manifest read: enforce the declared size before reading and
        // the actual length after, so a lying manifest entry cannot exhaust
        // memory before rejection.
        let manifest_text = {
            let mut entry = archive
                .by_name("manifest.json")
                .map_err(|_| corrupt_file("profile.restore", "Backup manifest is missing."))?;
            if entry.size() > limits.manifest_max {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    "Backup manifest exceeds maximum allowed size.",
                ));
            }
            let mut text = String::new();
            (&mut entry)
                .take(limits.manifest_max + 1)
                .read_to_string(&mut text)
                .map_err(|_| corrupt_file("profile.restore", "Backup manifest is unreadable."))?;
            if text.len() as u64 > limits.manifest_max {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    "Backup manifest exceeds maximum allowed size.",
                ));
            }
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

        // Aggregate declared decompressed size across all entries, checked
        // before a single entry byte is extracted.
        let mut declared_total: u64 = 0;
        for index in 0..archive.len() {
            let entry = archive
                .by_index(index)
                .map_err(|e| HiError::persistence_failure("profile.restore", e.to_string()))?;
            if entry.is_dir() {
                continue;
            }
            declared_total = declared_total
                .checked_add(entry.size())
                .ok_or_else(|| corrupt_file("profile.restore", "Backup entry sizes overflow."))?;
            if declared_total > limits.total_max {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    "Backup archive total decompressed size exceeds the allowed limit.",
                ));
            }
        }

        // Extract entries with streaming, bounded decompression.
        let mut entries: Vec<(String, Vec<u8>)> = Vec::new();
        let mut actual_total: u64 = 0;
        for index in 0..archive.len() {
            let mut entry = archive
                .by_index(index)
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
            let declared = entry.size();
            if declared > limits.entry_max {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    format!("Backup entry '{name}' exceeds maximum allowed size."),
                ));
            }
            let mut data = Vec::new();
            (&mut entry)
                .take(limits.entry_max + 1)
                .read_to_end(&mut data)
                .map_err(|e| HiError::persistence_failure("profile.restore", e.to_string()))?;
            if data.len() as u64 > limits.entry_max {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    format!("Backup entry '{name}' exceeds maximum allowed size."),
                ));
            }
            actual_total = actual_total
                .checked_add(data.len() as u64)
                .ok_or_else(|| corrupt_file("profile.restore", "Backup entry sizes overflow."))?;
            if actual_total > limits.total_max {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    "Backup archive total decompressed size exceeds the allowed limit.",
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
        let target_dir = profiles_dir.join(&manifest.profile_id);
        if path_is_symlink(&target_dir) {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Refusing to replace a symlinked profile directory; manual review required.",
            ));
        }
        let temp_dir = create_unique_child_dir(
            &profiles_dir,
            &format!(".restore-{}", manifest.profile_id),
            "profile.restore",
        )?;

        // Stage the replacement content and validate it before anything in
        // the live profile directory is touched.
        let staging_result = (|| -> Result<(), HiError> {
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
            let restored = read_metadata(&temp_dir, &manifest.profile_id)?;
            if restored.profile_id != manifest.profile_id {
                return Err(corrupt_file(
                    "profile.restore",
                    "Backup profile metadata does not match its manifest.",
                ));
            }
            let _ = read_keystore(&temp_dir)?;
            let audit = verify_audit_chain_structure(&audit_file(&temp_dir));
            if !audit.valid {
                return Err(corrupt_file(
                    "profile.restore",
                    &format!("Backup audit chain is invalid: {}", audit.detail),
                ));
            }
            Ok(())
        })();
        if let Err(error) = staging_result {
            let _ = fs::remove_dir_all(&temp_dir);
            return Err(error);
        }

        let mut journal = RestoreJournal {
            version: 1,
            profile_id: manifest.profile_id.clone(),
            phase: "staged".into(),
            staging: temp_dir.to_string_lossy().into_owned(),
            target: target_dir.to_string_lossy().into_owned(),
            safety: None,
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal)?;

        // Every failure below rolls back with propagated errors: the old
        // profile survives, staging and the journal are removed.
        if let Err(error) = fail_point("after-staging") {
            rollback_restore(&profiles_dir, &manifest.profile_id, &temp_dir, None)?;
            return Err(error);
        }

        let mut safety_backup: Option<String> = None;
        if target_dir.is_dir() {
            if let Err(error) = fail_point("before-safety") {
                rollback_restore(&profiles_dir, &manifest.profile_id, &temp_dir, None)?;
                return Err(error);
            }
            let safety_root = profiles_dir
                .parent()
                .unwrap_or(&profiles_dir)
                .join("backups")
                .join("restore-safety");
            ensure_real_directory(
                &safety_root.parent().ok_or_else(|| {
                    HiError::persistence_failure(
                        "profile.restore",
                        "Restore safety folder has no parent directory.",
                    )
                })?,
                true,
                "profile.restore",
                "backups folder",
            )?;
            ensure_real_directory(
                &safety_root,
                true,
                "profile.restore",
                "restore-safety folder",
            )?;
            let safety_dir =
                create_unique_child_dir(&safety_root, &manifest.profile_id, "profile.restore")?;
            if let Err(error) = crate::contracts::copy_dir_all(&target_dir, &safety_dir) {
                let _ = fs::remove_dir_all(&safety_dir);
                let _ = fs::remove_dir_all(&temp_dir);
                remove_journal(&profiles_dir)?;
                return Err(HiError::from_io(
                    "profile.restore",
                    "Could not create safety snapshot",
                    &error,
                ));
            }
            safety_backup = Some(safety_dir.to_string_lossy().into_owned());
            journal.safety = safety_backup.clone();
            journal.phase = "safety".into();
            write_journal(&profiles_dir, &journal)?;
            if let Err(error) = fail_point("after-safety") {
                rollback_restore(
                    &profiles_dir,
                    &manifest.profile_id,
                    &temp_dir,
                    Some(&safety_dir),
                )?;
                return Err(error);
            }
            // Record the destructive phase in the journal BEFORE removing the
            // old profile, so an interruption between removal and rename is
            // recoverable from the safety snapshot.
            journal.phase = "replaced".into();
            write_journal(&profiles_dir, &journal)?;
            if let Err(error) = fail_point("before-replacement") {
                rollback_restore(
                    &profiles_dir,
                    &manifest.profile_id,
                    &temp_dir,
                    Some(&safety_dir),
                )?;
                return Err(error);
            }
            if let Err(error) = fs::remove_dir_all(&target_dir) {
                rollback_restore(
                    &profiles_dir,
                    &manifest.profile_id,
                    &temp_dir,
                    Some(&safety_dir),
                )?;
                return Err(HiError::from_io(
                    "profile.restore",
                    "Could not replace existing profile",
                    &error,
                ));
            }
            if let Err(error) = fail_point("after-removal") {
                rollback_restore(
                    &profiles_dir,
                    &manifest.profile_id,
                    &temp_dir,
                    Some(&safety_dir),
                )?;
                return Err(error);
            }
        }

        if let Err(error) = fs::rename(&temp_dir, &target_dir) {
            rollback_restore(
                &profiles_dir,
                &manifest.profile_id,
                &temp_dir,
                safety_backup.as_deref().map(Path::new),
            )?;
            return Err(HiError::from_io(
                "profile.restore",
                "Could not commit restored profile",
                &error,
            ));
        }
        // Commit point reached. A crash before journal removal leaves a
        // journal whose target exists; recovery treats that as a completed
        // commit and cleans up staging leftovers.
        // Note: post-commit failures (journal removal, etc.) are logged but
        // do not invalidate an already-committed restore.
        let _ = fail_point("after-rename");
        remove_journal(&profiles_dir)?;
        Ok(ProfileRestoreResult {
            profile_id: manifest.profile_id,
            files: entries.len() as u32,
            safety_backup,
        })
    }

    /// Identify which profile a backup archive would replace, without
    /// touching profile data. The Tauri command uses this to invalidate the
    /// active session for that profile BEFORE any filesystem mutation.
    pub fn peek_backup_profile_id(&self, archive_path: &str) -> Result<String, HiError> {
        self.read_backup_manifest_id(archive_path, RestoreLimits::default())
    }

    fn read_backup_manifest_id(
        &self,
        archive_path: &str,
        limits: RestoreLimits,
    ) -> Result<String, HiError> {
        let archive_file = File::open(archive_path)
            .map_err(|e| HiError::from_io("profile.restore", "Could not open backup", &e))?;
        let archive_len = archive_file
            .metadata()
            .map_err(|e| HiError::from_io("profile.restore", "Could not read backup size", &e))?
            .len();
        if archive_len > limits.archive_max {
            return Err(HiError::malformed_input(
                "profile.restore",
                "Backup archive is too large.",
            ));
        }
        let mut archive = zip::ZipArchive::new(archive_file).map_err(|e| {
            HiError::malformed_input("profile.restore", format!("Not a valid zip backup: {e}"))
        })?;
        if archive.comment() != BACKUP_ZIP_COMMENT.as_bytes() {
            return Err(HiError::malformed_input(
                "profile.restore",
                "This archive is not a valid HI profile backup (wrong format marker).",
            ));
        }
        if archive.len() > limits.entries_max {
            return Err(HiError::malformed_input(
                "profile.restore",
                "Backup archive contains too many entries.",
            ));
        }
        let mut entry = archive
            .by_name("manifest.json")
            .map_err(|_| corrupt_file("profile.restore", "Backup manifest is missing."))?;
        if entry.size() > limits.manifest_max {
            return Err(HiError::malformed_input(
                "profile.restore",
                "Backup manifest exceeds maximum allowed size.",
            ));
        }
        let mut text = String::new();
        (&mut entry)
            .take(limits.manifest_max + 1)
            .read_to_string(&mut text)
            .map_err(|_| corrupt_file("profile.restore", "Backup manifest is unreadable."))?;
        let manifest: ProfileBackupManifest = serde_json::from_str(&text)
            .map_err(|_| corrupt_file("profile.restore", "Backup manifest is malformed."))?;
        if manifest.format != "hi-profile-backup" || manifest.version != 1 {
            return Err(corrupt_file(
                "profile.restore",
                "This archive is not a supported HI profile backup.",
            ));
        }
        validate_profile_id(&manifest.profile_id)?;
        Ok(manifest.profile_id)
    }

    /// Recover any interrupted restore before profiles are listed, unlocked
    /// or replaced again.
    pub fn recover_pending(&self) -> Result<usize, HiError> {
        recover_interrupted_restores(&self.root)
    }
}

/// On-disk journal describing an in-flight profile restore transaction.
/// Written with sync before each destructive phase and removed after commit.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct RestoreJournal {
    version: u32,
    profile_id: String,
    phase: String,
    staging: String,
    target: String,
    safety: Option<String>,
    timestamp_ms: u64,
}

fn journal_file(profiles_root: &Path) -> PathBuf {
    profiles_root.join(".restore-journal.json")
}

const JOURNAL_MAX_BYTES: u64 = 64 * 1024;

/// True only when `path` itself is a symbolic link. A missing path is not a
/// symlink, and other metadata failures are intentionally not treated as a
/// positive match here because callers perform explicit metadata checks where
/// those errors must be surfaced.
pub(crate) fn path_is_symlink(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .map(|meta| meta.file_type().is_symlink())
        .unwrap_or(false)
}

/// Ensure a fixed restore directory is a real directory. When `create` is true
/// a missing final component is created with `create_dir` (never `create_dir_all`)
/// so a planted symlink at that component is rejected rather than followed.
/// Callers must ensure the parent path is trusted.
pub(crate) fn ensure_real_directory(
    path: &Path,
    create: bool,
    operation: &str,
    label: &str,
) -> Result<(), HiError> {
    loop {
        match fs::symlink_metadata(path) {
            Ok(meta) if meta.file_type().is_symlink() || !meta.is_dir() => {
                return Err(HiError::persistence_failure(
                    operation,
                    format!(
                        "{label} is a symbolic link or not a directory; manual review required."
                    ),
                ));
            }
            Ok(_) => return Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound && create => {
                match fs::create_dir(path) {
                    Ok(()) => continue,
                    Err(create_error)
                        if create_error.kind() == std::io::ErrorKind::AlreadyExists =>
                    {
                        continue;
                    }
                    Err(create_error) => {
                        return Err(HiError::from_io(
                            operation,
                            &format!("Could not create {label}"),
                            &create_error,
                        ));
                    }
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Err(HiError::persistence_failure(
                    operation,
                    format!("{label} is missing; manual review required."),
                ));
            }
            Err(error) => {
                return Err(HiError::from_io(
                    operation,
                    &format!("Could not inspect {label}"),
                    &error,
                ));
            }
        }
    }
}

/// Create a uniquely named directory directly below `parent`. `create_dir`
/// (not `create_dir_all`) is used so a pre-existing path - including a
/// symlink - is never followed; collisions are retried with a fresh name.
pub(crate) fn create_unique_child_dir(
    parent: &Path,
    prefix: &str,
    operation: &str,
) -> Result<PathBuf, HiError> {
    for _ in 0..128 {
        let candidate = parent.join(format!(
            "{prefix}-{}-{}",
            now_ms(),
            TEMP_COUNTER.fetch_add(1, Ordering::SeqCst)
        ));
        match fs::create_dir(&candidate) {
            Ok(()) => return Ok(candidate),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => {
                return Err(HiError::from_io(
                    operation,
                    "Could not create restore directory",
                    &error,
                ))
            }
        }
    }
    Err(HiError::persistence_failure(
        operation,
        "Could not allocate a unique restore directory.",
    ))
}

fn write_journal(profiles_root: &Path, journal: &RestoreJournal) -> Result<(), HiError> {
    let bytes = serde_json::to_vec_pretty(journal)
        .map_err(|e| HiError::backend_failure("profile.restore", e.to_string()))?;
    let path = journal_file(profiles_root);
    // Write a fresh, exclusively created file and rename it over the journal.
    // This replacement does not follow a planted symlink at the journal path.
    let tmp = profiles_root.join(format!(
        ".restore-journal-tmp-{}-{}",
        std::process::id(),
        TEMP_COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    let write_result = (|| -> Result<(), HiError> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| {
                HiError::from_io("profile.restore", "Could not create restore journal", &e)
            })?;
        file.write_all(&bytes).map_err(|e| {
            HiError::from_io("profile.restore", "Could not write restore journal", &e)
        })?;
        file.sync_all().map_err(|e| {
            HiError::from_io("profile.restore", "Could not flush restore journal", &e)
        })?;
        fs::rename(&tmp, &path).map_err(|e| {
            HiError::from_io("profile.restore", "Could not commit restore journal", &e)
        })?;
        Ok(())
    })();
    if write_result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    write_result
}

/// Persist a phase transition in the already-written restore journal so a crash
/// during rollback is recoverable. Only the phase changes; all ownership and
/// path fields are preserved exactly as written by the restore operation.
fn mark_restore_phase(profiles_root: &Path, phase: &str) -> Result<(), HiError> {
    let path = journal_file(profiles_root);
    let text = fs::read_to_string(&path).map_err(|e| {
        HiError::from_io(
            "profile.restore",
            "Could not read restore journal before rollback",
            &e,
        )
    })?;
    let mut journal: RestoreJournal = serde_json::from_str(&text).map_err(|_| {
        HiError::persistence_failure(
            "profile.restore",
            "Restore journal is malformed before rollback; manual review required.",
        )
    })?;
    journal.phase = phase.to_string();
    write_journal(profiles_root, &journal)
}

fn remove_journal(profiles_root: &Path) -> Result<(), HiError> {
    let path = journal_file(profiles_root);
    // Remove the path itself; never follow a symlink at the journal path.
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(HiError::from_io(
            "profile.restore",
            "Could not clear restore journal",
            &error,
        )),
    }
}

/// True when `child` is lexically inside `parent` and contains no `..`
/// component. Component-wise `starts_with` alone would accept `parent/../x`
/// because `..` is a normal component.
fn path_is_under(child: &Path, parent: &Path) -> bool {
    use std::path::Component;
    if child.components().any(|c| c == Component::ParentDir) {
        return false;
    }
    child.starts_with(parent)
}

/// True when `child` is a direct child of `parent`: no `..` components, parent
/// matches exactly, the child is not a symlink, and (when both resolve) the
/// canonical child is still directly under the canonical parent. Used to
/// validate journal-referenced safety snapshots so a tampered journal cannot
/// point recovery at an arbitrary directory or through a symlink.
fn path_is_safe_direct_child(child: &Path, parent: &Path) -> bool {
    use std::path::Component;
    if child.components().any(|c| c == Component::ParentDir) {
        return false;
    }
    if child.parent() != Some(parent) {
        return false;
    }
    if let Ok(meta) = fs::symlink_metadata(child) {
        if meta.file_type().is_symlink() {
            return false;
        }
    }
    if let (Ok(canon_child), Ok(canon_parent)) = (fs::canonicalize(child), fs::canonicalize(parent))
    {
        if canon_child.parent() != Some(canon_parent.as_path()) {
            return false;
        }
    }
    true
}

/// Roll back an aborted restore: restore the old profile from the safety
/// snapshot when one exists, then remove staging and the journal. Every
/// failure is propagated - rollback failures are never swallowed.
/// `profile_id` must come from the validated journal, not from parsing the
/// safety directory name (which breaks for hyphenated IDs like "team-alpha").
fn rollback_restore(
    profiles_root: &Path,
    profile_id: &str,
    staging: &Path,
    safety: Option<&Path>,
) -> Result<(), HiError> {
    if safety.is_some() {
        // Record that replacement must be resolved by rolling back to the old
        // profile, so a crash during the rollback copy is never mistaken for a
        // successful commit of the staged content.
        mark_restore_phase(profiles_root, "rolling-back")?;
    }
    if let Some(safety) = safety {
        let target = profiles_root.join(profile_id);
        if path_is_symlink(&target) {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Refusing to roll back through a symlinked profile directory; manual review required.",
            ));
        }
        if !target.is_dir() {
            crate::contracts::copy_dir_all(safety, &target).map_err(|e| {
                HiError::from_io(
                    "profile.restore",
                    "Could not roll back to safety snapshot",
                    &e,
                )
            })?;
        }
        fs::remove_dir_all(safety).map_err(|e| {
            HiError::from_io(
                "profile.restore",
                "Could not remove safety snapshot after rollback",
                &e,
            )
        })?;
    }
    if staging.is_dir() {
        if path_is_symlink(staging) {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Refusing to remove a symlinked restore staging directory; manual review required.",
            ));
        }
        fs::remove_dir_all(staging).map_err(|e| {
            HiError::from_io("profile.restore", "Could not remove restore staging", &e)
        })?;
    }
    remove_journal(profiles_root)
}

/// Replace any partial target with the safety snapshot, then clear the
/// rollback-owned directories. This is idempotent: a crash during the copy
/// leaves the journal in the rollback phase with the safety snapshot intact,
/// so the next recovery retries instead of treating a partial target as a
/// successful commit.
fn restore_profile_from_safety(
    profiles_root: &Path,
    target: &Path,
    safety: &Path,
    staging: &Path,
) -> Result<(), HiError> {
    match fs::symlink_metadata(target) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Refusing to replace a symlinked profile directory; manual review required.",
            ));
        }
        Ok(meta) if meta.is_dir() => {
            fs::remove_dir_all(target).map_err(|e| {
                HiError::from_io(
                    "profile.restore",
                    "Could not remove a partial profile during rollback",
                    &e,
                )
            })?;
        }
        Ok(_) => {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Profile path is not a directory; manual review required.",
            ));
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            return Err(HiError::from_io(
                "profile.restore",
                "Could not inspect the profile during rollback",
                &error,
            ));
        }
    }
    crate::contracts::copy_dir_all(safety, target).map_err(|e| {
        HiError::from_io(
            "profile.restore",
            "Could not restore previous profile from safety snapshot",
            &e,
        )
    })?;
    fs::remove_dir_all(safety).map_err(|e| {
        HiError::from_io(
            "profile.restore",
            "Could not remove safety snapshot after rollback",
            &e,
        )
    })?;
    if staging.is_dir() {
        if path_is_symlink(staging) {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Refusing to remove a symlinked restore staging directory; manual review required.",
            ));
        }
        fs::remove_dir_all(staging).map_err(|e| {
            HiError::from_io("profile.restore", "Could not remove restore staging", &e)
        })?;
    }
    remove_journal(profiles_root)
}

/// Recover interrupted restores. Completes the commit when staged content
/// exists, otherwise restores the previous profile from the safety snapshot.
/// Orphan staging directories (crash before the first journal write) are
/// removed ONLY after the journal has been read and validated, so a staging
/// directory that is referenced by an active journal is never deleted.
/// A journal that cannot be parsed or validated is surfaced as an
/// error rather than deleted, so no silent loss can occur.
pub fn recover_interrupted_restores(profiles_root: &Path) -> Result<usize, HiError> {
    if !profiles_root.is_dir() {
        return Ok(0);
    }

    // ── Step 1: read and validate the journal first ──────────────────────
    // We must know which staging directory the journal owns before sweeping
    // orphans, so that we never delete a staging dir referenced by the journal.
    let journal_path = journal_file(profiles_root);
    let journal: Option<RestoreJournal> = match fs::symlink_metadata(&journal_path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => {
            return Err(HiError::from_io(
                "profile.restore",
                "Could not inspect restore journal",
                &error,
            ))
        }
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Restore journal is a symbolic link; manual review required.",
            ))
        }
        Ok(meta) if !meta.file_type().is_file() => {
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Restore journal is not a regular file; manual review required.",
            ))
        }
        Ok(meta) => {
            if meta.len() > JOURNAL_MAX_BYTES {
                return Err(HiError::malformed_input(
                    "profile.restore",
                    "Restore journal exceeds the maximum allowed size.",
                ));
            }
            let text = fs::read_to_string(&journal_path).map_err(|e| {
                HiError::from_io("profile.restore", "Could not read restore journal", &e)
            })?;
            let j: RestoreJournal = serde_json::from_str(&text).map_err(|_| {
                HiError::persistence_failure(
                    "profile.restore",
                    "Interrupted restore journal is malformed; manual review required.",
                )
            })?;
            if j.version != 1 || validate_profile_id(&j.profile_id).is_err() {
                return Err(HiError::persistence_failure(
                    "profile.restore",
                    "Interrupted restore journal is invalid; manual review required.",
                ));
            }
            // ── Issue 3: strict path validation ──────────────────────────────
            // target must be exactly profiles_root/profile_id
            let expected_target = profiles_root.join(&j.profile_id);
            let journal_target = PathBuf::from(&j.target);
            if journal_target != expected_target {
                return Err(HiError::persistence_failure(
                "profile.restore",
                "Journal target path does not match the expected profile directory; manual review required.",
            ));
            }
            if path_is_symlink(&journal_target) {
                return Err(HiError::persistence_failure(
                    "profile.restore",
                    "Journal target is a symbolic link; manual review required.",
                ));
            }
            // staging must be a profile-specific direct child of profiles_root:
            // `.restore-{profile_id}-...`, no `..`, not a symlink.
            let journal_staging = PathBuf::from(&j.staging);
            let staging_name = journal_staging
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("");
            let staging_prefix = format!(".restore-{}-", j.profile_id);
            if !path_is_safe_direct_child(&journal_staging, profiles_root)
                || !staging_name.starts_with(&staging_prefix)
            {
                return Err(HiError::persistence_failure(
                "profile.restore",
                "Journal staging path is not a valid restore staging directory; manual review required.",
            ));
            }
            // safety must be a profile-specific direct child of the approved
            // restore-safety directory: `{profile_id}-...`, no `..`, not a symlink.
            if let Some(safety_str) = j.safety.as_deref() {
                let safety_path = PathBuf::from(safety_str);
                let backups_root = profiles_root
                    .parent()
                    .unwrap_or(profiles_root)
                    .join("backups");
                let safety_root = backups_root.join("restore-safety");
                let safety_name = safety_path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("");
                let safety_prefix = format!("{}-", j.profile_id);
                if !path_is_safe_direct_child(&safety_path, &safety_root)
                    || !safety_name.starts_with(&safety_prefix)
                {
                    return Err(HiError::persistence_failure(
                        "profile.restore",
                        "Journal safety path is not a valid restore-safety snapshot; manual review required.",
                    ));
                }
                // Reject a symlinked/junctioned safety root itself, not only
                // the final snapshot child. Canonicalizing the parent alone
                // would otherwise follow a linked root outside app data.
                ensure_real_directory(&backups_root, false, "profile.restore", "backups folder")?;
                ensure_real_directory(
                    &safety_root,
                    false,
                    "profile.restore",
                    "restore-safety folder",
                )?;
            }
            Some(j)
        }
    };

    // ── Step 2: collect the staging path owned by the journal (if any) ───
    let journal_staging: Option<PathBuf> = journal.as_ref().map(|j| PathBuf::from(&j.staging));

    // ── Step 3: sweep orphan staging dirs, skipping the journalled one ───
    let mut recovered = 0usize;
    let entries = fs::read_dir(profiles_root)
        .map_err(|e| HiError::from_io("profile.restore", "Could not list profiles folder", &e))?;
    for entry in entries {
        let entry = entry.map_err(|e| {
            HiError::from_io("profile.restore", "Could not list profiles folder", &e)
        })?;
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let ty = entry.file_type().map_err(|e| {
            HiError::from_io("profile.restore", "Could not inspect profile folder", &e)
        })?;
        if name.starts_with(".restore-") {
            if ty.is_symlink() {
                return Err(HiError::persistence_failure(
                    "profile.restore",
                    "Restore staging path is a symbolic link; manual review required.",
                ));
            }
            if ty.is_dir() {
                // Never delete a staging directory that is referenced by a live journal.
                if let Some(ref owned) = journal_staging {
                    if &path == owned {
                        continue;
                    }
                }
                fs::remove_dir_all(&path).map_err(|e| {
                    HiError::from_io(
                        "profile.restore",
                        "Could not remove orphan restore staging",
                        &e,
                    )
                })?;
                recovered += 1;
            }
        }
    }

    // ── Step 4: execute journal recovery ─────────────────────────────────
    let journal = match journal {
        None => return Ok(recovered),
        Some(j) => j,
    };
    let staging = PathBuf::from(&journal.staging);
    let target = PathBuf::from(&journal.target);
    if journal.phase == "rolling-back" {
        if let Some(safety) = journal.safety.as_deref() {
            let safety_path = PathBuf::from(safety);
            if safety_path.is_dir() {
                restore_profile_from_safety(profiles_root, &target, &safety_path, &staging)?;
                return Ok(recovered + 1);
            }
        }
        if target.is_dir() {
            // The rollback copy completed before the safety snapshot was
            // removed. The target is complete; finish the cleanup.
            if staging.is_dir() {
                fs::remove_dir_all(&staging).map_err(|e| {
                    HiError::from_io("profile.restore", "Could not remove restore staging", &e)
                })?;
            }
            remove_journal(profiles_root)?;
            return Ok(recovered + 1);
        }
        return Err(HiError::persistence_failure(
            "profile.restore",
            "Interrupted rollback lost its safety snapshot; manual review required.",
        ));
    }
    if target.is_dir() {
        if journal.phase == "replaced" && staging.is_dir() {
            // A destructive phase with both target and staging present means
            // replacement did not commit, and (for pre-fix journals) could
            // also be a partially completed rollback. Rebuild the old profile
            // from the safety snapshot rather than accepting a partial target.
            if let Some(safety) = journal.safety.as_deref() {
                let safety_path = PathBuf::from(safety);
                if safety_path.is_dir() {
                    restore_profile_from_safety(profiles_root, &target, &safety_path, &staging)?;
                    return Ok(recovered + 1);
                }
            }
            return Err(HiError::persistence_failure(
                "profile.restore",
                "Interrupted replacement cannot be rolled back because the safety snapshot is missing; manual review required.",
            ));
        }
        // The rename committed, or the restore was aborted before replacement.
        // Clean staging leftovers and the journal.
        if staging.is_dir() {
            fs::remove_dir_all(&staging).map_err(|e| {
                HiError::from_io("profile.restore", "Could not remove restore staging", &e)
            })?;
        }
        remove_journal(profiles_root)?;
        return Ok(recovered + 1);
    }
    if staging.is_dir() {
        fs::rename(&staging, &target).map_err(|e| {
            HiError::from_io(
                "profile.restore",
                "Could not commit interrupted restore",
                &e,
            )
        })?;
        remove_journal(profiles_root)?;
        return Ok(recovered + 1);
    }
    if let Some(safety) = journal.safety.as_deref() {
        let safety_path = PathBuf::from(safety);
        if safety_path.is_dir() {
            crate::contracts::copy_dir_all(&safety_path, &target).map_err(|e| {
                HiError::from_io(
                    "profile.restore",
                    "Could not restore previous profile from safety snapshot",
                    &e,
                )
            })?;
            remove_journal(profiles_root)?;
            return Ok(recovered + 1);
        }
    }
    Err(HiError::persistence_failure(
        "profile.restore",
        "An interrupted restore left the profile absent with no recovery source; manual review required.",
    ))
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
    use crate::contracts::{copy_dir_all, temp_workspace};

    const PASSWORD_A: &str = "correct horse battery staple";
    const PASSWORD_B: &str = "another long unique passphrase";

    fn manager(tag: &str) -> (PathBuf, ProfileManager) {
        let data = temp_workspace(tag);
        let manager = ProfileManager::new(&data);
        (data, manager)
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
            // Use an NTFS junction when symlink creation requires elevation.
            // `symlink_metadata` reports a junction as a symlink, so this still
            // exercises the restore path rejection.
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

    fn remove_test_link(link: &Path) {
        if path_is_symlink(link) {
            let _ = fs::remove_dir(link);
            let _ = fs::remove_file(link);
        }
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
    fn audit_genesis_hash_tamper_detected_at_entry_one() {
        let (data, manager) = manager("vault-genesis");
        manager
            .create_profile("genesis", "Genesis Tester", PASSWORD_A)
            .expect("create profile");
        let vault = manager.unlock("genesis", PASSWORD_A).expect("unlock");
        assert!(vault.verify_audit().valid);
        let apath = audit_path(&data, "genesis");
        let text = fs::read_to_string(&apath).expect("read audit");
        let replaced = text.replacen(
            GENESIS_HASH,
            "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
            1,
        );
        assert_ne!(text, replaced);
        fs::write(&apath, replaced).expect("write tampered audit");
        let after = vault.verify_audit();
        assert!(!after.valid);
        assert_eq!(after.first_bad_seq, Some(1));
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
        let apath = audit_path(&data, "delaudit");
        assert!(apath.is_file());
        fs::remove_file(&apath).expect("delete audit file");
        let err = vault
            .append_audit("document.saved", "local", "Should fail")
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::PersistenceFailure);
        assert!(err.message.to_lowercase().contains("audit"));
        let _ = fs::remove_dir_all(&data);
    }
    #[test]
    fn keystore_tamper_and_schema_checks_are_rejected() {
        let (data, manager) = manager("vault-keystore");
        manager
            .create_profile("schema", "Schema Tester", PASSWORD_A)
            .expect("create profile");
        let kpath = keystore_path(&data, "schema");
        let original = fs::read_to_string(&kpath).expect("read keystore");
        let tampered = original.replacen("\"memoryKib\": 19456", "\"memoryKib\": 1", 1);
        fs::write(&kpath, tampered).expect("write tampered keystore");
        assert_eq!(
            manager.unlock("schema", PASSWORD_A).unwrap_err().code,
            ErrorCode::MalformedInput
        );
        fs::write(&kpath, "{ not json").expect("write corrupt keystore");
        assert_eq!(
            manager.unlock("schema", PASSWORD_A).unwrap_err().code,
            ErrorCode::MalformedInput
        );
        let _ = fs::remove_dir_all(&data);
    }
    #[test]
    fn unicode_and_null_profile_ids_rejected() {
        // Unicode chars (accented, emoji) must be rejected
        for id in &[
            "caf\u{00e9}",
            "user\u{1f600}",
            "\u{4e2d}\u{6587}",
            "user name",
            "user@domain",
            "",
        ] {
            assert_eq!(
                validate_profile_id(id).unwrap_err().code,
                ErrorCode::InvalidPath,
                "expected rejection for id: {:?}",
                id
            );
        }
        assert_eq!(
            validate_profile_id("user\0null").unwrap_err().code,
            ErrorCode::InvalidPath
        );
        assert!(validate_profile_id("valid-user-123").is_ok());
        // Plain ASCII "cafe" is a valid id
        assert!(validate_profile_id("cafe").is_ok());
    }
    #[test]
    fn audit_keyed_authentication_blocks_forgery_strip_and_anchor_swap() {
        let (data, manager) = manager("vault-keyed-audit");
        manager
            .create_profile("alice", "Alice Keyed", PASSWORD_A)
            .expect("create alice");
        manager
            .create_profile("bob", "Bob Keyed", PASSWORD_B)
            .expect("create bob");
        let alice = manager.unlock("alice", PASSWORD_A).expect("unlock alice");
        alice
            .append_audit("document.saved", "local", "First saved.")
            .expect("append 1");
        alice
            .append_audit("document.saved", "local", "Second saved.")
            .expect("append 2");
        assert!(alice.verify_audit().valid);
        let apath = audit_path(&data, "alice");
        let kpath = keystore_path(&data, "alice");
        let original_lines = read_lines(&apath);
        let last_index = original_lines.len() - 1;
        let mut stripped = original_lines.clone();
        let mut e: AuditEntry = serde_json::from_str(&stripped[last_index]).expect("parse");
        e.mac = None;
        stripped[last_index] = serde_json::to_string(&e).expect("serialize");
        write_lines(&apath, &stripped);
        let r = alice.verify_audit();
        assert!(!r.valid && r.detail.contains("unkeyed"), "{}", r.detail);
        let mut forged = original_lines.clone();
        let mut e2: AuditEntry = serde_json::from_str(&forged[last_index]).expect("parse");
        e2.detail = "Forged.".into();
        e2.hash = audit_entry_hash(&e2).expect("rehash");
        forged[last_index] = serde_json::to_string(&e2).expect("serialize");
        write_lines(&apath, &forged);
        let r2 = alice.verify_audit();
        assert!(
            !r2.valid && r2.detail.contains("authentication tag"),
            "{}",
            r2.detail
        );
        write_lines(&apath, &original_lines);
        assert!(alice.verify_audit().valid);
        set_keystore_anchor(&kpath, &"0".repeat(64));
        let r3 = alice.verify_audit();
        assert!(
            !r3.valid && r3.detail.contains("not authenticated"),
            "{}",
            r3.detail
        );
        let bob_chain = read_lines(&audit_path(&data, "bob"));
        let alice_chain = read_lines(&apath);
        write_lines(&apath, &bob_chain);
        write_lines(&audit_path(&data, "bob"), &alice_chain);
        assert!(!alice.verify_audit().valid);
        let _ = fs::remove_dir_all(&data);
    }
    #[test]
    fn audit_legacy_history_migrates_without_rewriting_entries() {
        let (data, manager) = manager("vault-legacy-audit");
        manager
            .create_profile("legacy", "Legacy Tester", PASSWORD_A)
            .expect("create profile");
        let apath = audit_path(&data, "legacy");
        let kpath = keystore_path(&data, "legacy");
        let legacy_lines = build_legacy_chain(&[
            ("profile.created", "Legacy creation entry."),
            ("profile.unlocked", "Legacy unlock entry."),
        ]);
        write_lines(&apath, &legacy_lines);
        strip_keystore_anchor(&kpath);
        assert!(legacy_lines
            .iter()
            .map(|l| serde_json::from_str::<AuditEntry>(l).expect("parse"))
            .all(|e| e.mac.is_none()));
        assert!(verify_audit_chain_structure(&apath).valid);
        let vault = manager.unlock("legacy", PASSWORD_A).expect("unlock legacy");
        let migrated = read_lines(&apath);
        assert!(migrated.len() > legacy_lines.len());
        assert_eq!(&migrated[..legacy_lines.len()], &legacy_lines[..]);
        let migrated_entries: Vec<AuditEntry> = migrated
            .iter()
            .map(|l| serde_json::from_str(l).expect("parse"))
            .collect();
        assert!(migrated_entries[legacy_lines.len()].mac.is_some());
        let kv: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&kpath).expect("read")).expect("parse");
        assert!(kv.get("auditMacAnchor").and_then(|v| v.as_str()).is_some());
        let verified = vault.verify_audit();
        assert!(
            verified.valid && verified.detail.contains("keyed"),
            "{}",
            verified.detail
        );
        let mut tampered = migrated.clone();
        let mut te: AuditEntry = serde_json::from_str(&tampered[0]).expect("parse first");
        te.detail = "Rewritten.".into();
        tampered[0] = serde_json::to_string(&te).expect("serialize");
        write_lines(&apath, &tampered);
        let after = vault.verify_audit();
        assert!(!after.valid);
        assert_eq!(after.first_bad_seq, Some(1));
        let _ = fs::remove_dir_all(&data);
    }
    // Test helpers used by the comprehensive tests below
    fn audit_path(data: &Path, profile_id: &str) -> PathBuf {
        data.join("profiles")
            .join(profile_id)
            .join("audit")
            .join("chain.jsonl")
    }
    fn keystore_path(data: &Path, profile_id: &str) -> PathBuf {
        data.join("profiles").join(profile_id).join("keystore.bin")
    }
    // -----------------------------------------------------------------------

    fn read_lines(path: &Path) -> Vec<String> {
        fs::read_to_string(path)
            .expect("read file")
            .lines()
            .map(|l| l.to_string())
            .filter(|l| !l.trim().is_empty())
            .collect()
    }

    fn write_lines(path: &Path, lines: &[String]) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create parent");
        }
        let body: String = lines.iter().map(|l| format!("{l}\n")).collect();
        fs::write(path, body).expect("write file");
    }

    fn strip_keystore_anchor(path: &Path) {
        let text = fs::read_to_string(path).expect("read keystore");
        let mut value: serde_json::Value = serde_json::from_str(&text).expect("parse keystore");
        if let Some(map) = value.as_object_mut() {
            map.remove("auditMacAnchor");
        }
        fs::write(
            path,
            serde_json::to_string_pretty(&value).expect("re-encode"),
        )
        .expect("write keystore");
    }

    fn set_keystore_anchor(path: &Path, anchor: &str) {
        let text = fs::read_to_string(path).expect("read keystore");
        let mut value: serde_json::Value = serde_json::from_str(&text).expect("parse keystore");
        if let Some(map) = value.as_object_mut() {
            map.insert(
                "auditMacAnchor".into(),
                serde_json::Value::String(anchor.to_string()),
            );
        }
        fs::write(
            path,
            serde_json::to_string_pretty(&value).expect("re-encode"),
        )
        .expect("write keystore");
    }

    fn parse_entries(lines: &[String]) -> Vec<AuditEntry> {
        lines
            .iter()
            .map(|l| serde_json::from_str::<AuditEntry>(l).expect("parse entry"))
            .collect()
    }

    fn build_legacy_chain(events: &[(&str, &str)]) -> Vec<String> {
        let mut lines = Vec::new();
        let mut prev = GENESIS_HASH.to_string();
        for (index, (event, detail)) in events.iter().enumerate() {
            let mut entry = AuditEntry {
                seq: (index + 1) as u64,
                timestamp_ms: now_ms(),
                event: (*event).to_string(),
                actor: "local".to_string(),
                detail: (*detail).to_string(),
                prev_hash: prev.clone(),
                hash: String::new(),
                mac: None,
            };
            entry.hash = audit_entry_hash(&entry).expect("hash entry");
            prev = entry.hash.clone();
            lines.push(serde_json::to_string(&entry).expect("serialize entry"));
        }
        lines
    }

    fn build_backup_zip(path: &Path, extra_names: &[&str]) {
        let file = File::create(path).expect("create zip file");
        let mut writer = zip::ZipWriter::new(file);
        writer.set_comment(BACKUP_ZIP_COMMENT);
        let opts = zip::write::SimpleFileOptions::default();
        let manifest = ProfileBackupManifest {
            format: "hi-profile-backup".into(),
            version: 1,
            profile_id: "limit".into(),
            created_at_ms: now_ms(),
        };
        writer
            .start_file::<_, ()>("manifest.json", opts)
            .expect("start manifest");
        writer
            .write_all(&serde_json::to_vec_pretty(&manifest).expect("manifest json"))
            .expect("write manifest");
        writer
            .start_file::<_, ()>("profile/profile.json", opts)
            .expect("start profile");
        writer
            .write_all(b"{\"schemaVersion\":1}")
            .expect("write profile");
        writer
            .start_file::<_, ()>("profile/keystore.bin", opts)
            .expect("start keystore");
        writer
            .write_all(b"{\"schemaVersion\":1}")
            .expect("write keystore");
        writer
            .start_file::<_, ()>("profile/audit/chain.jsonl", opts)
            .expect("start audit");
        writer.write_all(b"{}\n").expect("write audit");
        writer
            .start_file::<_, ()>("profile/files/a.blob", opts)
            .expect("start blob");
        writer.write_all(&vec![7u8; 4096]).expect("write blob");
        for name in extra_names {
            writer
                .start_file::<_, ()>(*name, opts)
                .expect("start extra entry");
            writer.write_all(b"payload").expect("write extra entry");
        }
        writer.finish().expect("finish zip");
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
        manager
            .create_backup("magic", &archive_text)
            .expect("create backup");
        {
            let file = File::open(&archive).expect("open archive");
            let parsed = zip::ZipArchive::new(file).expect("parse archive");
            assert_eq!(
                parsed.comment(),
                BACKUP_ZIP_COMMENT.as_bytes(),
                "backup must carry HI-PROFILE-BACKUP-V1 comment"
            );
        }
        let fake_zip = data.join("exports").join("fake.zip");
        {
            let file = File::create(&fake_zip).expect("create fake zip");
            let mut writer = zip::ZipWriter::new(file);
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
    fn backup_resource_limits_reject_before_extraction() {
        let (data, _) = manager("vault-limits-scratch");
        let manager = ProfileManager::new(&data);
        let archive = data.join("limits.hi.zip");
        build_backup_zip(&archive, &[]);
        let archive_text = archive.to_string_lossy().to_string();
        let archive_len = fs::metadata(&archive).expect("stat archive").len();

        let tiny_archive = RestoreLimits {
            archive_max: archive_len.saturating_sub(1),
            ..RestoreLimits::default()
        };
        assert_eq!(
            manager
                .restore_backup_with_limits(&archive_text, tiny_archive)
                .unwrap_err()
                .code,
            ErrorCode::MalformedInput
        );

        let tiny_entries = RestoreLimits {
            entries_max: 1,
            ..RestoreLimits::default()
        };
        let err = manager
            .restore_backup_with_limits(&archive_text, tiny_entries)
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::MalformedInput);
        assert!(err.message.contains("too many entries"), "{}", err.message);

        let tiny_manifest = RestoreLimits {
            manifest_max: 8,
            ..RestoreLimits::default()
        };
        let err = manager
            .restore_backup_with_limits(&archive_text, tiny_manifest)
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::MalformedInput);
        assert!(err.message.contains("manifest"), "{}", err.message);

        let tiny_entry = RestoreLimits {
            entry_max: 16,
            ..RestoreLimits::default()
        };
        let err = manager
            .restore_backup_with_limits(&archive_text, tiny_entry)
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::MalformedInput);
        assert!(
            err.message.contains("exceeds maximum allowed size"),
            "{}",
            err.message
        );

        let tiny_total = RestoreLimits {
            total_max: 64,
            ..RestoreLimits::default()
        };
        let err = manager
            .restore_backup_with_limits(&archive_text, tiny_total)
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::MalformedInput);
        assert!(
            err.message.contains("total decompressed size"),
            "{}",
            err.message
        );

        // Zip-bomb-shaped entry rejected by declared size cap before extraction.
        let bomb = data.join("bomb.hi.zip");
        {
            let file = File::create(&bomb).expect("create bomb zip");
            let mut writer = zip::ZipWriter::new(file);
            writer.set_comment(BACKUP_ZIP_COMMENT);
            let opts = zip::write::SimpleFileOptions::default();
            let manifest = ProfileBackupManifest {
                format: "hi-profile-backup".into(),
                version: 1,
                profile_id: "limit".into(),
                created_at_ms: now_ms(),
            };
            writer
                .start_file::<_, ()>("manifest.json", opts)
                .expect("start manifest");
            writer
                .write_all(&serde_json::to_vec_pretty(&manifest).expect("manifest json"))
                .expect("write manifest");
            writer
                .start_file::<_, ()>("profile/files/bomb.blob", opts)
                .expect("start bomb");
            writer
                .write_all(&vec![0u8; 4 * 1024 * 1024])
                .expect("write bomb payload");
            writer.finish().expect("finish bomb zip");
        }
        let bomb_limits = RestoreLimits {
            entry_max: 64 * 1024,
            total_max: 128 * 1024,
            ..RestoreLimits::default()
        };
        let err = manager
            .restore_backup_with_limits(&bomb.to_string_lossy(), bomb_limits)
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::MalformedInput);
        assert!(
            err.message.contains("exceeds maximum allowed size")
                || err.message.contains("total decompressed size"),
            "{}",
            err.message
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn backup_malformed_and_unsafe_archives_are_rejected() {
        let (data, manager) = manager("vault-malformed");

        // Truncated archive.
        let full = data.join("full.hi.zip");
        build_backup_zip(&full, &[]);
        let full_bytes = fs::read(&full).expect("read full zip");
        let truncated = data.join("truncated.hi.zip");
        fs::write(&truncated, &full_bytes[..full_bytes.len() / 2]).expect("write truncated zip");
        assert_eq!(
            manager
                .restore_backup(&truncated.to_string_lossy())
                .unwrap_err()
                .code,
            ErrorCode::MalformedInput
        );

        // Entry outside the profile/ prefix.
        let stray = data.join("stray.hi.zip");
        build_backup_zip(&stray, &["stray.bin"]);
        let err = manager
            .restore_backup(&stray.to_string_lossy())
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::MalformedInput);
        assert!(err.message.contains("unexpected entry"), "{}", err.message);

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

        let backup = manager
            .create_backup("backup", &archive_text)
            .expect("create backup");
        assert!(backup.files >= 3);
        assert!(backup.bytes > 0);
        let raw = fs::read(&archive).expect("read archive");
        let secret = b"original secret letter";
        assert!(!raw.windows(secret.len()).any(|window| window == secret));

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
        assert_eq!(audit.entries, 4);
        assert!(audit.detail.contains("keyed"), "{}", audit.detail);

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
        assert!(!journal_file(&data.join("profiles")).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn restore_failure_injection_rolls_back_without_losing_the_profile() {
        let (data, manager) = manager("vault-restore-failpoints");
        manager
            .create_profile("victim", "Victim Tester", PASSWORD_A)
            .expect("create profile");
        let archive = data.join("exports").join("victim.hi.zip");
        let archive_text = archive.to_string_lossy().to_string();
        {
            let vault = manager.unlock("victim", PASSWORD_A).expect("unlock");
            vault
                .write_file("docs/letter.txt", b"original secret letter")
                .expect("write letter");
        }
        manager
            .create_backup("victim", &archive_text)
            .expect("create backup");
        {
            let vault = manager.unlock("victim", PASSWORD_A).expect("unlock mutate");
            vault
                .write_file("docs/letter.txt", b"mutated letter")
                .expect("write mutated");
            vault
                .write_file("docs/extra.txt", b"extra file")
                .expect("write extra");
        }

        let profiles_dir = data.join("profiles");
        let safety_root = data.join("backups").join("restore-safety");
        for stage in [
            "after-staging",
            "before-safety",
            "after-safety",
            "before-replacement",
            "after-removal",
        ] {
            set_fail_points(&[stage]);
            let failed = manager
                .restore_backup(&archive_text)
                .expect_err("injected failure must surface");
            clear_fail_points();
            assert_eq!(
                failed.code,
                ErrorCode::BackendFailure,
                "{stage}: {failed:?}"
            );
            assert!(
                failed.message.contains(stage),
                "{stage}: unexpected message {}",
                failed.message
            );

            let vault = manager
                .unlock("victim", PASSWORD_A)
                .expect("unlock survivor");
            assert_eq!(
                vault.read_file("docs/letter.txt").expect("read survivor"),
                b"mutated letter",
                "{stage}: old content must survive rollback"
            );
            assert_eq!(
                vault
                    .read_file("docs/extra.txt")
                    .expect("read extra survivor"),
                b"extra file",
                "{stage}: old extra file must survive rollback"
            );
            let leftovers: Vec<String> = fs::read_dir(&profiles_dir)
                .expect("list profiles")
                .filter_map(|e| e.ok())
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|n| n.starts_with(".restore-"))
                .collect();
            assert!(
                leftovers.is_empty(),
                "{stage}: staging leftovers {leftovers:?}"
            );
            assert!(
                !journal_file(&profiles_dir).exists(),
                "{stage}: journal must be cleared after rollback"
            );
        }

        if safety_root.is_dir() {
            let entries: Vec<String> = fs::read_dir(&safety_root)
                .expect("list safety root")
                .filter_map(|e| e.ok())
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect();
            assert!(
                entries.is_empty(),
                "safety snapshot leftovers must be cleaned: {entries:?}"
            );
        }

        // Failure after the commit point stays committed.
        set_fail_points(&["after-rename"]);
        let committed = manager.restore_backup(&archive_text);
        clear_fail_points();
        match committed {
            Ok(result) => {
                assert_eq!(result.profile_id, "victim");
                let vault = manager
                    .unlock("victim", PASSWORD_A)
                    .expect("unlock committed");
                assert_eq!(
                    vault.read_file("docs/letter.txt").expect("read committed"),
                    b"original secret letter"
                );
                assert_eq!(
                    vault.read_file("docs/extra.txt").unwrap_err().code,
                    ErrorCode::NotFound
                );
            }
            Err(error) => panic!("post-commit failure must not undo the restore: {error:?}"),
        }
        assert!(!journal_file(&profiles_dir).exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn restore_crash_recovery_completes_commit_and_restores_safety() {
        let (data, manager) = manager("vault-restore-crash");
        manager
            .create_profile("crash", "Crash Tester", PASSWORD_A)
            .expect("create profile");
        {
            let vault = manager.unlock("crash", PASSWORD_A).expect("unlock");
            vault
                .write_file("docs/letter.txt", b"crash letter")
                .expect("write letter");
            vault
                .write_file("docs/extra.txt", b"crash extra")
                .expect("write extra");
        }
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("crash");
        let staging = profiles_dir.join(".restore-crash-0-0-0");
        let safety_root = data.join("backups").join("restore-safety");
        let safety = safety_root.join("crash-0");

        // Scenario A: crash after removal, staged replacement intact.
        fs::create_dir_all(&safety_root).expect("create safety root");
        copy_dir_all(&target, &staging).expect("stage crash copy");
        copy_dir_all(&target, &safety).expect("safety crash copy");
        fs::remove_dir_all(&target).expect("simulate post-removal crash");
        let journal_a = RestoreJournal {
            version: 1,
            profile_id: "crash".into(),
            phase: "replaced".into(),
            staging: staging.to_string_lossy().into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(safety.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal_a).expect("write crash journal");
        let recovered_a = manager.recover_pending().expect("recover commit");
        assert!(recovered_a >= 1, "recovery must report work");
        assert!(target.is_dir(), "recovery must reinstate the profile");
        assert!(!staging.exists(), "staging must be consumed");
        assert!(!journal_file(&profiles_dir).exists());
        {
            let vault = manager
                .unlock("crash", PASSWORD_A)
                .expect("unlock recovered");
            assert_eq!(
                vault.read_file("docs/letter.txt").expect("read recovered"),
                b"crash letter"
            );
        }

        // Scenario B: crash after removal with staging lost.
        copy_dir_all(&target, &safety).expect("refresh safety copy");
        fs::remove_dir_all(&target).expect("simulate crash again");
        let journal_b = RestoreJournal {
            version: 1,
            profile_id: "crash".into(),
            phase: "replaced".into(),
            staging: staging.to_string_lossy().into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(safety.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal_b).expect("write crash journal");
        let recovered_b = manager.recover_pending().expect("recover safety");
        assert!(recovered_b >= 1);
        assert!(
            target.is_dir(),
            "safety recovery must reinstate the profile"
        );
        assert!(!journal_file(&profiles_dir).exists());
        {
            let vault = manager
                .unlock("crash", PASSWORD_A)
                .expect("unlock safety recovery");
            assert_eq!(
                vault
                    .read_file("docs/letter.txt")
                    .expect("read safety recovered"),
                b"crash letter"
            );
        }

        // Scenario C: orphan staging directory without a journal is removed.
        let orphan = profiles_dir.join(".restore-orphan");
        fs::create_dir_all(&orphan).expect("create orphan");
        let recovered_c = manager.recover_pending().expect("recover orphan");
        assert!(recovered_c >= 1);
        assert!(!orphan.exists());

        // Scenario D: no journal present is a clean no-op.
        assert_eq!(manager.recover_pending().expect("clean recovery"), 0);
        let _ = fs::remove_dir_all(&data);
    }

    // ── Issue 1: journal is read before orphans are swept ─────────────────
    #[test]
    fn journal_staging_not_deleted_as_orphan() {
        // Build a minimal profile so we have a valid archive to restore.
        let (data, manager) = manager("vault-journal-ordering");
        manager
            .create_profile("jorder", "Journal Order", PASSWORD_A)
            .expect("create");
        {
            let v = manager.unlock("jorder", PASSWORD_A).expect("unlock");
            v.write_file("docs/original.txt", b"original content")
                .expect("write");
        }
        let _archive = manager
            .create_backup("jorder", &data.join("jorder.zip").to_string_lossy())
            .expect("backup");
        // Pretend a crash happened between staging completion and the commit:
        // the live target is gone, a journal owns a staging directory that
        // holds the replacement content, and an unrelated orphan also exists.
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("jorder");
        let staging = profiles_dir.join(".restore-jorder-ordered-1");
        copy_dir_all(&target, &staging).expect("copy to staging");
        // Write a marker that exists ONLY in staging, so we can prove the
        // committed profile came from journal-owned staging (branch 2), not
        // from the pre-existing target (branch 1).
        fs::create_dir_all(staging.join("docs")).expect("staging docs dir");
        fs::write(
            staging.join("docs").join("replacement-marker.txt"),
            b"staging-only marker",
        )
        .expect("write staging marker");
        // Remove the target so target.is_dir() == false and recovery MUST take
        // the "staging exists -> rename staging to target" branch.
        fs::remove_dir_all(&target).expect("remove target before recovery");
        assert!(!target.is_dir(), "target must be absent before recovery");
        let journal = RestoreJournal {
            version: 1,
            profile_id: "jorder".into(),
            phase: "staged".into(),
            staging: staging.to_string_lossy().into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: None,
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal).expect("write journal");
        // Add a second, unrelated orphan that should be swept.
        let orphan = profiles_dir.join(".restore-unrelated-orphan");
        fs::create_dir_all(&orphan).expect("create orphan");
        // Recovery must NOT delete the journal-owned staging directory.
        let recovered = manager.recover_pending().expect("recover");
        assert!(recovered >= 1, "orphan should have been swept");
        assert!(!orphan.exists(), "unrelated orphan must be removed");
        // The staging was consumed by the journal-driven commit.
        assert!(
            !staging.exists(),
            "journalled staging must be committed, not orphaned"
        );
        assert!(target.is_dir(), "profile must be present after recovery");
        // The marker proves branch 2 ran: the target was restored from
        // journal-owned staging, not left as the original target.
        assert!(
            target.join("docs").join("replacement-marker.txt").is_file(),
            "recovery must commit journal-owned staging content into the target"
        );
        assert!(
            !journal_file(&profiles_dir).exists(),
            "journal must be cleared"
        );
        let _ = fs::remove_dir_all(&data);
    }

    // ── Issue 2: hyphenated profile IDs survive rollback ──────────────────
    #[test]
    fn hyphenated_profile_id_survives_rollback() {
        let (data, manager) = manager("vault-hyphen-rollback");
        manager
            .create_profile("team-alpha", "Team Alpha", PASSWORD_A)
            .expect("create team-alpha");
        {
            let v = manager.unlock("team-alpha", PASSWORD_A).expect("unlock");
            v.write_file("docs/team-data.txt", b"team alpha original")
                .expect("write team data");
        }
        let archive_path = data.join("team-alpha.zip").to_string_lossy().into_owned();
        manager
            .create_backup("team-alpha", &archive_path)
            .expect("backup");

        // Inject a fail-point that fires after the safety snapshot but before
        // the rename, so rollback must reinstate from the safety snapshot.
        set_fail_points(&["after-removal"]);
        let result = manager.restore_backup(&archive_path);
        clear_fail_points();
        assert!(result.is_err(), "fail-point must abort the restore");

        // "team-alpha" profile must have survived rollback intact.
        let vault = manager
            .unlock("team-alpha", PASSWORD_A)
            .expect("team-alpha must still be unlockable after rollback");
        assert_eq!(
            vault
                .read_file("docs/team-data.txt")
                .expect("read team data"),
            b"team alpha original",
            "original content must survive rollback for hyphenated profile id"
        );
        let profiles_dir = data.join("profiles");
        let leftovers: Vec<String> = fs::read_dir(&profiles_dir)
            .expect("list profiles")
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|n| n.starts_with(".restore-"))
            .collect();
        assert!(leftovers.is_empty(), "no staging leftovers: {leftovers:?}");
        let _ = fs::remove_dir_all(&data);
    }

    // ── Issue 3: journal with invalid paths is rejected without touching data ──
    #[test]
    fn journal_path_validation_rejects_invalid_journals() {
        let (data, manager) = manager("vault-journal-paths");
        manager
            .create_profile("pathtest", "Path Test", PASSWORD_A)
            .expect("create");
        {
            let v = manager.unlock("pathtest", PASSWORD_A).expect("unlock");
            v.write_file("important.txt", b"must survive")
                .expect("write");
        }
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("pathtest");

        // Case A: target path does not equal profiles_root/profile_id.
        let bad_target = RestoreJournal {
            version: 1,
            profile_id: "pathtest".into(),
            phase: "staged".into(),
            staging: profiles_dir
                .join(".restore-pt-1")
                .to_string_lossy()
                .into_owned(),
            target: profiles_dir
                .join("other-profile")
                .to_string_lossy()
                .into_owned(),
            safety: None,
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &bad_target).expect("write journal");
        let err = manager.recover_pending().unwrap_err();
        assert!(
            err.message.contains("target path"),
            "wrong target must be rejected: {}",
            err.message
        );
        // Profile data must be intact.
        assert!(
            target.is_dir(),
            "profile must survive invalid journal rejection"
        );
        remove_journal(&profiles_dir).expect("clear journal");

        // Case B: staging is not a direct .restore- child of profiles_root.
        let bad_staging = RestoreJournal {
            version: 1,
            profile_id: "pathtest".into(),
            phase: "staged".into(),
            staging: data.join("somewhere-else").to_string_lossy().into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: None,
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &bad_staging).expect("write journal");
        let err = manager.recover_pending().unwrap_err();
        assert!(
            err.message.contains("staging path"),
            "invalid staging must be rejected: {}",
            err.message
        );
        assert!(
            target.is_dir(),
            "profile must survive invalid staging journal"
        );
        remove_journal(&profiles_dir).expect("clear journal");

        // Case C: safety path is outside the restore-safety directory.
        let bad_safety = RestoreJournal {
            version: 1,
            profile_id: "pathtest".into(),
            phase: "safety".into(),
            staging: profiles_dir
                .join(".restore-pathtest-2")
                .to_string_lossy()
                .into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(data.join("evil-safety").to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &bad_safety).expect("write journal");
        let err = manager.recover_pending().unwrap_err();
        assert!(
            err.message.contains("safety path"),
            "invalid safety must be rejected: {}",
            err.message
        );
        assert!(
            target.is_dir(),
            "profile must survive invalid safety journal"
        );
        remove_journal(&profiles_dir).expect("clear journal");

        // After all rejections the vault is still usable.
        let vault = manager
            .unlock("pathtest", PASSWORD_A)
            .expect("still unlockable");
        assert_eq!(
            vault.read_file("important.txt").expect("read"),
            b"must survive"
        );
        let _ = fs::remove_dir_all(&data);
    }

    // ── Issue 4: tail-anchor detects deletion of trailing keyed entries ───
    #[test]
    fn audit_tail_truncation_is_detected() {
        let (data, manager) = manager("vault-tail-truncation");
        manager
            .create_profile("tailtest", "Tail Test", PASSWORD_A)
            .expect("create");
        let vault = manager.unlock("tailtest", PASSWORD_A).expect("unlock");
        // Append several keyed entries so we have a chain tail to attack.
        vault
            .append_audit("doc.saved", "local", "Entry 1")
            .expect("append 1");
        vault
            .append_audit("doc.saved", "local", "Entry 2")
            .expect("append 2");
        vault
            .append_audit("doc.saved", "local", "Entry 3")
            .expect("append 3");
        assert!(vault.verify_audit().valid, "clean chain must verify");

        let apath = audit_path(&data, "tailtest");
        let lines = read_lines(&apath);
        assert!(lines.len() >= 4, "expect genesis + 3 keyed entries");

        // Truncate the last keyed entry from the chain (simulates an attacker
        // deleting trailing entries and reconstructing the hash chain).
        let truncated = lines[..lines.len() - 1].to_vec();
        write_lines(&apath, &truncated);

        // The anchor now encodes seq/hash of entry 3; truncated chain ends at
        // entry 2 — tail-anchor mismatch must be detected.
        let result = vault.verify_audit();
        assert!(!result.valid, "tail-truncated chain must fail verification");
        assert!(
            result.detail.contains("authenticated") || result.detail.contains("anchor"),
            "failure must mention authentication/anchor: {}",
            result.detail
        );
        let _ = fs::remove_dir_all(&data);
    }

    // ── Issue 2+4 combined: distinct old/new content survives rollback + audit ──
    #[test]
    fn hyphenated_profile_distinct_content_survives_rollback_and_audit() {
        let (data, manager) = manager("vault-hyphen-audit");
        manager
            .create_profile("team-beta", "Team Beta", PASSWORD_A)
            .expect("create");
        {
            let v = manager.unlock("team-beta", PASSWORD_A).expect("unlock");
            v.write_file("report.txt", b"original report")
                .expect("write");
            v.append_audit("doc.saved", "local", "saved report")
                .expect("audit");
        }
        let archive_path = data.join("team-beta.zip").to_string_lossy().into_owned();
        manager
            .create_backup("team-beta", &archive_path)
            .expect("backup");
        // Modify the profile after the backup so old ≠ new content.
        {
            let v = manager.unlock("team-beta", PASSWORD_A).expect("unlock");
            v.write_file("report.txt", b"new report")
                .expect("overwrite");
        }
        // Abort restore after safety snapshot; rollback must restore OLD content.
        set_fail_points(&["after-safety"]);
        let res = manager.restore_backup(&archive_path);
        clear_fail_points();
        assert!(res.is_err());
        let v = manager
            .unlock("team-beta", PASSWORD_A)
            .expect("still unlockable");
        assert_eq!(
            v.read_file("report.txt").expect("read"),
            b"new report",
            "post-backup modification must survive rollback"
        );
        // Audit chain must still be valid after rollback.
        assert!(v.verify_audit().valid, "audit must be valid after rollback");
        let _ = fs::remove_dir_all(&data);
    }

    // ── S5 audit-anchor hardening ───────────────────────────────────────────
    #[test]
    fn audit_tail_truncation_blocked_during_unlock() {
        let (data, manager) = manager("vault-audit-trunc-unlock");
        manager
            .create_profile("truncunlock", "Trunc Unlock", PASSWORD_A)
            .expect("create");
        {
            let v = manager.unlock("truncunlock", PASSWORD_A).expect("unlock");
            v.append_audit("test.one", "local", "first")
                .expect("append 1");
            v.append_audit("test.two", "local", "second")
                .expect("append 2");
        }
        // Truncate the last keyed entry from the chain.
        let apath = audit_path(&data, "truncunlock");
        let mut lines = read_lines(&apath);
        lines.pop().expect("has lines");
        write_lines(&apath, &lines);
        // Unlocking appends profile.unlocked; the tail-anchor mismatch must
        // abort the unlock rather than silently re-anchoring.
        let err = manager.unlock("truncunlock", PASSWORD_A).unwrap_err();
        assert_eq!(
            err.code,
            ErrorCode::PersistenceFailure,
            "unexpected: {err:?}"
        );
        assert!(
            err.message.to_lowercase().contains("audit"),
            "message: {}",
            err.message
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_tail_truncation_blocked_before_append() {
        let (data, manager) = manager("vault-audit-trunc-append");
        manager
            .create_profile("truncappend", "Trunc Append", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("truncappend", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append 1");
        v.append_audit("test.two", "local", "second")
            .expect("append 2");
        let apath = audit_path(&data, "truncappend");
        let mut lines = read_lines(&apath);
        lines.pop();
        write_lines(&apath, &lines);
        let err = v.append_audit("test.three", "local", "third").unwrap_err();
        assert_eq!(err.code, ErrorCode::PersistenceFailure);
        assert!(err.message.to_lowercase().contains("audit"));
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_corrupted_anchor_cannot_be_silently_repaired() {
        let (data, manager) = manager("vault-audit-corrupt-anchor");
        manager
            .create_profile("corruptanch", "Corrupt Anchor", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("corruptanch", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append");
        let kpath = keystore_path(&data, "corruptanch");
        let garbage = format!("{}{}", "c0ffee".repeat(10), "0000");
        set_keystore_anchor(&kpath, &garbage);
        let err = v.append_audit("test.two", "local", "second").unwrap_err();
        assert_eq!(err.code, ErrorCode::PersistenceFailure);
        // The anchor must NOT be silently rewritten.
        let text = fs::read_to_string(&kpath).expect("read keystore");
        assert!(
            text.contains(&garbage),
            "corrupted anchor must be preserved, not repaired"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_missing_anchor_with_keyed_entries_rejected() {
        let (data, manager) = manager("vault-audit-missing-anchor");
        manager
            .create_profile("missinganch", "Missing Anchor", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("missinganch", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append");
        let kpath = keystore_path(&data, "missinganch");
        strip_keystore_anchor(&kpath);
        // verify must fail: keyed entries exist but the anchor was removed.
        assert!(
            !v.verify_audit().valid,
            "missing anchor with keyed entries must fail verification"
        );
        let err = v.append_audit("test.two", "local", "second").unwrap_err();
        assert_eq!(err.code, ErrorCode::PersistenceFailure);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_complete_file_deletion_detected() {
        let (data, manager) = manager("vault-audit-file-deletion");
        manager
            .create_profile("auditdel", "Audit Delete", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("auditdel", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append");
        let apath = audit_path(&data, "auditdel");
        fs::remove_file(&apath).expect("delete chain");
        assert!(
            !v.verify_audit().valid,
            "deleting the chain must fail verification"
        );
        let err = v.append_audit("test.two", "local", "second").unwrap_err();
        assert_eq!(err.code, ErrorCode::PersistenceFailure);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_keystore_unreadable_fails_append() {
        let (data, manager) = manager("vault-audit-keystore-corrupt");
        manager
            .create_profile("kscorrupt", "KS Corrupt", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("kscorrupt", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append");
        let kpath = keystore_path(&data, "kscorrupt");
        fs::write(&kpath, b"{ not valid json").expect("corrupt keystore");
        // Keystore read/parse failure is a hard error, never a skipped check.
        assert!(
            !v.verify_audit().valid,
            "corrupt keystore must fail verification"
        );
        let err = v.append_audit("test.two", "local", "second").unwrap_err();
        assert!(
            matches!(
                err.code,
                ErrorCode::PersistenceFailure | ErrorCode::MalformedInput
            ),
            "unexpected: {err:?}"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_legacy_static_anchor_migrates_on_first_keyed_append() {
        let (data, manager) = manager("vault-audit-legacy-static");
        manager
            .create_profile("legacystatic", "Legacy Static", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("legacystatic", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append");
        // Rewrite the keystore anchor to the legacy static-domain value to
        // simulate a pre-upgrade profile. The legacy anchor binds only the
        // profile id, so it cannot detect tail truncation (documented D-12).
        let legacy = audit_anchor_hex_legacy("legacystatic", &v.audit_key);
        let kpath = keystore_path(&data, "legacystatic");
        set_keystore_anchor(&kpath, &legacy);
        // Verification accepts the legacy anchor (MACs still checked).
        assert!(v.verify_audit().valid, "legacy anchor must verify");
        // The next keyed append migrates the anchor to the tail-anchor format.
        v.append_audit("test.two", "local", "second")
            .expect("append after legacy");
        let text = fs::read_to_string(&kpath).expect("read keystore");
        assert!(
            !text.contains(&legacy),
            "legacy anchor must be replaced by a tail-anchor"
        );
        assert!(v.verify_audit().valid, "chain must verify after migration");
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_missing_chain_requires_or_authenticates_genesis_state() {
        let (data, manager) = manager("vault-audit-missing-genesis");
        manager
            .create_profile("missinggenesis", "Missing Genesis", PASSWORD_A)
            .expect("create");
        let v = manager
            .unlock("missinggenesis", PASSWORD_A)
            .expect("unlock");
        assert!(v.verify_audit().valid, "fresh profile chain must verify");
        let apath = audit_path(&data, "missinggenesis");
        let kpath = keystore_path(&data, "missinggenesis");

        // Deleting the chain while the tail anchor remains is detectable.
        fs::remove_file(&apath).expect("delete chain");
        assert!(!v.verify_audit().valid, "deleted chain must be rejected");

        // Removing the anchor as well must not turn the deletion into a valid
        // untracked profile; an existing keyed profile needs the genesis state.
        strip_keystore_anchor(&kpath);
        assert!(
            !v.verify_audit().valid,
            "missing chain with missing anchor must be rejected"
        );
        assert!(
            v.append_audit("profile.created", "forged", "bootstrap bypass")
                .is_err(),
            "public append must not recreate the deleted chain"
        );
        assert!(
            !apath.exists(),
            "rejected append must not recreate the chain"
        );

        // The explicit pre-first-entry bootstrap state is the one legitimate
        // missing-chain state for a newly created keyed profile.
        let genesis = audit_anchor_hex("missinggenesis", &v.audit_key, 0, "genesis");
        set_keystore_anchor(&kpath, &genesis);
        let verification = v.verify_audit();
        assert!(
            verification.valid,
            "genesis anchor must authenticate missing chain: {}",
            verification.detail
        );
        assert!(
            v.append_audit("test.after.genesis", "local", "still requires chain")
                .is_err(),
            "genesis verification does not authorize bootstrapping the chain"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_public_append_cannot_bootstrap_a_missing_chain() {
        let (data, manager) = manager("vault-audit-bootstrap-bypass");
        manager
            .create_profile("bootstrap", "Bootstrap", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("bootstrap", PASSWORD_A).expect("unlock");
        let apath = audit_path(&data, "bootstrap");
        fs::remove_file(&apath).expect("delete audit chain");
        assert!(!apath.exists());

        // A caller-controlled event name that happens to be profile.created
        // must not be treated as authorization to recreate the deleted chain.
        let error = v
            .append_audit("profile.created", "forged", "bootstrap bypass")
            .expect_err("public append must not bootstrap a deleted chain");
        assert!(
            error.message.contains("missing"),
            "expected missing-chain rejection, got: {}",
            error.message
        );
        assert!(
            !apath.exists(),
            "rejected append must not recreate the audit chain"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_legacy_static_anchor_does_not_authorize_missing_or_empty_chain() {
        let (data, manager) = manager("vault-audit-legacy-missing");
        manager
            .create_profile("legacymissing", "Legacy Missing", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("legacymissing", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append");
        let legacy = audit_anchor_hex_legacy("legacymissing", &v.audit_key);
        let kpath = keystore_path(&data, "legacymissing");
        set_keystore_anchor(&kpath, &legacy);

        // A deleted chain must not be authenticated by a legacy static anchor.
        let apath = audit_path(&data, "legacymissing");
        let original_chain = fs::read_to_string(&apath).expect("read original chain");
        fs::remove_file(&apath).expect("delete chain");
        let missing = v.verify_audit();
        assert!(
            !missing.valid,
            "missing chain with a legacy anchor must be rejected"
        );
        assert!(
            v.append_audit("test.two", "local", "second").is_err(),
            "append must not accept a deleted legacy chain"
        );
        assert!(!apath.exists());

        // An empty chain likewise has no legacy history to migrate.
        fs::write(&apath, "").expect("write empty chain");
        let empty = v.verify_audit();
        assert!(
            !empty.valid,
            "empty chain with a legacy anchor must be rejected"
        );

        // Legitimate legacy history still migrates on the next keyed append.
        fs::write(&apath, &original_chain).expect("restore legacy chain");
        set_keystore_anchor(&kpath, &legacy);
        assert!(v.verify_audit().valid, "non-empty legacy chain must verify");
        v.append_audit("test.two", "local", "migrated")
            .expect("legacy migration append");
        assert!(v.verify_audit().valid, "migrated chain must verify");
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_interrupted_append_rolls_forward() {
        let (data, manager) = manager("vault-audit-interrupted-forward");
        manager
            .create_profile("interrupted", "Interrupted", PASSWORD_A)
            .expect("create");
        let v = manager.unlock("interrupted", PASSWORD_A).expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append 1");
        v.append_audit("test.two", "local", "second")
            .expect("append 2");
        // Simulate a crash after entry 2 landed but before the anchor commit:
        // anchor points at entry 1, pending points at entry 2.
        let apath = audit_path(&data, "interrupted");
        let lines = read_lines(&apath);
        let entries = parse_entries(&lines);
        let keyed: Vec<&AuditEntry> = entries.iter().filter(|e| e.mac.is_some()).collect();
        let prev = keyed[keyed.len() - 2];
        let last = keyed[keyed.len() - 1];
        let anchor1 = audit_anchor_hex("interrupted", &v.audit_key, prev.seq, &prev.hash);
        let anchor2 = audit_anchor_hex("interrupted", &v.audit_key, last.seq, &last.hash);
        let kpath = keystore_path(&data, "interrupted");
        {
            let text = fs::read_to_string(&kpath).expect("read ks");
            let mut val: serde_json::Value = serde_json::from_str(&text).expect("parse");
            let map = val.as_object_mut().expect("obj");
            map.insert("auditMacAnchor".into(), serde_json::Value::String(anchor1));
            map.insert(
                "pendingAuditAnchor".into(),
                serde_json::Value::String(anchor2),
            );
            fs::write(&kpath, serde_json::to_string_pretty(&val).expect("enc")).expect("write");
        }
        // Next append reconciles: rolls the anchor forward to entry 2, then
        // appends entry 3.
        v.append_audit("test.three", "local", "third")
            .expect("append after interrupted");
        let text = fs::read_to_string(&kpath).expect("read ks");
        assert!(
            !text.contains("pendingAuditAnchor"),
            "pending marker must be cleared"
        );
        assert!(
            v.verify_audit().valid,
            "chain must verify after roll-forward"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn audit_interrupted_append_rolls_back_when_entry_missing() {
        let (data, manager) = manager("vault-audit-interrupted-back");
        manager
            .create_profile("interruptedback", "Interrupted Back", PASSWORD_A)
            .expect("create");
        let v = manager
            .unlock("interruptedback", PASSWORD_A)
            .expect("unlock");
        v.append_audit("test.one", "local", "first")
            .expect("append 1");
        // Simulate a crash after the pending marker was written but before the
        // entry landed: pending points at a non-existent entry.
        let kpath = keystore_path(&data, "interruptedback");
        {
            let text = fs::read_to_string(&kpath).expect("read ks");
            let mut val: serde_json::Value = serde_json::from_str(&text).expect("parse");
            let map = val.as_object_mut().expect("obj");
            map.insert(
                "pendingAuditAnchor".into(),
                serde_json::Value::String("deadbeef".repeat(8)),
            );
            fs::write(&kpath, serde_json::to_string_pretty(&val).expect("enc")).expect("write");
        }
        v.append_audit("test.two", "local", "second")
            .expect("append after rollback");
        let text = fs::read_to_string(&kpath).expect("read ks");
        assert!(
            !text.contains("pendingAuditAnchor"),
            "pending marker must be cleared"
        );
        assert!(v.verify_audit().valid, "chain must verify after roll-back");
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn restore_safety_path_traversal_rejected() {
        let (data, manager) = manager("vault-safety-traversal");
        manager
            .create_profile("safetest", "Safety Test", PASSWORD_A)
            .expect("create");
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("safetest");
        let safety_root = data.join("backups").join("restore-safety");
        fs::create_dir_all(&safety_root).expect("safety root");

        // Case A: safety path contains `..`.
        let dotdot = safety_root.join("..").join("escape");
        let j = RestoreJournal {
            version: 1,
            profile_id: "safetest".into(),
            phase: "safety".into(),
            staging: profiles_dir
                .join(".restore-safetest-1")
                .to_string_lossy()
                .into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(dotdot.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &j).expect("write");
        let err = manager.recover_pending().unwrap_err();
        assert!(
            err.message.contains("safety path"),
            "dotdot rejected: {}",
            err.message
        );
        remove_journal(&profiles_dir).expect("clear");

        // Case B: safety under restore-safety but not a direct child (too deep).
        let deep = safety_root.join("subdir").join("safetest-1");
        fs::create_dir_all(deep.parent().unwrap()).expect("subdir");
        let j = RestoreJournal {
            version: 1,
            profile_id: "safetest".into(),
            phase: "safety".into(),
            staging: profiles_dir
                .join(".restore-safetest-2")
                .to_string_lossy()
                .into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(deep.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &j).expect("write");
        let err = manager.recover_pending().unwrap_err();
        assert!(
            err.message.contains("safety path"),
            "too-deep rejected: {}",
            err.message
        );
        remove_journal(&profiles_dir).expect("clear");

        // Case C: direct child but wrong profile prefix.
        let wrong_prefix = safety_root.join("other-123");
        fs::create_dir_all(&wrong_prefix).expect("wrong prefix dir");
        let j = RestoreJournal {
            version: 1,
            profile_id: "safetest".into(),
            phase: "safety".into(),
            staging: profiles_dir
                .join(".restore-safetest-3")
                .to_string_lossy()
                .into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(wrong_prefix.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &j).expect("write");
        let err = manager.recover_pending().unwrap_err();
        assert!(
            err.message.contains("safety path"),
            "wrong prefix rejected: {}",
            err.message
        );
        remove_journal(&profiles_dir).expect("clear");

        // Profile still intact and unlockable.
        assert!(target.is_dir());
        let _ = manager
            .unlock("safetest", PASSWORD_A)
            .expect("still unlockable");
        let _ = fs::remove_dir_all(&data);
    }

    fn create_profile_with_simulated_crash(
        manager: &ProfileManager,
        profile_id: &str,
        point: ProfileCreationCrashPoint,
    ) {
        set_profile_creation_crash(point);
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            manager.create_profile(profile_id, "Crash Tester", PASSWORD_A)
        }));
        clear_profile_creation_crash();
        assert!(
            result.is_err(),
            "creation should be interrupted at {point:?}"
        );
    }

    fn creation_intent_path(data: &Path, profile_id: &str) -> PathBuf {
        data.join("profiles")
            .join(profile_id)
            .join(PROFILE_CREATION_INTENT_FILE)
    }

    #[test]
    fn profile_creation_finalizes_the_creation_intent_after_the_first_audit_entry() {
        let (data, manager) = manager("vault-creation-normal");
        manager
            .create_profile("normal", "Normal Creation", PASSWORD_A)
            .expect("create");
        let intent = creation_intent_path(&data, "normal");
        assert!(!intent.exists(), "intent must be finalized after commit");
        let entries = parse_entries(&read_lines(&audit_path(&data, "normal")));
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].seq, 1);
        assert_eq!(entries[0].event, "profile.created");

        let vault = manager.unlock("normal", PASSWORD_A).expect("unlock");
        assert!(vault.verify_audit().valid);
        assert_eq!(
            parse_entries(&read_lines(&audit_path(&data, "normal"))).len(),
            2
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn profile_creation_recovers_from_each_pre_audit_interruption() {
        for (index, point) in [
            ProfileCreationCrashPoint::AfterMetadata,
            ProfileCreationCrashPoint::AfterKeystore,
            ProfileCreationCrashPoint::BeforeFirstAudit,
        ]
        .into_iter()
        .enumerate()
        {
            let (data, manager) = manager(&format!("vault-creation-recover-{index}"));
            let profile_id = format!("recover{index}");
            create_profile_with_simulated_crash(&manager, &profile_id, point);

            let dir = data.join("profiles").join(&profile_id);
            assert!(
                dir.join("profile.json").is_file(),
                "metadata should exist after {point:?}"
            );
            if point == ProfileCreationCrashPoint::AfterMetadata {
                assert!(
                    !dir.join("keystore.bin").exists(),
                    "keystore should not exist at this interruption point"
                );
            } else {
                assert!(dir.join("keystore.bin").is_file());
            }
            assert!(
                !audit_path(&data, &profile_id).exists(),
                "the first audit entry must not exist after {point:?}"
            );
            assert!(creation_intent_path(&data, &profile_id).is_file());

            let recovered = manager
                .recover_interrupted_profile_creation(&profile_id, PASSWORD_A)
                .expect("recover");
            assert!(recovered, "recovery should report completion");
            assert!(!creation_intent_path(&data, &profile_id).exists());
            let first = parse_entries(&read_lines(&audit_path(&data, &profile_id)));
            assert_eq!(first.len(), 1);
            assert_eq!(first[0].event, "profile.created");

            // A second recovery after the intent is gone must not append a
            // duplicate creation entry.
            let recovered_again = manager
                .recover_interrupted_profile_creation(&profile_id, PASSWORD_A)
                .expect("second recovery");
            assert!(!recovered_again);
            assert_eq!(
                parse_entries(&read_lines(&audit_path(&data, &profile_id))).len(),
                1
            );

            let vault = manager
                .unlock(&profile_id, PASSWORD_A)
                .expect("unlock after recovery");
            assert!(vault.verify_audit().valid);
            vault
                .append_audit("test.after.recovery", "local", "audit still appends")
                .expect("append after recovery");
            assert!(vault.verify_audit().valid);
            assert_eq!(
                parse_entries(&read_lines(&audit_path(&data, &profile_id))).len(),
                3
            );
            let _ = fs::remove_dir_all(&data);
        }
    }

    #[test]
    fn profile_creation_recovery_finalizes_after_the_initial_audit_commit() {
        let (data, manager) = manager("vault-creation-after-audit");
        create_profile_with_simulated_crash(
            &manager,
            "afteraudit",
            ProfileCreationCrashPoint::AfterInitialAudit,
        );
        assert!(
            creation_intent_path(&data, "afteraudit").is_file(),
            "the intent must still exist after the injected crash"
        );
        let chain = audit_path(&data, "afteraudit");
        assert_eq!(parse_entries(&read_lines(&chain)).len(), 1);

        let recovered = manager
            .recover_interrupted_profile_creation("afteraudit", PASSWORD_A)
            .expect("reconcile committed creation");
        assert!(recovered);
        assert!(!creation_intent_path(&data, "afteraudit").exists());
        assert_eq!(
            parse_entries(&read_lines(&chain)).len(),
            1,
            "recovery must not duplicate the committed creation entry"
        );

        assert!(!manager
            .recover_interrupted_profile_creation("afteraudit", PASSWORD_A)
            .expect("idempotent recovery"));
        assert_eq!(parse_entries(&read_lines(&chain)).len(), 1);
        let vault = manager.unlock("afteraudit", PASSWORD_A).expect("unlock");
        assert!(vault.verify_audit().valid);
        assert_eq!(parse_entries(&read_lines(&chain)).len(), 2);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn profile_creation_recovery_does_not_bootstrap_a_deleted_established_chain() {
        let (data, manager) = manager("vault-creation-deleted-established");
        create_profile_with_simulated_crash(
            &manager,
            "established",
            ProfileCreationCrashPoint::AfterInitialAudit,
        );
        let audit_path = audit_path(&data, "established");
        assert!(audit_path.is_file());
        assert!(creation_intent_path(&data, "established").is_file());
        fs::remove_file(&audit_path).expect("delete established audit chain");

        let error = manager
            .recover_interrupted_profile_creation("established", PASSWORD_A)
            .expect_err("deleted chain must not be treated as interrupted creation");
        assert!(
            error.message.contains("invalid audit chain")
                || error.message.contains("possible tampering"),
            "unexpected error: {}",
            error.message
        );
        assert!(
            !audit_path.exists(),
            "rejected recovery must not recreate the deleted chain"
        );
        assert!(
            manager.unlock("established", PASSWORD_A).is_err(),
            "unlock must also refuse to bootstrap a deleted established chain"
        );
        assert!(!audit_path.exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn profile_creation_recovery_rejects_an_existing_tampered_audit_chain() {
        let (data, manager) = manager("vault-creation-tampered-established");
        create_profile_with_simulated_crash(
            &manager,
            "tamperedchain",
            ProfileCreationCrashPoint::AfterInitialAudit,
        );
        let chain = audit_path(&data, "tamperedchain");
        let intent = creation_intent_path(&data, "tamperedchain");
        assert!(chain.is_file());
        assert!(intent.is_file());
        let original = fs::read_to_string(&chain).expect("read audit chain");
        let tampered = original.replacen("profile.created", "profile.created!", 1);
        assert_ne!(original, tampered, "test must alter the audit entry");
        fs::write(&chain, &tampered).expect("tamper audit chain");

        let error = manager
            .recover_interrupted_profile_creation("tamperedchain", PASSWORD_A)
            .expect_err("tampered chain must not be overwritten by recovery");
        assert!(
            error.message.contains("invalid audit chain"),
            "unexpected error: {}",
            error.message
        );
        assert_eq!(
            fs::read_to_string(&chain).expect("read audit chain after rejection"),
            tampered,
            "recovery must not rewrite or truncate the tampered chain"
        );
        assert!(
            intent.is_file(),
            "a rejected recovery must leave the authenticated intent intact"
        );
        assert!(
            manager.unlock("tamperedchain", PASSWORD_A).is_err(),
            "unlock must also refuse the tampered chain"
        );
        assert_eq!(
            fs::read_to_string(&chain).expect("read audit chain after unlock rejection"),
            tampered
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn profile_creation_recovery_rejects_tampered_and_malformed_intents() {
        let malformed_cases = ["tampered", "malformed", "inconsistent", "wrongid"];
        for profile_id in malformed_cases {
            let (data, manager) = manager(&format!("vault-creation-bad-{profile_id}"));
            create_profile_with_simulated_crash(
                &manager,
                profile_id,
                ProfileCreationCrashPoint::AfterKeystore,
            );
            let intent_path = creation_intent_path(&data, profile_id);
            let text = fs::read_to_string(&intent_path).expect("read intent");
            let mut intent: serde_json::Value = serde_json::from_str(&text).expect("parse intent");
            match profile_id {
                "tampered" => {
                    intent["mac"] = serde_json::Value::String(
                        "0000000000000000000000000000000000000000000000000000000000000000".into(),
                    );
                    fs::write(
                        &intent_path,
                        serde_json::to_string_pretty(&intent).expect("re-encode"),
                    )
                    .expect("write tampered intent");
                }
                "malformed" => {
                    fs::write(&intent_path, b"{ this is not json").expect("write malformed intent");
                }
                "inconsistent" => {
                    intent["metadata"]["displayName"] =
                        serde_json::Value::String("Tampered Name".into());
                    fs::write(
                        &intent_path,
                        serde_json::to_string_pretty(&intent).expect("re-encode"),
                    )
                    .expect("write inconsistent intent");
                }
                "wrongid" => {
                    intent["profileId"] = serde_json::Value::String("someone-else".into());
                    fs::write(
                        &intent_path,
                        serde_json::to_string_pretty(&intent).expect("re-encode"),
                    )
                    .expect("write wrong-id intent");
                }
                _ => unreachable!(),
            }
            let error = manager
                .recover_interrupted_profile_creation(profile_id, PASSWORD_A)
                .expect_err("invalid intent must not authorize recovery");
            assert!(
                error.message.contains("intent")
                    || error.message.contains("authentication")
                    || error.message.contains("inconsistent"),
                "unexpected error for {profile_id}: {}",
                error.message
            );
            assert!(
                !audit_path(&data, profile_id).exists(),
                "invalid intent must not create an audit chain"
            );
            let _ = fs::remove_dir_all(&data);
        }
    }

    #[test]
    fn public_append_with_forged_creation_event_cannot_bootstrap_a_missing_chain() {
        let (data, manager) = manager("vault-creation-public-bootstrap");
        manager
            .create_profile("forged", "Forged", PASSWORD_A)
            .expect("create");
        let vault = manager.unlock("forged", PASSWORD_A).expect("unlock");
        let chain = audit_path(&data, "forged");
        fs::remove_file(&chain).expect("delete chain");
        let error = vault
            .append_audit("profile.created", "attacker", "forged bootstrap")
            .expect_err("public auth must not bootstrap");
        assert!(
            error.message.contains("missing") || error.message.contains("tampering"),
            "unexpected error: {}",
            error.message
        );
        assert!(!chain.exists());
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn restore_rejects_symlinked_restore_safety_root() {
        let (data, manager) = manager("vault-safety-root-symlink");
        manager
            .create_profile("safetest", "Safety Root Test", PASSWORD_A)
            .expect("create");
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("safetest");
        let backups = data.join("backups");
        fs::create_dir_all(&backups).expect("backups root");
        let outside = data.join("outside-safety");
        fs::create_dir_all(outside.join("safetest-1")).expect("outside safety");
        let safety_root = backups.join("restore-safety");
        if !try_create_dir_link(&outside, &safety_root) {
            let _ = fs::remove_dir_all(&data);
            return;
        }
        assert!(
            fs::symlink_metadata(&safety_root)
                .expect("inspect test link")
                .file_type()
                .is_symlink(),
            "the test link must be reported as a symlink"
        );
        let journal = RestoreJournal {
            version: 1,
            profile_id: "safetest".into(),
            phase: "safety".into(),
            staging: profiles_dir
                .join(".restore-safetest-1")
                .to_string_lossy()
                .into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(
                safety_root
                    .join("safetest-1")
                    .to_string_lossy()
                    .into_owned(),
            ),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal).expect("write crafted journal");
        let error = manager
            .recover_pending()
            .expect_err("symlinked restore-safety root must be rejected");
        assert!(
            error.message.contains("restore-safety folder"),
            "expected safety-root rejection, got: {}",
            error.message
        );
        remove_test_link(&safety_root);
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn profile_restore_recovers_partial_rollback_from_safety() {
        let (data, manager) = manager("vault-partial-rollback");
        manager
            .create_profile("rollback", "Rollback Test", PASSWORD_A)
            .expect("create");
        {
            let vault = manager.unlock("rollback", PASSWORD_A).expect("unlock");
            vault
                .write_file("docs/proof.txt", b"old content")
                .expect("seed old content");
        }
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("rollback");
        let safety_root = data.join("backups").join("restore-safety");
        fs::create_dir_all(&safety_root).expect("safety root");
        let safety = safety_root.join("rollback-0");
        copy_dir_all(&target, &safety).expect("safety copy");
        let staging = profiles_dir.join(".restore-rollback-0");
        copy_dir_all(&target, &staging).expect("staged copy");
        fs::write(staging.join("staged-marker.txt"), b"must not commit").expect("staged marker");

        // Simulate a rollback copy that failed after deleting the old profile
        // and creating a partial target.
        fs::remove_dir_all(&target).expect("remove original target");
        fs::create_dir_all(&target).expect("partial target");
        fs::write(target.join("partial.txt"), b"partial").expect("partial marker");

        let journal = RestoreJournal {
            version: 1,
            profile_id: "rollback".into(),
            phase: "rolling-back".into(),
            staging: staging.to_string_lossy().into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(safety.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal).expect("write rollback journal");
        let recovered = manager.recover_pending().expect("recover partial rollback");
        assert!(recovered >= 1);
        assert!(!target.join("partial.txt").exists());
        assert!(!target.join("staged-marker.txt").exists());
        assert!(!safety.exists());
        assert!(!staging.exists());
        assert!(!journal_file(&profiles_dir).exists());
        let vault = manager
            .unlock("rollback", PASSWORD_A)
            .expect("restored profile must unlock");
        assert_eq!(
            vault
                .read_file("docs/proof.txt")
                .expect("read restored file"),
            b"old content"
        );
        let _ = fs::remove_dir_all(&data);
    }

    #[test]
    fn profile_restore_rolling_back_does_not_roll_forward_an_absent_target() {
        let (data, manager) = manager("vault-absent-rollback-target");
        manager
            .create_profile("rollback", "Rollback Test", PASSWORD_A)
            .expect("create");
        {
            let vault = manager.unlock("rollback", PASSWORD_A).expect("unlock");
            vault
                .write_file("docs/proof.txt", b"old content")
                .expect("seed old content");
        }
        let profiles_dir = data.join("profiles");
        let target = profiles_dir.join("rollback");
        let safety_root = data.join("backups").join("restore-safety");
        fs::create_dir_all(&safety_root).expect("safety root");
        let safety = safety_root.join("rollback-0");
        copy_dir_all(&target, &safety).expect("safety copy");
        let staging = profiles_dir.join(".restore-rollback-0");
        copy_dir_all(&target, &staging).expect("staged copy");
        fs::write(staging.join("staged-marker.txt"), b"must not commit").expect("staged marker");
        fs::remove_dir_all(&target).expect("remove original target");

        let journal = RestoreJournal {
            version: 1,
            profile_id: "rollback".into(),
            phase: "rolling-back".into(),
            staging: staging.to_string_lossy().into_owned(),
            target: target.to_string_lossy().into_owned(),
            safety: Some(safety.to_string_lossy().into_owned()),
            timestamp_ms: now_ms(),
        };
        write_journal(&profiles_dir, &journal).expect("write rollback journal");
        manager.recover_pending().expect("recover absent target");
        assert!(target.is_dir(), "rollback must restore the old profile");
        assert!(
            !target.join("staged-marker.txt").exists(),
            "failed restore staging must not be rolled forward"
        );
        let vault = manager
            .unlock("rollback", PASSWORD_A)
            .expect("restored profile must unlock");
        assert_eq!(
            vault
                .read_file("docs/proof.txt")
                .expect("read restored file"),
            b"old content"
        );
        let _ = fs::remove_dir_all(&data);
    }
}
