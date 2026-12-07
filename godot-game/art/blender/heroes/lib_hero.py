"""Helpers for the hand-modeled hero bodies.

Coordinates match the rest of the fleet: X right, Y up, Z toward the nose.
Meshes are quad lofts with crease rows, then a thin solidify, a tight bevel,
weighted normals, cavity vertex colors, and UVs laid out like the livery atlas.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))

from lib_geom import (  # noqa: E402
    clamp,
    empty,
    export_glb,
    lerp,
    link,
    make_mat,
    new_mesh,
    reset_scene,
    smoothstep,
    tri_count,
    tube,
)


def palette() -> dict:
    """Same slot names TruckBuilder recolors. Paint carries a clearcoat."""
    mats = {
        "paint": make_mat("Paint", (0.62, 0.32, 0.14), 0.15, 0.18),
        "chrome": make_mat("Chrome", (0.78, 0.82, 0.86), 1.0, 0.07),
        "glass": make_mat("Glass", (0.55, 0.68, 0.78), 0.0, 0.04, alpha=0.35),
        "plastic": make_mat("Plastic", (0.07, 0.072, 0.078), 0.04, 0.62),
        "rubber": make_mat("Rubber", (0.015, 0.015, 0.016), 0.0, 0.9),
        "light": make_mat("Light", (1.0, 0.94, 0.78), 0.0, 0.18, emit=4.5),
        "tail": make_mat("Tail", (0.85, 0.03, 0.02), 0.0, 0.28, emit=2.4),
        "interior": make_mat("Interior", (0.11, 0.07, 0.045), 0.02, 0.78),
        "plate": make_mat("Plate", (0.86, 0.8, 0.58), 0.0, 0.42),
        "wood": make_mat("Wood", (0.52, 0.34, 0.18), 0.02, 0.62),
    }
    coat = mats["paint"].node_tree.nodes.get("Principled BSDF")
    if coat:
        if "Coat Weight" in coat.inputs:
            coat.inputs["Coat Weight"].default_value = 1.0
        if "Coat Roughness" in coat.inputs:
            coat.inputs["Coat Roughness"].default_value = 0.22
        if "Coat IOR" in coat.inputs:
            coat.inputs["Coat IOR"].default_value = 1.5
    glass = mats["glass"].node_tree.nodes.get("Principled BSDF")
    if glass and "Transmission Weight" in glass.inputs:
        glass.inputs["Transmission Weight"].default_value = 0.92
    return mats


def V(x: float, y: float, z: float) -> Vector:
    return Vector((x, y, z))


def emit_grid(name: str, rows: list[list[Vector]], mat, skip=None, crease_rows: tuple = (), crease_cols: tuple = ()):
    """Quad loft. rows[v][u]. Crease rows run along U (around the truck)."""
    if len(rows) < 2 or len(rows[0]) < 2:
        return None
    nu = len(rows[0])
    nv = len(rows)
    verts: list[Vector] = []
    index: dict[tuple[int, int], int] = {}
    for j in range(nv):
        for i in range(nu):
            index[(i, j)] = len(verts)
            verts.append(rows[j][i])
    faces = []
    crease_keys = set()
    for j in range(nv - 1):
        for i in range(nu - 1):
            if skip and skip(i, j):
                continue
            a = index[(i, j)]
            b = index[(i + 1, j)]
            c = index[(i + 1, j + 1)]
            d = index[(i, j + 1)]
            faces.append((a, b, c, d))
            if j in crease_rows:
                crease_keys.add((a, b))
            if i in crease_cols:
                crease_keys.add((a, d))
    obj = new_mesh(name, verts, faces, mat)
    if obj is None:
        return None
    _mark_creases(obj, crease_keys)
    return obj


def _mark_creases(obj: bpy.types.Object, keys=None) -> None:
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.edges.ensure_lookup_table()
    wanted = {tuple(sorted(pair)) for pair in (keys or [])}
    crease = bm.edges.layers.float.get("crease_edge")
    if crease is None:
        crease = bm.edges.layers.float.new("crease_edge")
    for edge in bm.edges:
        pair = tuple(sorted((edge.verts[0].index, edge.verts[1].index)))
        if pair in wanted:
            edge.smooth = False
            edge[crease] = 0.28
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _apply(obj: bpy.types.Object, mod_name: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mod_name)


def orient_out(obj: bpy.types.Object, outward: tuple[float, float, float]) -> None:
    """Point the outermost face along `outward`. A solidified shell's inner faces cancel an average."""
    mesh = obj.data
    if mesh is None or len(mesh.polygons) == 0:
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    direction = Vector(outward)
    if direction.length < 1e-8:
        return
    direction.normalize()
    center = Vector((0.0, 0.0, 0.0))
    for vert in mesh.vertices:
        center += vert.co
    center /= max(1, len(mesh.vertices))
    best = None
    best_d = -1e9
    for poly in mesh.polygons:
        placed = (poly.center - center).dot(direction)
        if placed > best_d:
            best_d = placed
            best = poly
    if best is None or best.normal.dot(direction) >= 0.0:
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def solidify(obj: bpy.types.Object, thickness: float) -> None:
    if obj is None or thickness <= 0.0:
        return
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = -1.0
    mod.use_even_offset = True
    mod.use_quality_normals = True
    mod.use_rim = True
    _apply(obj, mod.name)


def bevel_edges(obj: bpy.types.Object, width: float) -> None:
    if obj is None or width <= 0.0:
        return
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = 1
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(42.0)
    mod.affect = "EDGES"
    _apply(obj, mod.name)


def weighted(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.shade_smooth()
    mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    mod.keep_sharp = False
    mod.weight = 60
    mod.mode = "FACE_AREA_WITH_ANGLE"
    _apply(obj, mod.name)


def write_cavity(obj: bpy.types.Object) -> None:
    """R = cavity AO mixed with curvature, G = 0, B = 0 so the paint shader treats it as authored."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    shades = []
    for vert in bm.verts:
        cavity = 0.0
        curve = 0.0
        count = 0
        normal = vert.normal
        for edge in vert.link_edges:
            other = edge.other_vert(vert)
            delta = other.co - vert.co
            if delta.length < 1e-8:
                continue
            delta.normalize()
            cavity += max(0.0, -delta.dot(normal))
            if edge.link_faces and len(edge.link_faces) == 2:
                curve += edge.calc_face_angle(0.0)
            count += 1
        if count:
            cavity /= count
            curve /= count
        shade = 1.0 - min(0.72, cavity * 2.8 + curve * 0.55 + max(0.0, -normal.y) * 0.22)
        shades.append(shade)
    bm.free()
    existing = mesh.color_attributes.get("Col")
    if existing is not None:
        mesh.color_attributes.remove(existing)
    attr = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    mesh.color_attributes.active_color = attr
    for index, shade in enumerate(shades):
        attr.data[index].color = (clamp(shade, 0.0, 1.0), 0.0, 0.0, 1.0)


def write_uvs(obj: bpy.types.Object, bounds: tuple[Vector, Vector]) -> None:
    """Planar UVs in the same atlas slots the livery shader uses for triplanar wraps."""
    mesh = obj.data
    if mesh.uv_layers.get("UVMap") is None:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers["UVMap"]
    bmin, bmax = bounds
    span = Vector((max(bmax.x - bmin.x, 1e-4), max(bmax.y - bmin.y, 1e-4), max(bmax.z - bmin.z, 1e-4)))
    world = obj.matrix_world
    normal_m = world.to_3x3()
    for poly in mesh.polygons:
        n = (normal_m @ poly.normal).normalized()
        for li in poly.loop_indices:
            co = world @ mesh.vertices[mesh.loops[li].vertex_index].co
            uvw = Vector((
                clamp((co.x - bmin.x) / span.x, 0.0, 1.0),
                clamp((co.y - bmin.y) / span.y, 0.0, 1.0),
                clamp((co.z - bmin.z) / span.z, 0.0, 1.0),
            ))
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            if ay >= ax and ay >= az:
                u = 0.50 + uvw.x * 0.25
                v = (1.0 - uvw.z) * 0.5
            elif az >= ax:
                if n.z > 0.0:
                    u = 0.75 + uvw.x * 0.25
                    v = (1.0 - uvw.y) * 0.5
                else:
                    u = uvw.x * 0.25
                    v = 0.5 + (1.0 - uvw.y) * 0.5
            else:
                u = uvw.z * 0.25
                v = (1.0 - uvw.y) * 0.5
                if n.x > 0.0:
                    u += 0.25
            uv.data[li].uv = (u, v)


def _subdivide(obj: bpy.types.Object, levels: int) -> None:
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    mod.use_creases = True
    _apply(obj, mod.name)


def finish(obj, outward=(0.0, 1.0, 0.0), thickness=0.0, bevel=0.0, smooth=0, bounds=None):
    if obj is None:
        return None
    orient_out(obj, outward)
    if thickness > 0.0:
        solidify(obj, thickness)
        orient_out(obj, outward)
    if smooth > 0:
        _subdivide(obj, smooth)
        orient_out(obj, outward)
    elif bevel > 0.0:
        bevel_edges(obj, bevel)
    weighted(obj)
    write_cavity(obj)
    if bounds is not None:
        write_uvs(obj, bounds)
    return obj


def set_origin(obj, origin: Vector) -> None:
    """Move the object origin to a hinge without shifting the mesh in world space."""
    if obj is None:
        return
    for vert in obj.data.vertices:
        vert.co -= origin
    obj.location = origin
    obj.data.update()


def mirror_x(rows: list[list[Vector]]) -> list[list[Vector]]:
    return [[Vector((-p.x, p.y, p.z)) for p in row] for row in rows]


def lathe(name: str, profile: list[tuple[float, float]], segments: int, origin: Vector, mat, axis_z: float = 1.0):
    """Revolve a (radius, along) profile around Z. along is added to origin.z."""
    verts = []
    for i in range(segments):
        ang = math.tau * i / segments
        c, s = math.cos(ang), math.sin(ang)
        for radius, along in profile:
            verts.append(origin + Vector((c * radius, s * radius, along * axis_z)))
    faces = []
    n = len(profile)
    for i in range(segments):
        i2 = (i + 1) % segments
        for k in range(n - 1):
            a = i * n + k
            b = i * n + k + 1
            c = i2 * n + k + 1
            d = i2 * n + k
            faces.append((a, d, c, b))
    return new_mesh(name, verts, faces, mat)


def loop_ring(name: str, mat, center: Vector, right: Vector, up: Vector, radius: float, tube_r: float, segments=20, sides=6):
    """A ring in the plane of right/up, for handles, drip sections, and tie-downs."""
    verts = []
    for i in range(segments):
        ang = math.tau * i / segments
        arm = right * math.cos(ang) + up * math.sin(ang)
        center_i = center + arm * radius
        normal = arm.normalized()
        binorm = right.cross(up).normalized()
        side = normal.cross(binorm).normalized()
        for k in range(sides):
            a = math.tau * k / sides
            verts.append(center_i + normal * (math.cos(a) * tube_r) + side * (math.sin(a) * tube_r))
    faces = []
    for i in range(segments):
        i2 = (i + 1) % segments
        for k in range(sides):
            k2 = (k + 1) % sides
            a = i * sides + k
            b = i * sides + k2
            c = i2 * sides + k2
            d = i2 * sides + k
            faces.append((a, b, c, d))
    return new_mesh(name, verts, faces, mat)


def bounds_of(objects) -> tuple[Vector, Vector]:
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        if obj is None or obj.type != "MESH":
            continue
        for vert in obj.data.vertices:
            co = obj.matrix_world @ vert.co
            bmin = Vector((min(bmin.x, co.x), min(bmin.y, co.y), min(bmin.z, co.z)))
            bmax = Vector((max(bmax.x, co.x), max(bmax.y, co.y), max(bmax.z, co.z)))
    return bmin, bmax


def _dup_applied(src: bpy.types.Object) -> bpy.types.Object | None:
    if src is None or src.type != "MESH":
        return None
    mesh = src.data.copy()
    obj = bpy.data.objects.new(src.name + "_dup", mesh)
    link(obj)
    obj.matrix_world = src.matrix_world.copy()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def build_lod(sources, level: int, target: int) -> list:
    """One mesh per material, collapsed toward target triangles. Names contain 'lod'."""
    groups: dict[str, list] = {}
    for src in sources:
        if src is None or src.type != "MESH":
            continue
        dup = _dup_applied(src)
        if dup is None:
            continue
        mat_name = dup.data.materials[0].name if dup.data.materials else "Plastic"
        # Avoid the live names the rig searches for (tailgate, mirror, bedfloor).
        dup.name = f"Lod{level}{mat_name}{len(groups.get(mat_name, []))}"
        groups.setdefault(mat_name, []).append(dup)
    made = []
    current = 0
    pieces = []
    for bucket in groups.values():
        pieces.extend(bucket)
        current += tri_count(bucket)
    if current <= 0:
        return []
    ratio = clamp(target / float(current), 0.015, 1.0)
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
        obj.name = f"Lod{level}{obj.data.materials[0].name if obj.data.materials else 'Part'}"
        obj.data.name = obj.name
        if len(obj.data.polygons) < 8:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        _apply(obj, mod.name)
        if len(obj.data.vertices) < 3 or len(obj.data.polygons) < 1 or obj.dimensions.length < 0.02:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        made.append(obj)
    return made


def prepare(spec: dict) -> dict:
    front = float(spec["wheelbase"]) * 0.5
    rear = -front
    spec = dict(spec)
    spec["axle_f"] = front
    spec["axle_r"] = rear
    spec["nose"] = front + float(spec["front_over"])
    spec["tail"] = rear - float(spec["rear_over"])
    spec["bumper_z"] = spec["nose"] - 0.02
    spec["half"] = float(spec["width"]) * 0.5
    spec["track_h"] = float(spec["track"]) * 0.5
    return spec


def arch_weight(spec: dict, z: float) -> tuple[float, float]:
    """Opening-edge height and flare 0..1 at this station."""
    base = float(spec["clearance"]) + 0.012
    best_y = base
    best_w = 0.0
    for az in (spec["axle_f"], spec["axle_r"]):
        # The front opening stays shallower so the hood shoulder is not eaten. The rear well is deep.
        if az == spec["axle_f"]:
            radius = 0.58
            height = 0.60 if spec["family"] == "modern" else 0.56
        else:
            radius = 0.74 if spec["family"] == "modern" else 0.58
            height = 0.86 if spec["family"] == "modern" else 0.64
        dz = abs(z - az)
        if dz >= radius:
            continue
        w = 0.5 * (1.0 + math.cos(math.pi * dz / radius))
        y = base + height * w
        if y > best_y:
            best_y = y
            best_w = w
    return best_y, best_w


def half_width(spec: dict, z: float, flare_w: float) -> float:
    hw = float(spec["half"])
    if spec["family"] == "square" and z < spec["cab_rear"] - 0.02:
        dzr = abs(z - spec["axle_r"])
        if dzr < 0.7:
            pod = 0.5 * (1.0 + math.cos(math.pi * min(1.0, dzr / 0.55)))
            hw = lerp(hw * 0.74, spec["track_h"] + 0.2, pod)
        else:
            hw *= 0.74
    if z > spec["cab_front"]:
        t = smoothstep(spec["cab_front"], spec["nose"] - 0.04, z)
        hw = lerp(hw, spec["half"] * float(spec["nose_scale"]), t)
        t2 = smoothstep(spec["nose"] - 0.16, spec["nose"], z)
        hw *= lerp(1.0, 0.94, t2)
    if spec["cab_rear"] < z < spec["cab_front"] and spec["family"] == "modern":
        u = (z - spec["cab_rear"]) / max(0.2, spec["cab_front"] - spec["cab_rear"])
        hw += 0.012 * math.sin(u * math.pi)
    if spec["family"] == "modern":
        hw += float(spec["flare"]) * flare_w
    else:
        # Rolled lip only, plus a separate pontoon on the rear and a pod on the front.
        hw += 0.035 * flare_w
        dzf = abs(z - spec["axle_f"])
        if dzf < 0.58 and z > spec["cab_front"] - 0.45:
            hw += 0.06 * (0.5 * (1.0 + math.cos(math.pi * dzf / 0.58)))
    return hw


def fender_top(spec: dict, z: float) -> float:
    belt = float(spec["belt"])
    if z <= spec["cab_front"]:
        return belt
    z1 = spec["nose"] - 0.05
    t = smoothstep(spec["cab_front"], z1, z)
    nose_y = float(spec["clearance"]) + (0.62 if spec["family"] == "modern" else 0.58)
    return lerp(belt, nose_y, t)


def side_column(spec: dict, z: float) -> list[Vector]:
    """Outer skin from the opening edge to the belt. The lip is one proud loop, then the panel climbs."""
    y0, w = arch_weight(spec, z)
    hx = half_width(spec, z, w)
    y1 = fender_top(spec, z)
    if y1 < y0 + 0.08:
        y1 = y0 + 0.08
    flare = (float(spec["flare"]) if spec["family"] == "modern" else 0.028) * w
    # Square-body character line is a real crease, not a hint.
    proud = 0.01 if spec["family"] == "modern" else 0.018
    # Ahead of the cab the skin is a smooth taper. A lip here pinches the front fender.
    if z > spec["cab_front"]:
        # Soft shoulder into the hood, not a hard crease.
        flare *= 0.25
        proud = 0.0
    char = clamp((float(spec["belt"]) - 0.16 - y0) / max(0.05, y1 - y0), 0.35, 0.82)
    # The rolled lip is spread over more of the panel so the edge stays a curve, not a crinkle.
    steps = [
        (0.00, hx - 0.14, 0.0),
        (0.05, hx - 0.03, 0.0),
        (0.10, hx + flare * 0.12, 0.0),
        (0.12, hx + flare * 0.28, 0.0),
        (0.20, hx + flare * 0.08, 0.0),
        (max(0.28, char - 0.06), hx, 0.0),
        (max(0.34, char - 0.02), hx + proud * 0.35, 0.0),
        (max(0.40, char), hx + proud, 1.0),
        (max(0.48, char + 0.05), hx + proud * 0.3, 0.0),
        (0.74, hx - 0.004, 0.0),
        (1.00, hx - 0.008, 0.0),
    ]
    points = []
    last_y = -1e9
    crease_at = []
    for index, (frac, x, crease) in enumerate(steps):
        y = y0 + (y1 - y0) * frac
        y = max(y, last_y + 0.006)
        last_y = y
        points.append(V(x, y, z))
        if crease:
            crease_at.append(index)
    # A short inward shelf under the hood, so the shut line is a 5 mm lap instead of a hole.
    x_top = points[-1].x
    y_top = points[-1].y
    if z > spec["cab_front"] - 0.04:
        # Stop the fender 5 mm short of the hood edge. The opening is a real gap.
        inner = max(0.16, half_width(spec, z, 0.0) - 0.009)
        points.append(V(x_top - 0.016, y_top - 0.008, z))
        points.append(V(inner, y_top - 0.004, z))
    elif z < spec["cab_rear"] + 0.06 and spec.get("bed") == "styleside":
        # Capped rail, about 9 cm wide, so the bed side is a wall and not a sheet edge.
        points.append(V(x_top - 0.02, y_top - 0.004, z))
        points.append(V(max(0.2, x_top - 0.09), y_top - 0.012, z))
    else:
        points.append(V(x_top - 0.002, y_top - 0.001, z))
        points.append(V(x_top - 0.004, y_top - 0.002, z))
    return points


def door_channel(rows: list[list[Vector]], zs: list[float], spec: dict) -> None:
    """Push a shut-line channel into the skin. Three tight columns, the middle one inset."""
    y_lo = float(spec["clearance"]) + 0.07
    y_hi = float(spec["belt"]) - 0.015
    for seam in spec["door_seams"]:
        for i, z in enumerate(zs):
            if abs(z - seam) > 0.009:
                continue
            depth = 0.01 if abs(z - seam) < 0.004 else 0.004
            for point in rows[i]:
                if y_lo < point.y < y_hi:
                    point.x -= depth


def sample_zs(spec: dict, z0: float, z1: float, step: float) -> list[float]:
    zs = []
    z = z0
    while z < z1 - step * 0.4:
        zs.append(z)
        z += step
    zs.append(z1)
    return zs


def insert_seams(zs: list[float], seams: list[float]) -> list[float]:
    out = list(zs)
    for seam in seams:
        out = [z for z in out if abs(z - seam) > 0.02]
        out.extend((seam - 0.008, seam, seam + 0.008))
    out.sort()
    return out
