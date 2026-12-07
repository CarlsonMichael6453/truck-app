"""Hard-surface Ridgehaul Crest. Separate panels, 4 mm gaps, not one shell."""

from __future__ import annotations

import math
import os
from pathlib import Path

import bpy
from mathutils import Vector

from lib_hero import V, emit_grid, finish, lerp, tube

GAP = 0.004
HERE = Path(__file__).resolve().parents[3]
MAP_DIR = HERE / "models" / "trucks"


def build_crest(spec: dict, mats: dict, bounds) -> list:
    made = []
    half = float(spec["half"])
    belt = float(spec["belt"])
    roof = float(spec["roof"])
    clear = float(spec["clearance"])
    nose = float(spec["nose"])
    tail = float(spec["tail"])
    cowl = float(spec["cab_front"])
    cab_r = float(spec["cab_rear"])
    ax_f = float(spec["axle_f"])
    ax_r = float(spec["axle_r"])
    floor = float(spec["bed_floor"])
    rail = 1.25

    made.append(_hood(spec, mats, bounds, half, belt, cowl, nose))
    made.extend(_fenders(spec, mats, bounds, half, belt, clear, cowl, nose, ax_f))
    made.extend(_doors(spec, mats, bounds, half, belt, roof, clear, cowl, cab_r))
    made.append(_roof(spec, mats, bounds, half, roof, cowl, cab_r))
    made.append(_cab_back(spec, mats, bounds, half, belt, roof, cab_r, floor))
    made.extend(_pillars(spec, mats, bounds, half, belt, roof, cowl))
    made.append(_drip(spec, mats, bounds, half, roof, cowl, cab_r))
    made.append(_windshield(spec, mats, bounds, half, belt, roof, cowl))
    made.extend(_gasket(spec, mats, bounds, half, belt, roof, cowl))
    made.extend(_door_glass(spec, mats, bounds, half, belt, roof))
    made.append(_fascia(spec, mats, bounds, half, belt, clear, nose))
    made.extend(_grille(spec, mats, bounds, half, belt, clear, nose))
    made.extend(_lamps(spec, mats, bounds, half, belt, clear, nose))
    made.append(_badge(spec, mats, bounds, nose, belt))
    made.extend(_wipers(spec, mats, bounds, cowl, belt))
    made.extend(_handles(spec, mats, bounds, half, belt))
    made.extend(_mirrors(spec, mats, bounds, half, belt, roof, cowl))
    made.append(_fuel(spec, mats, bounds, half, belt, cab_r))
    made.extend(_bed(spec, mats, bounds, half, rail, floor, cab_r, tail, ax_r, clear))
    made.extend(_bumpers(spec, mats, bounds, half, clear, nose, tail, floor))
    made.extend(_interior(spec, mats, bounds, half, belt, roof, clear, cowl, cab_r))
    panels = [obj for obj in made if obj]
    for obj in panels:
        if obj.type == "MESH" and obj.data.materials and obj.data.materials[0] and obj.data.materials[0].name == "Paint":
            _crease_boundary(obj)
            _subdivide(obj, 1)
    return panels


def _crease_boundary(obj) -> None:
    import bmesh
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
    for edge in bm.edges:
        if edge.is_boundary:
            edge[layer] = 0.92
    bm.to_mesh(mesh)
    bm.free()


def _subdivide(obj, levels: int) -> None:
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    mod.use_creases = True
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def _hood(spec, mats, bounds, half, belt, cowl, nose):
    nu, nv = 28, 16
    z0, z1 = cowl + GAP, nose - 0.32
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        y = lerp(belt + 0.16, belt + 0.02, v)
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            x = lerp(-(half * 0.86), half * 0.86, u)
            nx = abs(u * 2.0 - 1.0)
            crown = 0.032 * (1.0 - nx * nx) * math.sin(v * math.pi)
            ridge = 0.01 * max(0.0, 1.0 - (abs(x) / 0.06) ** 2) * math.sin(v * math.pi)
            # Edge support: pull the perimeter down so the panel reads as crowned sheet.
            edge = 0.0
            if nx > 0.92 or v < 0.06 or v > 0.94:
                edge = -0.008
            row.append(V(x, y + crown + ridge + edge, lerp(z0, z1, v)))
        rows.append(row)
    return finish(emit_grid("Hood", rows, mats["paint"], crease_cols=(1, nu - 2)), (0, 1, 0.2), thickness=0.012, bevel=0.0012, bounds=bounds)


def _fenders(spec, mats, bounds, half, belt, clear, cowl, nose, ax_f):
    made = []
    nu, nv = 26, 14
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for j in range(nv):
            v = j / (nv - 1)
            y = lerp(clear + 0.18, belt + 0.04, v)
            row = []
            for i in range(nu):
                u = i / (nu - 1)
                z = lerp(cowl + 0.02, nose - 0.18, u)
                flare = 0.0
                dz = abs(z - ax_f)
                if dz < 0.55:
                    flare = 0.02 * math.sin((1.0 - dz / 0.55) * math.pi)
                crease = -0.006 if abs(y - belt) < 0.02 else 0.0
                row.append(V(side * (half - 0.02 + flare + crease), y, z))
            rows.append(row)

        def skip(i, j, rows=rows):
            a = rows[j][i]
            b = rows[j + 1][i]
            cy = (a.y + b.y) * 0.5
            cz = (a.z + rows[j][i + 1].z) * 0.5
            return (cy - (clear + 0.40)) ** 2 + (cz - ax_f) ** 2 < 0.40 ** 2 and cy < clear + 0.48

        made.append(finish(emit_grid(f"Fender{tag}", rows, mats["paint"], skip=skip, crease_rows=(nv - 3,)), (side, 0, 0), thickness=0.012, bevel=0.001, bounds=bounds))
    return made


def _doors(spec, mats, bounds, half, belt, roof, clear, cowl, cab_r):
    # Four doors. A 4 mm gap lives in the z ranges.
    spans = (("FL", 0.10, cowl - 0.08), ("RL", cab_r + 0.08, 0.06))
    made = []
    for tag, z0, z1 in spans:
        for side, side_tag in ((1.0, "R"), (-1.0, "L")):
            name = f"Door{side_tag}{tag[0]}"
            nu, nv = 16, 22
            rows = []
            for j in range(nv):
                v = j / (nv - 1)
                y = lerp(clear + 0.20, roof - 0.10, v)
                row = []
                for i in range(nu):
                    u = i / (nu - 1)
                    z = lerp(z0, z1, u)
                    crown = math.sin(u * math.pi) * math.sin(min(v, 0.72) / 0.72 * math.pi) * 0.012
                    groove = -0.004 if abs(y - belt) < 0.012 else 0.0
                    row.append(V(side * (half - 0.008 + crown + groove), y, z))
                rows.append(row)

            def skip(i, j, rows=rows, belt=belt, roof=roof):
                ys = [rows[j][i].y, rows[j + 1][i].y]
                zs = [rows[j][i].z, rows[j][i + 1].z]
                cy = sum(ys) / 2.0
                cz0, cz1 = min(zs), max(zs)
                span = abs(rows[0][-1].z - rows[0][0].z)
                z_edge = min(abs(cz0 - rows[0][0].z), abs(cz1 - rows[0][-1].z))
                return belt + 0.08 < cy < roof - 0.22 and z_edge > 0.06

            made.append(finish(emit_grid(name, rows, mats["paint"], skip=skip, crease_rows=(8,)), (side, 0, 0), thickness=0.011, bevel=0.001, bounds=bounds))
    return made


def _roof(spec, mats, bounds, half, roof, cowl, cab_r):
    nu, nv = 22, 16
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        z = lerp(cab_r + 0.06, cowl - 0.42, v)
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            x = lerp(-(half * 0.78), half * 0.78, u)
            nx = abs(u * 2 - 1)
            crown = 0.028 * (1.0 - nx * nx)
            row.append(V(x, roof - 0.02 + crown, z))
        rows.append(row)
    return finish(emit_grid("CabRoof", rows, mats["paint"]), (0, 1, 0), thickness=0.012, bevel=0.001, bounds=bounds)


def _cab_back(spec, mats, bounds, half, belt, roof, cab_r, floor):
    nu, nv = 18, 14
    rows = []
    z = cab_r - GAP
    for j in range(nv):
        y = lerp(floor + 0.04, roof - 0.04, j / (nv - 1))
        rows.append([V(lerp(-half * 0.9, half * 0.9, i / (nu - 1)), y, z) for i in range(nu)])
    return finish(emit_grid("CabBack", rows, mats["paint"]), (0, 0, -1), thickness=0.012, bevel=0.001, bounds=bounds)


def _pillars(spec, mats, bounds, half, belt, roof, cowl):
    made = []
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for j in range(12):
            v = j / 11
            y = lerp(belt + 0.04, roof - 0.06, v)
            z = lerp(cowl - 0.02, cowl - 0.48, v)
            x = side * lerp(half * 0.84, half * 0.70, v)
            rows.append([V(x, y, z), V(x - side * 0.07, y, z + 0.02)])
        made.append(finish(emit_grid(f"Apillar{tag}", rows, mats["paint"]), (side, 0.3, 1), thickness=0.01, bevel=0.0008, bounds=bounds))
    return made


def _drip(spec, mats, bounds, half, roof, cowl, cab_r):
    rows = []
    for side in (1.0, -1.0):
        pass
    nu = 20
    band = []
    for j, inset in enumerate((0.0, 0.012)):
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            z = lerp(cab_r + 0.08, cowl - 0.5, u)
            row.append(V(half * 0.80 - inset, roof - 0.01 - inset * 0.4, z))
        band.append(row)
    return finish(emit_grid("DripRail", band, mats["paint"]), (1, 0.2, 0), thickness=0.006, bounds=bounds)


def _windshield(spec, mats, bounds, half, belt, roof, cowl):
    nu, nv = 18, 8
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        y = lerp(belt + 0.08, roof - 0.08, v)
        z = lerp(cowl + 0.02, cowl - 0.52, v)
        hw = lerp(half * 0.78, half * 0.66, v)
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            x = lerp(-hw, hw, u)
            bow = 0.01 * (1.0 - (u * 2 - 1) ** 2)
            row.append(V(x, y, z + bow))
        rows.append(row)
    return finish(emit_grid("GlassWindshield", rows, mats["glass"]), (0, 0.3, 1), thickness=0.008, bounds=bounds)


def _gasket(spec, mats, bounds, half, belt, roof, cowl):
    # A rubber frame a few millimetres outside the glass.
    nu = 16
    outer = []
    inner = []
    for i in range(nu):
        u = i / (nu - 1)
        v = u
        y = lerp(belt + 0.05, roof - 0.05, v)
        z = lerp(cowl + 0.04, cowl - 0.56, v)
        hw = lerp(half * 0.82, half * 0.70, v)
        outer.append(V(-hw, y, z))
        inner.append(V(-hw + 0.018, y + 0.01, z - 0.01))
    # Build a strip along the left, then mirror by a second strip on the right, plus header and cowl bands.
    rows = [outer, inner]
    left = finish(emit_grid("GasketL", rows, mats["rubber"]), (-1, 0, 0), thickness=0.006, bounds=bounds)
    right_rows = [[V(-p.x, p.y, p.z) for p in row] for row in rows]
    right = finish(emit_grid("GasketR", right_rows, mats["rubber"]), (1, 0, 0), thickness=0.006, bounds=bounds)
    return [obj for obj in (left, right) if obj]


def _door_glass(spec, mats, bounds, half, belt, roof):
    made = []
    spans = ((0.18, 1.05), (-0.92, -0.02))
    for index, (z0, z1) in enumerate(spans):
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            rows = [
                [V(side * (half - 0.02), belt + 0.12, z0), V(side * (half - 0.02), belt + 0.12, z1)],
                [V(side * (half - 0.03), roof - 0.24, z0 + 0.02), V(side * (half - 0.03), roof - 0.24, z1 - 0.02)],
            ]
            made.append(finish(emit_grid(f"GlassDoor{tag}{index}", rows, mats["glass"]), (side, 0, 0), thickness=0.006, bounds=bounds))
    return made


def _fascia(spec, mats, bounds, half, belt, clear, nose):
    nu, nv = 22, 14
    z = nose - 0.03
    rows = []
    for j in range(nv):
        v = j / (nv - 1)
        y = lerp(clear + 0.16, belt + 0.12, v)
        row = []
        for i in range(nu):
            u = i / (nu - 1)
            x = lerp(-half * 0.92, half * 0.92, u)
            pull = -0.02 * (abs(u * 2 - 1) ** 2)
            row.append(V(x, y, z + pull))
        rows.append(row)

    def skip(i, j):
        u = (i + 0.5) / nu
        v = (j + 0.5) / nv
        grille = 0.30 < u < 0.70 and 0.22 < v < 0.72
        lamp = (0.08 < u < 0.24 or 0.76 < u < 0.92) and 0.48 < v < 0.78
        return grille or lamp

    return finish(emit_grid("Fascia", rows, mats["paint"], skip=skip), (0, 0, 1), thickness=0.014, bevel=0.001, bounds=bounds)


def _grille(spec, mats, bounds, half, belt, clear, nose):
    made = []
    z = nose - 0.055
    hw = half * 0.34
    y0, y1 = clear + 0.36, belt - 0.02
    back = [
        [V(-hw, y0, z), V(hw, y0, z)],
        [V(-hw, y1, z), V(hw, y1, z)],
    ]
    made.append(finish(emit_grid("GrilleBack", back, mats["plastic"]), (0, 0, 1), thickness=0.004, bounds=bounds))
    for index in range(7):
        y = lerp(y0 + 0.03, y1 - 0.03, index / 6)
        bar = tube("Grille", [(-hw * 0.92, y, z + 0.012), (hw * 0.92, y, z + 0.012)], 0.006, mats["chrome"], 6)
        if bar:
            made.append(finish(bar, (0, 0, 1), bounds=bounds))
    for index, x in enumerate((-hw * 0.45, 0.0, hw * 0.45)):
        bar = tube(f"GrilleMesh{index}", [(x, y0 + 0.02, z + 0.01), (x, y1 - 0.02, z + 0.01)], 0.004, mats["plastic"], 4)
        if bar:
            made.append(finish(bar, (0, 0, 1), bounds=bounds))
    return made


def _lamps(spec, mats, bounds, half, belt, clear, nose):
    made = []
    y = clear + 0.72
    z = nose - 0.02
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        x = side * half * 0.72
        bowl = []
        for j in range(6):
            v = j / 5
            ring = []
            for i in range(8):
                u = i / 7
                ang = u * math.pi * 2
                rad = lerp(0.09, 0.02, v)
                ring.append(V(x + math.cos(ang) * rad, y + math.sin(ang) * rad * 0.62, z - 0.02 - v * 0.03))
            bowl.append(ring)
        made.append(finish(emit_grid(f"HeadlampBowl{tag}", bowl, mats["chrome"]), (0, 0, 1), bounds=bounds))
        bulb = tube(f"HeadlampBulb{tag}", [(x, y, z - 0.035), (x, y, z - 0.02)], 0.012, mats["light"], 8)
        if bulb:
            made.append(finish(bulb, (0, 0, 1), bounds=bounds))
        lens = [
            [V(x - 0.09, y - 0.055, z), V(x + 0.09, y - 0.055, z)],
            [V(x - 0.09, y + 0.055, z), V(x + 0.09, y + 0.055, z)],
        ]
        made.append(finish(emit_grid(f"HeadlampLens{tag}", lens, mats["glass"]), (0, 0, 1), thickness=0.004, bounds=bounds))
        made.append(finish(emit_grid(f"Headlamp{tag}", lens, mats["chrome"]), (0, 0, 1), thickness=0.002, bounds=bounds))
    return made


def _badge(spec, mats, bounds, nose, belt):
    # A plain shield. No real maker's mark.
    rows = [
        [V(-0.06, belt - 0.02, nose - 0.012), V(0.06, belt - 0.02, nose - 0.012)],
        [V(-0.07, belt + 0.04, nose - 0.008), V(0.07, belt + 0.04, nose - 0.008)],
        [V(0.0, belt + 0.09, nose - 0.012), V(0.0, belt + 0.09, nose - 0.012)],
    ]
    # Degenerate top row would fail. Use a small quad shield.
    shield = [
        [V(-0.055, belt - 0.01, nose + 0.002), V(0.055, belt - 0.01, nose + 0.002)],
        [V(-0.04, belt + 0.07, nose + 0.004), V(0.04, belt + 0.07, nose + 0.004)],
    ]
    return finish(emit_grid("Badge", shield, mats["chrome"]), (0, 0, 1), thickness=0.004, bevel=0.0006, bounds=bounds)


def _wipers(spec, mats, bounds, cowl, belt):
    made = []
    for index, x in enumerate((-0.28, 0.22)):
        arm = tube(f"Wiper{index}", [(x, belt + 0.10, cowl - 0.02), (x + 0.22, belt + 0.28, cowl - 0.22)], 0.006, mats["plastic"], 5)
        if arm:
            made.append(finish(arm, (0, 1, 0), bounds=bounds))
    return made


def _handles(spec, mats, bounds, half, belt):
    made = []
    spots = ((1, "FR", 0.72), (-1, "FL", 0.72), (1, "RR", -0.42), (-1, "RL", -0.42))
    for side, tag, z in spots:
        x = side * (half + 0.004)
        rows = [
            [V(x, belt - 0.04, z - 0.06), V(x, belt - 0.04, z + 0.06)],
            [V(x + side * 0.012, belt - 0.01, z - 0.05), V(x + side * 0.012, belt - 0.01, z + 0.05)],
        ]
        made.append(finish(emit_grid(f"Handle{tag}", rows, mats["chrome"]), (side, 0, 0), thickness=0.008, bounds=bounds))
    return made


def _mirrors(spec, mats, bounds, half, belt, roof, cowl):
    made = []
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        x = side * (half + 0.04)
        arm = tube(
            f"MirrorArm{tag}",
            [(side * (half - 0.04), belt + 0.18, cowl - 0.12), (x, belt + 0.22, cowl - 0.08)],
            0.012,
            mats["paint"],
            6,
        )
        if arm:
            made.append(finish(arm, (side, 0, 0), bounds=bounds))
        head = [
            [V(x, belt + 0.12, cowl - 0.18), V(x + side * 0.10, belt + 0.12, cowl - 0.16)],
            [V(x, belt + 0.28, cowl - 0.16), V(x + side * 0.10, belt + 0.28, cowl - 0.14)],
        ]
        made.append(finish(emit_grid(f"Mirror{tag}", head, mats["paint"]), (side, 0, 0), thickness=0.012, bevel=0.001, bounds=bounds))
        glass = [
            [V(x + side * 0.012, belt + 0.15, cowl - 0.175), V(x + side * 0.09, belt + 0.15, cowl - 0.16)],
            [V(x + side * 0.012, belt + 0.25, cowl - 0.16), V(x + side * 0.09, belt + 0.25, cowl - 0.145)],
        ]
        made.append(finish(emit_grid(f"MirrorGlass{tag}", glass, mats["glass"]), (side, 0, 0), bounds=bounds))
    return made


def _fuel(spec, mats, bounds, half, belt, cab_r):
    z = cab_r - 0.22
    x = half - 0.006
    rows = [
        [V(x, belt - 0.16, z - 0.06), V(x, belt - 0.16, z + 0.06)],
        [V(x + 0.006, belt - 0.06, z - 0.05), V(x + 0.006, belt - 0.06, z + 0.05)],
    ]
    return finish(emit_grid("FuelDoor", rows, mats["paint"]), (1, 0, 0), thickness=0.006, bevel=0.0005, bounds=bounds)


def _bed(spec, mats, bounds, half, rail, floor, cab_r, tail, ax_r, clear):
    made = []
    nu, nv = 24, 12
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for j in range(nv):
            v = j / (nv - 1)
            y = lerp(floor, rail, v)
            row = []
            for i in range(nu):
                u = i / (nu - 1)
                z = lerp(tail + 0.06, cab_r - 0.06, u)
                crease = -side * 0.004 if abs(y - (rail - 0.04)) < 0.015 else 0.0
                row.append(V(side * (half * 0.98) + crease, y, z))
            rows.append(row)

        def skip(i, j, rows=rows):
            cy = (rows[j][i].y + rows[min(j + 1, len(rows) - 1)][i].y) * 0.5
            cz = (rows[j][i].z + rows[j][min(i + 1, len(rows[0]) - 1)].z) * 0.5
            return (cy - (clear + 0.42)) ** 2 + (cz - ax_r) ** 2 < 0.42 ** 2 and cy < clear + 0.55

        made.append(finish(emit_grid(f"BedSide{tag}", rows, mats["paint"], skip=skip, crease_rows=(nv - 2,)), (side, 0, 0), thickness=0.012, bevel=0.001, bounds=bounds))
    # Floor
    floor_rows = []
    for j in range(8):
        z = lerp(tail + 0.08, cab_r - 0.02, j / 7)
        floor_rows.append([V(lerp(-half * 0.9, half * 0.9, i / 8), floor, z) for i in range(9)])
    made.append(finish(emit_grid("BedFloor", floor_rows, mats["plastic"]), (0, 1, 0), thickness=0.01, bounds=bounds))
    # Tailgate between the bed sides.
    gate = []
    gw = half * 0.86
    for j in range(12):
        y = lerp(floor + 0.02, rail - 0.02, j / 11)
        crown = 0.008 * math.sin(j / 11 * math.pi)
        gate.append([V(-gw, y, tail + 0.02 - crown), V(gw, y, tail + 0.02 - crown)])
    gate_obj = finish(emit_grid("Tailgate", gate, mats["paint"]), (0, 0, -1), thickness=0.014, bevel=0.001, bounds=bounds)
    made.append(gate_obj)
    latch = tube("Latch", [(0.0, rail - 0.12, tail + 0.012), (0.0, rail - 0.12, tail + 0.028)], 0.01, mats["chrome"], 6)
    if latch:
        made.append(finish(latch, (0, 0, -1), bounds=bounds))
    for index, z in enumerate((cab_r - 0.2, (cab_r + tail) * 0.5)):
        for side in (-1.0, 1.0):
            hook = tube(f"TieDown{index}{int(side)}", [(side * half * 0.82, rail - 0.08, z), (side * half * 0.82, rail - 0.02, z)], 0.008, mats["chrome"], 6)
            if hook:
                made.append(finish(hook, (0, 1, 0), bounds=bounds))
    return made


def _bumpers(spec, mats, bounds, half, clear, nose, tail, floor):
    made = []
    front = []
    for j in range(6):
        y = lerp(clear + 0.08, clear + 0.36, j / 5)
        row = []
        for i in range(16):
            u = i / 15
            x = lerp(-half * 0.94, half * 0.94, u)
            z = nose - 0.01 - 0.04 * (abs(u * 2 - 1) ** 2)
            row.append(V(x, y, z))
        front.append(row)
    made.append(finish(emit_grid("BumperFront", front, mats["paint"]), (0, 0, 1), thickness=0.02, bevel=0.002, bounds=bounds))
    rear = []
    for j in range(5):
        y = lerp(clear + 0.12, floor - 0.02, j / 4)
        rear.append([V(lerp(-half * 0.7, half * 0.7, i / 12), y, tail + 0.01) for i in range(13)])
    made.append(finish(emit_grid("BumperRear", rear, mats["paint"]), (0, 0, -1), thickness=0.018, bevel=0.0015, bounds=bounds))
    return made


def _interior(spec, mats, bounds, half, belt, roof, clear, cowl, cab_r):
    made = []
    # Dash
    dash = []
    for j in range(6):
        y = lerp(belt - 0.08, belt + 0.16, j / 5)
        z = cowl - 0.18 - j * 0.03
        dash.append([V(lerp(-half * 0.7, half * 0.7, i / 8), y, z) for i in range(9)])
    made.append(finish(emit_grid("Dash", dash, mats["interior"]), (0, 0.4, -1), thickness=0.02, bounds=bounds))
    wheel = tube("SteeringWheel", [], 0.012, mats["interior"], 8)
    # torus-like ring via a closed tube of points
    pts = []
    for i in range(16):
        ang = i / 16 * math.pi * 2
        pts.append((0.28 + math.cos(ang) * 0.16, belt + 0.02 + math.sin(ang) * 0.16, cowl - 0.42))
    pts.append(pts[0])
    # tube() may not close. Build a disc grid instead.
    ring = []
    for j in range(3):
        rad = lerp(0.11, 0.16, j / 2)
        row = []
        for i in range(12):
            ang = i / 11 * math.pi * 2
            row.append(V(0.32 + math.cos(ang) * rad, belt + math.sin(ang) * rad, cowl - 0.46))
        ring.append(row)
    made.append(finish(emit_grid("SteeringWheel", ring, mats["interior"]), (0, 0, -1), thickness=0.012, bounds=bounds))
    for index, x in enumerate((-0.38, 0.38)):
        cushion = []
        for j in range(6):
            y = lerp(clear + 0.32, belt - 0.02, j / 5)
            cushion.append([
                V(x - 0.16, y, cab_r + 0.55),
                V(x + 0.16, y, cab_r + 0.55),
            ])
        made.append(finish(emit_grid(f"Seat{index}", cushion, mats["interior"]), (0, 0, 1), thickness=0.08, bounds=bounds))
    bench = []
    for j in range(5):
        y = lerp(clear + 0.32, belt - 0.08, j / 4)
        bench.append([V(-half * 0.7, y, cab_r + 0.22), V(half * 0.7, y, cab_r + 0.22)])
    made.append(finish(emit_grid("SeatRear", bench, mats["interior"]), (0, 0, 1), thickness=0.08, bounds=bounds))
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        card = [
            [V(side * (half - 0.06), clear + 0.35, -0.4), V(side * (half - 0.06), clear + 0.35, 0.7)],
            [V(side * (half - 0.06), belt - 0.02, -0.4), V(side * (half - 0.06), belt - 0.02, 0.7)],
        ]
        made.append(finish(emit_grid(f"DoorCard{tag}", card, mats["interior"]), (side, 0, 0), thickness=0.01, bounds=bounds))
    return made


def add_bake_uvs(objects) -> None:
    """Second UV channel, unique, so a normal map does not fight the livery atlas."""
    for obj in objects:
        if obj is None or obj.type != "MESH":
            continue
        mesh = obj.data
        if mesh.uv_layers.get("Bake") is None:
            mesh.uv_layers.new(name="Bake")
        mesh.uv_layers["Bake"].active = True
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(angle_limit=66.0, island_margin=0.02)
            bpy.ops.object.mode_set(mode="OBJECT")
        if mesh.uv_layers.get("UVMap"):
            mesh.uv_layers["UVMap"].active = True


def bake_body(objects, size: int = 2048) -> Path | None:
    """Normal and AO from a subdivided copy onto the game mesh."""
    paint = [obj for obj in objects if obj and obj.type == "MESH" and obj.data.materials and obj.data.materials[0] and obj.data.materials[0].name == "Paint"]
    if len(paint) < 2:
        print("bake skipped, paint panels", len(paint))
        return None
    add_bake_uvs(paint)
    # Joined low copy so one bake covers the body.
    copies = []
    for src in paint:
        dup = src.copy()
        dup.data = src.data.copy()
        bpy.context.collection.objects.link(dup)
        copies.append(dup)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in copies:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    with bpy.context.temp_override(active_object=copies[0], selected_objects=copies, selected_editable_objects=copies, object=copies[0]):
        bpy.ops.object.join()
    low = bpy.context.view_layer.objects.active
    low.name = "BodyLow"
    high = low.copy()
    high.data = low.data.copy()
    bpy.context.collection.objects.link(high)
    high.name = "BodyHigh"
    mod = high.modifiers.new("Sub", "SUBSURF")
    mod.levels = 2
    mod.render_levels = 2
    bpy.context.view_layer.objects.active = high
    with bpy.context.temp_override(object=high, active_object=high, selected_objects=[high], selected_editable_objects=[high]):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.render.bake.margin = 8
    normal = bpy.data.images.new("CrestBodyNormal", size, size, alpha=False, float_buffer=False)
    normal.colorspace_settings.name = "Non-Color"
    ao = bpy.data.images.new("CrestBodyAO", size, size, alpha=False)
    ao.colorspace_settings.name = "Non-Color"
    _bake_image(low, high, normal, "NORMAL")
    _bake_image(low, high, ao, "AO")
    MAP_DIR.mkdir(parents=True, exist_ok=True)
    normal_path = MAP_DIR / "crest-body-normal.png"
    ao_path = MAP_DIR / "crest-body-ao.png"
    normal.filepath_raw = str(normal_path)
    normal.file_format = "PNG"
    normal.save()
    ao.filepath_raw = str(ao_path)
    ao.file_format = "PNG"
    ao.save()
    normal.pack()
    ao.pack()
    _assign_maps(paint, normal, ao)
    bpy.data.objects.remove(high, do_unlink=True)
    bpy.data.objects.remove(low, do_unlink=True)
    print("baked", normal_path.name, ao_path.name)
    return normal_path


def _bake_image(low, high, image, kind: str) -> None:
    mat = low.data.materials[0]
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    nodes.active = tex
    high.hide_render = False
    low.hide_render = False
    if low.data.uv_layers.get("Bake"):
        low.data.uv_layers["Bake"].active = True
        high.data.uv_layers["Bake"].active = True
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    scene = bpy.context.scene
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.02
    if kind == "NORMAL":
        bpy.ops.object.bake(type="NORMAL", margin=8, use_selected_to_active=True)
    else:
        bpy.ops.object.bake(type="AO", margin=8, use_selected_to_active=True)
    nodes.remove(tex)


def _assign_maps(objects, normal, ao) -> None:
    for obj in objects:
        if obj is None or obj.type != "MESH" or not obj.data.materials:
            continue
        mat = obj.data.materials[0]
        if mat.name != "Paint":
            continue
        tree = mat.node_tree
        nodes = tree.nodes
        links = tree.links
        bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = normal
        tex.location = (-400, -200)
        nmap = nodes.new("ShaderNodeNormalMap")
        uv = nodes.new("ShaderNodeUVMap")
        uv.uv_map = "Bake"
        links.new(uv.outputs["UV"], tex.inputs["Vector"])
        links.new(tex.outputs["Color"], nmap.inputs["Color"])
        if "Normal" in bsdf.inputs:
            links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])


def render_cycles(spec: dict) -> None:
    """CPU preview of the game mesh under the garage HDRI."""
    hdr = HERE / "environment" / "studio.hdr"
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.film_transparent = False
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.1
    if hdr.exists():
        env = nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(hdr), check_existing=True)
        links.new(env.outputs["Color"], bg.inputs["Color"])
    links.new(bg.outputs["Background"], out.inputs["Surface"])
    nose = float(spec["nose"])
    tail = float(spec["tail"])
    roof = float(spec["roof"])
    mid = (nose + tail) * 0.5
    views = {
        "cycles-crest-front": (Vector((nose * 0.7, roof * 0.7, nose + 3.2)), Vector((0, roof * 0.45, mid))),
        "cycles-crest-side": (Vector((4.6, roof * 0.55, mid)), Vector((0, roof * 0.45, mid))),
        "cycles-crest-rear": (Vector((-2.2, roof * 0.6, tail - 3.4)), Vector((0, roof * 0.4, tail + 0.4))),
        "cycles-crest-wheel": (Vector((2.2, 0.55, float(spec["axle_f"]) + 1.3)), Vector((float(spec["track"]) * 0.5, 0.4, float(spec["axle_f"])))),
    }
    out_dir = Path(os.environ.get("CYCLES_OUT", "/opt/cursor/artifacts"))
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, (loc, look) in views.items():
        cam_data = bpy.data.cameras.new(name)
        cam_data.lens = 40
        cam = bpy.data.objects.new(name, cam_data)
        bpy.context.collection.objects.link(cam)
        cam.location = loc
        direction = (look - loc).normalized()
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.camera = cam
        scene.render.filepath = str(out_dir / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
        print("cycles", name)
