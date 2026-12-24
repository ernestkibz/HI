#!/usr/bin/env python3
"""Create simple models and take off quantities for the HI Architecture workspace.

Uses upstream IfcOpenShell for IFC and rhino3dm for 3DM. DXF is written and
read with a small ASCII group-code writer/reader so it works without extra
packages. All results are printed as JSON on stdout.
"""
import argparse
import json
import math
import sys
from collections import Counter, defaultdict

MODEL_TYPES = ["IfcWall", "IfcWallStandardCase", "IfcSlab", "IfcColumn", "IfcBeam", "IfcDoor", "IfcWindow", "IfcSpace", "IfcRoof", "IfcStair", "IfcRamp", "IfcFurnishingElement"]
LABELS = {
    "IfcWall": "Walls",
    "IfcWallStandardCase": "Walls",
    "IfcSlab": "Slabs",
    "IfcColumn": "Columns",
    "IfcBeam": "Beams",
    "IfcDoor": "Doors",
    "IfcWindow": "Windows",
    "IfcSpace": "Spaces",
    "IfcRoof": "Roofs",
    "IfcStair": "Stairs",
    "IfcRamp": "Ramps",
    "IfcFurnishingElement": "Furniture",
}


def fail(message):
    print(json.dumps({"error": str(message)}))
    sys.exit(0)


def spec_number(spec, key, default):
    try:
        value = float(spec.get(key, default))
        return value if math.isfinite(value) and value >= 0 else default
    except (TypeError, ValueError):
        return default


def spec_int(spec, key, default, low=0, high=500):
    try:
        value = int(spec.get(key, default))
        return max(low, min(high, value))
    except (TypeError, ValueError):
        return default


def spec_text(spec, key, default):
    value = str(spec.get(key, default) or default).strip()
    return value[:80] or default


# --------------------------------------------------------------------------
# IFC
# --------------------------------------------------------------------------

def create_ifc(output, spec):
    try:
        import ifcopenshell
        import ifcopenshell.api
    except Exception as exc:  # pragma: no cover
        fail("IfcOpenShell is not installed. Run: python -m pip install ifcopenshell (%s)" % exc)

    name = spec_text(spec, "name", "HI Study Building")
    wall_count = spec_int(spec, "walls", 4, 1, 200)
    column_count = spec_int(spec, "columns", 0, 0, 100)
    space_count = spec_int(spec, "spaces", 1, 0, 50)
    length = spec_number(spec, "wallLength", 4.0)
    height = spec_number(spec, "wallHeight", 3.0)
    thickness = spec_number(spec, "wallThickness", 0.2)
    storey_count = spec_int(spec, "storeys", 1, 1, 8)
    try:
        f = ifcopenshell.file(schema="IFC4")
        api = ifcopenshell.api.run
        project = api("root.create_entity", f, ifc_class="IfcProject", name=name)
        api("unit.assign_unit", f)
        api("context.add_context", f, context_type="Model")
        api("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW")
        site = api("root.create_entity", f, ifc_class="IfcSite", name="Site")
        building = api("root.create_entity", f, ifc_class="IfcBuilding", name=name)
        api("aggregate.assign_object", f, products=[site], relating_object=project)
        api("aggregate.assign_object", f, products=[building], relating_object=site)
        started = 0
        for s in range(storey_count):
            level_name = "Level %d" % (s + 1)
            storey = api("root.create_entity", f, ifc_class="IfcBuildingStorey", name=level_name)
            storey.Elevation = float(s * height)
            api("aggregate.assign_object", f, products=[storey], relating_object=building)

            active_walls = wall_count if s == 0 else max(1, wall_count // 2)
            for i in range(active_walls):
                wall = api("root.create_entity", f, ifc_class="IfcWall", name="%s - Wall %d" % (level_name, i + 1))
                api("spatial.assign_container", f, products=[wall], relating_structure=storey)
                pset = api("pset.add_pset", f, product=wall, name="Pset_HI")
                api("pset.edit_pset", f, pset=pset, properties={
                    "Length": round(length, 3),
                    "Height": round(height, 3),
                    "Thickness": round(thickness, 3),
                    "NetSideArea": round(length * height, 3),
                    "NetVolume": round(length * height * thickness, 3),
                })
                started += 1
            for i in range(column_count):
                col = api("root.create_entity", f, ifc_class="IfcColumn", name="%s - Column %d" % (level_name, i + 1))
                api("spatial.assign_container", f, products=[col], relating_structure=storey)
                pset = api("pset.add_pset", f, product=col, name="Pset_HI")
                api("pset.edit_pset", f, pset=pset, properties={
                    "Length": round(height, 3),
                    "NetVolume": round(0.4 * 0.4 * height, 3),
                })
            if s == 0:
                for i in range(space_count):
                    space = api("root.create_entity", f, ifc_class="IfcSpace", name="%s - Room %d" % (level_name, i + 1))
                    # IfcSpace is a spatial element: it decomposes the storey instead
                    # of being contained as a physical product.
                    try:
                        api("aggregate.assign_object", f, products=[space], relating_object=storey)
                    except Exception:
                        pass
        f.write(output)
    except Exception as exc:
        fail("IFC creation failed: %s" % exc)
    return {"ok": True, "kind": "ifc", "engine": "IfcOpenShell (create)", "file": output, "summary": "Created %s with %d storey(s), %d wall(s), %d column(s), %d space(s)." % (name, storey_count, started, column_count, space_count)}


# --------------------------------------------------------------------------
# 3DM
# --------------------------------------------------------------------------

def create_3dm(output, spec):
    try:
        import rhino3dm
    except Exception as exc:  # pragma: no cover
        fail("rhino3dm is not installed. Run: python -m pip install rhino3dm (%s)" % exc)

    name = spec_text(spec, "name", "HI Study Model")
    wall_count = spec_int(spec, "walls", 4, 1, 100)
    column_count = spec_int(spec, "columns", 0, 0, 100)
    length = spec_number(spec, "wallLength", 4.0)
    width = spec_number(spec, "wallWidth", 0.2)
    height = spec_number(spec, "wallHeight", 3.0)
    storey_count = spec_int(spec, "storeys", 1, 1, 6)
    try:
        model = rhino3dm.File3dm()
        model.Settings.ModelUnitSystem = rhino3dm.UnitSystem.Meters
        model.ApplicationName = "HI Architecture"
        model.ApplicationDetails = "Created by HI model_tools.py"
        model.Notes.Notes = "HI study model: %s" % name

        def layer_index(layer_name, color):
            layer = rhino3dm.Layer()
            layer.Name = layer_name
            layer.Color = color
            index = model.Layers.Count
            model.Layers.Add(layer)
            return index

        walls_idx = layer_index("Walls", (180, 140, 90, 255))
        cols_idx = layer_index("Columns", (90, 120, 130, 255))
        grid_idx = layer_index("Grid", (150, 150, 150, 255))
        objects = 0
        for s in range(storey_count):
            z = s * height
            for i in range(wall_count):
                x0 = i * (length + 0.5)
                line = rhino3dm.LineCurve(
                    rhino3dm.Point3d(x0, 0, z),
                    rhino3dm.Point3d(x0, length, z + height),
                )
                attrs = rhino3dm.ObjectAttributes()
                attrs.LayerIndex = walls_idx
                attrs.Name = "Wall %s.%d" % (s + 1, i + 1)
                attrs.SetUserString("Category", "Wall")
                model.Objects.AddCurve(line, attrs)
                objects += 1
            for i in range(column_count):
                cx = i * (width + 1.0)
                bottom = rhino3dm.Point3d(cx, 0, z)
                top = rhino3dm.Point3d(cx, 0, z + height)
                attrs = rhino3dm.ObjectAttributes()
                attrs.LayerIndex = cols_idx
                attrs.Name = "Column %s.%d" % (s + 1, i + 1)
                attrs.SetUserString("Category", "Column")
                model.Objects.AddCurve(rhino3dm.LineCurve(bottom, top), attrs)
                objects += 1
            grid = rhino3dm.PolylineCurve([
                rhino3dm.Point3d(-1, -1, z),
                rhino3dm.Point3d(wall_count * (length + 0.5), -1, z),
                rhino3dm.Point3d(wall_count * (length + 0.5), length + 1, z),
            ])
            attrs = rhino3dm.ObjectAttributes()
            attrs.LayerIndex = grid_idx
            attrs.Name = "Grid %s" % (s + 1)
            attrs.SetUserString("Category", "Grid")
            model.Objects.AddCurve(grid, attrs)
            objects += 1
        if not model.Write(output, 7):
            fail("rhino3dm could not write the 3DM file.")
    except Exception as exc:
        fail("3DM creation failed: %s" % exc)
    return {"ok": True, "kind": "3dm", "engine": "rhino3dm (create)", "file": output, "summary": "Created %s with %d storey(s) and %d curve objects across 3 layers." % (name, storey_count, objects)}


# --------------------------------------------------------------------------
# DXF (ASCII R12 subset)
# --------------------------------------------------------------------------

def dxf_pair(code, value):
    return "%d\n%s\n" % (code, value)


def create_dxf(output, spec):
    name = spec_text(spec, "name", "HI Study Drawing")
    wall_count = spec_int(spec, "walls", 4, 1, 100)
    column_count = spec_int(spec, "columns", 0, 0, 100)
    length = spec_number(spec, "wallLength", 4.0)
    bay = spec_number(spec, "bay", 5.0)
    layers = [("0", 7), ("Walls", 3), ("Columns", 1), ("Grid", 8), ("Annotations", 2)]
    lines = []
    # Title annotation as TEXT.
    lines.append(dxf_pair(0, "TEXT") + dxf_pair(8, "Annotations") + dxf_pair(10, 0.0) + dxf_pair(20, length + 2.0) + dxf_pair(30, 0.0) + dxf_pair(40, 0.35) + dxf_pair(1, name))
    # Walls: plan lines forming bays.
    for i in range(wall_count):
        x0 = i * bay
        x1 = x0 + bay
        y1 = length
        for (ax, ay, bx, by) in [(x0, 0, x1, 0), (x1, 0, x1, y1), (x1, y1, x0, y1), (x0, y1, x0, y1)]:
            lines.append(dxf_pair(0, "LINE") + dxf_pair(8, "Walls") + dxf_pair(10, ax) + dxf_pair(20, ay) + dxf_pair(30, 0.0) + dxf_pair(11, bx) + dxf_pair(21, by) + dxf_pair(31, 0.0))
        lines.append(dxf_pair(0, "CIRCLE") + dxf_pair(8, "Columns") + dxf_pair(10, x0) + dxf_pair(20, 0.0) + dxf_pair(30, 0.0) + dxf_pair(40, 0.2))
    for i in range(column_count):
        cx = i * bay + bay / 2.0
        cy = length / 2.0
        lines.append(dxf_pair(0, "LINE") + dxf_pair(8, "Grid") + dxf_pair(10, cx) + dxf_pair(20, -1.0) + dxf_pair(30, 0.0) + dxf_pair(11, cx) + dxf_pair(21, length + 1.0) + dxf_pair(31, 0.0))
        lines.append(dxf_pair(0, "CIRCLE") + dxf_pair(8, "Columns") + dxf_pair(10, cx) + dxf_pair(20, cy) + dxf_pair(30, 0.0) + dxf_pair(40, 0.25))
    text = dxf_pair(0, "SECTION") + dxf_pair(2, "HEADER") + dxf_pair(9, "$ACADVER") + dxf_pair(1, "AC1009") + dxf_pair(0, "ENDSEC")
    text += dxf_pair(0, "SECTION") + dxf_pair(2, "TABLES") + dxf_pair(0, "TABLE") + dxf_pair(2, "LAYER") + dxf_pair(70, len(layers))
    for lname, color in layers:
        text += dxf_pair(0, "LAYER") + dxf_pair(2, lname) + dxf_pair(70, 0) + dxf_pair(62, color) + dxf_pair(6, "CONTINUOUS")
    text += dxf_pair(0, "ENDTAB") + dxf_pair(0, "ENDSEC")
    text += dxf_pair(0, "SECTION") + dxf_pair(2, "ENTITIES") + "".join(lines) + dxf_pair(0, "ENDSEC") + dxf_pair(0, "EOF")
    with open(output, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    return {"ok": True, "kind": "dxf", "engine": "HI DXF writer (R12 ASCII)", "file": output, "summary": "Created %s with %d bays, %d columns and %d layers." % (name, wall_count, column_count, len(layers))}


# --------------------------------------------------------------------------
# Quantity takeoff
# --------------------------------------------------------------------------

def takeoff_ifc(path):
    try:
        import ifcopenshell
        import ifcopenshell.util.element as elem_util
    except Exception as exc:  # pragma: no cover
        fail("IfcOpenShell is not installed. Run: python -m pip install ifcopenshell (%s)" % exc)
    try:
        model = ifcopenshell.open(path)
    except Exception as exc:
        fail("Could not open IFC file: %s" % exc)
    rows = []
    for cls in MODEL_TYPES:
        try:
            elements = model.by_type(cls)
        except Exception:
            elements = []
        if not elements:
            continue
        area = 0.0
        volume = 0.0
        length = 0.0
        has_area = False
        has_volume = False
        has_length = False
        for el in elements:
            try:
                psets = elem_util.get_psets(el)
            except Exception:
                psets = {}
            for ps in psets.values():
                if not isinstance(ps, dict):
                    continue
                a = ps.get("NetSideArea", ps.get("NetArea", ps.get("GrossSideArea")))
                v = ps.get("NetVolume", ps.get("GrossVolume"))
                l = ps.get("Length")
                if isinstance(a, (int, float)) and a > 0:
                    area += a
                    has_area = True
                if isinstance(v, (int, float)) and v > 0:
                    volume += v
                    has_volume = True
                if isinstance(l, (int, float)) and l > 0:
                    length += l
                    has_length = True
        label = LABELS.get(cls, cls)
        qty = volume if has_volume else (area if has_area else (length if has_length else 0.0))
        unit = "m3" if has_volume else ("m2" if has_area else ("m" if has_length else "each"))
        if not has_volume and not has_area and not has_length:
            qty = float(len(elements))
        rows.append({
            "category": label,
            "item": cls,
            "count": len(elements),
            "quantity": round(qty, 3),
            "unit": unit,
            "detail": ("Volume %.2f m3, area %.2f m2" % (volume, area)) if has_volume or has_area else "Counted from model entities",
        })
    return {"kind": "ifc", "engine": "IfcOpenShell takeoff", "rows": rows}


def read_dxf_entities(path):
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        lines = [line.rstrip("\r\n") for line in handle]
    pairs = []
    i = 0
    while i + 1 < len(lines):
        try:
            code = int(lines[i].strip())
        except ValueError:
            i += 1
            continue
        pairs.append((code, lines[i + 1].strip()))
        i += 2
    in_entities = False
    entities = []
    current = None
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


def takeoff_dxf(path):
    entities = read_dxf_entities(path)
    by_layer = defaultdict(Counter)
    for entity in entities:
        by_layer[entity["layer"]][entity["type"]] += 1
    rows = []
    for layer in sorted(by_layer):
        counts = by_layer[layer]
        total = sum(counts.values())
        kinds = ", ".join("%s %d" % (name, n) for name, n in sorted(counts.items()))
        rows.append({
            "category": "Layer: %s" % layer,
            "item": kinds,
            "count": total,
            "quantity": float(total),
            "unit": "each",
            "detail": "DXF entities on layer %s" % layer,
        })
    return {"kind": "dxf", "engine": "HI DXF reader", "rows": rows}


def takeoff_3dm(path):
    try:
        import rhino3dm
    except Exception as exc:  # pragma: no cover
        fail("rhino3dm is not installed. Run: python -m pip install rhino3dm (%s)" % exc)
    try:
        model = rhino3dm.File3dm.Read(path)
    except Exception as exc:
        fail("Could not read 3DM file: %s" % exc)
    if model is None:
        fail("Could not read 3DM file.")
    layer_names = {}
    for i, layer in enumerate(model.Layers):
        layer_names[i] = layer.Name or ("Layer %d" % (i + 1))
    counts = defaultdict(Counter)
    lengths = defaultdict(float)
    for obj in model.Objects:
        attrs = obj.Attributes
        layer = layer_names.get(attrs.LayerIndex, "Layer %d" % (attrs.LayerIndex + 1))
        geo = obj.Geometry
        gtype = type(geo).__name__ if geo is not None else "Unknown"
        counts[layer][gtype] += 1
        try:
            if hasattr(geo, "PointAtStart") and hasattr(geo, "PointAtEnd"):
                start = geo.PointAtStart
                end = geo.PointAtEnd
                lengths[layer] += start.DistanceTo(end)
            elif hasattr(geo, "GetLength"):
                lengths[layer] += float(geo.GetLength())
        except Exception:
            pass
    rows = []
    for layer in sorted(counts):
        c = counts[layer]
        total = sum(c.values())
        detail = ", ".join("%s %d" % (name, n) for name, n in sorted(c.items()))
        length = lengths.get(layer, 0.0)
        qty = round(length, 3) if length > 0 else float(total)
        unit = "m" if length > 0 else "each"
        rows.append({
            "category": "Layer: %s" % layer,
            "item": detail,
            "count": total,
            "quantity": qty,
            "unit": unit,
            "detail": ("Curve length %.2f m; " % length if length > 0 else "") + detail,
        })
    return {"kind": "3dm", "engine": "rhino3dm takeoff", "rows": rows}


def takeoff(path):
    lower = path.lower()
    if lower.endswith(".ifc"):
        return takeoff_ifc(path)
    if lower.endswith(".dxf"):
        return takeoff_dxf(path)
    if lower.endswith(".3dm"):
        return takeoff_3dm(path)
    fail("Takeoff supports .ifc, .3dm and .dxf files.")
    return None


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    p_create = sub.add_parser("create")
    p_create.add_argument("--kind", required=True)
    p_create.add_argument("--output", required=True)
    p_create.add_argument("--spec", default="{}")
    p_takeoff = sub.add_parser("takeoff")
    p_takeoff.add_argument("--input", required=True)
    args = parser.parse_args()
    if args.command == "create":
        try:
            spec = json.loads(args.spec) if args.spec else {}
        except json.JSONDecodeError:
            fail("Invalid model specification.")
        kind = args.kind.lower()
        if kind == "ifc":
            result = create_ifc(args.output, spec)
        elif kind == "3dm":
            result = create_3dm(args.output, spec)
        elif kind == "dxf":
            result = create_dxf(args.output, spec)
        else:
            fail("Unsupported model type.")
            result = {}
    else:
        result = takeoff(args.input)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
