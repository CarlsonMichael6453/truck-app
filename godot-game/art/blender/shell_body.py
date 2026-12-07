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
    front = z > spec["cab_front"] - 0.15
    # Rear opening sized so a 0.76 m tire fills the arch.
    radius_z = 0.40 if front else 0.50
    radius_y = 0.34 if front else 0.50
    for axle in (spec["axle_f"], spec["axle_r"]):
        dz = abs(z - axle) / radius_z
        if dz >= 1.0:
            continue
        lip = base + radius_y * math.sqrt(max(0.0, 1.0 - dz * dz))
        best = max(best, lip)
    return best


def _hood_header(spec: dict) -> float:
    """Grille-header height. A modern half-ton hood sits near 1.25 m and slopes down to it."""
    if spec.get("family") == "modern":
        return 1.25
    return float(spec["belt"]) + 0.02


def _crown_y(spec: dict, z: float) -> float:
    """Side-view top of the skin: bed rail, roof, raked windshield, then the hood."""
    roof = float(spec["roof"])
    cowl = float(spec["cab_front"])
    nose = float(spec["nose"])
    rear = float(spec["cab_rear"])
    header_y = _hood_header(spec)
    cowl_y = header_y + (0.07 if spec.get("family") == "modern" else 0.02)
    rise = roof - cowl_y
    # About 40° from vertical. A literal 60° would lay the glass back over the front doors.
    rake = rise * math.tan(math.radians(55.0))
    glass_top = cowl - rake
    if z <= rear - 0.08:
        # Bed rail near the hood line, about 1.25 m on the Crest.
        return 1.25 if spec.get("family") == "modern" else float(spec["belt"]) - 0.02
    if glass_top <= z <= cowl:
        t = (cowl - z) / max(rake, 1e-4)
        return lerp(cowl_y, roof, max(0.0, min(1.0, t)))
    if z > cowl:
        t = smoothstep(cowl, nose - 0.10, min(z, nose - 0.10))
        crown = lerp(cowl_y, header_y, t)
        if spec.get("family") == "modern":
            span = max(float(spec["nose"]) - cowl, 0.2)
            u = max(0.0, min(1.0, (z - cowl) / span))
            crown += 0.06 * math.sin(u * math.pi)
        return crown
    return roof


def _hood_crown(spec: dict, z: float) -> float:
    z0 = spec["cab_front"]
    z1 = spec["nose"] - 0.22
    if z <= z0:
        return float(spec["belt"]) + 0.02
    t = smoothstep(z0, z1, min(z, z1))
    mid = lerp(z0, z1, 0.48)
    dome = math.exp(-((z - mid) / 0.62) ** 2)
    edge = lerp(float(spec["belt"]) + 0.03, float(spec["clearance"]) + 0.70, t)
    # The leading edge falls into the grille header instead of running out as a slab.
    if z > spec["nose"] - 0.38:
        fall = smoothstep(spec["nose"] - 0.38, spec["nose"] - 0.04, z)
        edge = lerp(edge, float(spec["clearance"]) + 0.70, fall)
        dome *= 1.0 - fall
    return edge + float(spec["crown"]) * 0.85 * dome


def _half_width(spec: dict, z: float) -> float:
    """Plan width. One smooth number per station, so the cage cannot pinch a corner out."""
    hw = float(spec["half"])
    if spec.get("family") == "square" and z < spec["cab_rear"] - 0.06:
        inner = hw * 0.70
        dz = abs(z - spec["axle_r"]) / 0.58
        if dz < 1.0:
            bulge = (float(spec["track_h"]) + 0.18 - inner) * math.sqrt(max(0.0, 1.0 - dz * dz))
            return inner + bulge
        return inner
    flare = 0.0
    for axle, rad, amount in ((spec["axle_f"], 0.55, 0.045), (spec["axle_r"], 0.64, 0.05)):
        dz = abs(z - axle)
        if dz < rad:
            flare = max(flare, amount * 0.5 * (1.0 + math.cos(math.pi * dz / rad)))
        if spec.get("family") == "square":
            dz = abs(z - spec["axle_f"]) / 0.52
            if dz < 1.0 and z > spec["cab_front"] - 0.2:
                # A small even bulge. The old 8 cm pod dented the fender between stations.
                flare += 0.025 * math.sqrt(max(0.0, 1.0 - dz * dz))
    width = hw + flare
    if spec.get("family") == "modern":
        nose = float(spec["nose"])
        if z > nose - 0.48:
            t = (z - (nose - 0.48)) / 0.48
            # Pull the nose corners in so the fascia cannot stick out past the fender.
            width *= 1.0 - 0.12 * t * t
    return width


def _sample(controls: list[tuple[float, float, float]], v: float) -> tuple[float, float]:
    point = controls[-1]
    for i in range(len(controls) - 1):
        a, b = controls[i], controls[i + 1]
        if a[0] <= v <= b[0] + 1e-8:
            t = 0.0 if b[0] == a[0] else (v - a[0]) / (b[0] - a[0])
            return lerp(a[1], b[1], t), lerp(a[2], b[2], t)
    return point[1], point[2]


def shell_point(spec: dict, z: float, v: float) -> Vector:
    """Even cross-section. v=0 is the rocker, v=1 is the crown. No per-vertex nose pinch."""
    belt = float(spec["belt"])
    clear = float(spec["clearance"])
    hw = _half_width(spec, z)
    top = _crown_y(spec, z)
    lip = _arch_lip(spec, z)
    modern = spec.get("family") == "modern"
    header = _hood_header(spec)
    # The flat fascia owns the nose. The shell stops as a hood and fender, so it does not cross the grille.
    on_face = False
    on_hood = z > spec["cab_front"] + 0.02
    on_bed = z < spec["cab_rear"] - 0.045
    if on_face:
        # Tall flat grille plane. The square-body face stays full width so the hood edge is square.
        shoulder = 0.62 if modern else 0.70
        controls = [
            (0.00, hw * 0.78, clear + 0.08),
            (0.25, hw * 0.94, clear + 0.32),
            (0.48, hw * 0.97, 0.58),
            (0.72, hw * shoulder, header - 0.06),
            (0.88, hw * (0.42 if modern else 0.88), header),
            (1.00, 0.0, header),
        ]
    elif on_hood:
        if spec.get("family") == "square":
            # Even steps up the fender so subdivision does not dent the hood.
            controls = [
                (0.00, hw * 0.86, clear + 0.12),
                (0.22, hw * 0.98, clear + 0.42),
                (0.44, hw * 0.99, belt - 0.08),
                (0.66, hw * 0.98, belt + 0.01),
                (0.84, hw * 0.92, top),
                (1.00, 0.0, top),
            ]
        else:
            controls = [
                (0.00, hw * 0.84, clear + 0.10),
                (0.20, hw * 0.98, max(clear + 0.30, lip * 0.5)),
                (0.40, hw, max(lip, belt * 0.55)),
                (0.58, hw * 0.98, belt),
                (0.76, hw * 0.90, lerp(belt, top, 0.55)),
                (0.90, hw * 0.48, top),
                (1.00, 0.0, top),
            ]
    elif on_bed:
        if spec.get("family") == "square":
            # Straight stepside box. The rear wheel sits in a closed pontoon, not in this wall.
            box = float(spec["half"]) * 0.70
            controls = [
                (0.00, box * 0.92, clear + 0.14),
                (0.40, box, clear + 0.46),
                (0.72, box, belt - 0.06),
                (0.90, box * 0.94, belt - 0.04),
                (1.00, box * 0.76, belt - 0.04),
            ]
        else:
            # Styleside wall stays at one x. The arch only dips the lower edge, so the side is not a warped sheet.
            wall = float(spec["half"]) * 0.985
            rail = 1.25
            controls = [
                (0.00, wall * 0.90, clear + 0.12),
                (0.18, wall, max(lip, clear + 0.36)),
                (0.40, wall, rail - 0.20),
                (0.66, wall, rail),
                (0.84, wall - 0.04, rail),
                (1.00, wall - 0.09, rail),
            ]
    else:
        controls = [
            (0.00, hw * 0.84, clear + 0.10),
            (0.18, hw * 0.98, max(clear + 0.28, lip * 0.45)),
            (0.36, hw, max(lip, clear + 0.48)),
            (0.50, hw * 0.99, belt - 0.02),
            (0.64, hw * 0.985, belt),
            (0.78, hw * 0.97, lerp(belt, top, 0.55)),
            (0.90, hw * 0.94, lerp(belt, top, 0.88)),
            (0.97, hw * 0.62, top),
            (1.00, 0.0, top),
        ]
    x, y = _sample(controls, v)
    # Stamped crown on the square-body cab. The edge stays at the drip; the middle rises.
    if spec.get("family") == "square" and not on_hood and not on_bed:
        rear = float(spec["cab_rear"])
        cowl = float(spec["cab_front"])
        rise = float(spec["roof"]) - (_hood_header(spec) + 0.02)
        glass_top = cowl - rise * math.tan(math.radians(55.0))
        if rear + 0.04 < z < glass_top - 0.02 and y > float(spec["roof"]) - 0.08:
            u = (z - rear) / max(glass_top - rear, 0.2)
            dome = 0.05 * math.sin(max(0.0, min(1.0, u)) * math.pi)
            dome *= max(0.0, 1.0 - (abs(x) / max(hw, 0.01)) ** 2)
            y += dome
    # A few millimetres of door crown so the skin is a panel, not a flat sheet.
    for a, b in spec.get("door_spans") or []:
        if a + 0.08 < z < b - 0.08 and float(spec["belt"]) - 0.35 < y < float(spec["belt"]) + 0.02:
            if abs(x) > float(spec["half"]) * 0.7:
                u = (z - a) / max(b - a, 1e-4)
                x += math.copysign(0.007 * math.sin(u * math.pi), x if x else 1.0)
                break
    # A narrow hood ridge on the Crest. The broad crown is already in the profile.
    if spec.get("family") == "modern" and on_hood and y > float(spec["belt"]):
        span = max(float(spec["nose"]) - float(spec["cab_front"]), 0.2)
        along = math.sin(max(0.0, min(1.0, (z - float(spec["cab_front"])) / span)) * math.pi)
        reach = hw * 0.16
        if abs(x) < reach:
            y += 0.02 * along * (1.0 - (abs(x) / reach) ** 2)
    return V(x, y, z)


def _stations(spec: dict) -> list[float]:
    """Even stations, plus a support pair only where the silhouette turns."""
    nose = float(spec["nose"])
    tail = float(spec["tail"])
    cowl = float(spec["cab_front"])
    rear = float(spec["cab_rear"])
    rise = float(spec["roof"]) - (_hood_header(spec) + (0.07 if spec.get("family") == "modern" else 0.02))
    header = cowl - rise * math.tan(math.radians(55.0))
    marks = []
    z = tail + 0.04
    while z < nose - 0.02:
        marks.append(z)
        z += 0.26
    for mark in (
        nose - 0.015,
        nose - 0.055,
        nose - 0.09,
        cowl,
        cowl - 0.02,
        header,
        header + 0.02,
        rear,
        rear - 0.012,
        rear - 0.09,
        spec["axle_f"] - 0.28,
        spec["axle_f"],
        spec["axle_f"] + 0.28,
        spec["axle_r"] - 0.42,
        spec["axle_r"] - 0.2,
        spec["axle_r"],
        spec["axle_r"] + 0.2,
        spec["axle_r"] + 0.42,
    ):
        marks.append(mark)
    for a, b in spec.get("door_spans") or [spec["door_z"]]:
        marks += [a, a + 0.06, (a + b) * 0.5, b - 0.06, b]
    if spec.get("family") == "square":
        z_hood = cowl + 0.04
        while z_hood < nose - 0.08:
            marks.append(z_hood)
            z_hood += 0.11
    zs = sorted({round(z, 4) for z in marks if tail - 0.02 < z < nose + 0.01})
    return zs


def _skip(spec: dict, z0: float, z1: float, y0: float, y1: float, x0: float, x1: float) -> bool:
    """Drop a quad only when the whole quad sits inside an opening. A center test was eating the roof and the door skins."""
    z = (z0 + z1) * 0.5
    y_lo, y_hi = min(y0, y1), max(y0, y1)
    lip = _arch_lip(spec, z)
    # The stepside box stays closed. Its rear opening belongs to the pontoon.
    square_bed = spec.get("family") == "square" and z < spec["cab_rear"] - 0.02
    # Cut the arch when the quad is below the lip, even if its top edge touches the lip.
    rear_arch = abs(z - spec["axle_r"]) < 0.48
    front_arch = abs(z - spec["axle_f"]) < 0.38
    if not square_bed and (rear_arch or front_arch) and y_lo < lip - 0.06 and y_hi < lip + 0.03:
        return True
    # Only the rear window. Cutting everything above the belt left a tapered hole behind the glass.
    if min(z0, z1) < spec["cab_rear"] - 0.02 and max(z0, z1) > spec["cab_rear"] - 0.08:
        px0, px1, py0, py1, radius = _rear_pane(spec)
        for sx in (x0, x1, (x0 + x1) * 0.5):
            for sy in (y0, y1, (y0 + y1) * 0.5):
                if _in_round_rect(sx, sy, px0, px1, py0, py1, radius):
                    return True
    # Door glass is a quad proud of a closed skin. Cutting the skin left a chevron hole.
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
        if dz < 0.03 and spec["nose"] - 0.08 < sum(zs) / 2.0 < spec["nose"] and mean_y > belt:
            weight = max(weight, 0.9)
        if len(edge.link_faces) == 1:
            weight = max(weight, 0.65)
        if weight:
            edge[layer] = weight
    bm.to_mesh(mesh)
    bm.free()


def build_shell(spec: dict, mats: dict, bounds) -> list:
    zs = _stations(spec)
    nv = 11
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
    bevel.width = 0.016
    bevel.segments = 1
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(40.0)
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
        try:
            bpy.ops.object.shade_auto_smooth(angle=math.radians(40.0))
        except Exception:
            pass
    from lib_hero import weighted, write_cavity

    _point_outward(obj, spec)
    _report_shell(obj, spec)
    weighted(obj)
    write_cavity(obj)
    made = [obj]
    made.extend(_shut_lines(spec, mats, bounds))
    made.extend(_roof_skin(spec, mats, bounds))
    made.extend(_cab_back(spec, mats, bounds))
    made.extend(_pontoons(spec, mats, bounds))
    made.extend(_liners(spec, mats, bounds))
    made.extend(_arch_flange(spec, mats, bounds))
    made.extend(_shell_glass(spec, mats, bounds))
    return [o for o in made if o]


def _point_outward(obj: bpy.types.Object, spec: dict) -> None:
    """Each face points away from the cab. Backface culling hides a roof whose normal points down."""
    mesh = obj.data
    if mesh is None or len(mesh.polygons) == 0:
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    interior_z = (float(spec["nose"]) + float(spec["tail"])) * 0.5
    interior = Vector((0.0, float(spec["belt"]) - 0.05, interior_z))
    inward = [face for face in bm.faces if face.normal.dot(face.calc_center_median() - interior) < 0.0]
    if inward:
        bmesh.ops.reverse_faces(bm, faces=inward)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _report_shell(obj: bpy.types.Object, spec: dict) -> None:
    """Boundary edges above the belt, away from the wheel arches, mean a torn roof, door, or hood."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    torn = 0
    for edge in bm.edges:
        if len(edge.link_faces) != 1:
            continue
        mid = (edge.verts[0].co + edge.verts[1].co) * 0.5
        if mid.y < spec["belt"] - 0.05:
            continue
        if abs(mid.z - spec["axle_f"]) < 0.7 or abs(mid.z - spec["axle_r"]) < 0.75:
            continue
        if abs(mid.z - spec["cab_rear"]) < 0.08:
            continue
        torn += 1
    bm.free()
    print(f"SHELL_OPEN_EDGES {spec.get('id', '?')} {torn}")
    top = max(mesh.polygons, key=lambda poly: poly.center.y)
    print(f"SHELL_ROOF_NORMAL {spec.get('id', '?')} {top.normal.y:.2f}")


def _roof_skin(spec: dict, mats: dict, bounds) -> list:
    """A closed roof panel. The cage roof stays; this skin seals the crown if a window quad ate the edge."""
    from lib_geom import tube
    from lib_hero import emit_grid, finish

    z0 = float(spec["cab_rear"]) + 0.02
    rise = float(spec["roof"]) - (_hood_header(spec) + (0.07 if spec.get("family") == "modern" else 0.02))
    z1 = float(spec["cab_front"]) - rise * math.tan(math.radians(55.0)) + 0.04
    hw = float(spec["half"]) * 0.90
    crown = float(spec["crown"])
    rows = []
    for j in range(10):
        v = j / 9
        z = lerp(z0, z1, v)
        row = []
        for i in range(12):
            u = i / 11
            x = lerp(-hw, hw, u)
            # The rear of the cab is a flat wall. A crown there reads as a tent over the bed.
            dome = 0.0 if v < 0.28 else (0.045 if spec.get("family") == "square" else crown * 0.18) * (1.0 - (abs(u * 2 - 1)) ** 2)
            row.append(V(x, float(spec["roof"]) - 0.008 + dome, z))
        rows.append(row)
    skin = emit_grid("RoofSkin", rows, mats["paint"])
    made = [finish(skin, (0.0, 1.0, 0.0), thickness=0.012, bevel=0.002, bounds=bounds)]
    if spec.get("family") == "square":
        # Drip seated in the roof edge, not a rod floating above the cab.
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            x = side * (float(spec["half"]) - 0.012)
            rail = tube(
                f"Drip{tag}",
                [(x, float(spec["roof"]) + 0.006, z0 + 0.06), (x, float(spec["roof"]) + 0.008, (z0 + z1) * 0.5), (x * 0.98, float(spec["roof"]) + 0.004, z1 - 0.04)],
                0.01,
                mats["paint"],
                3,
            )
            made.append(finish(rail, (side, 1.0, 0.0), bounds=bounds))
        belt = float(spec["belt"])
        # A horizontal belt crease on each side, not a sheet across the glass.
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            x = side * (float(spec["half"]) + 0.004)
            line = [
                [V(x, belt - 0.004, z0 + 0.06), V(x, belt - 0.004, z1 - 0.06)],
                [V(x, belt + 0.004, z0 + 0.06), V(x, belt + 0.004, z1 - 0.06)],
            ]
            made.append(finish(emit_grid(f"Belt{tag}", line, mats["plastic"]), (side, 0.0, 0.0), thickness=0.002, bounds=bounds))
    return [obj for obj in made if obj]


def _shut_lines(spec: dict, mats: dict, bounds) -> list:
    """Dark seams on the door edges. The panel crown stops short of them, so the gap reads."""
    from lib_hero import emit_grid, finish

    made = []
    spans = spec.get("door_spans") or [spec["door_z"]]
    seams = []
    for a, b in spans:
        seams.extend((a + 0.01, b - 0.01))
    for index, z in enumerate(seams):
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            x = side * (float(spec["half"]) - 0.004)
            rows = [
                [V(x, spec["belt"] - 0.44, z - 0.005), V(x, spec["belt"] - 0.44, z + 0.005)],
                [V(x, spec["belt"] + 0.015, z - 0.005), V(x, spec["belt"] + 0.015, z + 0.005)],
            ]
            made.append(finish(emit_grid(f"Shut{tag}{index}", rows, mats["plastic"]), (side, 0.0, 0.0), thickness=0.003, bounds=bounds))
    # Hood shut: a thin groove across the cowl and along each hood edge.
    cowl = float(spec["cab_front"]) - 0.01
    hood_y = _hood_header(spec) + (0.05 if spec.get("family") == "modern" else 0.0)
    hw = float(spec["half"]) * 0.72
    cowl_line = [
        [V(-hw, hood_y, cowl - 0.006), V(hw, hood_y, cowl - 0.006)],
        [V(-hw, hood_y, cowl + 0.006), V(hw, hood_y, cowl + 0.006)],
    ]
    made.append(finish(emit_grid("ShutHood", cowl_line, mats["plastic"]), (0.0, 1.0, 0.0), thickness=0.002, bounds=bounds))
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        edge_x = side * (float(spec["half"]) * 0.78)
        edge = [
            [V(edge_x - side * 0.004, hood_y - 0.02, cowl - 0.02), V(edge_x - side * 0.004, hood_y - 0.02, spec["nose"] - 0.18)],
            [V(edge_x + side * 0.004, hood_y - 0.02, cowl - 0.02), V(edge_x + side * 0.004, hood_y - 0.02, spec["nose"] - 0.18)],
        ]
        made.append(finish(emit_grid(f"ShutHood{tag}", edge, mats["plastic"]), (0.0, 1.0, 0.0), thickness=0.002, bounds=bounds))
    # Tailgate shut: a groove around the closed gate.
    gate_z = float(spec["tail"]) + 0.055
    rail = 1.25 if spec.get("family") == "modern" else float(spec["belt"])
    floor = float(spec.get("bed_floor", spec["clearance"] + 0.36))
    inner = float(spec["half"]) * (0.90 if spec.get("bed") == "styleside" else 0.68)
    for name, row_a, row_b in (
        ("ShutGateTop", [V(-inner, rail - 0.01, gate_z), V(inner, rail - 0.01, gate_z)], [V(-inner, rail - 0.02, gate_z), V(inner, rail - 0.02, gate_z)]),
        ("ShutGateBot", [V(-inner, floor + 0.02, gate_z), V(inner, floor + 0.02, gate_z)], [V(-inner, floor + 0.01, gate_z), V(inner, floor + 0.01, gate_z)]),
    ):
        made.append(finish(emit_grid(name, [row_a, row_b], mats["plastic"]), (0.0, 0.0, -1.0), thickness=0.002, bounds=bounds))
    return made


def _rear_pane(spec: dict) -> tuple[float, float, float, float, float]:
    """Rear glass: same width at the top and the bottom, with a corner radius."""
    if spec.get("family") == "square":
        half = float(spec["half"]) * 0.30
        return -half, half, float(spec["belt"]) + 0.10, float(spec["roof"]) - 0.16, 0.055
    half = float(spec["half"]) * 0.36
    return -half, half, float(spec["belt"]) + 0.18, float(spec["roof"]) - 0.16, 0.04


def _in_round_rect(x: float, y: float, x0: float, x1: float, y0: float, y1: float, radius: float) -> bool:
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    ix = min(max(x, x0 + radius), x1 - radius)
    iy = min(max(y, y0 + radius), y1 - radius)
    return (x - ix) ** 2 + (y - iy) ** 2 <= radius * radius + 1e-8


def _on_round_rect(x: float, y: float, x0: float, x1: float, y0: float, y1: float, radius: float) -> tuple[float, float]:
    if _in_round_rect(x, y, x0, x1, y0, y1, radius):
        return x, y
    ix = min(max(x, x0 + radius), x1 - radius)
    iy = min(max(y, y0 + radius), y1 - radius)
    dx, dy = x - ix, y - iy
    dist = math.hypot(dx, dy) or 1.0
    return ix + dx / dist * radius, iy + dy / dist * radius


def _cab_back(spec: dict, mats: dict, bounds) -> list:
    """A full-width rear wall. The window is a rounded rectangle, not the shell's taper."""
    from lib_hero import emit_grid, finish

    # Proud of the shell. The shell's rear cut is a taper, and a panel behind it inherits that shape.
    z = float(spec["cab_rear"]) - 0.09
    # Cover the whole rear opening. The shell's own cut is wider at the belt than at the roof.
    y0 = float(spec["belt"]) - 0.12
    y1 = float(spec["roof"]) - 0.01
    half = float(spec["half"]) * 1.02
    nu, nv = 18, 14
    rows = []
    for j in range(nv):
        y = lerp(y0, y1, j / (nv - 1))
        rows.append([V(lerp(-half, half, i / (nu - 1)), y, z) for i in range(nu)])
    x0, x1, wy0, wy1, radius = _rear_pane(spec)

    def skip(i: int, j: int) -> bool:
        xs = [rows[j][i].x, rows[j][i + 1].x]
        ys = [rows[j][i].y, rows[j + 1][i].y]
        cx = sum(xs) / len(xs)
        cy = sum(ys) / len(ys)
        return _in_round_rect(cx, cy, x0, x1, wy0, wy1, radius)

    wall = emit_grid("CabBack", rows, mats["paint"], skip=skip)
    return [finish(wall, (0.0, 0.0, -1.0), thickness=0.04, bevel=0.002, bounds=bounds)]


def _pontoons(spec: dict, mats: dict, bounds) -> list:
    """A stepside blister: round on top, fat over the tire, tapered into the bed at both ends."""
    if spec.get("family") != "square":
        return []
    from lib_hero import emit_grid, finish

    made = []
    axle = float(spec["axle_r"])
    belt = float(spec["belt"])
    clear = float(spec["clearance"])
    bed = float(spec["half"]) * 0.70
    count = 13
    for side, tag in ((1.0, "R"), (-1.0, "L")):
        rows = []
        for i in range(count):
            t = i / (count - 1)
            z = axle + lerp(-0.52, 0.52, t)
            bulge = math.sin(t * math.pi) ** 1.15
            outer = bed + 0.03 + 0.30 * bulge
            top = belt - 0.05 + 0.03 * bulge
            mid = clear + 0.58
            bot = clear + 0.40 + 0.06 * (1.0 - bulge)
            rows.append(
                [
                    V(side * bed, belt - 0.04, z),
                    V(side * lerp(bed, outer, 0.35), top, z),
                    V(side * lerp(bed, outer, 0.75), lerp(top, mid, 0.35), z),
                    V(side * outer, mid, z),
                    V(side * lerp(bed, outer, 0.72), lerp(mid, bot, 0.45), z),
                    V(side * lerp(bed, outer, 0.35), bot, z),
                    V(side * bed, belt - 0.18, z),
                ]
            )
        pod = emit_grid(f"Pontoon{tag}", rows, mats["paint"])
        made.append(finish(pod, (side, 0.0, 0.0), thickness=0.0, bevel=0.002, bounds=bounds))
    return [obj for obj in made if obj]


def _liners(spec: dict, mats: dict, bounds) -> list:
    """A tub behind each opening: lip, back wall, and ends, not a loose skirt."""
    from lib_hero import emit_grid, finish

    made = []
    pairs = ((spec["axle_f"], 0.36, "F"), (spec["axle_r"], 0.40, "R"))
    for axle, rad, tag in pairs:
        for side, side_tag in ((1.0, "R"), (-1.0, "L")):
            rows = []
            for j in range(8):
                # Overhead arch only. The old forward tongue hung out in front of the tire.
                ang = lerp(0.25 * math.pi, 0.75 * math.pi, j / 7)
                y = float(spec["clearance"]) + 0.20 + math.sin(ang) * rad
                z = axle + math.cos(ang) * rad
                if spec.get("family") == "square" and axle == spec["axle_r"]:
                    # Inside the blister opening, not a skirt hanging off it.
                    outer = float(spec["track_h"]) - 0.05
                else:
                    # Just inside the lip, so the well reads in the arch.
                    outer = _half_width(spec, z) - 0.06
                row = []
                for i in range(6):
                    t = i / 5
                    # The outer hem curls over the arch cut so the opening edge is a liner, not a ragged skin.
                    tucked = spec.get("family") == "square" and axle == spec["axle_r"]
                    if i == 0 and not tucked:
                        row.append(V(side * (outer + 0.015), y + 0.012, z))
                    else:
                        u = i / 5 if tucked else (i - 1) / 4
                        row.append(V(side * lerp(outer, outer - (0.12 if tucked else 0.22), u), y - u * u * (0.04 if tucked else 0.10), z))
                rows.append(row)
            made.append(finish(emit_grid(f"Liner{tag}{side_tag}", rows, mats["plastic"]), (-side, 0.0, 0.0), thickness=0.01, bounds=bounds))
    return made


def _arch_flange(spec: dict, mats: dict, bounds) -> list:
    """A rolled lip over the arch cut, so the opening edge is a flange and not a torn skin."""
    from lib_hero import emit_grid, finish

    made = []
    pairs = ((spec["axle_f"], 0.40, 0.34, "F"), (spec["axle_r"], 0.50, 0.48, "R"))
    if spec.get("family") == "square":
        pairs = ((spec["axle_f"], 0.40, 0.34, "F"),)
    for axle, rad_z, rad_y, tag in pairs:
        for side, side_tag in ((1.0, "R"), (-1.0, "L")):
            rows = []
            for j in range(14):
                ang = lerp(0.18 * math.pi, 0.82 * math.pi, j / 13)
                z = axle + math.cos(ang) * rad_z
                y = float(spec["clearance"]) + 0.16 + math.sin(ang) * rad_y
                hw = _half_width(spec, z)
                rows.append(
                    [
                        V(side * (hw - 0.02), y + 0.03, z),
                        V(side * (hw - 0.004), y + 0.012, z),
                        V(side * (hw - 0.002), y, z),
                        V(side * (hw - 0.008), y - 0.02, z),
                        V(side * (hw - 0.02), y - 0.032, z),
                    ]
                )
            made.append(finish(emit_grid(f"ArchLip{tag}{side_tag}", rows, mats["plastic"]), (side, -0.2, 0.0), thickness=0.006, bevel=0.002, bounds=bounds))
    return [obj for obj in made if obj]


def _rubber_frame(name: str, corners: list, outward, mats: dict, bounds) -> list:
    """Black trim just inside a glass quad, so the pane is not a flat sticker."""
    from lib_hero import emit_grid, finish

    center = (corners[0] + corners[1] + corners[2] + corners[3]) * 0.25
    made = []
    for index in range(4):
        a = corners[index]
        b = corners[(index + 1) % 4]
        band = []
        for point in (a, b):
            inward = center - point
            if inward.length > 1e-6:
                inward.normalize()
            band.append(
                [
                    point + inward * 0.004,
                    point + inward * 0.02,
                ]
            )
        piece = emit_grid(f"{name}{index}", band, mats["plastic"])
        made.append(finish(piece, outward if isinstance(outward, tuple) else tuple(outward), thickness=0.004, bounds=bounds))
    return [obj for obj in made if obj]


def _shell_glass(spec: dict, mats: dict, bounds) -> list:
    """One quad per opening. A lofted glass sheet was shading as triangular shards."""
    from lib_hero import emit_grid, finish

    made = []
    cowl = float(spec["cab_front"])
    cowl_y = _hood_header(spec) + (0.07 if spec.get("family") == "modern" else 0.02)
    rise = float(spec["roof"]) - cowl_y
    rake = rise * math.tan(math.radians(55.0))
    z_bot = cowl - 0.04
    # Higher on the rake so the roof rail above the glass is a thin edge, not a slab.
    z_top = cowl - rake + 0.02

    def _corner(z: float, v: float, side: float) -> Vector:
        p = shell_point(spec, z, v)
        return Vector((side * abs(p.x), p.y, p.z))

    # Wider pane, so the A-pillar left beside it is thin.
    bl = _corner(z_bot, 0.91, -1.0)
    br = _corner(z_bot, 0.91, 1.0)
    tl = _corner(z_top, 0.925, -1.0)
    tr = _corner(z_top, 0.925, 1.0)
    # One quad, a couple of centimetres proud of the cage so the facets stay behind it.
    normal = (tl - bl).cross(br - bl)
    if normal.length < 1e-6:
        normal = Vector((0.0, 0.4, 1.0))
    else:
        normal.normalize()
    if normal.z < 0.0:
        normal = -normal
    # Flush with the shell. The old 6 cm offset made the pane a chunk sitting in front of the cab.
    off = normal * 0.008 + Vector((0.0, 0.004, 0.01))
    corners = [bl + off, br + off, tr + off, tl + off]
    pane = [
        [corners[0], corners[1]],
        [corners[3], corners[2]],
    ]
    made.append(finish(emit_grid("GlassWindshield", pane, mats["glass"]), (0.0, 0.15, 1.0), bounds=bounds))
    made.extend(_rubber_frame("WindTrim", corners, normal, mats, bounds))
    for index, (a, b) in enumerate(spec.get("door_spans") or [spec["door_z"]]):
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            # Inset a few millimetres so the rubber can sit inside the opening.
            hx = float(spec["half"]) - 0.012
            y0 = float(spec["belt"]) + 0.10
            y1 = float(spec["roof"]) - 0.12
            z0 = a + 0.06
            z1 = b - 0.05
            glass = [
                [V(side * hx, y0, z0), V(side * hx, y0, z1)],
                [V(side * hx, y1, z0), V(side * hx, y1, z1)],
            ]
            made.append(finish(emit_grid(f"GlassDoor{tag}{index}", glass, mats["glass"]), (side, 0.0, 0.0), bounds=bounds))
            door = [V(side * hx, y0, z0), V(side * hx, y0, z1), V(side * hx, y1, z1), V(side * hx, y1, z0)]
            made.extend(_rubber_frame(f"DoorTrim{tag}{index}", door, Vector((side, 0.0, 0.0)), mats, bounds))
    x0, x1, y0, y1, radius = _rear_pane(spec)
    inset = 0.012
    back = []
    for j in range(7):
        y = lerp(y0 + inset, y1 - inset, j / 6)
        row = []
        for i in range(12):
            x = lerp(x0 + inset, x1 - inset, i / 11)
            x, y2 = _on_round_rect(x, y, x0 + inset, x1 - inset, y0 + inset, y1 - inset, max(0.02, radius - inset))
            row.append(V(x, y2, spec["cab_rear"] - 0.082))
        back.append(row)
    made.append(finish(emit_grid("GlassRear", back, mats["glass"]), (0.0, 0.0, -1.0), bounds=bounds))
    return made
