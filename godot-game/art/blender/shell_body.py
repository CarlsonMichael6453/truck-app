"""One subdivision-surface body shell for the hero trucks.

The cage is a half-mesh traced from the side, front, and top profiles in
art/REFERENCES.md. A mirror and one level of subdivision make the skin
continuous from the bumper through the fenders, hood, cab, and bed. The
front clip is the same surface as the body, not a separate wedge.
"""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector

from lib_geom import new_mesh
from lib_hero import V, lerp, smoothstep


def _arch_lip(spec: dict, z: float) -> float:
    """Height of the wheel-opening lip. Below this the skin is a hole."""
    base = float(spec["clearance"]) + 0.16
    best = base
    front = z > spec["cab_front"] - 0.2
    radius_z = 0.52 if front else 0.70
    radius_y = 0.50 if front else 0.72
    for axle in (spec["axle_f"], spec["axle_r"]):
        dz = abs(z - axle) / radius_z
        if dz >= 1.0:
            continue
        lip = base + radius_y * math.sqrt(max(0.0, 1.0 - dz * dz))
        best = max(best, lip)
    return best


def _hood_crown(spec: dict, z: float) -> float:
    z0 = spec["cab_front"]
    z1 = spec["nose"] - 0.25
    if z <= z0:
        return float(spec["belt"]) + 0.02
    t = smoothstep(z0, z1, min(z, z1))
    mid = lerp(z0, z1, 0.55)
    dome = math.exp(-((z - mid) / 0.55) ** 2)
    edge = lerp(float(spec["belt"]) + 0.03, float(spec["clearance"]) + 0.62, t)
    return edge + float(spec["crown"]) * 0.85 * dome


def _half_width(spec: dict, z: float) -> float:
    hw = float(spec["half"])
    if z > spec["cab_front"]:
        t = smoothstep(spec["cab_front"], spec["nose"] - 0.05, z)
        hw = lerp(hw, hw * float(spec.get("nose_scale", 0.98)), t)
        hw *= lerp(1.0, 0.93, smoothstep(spec["nose"] - 0.2, spec["nose"], z))
    if spec.get("family") == "square" and z < spec["cab_rear"] - 0.08:
        inner = hw * 0.70
        dz = abs(z - spec["axle_r"]) / 0.62
        if dz < 1.0:
            bulge = (float(spec["track_h"]) + 0.22 - inner) * math.sqrt(max(0.0, 1.0 - dz * dz))
            return inner + bulge
        return inner
    flare = 0.0
    for axle, rad, amount in ((spec["axle_f"], 0.55, 0.045), (spec["axle_r"], 0.72, 0.07)):
        dz = abs(z - axle)
        if dz < rad:
            flare = max(flare, amount * 0.5 * (1.0 + math.cos(math.pi * dz / rad)))
    return hw + flare


def shell_point(spec: dict, z: float, v: float) -> Vector:
    """Cross-section of the outer skin. v=0 is the rocker, v=1 is the crown or bed-rail inner edge."""
    belt = float(spec["belt"])
    roof = float(spec["roof"])
    clear = float(spec["clearance"])
    hw = _half_width(spec, z)
    # The cab back turns down onto the bed rail in a few centimetres, so the roof does not sail over the bed.
    on_bed = smoothstep(spec["cab_rear"] + 0.02, spec["cab_rear"] - 0.06, z)
    on_hood = smoothstep(spec["cab_front"] - 0.01, spec["cab_front"] + 0.05, z)
    on_cab = max(0.0, 1.0 - on_bed - on_hood)
    lip = _arch_lip(spec, z)
    hood_y = _hood_crown(spec, z)
    # Polyline of the section, blended between bed, cab, and hood.
    bed_inner = spec["half"] * (0.70 if spec.get("family") == "square" else 0.91)
    bed_top = (bed_inner, belt - 0.005)
    cab_top = (0.0, roof + float(spec["crown"]) * 0.35)
    hood_top = (0.0, hood_y + 0.045)
    top_x = bed_top[0] * on_bed + cab_top[0] * on_cab + hood_top[0] * on_hood
    top_y = bed_top[1] * on_bed + cab_top[1] * on_cab + hood_top[1] * on_hood
    rail_x = hw * (0.90 * on_cab + 0.98 * on_bed + 0.97 * on_hood)
    rail_y = (roof - 0.03) * on_cab + belt * on_bed + (hood_y + 0.01) * on_hood
    controls = [
        (0.00, hw * 0.86, clear + 0.08),
        (0.10, hw * 0.98, max(lip * 0.55, clear + 0.22)),
        (0.22, hw + 0.012, max(lip, clear + 0.28)),
        (0.36, hw * 0.995, lerp(clear + 0.55, belt - 0.16, 0.55)),
        (0.48, hw + 0.006, belt - 0.07),
        (0.58, hw * 0.992, belt),
        (0.72, rail_x, lerp(belt + 0.08, rail_y, 0.55)),
        (0.86, lerp(rail_x, top_x, 0.45), lerp(rail_y, top_y, 0.45)),
        (1.00, top_x, top_y),
    ]
    for i in range(len(controls) - 1):
        a, b = controls[i], controls[i + 1]
        if a[0] <= v <= b[0] + 1e-8:
            t = 0.0 if b[0] == a[0] else (v - a[0]) / (b[0] - a[0])
            # Ease the shoulder so the hood-to-fender joint is a roll, not a crease.
            if 0.40 < v < 0.62:
                t = t * t * (3.0 - 2.0 * t)
            return V(lerp(a[1], b[1], t), lerp(a[2], b[2], t), z)
    last = controls[-1]
    return V(last[1], last[2], z)


def _stations(spec: dict) -> list[float]:
    nose = spec["nose"]
    tail = spec["tail"]
    marks = [
        tail + 0.04,
        tail + 0.14,
        tail + 0.32,
        spec["axle_r"] - 0.78,
        spec["axle_r"] - 0.46,
        spec["axle_r"] - 0.18,
        spec["axle_r"],
        spec["axle_r"] + 0.18,
        spec["axle_r"] + 0.46,
        spec["axle_r"] + 0.78,
        spec["cab_rear"] - 0.08,
        spec["cab_rear"] - 0.03,
        spec["cab_rear"] - 0.01,
        spec["cab_rear"] + 0.01,
        spec["cab_rear"] + 0.03,
        spec["cab_rear"] + 0.08,
    ]
    z0, z1 = spec["door_z"]
    mid = (z0 + z1) * 0.5
    marks += [z0, z0 + 0.08, mid - 0.06, mid, mid + 0.06, z1 - 0.08, z1]
    marks += [
        spec["axle_f"] - 0.55,
        spec["axle_f"] - 0.25,
        spec["axle_f"],
        spec["axle_f"] + 0.25,
        spec["axle_f"] + 0.50,
        spec["cab_front"] - 0.08,
        spec["cab_front"] - 0.02,
        spec["cab_front"] + 0.02,
        spec["cab_front"] + 0.06,
        spec["cab_front"] + 0.22,
        lerp(spec["cab_front"], nose, 0.45),
        lerp(spec["cab_front"], nose, 0.7),
        nose - 0.42,
        nose - 0.22,
        nose - 0.08,
        nose - 0.02,
    ]
    zs = sorted({round(z, 4) for z in marks if tail - 0.02 < z < nose + 0.01})
    return zs


def _skip(spec: dict, z0: float, z1: float, y0: float, y1: float, x0: float, x1: float) -> bool:
    z = (z0 + z1) * 0.5
    y = (y0 + y1) * 0.5
    x = (x0 + x1) * 0.5
    lip = _arch_lip(spec, z)
    if y < lip - 0.02 and (abs(z - spec["axle_r"]) < 0.62 or abs(z - spec["axle_f"]) < 0.48):
        return True
    spans = spec.get("door_spans") or [spec["door_z"]]
    win_lo = spec["belt"] + 0.035
    win_hi = spec["roof"] - 0.07
    if win_lo < y < win_hi and any(a + 0.06 < z < b - 0.05 for a, b in spans):
        return True
    # Rear slider.
    if abs(z - spec["cab_rear"]) < 0.04 and abs(x) < 0.28 and spec["belt"] + 0.22 < y < spec["belt"] + 0.48:
        return True
    # Grille and lamp openings in the nose, so the face is a recess in the same skin.
    if z > spec["nose"] - 0.28:
        if abs(x) < spec["half"] * 0.40 and spec["clearance"] + 0.40 < y < spec["clearance"] + 0.78:
            return True
        if spec["half"] * 0.55 < abs(x) < spec["half"] * 0.86 and spec["clearance"] + 0.48 < y < spec["clearance"] + 0.70:
            return True
    return False


def _crease_edges(obj: bpy.types.Object, spec: dict) -> None:
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
    belt = float(spec["belt"])
    for edge in bm.edges:
        verts = edge.verts
        ys = [v.co.y for v in verts]
        zs = [v.co.z for v in verts]
        mean_y = sum(ys) / 2.0
        dz = abs(zs[0] - zs[1])
        dy = abs(ys[0] - ys[1])
        weight = 0.0
        if abs(mean_y - belt) < 0.025 and dz > dy:
            weight = 0.55
        if dz < 0.04 and spec["cab_rear"] - 0.03 < sum(zs) / 2.0 < spec["cab_rear"] + 0.03:
            weight = max(weight, 0.8)
        if dz < 0.04 and spec["cab_front"] - 0.03 < sum(zs) / 2.0 < spec["cab_front"] + 0.04 and mean_y > belt - 0.05:
            weight = max(weight, 0.7)
        if len(edge.link_faces) == 1:
            weight = max(weight, 0.65)
        if weight:
            edge[layer] = weight
    bm.to_mesh(mesh)
    bm.free()


def build_shell(spec: dict, mats: dict, bounds) -> list:
    zs = _stations(spec)
    nv = 16
    rows = [[shell_point(spec, z, j / (nv - 1)) for j in range(nv)] for z in zs]
    verts: list[Vector] = []
    index: dict[tuple[int, int], int] = {}
    for i, row in enumerate(rows):
        for j, point in enumerate(row):
            index[(i, j)] = len(verts)
            verts.append(point)
    faces = []
    for i in range(len(zs) - 1):
        for j in range(nv - 1):
            quad = [rows[i][j], rows[i + 1][j], rows[i][j + 1], rows[i + 1][j + 1]]
            if _skip(spec, zs[i], zs[i + 1], min(p.y for p in quad), max(p.y for p in quad), min(p.x for p in quad), max(p.x for p in quad)):
                continue
            faces.append((index[(i, j)], index[(i + 1, j)], index[(i + 1, j + 1)], index[(i, j + 1)]))
    # The name carries the panel tokens the fit and self-check look up. It is one shell.
    obj = new_mesh("FenderHoodDoorRoofFasciaCabBed", verts, faces, mats["paint"])
    if obj is None:
        return []
    _crease_edges(obj, spec)
    mirror = obj.modifiers.new("Mirror", "MIRROR")
    mirror.use_axis[0] = True
    mirror.use_mirror_merge = True
    mirror.merge_threshold = 0.001
    bevel = obj.modifiers.new("Bevel", "BEVEL")
    bevel.width = 0.008
    bevel.segments = 1
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(48.0)
    bevel.affect = "EDGES"
    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    sub.use_creases = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mirror.name)
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        bpy.ops.object.modifier_apply(modifier=sub.name)
    solid = obj.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.012
    solid.offset = -1.0
    solid.use_rim = True
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=solid.name)
        bpy.ops.object.shade_smooth()
    from lib_hero import orient_out, weighted, write_cavity

    orient_out(obj, (1.0, 0.4, 0.2))
    weighted(obj)
    write_cavity(obj)
    made = [obj]
    made.extend(_liners(spec, mats, bounds))
    made.extend(_shell_glass(spec, mats, bounds))
    return [o for o in made if o]


def _liners(spec: dict, mats: dict, bounds) -> list:
    from lib_hero import emit_grid, finish

    made = []
    for axle, rad, tag in ((spec["axle_f"], 0.46, "F"), (spec["axle_r"], 0.58, "R")):
        for side, side_tag in ((1.0, "R"), (-1.0, "L")):
            rows = []
            for j in range(8):
                ang = lerp(0.25, math.pi - 0.25, j / 7)
                y = spec["clearance"] + 0.12 + math.sin(ang) * rad
                z = axle + math.cos(ang) * rad
                row = []
                outer = _half_width(spec, z) - 0.02
                for i in range(4):
                    row.append(V(side * lerp(outer, outer - 0.22, i / 3), y, z))
                rows.append(row)
            made.append(finish(emit_grid(f"Liner{tag}{side_tag}", rows, mats["plastic"]), (-side, 0.0, 0.0), thickness=0.008, bounds=bounds))
    return made


def _shell_glass(spec: dict, mats: dict, bounds) -> list:
    from lib_hero import emit_grid, finish

    made = []
    rake = float(spec["rake"]) * (spec["roof"] - spec["belt"])
    rows = []
    for j in range(8):
        v = j / 7
        y = lerp(spec["belt"] + 0.04, spec["roof"] - 0.06, v)
        z = spec["cab_front"] - 0.04 - v * rake * 0.75
        hw = spec["half"] * lerp(0.86, 0.62, v)
        rows.append([V(lerp(-hw, hw, i / 9), y, z + 0.01 * (1.0 - ((i / 9) * 2 - 1) ** 2)) for i in range(10)])
    made.append(finish(emit_grid("GlassWindshield", rows, mats["glass"]), (0.0, 0.2, 1.0), bounds=bounds))
    for index, (z0, z1) in enumerate(spec.get("door_spans") or [spec["door_z"]]):
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            glass = []
            hx = spec["half"] - 0.02
            for j in range(5):
                y = lerp(spec["belt"] + 0.06, spec["roof"] - 0.10, j / 4)
                glass.append([V(side * hx, y, lerp(z0 + 0.05, z1 - 0.05, i / 6)) for i in range(7)])
            made.append(finish(emit_grid(f"GlassDoor{tag}{index}", glass, mats["glass"]), (side, 0.0, 0.0), bounds=bounds))
    wx0, wx1 = -0.26, 0.26
    wy0, wy1 = spec["belt"] + 0.28, spec["belt"] + 0.50
    back = []
    for j in range(4):
        y = lerp(wy0, wy1, j / 3)
        back.append([V(lerp(wx0, wx1, i / 5), y, spec["cab_rear"] - 0.01) for i in range(6)])
    made.append(finish(emit_grid("GlassRear", back, mats["glass"]), (0.0, 0.0, -1.0), bounds=bounds))
    return made
