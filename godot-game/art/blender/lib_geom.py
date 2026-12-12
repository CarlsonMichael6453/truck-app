"""Shared mesh helpers for the Godot truck fleet.

Coordinates match the rest of the game: X right, Y up, Z toward the nose.
glTF is exported with export_yup off so Godot keeps that axis, the same
convention as tools/build_trucks.py.
"""

from __future__ import annotations

import math

import bpy
import bmesh
from mathutils import Vector


def clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if abs(edge1 - edge0) < 1e-8:
        return 1.0 if x >= edge1 else 0.0
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def link(obj: bpy.types.Object) -> bpy.types.Object:
    bpy.context.scene.collection.objects.link(obj)
    return obj


def make_mat(name: str, color: tuple[float, float, float], metallic: float = 0.0, rough: float = 0.45, emit: float = 0.0, alpha: float = 1.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1.0:
        mat.blend_method = "BLEND"
        mat.use_backface_culling = True
    return mat


def palette() -> dict[str, bpy.types.Material]:
    # Names are what TruckBuilder._role matches after import.
    return {
        "paint": make_mat("Paint", (0.55, 0.28, 0.12), 0.12, 0.22),
        "chrome": make_mat("Chrome", (0.78, 0.82, 0.86), 1.0, 0.08),
        "glass": make_mat("Glass", (0.08, 0.12, 0.16), 0.0, 0.04, alpha=0.45),
        "plastic": make_mat("Plastic", (0.09, 0.095, 0.1), 0.04, 0.72),
        "rubber": make_mat("Rubber", (0.02, 0.02, 0.022), 0.0, 0.9),
        "light": make_mat("Light", (1.0, 0.92, 0.75), 0.0, 0.18, emit=6.0),
        "tail": make_mat("Tail", (0.75, 0.02, 0.015), 0.0, 0.28, emit=3.0),
        "interior": make_mat("Interior", (0.12, 0.07, 0.045), 0.02, 0.8),
        "plate": make_mat("Plate", (0.86, 0.8, 0.58), 0.0, 0.42),
        "liner": make_mat("Plastic", (0.11, 0.12, 0.1), 0.02, 0.88),
    }


def new_mesh(name: str, verts: list, faces: list, mat: bpy.types.Material) -> bpy.types.Object | None:
    if len(faces) == 0:
        return None
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.validate(verbose=False)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    link(obj)
    mesh.materials.append(mat)
    return obj


def orient(obj: bpy.types.Object, outward: tuple[float, float, float]) -> None:
    mesh = obj.data
    mesh.update()
    acc = Vector((0.0, 0.0, 0.0))
    for poly in mesh.polygons:
        acc += poly.normal
    if acc.dot(Vector(outward)) >= 0.0:
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def mark_boundary_sharp(obj: bpy.types.Object) -> None:
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for edge in bm.edges:
        if edge.is_boundary:
            edge.smooth = False
    bm.to_mesh(mesh)
    bm.free()


def _apply_modifier(obj: bpy.types.Object, mod_name: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mod_name)


def subdivide(obj: bpy.types.Object, levels: int) -> None:
    if levels <= 0:
        return
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    mod.use_creases = True
    _apply_modifier(obj, mod.name)


def solidify(obj: bpy.types.Object | None, thickness: float, offset: float = -1.0) -> None:
    """Give a sheet a real thickness. Offset -1 grows inward, opposite the face normal."""
    if obj is None or thickness <= 0.0 or obj.type != "MESH":
        return
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = offset
    mod.use_even_offset = True
    mod.use_rim = True
    _apply_modifier(obj, mod.name)


def bevel(obj: bpy.types.Object, width: float, segments: int = 2) -> None:
    if width <= 0.0:
        return
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(38.0)
    mod.affect = "EDGES"
    _apply_modifier(obj, mod.name)


def weighted_normals(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.shade_smooth()
    mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    mod.weight = 55
    mod.mode = "FACE_AREA_WITH_ANGLE"
    _apply_modifier(obj, mod.name)


def dent(obj: bpy.types.Object, center: Vector, radius: float, depth: float) -> list[int]:
    """Push a smooth divot in along an approximate inward direction. Returns moved indices."""
    mesh = obj.data
    moved: list[int] = []
    if radius <= 0.0 or abs(depth) < 1e-5:
        return moved
    # Inward is toward the truck center in X, and slightly down.
    inward = Vector((-1.0 if center.x >= 0.0 else 1.0, -0.25, 0.0))
    if inward.length < 1e-6:
        inward = Vector((0.0, -1.0, 0.0))
    inward.normalize()
    for index, vert in enumerate(mesh.vertices):
        dist = (vert.co - center).length
        if dist >= radius:
            continue
        t = 1.0 - dist / radius
        falloff = t * t * (3.0 - 2.0 * t)
        vert.co += inward * depth * falloff
        moved.append(index)
    mesh.update()
    return moved


def write_colors(obj: bpy.types.Object, scratches: dict[int, float] | None = None) -> None:
    """R = curvature AO, G = authored scuff, B = 0 so the paint shader knows it is authored."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    shades: list[float] = []
    for vert in bm.verts:
        cavity = 0.0
        count = 0
        normal = vert.normal
        for edge in vert.link_edges:
            other = edge.other_vert(vert)
            delta = other.co - vert.co
            if delta.length < 1e-8:
                continue
            delta.normalize()
            cavity += max(0.0, -delta.dot(normal))
            count += 1
        if count:
            cavity /= count
        down = max(0.0, -normal.y) * 0.28
        shade = 1.0 - min(0.62, cavity * 2.4 + down)
        shades.append(shade)
    bm.free()
    existing = mesh.color_attributes.get("Col")
    if existing is not None:
        mesh.color_attributes.remove(existing)
    attr = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    mesh.color_attributes.active_color = attr
    scuffs = scratches or {}
    for index, shade in enumerate(shades):
        scuff = scuffs.get(index, 0.0)
        attr.data[index].color = (shade, clamp(scuff, 0.0, 1.0), 0.0, 1.0)


def finish(
    obj: bpy.types.Object | None,
    outward: tuple[float, float, float],
    *,
    subsurf: int = 0,
    bevel_width: float = 0.0,
    dents: list[tuple[Vector, float, float]] | None = None,
    orient_mesh: bool = True,
) -> bpy.types.Object | None:
    if obj is None:
        return None
    if orient_mesh:
        orient(obj, outward)
    mark_boundary_sharp(obj)
    if subsurf > 0:
        subdivide(obj, subsurf)
    if bevel_width > 0.0:
        bevel(obj, bevel_width, 2)
    scuffs: dict[int, float] = {}
    for center, radius, depth in dents or []:
        for index in dent(obj, center, radius, depth):
            scuffs[index] = max(scuffs.get(index, 0.0), min(0.85, depth * 3.5))
    weighted_normals(obj)
    write_colors(obj, scuffs)
    return obj


def empty(name: str, location: tuple[float, float, float]) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.08
    obj.location = location
    return link(obj)


def tube(name: str, points: list[tuple[float, float, float]], radius: float, mat: bpy.types.Material, res: int = 5) -> bpy.types.Object | None:
    if len(points) < 2 or radius <= 0.0:
        return None
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = res
    curve.use_fill_caps = True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for index, point in enumerate(points):
        spline.points[index].co = (point[0], point[1], point[2], 1.0)
    obj = bpy.data.objects.new(name, curve)
    link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.convert(target="MESH")
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    obj.data.materials.append(mat)
    return obj


class Grid:
    """Quad grid. rows[v][u] = Vector. Optional wrapped U (closed cross-section)."""

    def __init__(self) -> None:
        self.rows: list[list[Vector]] = []

    def add(self, row: list[Vector]) -> None:
        self.rows.append(row)

    def emit(
        self,
        name: str,
        mat: bpy.types.Material,
        *,
        wrap_u: bool = False,
        skip=None,
    ) -> bpy.types.Object | None:
        if len(self.rows) < 2:
            return None
        nu = len(self.rows[0])
        nv = len(self.rows)
        verts: list[Vector] = []
        index: dict[tuple[int, int], int] = {}
        for j in range(nv):
            for i in range(nu):
                index[(i, j)] = len(verts)
                verts.append(self.rows[j][i])
        faces = []
        u_count = nu if wrap_u else nu - 1
        for j in range(nv - 1):
            for i in range(u_count):
                if skip and skip(i, j):
                    continue
                i2 = (i + 1) % nu
                faces.append((index[(i, j)], index[(i2, j)], index[(i2, j + 1)], index[(i, j + 1)]))
        return new_mesh(name, verts, faces, mat)


def tri_count(objects: list[bpy.types.Object]) -> int:
    total = 0
    for obj in objects:
        if obj is None or obj.type != "MESH":
            continue
        for poly in obj.data.polygons:
            total += max(0, len(poly.vertices) - 2)
    return total


def export_glb(objects: list[bpy.types.Object], path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")

    def select_tree(obj: bpy.types.Object) -> None:
        if obj is None or obj.name not in bpy.data.objects:
            return
        obj.select_set(True)
        for child in obj.children:
            select_tree(child)

    roots = [obj for obj in objects if obj is not None and obj.name in bpy.data.objects]
    for obj in roots:
        select_tree(obj)
    if not roots:
        raise RuntimeError("no objects to export")
    bpy.context.view_layer.objects.active = roots[0]
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_vertex_color="ACTIVE",
    )
