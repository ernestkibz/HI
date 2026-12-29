# S8 — Code intelligence, debugging, tasks, tests, .NET, HTTP

Branch: `freepi/s8-code-intelligence` (from S7). Status: S8 acceptance paths
implemented; CD-3, CD-8, CD-9, CD-10, CD-11 and CD-12 remain **PARTIAL** in the
capability inventory until their remaining features are built and verified.

## Implemented workflows

| Workflow | Where | Evidence |
|---|---|---|
| Task runner and Problems navigation | Code → Tasks | `.hi/tasks.json` or detected Cargo/npm/.NET/Python tasks; command execution through the Rust engine, cancellation, rustc/tsc/MSBuild/Python diagnostics, clickable file/line locations |
| Test Explorer | Code → Tests | Discovers test files, runs discovered test tasks, parses Node TAP, Cargo, pytest, Jest JSON, xUnit XML and TRX into pass/fail/skipped rows |
| .NET | Code → .NET | SDK detection, solution/project discovery, console/classlib/xUnit/NUnit/MSTest creation from installed templates, build/test/run with cancellation and clickable MSBuild problems |
| Language server | Code → Language | Managed local LSP process, Content-Length JSON-RPC framing, initialize capabilities, document sync, completion, hover, definition, references, workspace rename edits, push diagnostics |
| Debugger | Code → Debug | Managed local DAP process, initialize/launch/configurationDone, conditional line breakpoints, threads, call stack, scoped variables, watch evaluation, step/continue, output, adapter memory as hex |
| HTTP client | Code → HTTP | Saved named requests, method/URL/headers/body, send through the Rust HTTP client, status/duration/headers/pretty JSON response |

All capabilities use HI-owned code. Language servers, debug adapters, the .NET SDK and
test tools are optional local tools; HI does not bundle or host them. Browser preview
shows desktop-only guidance for process-backed features rather than pretending success.

## Language server configuration

Create `.hi/lsp.json` in the opened project. `extensions` declares which files use the
server. `command` and `args` start an installed server in language-server mode.

```json
{
  "servers": [
    {
      "language": "typescript",
      "command": "typescript-language-server",
      "args": ["--stdio"],
      "extensions": [".ts", ".tsx", ".js", ".jsx"]
    }
  ]
}
```

Open a matching source file, position the caret in the editor, then open Code → Language
and start the server. Rename applies returned workspace edits to the files on disk and
asks you to reopen changed files; it does not silently overwrite unsaved editor buffers.

## Debug adapter configuration

Create `.hi/dap.json` in the opened project. `command` and `args` start an installed DAP
adapter. `program` is only a suggested launch target and can be changed in the debugger.

```json
{
  "adapters": [
    {
      "language": "javascript",
      "type": "node",
      "command": "node-debug-adapter",
      "args": [],
      "extensions": [".js", ".mjs"],
      "program": "src/index.js"
    }
  ]
}
```

Open a matching source file, set the caret, and add a line breakpoint (optionally with a
condition) before starting the session. HI sends `initialize`, breakpoints, `launch` and
`configurationDone`; the adapter owns target execution. The debug console, attach,
launch-file import and the remaining CD-8 features are not yet provided.

## Verification (2026-12-29)

- `npx tsc --noEmit` — passed.
- `npm test` — **188 passed, 0 failed**.
- `npm run build` — passed (workspace-local TEMP).
- `python scripts/generate_capability_manifest.py` — 153 IDs: 1 implemented,
  78 partial, 60 planned, 8 unavailable, 6 withdrawn.
- `python scripts/verify_specs.py` — passed.
- `cargo test --lib lsp_reader_parses_content_length_frames` — passed; confirms the shared
  Content-Length framing reader used by LSP and DAP.

No installed language server or debug adapter was available for an end-to-end desktop
session in this run. Launch, protocol, parsing and UI paths are implemented and unit
tested, but per-adapter runtime acceptance still needs to be exercised with the relevant
user-installed tool.
