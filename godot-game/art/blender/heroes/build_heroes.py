"""Hand-modeled hero bodies for the Godot garage.

    blender --background --python godot-game/art/blender/heroes/build_heroes.py
    blender --background --python godot-game/art/blender/heroes/build_heroes.py -- ridgehaul-crest

Ridgehaul Crest follows a modern full-size crew-cab half-ton. Fieldstone
Ledger follows a 1973–87 square-body stepside. Dimensions are the class
targets in art/REFERENCES.md. Grilles, lamps, and badges are original.
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))

from lib_geom import export_glb, tri_count, tube  # noqa: E402
from lib_hero import (  # noqa: E402
    V,
    clamp,
    arch_weight,
    bounds_of,
    build_lod,
    door_channel,
    emit_grid,
    empty,
    fender_top,
    finish,
    half_width,
    insert_seams,
    lathe,
    lerp,
    loop_ring,
    mirror_x,
    palette,
    prepare,
    reset_scene,
    sample_zs,
    side_column,
    smoothstep,
)

REPO = HERE.parents[3]
OUT = REPO / "godot-game" / "models" / "trucks"


CREST = {
    "id": "ridgehaul-crest",
    "family": "modern",
    "wheelbase": 3.69,
    "track": 1.70,
    "front_over": 0.96,
    "rear_over": 1.20,
    "width": 2.02,
    "clearance": 0.23,
    "belt": 1.06,
    "roof": 1.90,
    "cab_front": 1.28,
    "cab_rear": -1.10,
    "nose_scale": 0.98,
    "flare": 0.055,
    "crown": 0.11,
    "bulge": 0.07,
    "rake": 0.72,
    "bed": "styleside",
}

LEDGER = {
    "id": "fieldstone-ledger",
    "family": "square",
    "wheelbase": 2.98,
    "track": 1.62,
    "front_over": 0.74,
    "rear_over": 1.05,
    "width": 1.98,
    "clearance": 0.22,
    "belt": 1.10,
    "roof": 1.74,
    "cab_front": 1.12,
    "cab_rear": -0.62,
    "nose_scale": 0.99,
    "flare": 0.035,
    "crown": 0.016,
    "bulge": 0.004,
    "rake": 0.12,
    "bed": "stepside",
}


def _door_span(spec: dict) -> tuple[float, float]:
    z0 = spec["cab_rear"] + 0.06
    z1 = min(spec["cab_front"] - 0.08, spec["axle_f"] - 0.52)
    if z1 - z0 < 0.7:
        z1 = z0 + 0.75
    return z0, z1


def _style(spec: dict) -> dict:
    spec = prepare(spec)
    if spec["family"] == "modern":
        # Crew cab: two doors a side, with a B-pillar between the windows.
        z_back = spec["cab_rear"] + 0.05
        z_front = spec["cab_front"] - 0.10
        mid = (z_back + z_front) * 0.5
        spans = [(z_back, mid - 0.04), (mid + 0.04, z_front)]
        seams = [z_back, mid - 0.04, mid + 0.04, z_front]
    else:
        z0, z1 = _door_span(spec)
        spans = [(z0, z1)]
        seams = [z0, z1]
    spec["door_spans"] = spans
    spec["door_z"] = spans[0][0], spans[-1][1]
    spec["door_seams"] = seams
    spec["bed_floor"] = spec["clearance"] + (0.36 if spec["family"] == "modern" else 0.34)
    # Styleside bed wall is about 9 cm, not a paper edge. Stepside stays narrow.
    spec["inner_half"] = spec["half"] - 0.09 if spec["bed"] == "styleside" else spec["half"] * 0.70
    return spec


def build_sides(spec: dict, mats: dict, bounds) -> list:
    # Square-body rocker stops at the cab so the pontoon can sit behind a gap.
    z0 = spec["cab_rear"] + 0.05 if spec["family"] == "square" else spec["tail"] + 0.04
    # Square-body front fender is its own closed shell, so the door skin stops at the cab.
    z1 = spec["axle_f"] - 0.5 if spec["family"] == "square" else spec["nose"] - 0.015
    zs = insert_seams(sample_zs(spec, z0, z1, 0.105 if spec["family"] == "modern" else 0.098), spec["door_seams"])
    rows = [side_column(spec, z) for z in zs]
    door_channel(rows, zs, spec)
    made = []
    for side, name in ((1.0, "FenderR"), (-1.0, "FenderL")):
        grid = rows if side > 0 else mirror_x(rows)
        obj = emit_grid(name, _transpose(grid), mats["paint"], crease_rows=())
        made.append(finish(obj, (side, 0.2, 0.0), thickness=0.028, bevel=0.0, bounds=bounds))
    if spec["family"] == "square":
        made.extend(build_pontoon(spec, mats, bounds))
        made.extend(build_front_fender(spec, mats, bounds))
    return [o for o in made if o]


def build_pontoon(spec: dict, mats: dict, bounds) -> list:
    """Rounded stepside fender with a wheel opening, thickness, and a gap ahead of the cab."""
    made = []
    axle = float(spec["axle_r"])
    z0 = axle + 0.62
    z1 = axle - 0.55
    inner = float(spec["inner_half"]) + 0.008
    bulge_max = max(0.18, spec["track_h"] + 0.16 - inner)
    y_top = spec["belt"] - 0.02
    nu, nv = 16, 8
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for j in range(nv):
            v = j / (nv - 1)
            row = []
            for i in range(nu):
                u = i / (nu - 1)
                z = lerp(z0, z1, u)
                span = math.sin(u * math.pi) ** 0.75
                dz = abs(z - axle)
                opening = math.cos(math.pi * min(1.0, dz / 0.48)) * 0.22 if dz < 0.48 else 0.0
                y_lip = spec["clearance"] + 0.20 + max(0.0, opening)
                y = lerp(y_top, y_lip, v)
                # Top edge sits on the bed wall. The crown and the opening lip roll outward.
                reach = math.sin(min(1.0, v * 1.15) * math.pi * 0.5)
                bulge = bulge_max * max(0.05, span) * reach
                # Rolled lip: the last row turns back toward the tire.
                if v > 0.72:
                    tuck = (v - 0.72) / 0.28
                    bulge *= lerp(1.0, 0.42, tuck)
                    y -= 0.04 * tuck
                row.append(V(side * (inner + bulge), y, z))
            rows.append(row)
        obj = emit_grid(f"Pontoon{tag}", rows, mats["paint"])
        made.append(finish(obj, (side, 0.4, 0.0), thickness=0.032, bounds=bounds))
        for index, u in enumerate((0.28, 0.72)):
            bz = lerp(z0, z1, u)
            bolt = tube(
                f"PontoonBolt{tag}{index}",
                [(side * (inner - 0.006), y_top - 0.06, bz), (side * (inner + 0.016), y_top - 0.06, bz)],
                0.012,
                mats["chrome"],
                6,
            )
            made.append(finish(bolt, (side, 0.0, 0.0), bounds=bounds))
    # Step in the gap between the cab and the rear fender.
    z_cab = spec["cab_rear"] - 0.02
    z_pod = spec["axle_r"] + 0.62
    step_y = spec["clearance"] + 0.34
    step = [
        [V(-spec["half"] * 0.78, step_y, z_cab), V(spec["half"] * 0.78, step_y, z_cab)],
        [V(-spec["half"] * 0.72, step_y, z_pod), V(spec["half"] * 0.72, step_y, z_pod)],
    ]
    made.append(finish(emit_grid("CabStep", step, mats["paint"]), (0.0, 1.0, 0.0), thickness=0.016, bounds=bounds))
    return [o for o in made if o]


def build_front_fender(spec: dict, mats: dict, bounds) -> list:
    """Closed rounded front fender. The back edge meets the cab. The wheel opening is lined."""
    made = []
    axle = float(spec["axle_f"])
    z0 = spec["axle_f"] - 0.62
    z1 = spec["nose"] - 0.04
    inner = float(spec["half"]) * 0.72
    bulge_max = 0.36
    y_top = spec["belt"] - 0.012
    nu, nv = 14, 7
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for j in range(nv):
            v = j / (nv - 1)
            row = []
            for i in range(nu):
                u = i / (nu - 1)
                z = lerp(z0, z1, u)
                # Full at the wheel, tucked where it meets the cab and the nose.
                span = math.sin(u * math.pi) ** 0.7
                dz = abs(z - axle)
                opening = math.cos(math.pi * min(1.0, dz / 0.5)) * 0.2 if dz < 0.5 else 0.0
                y_lip = spec["clearance"] + 0.18 + max(0.0, opening)
                y = lerp(y_top, y_lip, v)
                reach = math.sin(min(1.0, v * 1.2) * math.pi * 0.5)
                bulge = bulge_max * max(0.2, span) * reach
                if v > 0.75:
                    tuck = (v - 0.75) / 0.25
                    bulge *= lerp(1.0, 0.4, tuck)
                    y -= 0.045 * tuck
                row.append(V(side * (inner + bulge), y, z))
            rows.append(row)
        obj = emit_grid(f"FrontFender{tag}", rows, mats["paint"])
        made.append(finish(obj, (side, 0.35, 0.2), thickness=0.032, bounds=bounds))
    return [o for o in made if o]


def _transpose(columns: list[list[Vector]]) -> list[list[Vector]]:
    """emit_grid wants rows of constant V. columns[u][v] -> rows[v][u]."""
    nv = len(columns[0])
    nu = len(columns)
    return [[columns[i][j] for i in range(nu)] for j in range(nv)]


def _hood_point(spec: dict, z: float, x: float) -> Vector:
    z0 = spec["cab_front"] + 0.02
    z1 = spec["nose"] - 0.07
    t = smoothstep(z0, z1, z)
    edge = lerp(spec["belt"] + 0.004, spec["clearance"] + (0.64 if spec["family"] == "modern" else 0.58) + 0.004, t)
    hw = max(0.05, half_width(spec, z, 0.0) - 0.006)
    nx = clamp(x / hw, -1.0, 1.0)
    crown = float(spec["crown"]) * (1.0 - nx * nx)
    bulge_z = lerp(z0, z1, 0.58)
    bulge = float(spec["bulge"]) * math.exp(-((z - bulge_z) / 0.30) ** 2) * (1.0 - nx * nx)
    # The edge sits about 4 mm above the fender. The crown stays in the middle.
    return V(x, edge + crown + bulge, z)


def build_hood(spec: dict, mats: dict, bounds):
    # The rear of the hood tucks under the cowl. The side edge stops 6 mm inside the fender.
    z0 = spec["cab_front"] - 0.012
    z1 = spec["nose"] - 0.055
    nu, nv = 22, 16
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(z0, z1, v)
        hw = max(0.2, half_width(spec, z, 0.0) - 0.006)
        row = []
        for i in range(nu):
            x = lerp(-hw, hw, i / (nu - 1))
            point = _hood_point(spec, z, x)
            if v < 0.1:
                point.y -= 0.003 * (1.0 - v / 0.1)
            # Two character lines so the hood is not a flat plank.
            nx = abs(x) / max(hw, 1e-4)
            if 0.28 < nx < 0.36 or 0.62 < nx < 0.70:
                point.y -= 0.008
            row.append(point)
        # Rolled hem on both edges. The return stays inside the opening, so the
        # 5 mm to the fender is open air you can see shadow through.
        left, right = row[0], row[-1]
        row.insert(0, V(left.x + 0.010, left.y - 0.010, left.z))
        row.insert(0, V(left.x + 0.006, left.y - 0.006, left.z))
        row.append(V(right.x, right.y - 0.006, right.z))
        row.append(V(right.x - 0.010, right.y - 0.010, right.z))
        rows.append(row)
    obj = emit_grid("Hood", rows, mats["paint"])
    hood = finish(obj, (0.0, 1.0, 0.2), smooth=1, bounds=bounds)
    return [hood] if hood else []


def build_roof(spec: dict, mats: dict, bounds):
    rake = float(spec["rake"]) * (spec["roof"] - spec["belt"])
    z_front = spec["cab_front"] - rake * 0.85
    z_back = spec["cab_rear"] + 0.04
    nu, nv = 16, 10
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(z_back, z_front, v)
        # Wider than the cab rail so the skin sits on the pillars instead of floating above a gap.
        hw = spec["half"] * (0.97 if spec["family"] == "modern" else 0.99)
        row = []
        for i in range(nu):
            x = lerp(-hw, hw, i / (nu - 1))
            nx = abs(x) / hw
            crown = float(spec["crown"]) * 1.15 * (1.0 - nx * nx)
            y = spec["roof"] - 0.018 + crown
            row.append(V(x, y, z))
        rows.append(row)
    obj = emit_grid("Roof", rows, mats["paint"], crease_rows=())
    return finish(obj, (0.0, 1.0, 0.0), smooth=1, bounds=bounds)


def _rear_window_box(spec: dict) -> tuple[float, float, float, float]:
    """Inset rear glass. Modern crew cab is a small slider. Square-body is a modest rounded pane."""
    if spec["family"] == "modern":
        return -0.26, 0.26, spec["belt"] + 0.34, spec["belt"] + 0.50
    return -0.52, 0.52, spec["belt"] + 0.08, spec["belt"] + 0.46


def build_greenhouse(spec: dict, mats: dict, bounds) -> list:
    """Cab sides from the belt to the roof, with a thick A-pillar and an open window."""
    made = []
    rake = float(spec["rake"]) * (spec["roof"] - spec["belt"])
    z0 = spec["cab_rear"] - 0.01
    z1 = spec["cab_front"] - 0.02
    y0 = spec["belt"] - 0.01
    y1 = spec["roof"] - 0.012
    spans = spec["door_spans"]
    y_win0 = spec["belt"] + 0.045
    y_win1 = spec["roof"] - 0.11
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        nu, nv = 18, 10
        rows = []
        for j in range(nv):
            v = j / (nv - 1)
            y = lerp(y0, y1, v)
            # The A-pillar leans back with the rake, and the section is thicker than a ribbon.
            row = []
            for i in range(nu):
                u = i / (nu - 1)
                z = lerp(z0, z1, u)
                lean = smoothstep(0.55, 1.0, u) * rake * v * 0.85
                hw = half_width(spec, z, 0.0) * lerp(0.995, 0.93, v)
                # Pillar thickness: the front two columns step forward and inward.
                x = side * hw
                zz = z - lean
                if u > 0.82:
                    x -= side * 0.02 * ((u - 0.82) / 0.18)
                    zz += 0.018 * ((u - 0.82) / 0.18) * (1.0 - v)
                row.append(V(x, y, zz))
            rows.append(row)

        def _window(i, j, nu=nu, nv=nv, spans=spans):
            u = (i + 0.5) / nu
            v = (j + 0.5) / nv
            y = lerp(y0, y1, v)
            z = lerp(z0, z1, u)
            in_door = any(a + 0.05 < z < b - 0.045 for a, b in spans)
            return in_door and y_win0 < y < y_win1

        obj = emit_grid(f"Cab{tag}", rows, mats["paint"], skip=_window, crease_rows=(0, nv - 2))
        cab = finish(obj, (side, 0.3, 0.2), thickness=0.012, bounds=bounds)
        _lift_cavity(cab, 0.92)
        made.append(cab)
    # Full-width cab back, flush with the bed. The window is a hole in the panel.
    wall = []
    z = spec["cab_rear"] + 0.01
    nu, nv = 16, 12
    y_lo = spec["bed_floor"] + 0.02
    y_hi = spec["roof"] - 0.02
    wx0, wx1, wy0, wy1 = _rear_window_box(spec)
    for j in range(nv):
        y = lerp(y_lo, y_hi, j / (nv - 1))
        row = []
        above = 0.0
        if y > spec["belt"]:
            above = (y - spec["belt"]) / max(0.2, spec["roof"] - spec["belt"])
        hw = half_width(spec, z, 0.0) * lerp(0.995, 0.90, above)
        for i in range(nu):
            x = lerp(-hw, hw, i / (nu - 1))
            row.append(V(x, y, z))
        wall.append(row)

    def _rear_hole(i, j, nu=nu, nv=nv):
        y = lerp(y_lo, y_hi, (j + 0.5) / (nv - 1))
        above = 0.0
        if y > spec["belt"]:
            above = (y - spec["belt"]) / max(0.2, spec["roof"] - spec["belt"])
        hw = half_width(spec, z, 0.0) * lerp(0.995, 0.90, above)
        x = lerp(-hw, hw, (i + 0.5) / (nu - 1))
        return wx0 < x < wx1 and wy0 < y < wy1

    made.append(finish(emit_grid("CabBack", wall, mats["paint"], skip=_rear_hole), (0.0, 0.0, -1.0), thickness=0.008, bounds=bounds))
    return [o for o in made if o]


def build_doors(spec: dict, mats: dict, bounds) -> list:
    made = []
    y0 = spec["clearance"] + 0.09
    y1 = spec["roof"] - 0.06
    y_win0 = spec["belt"] + 0.055
    y_win1 = spec["roof"] - 0.12
    spans = list(enumerate(spec["door_spans"]))
    nu, nv = 12, 14
    for index, (z0, z1) in spans:
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            rows = []
            for j in range(nv):
                v = j / (nv - 1)
                y = lerp(y0, y1, v)
                row = []
                for i in range(nu):
                    u = i / (nu - 1)
                    z = lerp(z0 + 0.012, z1 - 0.012, u)
                    edge_t = min(u, 1.0 - u, v, 1.0 - v)
                    hem = smoothstep(0.0, 0.08, edge_t)
                    hx = half_width(spec, z, 0.0) + 0.008
                    x = side * hx
                    x -= side * (1.0 - hem) * 0.008
                    x += side * 0.01 * math.sin(u * math.pi) * math.sin(v * math.pi)
                    yy = y
                    if 0.38 < v < 0.48:
                        yy -= 0.014 if spec["family"] == "square" else 0.006
                        x += side * (0.012 if spec["family"] == "square" else 0.004)
                    if 0.22 < v < 0.34 and 0.62 < u < 0.84:
                        x -= side * 0.01
                    row.append(V(x, yy, z))
                rows.append(row)

            def _window(i, j, nu=nu, nv=nv):
                u = i / max(1, nu - 2)
                v = j / max(1, nv - 2)
                y = lerp(y0, y1, v)
                return y_win0 < y < y_win1 and 0.08 < u < 0.92

            obj = emit_grid(f"Door{tag}{index}", rows, mats["paint"], skip=_window, crease_rows=(5,))
            door = finish(obj, (side, 0.1, 0.0), thickness=0.012, bounds=bounds)
            _lift_cavity(door, 0.94)
            made.append(door)
            hz = lerp(z0, z1, 0.7)
            hy = spec["belt"] - 0.06
            hx = half_width(spec, hz, 0.0)
            bar = tube(
                f"Handle{tag}{index}",
                [(side * (hx + 0.01), hy, hz - 0.04), (side * (hx + 0.018), hy, hz), (side * (hx + 0.01), hy, hz + 0.04)],
                0.008,
                mats["chrome"],
                4,
            )
            made.append(finish(bar, (side, 0.0, 0.0), bounds=bounds))
    return [o for o in made if o]


def build_glass(spec: dict, mats: dict, bounds) -> list:
    made = []
    rake = float(spec["rake"]) * (spec["roof"] - spec["belt"])
    nu, nv = 18, 10
    rows = []
    y_base = spec["belt"] + 0.03
    y_top = spec["roof"] - 0.05
    skin = half_width(spec, spec["cab_front"] - 0.02, 0.0)
    for j in range(nv):
        v = j / (nv - 1)
        y = lerp(y_base, y_top, v)
        # Follow the cab's rake and stay a few centimetres behind the front skin.
        lean = v * rake * 0.8
        # Sit the pane well behind the cab skin. The center bows back, not forward.
        z = spec["cab_front"] - 0.09 - lean
        hw = skin * lerp(0.82, 0.66, v)
        row = []
        for i in range(nu):
            x = lerp(-hw, hw, i / (nu - 1))
            nx = 1.0 - (x / max(hw, 1e-4)) ** 2
            # Compound bow: the middle of the pane comes toward the nose, the corners stay in the pillars.
            row.append(V(x, y, z + 0.012 * nx))
        rows.append(row)
    made.append(finish(emit_grid("GlassWindshield", rows, mats["glass"]), (0.0, 0.2, 1.0), bounds=bounds))
    # Black ceramic frit, a band on the glass just inside the rubber.
    frit = []
    for src, sign in ((rows[0], 1.0), (rows[-1], -1.0)):
        band = []
        for scale in (1.0, 0.9):
            band.append([
                V(p.x * lerp(1.0, 0.86, 1.0 - scale), p.y + sign * 0.016 * (1.0 - scale), p.z + 0.003)
                for p in src
            ])
        frit.append(emit_grid("Frit", band, mats["plastic"]))
    side_band = []
    for row in rows:
        edge = row[-1]
        side_band.append([
            V(edge.x, edge.y, edge.z + 0.003),
            V(edge.x - 0.018, edge.y, edge.z + 0.003),
        ])
    frit.append(emit_grid("FritSide", side_band, mats["plastic"]))
    side_band_l = []
    for row in rows:
        edge = row[0]
        side_band_l.append([
            V(edge.x + 0.018, edge.y, edge.z + 0.003),
            V(edge.x, edge.y, edge.z + 0.003),
        ])
    frit.append(emit_grid("FritSideL", side_band_l, mats["plastic"]))
    for piece in frit:
        if piece:
            made.append(finish(piece, (0.0, 0.2, 1.0), bounds=bounds))
    # Pillars run from inside the glass to the cab skin, and sit in front of the pane.
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        band = []
        for row in rows:
            point = row[0] if side < 0.0 else row[-1]
            v = 0.0 if abs(rows[-1][0].y - rows[0][0].y) < 1e-4 else (point.y - rows[0][0].y) / (rows[-1][0].y - rows[0][0].y)
            # About 7 cm of visible pillar, round in section, not a slab out to the door.
            inner = V(point.x - side * 0.008, point.y, point.z + 0.008)
            mid = V(point.x + side * 0.016, point.y, point.z + 0.016)
            outer = V(point.x + side * 0.032, point.y, point.z + 0.006)
            band.append([inner, mid, outer])
        made.append(finish(emit_grid(f"Apillar{tag}", band, mats["paint"]), (side, 0.2, 0.6), thickness=0.008, bounds=bounds))
    header = []
    for row in (rows[-3], rows[-1]):
        header.append([V(p.x, p.y + 0.016, p.z + 0.045) for p in row])
    made.append(finish(emit_grid("Header", header, mats["paint"]), (0.0, 1.0, 0.4), bounds=bounds))
    # Cowl bridges the hood shut to the glass, so the windshield is seated instead of floating.
    cowl = []
    for j in range(4):
        v = j / 3
        y = lerp(spec["belt"] + 0.012, y_base + 0.012, v)
        z = lerp(spec["cab_front"] + 0.028, spec["cab_front"] - 0.08, v)
        hw = half_width(spec, spec["cab_front"], 0.0) * 0.94
        cowl.append([V(-hw, y, z), V(hw, y, z)])
    made.append(finish(emit_grid("Cowl", cowl, mats["paint"]), (0.0, 0.5, 1.0), smooth=1, bounds=bounds))
    # Gasket, a hair larger, sitting on the body side of the glass.
    gasket = []
    for j, row in enumerate(rows):
        if j not in (0, 1, len(rows) - 2, len(rows) - 1) and False:
            continue
        gasket.append([V(p.x * 1.04, p.y, p.z - 0.008) for p in row])
    # Only the perimeter reads; a full sheet behind the glass would z-fight. Build a frame from four strips.
    made.append(_frame("Gasket", rows, mats["rubber"], 0.012, bounds))
    # Rear glass sits inside the cab-back hole, a few millimetres into the cab.
    wx0, wx1, wy0, wy1 = _rear_window_box(spec)
    back = []
    for j in range(6):
        v = j / 5
        y = lerp(wy0 + 0.012, wy1 - 0.012, v)
        row = []
        for i in range(8):
            u = i / 7
            x = lerp(wx0 + 0.012, wx1 - 0.012, u)
            corner = min(u, 1.0 - u, v, 1.0 - v)
            pull = 0.0 if corner > 0.16 else (0.16 - corner) * (0.55 if spec["family"] == "square" else 0.22)
            row.append(V(x * (1.0 - pull), y, spec["cab_rear"] + 0.022))
        back.append(row)
    made.append(finish(emit_grid("GlassRear", back, mats["glass"]), (0.0, 0.1, -1.0), bounds=bounds))
    made.append(_window_seal("RearSeal", wx0, wx1, wy0, wy1, spec["cab_rear"] + 0.006, mats["rubber"], bounds))
    if spec["family"] == "modern":
        # Center bar so the pane reads as a slider, not one sheet of glass.
        bar = [
            [V(-0.012, wy0 + 0.01, spec["cab_rear"] + 0.018), V(0.012, wy0 + 0.01, spec["cab_rear"] + 0.018)],
            [V(-0.012, wy1 - 0.01, spec["cab_rear"] + 0.018), V(0.012, wy1 - 0.01, spec["cab_rear"] + 0.018)],
        ]
        made.append(finish(emit_grid("RearSlider", bar, mats["plastic"]), (0.0, 0.0, -1.0), thickness=0.008, bounds=bounds))
    for index, (z0, z1) in enumerate(spec["door_spans"]):
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            glass = []
            y_win0 = spec["belt"] + 0.07
            y_win1 = spec["roof"] - 0.14
            hx = half_width(spec, (z0 + z1) * 0.5, 0.0) + 0.002
            for j in range(5):
                y = lerp(y_win0, y_win1, j / 4)
                row = []
                for i in range(8):
                    z = lerp(z0 + 0.04, z1 - 0.04, i / 7)
                    row.append(V(side * (hx - 0.004), y, z))
                glass.append(row)
            made.append(finish(emit_grid(f"GlassDoor{tag}{index}", glass, mats["glass"]), (side, 0.0, 0.0), bounds=bounds))
    return [o for o in made if o]


def _window_seal(name, x0, x1, y0, y1, z, mat, bounds):
    """Thick rubber surround. Four bands so the pane reads as glass in a gasket."""
    t = 0.022
    bands = [
        [[V(x0 - t, y0 - t, z), V(x1 + t, y0 - t, z)], [V(x0 - t, y0 + 0.008, z), V(x1 + t, y0 + 0.008, z)]],
        [[V(x0 - t, y1 - 0.008, z), V(x1 + t, y1 - 0.008, z)], [V(x0 - t, y1 + t, z), V(x1 + t, y1 + t, z)]],
        [[V(x0 - t, y0, z), V(x0 + 0.012, y0, z)], [V(x0 - t, y1, z), V(x0 + 0.012, y1, z)]],
        [[V(x1 - 0.012, y0, z), V(x1 + t, y0, z)], [V(x1 - 0.012, y1, z), V(x1 + t, y1, z)]],
    ]
    objs = []
    for band in bands:
        piece = emit_grid(name, band, mat)
        if piece is not None:
            objs.append(piece)
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], selected_objects=objs, selected_editable_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return finish(obj, (0.0, 0.0, -1.0), thickness=0.01, bounds=bounds)


def _frame(name, rows, mat, inset, bounds):
    """A thin border following the outer loop of a grid, for the windshield gasket."""
    if not rows:
        return None
    top = rows[-1]
    bot = rows[0]
    strips = []
    for src, sign in ((bot, 1.0), (top, -1.0)):
        band = []
        for scale in (1.0, 0.9):
            band.append([V(p.x * lerp(1.0, 0.92, 1.0 - scale), p.y + sign * inset * (1.0 - scale), p.z) for p in src])
        strips.append(emit_grid(name, band, mat))
    # Join later by leaving them separate if emit worked. Return the first and hope finish on a joined mesh.
    objs = [o for o in strips if o]
    if not objs:
        return None
    if len(objs) == 1:
        return finish(objs[0], (0.0, 0.0, 1.0), thickness=0.004, bevel=0.0, bounds=bounds)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], selected_objects=objs, selected_editable_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return finish(obj, (0.0, 0.0, 1.0), thickness=0.004, bevel=0.0, bounds=bounds)


def build_fascia(spec: dict, mats: dict, bounds) -> list:
    made = []
    nose = spec["nose"] - 0.01
    # The bumper's back face is about 3cm ahead of the socket. Park the clip just behind that.
    face_z = spec["bumper_z"] + 0.012
    y_lo = spec["clearance"] + 0.34
    y_hi = spec["clearance"] + (0.70 if spec["family"] == "modern" else 0.66)
    hw = spec["half"] * float(spec["nose_scale"]) * 0.96
    nu, nv = 26, 12
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        y = lerp(y_lo, y_hi, v)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            x = u * hw
            # Plan-view crown, and a recess where the grille and lamps sit.
            z = face_z - 0.04 * (abs(u) ** 1.6) - 0.012 * ((v - 0.5) ** 2)
            grille = abs(u) < 0.42 and 0.18 < v < 0.78
            lamp_u = 0.62
            lamp = abs(abs(u) - lamp_u) < 0.12 and abs(v - 0.62) < 0.16
            if grille or lamp:
                z -= 0.04 * (1.0 - max(abs(u) / 0.42, 0.0) if grille and not lamp else 0.0)
                if lamp:
                    du = (abs(u) - lamp_u) / 0.12
                    dv = (v - 0.62) / 0.16
                    z -= 0.035 * max(0.0, 1.0 - du * du - dv * dv)
            row.append(V(x, y, z))
        rows.append(row)

    def _holes(i, j, nu=nu, nv=nv):
        u = i / max(1, nu - 2)
        v = j / max(1, nv - 2)
        if spec["family"] == "modern":
            grille = 0.32 < u < 0.68 and 0.22 < v < 0.74
            lamp = (u < 0.22 or u > 0.78) and 0.48 < v < 0.78 and abs(u - 0.5) > 0.28
            # Rectangular openings, not the whole corner.
            lamp = (0.08 < u < 0.24 or 0.76 < u < 0.92) and 0.46 < v < 0.80
            return grille or lamp
        grille = 0.28 < u < 0.72 and 0.28 < v < 0.70
        lamp = (0.08 < u < 0.22 or 0.78 < u < 0.92) and 0.40 < v < 0.72
        return grille or lamp

    fascia = emit_grid("Fascia", rows, mats["paint"], skip=_holes)
    made.append(finish(fascia, (0.0, 0.0, 1.0), smooth=0, bounds=bounds))
    # Valence behind the bolt-on bumper, so the bar has a face to sit against.
    val = []
    for j in range(5):
        y = lerp(spec["clearance"] + 0.02, spec["clearance"] + 0.36, j / 4)
        row = []
        for i in range(18):
            u = lerp(-1.0, 1.0, i / 17)
            x = u * hw * 0.98
            z = spec["bumper_z"] - 0.01 - 0.05 * (abs(u) ** 1.4)
            row.append(V(x, y, z))
        val.append(row)
    made.append(finish(emit_grid("BumperValence", val, mats["paint"]), (0.0, 0.0, 1.0), smooth=1, bounds=bounds))
    # Top face of the bumper, plus two tow-hook pockets.
    cap_y = spec["clearance"] + 0.34
    top = [
        [V(-hw * 0.92, cap_y, spec["bumper_z"] - 0.06), V(hw * 0.92, cap_y, spec["bumper_z"] - 0.06)],
        [V(-hw * 0.88, cap_y, spec["bumper_z"] + 0.02), V(hw * 0.88, cap_y, spec["bumper_z"] + 0.02)],
    ]
    made.append(finish(emit_grid("BumperTop", top, mats["paint"]), (0.0, 1.0, 0.2), thickness=0.012, bounds=bounds))
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        hook = emit_grid(
            f"TowHook{tag}",
            [
                [V(side * hw * 0.22, spec["clearance"] + 0.08, spec["bumper_z"] - 0.02), V(side * hw * 0.38, spec["clearance"] + 0.08, spec["bumper_z"] - 0.02)],
                [V(side * hw * 0.22, spec["clearance"] + 0.18, spec["bumper_z"] - 0.04), V(side * hw * 0.38, spec["clearance"] + 0.18, spec["bumper_z"] - 0.04)],
            ],
            mats["plastic"],
        )
        made.append(finish(hook, (0.0, 0.0, 1.0), thickness=0.02, bounds=bounds))
    made.extend(_grille(spec, mats, face_z, hw, y_lo, y_hi, bounds))
    made.extend(_lamps(spec, mats, face_z, hw, bounds))
    return [o for o in made if o]


def _grille(spec, mats, face_z, hw, y_lo, y_hi, bounds) -> list:
    made = []
    if spec["family"] == "modern":
        gx, gy0, gy1 = hw * 0.46, y_lo + 0.04, y_hi - 0.16
        slats = 6
        depth = 0.025
    else:
        gx, gy0, gy1 = hw * 0.62, y_lo + 0.02, y_hi - 0.02
        slats = 4
        depth = 0.016
    z_back = face_z - (0.05 if spec["family"] == "modern" else 0.04)
    back = emit_grid(
        "GrilleBack",
        [
            [V(-gx, gy0, z_back), V(gx, gy0, z_back)],
            [V(-gx, gy1, z_back), V(gx, gy1, z_back)],
        ],
        mats["plastic"],
    )
    made.append(finish(back, (0.0, 0.0, 1.0), thickness=0.004, bevel=0.0, bounds=bounds))
    for index in range(slats):
        t = index / max(1, slats - 1)
        y = lerp(gy0 + 0.012, gy1 - 0.012, t)
        bar = []
        thick = 0.008 if spec["family"] == "modern" else 0.014
        for j, yy in enumerate((y - thick, y - thick * 0.2, y + thick * 0.2, y + thick)):
            row = []
            for i in range(12):
                u = lerp(-1.0, 1.0, i / 11)
                x = u * gx * 0.94
                z = face_z - depth - 0.004 * (j / 3)
                row.append(V(x, yy, z))
            bar.append(row)
        made.append(finish(emit_grid("Grille", bar, mats["chrome"]), (0.0, 0.0, 1.0), thickness=0.0, bevel=0.0008, bounds=bounds))
    if spec["family"] == "modern":
        # Body-color bar on the fascia, 2.5 cm in front of the slats.
        frame = 0.018
        for name, row_a, row_b in (
            ("GrilleFrameT", [V(-gx - frame, gy1, face_z), V(gx + frame, gy1, face_z)], [V(-gx - frame, gy1 + frame, face_z), V(gx + frame, gy1 + frame, face_z)]),
            ("GrilleFrameB", [V(-gx - frame, gy0 - frame, face_z), V(gx + frame, gy0 - frame, face_z)], [V(-gx - frame, gy0, face_z), V(gx + frame, gy0, face_z)]),
        ):
            made.append(finish(emit_grid(name, [row_a, row_b], mats["paint"]), (0.0, 0.0, 1.0), thickness=0.008, bounds=bounds))
    # Surround.
    # Four straight bars, not a closed tube. A closed spline twists the bevel into a ribbon.
    bezel = 0.018 if spec["family"] == "square" else 0.01
    zf = face_z if spec["family"] == "modern" else face_z - 0.012
    for bar in (
        [(-gx, gy0, zf), (gx, gy0, zf)],
        [(-gx, gy1, zf), (gx, gy1, zf)],
        [(-gx, gy0, zf), (-gx, gy1, zf)],
        [(gx, gy0, zf), (gx, gy1, zf)],
    ):
        made.append(finish(tube("Grille", bar, bezel, mats["chrome"], 3), (0.0, 0.0, 1.0), bounds=bounds))
    badge_y = gy1 + 0.03
    badge = emit_grid(
        "Badge",
        [
            [V(-0.04, badge_y, zf + 0.004), V(0.04, badge_y, zf + 0.004)],
            [V(-0.015, badge_y + 0.045, zf + 0.008), V(0.015, badge_y + 0.045, zf + 0.008)],
        ],
        mats["chrome"],
    )
    made.append(finish(badge, (0.0, 0.0, 1.0), bevel=0.002, bounds=bounds))
    return [o for o in made if o]


def _face_panel(spec, mats, bounds):
    """Flat fascia so the nose is a face with openings, not an open cave."""
    modern = spec["family"] == "modern"
    header = 1.25 if modern else float(spec["belt"]) + 0.01
    y0 = 0.50 if modern else 0.46
    z = spec["nose"] - 0.012
    hw = spec["half"] * 0.97
    nu, nv = 12, 8
    rows = []
    for j in range(nv):
        y = lerp(y0, header, j / (nv - 1))
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            side_u = abs(u * 2.0 - 1.0)
            x = lerp(-hw, hw, u)
            zz = z
            # Tuck the corners into the fender. A square slab was reading as a wing.
            if side_u > 0.55:
                t = (side_u - 0.55) / 0.45
                x *= 1.0 - 0.28 * t
                zz -= 0.09 * t
            row.append(V(x, y, zz))
        rows.append(row)

    def _open(i, j, nu=nu, nv=nv):
        u = (i + 0.5) / max(1, nu - 1)
        v = (j + 0.5) / max(1, nv - 1)
        if modern:
            # Tall grille opening with the lamps in the top corners, and a frame left around both.
            return (0.24 < u < 0.76 and 0.06 < v < 0.72) or ((0.05 < u < 0.22 or 0.78 < u < 0.95) and 0.72 < v < 0.96)
        return (0.16 < u < 0.84 and 0.18 < v < 0.76) or ((0.03 < u < 0.15 or 0.85 < u < 0.97) and 0.40 < v < 0.78)

    panel = emit_grid("Fascia", rows, mats["paint"], skip=_open)
    return finish(panel, (0.0, 0.0, 1.0), thickness=0.012, bevel=0.003, bounds=bounds)


def _nose_bumper(spec, mats, bounds) -> list:
    """A bar on the fascia plane, overlapping the panel so the front silhouette is one piece."""
    from lib_hero import emit_grid, finish

    y0 = float(spec["clearance"]) + 0.05
    y1 = 0.54
    hw = float(spec["half"]) * 0.82
    rows = []
    for j in range(5):
        y = lerp(y0, y1, j / 4)
        row = []
        for i in range(15):
            u = lerp(-1.0, 1.0, i / 14)
            end = abs(u)
            # Ends narrower and further back, so they meet the fender instead of sticking out.
            row.append(V(u * hw * (1.0 - 0.08 * end), y, spec["nose"] - 0.02 - 0.05 * end * end))
        rows.append(row)
    bar = finish(emit_grid("NoseBumper", rows, mats["paint"]), (0.0, 0.0, 1.0), thickness=0.018, bevel=0.003, bounds=bounds)
    return [bar] if bar else []


def _square_bumper(spec, mats, face_z, hw, bounds) -> list:
    """Chrome front bar and amber signals for the square-body face."""
    made = []
    y0, y1 = 0.34, 0.50
    z = face_z - 0.004
    bar = []
    for j in range(3):
        y = lerp(y0, y1, j / 2)
        bar.append([V(lerp(-hw * 0.98, hw * 0.98, i / 14), y, z) for i in range(15)])
    made.append(finish(emit_grid("ChromeBumper", bar, mats["chrome"]), (0.0, 0.0, 1.0), thickness=0.016, bevel=0.003, bounds=bounds))
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        origin = V(side * hw * 0.78, 0.42, z + 0.006)
        signal = _bucket_rect(f"TurnSignal{tag}", origin, 0.055, 0.032, 0.018, mats["light"])
        made.append(finish(signal, (0.0, 0.0, 1.0), bounds=bounds))
    return [obj for obj in made if obj]


def _lamps(spec, mats, face_z, hw, bounds) -> list:
    made = []
    y = 1.12 if spec["family"] == "modern" else float(spec["belt"]) - 0.22
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        origin = V(side * hw * (0.82 if spec["family"] == "modern" else 0.90), y, face_z - 0.02)
        if spec["family"] == "modern":
            bucket = _bucket_rect(f"Headlamp{tag}", origin, 0.14, 0.05, 0.04, mats["chrome"])
            lens = _bucket_rect(f"HeadlampLens{tag}", origin + V(0, 0, 0.022), 0.12, 0.038, 0.008, mats["glass"])
            core = emit_grid(
                f"HeadlampCore{tag}",
                [
                    [origin + V(-0.07, -0.018, 0.012), origin + V(0.07, -0.018, 0.012)],
                    [origin + V(-0.07, 0.018, 0.012), origin + V(0.07, 0.018, 0.012)],
                ],
                mats["light"],
            )
            made.append(finish(core, (0.0, 0.0, 1.0), bounds=bounds))
        else:
            bucket = _bucket_rect(f"Headlamp{tag}", origin, 0.09, 0.08, 0.055, mats["chrome"])
            lens = _bucket_rect(f"HeadlampLens{tag}", origin + V(0, 0, 0.01), 0.075, 0.065, 0.012, mats["glass"])
        bulb = _bucket_round(f"HeadlampBulb{tag}", origin + V(0, 0, -0.015), 0.02, 0.012, mats["light"])
        for piece, aim in ((bucket, (0.0, 0.0, 1.0)), (lens, (0.0, 0.0, 1.0)), (bulb, (0.0, 0.0, 1.0))):
            made.append(finish(piece, aim, bounds=bounds))
    return [o for o in made if o]


def _bucket_round(name, origin, radius, depth, mat):
    """A lamp bowl: an open lathe that stops before the pole so smooth shading cannot spike."""
    profile = []
    steps = 6
    for i in range(steps):
        t = i / (steps - 1)
        profile.append((radius * (1.0 - 0.72 * t), -depth * t))
    return lathe(name, profile, 18, origin, mat)


def _bucket_rect(name, origin, hx, hy, depth, mat):
    rings = []
    for t in (0.0, 0.45, 1.0):
        rings.append(_rounded_rect(origin + V(0, 0, -depth * t), hx * (1.0 - 0.45 * t), hy * (1.0 - 0.4 * t), min(hx, hy) * 0.12, 3))
    return _loft_rings(name, rings, mat)


def _rounded_rect(origin: Vector, hx: float, hy: float, radius: float, seg: int) -> list[Vector]:
    pts = []
    corners = [(hx - radius, hy - radius), (-hx + radius, hy - radius), (-hx + radius, -hy + radius), (hx - radius, -hy + radius)]
    for index, (cx, cy) in enumerate(corners):
        a0 = math.pi * 0.5 * index
        for s in range(seg):
            ang = a0 + math.pi * 0.5 * (s / seg)
            pts.append(origin + V(cx + math.cos(ang) * radius, cy + math.sin(ang) * radius, 0.0))
    return pts


def _loft_rings(name, rings, mat):
    if not rings or len(rings) < 2:
        return None
    nu = len(rings[0])
    verts = []
    for ring in rings:
        verts.extend(ring)
    faces = []
    for j in range(len(rings) - 1):
        for i in range(nu):
            i2 = (i + 1) % nu
            a = j * nu + i
            b = j * nu + i2
            c = (j + 1) * nu + i2
            d = (j + 1) * nu + i
            faces.append((a, b, c, d))
    return new_mesh_safe(name, verts, faces, mat)


def new_mesh_safe(name, verts, faces, mat):
    from lib_geom import new_mesh

    return new_mesh(name, verts, faces, mat)


def build_bed(spec: dict, mats: dict, bounds) -> list:
    made = []
    floor_y = spec["bed_floor"]
    z_front = spec["cab_rear"] - 0.05
    # The floor runs back to the closed tailgate so the bed does not end short of the gate.
    z_rear = spec["tail"] + 0.05
    inner = spec["inner_half"]
    # Floor, with a pair of wheel-well cutouts left as raised humps rather than holes.
    nu, nv = 10, 8
    rows = []
    for j in range(nv):
        z = lerp(z_rear, z_front, j / (nv - 1))
        row = []
        for i in range(nu):
            x = lerp(-inner + 0.02, inner - 0.02, i / (nu - 1))
            y = floor_y
            if spec["bed"] == "stepside":
                # Planks running the length of the bed, with a dark seam between boards.
                board = int((x + inner) / 0.11)
                if board % 2 == 0:
                    y -= 0.008
            for side in (-1.0, 1.0):
                dx = abs(x - side * spec["track_h"])
                dz = abs(z - spec["axle_r"])
                if dx < 0.28 and dz < 0.42:
                    hump = (1.0 - dx / 0.28) * (1.0 - dz / 0.42)
                    y = max(y, floor_y + 0.22 * hump * hump)
            row.append(V(x, y, z))
        rows.append(row)
    floor_mat = mats["wood"] if spec["bed"] == "stepside" else mats["plastic"]
    made.append(finish(emit_grid("BedFloor", rows, floor_mat), (0.0, 1.0, 0.0), thickness=0.012, bevel=0.002, bounds=bounds))
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        wall = []
        x = side * inner
        for j in range(8):
            top = 1.25 if spec["family"] == "modern" else spec["belt"] - 0.03
            y = lerp(floor_y, top, j / 7)
            row = []
            for i in range(14):
                z = lerp(z_rear, z_front, i / 13)
                row.append(V(x, y, z))
            wall.append(row)
        made.append(finish(emit_grid(f"BedInner{tag}", wall, mats["plastic"]), (-side, 0.0, 0.0), thickness=0.006, bevel=0.001, bounds=bounds))
        # Wheel well shell over the rear tire, inside the bed.
        well = []
        for j in range(8):
            v = j / 7
            ang = lerp(0.15, math.pi - 0.15, v)
            y = spec["clearance"] + 0.08 + math.sin(ang) * 0.42
            zc = spec["axle_r"] + math.cos(ang) * 0.42
            row = []
            for i in range(6):
                xx = lerp(side * (spec["track_h"] - 0.05), side * (inner - 0.02), i / 5)
                row.append(V(xx, y, zc))
            well.append(row)
        made.append(finish(emit_grid(f"BedWell{tag}", well, mats["plastic"]), (0.0, 1.0, 0.0), thickness=0.004, bevel=0.0, bounds=bounds))
    if spec["bed"] == "stepside":
        for index, (side, z) in enumerate(((-1, z_front - 0.18), (1, z_front - 0.18), (-1, z_rear + 0.2), (1, z_rear + 0.2))):
            pocket = emit_grid(
                f"Stake{index}",
                [
                    [V(side * (inner - 0.05), spec["belt"] - 0.01, z - 0.03), V(side * (inner + 0.01), spec["belt"] - 0.01, z - 0.03)],
                    [V(side * (inner - 0.05), spec["belt"] + 0.05, z + 0.03), V(side * (inner + 0.01), spec["belt"] + 0.05, z + 0.03)],
                ],
                mats["plastic"],
            )
            made.append(finish(pocket, (0.0, 1.0, 0.0), thickness=0.02, bounds=bounds))
    # Tie-downs sit on the inner wall, forward of the gate, so nothing hangs out the back.
    mid_z = (z_front + z_rear) * 0.5
    for index, (side, z) in enumerate(((-1, z_front - 0.35), (1, z_front - 0.35), (-1, mid_z), (1, mid_z))):
        hook = loop_ring(
            f"TieDown{index}",
            mats["chrome"],
            V(side * (inner - 0.04), floor_y + 0.16, z),
            Vector((0.0, 0.0, 1.0)),
            Vector((1.0, 0.0, 0.0)),
            0.016,
            0.004,
            segments=8,
            sides=4,
        )
        made.append(finish(hook, (0.0, -1.0, 0.0), thickness=0.0, bevel=0.0, bounds=bounds))
    # Belly under the bed. The rear view was a hole between the floor and the frame.
    belly = []
    y_belly = float(spec["clearance"]) + 0.18
    span = inner if spec["bed"] == "stepside" else inner + 0.04
    for j in range(5):
        z = lerp(spec["tail"] + 0.05, z_front, j / 4)
        belly.append([V(-span, y_belly, z), V(span, y_belly, z)])
    made.append(finish(emit_grid("BedBelly", belly, mats["plastic"]), (0.0, -1.0, 0.0), thickness=0.016, bounds=bounds))
    bulk = []
    for j in range(6):
        top = 1.25 if spec["family"] == "modern" else spec["belt"] - 0.03
        y = lerp(floor_y, top, j / 5)
        bulk.append([V(lerp(-inner + 0.02, inner - 0.02, i / 8), y, z_front) for i in range(9)])
    made.append(finish(emit_grid("BedBulkhead", bulk, mats["plastic"]), (0.0, 0.0, 1.0), thickness=0.016, bevel=0.002, bounds=bounds))
    made.append(build_tailgate(spec, mats, bounds, z_rear, floor_y, inner))
    made.extend(build_tails(spec, mats, bounds))
    made.extend(build_bed_closeout(spec, mats, bounds, floor_y, inner))
    return [o for o in made if o]


def build_bed_closeout(spec, mats, bounds, floor_y, inner):
    """Fleetside rail cap, closed rear corners, and a step bumper. Stepsides use the pontoon."""
    made = []
    if spec["bed"] != "styleside":
        # Stepside posts frame the gate. They stay inside the bed box, not on the pontoon.
        outer = float(inner)
        top = float(spec["belt"]) - 0.02
        z_face = spec["tail"] + 0.055
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            cap = []
            for j in range(6):
                yy = lerp(float(spec["clearance"]) + 0.16, top, j / 5)
                cap.append([
                    V(side * (outer - 0.055), yy, z_face),
                    V(side * (outer - 0.004), yy, z_face),
                ])
            made.append(finish(emit_grid(f"BedCorner{tag}", cap, mats["paint"]), (0.0, 0.0, -1.0), thickness=0.02, bevel=0.0, bounds=bounds))
        return [o for o in made if o]
    z0 = spec["cab_rear"] - 0.05
    # Stop at the rear plane. The old end sat behind the gate and read as a proud board.
    z1 = spec["tail"] + 0.07
    outer = spec["half"] * 0.985
    y = 1.25 if spec["family"] == "modern" else spec["belt"] - 0.004
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for j in range(3):
            x = side * lerp(inner + 0.008, outer, j / 2)
            rows.append([V(x, y, lerp(z0, z1, i / 10)) for i in range(11)])
        made.append(finish(emit_grid(f"BedRail{tag}", rows, mats["paint"]), (0.0, 1.0, 0.0), thickness=0.008, bounds=bounds))
        # Post from the inner wall to the outer skin. The gate sits inboard of this.
        top = 1.25 if spec["family"] == "modern" else spec["belt"] - 0.012
        z_face = spec["tail"] + 0.055
        cap = []
        for j in range(6):
            yy = lerp(floor_y, top, j / 5)
            cap.append([
                V(side * (inner + 0.01), yy, z_face),
                V(side * outer, yy, z_face),
            ])
        made.append(finish(emit_grid(f"BedCorner{tag}", cap, mats["paint"]), (0.0, 0.0, -1.0), thickness=0.025, bevel=0.0, bounds=bounds))
    # Step bumper: a beam whose rear face is the tailgate plane, running forward onto the frame.
    hw = max(0.55, float(inner) - 0.04)
    # The top face meets the gate. A lower bar read as a gap under a thin lid.
    y1 = floor_y - 0.012
    y0 = y1 - 0.14
    z_face = spec["tail"] + 0.046
    z_in = spec["tail"] + 0.18
    rear = []
    front = []
    for j in range(4):
        y = lerp(y0, y1, j / 3)
        rear.append([V(lerp(-hw, hw, i / 10), y, z_face) for i in range(11)])
        front.append([V(lerp(-hw, hw, i / 10), y, z_in) for i in range(11)])
    made.append(finish(emit_grid("StepBumper", rear, mats["paint"]), (0.0, 0.0, -1.0), thickness=0.016, bevel=0.003, bounds=bounds))
    made.append(finish(emit_grid("StepBumperFront", front, mats["paint"]), (0.0, 0.0, 1.0), thickness=0.012, bounds=bounds))
    top = [
        [V(-hw, y1, z_face), V(hw, y1, z_face)],
        [V(-hw, y1, z_in), V(hw, y1, z_in)],
    ]
    made.append(finish(emit_grid("StepPad", top, mats["plastic"]), (0.0, 1.0, 0.0), thickness=0.008, bounds=bounds))
    rail_y = float(spec["clearance"]) + 0.28
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        x = side * 0.42
        # Bracket stays between the bumper faces. It does not stick out past the gate.
        strap = [
            [V(x - 0.015, y1 - 0.01, z_face + 0.03), V(x + 0.015, y1 - 0.01, z_face + 0.03)],
            [V(x - 0.015, rail_y, z_face + 0.08), V(x + 0.015, rail_y, z_face + 0.08)],
        ]
        made.append(finish(emit_grid(f"StepStrap{tag}", strap, mats["paint"]), (0.0, 0.0, 1.0), thickness=0.01, bounds=bounds))
    return [o for o in made if o]


def build_tailgate(spec, mats, bounds, z_rear, floor_y, inner):
    if spec["family"] == "modern":
        gate_top = 1.25
        # Overlaps the step bumper so the rear is one panel down to the bumper top.
        hinge_y = float(floor_y) - 0.03
    else:
        gate_top = float(spec["belt"]) - 0.02
        # Down to the frame, so the rear is a gate and not a rail over an open underside.
        hinge_y = float(spec["clearance"]) + 0.16
    gate_h = gate_top - hinge_y
    # Inset from the inner bed wall so the corner posts stay visible on both sides.
    inner = float(inner) - 0.035
    # Closed gate: local +Y is up, local -Z is the rear face. Hinge is the bottom edge.
    nu, nv = 14, 8
    rows = []
    for j in range(nv):
        y = lerp(0.0, gate_h, j / (nv - 1))
        row = []
        for i in range(nu):
            x = lerp(-(inner - 0.02), inner - 0.02, i / (nu - 1))
            # Recessed panel in the outer face, with a deeper handle pocket up high.
            nx = abs(x) / max(inner, 1e-4)
            ny = y / max(gate_h, 1e-4)
            z = -0.016
            if nx < 0.78 and 0.12 < ny < 0.82:
                z = -0.008
            # Two stamped ribs on the outer face, plus the handle pocket.
            if nx < 0.7 and (0.30 < ny < 0.36 or 0.52 < ny < 0.58):
                z = -0.022
            if nx < 0.22 and 0.68 < ny < 0.78:
                z = 0.006
            row.append(V(x, y, z))
        rows.append(row)
    obj = emit_grid("Tailgate", rows, mats["paint"])
    # A few millimetres of thickness, growing into the bed, so the side view shows a closed gate.
    obj = finish(obj, (0.0, 0.0, -1.0), thickness=0.008, bounds=bounds)
    # Verts stay in hinge space (local +Y up, local -Z the rear face). Moving the
    # object, not the verts, parks the closed gate on the fender's rear edge.
    # Sit on the bed's rear face. A gate behind that face reads as a loose flap.
    # Rear face of the gate (local z about -0.02) lands on the bed's rear plane.
    hinge = V(0.0, hinge_y, spec["tail"] + 0.062)
    obj.location = hinge
    # The solidify shell's cavity was dark enough to read as a second panel. Both
    # faces stay body paint.
    _lift_cavity(obj, 1.0)
    # A paddle on the outer face. The old tube stuck out past the gate and read as a hanging bar.
    latch = tube(
        "Latch",
        [(-0.045, gate_h * 0.86, -0.02), (0.045, gate_h * 0.86, -0.02)],
        0.008,
        mats["chrome"],
        5,
    )
    if latch:
        latch.parent = obj
        finish(latch, (0.0, 0.0, -1.0), thickness=0.0, bevel=0.0, bounds=bounds)
    if spec.get("bed") == "stepside":
        for side, tag in ((-1.0, "L"), (1.0, "R")):
            # Two short links lying on the gate, from the post to the latch. Not a dangling chain.
            chain = tube(
                f"Chain{tag}",
                [
                    (side * (inner - 0.06), gate_h * 0.9, -0.02),
                    (side * (inner - 0.16), gate_h * 0.9, -0.02),
                ],
                0.005,
                mats["chrome"],
                4,
            )
            if chain:
                chain.parent = obj
                finish(chain, (0.0, 0.0, -1.0), thickness=0.0, bevel=0.0, bounds=bounds)
    plate = emit_grid(
        "Plate",
        [
            [V(-0.16, gate_h * 0.28, -0.018), V(0.16, gate_h * 0.28, -0.018)],
            [V(-0.16, gate_h * 0.52, -0.018), V(0.16, gate_h * 0.52, -0.018)],
        ],
        mats["plate"],
    )
    if plate:
        plate.parent = obj
        finish(plate, (0.0, 0.0, -1.0), thickness=0.003, bevel=0.0008, bounds=bounds)
    recess = emit_grid(
        "PlateRecess",
        [
            [V(-0.2, gate_h * 0.22, -0.006), V(0.2, gate_h * 0.22, -0.006)],
            [V(-0.2, gate_h * 0.58, -0.006), V(0.2, gate_h * 0.58, -0.006)],
        ],
        mats["plastic"],
    )
    if recess:
        for vert in recess.data.vertices:
            pass
        recess.parent = obj
        finish(recess, (0.0, 0.0, -1.0), bounds=bounds)
    return obj


def _lift_cavity(obj, floor: float) -> None:
    if obj is None or obj.type != "MESH":
        return
    attr = obj.data.color_attributes.get("Col")
    if attr is None:
        return
    for item in attr.data:
        shade = max(float(item.color[0]), floor)
        item.color = (shade, 0.0, 0.0, 1.0)


def build_tails(spec, mats, bounds) -> list:
    made = []
    z = spec["tail"] + 0.02
    y = spec["belt"] - 0.16
    x = spec["half"] * (0.78 if spec["bed"] == "styleside" else 0.70)
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        if spec["family"] == "modern":
            # Lamp set into the corner post, inside the outer skin.
            x = (float(spec["inner_half"]) + float(spec["half"]) * 0.985) * 0.5
            y = spec["belt"] - 0.22
            z = spec["tail"] + 0.055
            rings = [
                _rounded_rect(V(side * x, y, z + 0.018), 0.032, 0.11, 0.012, 4),
                _rounded_rect(V(side * x, y, z), 0.038, 0.13, 0.014, 4),
            ]
            housing = _loft_rings(f"Taillamp{tag}", rings, mats["chrome"])
            made.append(finish(housing, (0.0, 0.0, -1.0), thickness=0.0, bevel=0.001, bounds=bounds))
            lens = emit_grid(
                f"TaillampLens{tag}",
                [
                    [V(side * x - 0.026, y - 0.10, z - 0.002), V(side * x + 0.026, y - 0.10, z - 0.002)],
                    [V(side * x - 0.026, y + 0.10, z - 0.002), V(side * x + 0.026, y + 0.10, z - 0.002)],
                ],
                mats["tail"],
            )
            made.append(finish(lens, (0.0, 0.0, -1.0), bounds=bounds))
        else:
            # A rear-facing lamp on the bed corner, not a disc stuck in the arch.
            origin = V(side * (float(spec["inner_half"]) - 0.03), spec["belt"] - 0.16, spec["tail"] + 0.055)
            rings = [
                _rounded_rect(origin, 0.022, 0.028, 0.01, 4),
                _rounded_rect(origin + V(0, 0, 0.012), 0.016, 0.02, 0.008, 4),
            ]
            housing = _loft_rings(f"Taillamp{tag}", rings, mats["chrome"])
            made.append(finish(housing, (0.0, 0.0, -1.0), bounds=bounds))
            lens = emit_grid(
                f"TaillampLens{tag}",
                [
                    [origin + V(-0.016, -0.018, -0.002), origin + V(0.016, -0.018, -0.002)],
                    [origin + V(-0.016, 0.018, -0.002), origin + V(0.016, 0.018, -0.002)],
                ],
                mats["tail"],
            )
            made.append(finish(lens, (0.0, 0.0, -1.0), bounds=bounds))
    return [o for o in made if o]


def build_mirrors(spec, mats, bounds) -> list:
    made = []
    z0, z1 = spec["door_z"]
    z = z1 - 0.06
    y = spec["belt"] + 0.16
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        hx = half_width(spec, z, 0.0)
        base = V(side * (hx - 0.01), y, z)
        tip = V(side * (hx + 0.07), y + 0.015, z + 0.01)
        arm = tube(f"Mirror{tag}", [tuple(base), tuple(tip)], 0.014, mats["plastic"], 4)
        # Housing is a small beveled shell on the arm. Glass faces outward.
        shell = []
        for j, yy in enumerate((-0.045, -0.02, 0.02, 0.05)):
            row = []
            for i, zz in enumerate((-0.055, -0.02, 0.02, 0.05)):
                row.append(tip + V(side * 0.012, yy, zz))
            shell.append(row)
        head = emit_grid(f"MirrorHead{tag}", shell, mats["plastic"])
        glass = emit_grid(
            f"MirrorGlass{tag}",
            [
                [tip + V(side * 0.02, -0.032, -0.04), tip + V(side * 0.02, -0.032, 0.035)],
                [tip + V(side * 0.02, 0.038, -0.04), tip + V(side * 0.02, 0.038, 0.035)],
            ],
            mats["chrome"],
        )
        for piece in (head, glass):
            if piece is not None and arm is not None:
                piece.parent = arm
        made.append(finish(arm, (side, 0.0, 0.0), bounds=bounds))
        made.append(finish(head, (side, 0.0, 0.0), bevel=0.004, bounds=bounds))
        made.append(finish(glass, (side, 0.0, 0.0), bounds=bounds))
    return [o for o in made if o]


def build_details(spec, mats, bounds) -> list:
    made = []
    # Fuel door on the right rear of the cab, sitting in a recessed ring.
    fz = spec["cab_rear"] + 0.16
    fy = spec["belt"] - 0.14
    fx = half_width(spec, fz, 0.0)
    pocket = emit_grid(
        "FuelPocket",
        [
            [V(fx - 0.004, fy - 0.07, fz - 0.07), V(fx - 0.004, fy - 0.07, fz + 0.07)],
            [V(fx - 0.004, fy + 0.07, fz - 0.07), V(fx - 0.004, fy + 0.07, fz + 0.07)],
        ],
        mats["plastic"],
    )
    door = emit_grid(
        "FuelDoor",
        [
            [V(fx + 0.004, fy - 0.055, fz - 0.055), V(fx + 0.004, fy - 0.055, fz + 0.055)],
            [V(fx + 0.004, fy + 0.055, fz - 0.055), V(fx + 0.004, fy + 0.055, fz + 0.055)],
        ],
        mats["paint"],
    )
    made.append(finish(pocket, (1.0, 0.0, 0.0), thickness=0.004, bevel=0.001, bounds=bounds))
    made.append(finish(door, (1.0, 0.0, 0.0), thickness=0.004, bevel=0.0012, bounds=bounds))
    # Third brake lamp, seated on the cab back, fictional and unbranded.
    lamp_z = spec["cab_rear"] + 0.02
    lamp = emit_grid(
        "BrakeLight",
        [
            [V(-0.14, spec["roof"] - 0.06, lamp_z), V(0.14, spec["roof"] - 0.06, lamp_z)],
            [V(-0.14, spec["roof"] - 0.03, lamp_z), V(0.14, spec["roof"] - 0.03, lamp_z)],
        ],
        mats["tail"],
    )
    made.append(finish(lamp, (0.0, 0.4, -1.0), bounds=bounds))
    return [o for o in made if o]


def build_chassis(spec, mats, bounds) -> list:
    made = []
    y = spec["clearance"] + 0.16
    # Rails stay under the body. The old ends ran past the bumpers and showed as lines in the silhouette.
    z0 = spec["tail"] + 0.22
    z1 = spec["nose"] - 0.55
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        x = side * 0.42
        # C-channel: outer web plus a bottom flange. Lofted, not a cube.
        rail = []
        for j, xx in enumerate((x - side * 0.04, x - side * 0.01, x + side * 0.02, x + side * 0.05)):
            row = []
            for i in range(12):
                z = lerp(z0, z1, i / 11)
                yy = y + (0.02 if j == 0 else 0.0) + (0.06 if j >= 2 else 0.0)
                row.append(V(xx, yy, z))
            rail.append(row)
        made.append(finish(emit_grid(f"ChassisFrame{tag}", rail, mats["plastic"]), (0.0, -1.0, 0.0), thickness=0.008, bevel=0.0, bounds=bounds))
    # Crossmembers.
    for index, z in enumerate((spec["axle_f"] - 0.15, 0.2, spec["axle_r"] + 0.2, spec["tail"] + 0.35)):
        beam = emit_grid(
            "ChassisCross",
            [
                [V(-0.40, y + 0.02, z - 0.03), V(0.40, y + 0.02, z - 0.03)],
                [V(-0.40, y + 0.08, z - 0.03), V(0.40, y + 0.08, z - 0.03)],
                [V(-0.40, y + 0.08, z + 0.03), V(0.40, y + 0.08, z + 0.03)],
                [V(-0.40, y + 0.02, z + 0.03), V(0.40, y + 0.02, z + 0.03)],
            ],
            mats["plastic"],
        )
        made.append(finish(beam, (0.0, -1.0, 0.0), thickness=0.0, bevel=0.0, bounds=bounds))
    # Exhaust from the mid engine bay back to the bolt-on socket.
    anchor = V(spec["width"] * 0.28, spec["clearance"] + 0.08, spec["tail"] + 0.48)
    # rear_z + 0.12 = tail + rear_over + 0.12? tail = rear_axle - rear_over, rear_z = rear_axle - rear_over = tail.
    # anchor z = rear_z + 0.12 = tail + 0.12. Yes.
    socket = V(spec["width"] * 0.28, y + 0.04, spec["tail"] + 0.55)
    pipe = tube(
        "ExhaustPipe",
        [
            (0.15, y + 0.06, spec["axle_f"] - 0.2),
            (socket.x * 0.6, y + 0.02, 0.2),
            (socket.x, socket.y, socket.z),
        ],
        0.028,
        mats["plastic"],
        5,
    )
    made.append(finish(pipe, (0.0, -1.0, 0.0), thickness=0.0, bevel=0.0, bounds=bounds))
    muffler = lathe(
        "ExhaustPipe",
        [(0.05, -0.16), (0.055, -0.12), (0.055, 0.12), (0.05, 0.16)],
        12,
        V(socket.x, socket.y, socket.z - 0.15),
        mats["plastic"],
    )
    made.append(finish(muffler, (0.0, 0.0, 1.0), thickness=0.0, bevel=0.0, bounds=bounds))
    # Belly pan between the rails.
    pan = []
    for j in range(6):
        z = lerp(spec["cab_rear"], spec["axle_f"], j / 5)
        pan.append([V(-0.38, y + 0.01, z), V(0.38, y + 0.01, z)])
    made.append(finish(emit_grid("Underbody", pan, mats["plastic"]), (0.0, -1.0, 0.0), thickness=0.006, bevel=0.0, bounds=bounds))
    # Fuel tank ahead of the rear axle, opposite the pipe.
    tank = lathe(
        "ChassisTank",
        [(0.12, -0.22), (0.16, -0.12), (0.16, 0.12), (0.12, 0.22)],
        14,
        V(-0.15, y + 0.1, spec["axle_r"] + 0.55),
        mats["plastic"],
    )
    made.append(finish(tank, (0.0, -1.0, 0.0), thickness=0.0, bevel=0.0, bounds=bounds))
    return [o for o in made if o]


def build_interior(spec, mats, bounds) -> list:
    made = []
    z_dash = spec["cab_front"] - 0.22
    dash = []
    for j in range(6):
        v = j / 5
        y = lerp(spec["belt"] - 0.12, spec["belt"] + 0.18, v)
        row = []
        hw = spec["half"] * 0.7
        for i in range(10):
            u = i / 9
            x = lerp(-hw, hw, u)
            # A raised pod in the middle for the gauges, and a drop toward the driver.
            crown = 0.04 * (1.0 - (abs(u - 0.5) * 2.0) ** 2) * (1.0 - abs(v - 0.55))
            row.append(V(x, y + crown, z_dash - 0.1 * v))
        dash.append(row)
    made.append(finish(emit_grid("Dash", dash, mats["interior"]), (0.0, 0.4, -1.0), bounds=bounds))
    for gx in (-0.08, 0.1):
        bezel = loop_ring(
            "Gauge",
            mats["chrome"],
            V(gx, spec["belt"] + 0.08, z_dash - 0.02),
            Vector((1.0, 0.0, 0.0)),
            Vector((0.0, 1.0, 0.15)),
            0.045,
            0.006,
            segments=12,
            sides=4,
        )
        made.append(finish(bezel, (0.0, 0.2, 1.0), bounds=bounds))
        face = loop_ring(
            "GaugeFace",
            mats["plastic"],
            V(gx, spec["belt"] + 0.08, z_dash - 0.01),
            Vector((1.0, 0.0, 0.0)),
            Vector((0.0, 1.0, 0.15)),
            0.032,
            0.004,
            segments=10,
            sides=4,
        )
        made.append(finish(face, (0.0, 0.2, 1.0), bounds=bounds))
    column = tube(
        "SteerColumn",
        [(-0.32, spec["belt"] - 0.02, z_dash - 0.02), (-0.3, spec["belt"] + 0.02, z_dash - 0.16)],
        0.018,
        mats["plastic"],
        6,
    )
    made.append(finish(column, (0.0, 0.0, -1.0), bounds=bounds))
    wheel = loop_ring(
        "InteriorWheel",
        mats["interior"],
        V(-0.3, spec["belt"] + 0.04, z_dash - 0.18),
        Vector((1.0, 0.0, 0.0)),
        Vector((0.0, 1.0, 0.25)),
        0.17,
        0.016,
        segments=16,
        sides=5,
    )
    made.append(finish(wheel, (0.0, 0.0, -1.0), bounds=bounds))
    # Buckets with a center seam and side bolsters.
    for side in (-1.0, 1.0):
        cushion = []
        for j in range(6):
            v = j / 5
            y = lerp(spec["bed_floor"] + 0.12, spec["belt"] - 0.02, v)
            row = []
            for i in range(6):
                u = i / 5
                z = lerp(spec["cab_rear"] + 0.16, spec["cab_rear"] + 0.55, u)
                x = side * lerp(0.12, 0.48, abs(u - 0.5) * 0.4 + 0.35)
                bolster = 0.03 * (1.0 if i in (0, 5) else 0.0)
                seam = -0.008 if i == 3 else 0.0
                row.append(V(x, y + bolster + seam, z))
            cushion.append(row)
        made.append(finish(emit_grid("Seat", cushion, mats["interior"]), (0.0, 1.0, 0.2), bounds=bounds))
    # Headliner just under the roof.
    liner = []
    for j in range(4):
        z = lerp(spec["cab_rear"] + 0.08, spec["cab_front"] - 0.25, j / 3)
        row = []
        hw = spec["half"] * 0.72
        for i in range(6):
            x = lerp(-hw, hw, i / 5)
            row.append(V(x, spec["roof"] - 0.04, z))
        liner.append(row)
    made.append(finish(emit_grid("Headliner", liner, mats["interior"]), (0.0, -1.0, 0.0), bounds=bounds))
    # Door cards, inside the door skins.
    z0, z1 = spec["door_z"]
    for side in (-1.0, 1.0):
        card = []
        hx = half_width(spec, (z0 + z1) * 0.5, 0.0) - 0.045
        for j in range(4):
            y = lerp(spec["belt"] - 0.22, spec["belt"] + 0.02, j / 3)
            row = []
            for i in range(5):
                z = lerp(z0 + 0.06, z1 - 0.06, i / 4)
                row.append(V(side * hx, y, z))
            card.append(row)
        made.append(finish(emit_grid("DoorCard", card, mats["interior"]), (side, 0.0, 0.0), bounds=bounds))
    return [o for o in made if o]


def build_hero(raw: dict) -> list:
    spec = _style(raw)
    mats = palette()
    # A first pass estimates bounds from the spec so UVs exist before the real bounds are known.
    rough = (
        V(-spec["half"] - 0.2, 0.0, spec["tail"] - 0.1),
        V(spec["half"] + 0.2, spec["roof"] + 0.1, spec["nose"] + 0.1),
    )
    objects = []
    if spec["id"] == "ridgehaul-crest":
        from crest_panels import build_crest

        objects.extend(build_crest(spec, mats, rough))
        objects.extend(build_chassis(spec, mats, rough))
    elif spec["family"] in ("modern", "square"):
        from shell_body import build_shell

        objects.extend(build_shell(spec, mats, rough))
        face_z = spec["nose"] - 0.006
        if spec["family"] == "modern":
            # Opening in the fascia: tall grille, lamps in the top corners under the 1.25 m hood.
            y_lo, y_hi = 0.46, 1.18
        else:
            y_lo = 0.56
            y_hi = float(spec["belt"]) - 0.08
        hw = spec["half"] * 0.97
        panel = _face_panel(spec, mats, rough)
        if panel:
            objects.append(panel)
        objects.extend(_grille(spec, mats, face_z, hw, y_lo, y_hi, rough))
        objects.extend(_lamps(spec, mats, face_z, hw, rough))
        if spec["family"] == "modern":
            objects.extend(_nose_bumper(spec, mats, rough))
        if spec["family"] == "square":
            objects.extend(_square_bumper(spec, mats, face_z, hw, rough))
    else:
        objects.extend(build_sides(spec, mats, rough))
        objects.extend(build_hood(spec, mats, rough))
        objects.append(build_roof(spec, mats, rough))
        objects.extend(build_greenhouse(spec, mats, rough))
        objects.extend(build_doors(spec, mats, rough))
        objects.extend(build_glass(spec, mats, rough))
        objects.extend(build_fascia(spec, mats, rough))
    if spec["id"] != "ridgehaul-crest":
        objects.extend(build_bed(spec, mats, rough))
        objects.extend(build_mirrors(spec, mats, rough))
        objects.extend(build_details(spec, mats, rough))
        objects.extend(build_chassis(spec, mats, rough))
        objects.extend(build_interior(spec, mats, rough))
    objects = [obj for obj in objects if obj is not None]
    # The tailgate lives on a moved origin. Refresh matrices before bounds, UVs, and LODs.
    bpy.context.view_layer.update()
    # Rewrite UVs with the real body bounds so wraps track the truck, not the estimate.
    real = bounds_of(objects)
    for obj in objects:
        if obj.type == "MESH":
            from lib_hero import write_uvs

            write_uvs(obj, real)
    front_z = spec["nose"]
    rear_z = spec["tail"]
    anchors = {
        "anchor_bumper_front": (0.0, spec["clearance"] + 0.18, front_z - 0.02),
        "anchor_bumper_rear": (0.0, spec["clearance"] + 0.2, rear_z + 0.04),
        "anchor_lightbar": (0.0, spec["roof"] + 0.04, spec["cab_front"] - 0.05),
        "anchor_exhaust": (spec["width"] * 0.28, spec["clearance"] + 0.08, rear_z + 0.12),
        "anchor_spoiler": (0.0, spec["belt"] * 0.55 + 0.28, rear_z + 0.22),
    }
    for name, loc in anchors.items():
        objects.append(empty(name, loc))
    lod0 = [obj for obj in objects if obj.type == "MESH"]
    objects.extend(build_lod(lod0, 1, 8000))
    objects.extend(build_lod(lod0, 2, 2000))
    return objects


def export_hero(raw: dict, preview: Path | None) -> dict:
    reset_scene()
    objects = build_hero(raw)
    lod0 = [obj for obj in objects if obj.type == "MESH" and "lod" not in obj.name.lower()]
    lod1 = [obj for obj in objects if obj.type == "MESH" and "lod1" in obj.name.lower()]
    lod2 = [obj for obj in objects if obj.type == "MESH" and "lod2" in obj.name.lower()]
    if raw["id"] == "ridgehaul-crest" and os.environ.get("CREST_BAKE", "0") == "1":
        from crest_panels import bake_body, render_cycles

        bake_body(lod0)
        render_cycles(_style(dict(raw)))
    counts = {"lod0": tri_count(lod0), "lod1": tri_count(lod1), "lod2": tri_count(lod2)}
    path = OUT / f"{raw['id']}.glb"
    export_glb(objects, path)
    print(f"exported {path.name} {counts}")
    if preview is not None:
        render_hero(raw, preview)
    return counts


def measure_silhouette(spec: dict) -> None:
    """Print the profile heights the orthographic check is judged against."""
    shell = None
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name.startswith("FenderHood"):
            shell = obj
            break
    if shell is None:
        print("SILHOUETTE", spec["id"], "no shell")
        return
    verts = [v.co for v in shell.data.vertices]
    nose = float(spec["nose"])
    cowl = float(spec["cab_front"])
    rear = float(spec["cab_rear"])

    def peak(pred) -> float:
        ys = [v.y for v in verts if pred(v)]
        return max(ys) if ys else -1.0

    hood = peak(lambda v: abs(v.x) < 0.2 and nose - 0.28 < v.z < nose - 0.08)
    roof = peak(lambda v: abs(v.x) < 0.25 and rear + 0.25 < v.z < cowl - 0.85)
    rail = peak(lambda v: abs(v.x) > spec["half"] * 0.5 and v.z < rear - 0.15 and v.y > spec["belt"] - 0.2)
    # Windshield angle from vertical: rise over the run of the centerline crown.
    crown = sorted((v.z, v.y) for v in verts if abs(v.x) < 0.08 and cowl - 0.9 < v.z < cowl + 0.05 and v.y > spec["belt"])
    angle = -1.0
    if len(crown) >= 2:
        z0, y0 = min(crown, key=lambda p: p[0])
        z1, y1 = max(crown, key=lambda p: p[1])
        run = abs(z1 - z0)
        rise = abs(y1 - y0)
        if rise > 0.2 and run > 0.05:
            angle = math.degrees(math.atan(run / rise))
    print(
        f"SILHOUETTE {spec['id']} hood={hood:.2f} roof={roof:.2f} belt={float(spec['belt']):.2f} "
        f"rail={rail:.2f} rake_from_vertical={angle:.0f}"
    )


def render_silhouettes(raw: dict, preview: Path) -> None:
    """Pure black orthographic front, side, and top, for the profile check."""
    spec = _style(raw)
    preview.mkdir(parents=True, exist_ok=True)
    black = bpy.data.materials.new("Silhouette")
    black.use_nodes = True
    nodes = black.node_tree.nodes
    links = black.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs[0].default_value = (0.0, 0.0, 0.0, 1.0)
    emit.inputs[1].default_value = 1.0
    links.new(emit.outputs[0], out.inputs[0])
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        if "lod" in obj.name.lower():
            obj.hide_render = True
            continue
        obj.data.materials.clear()
        obj.data.materials.append(black)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 800
    scene.render.film_transparent = False
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 1
    world = bpy.data.worlds.new("Paper")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0
    length = spec["nose"] - spec["tail"]
    mid_z = (spec["nose"] + spec["tail"]) * 0.5
    mid_y = spec["roof"] * 0.45
    measure_silhouette(spec)
    from mathutils import Matrix

    # Camera local axes are columns: X right, Y up, Z backward. Length runs along world Z.
    poses = {
        "sil-side": (
            Matrix(((0, 0, 1, 10.0), (0, 1, 0, mid_y), (-1, 0, 0, mid_z), (0, 0, 0, 1))),
            length * 1.2,
        ),
        "sil-front": (
            Matrix(((1, 0, 0, 0.0), (0, 1, 0, mid_y), (0, 0, 1, spec["nose"] + 8.0), (0, 0, 0, 1))),
            max(spec["width"], spec["roof"]) * 1.8,
        ),
        "sil-rear": (
            Matrix(((-1, 0, 0, 0.0), (0, 1, 0, mid_y), (0, 0, -1, spec["tail"] - 8.0), (0, 0, 0, 1))),
            max(spec["width"], spec["roof"]) * 1.8,
        ),
        "sil-top": (
            Matrix(((-1, 0, 0, 0.0), (0, 0, 1, 14.0), (0, 1, 0, mid_z), (0, 0, 0, 1))),
            length * 1.2,
        ),
    }
    for name, (matrix, scale) in poses.items():
        cam_data = bpy.data.cameras.new(name)
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = scale
        cam = bpy.data.objects.new(name, cam_data)
        bpy.context.scene.collection.objects.link(cam)
        cam.matrix_world = matrix
        scene.camera = cam
        scene.render.filepath = str(preview / f"{raw['id']}-{name}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)


def render_hero(raw: dict, preview: Path) -> None:
    from lib_truck import _area, _camera

    preview.mkdir(parents=True, exist_ok=True)
    wanted = {name for name in os.environ.get("HERO_VIEWS", "").split(",") if name}
    if wanted and all(name.startswith("sil") for name in wanted):
        render_silhouettes(raw, preview)
        return
    spec = _style(raw)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 900
    scene.render.film_transparent = False
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 8
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.55, 0.57, 0.6, 1.0)
        bg.inputs[1].default_value = 0.55
    _area("Key", (3.6, 4.8, 3.2), 2800, (4.0, 2.4), (1.0, 0.96, 0.9))
    _area("Fill", (-3.4, 2.6, 2.0), 900, (2.6, 1.6), (0.75, 0.82, 1.0))
    _area("Rim", (-1.2, 3.4, -4.4), 1600, (3.0, 1.2), (1.0, 0.9, 0.8))
    length = spec["nose"] - spec["tail"]
    mid_z = (spec["nose"] + spec["tail"]) * 0.5
    target = Vector((0.0, spec["roof"] * 0.38, mid_z))
    views = {
        "front34": (Vector((length * 0.85, spec["roof"] * 0.95, spec["nose"] + length * 0.35)), Vector((0.0, spec["belt"] * 0.7, spec["nose"] * 0.45)), 32),
        "side": (Vector((length * 1.35, spec["roof"] * 0.55, mid_z)), target, 32),
        "rear34": (Vector((length * 0.55, spec["roof"] * 0.8, spec["tail"] - length * 0.28)), Vector((0.0, spec["belt"] * 0.45, spec["tail"] + 0.4)), 32),
        "grille": (Vector((0.7, 1.05, spec["nose"] + 1.6)), Vector((0.0, 0.95, spec["nose"] - 0.2)), 28),
        "below": (Vector((0.4, -0.15, mid_z)), Vector((0.0, 0.4, mid_z)), 42),
    }
    for obj in bpy.data.objects:
        if "lod" in obj.name.lower():
            obj.hide_render = True
            obj.hide_set(True)
    for view, (loc, look, lens) in views.items():
        if wanted and view not in wanted:
            continue
        cam = _camera(loc, look, lens)
        scene.camera = cam
        scene.render.filepath = str(preview / f"{raw['id']}-{view}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
    if not wanted or any(name.startswith("sil") for name in wanted):
        render_silhouettes(raw, preview)


def main() -> None:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    only = argv[0] if argv else os.environ.get("HERO_ONLY", "")
    render = os.environ.get("TRUCK_RENDER", "0") == "1"
    preview = HERE / "previews" if render else None
    heroes = [CREST, LEDGER]
    if only:
        heroes = [spec for spec in heroes if spec["id"] == only or spec["id"].startswith(only)]
    for spec in heroes:
        export_hero(spec, preview)


if __name__ == "__main__":
    main()
