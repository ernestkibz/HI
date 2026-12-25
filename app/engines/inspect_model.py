#!/usr/bin/env python3
"""HI model inspection engine — partial availability.

IFC AND 3DM: not yet available.
  ``ifcopenshell`` and ``rhino3dm`` are prohibited reference-project
  dependencies (see docs/ORIGINALITY_DEPENDENCY_AUDIT.md). HI-owned IFC and
  3DM engines are planned for Sprints S11–S12.

DXF: prototype reader available.
  The DXF group-code reader in ``dxf_prototype.py`` is HI-authored and uses
  only the Python standard library. It is preserved as a prototype for the
  Sprint S11 DXF engine. For IFC and 3DM files this script still returns an
  honest unavailable error.

This script is bundled as a Tauri resource but the ``inspect_model`` Tauri
command was removed in Sprint S0. It is kept here as a runnable CLI prototype
so the DXF routines can be tested directly:

    python inspect_model.py path/to/drawing.dxf
"""
import json
import sys
from pathlib import Path

# Import only the DXF prototype — no prohibited libraries.
_THIS = Path(__file__).parent
sys.path.insert(0, str(_THIS))
from dxf_prototype import inspect_dxf  # noqa: E402


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No file path given."}))
        sys.exit(1)

    path = Path(sys.argv[1])
    if not path.is_file():
        print(json.dumps({"error": "File not found: %s" % path}))
        sys.exit(1)

    ext = path.suffix.lower()

    if ext == ".ifc":
        print(json.dumps({
            "error": (
                "IFC inspection is not yet available. "
                "The HI-owned IFC engine (AR-5..AR-8) is planned for Sprint S12. "
                "ifcopenshell is a prohibited reference-project library."
            )
        }))
        sys.exit(1)

    if ext == ".3dm":
        print(json.dumps({
            "error": (
                "3DM inspection is not yet available. "
                "The HI-owned 3DM codec (AR-9) is planned for Sprint S11. "
                "rhino3dm is a prohibited reference-project library."
            )
        }))
        sys.exit(1)

    if ext == ".dxf":
        try:
            result = inspect_dxf(path)
        except Exception as exc:  # noqa: BLE001
            print(json.dumps({"error": "DXF read failed: %s" % exc}))
            sys.exit(1)
        print(json.dumps(result))
        sys.exit(0)

    print(json.dumps({
        "error": (
            "Unsupported format '%s'. "
            "DXF inspection is available as a prototype; "
            "IFC and 3DM support arrives in Sprints S11–S12." % ext
        )
    }))
    sys.exit(1)


if __name__ == "__main__":
    main()
