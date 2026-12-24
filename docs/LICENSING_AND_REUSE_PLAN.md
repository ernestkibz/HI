# HI Licensing and Reuse Plan

This is the engineering reuse register for the current pinned project catalog. It is not a legal opinion or a distribution clearance. The license and pin values below are transcribed from [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md); verify the exact checked-out license files, component scope, dependencies, assets, build outputs and distribution model before each release. The notice register is [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

**Working rule:** no upstream code is copied into proprietary HI source until the exact component, applicable license, modifications, linking or process relationship, network use and obligations have been reviewed. A sidecar, subprocess or service boundary is not automatic license clearance. Preserve upstream copyright and attribution and make required covered source available under the relevant terms.

## License handling policy

| License family | Engineering handling |
| --- | --- |
| MIT, BSD and Apache-2.0 | Reuse may be possible with copyright/license notices, Apache NOTICE and patent terms where applicable; inspect bundled and transitive dependencies, fonts, media and generated assets. |
| MPL-2.0 | Track covered files and modifications, preserve notices and meet source-distribution obligations for covered files. Keep HI-authored files distinct and do not remove notices. |
| LGPL | Review version, linking, modification, relinking/replacement and source obligations. Keep the required ability to replace or relink where the specific terms require it. |
| GPL/AGPL | Do not copy, link, bundle, modify or distribute a component until counsel reviews the exact combined-work, source distribution and network deployment consequences. AGPL service use needs an explicit network-access/source compliance review. |
| Mixed/dual/project-specific | Resolve the exact component license and chosen option. Review project-level exceptions and every bundled asset/dependency separately. |

## Project-by-project reuse posture

| Workspace | Repository, recorded pin and license | Reuse posture | Current/required action |
| --- | --- | --- | --- |
| Office | LibreOffice `0ba4b2507a60` — mixed MPL-2.0/LGPL-3.0+ files; GPL-3.0 material also exists | Optional application/UNO integration; selective component reuse only after file-level review | Keep the existing Folio adapter independent. Identify exact conversion/runtime components and legal obligations before packaging. |
| Office | ONLYOFFICE DocumentServer `9d8ece172a23` — AGPL-3.0 plus upstream attribution/trademark terms | Optional service/API; no code copying planned | Review network interaction, hosted service, modifications, notices and trademark rules before deployment. |
| Office | Grist `a07c162b468e` — Apache-2.0 | Service/API first; selected library/client modules may be evaluated | Preserve NOTICE and dependency notices; verify APIs and data export semantics. |
| Office / Shared Infrastructure | Nextcloud `a8eaa3f0bf27` — AGPL-3.0 | Optional shared service/provider | Review network use, modifications, service distribution and the data processor/controller model before connecting or hosting. |
| Office | draw.io `1c1cfd357f2c` — Apache-2.0 | Embedded pinned web application | Keep the upstream submodule and all bundled notices; inventory its internal third-party assets and files for any redistribution. |
| Code | VS Code `374cee6a2d78` — MIT | Monaco/editor reuse is current; other VS Code modules require individual review | Keep Monaco attribution and dependency notices; do not imply the full Code-OSS workbench is embedded. |
| Code | Eclipse Theia `a2d8aff7d209` — EPL-2.0 / GPL-2.0 choices | Optional platform or selected EPL component only after exact choice | Resolve selected license option and dependency graph; document covered source/modifications and extensions. |
| Code | IntelliJ IDEA Community `36203713a836` — Apache-2.0 | Optional sidecar; selective library reuse only if technically justified | Retain `license/` and third-party notices; inspect bundled runtime/components and avoid broad source copying. |
| Code | .NET SDK `e0fd7ebdbe75` — MIT | CLI/build engine, selected SDK components as needed | Record exact SDK version and redistributed runtime licensing/notice bundle. |
| Code | Gitea `07a051fab061` — MIT | Optional service/API | Preserve license notice; audit Go modules and any bundled server artifact. |
| Design | GIMP `4280a63c53a0` — GPL-3.0-or-later | Optional external sidecar | Do not bundle or copy source unless GPL release obligations are accepted. Review any plugin/IPC integration separately. |
| Design | Krita `eac2e5e383a1` — GPL-3.0-or-later | Optional external sidecar | Same GPL review before distribution, modification or linked integration. |
| Design | Inkscape `1232eac68aff` — GPL-3.0-or-later; pinned checkout recorded as README-only | Handoff only until source pin is corrected/verified | Confirm source repository and complete tree before any reuse statement; no copying from this incomplete checkout. |
| Design | Scribus `cf76f4928d10` — GPL-2.0-or-later | Optional external sidecar | Review distribution and any plugin/linked integration under GPL terms. |
| Design | Penpot `a8ac4ae6f8c7` — MPL-2.0 | Optional service/API or selected file-level reuse | Preserve MPL-covered source and modified file obligations, notices and service dependency inventory. |
| Design | Sculta `9e02c2abf1d3` — GPL-3.0-or-later | Existing separate CLI invocation; no source linking intended | Review exact binary bundling, modifications, CLI protocol and distribution. A process boundary does not decide GPL obligations. |
| Architecture Drawing | LibreCAD `947d616173b6` — GPL-2.0 | Optional external sidecar | No bundling or copied code until GPL distribution and integration review. |
| Architecture Drawing | FreeCAD `8936841b0603` — LGPL-2.1-or-later | Optional sidecar; library integration possible after review | Verify exact module/license, linking/relinking, modifications and source availability. |
| Architecture Drawing | IfcOpenShell/Bonsai `732c956fc852` — LGPL-3.0 core; GPL-3.0 components also present | Continue eligible IfcOpenShell library/engine path; keep GPL-only modules out unless expressly approved | Map Python wheel/source components to licenses and notices; distinguish Bonsai application integration from the eligible core library. |
| Architecture Drawing | Dynamo `214bdfb6dcac` — Apache-2.0 | Optional engine/sidecar, selected library reuse possible | Preserve notices and review extension/dependency graph and executable graph security. |
| Architecture Drawing | rhino3dm `0fee4d891475` — MIT | Python library use for model inspection/create operations | Retain MIT notices and record PyPI artifact/source relationship. |
| Research | Zotero `9007b363d8f6` — AGPL-3.0 | Optional desktop/service/API integration | Review distribution and network interaction; do not assume local API use has no obligations. |
| Research | JabRef `984c192333a7` — MIT | Optional sidecar; BibTeX remains a format interchange | Retain project and transitive dependency notices for any redistributed components. |
| Research | PDF.js `fee7cd0a70f9` — Apache-2.0 | Current npm library integration | Preserve Apache license/NOTICE and worker/runtime dependency notices. |
| Research | Hypothesis client `1c9d82c8beed` — BSD-2-Clause | Current HI local annotation workflow follows compatible concepts; do not claim copied code without evidence | Preserve BSD notice for any reused source; separately document HI implementation and do not imply Hypothesis service sync. |
| Research | Quarto `37ceb0860159` — MIT | Optional local CLI engine | Audit Deno/Pandoc/runtime redistribution, templates and dependencies separately; currently no silent runtime bundling. |
| Clinical | OpenEMR `e8b9af7f6351` — GPL-3.0 | Candidate external EHR service/application; not connected | No PHI integration or distribution until exact deployment and GPL obligations are approved. |
| Clinical | OpenMRS `29ee09c12267` — MPL-2.0 | Candidate service/API | Review exact modules, file-level modifications, source obligations and interoperability API version. |
| Clinical | Synthea `42693e94610b` — Apache-2.0 | Current local synthetic-data engine only | Retain Apache notices; preserve clear synthetic labeling and do not use output as real-patient data. |
| Clinical | OpenELIS Global `39dc71006b57` — MPL-2.0 | Candidate laboratory service/API | Review covered modules and dependencies; preserve file-level compliance and result provenance. |
| Clinical | Orthanc mirror `3aa5148df4ce` — GPL-3.0 | Optional service/sidecar for DICOM | Review mirror provenance, exact deployed plugins, distribution and network interaction before use with PHI. |
| Shared Infrastructure | Keycloak `7557281e499c` — Apache-2.0 | Optional identity service | Preserve NOTICE and bundled dependency notices; define what is local vs federated identity. |
| Shared Infrastructure | Syncthing `3875bc41607e` — MPL-2.0 | Optional sync executable/service | Review modification/source obligations; explicitly exclude Clinical data by default. |
| Shared Infrastructure | Node-RED `3d7a7c4b7432` — Apache-2.0 | Optional service and scoped automation connector | Audit installed nodes separately; unreviewed third-party nodes cannot gain unrestricted file/clinical access. |
| Shared Infrastructure | Restic `db9af87d5aa5` — BSD-2-Clause | Local backup CLI adapter | Retain BSD notice and verify which binary/version is shipped or detected. |

## Current HI-owned/bundled component register

These components are recorded by the current integration matrix and should be reviewed whenever package versions change:

| Component | Recorded version/license | HI use and notice requirement |
| --- | --- | --- |
| Tauri 2.13.1 and Rust crate 2.13.1 | Review upstream crate/plugin licenses | Native desktop shell; retain Cargo and bundled runtime notices. |
| React 18.3.1 / Vite 6.4.6 | Review package license and dependency graph | UI/build stack; preserve package notices in distribution. |
| Monaco Editor 0.58.0 | MIT | Code editor component from VS Code; keep Microsoft project and package notices. |
| `pdfjs-dist` 6.5.438 | Apache-2.0 | PDF renderer in Office/Research; include license/NOTICE and worker dependencies. |
| `docx` 9.19.0 | MIT | Folio DOCX creation adapter; retain license. |
| `mammoth` 1.13.1 | BSD-2-Clause | DOCX import adapter; retain license. |
| `jszip` 3.10.2 | MIT option | ODT/DOCX package handling; retain selected license and bundled notices. |
| draw.io pinned webapp | Apache-2.0 plus bundled notices | Served from the pinned submodule; preserve its own legal files and audit embedded third-party assets. |
| IfcOpenShell Python 0.9.0.post1 | LGPL core; component review required | Local IFC inspection; track installed wheel/source and relevant notices. |
| rhino3dm Python 9.2.0 | MIT | Local `.3dm` inspection/creation; retain package notice. |
| Sculta CLI 0.5.0 | GPL-3.0-or-later | Built from pinned project and invoked as process; review binary bundling before shipping. |
| Synthea jar from pinned project | Apache-2.0 | Synthetic training generator; preserve notices and build provenance. |

The exact package inventory may change. `THIRD_PARTY_NOTICES.md` must list the shipped artifacts, not merely this target roadmap. A transitive audit is required across npm, Cargo, Python, Java, Go, .NET and bundled web assets before release.

## Release workflow

For every component added, updated or redistributed:

1. Record source URL, exact commit/artifact/version, license file and relevant copyright holders.
2. Identify the exact code/assets included, modified files, linking method, process/API relationship and whether network users access it.
3. Generate and review the transitive dependency and asset inventory, including fonts, icons, codecs, templates and generated outputs.
4. Determine source availability, notices, patent, trademark, relinking and attribution obligations for the planned package and service model.
5. Obtain legal review for GPL/AGPL, ambiguous mixed trees, medical software, or any uncertainty that could affect HI's intended distribution.
6. Update `THIRD_PARTY_NOTICES.md`, package assets and corresponding integration matrix entry before shipping.
7. Preserve upstream history/pins; document a separately maintained patch series rather than silently replacing upstream files.

## Not cleared for release

This plan does **not** clear any of the listed GPL/AGPL or mixed-license components for inclusion, hosted operation or modification. It also does not certify the existing dependency inventory as complete. Re-check exact license text and current Uganda medical-device/data-protection requirements immediately before a PHI-capable release.

