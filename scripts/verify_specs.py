#!/usr/bin/env python3
"""Verify HI specification cross-references and dependency rules.

Read-only check. Exits non-zero when a structural check fails.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQ = ROOT / ".kiro" / "specs" / "hi-unified-ecosystem" / "requirements.md"
INV = ROOT / ".kiro" / "specs" / "hi-unified-ecosystem" / "FEATURE_INVENTORY.md"

PREFIXES = ("OF", "CD", "DS", "AR", "RS", "CL", "SI", "IC", "GTR")
ID_RE = re.compile(r"\b(OF|CD|DS|AR|RS|CL|SI|IC|GTR)-(\d{2})\b")
REQ_ID_RE = re.compile(r"^(\d+\.\d+)\s+THE\b", re.MULTILINE)
INV_HEADER_RE = re.compile(r"^###\s+([A-Z]{2})-(\d{1,2}):", re.MULTILINE)

PROHIBITED = [
    "pdfjs-dist",
    "monaco-editor",
    "ifcopenshell",
    "rhino3dm",
    "draw.io",
    "Synthea",
    "Quarto",
    "Sculta",
    "Monaco",
    "PDF.js",
    "PDF.js",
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

    # 1. Requirements numbering: unique numeric requirement and criterion IDs.
    req_numbers = [int(m.group(1)) for m in re.finditer(r"^### Requirement (\d+):", req, re.MULTILINE)]
    if len(req_numbers) != len(set(req_numbers)):
        errors.append("duplicate Requirement number")
    seen_criteria: dict[str, list[int]] = {}
    for i, line in enumerate(req.splitlines(), start=1):
        m = re.match(r"^(\d+\.\d+)\s+(THE|WHEN|IF|WHERE|WHILE)\b", line)
        if m:
            seen_criteria.setdefault(m.group(1), []).append(i)
    duplicates = {k: v for k, v in seen_criteria.items() if len(v) > 1}
    if duplicates:
        errors.append(f"duplicate criterion numbers: {duplicates}")

    # 2. Inventory IDs: unique and sequential per prefix.
    inv_ids: set[str] = set()
    for m in INV_HEADER_RE.finditer(inv):
        cid = normalize_id(m.group(1), m.group(2))
        if cid in inv_ids:
            errors.append(f"duplicate inventory id {cid}")
        inv_ids.add(cid)
    for m in re.finditer(r"^\|\s*(GTR-\d{2})\s*\|", inv, re.MULTILINE):
        cid = m.group(1)
        if cid in inv_ids:
            errors.append(f"duplicate inventory id {cid}")
        inv_ids.add(cid)

    expected = {
        "OF": range(1, 36),
        "CD": range(1, 16),
        "DS": range(1, 20),
        "AR": range(1, 17),
        "RS": range(1, 13),
        "CL": range(1, 15),
        "SI": range(1, 13),
        "IC": range(1, 6),
    }
    for prefix, nums in expected.items():
        for n in nums:
            cid = f"{prefix}-{n}"
            if cid not in inv_ids:
                errors.append(f"missing inventory id {cid}")
    for n in range(1, 26):
        cid = f"GTR-{n:02d}"
        if cid not in inv_ids:
            errors.append(f"missing inventory id {cid}")

    # 3. Every capability reference in requirements exists in inventory.
    req_ids = set()
    for m in ID_RE.finditer(req):
        cid = normalize_id(m.group(1), m.group(2))
        req_ids.add(cid)
        if cid not in inv_ids:
            errors.append(f"requirements references unknown id {cid}")
    for cid in sorted(req_ids):
        if cid not in inv_ids:
            errors.append(f"requirements references unknown id {cid}")

    # Also check inventory cross-references.
    allowed_external = {"AR-10", "AR-11", "DS-14", "DS-19", "OF-25", "OF-26"}
    for m in ID_RE.finditer(inv):
        cid = normalize_id(m.group(1), m.group(2))
        if cid not in inv_ids and cid not in allowed_external:
            errors.append(f"inventory references unknown id {cid}")

    # 4. Every inventory item has backend/processing and acceptance test.
    sections = re.split(r"(?m)^### ", inv)[1:]
    for sec in sections:
        head = sec.splitlines()[0]
        m = re.match(r"([A-Z]{2}-\d{2}):", head)
        if not m:
            continue
        if m.group(1).startswith("OF") or m.group(1).startswith("CD") or m.group(1).startswith("DS") or m.group(1).startswith("AR") or m.group(1).startswith("RS") or m.group(1).startswith("CL") or m.group(1).startswith("SI") or m.group(1).startswith("GTR"):
            cid = m.group(1)
            # GTR items are table rows, not ### sections in this file.
            body = sec
            # IC items are tables too support rows; only check field tables.
            if "| **Backend / Processing** |" in inv and "**Backend / Processing**" not in body and "**Acceptance Test**" not in body:
                errors.append(f"{cid} missing backend or acceptance field")
            elif "**Backend / Processing**" not in body and cid not in {"GTR"}:
                errors.append(f"{cid} missing backend/processing field")
            elif "**Acceptance Test**" not in body:
                errors.append(f"{cid} missing acceptance test")

    # 5. Prohibited dependency tags in inventory (library/engine usage).
    tag_re = re.compile(r"\[(?:LIB|ENGINE):[^\]]*\]", re.IGNORECASE)
    prohibited_names = ("pdfjs-dist", "monaco-editor", "ifcopenshell", "rhino3dm", "draw.io", "synthea", "quarto", "sculta", "restic")
    for i, line in enumerate(inv.splitlines(), start=1):
        for tag in tag_re.findall(line):
            low = tag.lower()
            for name in prohibited_names:
                if name in low:
                    errors.append(f"inventory line {i} uses prohibited library/engine '{name}' in tag")

    # 6. Requirements duplicate-number check for '3.4' specifically.
    if len(re.findall(r"^3\.4\s+THE", req, re.MULTILINE)) > 1:
        errors.append("requirement 3.4 still duplicated")

    # 7. GTR-12 maps to DS-19.
    if "| GTR-12 | Shared design asset reference | DS-19 |" not in inv:
        errors.append("GTR-12 does not map to DS-19")

    print(f"Inventory IDs found: {len(inv_ids)}")
    print(f"Requirements criterion lines: {len(seen_criteria)}")
    print(f"Requirement ID references checked: {len(req_ids)}")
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
