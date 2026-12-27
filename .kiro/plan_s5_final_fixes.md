# S5 Final Fixes — Implementation Plan

Branch: `kiro/s5-integration-review`  
Starting commit: `856dd45`  
All Rust changes in one file: `app/src-tauri/src/vault.rs`

---

## Three code fixes + one documentation fix

### Fix order (safest first, most risky last)

1. **Fix 3** — rewrite the journal recovery test (test-only, zero production risk)
2. **Fix 2** — harden `path_is_under` / add direct-child check for safety paths
3. **Fix 1** — check stored tail-anchor BEFORE appending in `append_audit_inner`
4. **Fix 4** — rename duplicate D-6 → D-12 in docs; update HANDOFF.md

---

## Fix 3: Rewrite `journal_staging_not_deleted_as_orphan`

**File:** `app/src-tauri/src/vault.rs`, lines 3698–3747  
**Problem:** target.is_dir() == true when recover_pending() is called, so branch 1 fires (target exists → delete staging, clear journal) instead of branch 2 (staging exists → rename staging→target). The test never exercises the orphan-protection property it claims to test.

**Change:** Replace the full function body with a version that:
1. Creates the profile and writes `docs/original.txt`
2. Copies the profile into staging
3. Writes a distinct `docs/replacement-marker.txt` inside staging ONLY (not in original)
4. Removes target (`fs::remove_dir_all(&target)`) so target.is_dir() == false
5. Writes the journal
6. Adds an unrelated orphan
7. Calls recover_pending()
8. Asserts: orphan deleted, staging committed (not deleted), target exists, journal cleared
9. Asserts `target/docs/replacement-marker.txt` exists — proves branch 2 ran (staging was committed, not original target)

**Key detail:** `docs/` already exists in staging because we copied from the profile that wrote `docs/original.txt`. Writing `staging.join("docs").join("replacement-marker.txt")` will not fail.

---

## Fix 2: Harden safety path validation

**File:** `app/src-tauri/src/vault.rs`, lines 2252–2254 and line ~2358

### Part A — Replace `path_is_under`

```rust
// OLD (line 2252–2254):
fn path_is_under(child: &Path, parent: &Path) -> bool {
    child.starts_with(parent)
}

// NEW: reject any `..` component; keep starts_with
fn path_is_under(child: &Path, parent: &Path) -> bool {
    use std::path::Component;
    if child.components().any(|c| c == Component::ParentDir) {
        return false;
    }
    child.starts_with(parent)
}

// NEW: also add a direct-child check (depth exactly 1, no ..)
fn path_is_direct_child(child: &Path, parent: &Path) -> bool {
    use std::path::Component;
    if child.components().any(|c| c == Component::ParentDir) {
        return false;
    }
    child.parent() == Some(parent)
}
```

### Part B — Change call site in `recover_interrupted_restores`

Change the safety-path check (around line 2358) from `path_is_under` to `path_is_direct_child`.

```rust
// OLD:
if !path_is_under(&safety_path, &safety_root) {
    return Err(HiError::persistence_failure(
        "profile.restore",
        "Journal safety path is outside the approved restore-safety directory; manual review required.",
    ));
}

// NEW:
if !path_is_direct_child(&safety_path, &safety_root) {
    return Err(HiError::persistence_failure(
        "profile.restore",
        "Journal safety path is not a direct child of the restore-safety directory; manual review required.",
    ));
}
```

### Part C — Add regression test `restore_safety_path_traversal_rejected`

New test with three cases:
- **Case A:** safety path contains `..` → rejected (error contains "safety path")
- **Case B:** safety is under restore-safety but not a direct child (too deep, e.g. `restore-safety/subdir/name`) → rejected
- **Case C:** valid direct child → passes path validation (may error for other reasons, but NOT "safety path")

**Note:** Existing test `journal_path_validation_rejects_invalid_journals` Case C passes `data.join("evil-safety")` which is not under `restore-safety` at all; `path_is_direct_child` still rejects it. The error message changes from "outside the approved" to "not a direct child" — confirm the existing test asserts `err.message.contains("safety path")` which still matches.

**Note on `remove_journal`:** This function is in the outer module (line 2243), not in `mod tests`. It's accessible from tests since they're in the same file.

---

## Fix 1: Check stored tail-anchor before appending

**File:** `app/src-tauri/src/vault.rs`

### Part A — Add legacy anchor domain constant (after line 97)

```rust
/// Previous anchor domain used before tail-encoding was added.
/// An anchor stored with this domain used only profile_id; it did not encode
/// the last-keyed-entry identity. Silently migrated on the first keyed append.
const AUDIT_ANCHOR_DOMAIN_V1_LEGACY: &[u8] = b"hi.audit.anchor.v1|";
```

### Part B — Add `audit_anchor_hex_legacy` helper (after `audit_anchor_hex` around line 650)

```rust
/// Compute the old-domain anchor value (hi.audit.anchor.v1|).
/// Used only to detect legacy anchors during migration; never written.
fn audit_anchor_hex_legacy(profile_id: &str, audit_key: &[u8; KEY_LEN]) -> String {
    let mut message = AUDIT_ANCHOR_DOMAIN_V1_LEGACY.to_vec();
    message.extend_from_slice(profile_id.as_bytes());
    hex_encode(&hmac_sha256(audit_key, &message))
}
```

### Part C — Replace the verification block in `append_audit_inner` (lines ~922–944)

Replace from the comment "// Verify the existing chain before writing the anchor or appending." through the closing `}` of the `if !verification.valid` block with:

```rust
// Resolve the stored tail-anchor to pass to the verifier.
// When audit_key is Some and an anchor is stored in the keystore:
//   - if it matches the old domain (hi.audit.anchor.v1|): skip tail check
//     (MAC tags still verified); new-domain anchor written after append.
//   - otherwise: enforce tail check to detect truncation.
// A mismatch here is a hard error — never silently re-anchor.
let verification_anchor: Option<String> = if let Some(key) = audit_key {
    match read_keystore(profile_dir).ok().and_then(|ks| ks.audit_mac_anchor) {
        None => None,
        Some(anchor_hex) => {
            let legacy = audit_anchor_hex_legacy(profile_id, key);
            if constant_time_eq(anchor_hex.as_bytes(), legacy.as_bytes()) {
                None   // old-domain: migrate silently, skip tail check this append
            } else {
                Some(anchor_hex)   // current-domain: enforce tail-anchor check
            }
        }
    }
} else {
    None
};
let verification = verify_audit_file_keyed(
    &path,
    Some(profile_id),
    audit_key,
    verification_anchor.as_deref(),
);
if !verification.valid {
    return Err(HiError::persistence_failure(
        "audit.append",
        format!(
            "Refusing to append to an invalid audit chain: {}",
            verification.detail
        ),
    ));
}
```

**Migration is free:** `write_audit_tail_anchor` already computes the new-domain anchor. So the first keyed append after upgrade automatically overwrites a legacy anchor with the correct new-domain value. No extra migration step is needed.

**Keystore read is safe inside AUDIT_LOCK:** `append_audit_inner` holds `AUDIT_LOCK` (a Mutex<()>). `read_keystore` reads `keystore.bin` under that lock. `write_audit_tail_anchor` also reads+writes `keystore.bin` at the end of the function, also under the same lock. No nested mutex → no deadlock.

**Genesis case is correct:** New profiles have `audit_mac_anchor: Some(genesis_anchor)` where genesis uses seq=0, hash="genesis". The new code reads this, finds it doesn't match the legacy format, and passes `Some(genesis_anchor)` to `verify_audit_file_keyed`. For the first append (profile.created event), the chain file doesn't exist yet, so `verify_audit_file_keyed` returns valid immediately. The genesis anchor is replaced by the real first-entry anchor after the write. ✓

### Part D — New tests (4 tests, all appended inside `mod tests`)

#### Test 1: `audit_tail_truncation_blocked_during_unlock_append`
- Create profile `"truncunlock"`, unlock, append 2 entries (Entry A, Entry B). Anchor → Entry B.
- Truncate the last line from `chain.jsonl`.
- Try `manager.unlock("truncunlock", PASSWORD_A)` — unlock appends "profile.unlocked" via `append_audit_inner`.
- Must fail with `ErrorCode::PersistenceFailure` and message containing "audit" or "chain".

#### Test 2: `audit_tail_truncation_blocked_before_append`
- Create profile `"truncappend"`, unlock, append 2 entries. Anchor → Entry 2.
- Truncate last line.
- Try `vault.append_audit(...)` on the **same vault instance** (chain is now truncated on disk).
- Must fail with `ErrorCode::PersistenceFailure`.

#### Test 3: `audit_corrupted_anchor_cannot_be_silently_repaired`
- Create profile `"corruptanch"`, unlock, append 1 entry.
- Use `set_keystore_anchor(&kpath, &"c0ffee".repeat(10)[..64])` to write garbage (64 hex chars, but wrong value).
- Try `vault.append_audit(...)` — must fail with `ErrorCode::PersistenceFailure`.
- Read the keystore after the failed append and assert the anchor is STILL the garbage value (not overwritten).

#### Test 4: `audit_legacy_v1_anchor_migrates_on_first_keyed_append`
- Create profile `"legacyv1"`, unlock, append 1 entry.
- Use `strip_keystore_anchor(&kpath)` to simulate a pre-keyed-anchor profile (anchor = None).
- Unlock again (appends "profile.unlocked") — must succeed (None anchor → no tail check → appends fine → writes new anchor).
- Append one more entry — must succeed.
- `vault.verify_audit()` must return valid with keyed entries present.
- Keystore must now have `auditMacAnchor` present.

**Note:** The old-domain branch (`constant_time_eq` matches legacy) requires knowing the DEK to construct the exact legacy anchor value. Since tests cannot derive the DEK directly, the legacy branch is covered indirectly: `strip_keystore_anchor` → None anchor → new-domain anchor written on first append (the None branch in the new code). The `audit_legacy_history_migrates_without_rewriting_entries` test already exercises unkeyed-to-keyed migration; confirm it still passes (it uses the None anchor path).

---

## Fix 4: Documentation

### `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`

Find the second `| D-6 |` row (the DICOM row: "Which local DICOM transfer syntaxes are in CL-14 scope") and change `D-6` to `D-12`.

Also check if there is a root-level `LIMITATIONS_AND_UNRESOLVED_DECISIONS.md` — if present, apply the same change there.

### `HANDOFF.md`

In the most recent session block:
1. Update the Rust test count from 33 → 38 (net +5: Fix 2 adds 1 test, Fix 1 adds 4 tests).
2. Add three rows to the "defects fixed" table for the three code fixes from this session.
3. Note that D-6 (audit tail-anchor migration) was renumbered to D-12 to resolve the duplicate.

---

## Verification sequence

```powershell
# From app/src-tauri/
cargo test --lib
# EXPECT: 38 passed, 0 failed

cargo fmt --check
# EXPECT: clean (no diffs)

cargo clippy --lib -- -D warnings
# EXPECT: 0 new warnings (pre-existing dead-code warnings are acceptable)

cargo build --release
# EXPECT: success

# From app/
node --test tests/*.test.ts
# EXPECT: 81 passed, 0 failed (TypeScript unchanged)

# From workspace root
python scripts/verify_specs.py
# EXPECT: ALL STRUCTURAL CHECKS PASSED
```

---

## Critical checks before committing

- [ ] `audit_legacy_history_migrates_without_rewriting_entries` still passes (it uses the None anchor path; must not be broken by Fix 1)
- [ ] `audit_tail_truncation_is_detected` still passes (it calls `verify_audit`, not `append_audit`; unaffected by Fix 1)
- [ ] `journal_path_validation_rejects_invalid_journals` Case C still passes (error message still contains "safety path"; new message "not a direct child" does contain "safety path" ✓)
- [ ] `encrypted_profile_backup_restore_and_safety_snapshot_round_trip` still passes (uses a valid direct-child safety path)
- [ ] No merge to main; stay on `kiro/s5-integration-review`; keep S5 PARTIAL

---

## File map

| File | Lines affected | Why |
|---|---|---|
| `app/src-tauri/src/vault.rs` | ~97, ~653, ~922–944, ~2252–2258, ~2358, ~3698–3747, +new tests | All four code fixes |
| `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md` | ~81 | D-6 → D-12 |
| `HANDOFF.md` | top session block | Test count + defect entries |
