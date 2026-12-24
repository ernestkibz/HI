#!/usr/bin/env python3
"""Verify HI specification cross-references, inventory fields, and dependency rules.

Read-only check. Exits non-zero when a structural check fails.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQ = ROOT / ".kiro" / "specs" / "hi-unified-ecosystem" / "requirements.md"
INV = ROOT / ".kiro" / "specs" / "hi-unified-ecosystem" / "FEATURE_INVENTORY.md"
LIMITS = ROOT / "docs" / "LIMITATIONS_AND_UNRESOLVED_DECISIONS.md"

PREFIXES = ("OF", "CD", "DS", "AR", "RS", "CL", "SI", "IC", "GTR")
# Accept one- or two-digit numeric identifiers (for example OF-1 and GTR-12).
ID_RE = re.compile(r"\b(OF|CD|DS|AR|RS|CL|SI|IC|GTR)-(\d{1,2})\b")
SECTION_HEAD_RE = re.compile(r"^([A-Z]{2})-(\d{1,2}):")
GTR_ROW_RE = re.compile(r"^\|\s*(GTR-\d{2})\s*\|", re.MULTILINE)
RANGE_RE = re.compile(
    r"\b(OF|CD|DS|AR|RS|CL|SI|IC|GTR)-(\d{1,2})\s+through\s+(OF|CD|DS|AR|RS|CL|SI|IC|GTR)-(\d{1,2})\b"
)

# Inventory section ranges that must all be present and checked for fields.
EXPECTED = {
    "OF": range(1, 36),
    "CD": range(1, 16),
    "DS": range(1, 20),
    "AR": range(1, 17),
    "RS": range(1, 13),
    "CL": range(1, 15),
    "SI": range(1, 13),
    "IC": range(1, 6),
}

PROHIBITED = [
    "pdfjs-dist",
    "monaco-editor",
    "ifcopenshell",
    "rhino3dm",
    "draw.io",
    "Synthea",
    "Quarto",
    "Sculta",
]


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def normalize_id(prefix: str, number: str) -> str:
    if prefix == "GTR":
        return f"GTR-{int(number):02d}"
    return f"{prefix}-{int(number)}"


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    req = read(REQ)
    inv = read(INV)
    limits = read(LIMITS)

    # 1. Requirements numbering: unique numeric requirement and criterion IDs.
    req_numbers = [int(m.group(1)) for m in re.finditer(r"^### Requirement (\d+):", req, re.MULTILINE)]
    if len(req_numbers) != len(set(req_numbers)):
        errors.append("duplicate Requirement number")
    seen_criteria: dict[str, list[int]] = {}
    for i, line in enumerate(req.splitlines(), start=1):
        m = re.match(r"^(\d+\.\d+)\s+", line)
        if m:
            seen_criteria.setdefault(m.group(1), []).append(i)
    duplicates = {k: v for k, v in seen_criteria.items() if len(v) > 1}
    if duplicates:
        errors.append(f"duplicate criterion numbers: {duplicates}")

    # 2. Inventory IDs: parse every capability section once.
    inv_ids: set[str] = set()
    section_count = 0
    limitation_ids: set[str] = set()
    withdrawn_ids: set[str] = set()
    chunks = re.split(r"(?m)^### ", inv)
    for chunk in chunks[1:]:
        head = chunk.splitlines()[0] if chunk.splitlines() else ""
        m = SECTION_HEAD_RE.match(head)
        if not m:
            continue
        prefix, number = m.group(1), m.group(2)
        if prefix not in PREFIXES or prefix == "GTR":
            continue
        cid = normalize_id(prefix, number)
        section_count += 1
        if cid in inv_ids:
            errors.append(f"duplicate inventory id {cid}")
        inv_ids.add(cid)

        # Every capability section must include both fields.
        body = chunk
        if "**Backend / Processing**" not in body:
            errors.append(f"{cid} missing backend/processing field")
        if "**Acceptance Test**" not in body:
            errors.append(f"{cid} missing acceptance test field")
        if "[LIMITATION]" in body:
            limitation_ids.add(cid)
        is_withdrawn = "Withdrawn" in head
        if is_withdrawn:
            withdrawn_ids.add(cid)
            if "[WITHDRAWN]" not in body:
                errors.append(f"withdrawn tombstone {cid} missing [WITHDRAWN] backend tag")
        elif "[WITHDRAWN]" in body:
            errors.append(f"{cid} carries [WITHDRAWN] but its section is not a withdrawn tombstone")

    # Validate GTR registry separately (table rows, not ### sections).
    gtr_rows: dict[str, list[str]] = {}
    for line in inv.splitlines():
        m = GTR_ROW_RE.match(line)
        if not m:
            continue
        cid = m.group(1)
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if cid in gtr_rows:
            errors.append(f"duplicate GTR row {cid}")
        gtr_rows[cid] = cells
    for n in range(1, 26):
        cid = f"GTR-{n:02d}"
        if cid not in gtr_rows:
            errors.append(f"missing GTR registry row {cid}")
    for cid, cells in sorted(gtr_rows.items()):
        if len(cells) != 7:
            errors.append(f"{cid} registry row has {len(cells)} columns, expected 7")
        elif any(not cell for cell in cells[1:]):
            errors.append(f"{cid} registry row has an empty field")
        if cid not in inv_ids:
            # GTR rows are validated as their own registry, not capability sections.
            pass
    gtr_ids = set(gtr_rows)

    expected_count = sum(len(nums) for nums in EXPECTED.values())
    if section_count != expected_count:
        errors.append(f"inventory capability sections: found {section_count}, expected {expected_count}")
    for prefix, nums in EXPECTED.items():
        for n in nums:
            cid = f"{prefix}-{n}"
            if cid not in inv_ids:
                errors.append(f"missing inventory id {cid}")

    all_inventory_ids = inv_ids | gtr_ids

    # 3. Every capability reference in requirements exists in inventory.
    req_ids: set[str] = set()
    for m in ID_RE.finditer(req):
        cid = normalize_id(m.group(1), m.group(2))
        req_ids.add(cid)
        if cid not in all_inventory_ids:
            errors.append(f"requirements references unknown id {cid}")

    # Also check inventory cross-references.
    allowed_external = {"AR-10", "AR-11", "DS-14", "DS-19", "OF-25", "OF-26"}
    for m in ID_RE.finditer(inv):
        cid = normalize_id(m.group(1), m.group(2))
        if cid not in all_inventory_ids and cid not in allowed_external:
            errors.append(f"inventory references unknown id {cid}")

    # 4. Every inventory [LIMITATION] is represented in the limitations register.
    register_ids: set[str] = set()
    for m in ID_RE.finditer(limits):
        register_ids.add(normalize_id(m.group(1), m.group(2)))
    missing_limits = sorted(limitation_ids - register_ids)
    for cid in missing_limits:
        errors.append(f"limitation {cid} missing from limitations register")

    # 5. Prohibited dependency tags in inventory (library/engine usage).
    tag_re = re.compile(r"\[(?:LIB|ENGINE):[^\]]*\]", re.IGNORECASE)
    prohibited_names = (
        "pdfjs-dist",
        "monaco-editor",
        "ifcopenshell",
        "rhino3dm",
        "draw.io",
        "synthea",
        "quarto",
        "sculta",
        "restic",
    )
    for i, line in enumerate(inv.splitlines(), start=1):
        for tag in tag_re.findall(line):
            low = tag.lower()
            for name in prohibited_names:
                if name in low:
                    errors.append(f"inventory line {i} uses prohibited library/engine '{name}' in tag")

    # 6. Removed WebView/embedded service editor phrases must not remain in inventory.
    for phrase in ("embedded in a Folio tab", "Folio WebView tab", "in a WebView tab"):
        if phrase in inv:
            errors.append(f"inventory still contains embedded service editor phrase: {phrase}")

    # 7. Requirements duplicate-number check for '3.4' specifically.
    if len(re.findall(r"^3\.4\s+THE", req, re.MULTILINE)) > 1:
        errors.append("requirement 3.4 still duplicated")

    # 8. GTR-12 maps to DS-19 (parsed from the registry row, not string-matched).
    gtr12 = gtr_rows.get("GTR-12")
    if gtr12 is None:
        errors.append("GTR-12 registry row missing; cannot verify DS-19 mapping")
    else:
        source_ids = {
            normalize_id(m.group(1), m.group(2)) for m in ID_RE.finditer(gtr12[2])
        }
        if "DS-19" not in source_ids:
            errors.append("GTR-12 source column does not map to DS-19")

    # 9. Bidirectional coverage: explicit requirement references plus
    # "X-1 through Y" range clauses must jointly cover every non-withdrawn
    # inventory capability and every GTR registry row. This limits (but does
    # not eliminate) the wrong-but-existing-ID blind spot recorded in
    # docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md.
    covered: set[str] = set(req_ids)
    range_count = 0
    for m in RANGE_RE.finditer(req):
        start_prefix, start_s, end_prefix, end_s = m.group(1), int(m.group(2)), m.group(3), int(m.group(4))
        range_count += 1
        if start_prefix != end_prefix:
            errors.append(f"requirement range {m.group(0)} mixes prefixes {start_prefix} and {end_prefix}")
            continue
        if end_s < start_s:
            errors.append(f"requirement range {m.group(0)} is inverted")
            continue
        for n in range(start_s, end_s + 1):
            covered.add(normalize_id(start_prefix, str(n)))
    uncovered = sorted((inv_ids - withdrawn_ids) - covered)
    for cid in uncovered:
        errors.append(f"inventory capability {cid} is not covered by any requirement reference or range")
    uncovered_gtr = sorted(gtr_ids - covered)
    for cid in uncovered_gtr:
        errors.append(f"GTR registry row {cid} is not covered by any requirement reference or range")

    print(f"Inventory IDs found: {len(all_inventory_ids)} ({len(inv_ids)} capability sections + {len(gtr_ids)} GTR rows)")
    print(f"Capability sections checked: {section_count}")
    print(f"GTR registry rows checked: {len(gtr_rows)}")
    print(f"Inventory capabilities with [LIMITATION]: {len(limitation_ids)}")
    print(f"Limitations register capability refs: {len(register_ids)}")
    print(f"Requirements criterion lines: {len(seen_criteria)}")
    print(f"Requirement ID references checked: {len(req_ids)}")
    print(f"Requirement range clauses checked: {range_count}")
    print(f"Requirement coverage check: {len(covered)} distinct capability/GTR IDs covered")
    print(f"Inventory capability sections covered: {len(inv_ids) - len(withdrawn_ids)} non-withdrawn of {len(inv_ids)}")
    print(f"Withdrawn tombstones checked: {len(withdrawn_ids)} ({', '.join(sorted(withdrawn_ids))})")
    if warnings:
        print("WARNINGS:")
        for w in warnings:
            print(" -", w)
    if errors:
        print("FAILED:")
        for e in errors:
            print(" -", e)
        return 1
    print("ALL STRUCTURAL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
