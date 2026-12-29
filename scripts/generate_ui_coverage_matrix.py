"""Generate docs/UI_COVERAGE_MATRIX.md from the capability manifest and the
workspace module registry.

Each approved capability is listed with its manifest status and the workspace
modules that currently expose a surface for it (surface: available / partial /
none). Capabilities with no module mapping are flagged so the navigation layer
never implies a surface that does not exist.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODULES = ROOT / "app" / "src" / "lib" / "workspaceModules.ts"
MANIFEST = ROOT / "app" / "src" / "lib" / "capability-manifest.generated.json"
OUTPUT = ROOT / "docs" / "UI_COVERAGE_MATRIX.md"

MODULE_START = re.compile(r"\{\s*$")
ID = re.compile(r"^\s*id:\s*'([^']+)'")
LABEL = re.compile(r"^\s*label:\s*'([^']+)'")
CAPABILITIES = re.compile(r"^\s*capabilities:\s*\[([^\]]*)\]")
SURFACE = re.compile(r"^\s*surface:\s*'([^']+)'")
WORKSPACE = re.compile(r"^\s{2}([a-zA-Z]+):\s*\[")


def parse_modules(text: str) -> dict[str, dict[str, str]]:
    modules: dict[str, dict[str, str]] = {}
    workspace = None
    current: dict[str, str] = {}
    for line in text.splitlines():
        match = WORKSPACE.match(line)
        if match:
            workspace = match.group(1)
            continue
        if workspace and MODULE_START.match(line.strip()):
            current = {}
            continue
        if not workspace or not current and not ID.match(line):
            pass
        for pattern, field in ((ID, "id"), (LABEL, "label"), (CAPABILITIES, "capabilities"), (SURFACE, "surface")):
            found = pattern.match(line)
            if not found:
                continue
            if field == "capabilities":
                ids = re.findall(r"'([^']+)'", found.group(1))
                current[field] = ",".join(ids)
            else:
                current[field] = found.group(1)
            if "id" in current and "label" in current and "surface" in current:
                modules[current["id"]] = {
                    "id": current["id"],
                    "label": current.get("label", ""),
                    "capabilities": current.get("capabilities", ""),
                    "surface": current.get("surface", "none"),
                    "workspace": workspace,
                }
                current = {}
            break
    return modules


def main() -> int:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    modules = parse_modules(MODULES.read_text(encoding="utf-8"))
    by_capability: dict[str, list[dict[str, str]]] = {}
    for module in modules.values():
        for capability in module["capabilities"].split(","):
            if capability:
                by_capability.setdefault(capability, []).append(module)

    capabilities = manifest["capabilities"]
    covered = sum(1 for item in capabilities if item["id"] in by_capability)
    unmapped = [item["id"] for item in capabilities if item["id"] not in by_capability and item["status"] != "withdrawn"]

    lines = [
        "# HI UI Coverage Matrix",
        "",
        "Generated from `app/src/lib/workspaceModules.ts` and",
        "`app/src/lib/capability-manifest.generated.json`. It shows, for each",
        "approved capability, where a real workspace surface exists today.",
        "A `none` surface means the module is still a capability-aware placeholder;",
        "the manifest status is the product truth for implementation.",
        "",
        f"- Capabilities in manifest: {len(capabilities)}",
        f"- Capabilities mapped to a workspace module: {covered}",
        f"- Non-withdrawn capabilities with no module: {len(unmapped)}",
        "",
    ]
    for item in capabilities:
        if item["status"] == "withdrawn":
            continue
        mapping = by_capability.get(item["id"], [])
        if mapping:
            surface = ", ".join(
                f"{module['workspace']} / {module['label']} ({module['surface']})" for module in mapping
            )
        else:
            surface = "none"
        lines.append(
            f"- **{item['id']}** | {item['title']} | status: **{item['status']}** | surface: {surface}"
        )
    lines += ["", "## Unmapped non-withdrawn capabilities", ""]
    if unmapped:
        lines += [f"- {cid}" for cid in unmapped]
    else:
        lines += ["- None"]
    lines.append("")
    OUTPUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {OUTPUT.relative_to(ROOT)}: {len(capabilities)} capabilities, {covered} mapped, {len(unmapped)} unmapped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
