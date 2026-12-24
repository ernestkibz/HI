# Shared Infrastructure — Functional Inventory

Applications: Nextcloud (`nextcloud/server`, also under Office), Keycloak
(`keycloak/keycloak`), Syncthing (`syncthing/syncthing`), Node-RED
(`node-red/node-red`), Restic (`restic/restic`).

HI's Shared Infrastructure workspace provides shared services for the other
six workspaces: service registry and health checks, detected tools, local
backup and restore, unified file storage, preferences, search and task
handling. Upstream services stay separate; HI checks and (when built)
connects to them.

---

## 1. Nextcloud (shared entry)

**Role**: self-hosted collaboration platform (files, groupware).
**Rebuild priority**: P0 local file operations (HI workspace store); P1
WebDAV/CalDAV/CardDAV connectors; P2 groupware services.

See `office.md` for the full capability inventory. From the shared
infrastructure angle:

- **File service**: WebDAV endpoint `/remote.php/dav/files/<user>/`,
  files/folders operations (PUT, GET, DELETE, MKCOL, MOVE, COPY, PROPFIND),
  chunked upload, versions, trash, shares (OCS API), public links,
  permissions, quota, external storages, encryption at rest.
- **Groupware endpoints**: CalDAV `/remote.php/dav/calendars/<user>/`,
  CardDAV `/remote.php/dav/addressbooks/users/<user>/`, tasks (VTODO),
  WebDAV notes, OCS APIs for users/groups/apps/shares/talk/spreed.
- **Sync and admin**: desktop/mobile clients, conflict copies, selective
  sync, virtual files, `occ` CLI (`maintenance:mode`, `files:scan`,
  `user:add`, `group:adduser`, `app:enable`, `config:system:set`,
  `db:convert-type`, `encryption:*`, `theming:config`), `config.php`,
  cron jobs (background jobs), app store, logging and admin audit.
- **HI target**: service entry + HTTP check now; WebDAV browse/upload/
  download and CalDAV/CardDAV sync as P1 connectors with clear auth
  (app password). No fake "connected" state.

---

## 2. Keycloak

**Role**: identity and access management: SSO, identity brokering,
user federation, fine-grained authorisation, admin console.
**Rebuild priority**: P0 service check and local training identity model;
P1 OIDC login for HI services (PKCE) and role mapping; P2 full admin
automation and authorisation services.

### Capabilities

- **Realms**: master realm, realm creation/import/export, realm settings
  (login, keys, email, themes, tokens, sessions, security headers,
  password policy, OTP policy, user profile, localization), realm
  templates.
- **Clients and SSO**: OpenID Connect (authorization code, implicit,
  client credentials, device flow, PKCE, refresh tokens, token exchange,
  PAR, DPoP), SAML 2.0 (SP/IdP, metadata, XML signing), OAuth 2.0, client
  types (public, confidential, bearer-only), redirect URIs, web origins,
  service accounts, protocol mappers (claims, roles, groups, user
  attributes, audience, hardcoded claims), client scopes, consent, session
  limits, offline tokens, client policies (new versions).
- **Users and groups**: create/edit/delete, credentials (password,
  OTP, WebAuthn/passkeys), temporary passwords, required actions,
  attributes, groups and subgroups, default groups, group attributes,
  roles (realm roles, client roles), composite roles, role mapping,
  effective roles, groups claim, user federation (LDAP/Active Directory,
  Kerberos), user storage SPI, identity providers (social: Google,
  GitHub, Facebook, Microsoft, Apple, etc.; OIDC/SAML brokering),
  mappers, account linking, self-registration, account console (new
  React account UI), forgot password, email verification, update profile.
- **Authentication flows**: browser flow, direct grant, client
  authentication, first-broker-login, docker-v2, post-broker-login; flow
  steps (username password form, OTP, WebAuthn, conditional OTP, cookie,
  identity provider redirector, Kerberos, X.509, recovery codes,
  reCAPTCHA, custom authenticators SPIs), required actions, user session
  limits, brute-force detection, timeouts, remember-me, SSO session idle
  and max.
- **Authorisation services**: resource server, resources, scopes, policies
  (role, group, user, client, time, aggregate, JS, regex, positive/negative
  logic), permissions (resource-based, scope-based), policy evaluation
  API, decision strategies, UMA 2.0, pushed claims.
- **Administration and operations**: admin REST API and admin CLI (`kcadm`),
  Admin Console, partial import/export, full realm import/export, event
  logging (user/admin events, listeners), audit, monitoring health
  endpoints (`/health`, `/health/ready`, `/health/live`, metrics),
  clustering (Infinispan, JGroups), database (PostgreSQL, MySQL, Oracle,
  MSSQL, H2 dev), Quarkus distribution (`kc.sh start-dev`, `kc.sh start`,
  `kc.sh build`), containers, themes (login/email/account/admin/welcome),
  custom theme resources, extensions/SPIs, JavaScript policies, multi-
  tenancy, organisations feature (SCIM, invitations, identity brokering),
  workflows (preview).
- **Protocols and formats**: OIDC discovery `/.well-known/openid-configuration`,
  SAML metadata, realm JSON export (`realm-export.json`), user profile JSON,
  client scope JSON, keys (JWKS), `keycloak.conf`, `${env}` substitution,
  themes (Freemarker FTl, CSS, messages).

### Shortcuts and configuration

- Admin Console navigation shortcuts are limited (`g` `u`? not standard).
  Configuration via `keycloak.conf`, environment variables (`KC_*`),
  CLI flags (`--http-port`, `--hostname`, `--db`, `--db-url`,
  `--db-username`, `--db-password`, `--features`, `--import-realm`),
  Docker environment, `kcadm.sh` commands (`create`, `update`, `get`,
  `delete`, `config credentials`).

### Edge cases and limits

- Keycloak is a Java service needing a database (or dev H2); it is not
  embedded in HI. Password policies, token lifetimes and redirect URI
  mismatches are the main setup errors ("Invalid parameter: redirect_uri").
- UMA/authorisation services are complex; most deployments use realm/client
  roles and groups.
- In HI, Keycloak is a service entry + HTTP check; HI itself has no
  accounts and is not a security boundary.

### HI rebuild target

P0 (built): service registry entry and real HTTP check.
P1: HI local roles for the training app if needed (clearly labelled, not
security), OIDC connector for configured HI services (PKCE login, token
storage in memory, role/group claim mapping), realm health/readiness
display from `/health/ready`. P2: admin actions (list users/groups/clients
via admin REST with a token), realm export download, SAML metadata view.

---

## 3. Syncthing

**Role**: continuous, private device-to-device file synchronisation (Go
single binary, Web GUI, REST API).
**Rebuild priority**: P0 service check and tool detection; P1 status and
folder/device viewer via REST; P2 management actions, config editing and
discovery.

### Capabilities

- **Sync model**: folders (shared folders), devices (IDs, names,
  addresses), introducers, discovery (local, global, multicast, DNS),
  relays, NAT traversal, QUIC, LAN/local, rate limits, compression,
  encryption (untrusted devices, receive-only, send-receive, send-only,
  receive-encrypted), file versioning (trash can, simple, staggered,
  external, empty), ignore patterns (`.stignore`, `(?d)` prefix, `!`
  negation), file permissions, symlinks, FS watcher (inotify/FSEvents/
  ReadDirectoryChangesW), rescan intervals, pull order (random, alphabetic,
  oldest first, newest first, largest first, smallest first), copy range
  method, max conflicts, case sensitivity warning, delete protected,
  platform-specific paths.
- **Syncthing protocol**: block exchange (BEP), block hashing, cluster
  config, device IDs (SHA-256 cert fingerprints with check digits),
  certificates, global and local discovery, relay protocol, metadata.
- **Web GUI**: device status, this device, actions (restart, shutdown,
  rescan all, settings), recent changes, folder panels (status, global
  state, local state, out of sync items, remote devices, failed items,
  sync progress, details), device panels, "Add Remote Device", "Add
  Folder", settings (general, GUI, connections, sync protocol listen
  addresses, discovery, relays, global discovery, NAT traversal, bandwidth
  limits, proxy), advanced settings (thousands of options), log viewer,
  ignore patterns editor, version browser, restore versions, themes,
  metrics, API key and GUI password.
- **REST API**: `/rest/system/status`, `/rest/system/version`,
  `/rest/system/config` (GET/PUT/POST/DELETE), `/rest/system/connections`,
  `/rest/system/discovery`, `/rest/system/error`, `/rest/system/log`,
  `/rest/system/restart`, `/rest/system/shutdown`, `/rest/system/ping`,
  `/rest/db/status?folder=`, `/rest/db/browse?folder=`, `/rest/db/file`,
  `/rest/db/scan`, `/rest/db/override`, `/rest/db/ignores` (GET/POST),
  `/rest/db/completion`, `/rest/db/need`, `/rest/cluster/pending`, clusters,
  `/rest/stats/folder`, `/rest/stats/device`, `/rest/events` (long polling),
  `/rest/config/folders`, `/rest/config/devices`, `/rest/config/options`,
  `/rest/config/defaults/folder|device`, `/rest/config/restart-required`,
  `/rest/folder/versions`, `/rest/folder/errors`, `/rest/device`, `/rest/
  svc/deviceid?id=`, `/rest/discovery`, `/metrics`.
- **CLI and modes**: `syncthing serve` (default), `syncthing device-id`,
  `syncthing generate`, `syncthing cli` (nested command tree mirroring the
  REST API, e.g. `syncthing cli show system`, `syncthing cli config
  folders list`), `syncthing browser`, `syncthing debug`, `syncthing
  decrypt` (untrusted), `--home`, `--config`, `--gui-address`,
  `--no-browser`, `--no-restart`, `--logflags`, `--verbose`, environment
  `STHOMEDIR`, `STGUIADDRESS`, `STGUIAPIKEY`.
- **Files**: `config.xml`, `cert.pem`, `key.pem`, `https-cert.pem`,
  `https-key.pem`, `index-v0.14.0.db` (database), `.stignore`, `.stversions`,
  logs, `syncthing.tmp`? (temp files), conflict files
  (`sync-conflict-YYYYMMDD-HHMMSS-...`).

### Edge cases and limits

- Device IDs must be exchanged before folders connect; firewall/NAT can
  prevent direct connections (relays then apply, slower); renaming a
  device or folder changes local settings only. Case-insensitive file
  systems cause conflicts between `A.txt` and `a.txt`. Never share a
  folder that contains a Syncthing config folder.
- In HI, Syncthing is detected (`syncthing --version`) and has a service
  entry; no REST connector yet.

### HI rebuild target

P0 (built): detection, service check.
P1: Syncthing connector using the configured address and API key: system
status/version, connections, folder list with completion and state, device
list, recent errors; "rescan folder" action; clear offline state.
P2: add/edit folder and device through REST config (with confirmation),
ignore editor, version browser, event stream for live updates.

---

## 4. Node-RED

**Role**: low-code flow-based programming for event-driven automation and
integrations (Node.js runtime, browser editor, flows JSON).
**Rebuild priority**: P0 service check and tool detection; P1 read flows
and run status via admin API; P2 flow editing and custom nodes.

### Capabilities

- **Flow editor**: canvas with nodes and wires, node palette (categories:
  common, function, network, sequence, parser, storage, etc.), drag and
  drop, selection, groups, links and link nodes, comments, subflows,
  workspaces/flow tabs, node editing sidebar (info, debug, configuration
  nodes, context data, global variables), undo/redo, import/export of flows
  JSON, keyboard shortcuts, search flows, arrangement (align, distribute),
  zoom, lock? (read-only mode for non-admin), multiple projects, debug pane
  with message filtering, status indicators under nodes, trigger buttons,
  environment variables, credentials handling.
- **Core nodes**: inject, debug, complete, catch, status, link in/out, comment,
  function (JavaScript), switch, change (set/move/delete/change), range,
  template (Mustache, JSON output), delay, trigger, exec (run command),
  rbe (report by exception), filter? (older), sort, batch, split, join,
  csv, html, json, xml, yaml, tail, file, file in, write file, read file,
  watch, HTTP in/out/request, WebSocket in/out, TCP in/out, UDP in/out,
  MQTT in/out, TLS, exec, Postgres? (package), etc.
- **Subflows and reuse**: subflow definitions, environment variables,
  messages, context (node/flow/global), `msg` object, `node.send`,
  `node.done`, node status, logging, error handling (catch), credentials
  storage (encrypted `flows_cred.json`), projects (git integration),
  package management (`npm` nodes in palette), palette manager, library
  (import/export node sets, flow snippets), custom nodes (Node.js modules
  with `.js`, `.html`, `package.json`), node generator.
- **Runtime and admin API**: editor at `/` (red), admin API `/flows` (GET,
  POST, DELETE), `/flow/:id`, `/nodes` (GET list, POST add/remove), `/nodes/
  :id`, `/node/:id`, `/flows` reload, `/settings`, `/context/:scope`,
  `/credentials/:type/:id`, `/diagnostics`, `/metrics` (Prometheus),
  `/health`, `/comms` (WebSocket), `/ui` (dashboard), `/inject/:id`,
  `/debug`, `/log/:type/:count`, authentication (adminAuth), HTTPS,
  projects API, node enable/disable, remote editor URL.
- **Configuration and deployment**: `settings.js` (httpAdminRoot,
  httpNodeRoot, userDir, nodesDir, functionGlobalContext, functionExternal
  Modules, credentialSecret, adminAuth, logging, editorTheme, flowFile,
  uiPort, mqttReconnectTime, etc.); `flows.json`, `flows_cred.json`,
  `.config.nodes.json`, `.config.runtime.json`, `.config.projects.json`,
  `.config.flowFile.json`, `package.json`, `.env`?; start
  `node-red` or `node red.js`, Docker image; `--userDir`, `--port`,
  `--settings`, `--safe` (safe mode without flows), `--define`.
- **Ecosystem**: Dashboard 2.0 (UI nodes, widgets, layouts, themes),
  FlowFuse, node catalogs (node-red-contrib-*), node-red-dashboard
  (Angular legacy), context storage, custom auth, plugins.

### Shortcuts (editor)

- `Ctrl+Enter`? (deploy shortcut is Ctrl+Enter in some builds; Deploy
  button uses `Ctrl+Enter`? The documented shortcut is `Ctrl+Enter` for
  full deploy in newer versions), `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+C`/`X`/
  `V` copy/cut/paste selection, `Ctrl+D`? duplicate (via menu), `Delete`
  delete selection, `Ctrl+A` select all, `Ctrl+F` search, `Ctrl+Space`?
  add node? (double-click canvas opens palette), `Ctrl+G` group, `Ctrl+Shift+G`
  ungroup, `Ctrl+Shift+L` align? etc. Shortcuts are shown in the editor menu.

### Edge cases and limits

- Node-RED must be reachable from HI (CORS, admin API auth); the editor
  embeds a Node-RED deployed runtime, not a copy. `function` nodes run
  arbitrary JS with Node module access (security risk if flow source is
  untrusted). Inject/debug messages and context can grow; deployments
  restart flows and lose in-memory state.
- In HI, Node-RED is detected and has a service entry; HI has no workflow
  editor yet.

### HI rebuild target

P0 (built): detection, service check.
P1: Node-RED connector (admin API with credentials): list flows and tabs,
node counts, runtime settings summary, recent debug? (no message history
without websocket), start/stop flow via `/flows` with confirmation, open
the Node-RED editor in the system browser.
P2: HI "automation flows" of its own (see office/architecture notes) or an
embedded Node-RED editor tab if a local Node-RED is running; flow import/
export through the workspace.

---

## 5. Restic

**Role**: fast, secure, cross-platform backup program with deduplication,
encryption and multiple backends (CLI, single Go binary).
**Rebuild priority**: P0 workspace zip backup/restore (built, HI-native);
P1 restic detection and repository status/check via CLI when installed;
P2 restic-backed snapshots with schedule and restore browser.

### Capabilities

- **Repository types**: local directory, SFTP (SSH), REST server, S3 and
  S3-compatible (MinIO, Wasabi, Backblaze B2, DigitalOcean Spaces), Google
  Cloud Storage, Azure Blob, Swift, OpenStack, rclone (covers many clouds),
  WebDAV? (via rclone), Backblaze B2 native.
- **Repository operations**: `restic init`, `restic cat config`,
  `restic check` (structure, data, read-data, read-data-subset), `restic
  repair`, `restic stats` (modes: restore-size, files-by-contents,
  blobs-by-contents, raw-data), `restic key` (add, list, remove, passwd),
  `restic migrate`, `restic unlock`, `restic prune`, `restic forget`
  (keep policies: last, hourly, daily, weekly, monthly, yearly, within,
  tag, path, host; `--prune`, `--dry-run`), `restic rewrite`, `restic
  mount`, `restic copy`, `restic diff`.
- **Snapshots and backup**: `restic backup PATH...` (host, tag, exclude,
  exclude-file, exclude-if-present, include, files-from, stdin, stdin-
  filename, time, parent, force, ignore-inode, one-file-system, read-
  concurrency, pack-size, compression mode auto/max/off), `restic snapshots`,
  `restic ls`, `restic find`, `restic restore` (target, include, exclude,
  host, tag, path, iinclude, iexclude, verify), `restic dump` (file or
  `latest`), `restic tag`, `restic forget`, `restic check`, `restic
  diff`, `restic ls --long`, `restic show`? (snapshot metadata), `restic
  cat pack/blob/tree/snapshot/index/lock/key`.
- **Security and repository format**: encrypted and authenticated
  (AES-256-CTR + Poly1305-AES, per-repository keys, key files, password
  command/file/env), chunked content-defined deduplication (Rabin
  fingerprint), packs, indexes, trees, snapshots, locks (stale lock
  handling), compression (zstd, repository v2), append-only mode
  (`--append-only` for REST/SFTP?), `--no-cache`, cache directory
  (default `~/.cache/restic`), `RESTIC_REPOSITORY`, `RESTIC_PASSWORD`,
  `RESTIC_PASSWORD_FILE`, `RESTIC_PASSWORD_COMMAND`, `RESTIC_CACHE_DIR`,
  `RESTIC_PROGRESS_FPS`, `RESTIC_COMPRESSION`, `RESTIC_FROM_PASSWORD`? etc.,
  `--json` output for scripting, exit codes (0 success, 1 error, 3
  incomplete backup, 10 no repository, 11 locked, 12 wrong password).
- **Scheduling and helpers**: systemd timers, cron, Windows Task
  Scheduler, resticprofile (profiles, schedules, hooks), autorestic,
  backrest, restic wrapper GUIs (Backrest, Restic Browser, restic-browser),
  Prometheus metrics? (third-party).
- **Formats**: repository on disk (data packs, index, keys, locks,
  snapshots, config), JSON snapshot listings (`restic snapshots --json`,
  `--json-lines` for output), exclude files, cache files.

### Edge cases and limits

- Wrong password or missing key fails with exit code 12; an interrupted
  backup leaves an exclusive lock that `restic unlock --remove-all` can
  clear if no process is running. Prune needs exclusive access and
  bandwidth; forget without prune leaves unreferenced data. Some backends
  do not support atomic rename and need care for append-only mode.
- In HI, Restic is detected (`restic version`) only. HI's own backup is a
  zip of the workspace data folder with a safety copy before restore.

### HI rebuild target

P0 (built): zip backup of all workspace data, restore with safety copy,
per-workspace file history snapshots, transfer between workspaces.
P1: Restic connector when `restic` is on PATH and the user configures a
repository and credentials (not stored in plain text without consent):
`snapshots --json` list, `stats`, `check`, copy/repository init guidance,
run `backup` of the HI data folder with tags, restore selected snapshot to
a chosen folder with explicit confirmation and log. P2: scheduled backups
via the OS scheduler, policy-based forget/prune previews, mount/browse.

---

## Shared Infrastructure parity checklist for HI

| Area | Required for parity | Current state reference |
| --- | --- | --- |
| Workspace file management, transfer, history | P0 | see COMPLETION_MATRIX |
| Service registry with real HTTP checks | P0 | see COMPLETION_MATRIX |
| Backup archive create/restore with safety copy | P0 | built (Infrastructure diff); tracked in COMPLETION_MATRIX |
| Global search across workspaces | P0/P1 | search built; all-workspaces command tracked |
| Keycloak / Nextcloud / Syncthing / Node-RED / Restic connectors | P1/P2 | service checks only |
| Identity and roles in HI | P1 | none yet (training app) |
| Calendar, tasks, notifications across workspaces | P1 | local Office tools planned |
| Logs and diagnostics viewer | P1 | engine panel + backup log only |
| WebDAV sync, sync clients | P2 | not yet |
| Workflow automation | P2 | not yet |
| DICOM/PACS service connector | P2 | in Clinical plan |
