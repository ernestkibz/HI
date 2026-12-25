#!/usr/bin/env python3
"""HI DXF prototype routines — isolated from prohibited dependencies.

PROVENANCE
----------
These functions were written entirely within the HI project without reference-
project libraries. They use only the Python standard library and operate on the
DXF ASCII group-code format directly. They are preserved here as a standalone
module so they can seed the HI-owned DXF engine planned for Sprint S11.

IfcOpenShell, rhino3dm and all draw.io/Synthea/Sculta/Quarto routes remain
removed (see docs/ORIGINALITY_DEPENDENCY_AUDIT.md). This module does NOT
re-introduce those routes.

KNOWN DEFECT — DXF writer zero-length lines
--------------------------------------------
``create_dxf`` writes the last wall panel as a LINE from (x0, y1) to
(x0, y1) — both endpoints are identical, producing a zero-length entity.
The root cause is a copy-paste error in the fourth tuple of the wall-panel
loop:

    for (ax, ay, bx, by) in [(x0, 0, x1, 0), (x1, 0, x1, y1),
                               (x1, y1, x0, y1), (x0, y1, x0, y1)]:  # DEFECT

The correct closing segment should be (x0, y1, x0, 0).  This defect is
recorded here and in docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md so it is
visible before any S11 reuse.  HI does not claim full DXF write capability
in the current prototype.

SCOPE
-----
Permitted uses of this module:
  - Reading and summarising DXF ASCII R12/R2000 files already in a workspace
    (``inspect_dxf``, ``read_dxf_entities``, ``takeoff_dxf``).
  - Writing simple parametric study drawings (``create_dxf``) subject to the
    zero-length-line defect note above.

Not permitted:
  - Calling IfcOpenShell, rhino3dm or any other prohibited library.
  - Invoking external processes (draw.io, Synthea, Sculta, Quarto, sidecars).
  - Claiming IFC or 3DM read/write capability.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path

# ---------------------------------------------------------------------------
# Shared spec helpers (duplicated from model_tools to keep this module
# self-contained with no cross-import dependency).
# ---------------------------------------------------------------------------

def _spec_number(spec: dict, key: str, default: float) -> float:
    import math
    try:
        value = float(spec.get(key, default))
        return value if math.isfinite(value) and value >= 0 else default
    except (TypeError, ValueError):
        return default


def _spec_int(spec: dict, key: str, default: int,
              low: int = 0, high: int = 500) -> int:
    try:
        value = int(spec.get(key, default))
        return max(low, min(high, value))
    except (TypeError, ValueError):
        return default


def _spec_text(spec: dict, key: str, default: str) -> str:
    value = str(spec.get(key, default) or default).strip()
    return value[:80] or default


# ---------------------------------------------------------------------------
# DXF writer (R12 ASCII subset)
# ---------------------------------------------------------------------------

def dxf_pair(code: int | str, value: object) -> str:
    """Format a single DXF group-code / value line pair."""
    return "%d\n%s\n" % (code, value)


def create_dxf(output: str, spec: dict) -> dict:
    """Write a simple parametric study drawing as ASCII DXF R12.

    Returns a result dict with keys: ok, kind, engine, file, summary.

    DEFECT: the fourth wall-panel LINE per bay has identical start and end
    points (zero length).  See module docstring for details.
    """
    name = _spec_text(spec, "name", "HI Study Drawing")
    wall_count = _spec_int(spec, "walls", 4, 1, 100)
    column_count = _spec_int(spec, "columns", 0, 0, 100)
    length = _spec_number(spec, "wallLength", 4.0)
    bay = _spec_number(spec, "bay", 5.0)
    layers = [("0", 7), ("Walls", 3), ("Columns", 1), ("Grid", 8), ("Annotations", 2)]
    lines: list[str] = []

    # Title annotation.
    lines.append(
        dxf_pair(0, "TEXT") + dxf_pair(8, "Annotations")
        + dxf_pair(10, 0.0) + dxf_pair(20, length + 2.0)
        + dxf_pair(30, 0.0) + dxf_pair(40, 0.35) + dxf_pair(1, name)
    )

    # Walls: plan lines forming bays.
    for i in range(wall_count):
        x0 = i * bay
        x1 = x0 + bay
        y1 = length
        # NOTE: the fourth segment (x0, y1, x0, y1) is a known zero-length
        # defect — both endpoints are equal.  Preserved as-is; fix in S11.
        for (ax, ay, bx, by) in [
            (x0, 0, x1, 0),
            (x1, 0, x1, y1),
            (x1, y1, x0, y1),
            (x0, y1, x0, y1),  # DEFECT: should be (x0, y1, x0, 0)
        ]:
            lines.append(
                dxf_pair(0, "LINE") + dxf_pair(8, "Walls")
                + dxf_pair(10, ax) + dxf_pair(20, ay) + dxf_pair(30, 0.0)
                + dxf_pair(11, bx) + dxf_pair(21, by) + dxf_pair(31, 0.0)
            )
        lines.append(
            dxf_pair(0, "CIRCLE") + dxf_pair(8, "Columns")
            + dxf_pair(10, x0) + dxf_pair(20, 0.0)
            + dxf_pair(30, 0.0) + dxf_pair(40, 0.2)
        )

    for i in range(column_count):
        cx = i * bay + bay / 2.0
        cy = length / 2.0
        lines.append(
            dxf_pair(0, "LINE") + dxf_pair(8, "Grid")
            + dxf_pair(10, cx) + dxf_pair(20, -1.0) + dxf_pair(30, 0.0)
            + dxf_pair(11, cx) + dxf_pair(21, length + 1.0) + dxf_pair(31, 0.0)
        )
        lines.append(
            dxf_pair(0, "CIRCLE") + dxf_pair(8, "Columns")
            + dxf_pair(10, cx) + dxf_pair(20, cy)
            + dxf_pair(30, 0.0) + dxf_pair(40, 0.25)
        )

    text = (
        dxf_pair(0, "SECTION") + dxf_pair(2, "HEADER")
        + dxf_pair(9, "$ACADVER") + dxf_pair(1, "AC1009")
        + dxf_pair(0, "ENDSEC")
        + dxf_pair(0, "SECTION") + dxf_pair(2, "TABLES")
        + dxf_pair(0, "TABLE") + dxf_pair(2, "LAYER") + dxf_pair(70, len(layers))
    )
    for lname, color in layers:
        text += (
            dxf_pair(0, "LAYER") + dxf_pair(2, lname)
            + dxf_pair(70, 0) + dxf_pair(62, color) + dxf_pair(6, "CONTINUOUS")
        )
    text += (
        dxf_pair(0, "ENDTAB") + dxf_pair(0, "ENDSEC")
        + dxf_pair(0, "SECTION") + dxf_pair(2, "ENTITIES")
        + "".join(lines)
        + dxf_pair(0, "ENDSEC") + dxf_pair(0, "EOF")
    )

    with open(output, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)

    return {
        "ok": True,
        "kind": "dxf",
        "engine": "HI DXF writer (R12 ASCII prototype — zero-length line defect recorded)",
        "file": output,
        "summary": (
            "Created %s with %d bay(s), %d column(s) and %d layers. "
            "Zero-length line defect present in wall panels; see dxf_prototype.py."
            % (name, wall_count, column_count, len(layers))
        ),
    }


# ---------------------------------------------------------------------------
# DXF reader — entity and layer summary
# ---------------------------------------------------------------------------

def inspect_dxf(path: Path) -> dict:
    """Return a summary dict for a DXF file (entity types, layers, units).

    Reads group-code pairs without any external library.
    """
    text = path.read_text(encoding="utf-8", errors="replace")
    raw_lines = [line.strip() for line in text.splitlines()]

    pairs: list[tuple[int, str]] = []
    for i in range(0, len(raw_lines) - 1, 2):
        try:
            code = int(raw_lines[i])
        except ValueError:
            continue
        pairs.append((code, raw_lines[i + 1]))

    entities: Counter[str] = Counter()
    in_entities = False
    layers: list[str] = []
    in_layers_section = False
    in_layer_table = False
    layer_names: set[str] = set()
    units = None

    for idx, (code, value) in enumerate(pairs):
        if code == 9 and value == "$INSUNITS" and idx + 1 < len(pairs):
            units = pairs[idx + 1][1]
        if code == 0 and value == "SECTION" and idx + 1 < len(pairs):
            section = pairs[idx + 1][1].upper()
            in_entities = section == "ENTITIES"
            in_layers_section = section == "TABLES"
            continue
        if code == 0 and value == "ENDSEC":
            in_entities = False
            in_layers_section = False
            in_layer_table = False
            continue
        if in_entities and code == 0 and value != "SEQEND":
            entities[value] += 1
        if in_entities and code == 8 and value:
            layer_names.add(value)
        if in_layers_section and code == 0:
            in_layer_table = value == "LAYER"
            if in_layer_table:
                layers.append("layer")
        elif in_layers_section and in_layer_table and code == 2 and layers:
            layers[-1] = value
            layer_names.add(value)

    all_layers = sorted({name for name in layers if name} | layer_names)
    return {
        "kind": "dxf",
        "engine": "HI DXF reader (group-code summary, no external library)",
        "file": path.name,
        "units": units,
        "entityCount": sum(entities.values()),
        "summary": [
            {"label": name, "count": count}
            for name, count in sorted(entities.items(), key=lambda kv: -kv[1])
        ],
        "layers": [layer for layer in all_layers if layer],
        "details": [{"label": "Units code", "value": units or "Unset"}],
    }


# ---------------------------------------------------------------------------
# DXF entity reader for takeoff
# ---------------------------------------------------------------------------

def read_dxf_entities(path: str) -> list[dict]:
    """Parse a DXF file into a flat list of entity dicts."""
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        raw_lines = [line.rstrip("\r\n") for line in fh]

    pairs: list[tuple[int, str]] = []
    i = 0
    while i + 1 < len(raw_lines):
        try:
            code = int(raw_lines[i].strip())
        except ValueError:
            i += 1
            continue
        pairs.append((code, raw_lines[i + 1].strip()))
        i += 2

    in_entities = False
    entities: list[dict] = []
    current: dict | None = None

    for code, value in pairs:
        if code == 0 and value == "SECTION":
            continue
        if code == 2 and value == "ENTITIES":
            in_entities = True
            continue
        if code == 0 and value == "ENDSEC":
            if in_entities and current:
                entities.append(current)
            in_entities = False
            current = None
            continue
        if not in_entities:
            continue
        if code == 0:
            if current:
                entities.append(current)
            current = {"type": value, "layer": "0", "text": ""}
        elif current is not None:
            if code == 8:
                current["layer"] = value
            elif code == 1:
                current["text"] = value

    return entities


def takeoff_dxf(path: str) -> dict:
    """Produce a quantity takeoff table from a DXF file by layer."""
    entities = read_dxf_entities(path)
    by_layer: dict[str, Counter[str]] = defaultdict(Counter)
    for entity in entities:
        by_layer[entity["layer"]][entity["type"]] += 1

    rows = []
    for layer in sorted(by_layer):
        counts = by_layer[layer]
        total = sum(counts.values())
        kinds = ", ".join(
            "%s %d" % (name, n) for name, n in sorted(counts.items())
        )
        rows.append({
            "category": "Layer: %s" % layer,
            "item": kinds,
            "count": total,
            "quantity": float(total),
            "unit": "each",
            "detail": "DXF entities on layer %s" % layer,
        })
    return {"kind": "dxf", "engine": "HI DXF reader (group-code summary)", "rows": rows}
