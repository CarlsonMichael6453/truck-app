"""Swappable tires and rims for the Godot garage.

Axle is +X, the tire circle is in YZ, and the mesh is centered on the hub so
the existing spin and suspension mounts keep working. Names stay fictional.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from lib_geom import export_glb, finish, link, make_mat, new_mesh, reset_scene  # noqa: E402

REPO = ROOT.parents[2]
OUT = REPO / "godot-game" / "models" / "parts"


def _rubber():
    return make_mat("Rubber", (0.02, 0.02, 0.022), 0.0, 0.9)


def _chrome():
    return make_mat("Chrome", (0.78, 0.82, 0.86), 1.0, 0.12)


def _plastic():
    return make_mat("Plastic", (0.08, 0.08, 0.09), 0.15, 0.45)


def _letter():
    return make_mat("Whitewall", (0.9, 0.88, 0.82), 0.0, 0.55)


def _profile(width: float, radius: float, kind: str = "street") -> list[tuple[float, float]]:
    """Open cross-section in (axial x, radial r). Sidewall bulges, bead is a clean seat, no inner spike."""
    bead = radius * 0.52
    half = width * 0.5
    return [
        (-0.004, bead),
        (-0.02, bead + 0.012),
        (-half * 0.45, radius * 0.60),
        (-half * 1.42, radius * 0.76),
        (-half * 1.18, radius * 0.90),
        (-half * 0.55, radius * 0.98),
        (-half * 0.22, radius * 0.992),
        (0.0, radius),
        (half * 0.22, radius * 0.992),
        (half * 0.55, radius * 0.98),
        (half * 1.18, radius * 0.90),
        (half * 1.42, radius * 0.76),
        (half * 0.45, radius * 0.60),
        (0.02, bead + 0.012),
        (0.004, bead),
    ]


def _tread(kind: str, seg: int, segments: int, x: float, width: float) -> float:
    """Block height aligned to the segment count so each lug is a flat ring of quads, not a torn fringe."""
    nx = abs(x) / max(width * 0.5, 1e-4)
    if kind in ("street", "slick", "seventy"):
        # Circumferential ribs. Seventy-series ribs are deep enough to read as tread.
        if kind == "slick":
            return 0.0
        # Blocks around the tire, not only rings. A face-on close-up sees the notches.
        block = (seg // 5) % 2 == 0
        # Cut the shoulder too, so a face-on close-up shows the notches on the outer edge.
        return 0.0 if block else -0.028
    blocks = 16 if kind == "at" else 12 if kind == "mud" else 10
    seg_per = max(1, segments // blocks)
    local = seg % seg_per
    groove = local == 0 or local == seg_per - 1
    stagger = 1 if (seg // seg_per) % 2 == 0 else 0
    if kind == "mud":
        if nx < 0.18:
            return 0.008 if not groove else 0.003
        if stagger == (1 if nx > 0.55 else 0) and not groove:
            return 0.03
        return 0.006
    if kind == "paddle":
        return 0.006 if groove or nx < 0.25 else 0.034
    # All-terrain: staggered blocks, grooves on the segment boundary.
    if groove or (stagger == 0 and nx > 0.72):
        return 0.004
    return 0.024 if groove else 0.022


def build_tire(kind: str, radius: float, width: float, mat) -> bpy.types.Object | None:
    profile = _profile(width, radius, kind)
    segments = 80 if kind in ("street", "slick") else 64
    n = len(profile)
    verts: list[Vector] = []
    for i in range(segments):
        ang = math.tau * i / segments
        for x, rad in profile:
            lift = _tread(kind, i, segments, x, width) if rad > radius * 0.96 else 0.0
            rr = rad + lift
            verts.append(Vector((x, math.cos(ang) * rr, math.sin(ang) * rr)))
    faces = []
    for i in range(segments):
        i2 = (i + 1) % segments
        for k in range(n - 1):
            a = i * n + k
            b = i * n + k + 1
            c = i2 * n + k + 1
            d = i2 * n + k
            faces.append((a, d, c, b))
    obj = new_mesh("Rubber", verts, faces, mat)
    if obj is not None:
        _sharpen_tread(obj)
    return finish(obj, (0.0, 1.0, 0.0), bevel_width=0.0)


def _sharpen_tread(obj) -> None:
    """Keep lug edges crisp so the contact patch reads as blocks, not a frayed fringe."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for edge in bm.edges:
        v0, v1 = edge.verts
        r0 = math.hypot(v0.co.y, v0.co.z)
        r1 = math.hypot(v1.co.y, v1.co.z)
        if abs(r0 - r1) > 0.006:
            edge.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _disc(name, mat, x, radius, segments=24):
    """Double-sided center cap so the hub cannot show the red caliper."""
    verts = [Vector((x, 0.0, 0.0))]
    for i in range(segments):
        ang = math.tau * i / segments
        verts.append(Vector((x, math.cos(ang) * radius, math.sin(ang) * radius)))
    faces = []
    for i in range(segments):
        nxt = 1 + ((i + 1) % segments)
        cur = 1 + i
        faces.append((0, cur, nxt))
    return new_mesh(name, verts, faces, mat)


def _annulus(name, mat, x0, x1, r0, r1, segments=40):
    verts = []
    for i in range(segments):
        ang = math.tau * i / segments
        c, s = math.cos(ang), math.sin(ang)
        verts.append(Vector((x0, c * r0, s * r0)))
        verts.append(Vector((x0, c * r1, s * r1)))
        verts.append(Vector((x1, c * r1, s * r1)))
        verts.append(Vector((x1, c * r0, s * r0)))
    faces = []
    stride = 4
    for i in range(segments):
        i2 = (i + 1) % segments
        b = i * stride
        n = i2 * stride
        faces.append((b, b + 1, n + 1, n))
        faces.append((b + 1, b + 2, n + 2, n + 1))
        faces.append((b + 2, b + 3, n + 3, n + 2))
        faces.append((b + 3, b, n, n + 3))
    return new_mesh(name, verts, faces, mat)


def _lug_ring(mat, x, count, ring_r, mesh_name="Lug"):
    parts = []
    for i in range(count):
        ang = math.tau * i / count
        y = math.cos(ang) * ring_r
        z = math.sin(ang) * ring_r
        nut = _annulus(mesh_name, mat, x, x + 0.012, 0.0, 0.011, 8)
        if nut:
            for v in nut.data.vertices:
                v.co.y += y
                v.co.z += z
            parts.append(nut)
    return parts


def _spoke_face(kind: str, mat, x_hub, x_lip, r_hub, r_lip):
    """A concave disc with openings between spokes."""
    styles = {
        "steel": (8, 0.22, False),
        "five": (5, 0.16, False),
        "six": (6, 0.14, False),
        "deep": (5, 0.2, True),
        "bead": (8, 0.12, False),
        "mesh": (16, 0.045, False),
        "turbine": (10, 0.07, False),
        "aero": (12, 0.04, False),
        "blade": (9, 0.09, False),
        "split": (5, 0.18, True),
        "mono": (5, 0.28, False),
        "lattice": (20, 0.03, False),
        "bolts": (5, 0.12, False),
        "disc": (8, 0.35, False),
        "step": (5, 0.16, True),
        "two": (10, 0.08, False),
        "three": (12, 0.06, True),
        "concave": (5, 0.18, True),
        "flake": (5, 0.1, False),
        "dial": (12, 0.08, False),
        "ring": (8, 0.1, False),
        "knurl": (5, 0.26, False),
        "carbon": (10, 0.05, False),
    }
    spokes, width, deep = styles[kind]
    segments = spokes * 6
    verts = []
    for i in range(segments):
        ang = math.tau * i / segments + (0.35 if kind == "turbine" else 0.0)
        local = (i % 6) / 5.0
        spoke_ang = (i // 6) + local
        twist = 0.18 if kind in ("turbine", "blade") else 0.0
        ang += twist * (1.0 - local)
        c, s = math.cos(ang), math.sin(ang)
        dish = 0.02 if deep else 0.008
        xh = x_hub - dish
        xl = x_lip
        verts.append(Vector((xh, c * r_hub, s * r_hub)))
        verts.append(Vector((xl, c * r_lip, s * r_lip)))
    faces = []
    # Only keep faces that sit on a spoke, leaving holes between them.
    for i in range(segments):
        slot = i % 6
        if kind == "steel":
            keep = slot in (0, 1)
        elif kind in ("mesh", "aero", "lattice"):
            keep = slot in (0, 1)
        elif kind == "mono" or kind == "knurl":
            keep = slot != 3
        elif kind == "disc":
            keep = slot != 4
        elif kind == "flake":
            keep = slot in (0, 1, 2, 4)
        else:
            keep = slot <= 2
        if not keep:
            continue
        i2 = (i + 1) % segments
        a = i * 2
        b = i * 2 + 1
        c = i2 * 2 + 1
        d = i2 * 2
        faces.append((a, b, c, d))
    if not faces:
        return None
    return new_mesh("Chrome", verts, faces, mat)


def build_rim(kind: str, chrome, plastic) -> list:
    made = []
    face_mat = plastic if kind in ("carbon", "knurl") else chrome
    barrel = _annulus("Chrome", face_mat, -0.07, 0.05, 0.16, 0.2, 48)
    lip_r = 0.236 if kind in ("deep", "step", "concave") else 0.214
    lip = _annulus("Lip", chrome, 0.045, 0.075 if kind == "step" else 0.068, 0.19, lip_r, 48)
    made.extend([barrel, lip])
    if kind == "step":
        step = _annulus("Lip", chrome, 0.03, 0.048, 0.2, 0.222, 40)
        made.append(step)
    face = _spoke_face(kind, face_mat, 0.0 if kind in ("concave", "deep", "step") else 0.02, 0.055, 0.055, 0.19)
    if face and kind in ("carbon", "knurl"):
        face.name = "Accent"
        face.data.name = "Accent"
    made.append(face)
    cap_mat = make_mat("Cap", (0.62, 0.64, 0.68), 0.2, 0.42)
    cap = _disc("Cap", cap_mat, 0.066, 0.092, 28)
    made.append(cap)
    lugs = 6 if kind in ("steel", "bead", "six", "dial", "ring") else 5
    made.extend(_lug_ring(chrome, 0.045, lugs, 0.072, "Lug"))
    if kind in ("bead", "ring"):
        ring = _annulus("Accent", plastic, 0.055, 0.08, 0.198, 0.234, 36)
        made.append(ring)
        made.extend(_lug_ring(plastic, 0.068, 12, 0.216, "Lug"))
    if kind == "steel":
        stem = _annulus("Plastic", plastic, 0.03, 0.062, 0.0, 0.005, 6)
        if stem:
            for vert in stem.data.vertices:
                vert.co.y += 0.155
            made.append(stem)
    return [obj for obj in made if obj is not None]


TIRES = {
    "ti-hwy": ("street", 0.38, 0.22),
    "ti-75": ("seventy", 0.37, 0.235),
    "ti-at": ("at", 0.40, 0.24),
    "ti-mud": ("mud", 0.43, 0.26),
    "ti-paddle": ("paddle", 0.45, 0.27),
    "ti-stretch": ("street", 0.355, 0.3),
    "ti-letter": ("at", 0.4, 0.25),
    "ti-whitewall": ("street", 0.39, 0.23),
}

RIM_KIND = {
    "wh-steel": "steel",
    "wh-five": "five",
    "wh-deep": "deep",
    "wh-bead": "bead",
    "wh-mesh": "mesh",
    "wh-turbine": "turbine",
    "wh-aero": "aero",
    "wh-blade": "blade",
    "wh-split": "split",
    "wh-mono": "mono",
    "wh-lattice": "lattice",
    "wh-bolts": "bolts",
    "wh-disc": "disc",
    "wh-step": "step",
    "wh-two": "two",
    "wh-three": "three",
    "wh-concave": "concave",
    "wh-flake": "flake",
    "wh-dial": "dial",
    "wh-ring": "ring",
    "wh-knurl": "knurl",
    "wh-carbon": "carbon",
}
RIMS = list(RIM_KIND)


def _join(name, objects, mat):
    objects = [obj for obj in objects if obj is not None]
    if not objects:
        return None
    if len(objects) == 1:
        objects[0].name = name
        return objects[0]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    with bpy.context.temp_override(active_object=objects[0], selected_objects=objects, selected_editable_objects=objects, object=objects[0]):
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


def export_one(part_id: str) -> None:
    reset_scene()
    if part_id in TIRES:
        kind, radius, width = TIRES[part_id]
        rubber = _rubber()
        obj = build_tire(kind, radius, width, rubber)
        objects = [obj]
        if part_id == "ti-whitewall":
            band = _annulus("Whitewall", _letter(), width * 0.22, width * 0.36, radius * 0.58, radius * 0.78, 64)
            objects.append(band)
        elif part_id == "ti-letter":
            band = _annulus("Letter", _letter(), width * 0.28, width * 0.34, radius * 0.64, radius * 0.74, 64)
            objects.append(band)
    else:
        chrome = _chrome()
        plastic = _plastic()
        objects = build_rim(RIM_KIND[part_id], chrome, plastic)
    path = OUT / f"{part_id}.glb"
    export_glb([o for o in objects if o], path)
    print("exported", path.name)


def export_all() -> None:
    for part_id in list(TIRES) + RIMS:
        export_one(part_id)


def render_sheet(path: Path) -> None:
    """One studio frame of the four tires and four hero rims."""
    reset_scene()
    rubber = _rubber()
    chrome = _chrome()
    plastic = _plastic()
    x = 0.0
    for kind, radius, width in (TIRES[k] for k in ("ti-hwy", "ti-at", "ti-mud", "ti-paddle")):
        obj = build_tire(kind, radius, width, rubber)
        if obj:
            obj.location = Vector((0.0, radius, x))
        x += 1.15
    x = 0.0
    for rim in ("wh-steel", "wh-five", "wh-deep", "wh-bead"):
        pieces = build_rim(RIM_KIND[rim], chrome, plastic)
        joined = _join(rim, pieces, chrome)
        if joined:
            joined.location = Vector((0.0, 0.22, x))
            joined.location.y = 0.22
            # shift the row back
            for v in joined.data.vertices:
                v.co.z -= 1.3
            joined.location = Vector((0.0, 0.22, x))
        x += 0.7
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 800
    if hasattr(scene, "eevee"):
        scene.eevee.taa_render_samples = 16
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.72, 0.74, 0.78, 1)
    bg.inputs[1].default_value = 0.9
    light = bpy.data.lights.new("Key", "AREA")
    light.energy = 2500
    light.size = 4
    obj = bpy.data.objects.new("Key", light)
    link(obj)
    obj.location = (2.5, 3.2, 2.0)
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 5.2
    cam = bpy.data.objects.new("Cam", cam_data)
    link(cam)
    cam.location = (6.0, 1.6, 1.2)
    direction = Vector((0.2, 0.7, 1.0)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print("rendered", path)


if __name__ == "__main__":
    export_all()
