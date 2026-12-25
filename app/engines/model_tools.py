#!/usr/bin/env python3
"""HI model tools engine — partial availability.

IFC AND 3DM: not yet available.
  ``ifcopenshell`` and ``rhino3dm`` are prohibited reference-project
  dependencies (see docs/ORIGINALITY_DEPENDENCY_AUDIT.md). HI-owned IFC and
  3DM engines are planned for Sprints S11–S12.

DXF: prototype writer and takeoff available.
  The DXF writer (``create_dxf``) and quantity-takeoff reader
  (``takeoff_dxf``) in ``dxf_prototype.py`` are HI-authored and use only the
  Python standard library. They are preserved here as prototypes for the
  Sprint S11 DXF engine.

  KNOWN DEFECT — DXF writer zero-length lines
  The ``create_dxf`` function writes one zero-length LINE per wall bay (the
  fourth panel segment has identical start and end coordinates). This defect
  is recorded in ``dxf_prototype.py`` and in
  ``docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md``. HI does not claim full
  DXF write capability in the current prototype.

The ``create_model`` and ``model_takeoff`` Tauri commands that called this
script were removed in Sprint S0. This script is kept as a runnable CLI
prototype so the DXF routines can be tested directly:

    python model_tools.py create --kind dxf --output drawing.dxf --spec '{}'
    python model_tools.py takeoff --input drawing.dxf
"""
import json
import sys
from pathlib import Path

_THIS = Path(__file__).parent
sys.path.insert(0, str(_THIS))
from dxf_prototype import create_dxf, takeoff_dxf  # noqa: E402

_UNAVAILABLE_IFC = (
    "IFC creation and takeoff are not yet available. "
    "The HI-owned IFC engine (AR-5..AR-8) is planned for Sprint S12. "
    "ifcopenshell is a prohibited reference-project library."
)
_UNAVAILABLE_3DM = (
    "3DM creation and takeoff are not yet available. "
    "The HI-owned 3DM codec (AR-9) is planned for Sprint S11. "
    "rhino3dm is a prohibited reference-project library."
)


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="HI model tools prototype CLI.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_create = sub.add_parser("create", help="Create a model file.")
    p_create.add_argument("--kind", required=True, help="ifc | 3dm | dxf")
    p_create.add_argument("--output", required=True, help="Output file path.")
    p_create.add_argument("--spec", default="{}", help="JSON spec object.")

    p_takeoff = sub.add_parser("takeoff", help="Quantity takeoff from a model file.")
    p_takeoff.add_argument("--input", required=True, help="Input file path.")

    args = parser.parse_args()

    if args.command == "create":
        kind = args.kind.lower()
        try:
            spec = json.loads(args.spec) if args.spec else {}
        except json.JSONDecodeError:
            print(json.dumps({"error": "Invalid JSON spec."}))
            sys.exit(1)

        if kind == "ifc":
            print(json.dumps({"error": _UNAVAILABLE_IFC}))
            sys.exit(1)
        if kind == "3dm":
            print(json.dumps({"error": _UNAVAILABLE_3DM}))
            sys.exit(1)
        if kind == "dxf":
            try:
                result = create_dxf(args.output, spec)
            except Exception as exc:  # noqa: BLE001
                print(json.dumps({"error": "DXF write failed: %s" % exc}))
                sys.exit(1)
            print(json.dumps(result))
            sys.exit(0)

        print(json.dumps({"error": "Unsupported kind '%s'. Use dxf." % kind}))
        sys.exit(1)

    if args.command == "takeoff":
        lower = args.input.lower()
        if lower.endswith(".ifc"):
            print(json.dumps({"error": _UNAVAILABLE_IFC}))
            sys.exit(1)
        if lower.endswith(".3dm"):
            print(json.dumps({"error": _UNAVAILABLE_3DM}))
            sys.exit(1)
        if lower.endswith(".dxf"):
            try:
                result = takeoff_dxf(args.input)
            except Exception as exc:  # noqa: BLE001
                print(json.dumps({"error": "DXF takeoff failed: %s" % exc}))
                sys.exit(1)
            print(json.dumps(result))
            sys.exit(0)

        print(json.dumps({
            "error": (
                "Unsupported format for takeoff. "
                "DXF takeoff is available; IFC and 3DM arrive in Sprints S11–S12."
            )
        }))
        sys.exit(1)


if __name__ == "__main__":
    main()
