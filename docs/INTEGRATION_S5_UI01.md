# S5 security + UI-01 integration record

**Branch:** `freepi/integrated-s5-ui01-baseline`
**Base:** `freepi/ui-01-reference-aligned-workspace-experience` at
`f19cba6fb890b39154b1aada1c1f7c42465aece4`
**Merged source:** `freepi/s5-final-security-hardening` at
`73ded44742e870dcfb45b0722e056880a3dc3e76`
**Shared merge base:** `e3f2dbe5cb938ad91cd3ddeb3a6d9437905e48c6`

This branch contains the UI-01 workspace work and the security work from the latest
S5 hardening branch. Profile-creation recovery was already an ancestor of UI-01:
implementation `fa1b7f38fd67b309b65af3be58b6eee642830b50` (branch tip
`5de4765eb023a9b8fc307cf0e2f73b4953d61ab6`). It was not separately merged again.

`main` was not modified. No force-push was used. No source branch was rewritten or
deleted. S4 and S5 remain **PARTIAL** because native Windows acceptance and the
required interactive release verification have not been completed.

## Integration method and conflict resolution

The source branches were combined with a merge, preserving both histories. The only
content conflicts were in `HANDOFF.md`, `app/src-tauri/src/lib.rs`, and
`app/src-tauri/src/vault.rs`.

- **`lib.rs`:** kept the UI/profile-recovery code and took the S5 restore-safety
  checks. The restore-journal validation now rejects a symlinked or junctioned
  `restore-safety` root, the restore path creates both safety directories through
  `ensure_real_directory`, and the Windows directory-link test helper retains its
  junction fallback. The S5 safety-root regression test was retained.
- **`vault.rs`:** took the S5 source-level hardening (`ensure_real_directory`, the
  `rolling-back` restore phase, `restore_profile_from_safety`, and validation of both
  the `backups` and `restore-safety` roots). The profile-creation intent implementation
  and its recovery tests were preserved. The three conflicting S5 rollback/safety
  tests were appended after conflict resolution, and the S5 workspace safety-root test
  remained in `lib.rs`.
- **`HANDOFF.md`:** preserved the UI-01 and profile-creation recovery session records.
  The latest S5 hardening record is summarized by this integration record instead of
  leaving an unresolved prose conflict.

## Security review

The combined security path was reviewed with the regression suites:

- **Creation-intent authenticity:** recovery is reached only after the profile has
  been authenticated with its password or recovery key. The intent is verified with
  the DEK-derived audit MAC before any missing metadata or keystore state is restored.
- **No audit bypass:** recovery verifies the existing chain before writing. A missing
  chain is recoverable only when the keystore still authenticates the genesis anchor;
  a deleted established chain is rejected. Public append retains
  `ExistingProfile` authority and cannot bootstrap a missing chain.
- **New integration regression:**
  `profile_creation_recovery_rejects_an_existing_tampered_audit_chain` proves that a
  valid creation intent cannot finalize over an existing tampered chain, and that
  neither recovery nor unlock rewrites the tampered file. The intent remains intact.
- **Restore atomicity:** workspace restore still stages and validates the archive,
  uses a durable journal, and swaps only after validation. Profile restore rollback
  has an explicit `rolling-back` journal phase and retries from the safety snapshot
  rather than treating a partial target as committed.
- **Windows path safety:** restore rejects symlinked/junctioned safety roots, staging
  roots, targets, and journal paths. The existing Windows junction fallback keeps the
  link-rejection tests executable without elevation.
- **Encryption and profile isolation:** the existing encrypted backup/restore,
  profile-separation, keystore-integrity, and key-recovery tests remain in place and
  pass.

### Known limitations

- The intent write uses a new-file-safe temporary file, `sync_all`, and rename. There
  is no portable directory-entry fsync after the Windows rename, and the crash tests
  use injected panics rather than actual power loss. Durability across sudden power
  loss is therefore not proven on this host.
- The Windows link tests use a directory junction fallback when unprivileged symlink
  creation is unavailable. This exercises the rejection path but is not an
  administrator-created symlink test.
- Native Windows interaction, font rendering, multi-DPI behavior, and the installer
  workflow require a separate acceptance pass. The automated build result recorded
  below does not replace that pass.

## Verification

Run from the repository root unless noted:

- `cargo test --all-targets` (from `app/src-tauri`): **68 passed, 0 failed**.
- `npm test` (from `app`): **87 passed, 0 failed**.
- `npm run build` (from `app`): passed (`tsc --noEmit` and Vite 6.4.6, 602 modules).
- `cargo fmt --all -- --check`: **clean**.
- `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- `cargo clippy`: unavailable on the installed stable Rust toolchain
  (`cargo-clippy.exe` is not installed).
- Full Tauri release build: **passed** (`npm run tauri build`). The release executable
  compiled, and both installers were produced:
  `app/src-tauri/target/release/bundle/msi/HI_0.1.0_x64_en-US.msi` (4.19 MiB) and
  `app/src-tauri/target/release/bundle/nsis/HI_0.1.0_x64-setup.exe` (3.08 MiB).
  This is build and packaging success, not an interactive native acceptance pass.

All UI-01 tests and all source-branch Rust tests were retained, plus the new
tampered-chain recovery regression.

## Recommended next step

Complete native Windows acceptance for S4, S5, and UI-01 on this integration branch,
including interactive restore/recovery checks and the installer workflow. Do not begin
S6 until that acceptance is recorded. No new sprint was started here.
