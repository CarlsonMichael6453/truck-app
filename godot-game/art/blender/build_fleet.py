"""Rebuild the Godot truck fleet.

    blender --background --python godot-game/art/blender/build_fleet.py
    blender --background --python godot-game/art/blender/build_fleet.py -- ridgehaul-summit

Previews land in godot-game/art/blender/previews when TRUCK_RENDER=1.
GLBs land in godot-game/models/trucks.
"""

from __future__ import annotations

import json
import os
import sys
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[2]
sys.path.insert(0, str(ROOT))

from lib_truck import export_truck  # noqa: E402


def _load(truck_id: str):
    name = truck_id.replace("-", "_")
    path = ROOT / "trucks" / f"{name}.py"
    scope: dict = {"__file__": str(path), "__name__": name}
    exec(path.read_text(), scope)
    return scope["SPEC"]


def main() -> None:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    only = argv[0] if argv else os.environ.get("TRUCK_ONLY", "")
    render = os.environ.get("TRUCK_RENDER", "0") == "1"
    out_dir = Path(os.environ.get("TRUCK_OUT", str(REPO / "godot-game" / "models" / "trucks")))
    preview = ROOT / "previews" if render else None
    ids = sorted(p.stem.replace("_", "-") for p in (ROOT / "trucks").glob("*.py"))
    if only:
        ids = [truck_id for truck_id in ids if truck_id == only or truck_id.startswith(only)]
    counts = {}
    failed = []
    for truck_id in ids:
        try:
            spec = _load(truck_id)
            counts[truck_id] = export_truck(spec, out_dir / f"{truck_id}.glb", preview)
        except Exception:
            failed.append(truck_id)
            traceback.print_exc()
    (ROOT / "tri_counts.json").write_text(json.dumps(counts, indent=2) + "\n")
    print("counts", counts)
    if failed:
        raise SystemExit(f"failed: {failed}")


if __name__ == "__main__":
    main()
