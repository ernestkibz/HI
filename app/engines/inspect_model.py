#!/usr/bin/env python3
"""Inspect BIM/CAD exchange files for the HI Architecture Drawing workspace.

Uses the upstream libraries when available:
  * IfcOpenShell for .ifc models (IfcOpenShell/IfcOpenShell)
  * rhino3dm for .3dm models (mcneel/rhino3dm)
  * A small built-in reader for .dxf entity summaries

Outputs one JSON object on stdout. Errors are reported as {"error": "..."}.
"""

import json
import sys
from collections import Counter
from pathlib import Path


def inspect_ifc(path: Path):
    import ifcopenshell  # type: ignore

    model = ifcopenshell.open(str(path))
    version = getattr(ifcopenshell, "version", "unknown")
    result = {
        "kind": "ifc",
        "engine": f"IfcOpenShell {version}",
        "file": path.name,
        "schema": model.schema,
        "summary": [],
        "details": [],
    }

    def first_name(type_name):
        try:
            items = model.by_type(type_name)
        except Exception:
            return None
        if not items:
            return None
        return getattr(items[0], "Name", None) or getattr(items[0], "LongName", None)

    project_name = first_name("IfcProject")
    if project_name:
        result["details"].append({"label": "Project", "value": str(project_name)})

    try:
        storeys = []
        for storey in model.by_type("IfcBuildingStorey"):
            elevation = getattr(storey, "Elevation", None)
            storeys.append(
                {
                    "name": getattr(storey, "Name", None) or "Unnamed storey",
                    "elevation": elevation,
                }
            )
        result["storeys"] = storeys
    except Exception:
        result["storeys"] = []

    try:
        result["spaces"] = [
            getattr(space, "Name", None) or "Unnamed space"
            for space in model.by_type("IfcSpace")[:60]
        ]
    except Exception:
        result["spaces"] = []

    categories = [
        ("IfcWall", "Walls"),
        ("IfcWallStandardCase", "Standard walls"),
        ("IfcDoor", "Doors"),
        ("IfcWindow", "Windows"),
        ("IfcColumn", "Columns"),
        ("IfcBeam", "Beams"),
        ("IfcSlab", "Slabs"),
        ("IfcRoof", "Roofs"),
        ("IfcStair", "Stairs"),
        ("IfcSpace", "Spaces"),
        ("IfcFurnishingElement", "Furniture"),
        ("IfcBuildingStorey", "Storeys"),
    ]
    for type_name, label in categories:
        try:
            count = len(model.by_type(type_name, include_subtypes=False))
        except Exception:
            count = 0
        if count:
            result["summary"].append({"label": label, "count": count})

    try:
        result["entityCount"] = sum(1 for _ in model)
    except Exception:
        result["entityCount"] = None

    try:
        product_count = len(model.by_type("IfcProduct", include_subtypes=True))
        result["summary"].append({"label": "Products (all types)", "count": product_count})
    except Exception:
        pass
    return result


def inspect_3dm(path: Path):
    import rhino3dm  # type: ignore

    model = rhino3dm.File3dm.Read(str(path))
    if model is None:
        raise ValueError("rhino3dm could not read this .3dm file.")
    version = getattr(rhino3dm, "__version__", "unknown")

    layers = []
    for layer in model.Layers:
        layers.append({"name": layer.Name, "visible": bool(layer.IsVisible)})

    geometry = Counter()
    named = []
    for obj in model.Objects:
        geom = obj.Geometry
        geometry[type(geom).__name__] += 1
        attrs = obj.Attributes
        if attrs and attrs.Name:
            named.append(attrs.Name)

    units = None
    try:
        units = str(model.Settings.ModelUnitSystem).split(".")[-1]
    except Exception:
        pass

    return {
        "kind": "3dm",
        "engine": f"rhino3dm {version}",
        "file": path.name,
        "units": units,
        "layers": layers,
        "entityCount": sum(geometry.values()),
        "summary": [
            {"label": name, "count": count} for name, count in sorted(geometry.items(), key=lambda kv: -kv[1])
        ],
        "namedObjects": named[:40],
        "details": [
            {"label": "Units", "value": units or "Unknown"},
            {"label": "Layers", "value": str(len(layers))},
        ],
    }


def inspect_dxf(path: Path):
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = [line.strip() for line in text.splitlines()]
    # DXF is a sequence of (group code, value) line pairs.
    pairs = []
    for i in range(0, len(lines) - 1, 2):
        try:
            code = int(lines[i])
        except ValueError:
            continue
        pairs.append((code, lines[i + 1]))

    entities = Counter()
    in_entities = False
    layers = []
    in_layers_section = False
    in_layer_table = False
    layer_names = set()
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
    layers = sorted({name for name in layers if name} | layer_names)
    return {
        "kind": "dxf",
        "engine": "HI DXF reader (group-code summary)",
        "file": path.name,
        "units": units,
        "entityCount": sum(entities.values()),
        "summary": [
            {"label": name, "count": count} for name, count in sorted(entities.items(), key=lambda kv: -kv[1])
        ],
        "layers": [layer for layer in layers if layer],
        "details": [{"label": "Units code", "value": units or "Unset"}],
    }


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No file was given."}))
        sys.exit(1)
    path = Path(sys.argv[1])
    if not path.is_file():
        print(json.dumps({"error": "File not found."}))
        sys.exit(1)
    ext = path.suffix.lower()
    try:
        if ext == ".ifc":
            data = inspect_ifc(path)
        elif ext == ".3dm":
            data = inspect_3dm(path)
        elif ext == ".dxf":
            data = inspect_dxf(path)
        else:
            raise ValueError("Supported model formats: .ifc, .3dm, .dxf")
    except ImportError as exc:
        print(json.dumps({"error": f"Required Python module is missing: {exc.name}. Install it with pip."}))
        sys.exit(1)
    except Exception as exc:  # noqa: BLE001 - report any engine error to HI
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)
    print(json.dumps(data))


if __name__ == "__main__":
    main()
