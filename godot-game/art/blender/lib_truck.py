"""High-resolution fictional pickup bodies.

Panels are quad grids (even crumple topology), then a bevel or one subdivision
level is applied and weighted normals are baked. Materials use the names the
Godot garage already swaps: Paint, Chrome, Glass, Plastic, Rubber, Light, Tail.
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import bpy
from mathutils import Vector

from lib_geom import (
    Grid,
    clamp,
    empty,
    export_glb,
    finish,
    lerp,
    orient,
    new_mesh,
    palette,
    reset_scene,
    smoothstep,
    solidify,
    tri_count,
    tube,
)

TIRE_R = 0.38


def normalize(spec: dict) -> dict:
    filled = {
        "doors": 2,
        "family": "modern",
        "flare": 0.07,
        "arch": 1.0,
        "tumble": 0.12,
        "crown": 0.035,
        "rake": 0.48,
        "bulge": 0.045,
        "fastback": 0.0,
        "grille": "bars",
        "lamps": "rect",
        "gap": 0.1,
        "bed_wall": 0.46,
        "dents": 0.0,
        "scoop": False,
        "vents": False,
        "snorkel": False,
        "rack": False,
        "cage": False,
        "skirt": False,
        "boards": False,
        "tandem": 0.0,
        "dual_gap": 0.0,
        "nose_scale": 0.82,
        "cab_width": 0.93,
        "cab_rear": None,
    }
    filled.update(spec)
    if filled["cab_rear"] is None:
        span = 2.05 if int(filled["doors"]) >= 4 else 1.45
        filled["cab_rear"] = float(filled["cab_front"]) - span
    return filled


def axles(spec: dict) -> dict:
    front = float(spec["wheelbase"]) * 0.5
    rear = -front
    tandem = float(spec.get("tandem", 0.0))
    zs = [front]
    if tandem > 0.0:
        zs.extend([rear + tandem * 0.5, rear - tandem * 0.5])
    else:
        zs.append(rear)
    return {
        "front": front,
        "rear": rear,
        "front_z": front + float(spec["front_over"]),
        "rear_z": rear - float(spec["rear_over"]),
        "zs": zs,
    }


def _arch_edge(spec: dict, axle: dict, z: float) -> tuple[float, float]:
    """Opening-edge height and flare weight at this station.

    The lip stays above the tire crown, so it does not cut across the rim.
    """
    base = float(spec["clearance"]) + (0.2 if spec["family"] == "vintage" else 0.045)
    if spec["family"] == "vintage":
        return base, 0.0
    y = base
    flare_w = 0.0
    reach = TIRE_R * 1.35
    for az in axle["zs"]:
        dz = abs(z - az)
        if dz >= reach:
            continue
        if dz < TIRE_R:
            crown = math.sqrt(max(0.0, TIRE_R * TIRE_R - dz * dz))
            # Always clear the tire silhouette, not a cosine that dips back into the rim.
            y = max(y, TIRE_R + crown + 0.11)
            flare_w = max(flare_w, 1.0 - (dz / TIRE_R) ** 2)
        else:
            t = 1.0 - (dz - TIRE_R) / (reach - TIRE_R)
            y = max(y, lerp(base, TIRE_R + 0.07, t))
            flare_w = max(flare_w, t * 0.4)
    return y, flare_w


def _half_width(spec: dict, axle: dict, z: float, flare_w: float) -> float:
    hw = float(spec["width"]) * 0.5
    cab_rear = float(spec["cab_rear"])
    cab_front = float(spec["cab_front"])
    if spec["family"] == "vintage":
        hw *= 0.78
    if spec["family"] == "stepside" and z < cab_rear:
        hw *= 0.8
    if float(spec.get("dual_gap", 0.0)) > 0.0 and z < cab_rear + 0.15:
        hw += float(spec["dual_gap"]) * 0.45
    if z > cab_front:
        t = smoothstep(cab_front, axle["front_z"], z)
        hw *= lerp(1.0, float(spec["nose_scale"]), t)
    hw += float(spec["flare"]) * flare_w
    if spec["family"] == "sport" and cab_rear < z < cab_front:
        hw += 0.03
    return hw


def _top_line(spec: dict, axle: dict, z: float, edge_y: float) -> float:
    belt = float(spec["belt"])
    cab_front = float(spec["cab_front"])
    top = belt
    if z > cab_front:
        t = smoothstep(cab_front, axle["front_z"], z)
        top = lerp(belt, float(spec["clearance"]) + 0.52, t)
    return max(top, edge_y + 0.035)


def side_point(spec: dict, axle: dict, z: float, v: float, side: float) -> Vector:
    """v=0 on the arch/rocker edge, v=1 on the belt or hood shoulder."""
    edge_y, flare_w = _arch_edge(spec, axle, z)
    top = _top_line(spec, axle, z, edge_y)
    hw = _half_width(spec, axle, z, flare_w)
    t = smoothstep(0.0, 1.0, v)
    y = lerp(edge_y, top, t)
    # Shoulder ridge just under the belt, and a rolled lip at the opening.
    bulge = math.sin(t * math.pi) * (0.012 + float(spec["flare"]) * 0.35 * flare_w)
    if 0.58 < t < 0.8:
        y += 0.018
        bulge += 0.012
    if spec["skirt"] and flare_w < 0.2 and float(spec["cab_rear"]) < z < float(spec["cab_front"]):
        y = min(y, float(spec["clearance"]) + 0.02 + t * 0.2)
    # Rolled flare lip: the opening edge kicks out, then the panel tucks back.
    if t < 0.18:
        bulge += float(spec["flare"]) * (0.55 - t * 2.2) * max(flare_w, 0.35)
    x = side * (hw + bulge)
    return Vector((x, y, z))


def lip_point(spec: dict, axle: dict, z: float, side: float, row: int) -> Vector:
    edge_y, flare_w = _arch_edge(spec, axle, z)
    hw = _half_width(spec, axle, z, flare_w)
    # Over the tire the lip stays on the arch. A hanging lip is what cut the rim.
    drop = 0.0 if flare_w > 0.25 else (0.01 + row * 0.008)
    kick = 0.012 + row * 0.01 + float(spec["flare"]) * flare_w * 0.2
    return Vector((side * (hw + kick), edge_y - drop, z))


def build_side(spec: dict, axle: dict, mats: dict, side: float, dents: list) -> bpy.types.Object | None:
    name = "FenderR" if side > 0 else "FenderL"
    nu, nv = 72, 11
    z0 = axle["rear_z"] + 0.06
    z1 = axle["front_z"] - 0.04
    grid = Grid()
    for row in (1, 0):
        line = []
        for i in range(nu):
            z = lerp(z0, z1, i / (nu - 1))
            line.append(lip_point(spec, axle, z, side, row))
        grid.add(line)
    for j in range(nv):
        v = j / (nv - 1)
        line = []
        for i in range(nu):
            z = lerp(z0, z1, i / (nu - 1))
            line.append(side_point(spec, axle, z, v, side))
        grid.add(line)
    _grooves(grid, spec, axle, z0, z1)
    obj = grid.emit(name, mats["paint"])
    bevel_w = 0.004 if spec["family"] in ("stepside", "square") else 0.007
    return finish(obj, (side, 0.0, 0.0), bevel_width=bevel_w, dents=dents)


def _grooves(grid: Grid, spec: dict, axle: dict, z0: float, z1: float) -> None:
    """Pull a column inward so the door shut line is a real channel."""
    cab_rear = float(spec["cab_rear"])
    cab_front = float(spec["cab_front"])
    span = max(0.3, cab_front - cab_rear)
    fracs = (0.08, 0.5, 0.92) if int(spec["doors"]) >= 4 else (0.1, 0.9)
    seams = [cab_rear + span * f for f in fracs]
    nu = len(grid.rows[0])
    for seam in seams:
        if not (z0 < seam < z1):
            continue
        column = int(round((seam - z0) / (z1 - z0) * (nu - 1)))
        column = clamp(column, 1, nu - 2)
        for row in grid.rows:
            point = row[int(column)]
            inset = 0.02 if point.x > 0 else -0.02
            row[int(column)] = Vector((point.x - inset, point.y - 0.004, point.z))


def cab_point(spec: dict, z: float, v: float, side: float) -> Vector:
    belt = float(spec["belt"])
    roof = float(spec["roof"])
    z0 = float(spec["cab_rear"])
    z1 = float(spec["cab_front"])
    u = clamp((z - z0) / max(0.2, z1 - z0), 0.0, 1.0)
    t = smoothstep(0.0, 1.0, v)
    tumble = float(spec["tumble"]) * (t ** 1.05)
    hw = float(spec["width"]) * 0.5 * float(spec["cab_width"]) * (1.0 - tumble)
    if spec["family"] == "vintage":
        hw *= 0.92
    drop_front = smoothstep(0.55, 1.0, u) * (roof - belt) * float(spec["rake"])
    drop_rear = smoothstep(0.35, 0.0, u) * float(spec["fastback"])
    roof_y = roof - drop_front - drop_rear
    crown = float(spec["crown"]) * t * t
    y = lerp(belt - 0.02, roof_y, t) + crown
    # Rake the A-pillar back as it rises, and lay the fastback roof forward.
    z_pos = z - drop_front * 0.22 * t - float(spec["fastback"]) * 0.15 * t * (1.0 - u)
    shoulder = math.sin(min(t, 0.22) / 0.22 * math.pi) * 0.016 if t < 0.28 else 0.0
    return Vector((side * (hw + shoulder), y, z_pos))


def _window_skip(spec: dict, i: int, j: int, nu: int, nv: int) -> bool:
    """Glass only. The hole stays inside the door so the pillar is a solid panel."""
    u = i / max(1, nu - 2)
    v = j / max(1, nv - 2)
    if not (0.40 < v < 0.72):
        return False
    z0 = float(spec["cab_rear"])
    span = float(spec["cab_front"]) - z0
    z = z0 + u * span
    for a, b in _door_spans(spec):
        width = b - a
        if a + width * 0.18 < z < b - width * 0.18:
            return True
    return False


def _door_spans(spec: dict) -> list[tuple[float, float]]:
    """Door runs from the A-pillar to the bed, with a shut line instead of a slot."""
    z0 = float(spec["cab_rear"])
    z1 = float(spec["cab_front"])
    span = max(0.4, z1 - z0)
    if int(spec["doors"]) >= 4:
        mid = z0 + span * 0.5
        return [(z0 - 0.04, mid - 0.008), (mid + 0.008, z1 + 0.03)]
    # Overlap the bed and the A-pillar so the shut line is paint, not a slot.
    return [(z0 - 0.05, z1 + 0.04)]


def build_cab_side(spec: dict, mats: dict, side: float, dents: list) -> bpy.types.Object | None:
    name = "CabR" if side > 0 else "CabL"
    nu, nv = 36, 14
    z0 = float(spec["cab_rear"])
    z1 = float(spec["cab_front"])
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        for i in range(nu):
            z = lerp(z0, z1, i / (nu - 1))
            row.append(cab_point(spec, z, v, side))
        grid.add(row)
    obj = grid.emit(name, mats["paint"], skip=lambda i, j: _window_skip(spec, i, j, nu, nv))
    bevel_w = 0.0035 if spec["family"] in ("stepside", "square") else 0.006
    return finish(obj, (side, 0.2, 0.0), bevel_width=bevel_w, dents=dents)


def _push_handles(grid: Grid, spec: dict, side: float) -> None:
    nu = len(grid.rows[0])
    nv = len(grid.rows)
    z0 = float(spec["cab_rear"])
    z1 = float(spec["cab_front"])
    for a, b in _door_spans(spec):
        hz = b - (b - a) * 0.18
        hy = 0.22
        for j in range(nv):
            v = j / (nv - 1)
            for i in range(nu):
                z = lerp(z0, z1, i / (nu - 1))
                dz = (z - hz) / 0.07
                dv = (v - hy) / 0.08
                d2 = dz * dz + dv * dv
                if d2 > 1.0:
                    continue
                falloff = (1.0 - d2) ** 1.4
                point = grid.rows[j][i]
                grid.rows[j][i] = Vector((point.x - side * 0.014 * falloff, point.y, point.z - 0.004 * falloff))


def build_roof(spec: dict, mats: dict) -> bpy.types.Object | None:
    nu, nv = 28, 14
    # Run the cap past the cab corners so the A-pillar and the backlight have a lid.
    z0 = float(spec["cab_rear"]) - 0.03
    z1 = float(spec["cab_front"]) + 0.05
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(z0, z1, v)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            left = cab_point(spec, z, 1.0, -1.0)
            right = cab_point(spec, z, 1.0, 1.0)
            point = left.lerp(right, (u + 1.0) * 0.5)
            crown = float(spec["crown"]) * 1.15 * (1.0 - u * u)
            # The crown stays in the middle. The edges drop onto the cab sides.
            edge = abs(u)
            if edge > 0.78:
                crown *= 1.0 - ((edge - 0.78) / 0.22)
                point.y -= 0.01 * ((edge - 0.78) / 0.22)
            point.y += crown
            row.append(point)
        grid.add(row)
    obj = grid.emit("CabRoof", mats["paint"])
    levels = 0 if spec["family"] in ("stepside", "square") else 1
    return finish(obj, (0.0, 1.0, 0.0), subsurf=levels, bevel_width=0.004)


def build_cowl(spec: dict, mats: dict) -> bpy.types.Object | None:
    """Bridge the hood shut line to the windshield so the cowl is not an open slot."""
    nu, nv = 20, 6
    z0 = float(spec["cab_front"]) - 0.07
    z1 = float(spec["cab_front"]) + 0.035
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(z0, z1, v)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            left = cab_point(spec, min(z, float(spec["cab_front"]) - 0.01), 0.015 + v * 0.16, -1.0)
            right = cab_point(spec, min(z, float(spec["cab_front"]) - 0.01), 0.015 + v * 0.16, 1.0)
            point = left.lerp(right, (u + 1.0) * 0.5)
            point.x *= 0.9
            point.z = z + 0.012 * (1.0 - u * u)
            point.y += 0.012 + 0.02 * v
            row.append(point)
        grid.add(row)
    obj = grid.emit("Cowl", mats["paint"])
    return finish(obj, (0.0, 0.35, 1.0), bevel_width=0.003)


def build_hood(spec: dict, axle: dict, mats: dict) -> bpy.types.Object | None:
    nu, nv = 30, 22
    z0 = float(spec["cab_front"]) - 0.02
    z1 = axle["front_z"] - 0.12
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(z0, z1, smoothstep(0.0, 1.0, v))
        _, flare_w = _arch_edge(spec, axle, z)
        hw = _half_width(spec, axle, z, flare_w) * 0.98
        hood_y = lerp(float(spec["belt"]) + 0.015, float(spec["clearance"]) + 0.5, v ** 0.92)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            au = abs(u)
            shut = 0.66
            bulge = float(spec["bulge"]) * math.sin(math.pi * v) * math.exp(-((u) ** 2) / 0.18)
            if au < shut:
                y = hood_y + bulge + float(spec["crown"]) * 0.4 * (1.0 - (u / shut) ** 2)
                x = u / shut * hw * shut
            else:
                t = (au - shut) / (1.0 - shut)
                groove = math.sin(min(t, 0.35) / 0.35 * math.pi) * 0.012 if t < 0.4 else 0.0
                crown_y = _top_line(spec, axle, z, 0.0)
                y = lerp(hood_y - groove, crown_y - 0.02, t)
                x = math.copysign(hw * (shut + (1.0 - shut) * t), u)
            # Scoop tear on the center of desert and overland hoods.
            if spec["scoop"] and au < 0.16 and 0.28 < v < 0.62:
                y += 0.055 * math.sin((v - 0.28) / 0.34 * math.pi) * (1.0 - au / 0.16)
            row.append(Vector((x, y, z)))
        grid.add(row)
    if spec["vents"]:
        _vent_recess(grid)
    obj = grid.emit("Hood", mats["paint"], skip=_vent_skip if spec["vents"] else None)
    return finish(obj, (0.0, 1.0, 0.0), subsurf=1, bevel_width=0.0)


def _vent_recess(grid: Grid) -> None:
    nu = len(grid.rows[0])
    nv = len(grid.rows)
    for j in range(nv):
        v = j / (nv - 1)
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            for center in (-0.28, 0.28):
                d = abs(u - center) / 0.08 + abs(v - 0.55) / 0.08
                if d < 1.0:
                    point = grid.rows[j][i]
                    grid.rows[j][i] = Vector((point.x, point.y - 0.02 * (1.0 - d), point.z))


def _vent_skip(i: int, j: int) -> bool:
    return False


def build_fascia(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    nu, nv = 32, 12
    nose = axle["front_z"] - 0.1
    width = float(spec["width"]) * float(spec["nose_scale"]) * 0.92
    y0 = float(spec["clearance"]) + 0.34
    y1 = float(spec["clearance"]) + 0.62
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            x = u * width * 0.5
            y = lerp(y0, y1, v)
            z = nose - 0.045 * (abs(u) ** 1.35) - 0.02 * ((v - 0.45) ** 2)
            row.append(Vector((x, y, z)))
        grid.add(row)
    _lamp_buckets(grid, spec)
    made = []
    fascia = grid.emit("Fascia", mats["paint"], skip=lambda i, j: _grille_hole(i, j, nu, nv, spec))
    made.append(finish(fascia, (0.0, 0.0, 1.0), subsurf=1))
    made.extend(_grille(spec, mats, nose, width, (y0 + y1) * 0.5))
    made.extend(_lamps(spec, mats, axle, width, y0, y1, front=True))
    return [obj for obj in made if obj is not None]


def _grille_hole(i: int, j: int, nu: int, nv: int, spec: dict) -> bool:
    u = i / max(1, nu - 2)
    v = j / max(1, nv - 2)
    if spec["grille"] == "slit":
        return 0.28 < u < 0.72 and 0.55 < v < 0.68
    return 0.3 < u < 0.7 and 0.22 < v < 0.72


def _lamp_buckets(grid: Grid, spec: dict) -> None:
    nu = len(grid.rows[0])
    nv = len(grid.rows)
    centers = (0.18, 0.82) if spec["lamps"] != "blade" else (0.22, 0.78)
    for j in range(nv):
        v = j / (nv - 1)
        for i in range(nu):
            u = i / (nu - 1)
            for center in centers:
                du = (u - center) / (0.1 if spec["lamps"] != "blade" else 0.14)
                dv = (v - (0.72 if spec["lamps"] == "blade" else 0.62)) / 0.12
                d2 = du * du + dv * dv
                if d2 < 1.0:
                    point = grid.rows[j][i]
                    grid.rows[j][i] = Vector((point.x, point.y, point.z - 0.035 * (1.0 - d2)))


def _grille(spec: dict, mats: dict, nose: float, width: float, y: float) -> list[bpy.types.Object]:
    made: list[bpy.types.Object] = []
    hw = width * 0.22
    backing = new_mesh(
        "GrilleBack",
        [
            Vector((-hw, y - 0.1, nose - 0.06)),
            Vector((hw, y - 0.1, nose - 0.06)),
            Vector((hw, y + 0.1, nose - 0.06)),
            Vector((-hw, y + 0.1, nose - 0.06)),
        ],
        [(0, 1, 2, 3)],
        mats["plastic"],
    )
    made.append(finish(backing, (0.0, 0.0, 1.0), bevel_width=0.0))
    bars = []
    if spec["grille"] == "slit":
        return made
    horizontal = spec["grille"] in ("bars", "grid", "egg")
    vertical = spec["grille"] in ("slots", "grid", "egg")
    if horizontal:
        count = 4 if spec["grille"] != "egg" else 6
        for index in range(count):
            yy = (y - 0.08) + index * (0.16 / max(1, count - 1))
            bars.append(tube("Chrome", [(-hw * 0.92, yy, nose - 0.02), (hw * 0.92, yy, nose - 0.02)], 0.006, mats["chrome"], 3))
    if vertical:
        count = 7 if spec["grille"] != "egg" else 9
        for index in range(count):
            xx = -hw * 0.85 + index * (hw * 1.7 / max(1, count - 1))
            bars.append(tube("Chrome", [(xx, y - 0.09, nose - 0.015), (xx, y + 0.09, nose - 0.015)], 0.005, mats["chrome"], 3))
    surround = tube(
        "Chrome",
        [(-hw, y - 0.11, nose - 0.01), (hw, y - 0.11, nose - 0.01), (hw, y + 0.11, nose - 0.01), (-hw, y + 0.11, nose - 0.01), (-hw, y - 0.11, nose - 0.01)],
        0.008,
        mats["chrome"],
        3,
    )
    bars.append(surround)
    joined = _join("Grille", [obj for obj in bars if obj is not None], mats["chrome"])
    if joined:
        made.append(finish(joined, (0.0, 0.0, 1.0)))
    return made


def _fascia_z(spec: dict, axle: dict, x: float, y: float) -> float:
    """Fascia surface at this lamp, including the bucket recess, so the lens sits on the panel."""
    nose = axle["front_z"] - 0.1
    width = float(spec["width"]) * float(spec["nose_scale"]) * 0.92
    half = max(0.2, width * 0.5)
    u = clamp(x / half, -1.0, 1.0)
    y0 = float(spec["clearance"]) + 0.34
    y1 = float(spec["clearance"]) + 0.62
    v = clamp((y - y0) / max(0.05, y1 - y0), 0.0, 1.0)
    z = nose - 0.045 * (abs(u) ** 1.35) - 0.02 * ((v - 0.45) ** 2)
    centers = (0.18, 0.82) if spec["lamps"] != "blade" else (0.22, 0.78)
    uu = (u + 1.0) * 0.5
    band = 0.1 if spec["lamps"] != "blade" else 0.14
    for center in centers:
        du = (uu - center) / band
        dv = (v - (0.72 if spec["lamps"] == "blade" else 0.62)) / 0.12
        d2 = du * du + dv * dv
        if d2 < 1.0:
            z -= 0.035 * (1.0 - d2)
    return z


def _lamps(spec: dict, mats: dict, axle: dict, width: float, y0: float, y1: float, front: bool) -> list[bpy.types.Object]:
    made = []
    y = lerp(y0, y1, 0.66 if spec["lamps"] != "blade" else 0.78)
    for side, name in ((-1.0, "L"), (1.0, "R")):
        x = side * width * (0.34 if spec["lamps"] != "blade" else 0.28)
        face = _fascia_z(spec, axle, x, y)
        # The housing is buried a few millimetres into the bucket. The lens is the face you see.
        if spec["lamps"] == "round":
            housing = _disc(f"Headlamp{name}", mats["chrome"], 0.09, 0.04, (x, y, face - 0.012))
            lens = _disc(f"HeadlampLens{name}", mats["light"], 0.068, 0.012, (x, y, face + 0.004))
        elif spec["lamps"] == "blade":
            housing = _box_mesh(f"Headlamp{name}", mats["chrome"], (0.32, 0.05, 0.025), (x, y, face - 0.006))
            lens = _box_mesh(f"HeadlampLens{name}", mats["light"], (0.26, 0.024, 0.01), (x, y, face + 0.004))
        else:
            housing = _box_mesh(f"Headlamp{name}", mats["chrome"], (0.22, 0.1, 0.028), (x, y, face - 0.006))
            lens = _box_mesh(f"HeadlampLens{name}", mats["light"], (0.16, 0.062, 0.012), (x, y, face + 0.004))
        made.append(finish(housing, (0.0, 0.0, 1.0), bevel_width=0.006))
        made.append(finish(lens, (0.0, 0.0, 1.0), bevel_width=0.003))
    return [obj for obj in made if obj is not None]


def build_bumper(spec: dict, axle: dict, mats: dict) -> bpy.types.Object | None:
    """A solid bar that wraps the corners back to the fenders, under the fascia."""
    nu, nv = 32, 6
    half = float(spec["width"]) * 0.5 * 0.98
    y0 = float(spec["clearance"]) + 0.02
    # The top of the bar overlaps the fascia so the valence reads as seated, not floating. 
    y1 = float(spec["clearance"]) + 0.42
    nose = axle["front_z"] - 0.145
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        y = lerp(y0, y1, v)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            x = u * half
            wrap = abs(u) ** 1.65
            z = nose - 0.34 * wrap + 0.04 * math.sin(v * math.pi) * (1.0 - wrap)
            row.append(Vector((x, y, z)))
        grid.add(row)
    obj = grid.emit("BumperValence", mats["paint"])
    # Thickness grows back into the fascia, so the bar is a solid, not a slab.
    solidify(obj, 0.075, -1.0)
    return finish(obj, (0.0, 0.0, 1.0), bevel_width=0.004)


def build_glass(spec: dict, mats: dict) -> list[bpy.types.Object]:
    made = []
    made.append(_windshield(spec, mats))
    made.append(_backlight(spec, mats))
    for side in (-1.0, 1.0):
        for index, (a, b) in enumerate(_door_spans(spec)):
            made.append(_side_glass(spec, mats, side, a, b, index))
    return [obj for obj in made if obj is not None]


def _windshield(spec: dict, mats: dict) -> bpy.types.Object | None:
    nu, nv = 18, 10
    grid = Grid()
    z1 = float(spec["cab_front"])
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        drop = float(spec["rake"]) * (float(spec["roof"]) - float(spec["belt"])) * v
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            left = cab_point(spec, z1 - 0.02, v * 0.92 + 0.04, -1.0)
            right = cab_point(spec, z1 - 0.02, v * 0.92 + 0.04, 1.0)
            point = left.lerp(right, (u + 1.0) * 0.5)
            point.x *= 0.86
            point.z += 0.02 + 0.015 * (1.0 - u * u)
            point.y -= drop * 0.05
            row.append(point)
        grid.add(row)
    obj = grid.emit("GlassWindshield", mats["glass"])
    return finish(obj, (0.0, 0.15, 1.0))


def _backlight(spec: dict, mats: dict) -> bpy.types.Object | None:
    nu, nv = 14, 8
    grid = Grid()
    z0 = float(spec["cab_rear"])
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            left = cab_point(spec, z0 + 0.03, 0.2 + v * 0.7, -1.0)
            right = cab_point(spec, z0 + 0.03, 0.2 + v * 0.7, 1.0)
            point = left.lerp(right, (u + 1.0) * 0.5)
            point.x *= 0.8
            point.z -= 0.015
            row.append(point)
        grid.add(row)
    obj = grid.emit("GlassRear", mats["glass"])
    return finish(obj, (0.0, 0.1, -1.0))


def _side_glass(spec: dict, mats: dict, side: float, z_a: float, z_b: float, index: int) -> bpy.types.Object | None:
    nu, nv = 12, 8
    grid = Grid()
    for j in range(nv):
        v = 0.28 + 0.5 * j / (nv - 1)
        row = []
        for i in range(nu):
            z = lerp(z_a + 0.04, z_b - 0.04, i / (nu - 1))
            point = cab_point(spec, z, v, side)
            point.x += side * 0.012
            row.append(point)
        grid.add(row)
    label = "GlassDoor%s%s" % ("R" if side > 0 else "L", index)
    obj = grid.emit(label, mats["glass"])
    return finish(obj, (side, 0.0, 0.0))


def build_bed(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    if spec["family"] == "flatbed":
        return _flatbed(spec, axle, mats)
    bed_front = float(spec["cab_rear"]) - float(spec["gap"])
    bed_rear = axle["rear_z"] + 0.16
    if bed_front - bed_rear < 0.45:
        bed_front = bed_rear + 0.55
    mid = (bed_front + bed_rear) * 0.5
    length = bed_front - bed_rear
    hw = float(spec["width"]) * (0.4 if spec["family"] == "stepside" else 0.46)
    if float(spec.get("dual_gap", 0.0)) > 0.0:
        hw += float(spec["dual_gap"]) * 0.25
    floor_y = float(spec["clearance"]) + 0.2
    wall = float(spec["bed_wall"])
    made: list[bpy.types.Object] = []
    made.append(_bed_floor(spec, axle, mats, bed_front, bed_rear, hw, floor_y))
    for side in (-1.0, 1.0):
        made.append(_bed_wall(spec, mats, side, bed_front, bed_rear, hw, floor_y, wall, outer=True))
        made.append(_bed_wall(spec, mats, side, bed_front, bed_rear, hw - 0.045, floor_y + 0.02, wall * 0.86, outer=False))
        made.extend(_stakes(spec, mats, side, bed_front, bed_rear, hw, floor_y + wall))
    bulk = _box_mesh("BedBulkhead", mats["plastic"], (hw * 1.7, wall * 0.85, 0.03), (0.0, floor_y + wall * 0.45, bed_front - 0.02))
    made.append(finish(bulk, (0.0, 0.0, -1.0), bevel_width=0.004))
    made.append(_tailgate(spec, mats, hw, floor_y, wall, bed_rear))
    made.extend(_tails(spec, mats, hw, floor_y, wall, bed_rear))
    if spec["cage"]:
        made.extend(_cage(mats, hw, floor_y + wall, bed_front, bed_rear))
    if spec["rack"]:
        made.append(_rack(spec, mats, hw, bed_front, floor_y + wall))
    return [obj for obj in made if obj is not None]


def _bed_floor(spec, axle, mats, bed_front, bed_rear, hw, floor_y) -> bpy.types.Object | None:
    nu, nv = 16, 28
    grid = Grid()
    rear_axles = [z for z in axle["zs"] if z < float(spec["cab_front"]) - 0.2]
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(bed_rear + 0.04, bed_front - 0.05, v)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            x = u * hw * 0.92
            rib = 0.012 * abs(math.sin(v * math.pi * 8.0))
            hump = 0.0
            for az in rear_axles:
                dz = (z - az) / 0.3
                side = smoothstep(0.2, 0.85, abs(u))
                hump += 0.16 * math.exp(-dz * dz) * side
            row.append(Vector((x, floor_y + rib + hump, z)))
        grid.add(row)
    obj = grid.emit("BedFloor", mats["liner"])
    return finish(obj, (0.0, 1.0, 0.0), bevel_width=0.0)


def _bed_wall(spec, mats, side, bed_front, bed_rear, hw, floor_y, wall, outer: bool) -> bpy.types.Object | None:
    nu, nv = 26, 8
    grid = Grid()
    name = ("BedSideR" if side > 0 else "BedSideL") if outer else ("BedInnerR" if side > 0 else "BedInnerL")
    mat = mats["paint"] if outer else mats["liner"]
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            z = lerp(bed_rear, bed_front, u)
            y = floor_y + wall * v
            flare = 0.0
            if outer and spec["family"] == "stepside":
                flare = 0.06 * math.sin(v * math.pi)
            x = side * (hw + flare)
            # Top rail lip.
            if outer and v > 0.92:
                x += side * 0.02
            row.append(Vector((x, y, z)))
        grid.add(row)
    obj = grid.emit(name, mat)
    outward = (side, 0.0, 0.0) if outer else (-side, 0.0, 0.0)
    return finish(obj, outward, bevel_width=0.004 if outer else 0.0)


def _stakes(spec, mats, side, bed_front, bed_rear, hw, rail_y) -> list[bpy.types.Object]:
    made = []
    count = 4
    length = bed_front - bed_rear
    for index in range(count):
        z = bed_rear + 0.12 + index * (length - 0.2) / max(1, count - 1)
        pocket = _box_mesh(
            "Stake",
            mats["plastic"],
            (0.045, 0.07, 0.045),
            (side * (hw + 0.01), rail_y + 0.02, z),
        )
        made.append(pocket)
    joined = _join("Stake%s" % ("R" if side > 0 else "L"), [obj for obj in made if obj], mats["plastic"])
    if joined is None:
        return []
    return [finish(joined, (side, 0.0, 0.0), bevel_width=0.002)]


def _tail_sheet(hw: float, wall: float, z: float, mats) -> bpy.types.Object | None:
    nu, nv = 16, 8
    grid = Grid()
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        for i in range(nu):
            u = lerp(-1.0, 1.0, i / (nu - 1))
            rib = 0.004 * math.sin(v * math.pi * 3.0)
            row.append(Vector((u * hw * 0.98, wall * 0.98 * v, z - rib)))
        grid.add(row)
    return grid.emit("Tailgate", mats["paint"])


def _tailgate(spec, mats, hw, floor_y, wall, bed_rear) -> bpy.types.Object | None:
    """Closed gate. The rear face points backward so it is solid from behind the truck."""
    outer = _tail_sheet(hw, wall, -0.018, mats)
    inner = _tail_sheet(hw, wall, 0.012, mats)
    if outer:
        orient(outer, (0.0, 0.0, -1.0))
    if inner:
        orient(inner, (0.0, 0.0, 1.0))
    obj = _join("Tailgate", [outer, inner], mats["paint"])
    if obj is None:
        return None
    obj.location = Vector((0.0, floor_y + 0.01, bed_rear - 0.01))
    return finish(obj, (0.0, 0.0, -1.0), bevel_width=0.0, orient_mesh=False)


def _tails(spec, mats, hw, floor_y, wall, bed_rear) -> list[bpy.types.Object]:
    made = []
    y = floor_y + wall * 0.55
    for side, name in ((-1.0, "L"), (1.0, "R")):
        x = side * hw * 0.72
        housing = _box_mesh(f"Taillamp{name}", mats["chrome"], (0.14, 0.08, 0.02), (x, y, bed_rear - 0.02))
        lens = _box_mesh(f"TaillampLens{name}", mats["tail"], (0.1, 0.05, 0.012), (x, y, bed_rear - 0.032))
        made.append(finish(housing, (0.0, 0.0, -1.0), bevel_width=0.004))
        made.append(finish(lens, (0.0, 0.0, -1.0), bevel_width=0.002))
    plate = _box_mesh("Plate", mats["plate"], (0.2, 0.06, 0.008), (0.0, floor_y + wall * 0.32, bed_rear - 0.03))
    made.append(finish(plate, (0.0, 0.0, -1.0)))
    return [obj for obj in made if obj is not None]


def _flatbed(spec, axle, mats) -> list[bpy.types.Object]:
    bed_front = float(spec["cab_rear"]) - float(spec["gap"])
    bed_rear = axle["rear_z"] + 0.12
    hw = float(spec["width"]) * 0.48
    deck_y = float(spec["clearance"]) + 0.34
    made = []
    deck = _bed_floor(spec, axle, mats, bed_front, bed_rear, hw, deck_y)
    if deck:
        deck.name = "BedFloor"
        made.append(deck)
    rail = _box_mesh("BedRail", mats["paint"], (hw * 1.95, 0.05, 0.06), (0.0, deck_y + 0.04, bed_rear))
    made.append(finish(rail, (0.0, 1.0, 0.0), bevel_width=0.003))
    for side in (-1.0, 1.0):
        made.extend(_stakes(spec, mats, side, bed_front, bed_rear, hw, deck_y + 0.02))
    gate = _tailgate(spec, mats, hw, deck_y, 0.16, bed_rear)
    made.append(gate)
    made.append(_rack(spec, mats, hw, bed_front, deck_y))
    plate = _box_mesh("Plate", mats["plate"], (0.18, 0.05, 0.008), (0.0, deck_y - 0.04, bed_rear - 0.02))
    made.append(finish(plate, (0.0, 0.0, -1.0)))
    return [obj for obj in made if obj is not None]


def _cage(mats, hw, rail_y, bed_front, bed_rear) -> list[bpy.types.Object]:
    made = []
    for z in (lerp(bed_rear, bed_front, 0.35), lerp(bed_rear, bed_front, 0.7)):
        hoop = tube(
            "Cage",
            [(-hw * 0.85, rail_y, z), (-hw * 0.7, rail_y + 0.42, z), (hw * 0.7, rail_y + 0.42, z), (hw * 0.85, rail_y, z)],
            0.016,
            mats["plastic"],
            4,
        )
        if hoop:
            made.append(finish(hoop, (0.0, 1.0, 0.0)))
    return made


def _rack(spec, mats, hw, bed_front, rail_y) -> bpy.types.Object | None:
    top = float(spec["roof"]) - 0.05
    obj = tube(
        "Rack",
        [(-hw, rail_y, bed_front), (-hw, top, bed_front), (hw, top, bed_front), (hw, rail_y, bed_front)],
        0.02,
        mats["plastic"],
        4,
    )
    return finish(obj, (0.0, 0.0, 1.0)) if obj else None


def build_pontoons(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    if spec["family"] != "vintage":
        return []
    made = []
    arch_r = 0.5 * float(spec["arch"])
    for az in axle["zs"]:
        for side in (-1.0, 1.0):
            name = "Pontoon%s%s" % ("F" if az > 0 else "R", "R" if side > 0 else "L")
            grid = Grid()
            nu, nv = 22, 8
            for j in range(nv):
                t = j / (nv - 1)
                row = []
                for i in range(nu):
                    ang = math.pi * i / (nu - 1)
                    rad = arch_r * (0.62 + 0.4 * t)
                    z = az + math.cos(ang) * rad
                    y = TIRE_R + math.sin(ang) * rad * 0.92
                    x = side * (float(spec["track"]) * 0.5 + 0.06 + t * 0.22)
                    row.append(Vector((x, y, z)))
                grid.add(row)
            obj = grid.emit(name, mats["paint"])
            made.append(finish(obj, (side, 0.4, 0.0), subsurf=1))
    board_y = float(spec["clearance"]) + 0.18
    board = _box_mesh("RunningBoard", mats["paint"], (float(spec["width"]) * 0.42, 0.025, float(spec["wheelbase"]) * 0.55), (0.0, board_y, 0.0))
    made.append(finish(board, (0.0, 1.0, 0.0), bevel_width=0.004))
    return [obj for obj in made if obj is not None]


def build_mirrors(spec: dict, mats: dict) -> list[bpy.types.Object]:
    """Stalk starts on the A-pillar skin. The head is the only part out in the air."""
    made = []
    z = float(spec["cab_front"]) - 0.07
    for side, name in ((-1.0, "L"), (1.0, "R")):
        skin = cab_point(spec, z, 0.52, side)
        skin.x += side * 0.004
        root = empty(f"Mirror{name}", (skin.x, skin.y, skin.z))
        stalk = tube(
            "Plastic",
            [(0.0, 0.0, 0.0), (side * 0.06, 0.02, 0.012), (side * 0.11, 0.012, 0.02)],
            0.011,
            mats["plastic"],
            3,
        )
        head = _box_mesh("Plastic", mats["plastic"], (0.05, 0.07, 0.032), (side * 0.125, 0.012, 0.018))
        glass = _box_mesh("Glass", mats["glass"], (0.008, 0.048, 0.04), (side * 0.148, 0.012, 0.018))
        for part in (stalk, head, glass):
            if part is None:
                continue
            part.parent = root
        if head:
            finish(head, (side, 0.0, 0.0), bevel_width=0.003)
        if glass:
            finish(glass, (side, 0.0, 0.0))
        if stalk:
            finish(stalk, (side, 0.0, 0.0))
        made.append(root)
    return made


def build_chassis(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    y = float(spec["clearance"]) * 0.45 + 0.03
    z0 = axle["rear_z"] + 0.25
    z1 = axle["front_z"] - 0.35
    mid = (z0 + z1) * 0.5
    length = max(0.4, z1 - z0)
    made = []
    for side in (-1.0, 1.0):
        rail = _box_mesh("Chassis", mats["plastic"], (0.08, 0.1, length), (side * 0.42, y, mid))
        made.append(rail)
    for z in (z0 + length * 0.18, mid, z1 - length * 0.16):
        made.append(_box_mesh("Chassis", mats["plastic"], (0.78, 0.05, 0.07), (0.0, y, z)))
    made.append(_box_mesh("Chassis", mats["plastic"], (0.55, 0.035, length * 0.42), (0.0, y + 0.02, mid)))
    pipe = tube("Chrome", [(0.52, y - 0.02, z1 - 0.3), (0.52, y - 0.02, z0 + 0.4), (0.62, y - 0.03, z0 + 0.08)], 0.026, mats["chrome"], 4)
    made.append(pipe)
    if spec["family"] == "overland" or spec.get("snorkel"):
        skid = _box_mesh("Chassis", mats["plastic"], (0.7, 0.02, 0.7), (0.0, y - 0.02, z1 - 0.2))
        made.append(skid)
    joined = _join("Chassis", [obj for obj in made if obj is not None and obj.type == "MESH"], mats["plastic"])
    out = []
    if joined:
        out.append(finish(joined, (0.0, -1.0, 0.0), bevel_width=0.0))
    return out


def build_details(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    out = []
    if spec["snorkel"] or spec["family"] == "overland":
        x = float(spec["width"]) * 0.5 * float(spec["cab_width"])
        snorkel = tube(
            "Plastic",
            [(x - 0.02, float(spec["belt"]) - 0.05, float(spec["cab_front"]) - 0.05), (x + 0.04, float(spec["belt"]) + 0.35, float(spec["cab_front"]) - 0.12), (x + 0.02, float(spec["roof"]) - 0.04, float(spec["cab_front"]) - 0.2)],
            0.035,
            mats["plastic"],
            5,
        )
        if snorkel:
            out.append(finish(snorkel, (1.0, 0.0, 0.0)))
    if spec["skirt"]:
        for side in (-1.0, 1.0):
            skirt = _box_mesh(
                "Skirt",
                mats["plastic"],
                (0.04, 0.1, float(spec["wheelbase"]) * 0.42),
                (side * float(spec["width"]) * 0.5, float(spec["clearance"]) + 0.06, 0.05),
            )
            out.append(finish(skirt, (side, 0.0, 0.0), bevel_width=0.003))
    return [obj for obj in out if obj is not None]


def build_interior(spec: dict, mats: dict) -> list[bpy.types.Object]:
    z0 = float(spec["cab_rear"])
    z1 = float(spec["cab_front"])
    belt = float(spec["belt"])
    made = []
    for t in (0.4, 0.68):
        z = lerp(z0, z1, t)
        for side in (-1.0, 1.0):
            cushion = _box_mesh("Interior", mats["interior"], (0.28, 0.08, 0.28), (side * 0.22, belt + 0.08, z))
            back = _box_mesh("Interior", mats["interior"], (0.28, 0.28, 0.06), (side * 0.22, belt + 0.28, z - 0.1))
            made.extend([cushion, back])
    dash = _box_mesh("Interior", mats["interior"], (0.85, 0.12, 0.22), (0.0, belt + 0.16, z1 - 0.28))
    made.append(dash)
    wheel = tube("Interior", [(0.28, belt + 0.28, z1 - 0.42), (0.28, belt + 0.42, z1 - 0.36)], 0.012, mats["interior"], 4)
    made.append(wheel)
    joined = _join("Interior", [obj for obj in made if obj is not None], mats["interior"])
    if joined is None:
        return []
    return [finish(joined, (0.0, 1.0, 0.0))]


def style_dents(spec: dict, axle: dict) -> list[tuple[Vector, float, float]]:
    amount = float(spec.get("dents", 0.0))
    if amount <= 0.02:
        return []
    rng = random.Random(spec["id"])
    dents = []
    for _ in range(int(2 + amount * 4)):
        side = rng.choice((-1.0, 1.0))
        z = lerp(axle["rear_z"] + 0.3, float(spec["cab_front"]) - 0.1, rng.random())
        y = lerp(float(spec["clearance"]) + 0.25, float(spec["belt"]) - 0.05, rng.random())
        x = side * float(spec["width"]) * 0.48
        dents.append((Vector((x, y, z)), 0.16 + rng.random() * 0.12, 0.012 + amount * 0.02))
    return dents


def _force_outward(obj: bpy.types.Object | None, outward: tuple[float, float, float]) -> None:
    if obj is None or obj.type != "MESH":
        return
    import bmesh

    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.normal_update()
    direction = Vector(outward)
    if direction.length < 1e-6:
        bm.free()
        return
    direction.normalize()
    # A closed shell's normals cancel. Judge only the faces on the outside.
    scored = []
    for face in bm.faces:
        center = face.calc_center_median()
        scored.append((center.dot(direction), face.normal.dot(direction)))
    scored.sort(key=lambda item: item[0])
    outer = scored[int(len(scored) * 0.7) :] or scored
    if sum(normal for _, normal in outer) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _hinge_rear(obj: bpy.types.Object | None) -> None:
    """Put the object origin on the rearmost vertices so a rotation lifts the nose."""
    if obj is None or obj.type != "MESH":
        return
    cowl = min(v.co.z for v in obj.data.vertices)
    for vert in obj.data.vertices:
        vert.co.z -= cowl
    obj.location.z += cowl
    obj.data.update()


def _door_point(spec: dict, axle: dict, z: float, v: float, side: float, u: float) -> Vector:
    """Closed door skin. The bottom meets the fender; the edges tuck in for a shut line."""
    if v < 0.30:
        t = v / 0.30
        fender = side_point(spec, axle, z, lerp(0.58, 1.0, t), side)
        belt = cab_point(spec, z, 0.02, side)
        point = fender.lerp(belt, t)
        point.x += side * lerp(0.008, 0.014, t)
    else:
        cv = lerp(0.03, 0.92, (v - 0.30) / 0.70)
        point = cab_point(spec, z, cv, side)
        point.x += side * 0.014
    edge = min(u, 1.0 - u)
    if edge < 0.07:
        point.x -= side * (1.0 - edge / 0.07) * 0.007
    if v < 0.05:
        point.y -= 0.008 * (1.0 - v / 0.05)
    return point


def _window_rubber(spec: dict, side: float, z_a: float, z_b: float, mats: dict) -> bpy.types.Object | None:
    """A frame that follows the aperture, sitting in the hole rather than outboard of the door."""
    span = max(0.2, z_b - z_a)
    z0 = z_a + span * 0.16
    z1 = z_b - span * 0.16
    cv0, cv1 = 0.24, 0.72
    pts: list[tuple[float, float, float]] = []
    steps = 5
    for i in range(steps):
        z = lerp(z0, z1, i / (steps - 1))
        p = cab_point(spec, z, cv0, side)
        p.x += side * 0.006
        pts.append((p.x, p.y, p.z))
    for i in range(1, steps):
        cv = lerp(cv0, cv1, i / (steps - 1))
        p = cab_point(spec, z1, cv, side)
        p.x += side * 0.006
        pts.append((p.x, p.y, p.z))
    for i in range(1, steps):
        z = lerp(z1, z0, i / (steps - 1))
        p = cab_point(spec, z, cv1, side)
        p.x += side * 0.006
        pts.append((p.x, p.y, p.z))
    for i in range(1, steps):
        cv = lerp(cv1, cv0, i / (steps - 1))
        p = cab_point(spec, z0, cv, side)
        p.x += side * 0.006
        pts.append((p.x, p.y, p.z))
    pts.append(pts[0])
    return tube("Rubber", pts, 0.007, mats["rubber"], 3)


def build_doors(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    """Solid shut doors. Origin sits on the front edge so a hit can still swing them."""
    made: list[bpy.types.Object] = []
    handles: list[bpy.types.Object] = []
    rubbers: list[bpy.types.Object] = []
    spans = _door_spans(spec)
    tags = ["F", "R"]
    for side in (-1.0, 1.0):
        side_name = "R" if side > 0 else "L"
        for index, (z_a, z_b) in enumerate(spans):
            tag = tags[index] if index < len(tags) else str(index)
            nu, nv = 16, 12
            grid = Grid()
            for j in range(nv):
                v = j / (nv - 1)
                row = []
                for i in range(nu):
                    u = i / (nu - 1)
                    z = lerp(z_a + 0.004, z_b - 0.004, u)
                    row.append(_door_point(spec, axle, z, v, side, u))
                grid.add(row)

            def _hole(i: int, j: int, nv=nv, nu=nu) -> bool:
                return 0.48 < (j / max(1, nv - 2)) < 0.78 and 0.22 < (i / max(1, nu - 2)) < 0.78

            obj = grid.emit(f"Door{tag}{side_name}", mats["paint"], skip=_hole)
            if obj is None:
                continue
            # One outward skin. A solidified shell was flipping patches and
            # the back-face cull made the door disappear.
            orient(obj, (side, 0.0, 0.0))
            hinge_z = z_b - 0.02
            skin = _door_point(spec, axle, hinge_z, 0.45, side, 0.5)
            hinge = Vector((skin.x, skin.y, hinge_z))
            for vert in obj.data.vertices:
                vert.co -= hinge
            obj.location = hinge
            made.append(finish(obj, (side, 0.0, 0.0), bevel_width=0.002, orient_mesh=True))
            rubber = _window_rubber(spec, side, z_a, z_b, mats)
            if rubber:
                rubbers.append(rubber)
            hz = lerp(z_a, z_b, 0.78)
            pull = _door_point(spec, axle, hz, 0.34, side, 0.78)
            # A short pull, a centimetre proud of the skin, not a bar wider than the door.
            handle = _box_mesh(
                "Chrome",
                mats["chrome"],
                (0.012, 0.016, 0.058),
                (pull.x + side * 0.008, pull.y, pull.z),
            )
            if handle:
                handles.append(handle)
    joined_handles = _join("DoorHandles", handles, mats["chrome"])
    if joined_handles:
        made.append(finish(joined_handles, (1.0, 0.0, 0.0), bevel_width=0.0012))
    joined_rubber = _join("WindowRubber", rubbers, mats["rubber"])
    if joined_rubber:
        made.append(finish(joined_rubber, (1.0, 0.0, 0.0), bevel_width=0.0))
    return [obj for obj in made if obj is not None]


def build_trim(spec: dict, axle: dict, mats: dict) -> list[bpy.types.Object]:
    """Wipers, a fuel door, a fictional badge, axles, and a tailpipe."""
    made: list[bpy.types.Object] = []
    belt = float(spec["belt"])
    z1 = float(spec["cab_front"])
    # Wipers parked at the base of the glass.
    for side, reach in ((-0.28, 0.34), (0.08, 0.3)):
        blade = tube(
            "Plastic",
            [(side, belt + 0.16, z1 + 0.02), (side + reach, belt + 0.42, z1 - 0.08)],
            0.008,
            mats["plastic"],
            3,
        )
        if blade:
            made.append(finish(blade, (0.0, 1.0, 0.0)))
    fuel = _box_mesh(
        "FuelDoor",
        mats["paint"],
        (0.012, 0.12, 0.16),
        (float(spec["width"]) * 0.49, belt - 0.08, float(spec["cab_rear"]) + 0.12),
    )
    made.append(finish(fuel, (1.0, 0.0, 0.0), bevel_width=0.002))
    badge = _box_mesh("Badge", mats["chrome"], (0.16, 0.05, 0.012), (0.0, float(spec["clearance"]) + 0.5, axle["front_z"] - 0.06))
    made.append(finish(badge, (0.0, 0.0, 1.0), bevel_width=0.003))
    # Axles and a simple A-arm so the underside is not an empty shadow.
    y = float(spec["clearance"]) * 0.55
    for z in axle["zs"]:
        beam = _box_mesh("Chassis", mats["plastic"], (float(spec["track"]) * 0.92, 0.06, 0.06), (0.0, y, z))
        made.append(beam)
        for side in (-1.0, 1.0):
            arm = tube(
                "Chassis",
                [(side * 0.15, y + 0.04, z), (side * float(spec["track"]) * 0.42, y - 0.02, z + 0.12)],
                0.015,
                mats["plastic"],
                3,
            )
            if arm:
                made.append(arm)
    tip = _box_mesh(
        "Chrome",
        mats["chrome"],
        (0.05, 0.05, 0.12),
        (float(spec["width"]) * 0.32, float(spec["clearance"]) + 0.08, axle["rear_z"] + 0.08),
    )
    made.append(finish(tip, (0.0, 0.0, -1.0), bevel_width=0.002))
    # Reflectors sit just behind the lens, on the fascia bucket, not in open air.
    width = float(spec["width"]) * float(spec["nose_scale"]) * 0.92
    y_lamp = float(spec["clearance"]) + 0.34 + (0.62 - 0.34) * 0.66
    for side in (-1.0, 1.0):
        x = side * width * 0.34
        face = _fascia_z(spec, axle, x, y_lamp)
        bowl = _box_mesh("Chrome", mats["chrome"], (0.1, 0.05, 0.012), (x, y_lamp, face - 0.02))
        made.append(bowl)
    return [obj for obj in made if obj is not None]


def build_truck(spec: dict) -> list[bpy.types.Object]:
    spec = normalize(spec)
    mats = palette()
    axle = axles(spec)
    dents = style_dents(spec, axle)
    objects: list[bpy.types.Object] = []
    for side in (-1.0, 1.0):
        objects.append(build_side(spec, axle, mats, side, dents if side > 0 else dents[:2]))
        objects.append(build_cab_side(spec, mats, side, dents[1:3] if dents else []))
    objects.append(build_roof(spec, mats))
    objects.append(build_cowl(spec, mats))
    hood = build_hood(spec, axle, mats)
    _hinge_rear(hood)
    objects.append(hood)
    objects.extend(build_doors(spec, axle, mats))
    objects.extend(build_trim(spec, axle, mats))
    objects.extend(build_fascia(spec, axle, mats))
    objects.append(build_bumper(spec, axle, mats))
    objects.extend(build_glass(spec, mats))
    objects.extend(build_bed(spec, axle, mats))
    objects.extend(build_pontoons(spec, axle, mats))
    objects.extend(build_mirrors(spec, mats))
    objects.extend(build_chassis(spec, axle, mats))
    objects.extend(build_details(spec, axle, mats))
    objects.extend(build_interior(spec, mats))
    front_z = axle["front_z"]
    rear_z = axle["rear_z"]
    anchors = {
        "anchor_bumper_front": (0.0, float(spec["clearance"]) + 0.18, front_z - 0.02),
        "anchor_bumper_rear": (0.0, float(spec["clearance"]) + 0.2, rear_z + 0.04),
        "anchor_lightbar": (0.0, float(spec["roof"]) + 0.04, float(spec["cab_front"]) - 0.05),
        "anchor_exhaust": (float(spec["width"]) * 0.28, float(spec["clearance"]) + 0.08, rear_z + 0.12),
        "anchor_spoiler": (0.0, float(spec["belt"]) * 0.55 + 0.28, rear_z + 0.22),
    }
    for name, loc in anchors.items():
        objects.append(empty(name, loc))
    return [obj for obj in objects if obj is not None]


def _dup_world(src: bpy.types.Object) -> bpy.types.Object | None:
    if src is None or src.type != "MESH":
        return None
    mesh = src.data.copy()
    obj = bpy.data.objects.new(src.name + "_lodsrc", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = src.matrix_world.copy()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def _clean_lod(obj: bpy.types.Object) -> None:
    import bmesh

    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    loose = [vert for vert in bm.verts if not vert.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(mesh)
    bm.free()
    mesh.validate(verbose=False)
    mesh.update()


def _grow_together(obj: bpy.types.Object, scale: float) -> None:
    """Grow the whole shell from its center so doors and the roof stay attached."""
    mesh = obj.data
    if mesh is None or len(mesh.vertices) == 0 or abs(scale - 1.0) < 1e-5:
        return
    center = Vector((0.0, 0.0, 0.0))
    for vert in mesh.vertices:
        center += vert.co
    center /= float(len(mesh.vertices))
    for vert in mesh.vertices:
        vert.co = center + (vert.co - center) * scale
    mesh.update()


def build_coarse_lods(sources: list, level: int, target: int) -> list:
    """One decimated mesh per material. Names contain lod so the lot can swap them in."""
    groups: dict[str, list] = {}
    for src in sources:
        if src is None or src.type != "MESH" or "lod" in src.name.lower():
            continue
        dup = _dup_world(src)
        if dup is None:
            continue
        mat_name = dup.data.materials[0].name if dup.data.materials else "Plastic"
        dup.name = f"Lod{level}{mat_name}{len(groups.get(mat_name, []))}"
        groups.setdefault(mat_name, []).append(dup)
    current = 0
    for bucket in groups.values():
        current += tri_count(bucket)
    if current <= 0:
        return []
    ratio = clamp(target / float(current), 0.02, 0.85)
    made = []
    for bucket in groups.values():
        if len(bucket) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            for obj in bucket:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = bucket[0]
            with bpy.context.temp_override(active_object=bucket[0], selected_objects=bucket, selected_editable_objects=bucket, object=bucket[0]):
                bpy.ops.object.join()
            obj = bpy.context.view_layer.objects.active
        else:
            obj = bucket[0]
        mat_name = obj.data.materials[0].name if obj.data.materials else "Part"
        obj.name = f"Lod{level}{mat_name}"
        obj.data.name = obj.name
        if len(obj.data.polygons) < 8:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        if len(obj.data.vertices) < 3 or len(obj.data.polygons) < 1:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        _clean_lod(obj)
        if len(obj.data.polygons) < 1:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        made.append(obj)
    return made


def export_truck(spec: dict, out_path: Path, preview_dir: Path | None = None) -> int:
    reset_scene()
    objects = build_truck(spec)
    hi = [obj for obj in objects if obj is not None and obj.type == "MESH"]
    objects.extend(build_coarse_lods(hi, 1, 7000))
    objects.extend(build_coarse_lods(hi, 2, 3400))
    count = tri_count([obj for obj in objects if obj is not None and "lod" not in obj.name.lower()])
    export_glb(objects, out_path)
    print(f"exported {out_path.name} tris={count}")
    if preview_dir is not None:
        render_views(spec, preview_dir)
    return count


def render_views(spec: dict, preview_dir: Path) -> None:
    preview_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.film_transparent = False
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 12
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.58, 0.6, 0.64, 1.0)
        bg.inputs["Strength"].default_value = 0.45
    _area("Key", (3.4, 4.6, 3.6), 2500, (4.0, 2.2), (1.0, 0.96, 0.9))
    _area("Fill", (-3.2, 2.4, 2.2), 700, (2.5, 1.6), (0.75, 0.82, 1.0))
    _area("Rim", (-1.5, 3.2, -4.2), 1400, (3.0, 1.2), (1.0, 0.9, 0.8))
    ground = new_mesh(
        "Ground",
        [Vector((-8, 0, -8)), Vector((8, 0, -8)), Vector((8, 0, 8)), Vector((-8, 0, 8))],
        [(0, 3, 2, 1)],
        make_ground(),
    )
    axle = axles(normalize(spec))
    length = max(4.2, axle["front_z"] - axle["rear_z"])
    target = Vector((0.0, float(spec["roof"]) * 0.46, (axle["front_z"] + axle["rear_z"]) * 0.15))
    views = {
        "front": (Vector((length * 0.95, float(spec["roof"]) * 1.15, length * 0.95)), target, length * 1.45),
        "rear": (Vector((length * 0.9, float(spec["roof"]) * 1.05, -length * 0.95)), target, length * 1.45),
        "bed": (
            Vector((float(spec["width"]) * 0.35, float(spec["roof"]) + 2.4, axle["rear_z"] - 0.35)),
            Vector((0.0, float(spec["clearance"]) + 0.45, (float(spec["cab_rear"]) + axle["rear_z"]) * 0.45)),
            length * 1.05,
        ),
    }
    for view, (loc, look, scale) in views.items():
        cam = _camera(loc, look, 36)
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = scale
        scene.camera = cam
        scene.render.filepath = str(preview_dir / f"{spec['id']}-{view}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
    if ground:
        bpy.data.objects.remove(ground, do_unlink=True)


def make_ground():
    from lib_geom import make_mat

    return make_mat("Ground", (0.45, 0.46, 0.48), 0.0, 0.72)


def _camera(loc: Vector, target: Vector, lens: float) -> bpy.types.Object:
    from mathutils import Matrix

    data = bpy.data.cameras.new("Cam")
    data.lens = lens
    data.clip_start = 0.05
    data.clip_end = 80.0
    cam = bpy.data.objects.new("Cam", data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    # The mesh is authored Y-up inside Blender's Z-up world, so the camera's
    # up axis has to follow the truck (world Y), not Blender's world Z.
    forward = (target - loc).normalized()
    up = Vector((0.0, 1.0, 0.0))
    z_axis = -forward
    x_axis = up.cross(z_axis)
    if x_axis.length < 1e-6:
        x_axis = Vector((1.0, 0.0, 0.0))
    x_axis.normalize()
    y_axis = z_axis.cross(x_axis).normalized()
    rot = Matrix((x_axis, y_axis, z_axis)).transposed()
    cam.rotation_euler = rot.to_euler()
    return cam


def _area(name: str, loc: tuple, energy: float, size: tuple, color: tuple) -> None:
    light = bpy.data.lights.new(name, "AREA")
    light.energy = energy
    light.shape = "RECTANGLE"
    light.size = size[0]
    light.size_y = size[1]
    light.color = color
    obj = bpy.data.objects.new(name, light)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    direction = Vector((0.0, 0.7, 0.2)) - Vector(loc)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _box_mesh(name: str, mat, size: tuple, location: tuple) -> bpy.types.Object | None:
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    cx, cy, cz = location
    verts = []
    for z in (-hz, hz):
        for y in (-hy, hy):
            for x in (-hx, hx):
                verts.append(Vector((cx + x, cy + y, cz + z)))
    # Box corners: 0 (-x-y-z), 1 (+x-y-z), 2 (-x+y-z), 3 (+x+y-z), 4 (-x-y+z)... 
    # The loop above is x fastest, then y, then z.
    faces = [
        (0, 2, 3, 1),
        (4, 5, 7, 6),
        (0, 1, 5, 4),
        (2, 6, 7, 3),
        (0, 4, 6, 2),
        (1, 3, 7, 5),
    ]
    return new_mesh(name, verts, faces, mat)


def _disc(name: str, mat, radius: float, depth: float, location: tuple) -> bpy.types.Object | None:
    steps = 16
    verts = []
    faces = []
    cx, cy, cz = location
    for layer, z_off in ((0, -depth * 0.5), (1, depth * 0.5)):
        for i in range(steps):
            ang = math.tau * i / steps
            verts.append(Vector((cx + math.cos(ang) * radius, cy + math.sin(ang) * radius, cz + z_off)))
    for i in range(steps):
        j = (i + 1) % steps
        faces.append((i, j, j + steps, i + steps))
    # Caps.
    hub0 = len(verts)
    verts.append(Vector((cx, cy, cz - depth * 0.5)))
    hub1 = len(verts)
    verts.append(Vector((cx, cy, cz + depth * 0.5)))
    for i in range(steps):
        j = (i + 1) % steps
        faces.append((hub0, j, i))
        faces.append((hub1, i + steps, j + steps))
    return new_mesh(name, verts, faces, mat)


def _join(name: str, objects: list, mat) -> bpy.types.Object | None:
    objects = [obj for obj in objects if obj is not None and obj.type == "MESH"]
    if not objects:
        return None
    if len(objects) == 1:
        objects[0].name = name
        objects[0].data.name = name
        return objects[0]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    with bpy.context.temp_override(active_object=objects[0], selected_objects=objects, selected_editable_objects=objects, object=objects[0]):
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    if mat is not None:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return obj
