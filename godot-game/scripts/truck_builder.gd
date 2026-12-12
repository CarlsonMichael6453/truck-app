class_name TruckBuilder
extends RefCounted

const PartFit := preload("res://scripts/part_fit.gd")

## Body plus bolt-on GLBs. Axes stay Y-up and +Z forward, wheel axle along +X.
## Models live in res://models so an iOS or Android export packs them.

static var _cache := {}


static func build(truck_id: String, loadout: Dictionary, with_damage := true, lod := 0) -> Node3D:
	var spec := Catalog.truck(truck_id)
	if spec.is_empty():
		spec = Catalog.TRUCKS[0]
	var tire := Catalog.part(str(loadout.get("tire", "ti-hwy")))
	var radius := float(tire.get("look", {}).get("radius", 0.38))
	var lift_part := Catalog.part(str(loadout.get("lift", "lf-0")))
	var lift := float(lift_part.get("look", {}).get("amount", 0.0))
	var body_lift := lift + maxf(0.0, radius - 0.38)
	var paint_info := Catalog.paint(str(loadout.get("paint", spec["paint"])))
	var color := Color.html(str(paint_info.get("hex", "#c4622d")))
	var wheel := Catalog.part(str(loadout.get("wheel", "wh-five")))
	var look: Dictionary = wheel.get("look", {})
	var rim_finish := Catalog.rim_finish(str(loadout.get("rimfinish", "polished")))
	if rim_finish.is_empty():
		rim_finish = Catalog.RIM_FINISHES[0]
	var slots := {
		"paint": MaterialsLib.paint(color, str(loadout.get("finish", "gloss"))),
		"rim": MaterialsLib.rim(Color.html(str(rim_finish.get("color", look.get("color", "#d5dde6")))), float(rim_finish.get("metal", 1.0)), float(rim_finish.get("rough", 0.16))),
		"lip": MaterialsLib.rim(Color.html(str(rim_finish.get("lip", "#f7fbff"))), 1.0, 0.06),
		"lug": MaterialsLib.rim(Color.html(str(rim_finish.get("lug", "#d5dde6"))), 0.9, 0.24),
		"cap": MaterialsLib.rim(Color.html(str(rim_finish.get("cap", "#f4f7fb"))), 0.85, 0.18),
		"accent": MaterialsLib.rim(Color.html(str(rim_finish.get("accent", "#1a1c20"))), 0.45, 0.42),
		"letter": MaterialsLib.rim(Color(0.93, 0.91, 0.86), 0.02, 0.48),
		"chrome": MaterialsLib.chrome(),
		"rubber": MaterialsLib.rubber(),
		"plastic": MaterialsLib.plastic(),
		"glass": MaterialsLib.glass(),
		"interior": MaterialsLib.interior(),
		"plate": MaterialsLib.plate(),
		"rotor": MaterialsLib.rotor(),
		"caliper": MaterialsLib.caliper(),
		"lamp": MaterialsLib.lamp(),
		"tail": MaterialsLib.tail(),
	}
	var root := SuspensionRig.new()
	root.name = "Truck"
	var body := Node3D.new()
	body.name = "Body"
	body.position.y = body_lift
	root.add_child(body)
	var body_glb := _spawn("res://models/trucks/%s.glb" % spec["id"])
	if body_glb:
		_assign(body_glb, slots, false)
		body.add_child(body_glb)
	var anchors := _anchors(spec)
	_mount(body, "BumperFront", anchors["bumper_front"], str(loadout.get("bumper", "")), slots, false, 0.0)
	_mount(body, "BumperRear", anchors["bumper_rear"], str(loadout.get("bumper", "")), slots, false, PI)
	_mount(body, "Lights", anchors["lightbar"], str(loadout.get("light", "")), slots, false, 0.0)
	_mount(body, "Exhaust", anchors["exhaust"], str(loadout.get("exhaust", "")), slots, false, 0.0)
	var spoiler := Catalog.part(str(loadout.get("spoiler", "sp-none")))
	if str(spoiler.get("look", {}).get("kind", "none")) != "none":
		_mount(body, "Spoiler", anchors["spoiler"], str(spoiler.get("id", "")), slots, false, 0.0)
	_wrap(body, spec, anchors, loadout)
	_decals(body, spec, anchors, loadout)
	var spins: Array[Node3D] = []
	var pivots: Array[Node3D] = []
	for pos in anchors["wheels"]:
		var wheel_pos: Vector3 = pos
		var pivot := Node3D.new()
		pivot.name = "Wheel"
		pivot.position = Vector3(wheel_pos.x, radius, wheel_pos.z)
		if wheel_pos.x < 0.0:
			pivot.rotation.y = PI
		var spin := Node3D.new()
		spin.name = "Spin"
		spin.set_meta("spin_sign", -1.0 if wheel_pos.x < 0.0 else 1.0)
		pivot.add_child(spin)
		var tire_node := _spawn("res://models/parts/%s.glb" % str(loadout.get("tire", "ti-hwy")))
		var rim_node := _spawn("res://models/parts/%s.glb" % str(loadout.get("wheel", "wh-five")))
		if tire_node:
			_assign(tire_node, slots, true)
			spin.add_child(tire_node)
		if rim_node:
			_assign(rim_node, slots, true)
			spin.add_child(rim_node)
		_brake(pivot, spin, radius, slots)
		root.add_child(pivot)
		pivots.append(pivot)
		spins.append(spin)
	root.set_meta("spins", spins)
	root.set_meta("tire_radius", radius)
	root.set_meta("wheel_count", pivots.size())
	var stats := TruckStats.evaluate(spec, loadout)
	PartFit.seat(root)
	if lod >= 1 and body_glb:
		_use_lod(body_glb, lod)
	root.setup(body, pivots, spins, stats)
	root.set_meta("stats", stats)
	root.set_meta("hollow_bed", _find_named(body, "bedfloor") != null)
	if body_glb:
		LiveryBake.bind(body_glb, spec, loadout)
	var damage := DamageBody.new()
	damage.name = "Damage"
	root.add_child(damage)
	damage.bind(root)
	if with_damage:
		damage.replay(Game.impacts_for(str(spec["id"])))
	return root


static func wheel_points(spec: Dictionary) -> Array[Vector3]:
	var front := float(spec["wheelbase"]) * 0.5
	var rear := -front
	var half := float(spec["track"]) * 0.5
	var tandem := float(spec.get("tandem", 0.0))
	var dual := float(spec.get("dual_gap", 0.0))
	var zs: Array[float] = [front]
	if tandem > 0.0:
		zs.append(rear + tandem * 0.5)
		zs.append(rear - tandem * 0.5)
	else:
		zs.append(rear)
	var points: Array[Vector3] = []
	for index in zs.size():
		var z := zs[index]
		if index > 0 and dual > 0.0:
			for side in [-1.0, 1.0]:
				for offset in [-dual * 0.5, dual * 0.5]:
					points.append(Vector3(side * half + side * offset, 0.38, z))
		else:
			for side in [-1.0, 1.0]:
				points.append(Vector3(side * half, 0.38, z))
	return points


static func _find_named(node: Node, needle: String) -> Node:
	if needle in node.name.to_lower():
		return node
	for child in node.get_children():
		var found := _find_named(child, needle)
		if found:
			return found
	return null


static func _mount(body: Node3D, node_name: String, pos: Vector3, part_id: String, slots: Dictionary, is_wheel: bool, yaw: float) -> void:
	if part_id == "" or not Catalog.mesh_part(part_id):
		return
	var glb := _spawn("res://models/parts/%s.glb" % part_id)
	if glb == null:
		return
	_assign(glb, slots, is_wheel)
	var mount := Node3D.new()
	mount.name = node_name
	mount.position = pos
	mount.rotation.y = yaw
	mount.set_meta("part_id", part_id)
	mount.add_child(glb)
	body.add_child(mount)


static func _anchors(spec: Dictionary) -> Dictionary:
	var front := float(spec["wheelbase"]) * 0.5
	var rear := -front
	var half := float(spec["track"]) * 0.5
	var front_z := front + float(spec["front_over"])
	var rear_z := rear - float(spec["rear_over"])
	return {
		"wheels": wheel_points(spec),
		"bumper_front": Vector3(0, float(spec["clearance"]) + 0.18, front_z - 0.02),
		"bumper_rear": Vector3(0, float(spec["clearance"]) + 0.2, rear_z + 0.04),
		"lightbar": Vector3(0, float(spec["roof"]) + 0.04, float(spec["cab_front"]) - 0.05),
		"exhaust": Vector3(float(spec["width"]) * 0.28, float(spec["clearance"]) + 0.08, rear_z + 0.12),
		"spoiler": Vector3(0, float(spec["belt"]) * 0.55 + 0.28, rear_z + 0.22),
	}


static func _wrap(body: Node3D, spec: Dictionary, anchors: Dictionary, loadout: Dictionary) -> void:
	var wrap := Catalog.part(str(loadout.get("wrap", "wr-clean")))
	var look: Dictionary = wrap.get("look", {})
	var kind := str(look.get("kind", "clean"))
	if kind == "clean" or kind == "":
		return
	var accent := Color.html(str(look.get("accent", "#ff8a3d")))
	var lightbar: Vector3 = anchors["lightbar"]
	var spoiler_at: Vector3 = anchors["spoiler"]
	var y := lightbar.y - 0.7
	var z := (lightbar.z + spoiler_at.z) * 0.5
	var side_x := float(spec["width"]) * 0.49
	var mat := StandardMaterial3D.new()
	mat.albedo_color = accent
	mat.roughness = 0.38
	mat.metallic = 0.22
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	if kind == "circuit":
		mat.emission_enabled = true
		mat.emission = accent
		mat.emission_energy_multiplier = 1.8
	for side in [-1.0, 1.0]:
		if kind == "stripe" or kind == "circuit":
			_decal(body, Vector3(0.012, 0.045, 1.35), Vector3(side * side_x, y, z), Vector3.ZERO, mat)
		elif kind == "geo":
			for index in 3:
				_decal(body, Vector3(0.012, 0.16, 0.07), Vector3(side * side_x, y, z - 0.45 + float(index) * 0.38), Vector3(0, 0, side * 0.45), mat)
		elif kind == "sunset":
			var fade := mat.duplicate() as StandardMaterial3D
			fade.albedo_color = accent
			fade.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			fade.albedo_color.a = 0.85
			_decal(body, Vector3(0.012, 0.42, 1.3), Vector3(side * (side_x + 0.01), y, z), Vector3.ZERO, fade)


static func _decals(body: Node3D, spec: Dictionary, anchors: Dictionary, loadout: Dictionary) -> void:
	var decal := Catalog.part(str(loadout.get("decal", "dc-none")))
	var look: Dictionary = decal.get("look", {})
	var kind := str(look.get("kind", "none"))
	if kind == "none" or kind == "":
		return
	var accent := Color.html(str(look.get("accent", "#f2c56e")))
	var mat := StandardMaterial3D.new()
	mat.albedo_color = accent
	mat.roughness = 0.42
	mat.metallic = 0.15
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	var hood_z := float(spec["cab_front"]) + float(spec["front_over"]) * 0.35
	var belt := float(spec["belt"])
	var side_x := float(spec["width"]) * 0.49
	if kind == "spear":
		_decal(body, Vector3(0.08, 0.012, 0.9), Vector3(0, belt + 0.02, hood_z), Vector3.ZERO, mat)
	elif kind == "number":
		for side in [-1.0, 1.0]:
			var mark := Label3D.new()
			mark.text = "04"
			mark.font = load("res://fonts/Oswald.ttf")
			mark.font_size = 96
			mark.pixel_size = 0.0022
			mark.modulate = accent
			mark.position = Vector3(side * (side_x + 0.01), belt + 0.08, float(spec["cab_front"]) * 0.15)
			mark.rotation.y = PI * 0.5 if side > 0.0 else -PI * 0.5
			mark.outline_size = 0
			mark.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			body.add_child(mark)
	elif kind == "slash":
		for side in [-1.0, 1.0]:
			_decal(body, Vector3(0.012, 0.34, 0.08), Vector3(side * side_x, belt + 0.02, 0.1), Vector3(0, 0, side * 0.7), mat)
	elif kind == "banner":
		var spoiler_at: Vector3 = anchors["spoiler"]
		_decal(body, Vector3(float(spec["width"]) * 0.7, 0.06, 0.02), Vector3(0, belt * 0.72, spoiler_at.z - 0.15), Vector3.ZERO, mat)


static func _decal(parent: Node3D, size: Vector3, pos: Vector3, rot: Vector3, mat: Material) -> void:
	var node := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	node.mesh = mesh
	node.position = pos
	node.rotation = rot
	node.material_override = mat
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(node)


static func _spawn(path: String) -> Node3D:
	if not _cache.has(path):
		_cache[path] = load(path)
	var packed = _cache[path]
	if packed == null or not (packed is PackedScene):
		push_error("Missing model %s" % path)
		return null
	return (packed as PackedScene).instantiate() as Node3D


static func _brake(pivot: Node3D, spin: Node3D, radius: float, slots: Dictionary) -> void:
	var disc := CylinderMesh.new()
	disc.top_radius = radius * 0.68
	disc.bottom_radius = radius * 0.68
	disc.height = 0.018
	disc.radial_segments = 24
	var rotor := MeshInstance3D.new()
	rotor.name = "Rotor"
	rotor.mesh = disc
	rotor.rotation.z = PI * 0.5
	rotor.position.x = 0.02 if pivot.position.x > 0.0 else -0.02
	rotor.material_override = slots["rotor"]
	rotor.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	spin.add_child(rotor)
	var block := BoxMesh.new()
	block.size = Vector3(0.04, 0.07, radius * 0.28)
	var caliper := MeshInstance3D.new()
	caliper.name = "Caliper"
	caliper.mesh = block
	caliper.position = Vector3(0.035 if pivot.position.x > 0.0 else -0.035, radius * 0.22, 0.0)
	caliper.material_override = slots["caliper"]
	caliper.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pivot.add_child(caliper)


static func _use_lod(root: Node, level: int) -> void:
	# Swap in the coarse shell when it still covers the body. Thin parts
	# (mirrors, handles, drip rails) collapse under decimate and used to
	# fail a 2 cm cover test, so the hero LODs stayed hidden.
	var meshes: Array[MeshInstance3D] = []
	_collect(root, meshes)
	var token := "lod%d" % level
	var full := AABB()
	var coarse := AABB()
	var have_full := false
	var have_coarse := false
	var coarse_tris := 0
	for mesh_node in meshes:
		if mesh_node.mesh == null:
			continue
		var node_name := mesh_node.name.to_lower()
		var world := _in_root(mesh_node, root) * mesh_node.get_aabb()
		if token in node_name:
			var count := _mesh_tris(mesh_node)
			if count <= 0:
				continue
			coarse_tris += count
			coarse = world if not have_coarse else coarse.merge(world)
			have_coarse = true
		elif not ("lod" in node_name) and _lod_shell(node_name):
			full = world if not have_full else full.merge(world)
			have_full = true
	if not have_coarse or not have_full or coarse_tris < 200:
		return
	for axis in 3:
		var full_size := full.size[axis]
		var coarse_size := coarse.size[axis]
		if full_size > 0.2 and coarse_size < full_size * 0.72:
			return
		if full.position[axis] < coarse.position[axis] - 0.08:
			return
		var full_end := full.position[axis] + full.size[axis]
		var coarse_end := coarse.position[axis] + coarse.size[axis]
		if full_end > coarse_end + 0.08:
			return
	for mesh_node in meshes:
		var node_name := mesh_node.name.to_lower()
		if "lod" in node_name:
			mesh_node.visible = token in node_name
		elif _lod_shell(node_name):
			mesh_node.visible = false


static func _lod_shell(node_name: String) -> bool:
	for skip in ["mirror", "handle", "wiper", "drip", "antenna", "badge", "snorkel", "latch"]:
		if skip in node_name:
			return false
	return true


static func _in_root(node: Node3D, root: Node) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var cursor: Node = node
	while cursor != null:
		if cursor is Node3D:
			xf = (cursor as Node3D).transform * xf
		if cursor == root:
			break
		cursor = cursor.get_parent()
	return xf


static func _mesh_tris(mesh_node: MeshInstance3D) -> int:
	if mesh_node.mesh == null:
		return 0
	var total := 0
	for surface in mesh_node.mesh.get_surface_count():
		var arrays := mesh_node.mesh.surface_get_arrays(surface)
		var indices = arrays[Mesh.ARRAY_INDEX]
		if indices is PackedInt32Array and (indices as PackedInt32Array).size() > 0:
			total += (indices as PackedInt32Array).size() / 3
		else:
			var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			total += verts.size() / 3
	return total


static func _assign(root: Node, slots: Dictionary, is_wheel: bool) -> void:
	var meshes: Array[MeshInstance3D] = []
	_collect(root, meshes)
	for mesh_node in meshes:
		var node_name := mesh_node.name.to_lower()
		var coarse := "lod" in node_name
		if coarse:
			mesh_node.visible = false
		if mesh_node.mesh == null:
			continue
		for surface in mesh_node.mesh.get_surface_count():
			var source := mesh_node.mesh.surface_get_material(surface)
			var label := node_name + " " + _material_name(source)
			var role := _role(label)
			if is_wheel:
				if "whitewall" in label or "letter" in label:
					role = "letter"
				elif "lip" in label:
					role = "lip"
				elif "lug" in label:
					role = "lug"
				elif "cap" in label:
					role = "cap"
				elif "accent" in label:
					role = "accent"
			var chosen: Material = slots["plastic"]
			match role:
				"glass":
					chosen = slots["glass"]
					mesh_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				"caliper":
					chosen = slots["caliper"]
				"rotor":
					chosen = slots["rotor"]
				"interior":
					chosen = slots["interior"]
				"rubber":
					chosen = _rubber_with_normal(slots["rubber"], source)
				"tail":
					chosen = slots["tail"]
				"light":
					chosen = slots["lamp"]
				"plate":
					chosen = slots["plate"]
				"chrome":
					chosen = slots["rim"] if is_wheel else slots["chrome"]
				"lip":
					chosen = slots["lip"]
				"lug":
					chosen = slots["lug"]
				"cap":
					chosen = slots["cap"]
				"accent":
					chosen = slots["accent"]
				"letter":
					chosen = slots["letter"]
				"paint":
					chosen = slots["paint"]
				_:
					chosen = slots["rim"] if is_wheel else slots["plastic"]
			mesh_node.set_surface_override_material(surface, chosen)


static func _rubber_with_normal(base: Material, source: Material) -> Material:
	if source is StandardMaterial3D and (source as StandardMaterial3D).normal_texture != null:
		var copy := (base as StandardMaterial3D).duplicate() as StandardMaterial3D
		copy.normal_enabled = true
		copy.normal_texture = (source as StandardMaterial3D).normal_texture
		copy.normal_scale = 0.85
		return copy
	return base


static func _collect(node: Node, into: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		into.append(node)
	for child in node.get_children():
		_collect(child, into)


static func _material_name(mat: Material) -> String:
	if mat == null:
		return ""
	if mat.resource_name != "":
		return mat.resource_name.to_lower()
	return str(mat.resource_path).get_file().to_lower()


static func _role(label: String) -> String:
	# "tailgate" contains "tail", so a substring test painted the whole gate
	# with the brake-light material. Headlamp lenses are authored with the
	# glass material; they should glow, not pick up the dark windshield shader.
	if "tailgate" in label:
		return "paint"
	if ("headlamp" in label or "headlight" in label) and ("lens" in label or "bulb" in label):
		return "light"
	# Mesh-cleanup audit guards (2026-12-11): the Taillamp bezels are Chrome
	# (only the separate TaillampLens surfaces carry the Tail material);
	# MirrorGlass carries the Chrome slot; Underbody and PlateRecess carry
	# the Plastic slot. Without these the cascade below misfires on "tail",
	# "glass", "body", and "plate" inside their names.
	if "taillamp" in label and not "lens" in label:
		return "chrome"
	if "mirrorglass" in label:
		return "chrome"
	if "underbody" in label:
		return "plastic"
	if "platerecess" in label:
		return "plastic"
	if "glass" in label:
		return "glass"
	if "caliper" in label:
		return "caliper"
	if "rotor" in label:
		return "rotor"
	if "interior" in label:
		return "interior"
	if "rubber" in label:
		return "rubber"
	if "tail" in label:
		return "tail"
	if "light" in label:
		return "light"
	if "plate" in label:
		return "plate"
	if "chrome" in label:
		return "chrome"
	if "paint" in label or "body" in label or "trim" in label:
		return "paint"
	if "plastic" in label:
		return "plastic"
	return "other"
