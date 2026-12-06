class_name DamageBody
extends Node

## Cosmetic crumple. Vertices around an impact move with a smooth falloff,
## never farther than a local edge length, so the panel dents instead of tearing.
## Only the cells near the hit are touched, and normals are rebuilt for those
## vertices. Bumpers and fenders take more of the hit than the cab.

const CELL := 0.22
const MAX_TRAVEL := 0.2

var hits := 0
var severity := 0.0

var _panels: Array[Dictionary] = []
var _glass: Array[MeshInstance3D] = []
var _lamps: Array[MeshInstance3D] = []


func bind(truck: Node) -> void:
	_panels.clear()
	_glass.clear()
	_lamps.clear()
	var meshes: Array[MeshInstance3D] = []
	_collect(truck, meshes)
	for mesh_node in meshes:
		if _skip(mesh_node):
			continue
		var label := mesh_node.name.to_lower()
		if "glass" in label or "windshield" in label:
			_glass.append(mesh_node)
			continue
		if "lens" in label or "headlamp" in label or "taillamp" in label:
			_lamps.append(mesh_node)
			if "lens" in label:
				continue
		if mesh_node.mesh == null or not (mesh_node.mesh is ArrayMesh):
			continue
		var source := (mesh_node.mesh as ArrayMesh).duplicate(true) as ArrayMesh
		mesh_node.mesh = source
		var surfaces: Array = []
		var maps: Array = []
		for surface in source.get_surface_count():
			var arrays := source.surface_get_arrays(surface)
			var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			if verts.is_empty():
				surfaces.append(arrays)
				maps.append({})
				continue
			if arrays[Mesh.ARRAY_COLOR] == null:
				var colors := PackedColorArray()
				colors.resize(verts.size())
				colors.fill(Color(1, 0, 0, 1))
				arrays[Mesh.ARRAY_COLOR] = colors
			surfaces.append(arrays)
			maps.append(_hash(verts))
		_panels.append({
			"node": mesh_node,
			"mesh": source,
			"scale": _scale(label),
			"surfaces": surfaces,
			"original": _clone_surfaces(surfaces),
			"hash": maps,
			"broken": false,
		})


func replay(impacts: Array) -> void:
	var truck := get_parent() as Node3D
	var xform := _world_of(truck) if truck else Transform3D.IDENTITY
	for item in impacts:
		if not (item is Dictionary):
			continue
		var point: Array = item.get("p", [])
		var dir: Array = item.get("d", [])
		if point.size() < 3 or dir.size() < 3:
			continue
		var local := Vector3(float(point[0]), float(point[1]), float(point[2]))
		var axis := Vector3(float(dir[0]), float(dir[1]), float(dir[2]))
		impact(xform * local, xform.basis * axis, float(item.get("s", 8.0)), false)


func impact(point: Vector3, direction: Vector3, speed: float, live := true) -> int:
	if speed < 2.0:
		return 0
	var dir := direction.normalized()
	if dir.length() < 0.2:
		dir = Vector3(0, 0, -1)
	var moved := 0
	var radius := clampf(0.34 + speed * 0.028, 0.4, 1.15)
	for panel in _panels:
		moved += _deform(panel, point, dir, speed, radius)
	hits += 1
	severity = clampf(severity + speed / 40.0, 0.0, 1.0)
	_crack_glass(point, speed)
	_break_lamps(point, speed)
	_pose_panels(point, speed)
	if live:
		_maybe_detach(point, dir, speed)
		if DisplayServer.get_name() != "headless":
			_sparks(point, dir, speed)
			if speed > 8.0:
				_chunks(point, dir, speed)
	return moved


func restore() -> void:
	for panel in _panels:
		var mesh: ArrayMesh = panel["mesh"]
		panel["surfaces"] = _clone_surfaces(panel["original"])
		_commit(mesh, panel["surfaces"])
		var node := panel["node"] as MeshInstance3D
		if node:
			node.visible = true
			node.remove_meta("detached")
	_reset_poses(get_parent())
	for glass in _glass:
		if glass.get_surface_override_material(0) is ShaderMaterial:
			(glass.get_surface_override_material(0) as ShaderMaterial).set_shader_parameter("crack", 0.0)
	hits = 0
	severity = 0.0


func max_travel() -> float:
	return MAX_TRAVEL


func displacement() -> float:
	var worst := 0.0
	for panel in _panels:
		var surfaces: Array = panel["surfaces"]
		var original: Array = panel["original"]
		for surface in mini(surfaces.size(), original.size()):
			var live: Array = surfaces[surface]
			var base: Array = original[surface]
			if live.size() <= Mesh.ARRAY_VERTEX or base.size() <= Mesh.ARRAY_VERTEX:
				continue
			var left: PackedVector3Array = live[Mesh.ARRAY_VERTEX]
			var right: PackedVector3Array = base[Mesh.ARRAY_VERTEX]
			if left.size() != right.size():
				return 1.0
			var index := 0
			var step := 1 if left.size() < 600 else 4
			while index < left.size():
				worst = maxf(worst, left[index].distance_to(right[index]))
				index += step
	return worst


static func falloff(dist: float, radius: float) -> float:
	if dist >= radius or radius <= 0.0:
		return 0.0
	var t := dist / radius
	var s := t * t * (3.0 - 2.0 * t)
	return pow(1.0 - s, 1.4)


static func region_scale(label: String) -> float:
	return _scale(label)


func _deform(panel: Dictionary, point: Vector3, direction: Vector3, speed: float, radius: float) -> int:
	var node := panel["node"] as MeshInstance3D
	if node == null or not is_instance_valid(node) or bool(node.get_meta("detached", false)):
		return 0
	var scale: float = panel["scale"]
	if scale <= 0.01:
		return 0
	var inv := _world_of(node).affine_inverse()
	var local_point := inv * point
	var local_dir := (inv.basis * direction).normalized()
	var moved := 0
	var surfaces: Array = panel["surfaces"]
	var hashes: Array = panel["hash"]
	for index in surfaces.size():
		var arrays: Array = surfaces[index]
		var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
		var colors: PackedColorArray = arrays[Mesh.ARRAY_COLOR]
		var normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
		if verts.is_empty():
			continue
		var bucket: Dictionary = hashes[index]
		var touched: Array[int] = []
		for key in _keys_near(local_point, radius):
			if not bucket.has(key):
				continue
			for vi in bucket[key]:
				var dist := verts[vi].distance_to(local_point)
				var weight := falloff(dist, radius)
				if weight <= 0.001:
					continue
				var amount := clampf(speed / 30.0, 0.0, 1.0) * scale * weight
				var limit := MAX_TRAVEL
				if speed > 13.0 and scale >= 1.4:
					amount *= 1.65
					limit = 0.28
				var inward := Vector3.ZERO
				if vi < normals.size() and normals[vi].length() > 0.1:
					inward = -normals[vi].normalized()
				var disp := (local_dir * 0.42 + inward * 0.9) * amount * 0.2
				var cap := minf(0.16, 0.07 + 0.05 * scale)
				if disp.length() > cap:
					disp = disp.normalized() * cap
				var updated := verts[vi] + disp
				var origin := _original_vert(panel, index, vi)
				var travel := updated - origin
				if travel.length() > limit:
					updated = origin + travel.normalized() * limit
				if updated.distance_to(verts[vi]) < 0.0008:
					continue
				verts[vi] = updated
				if vi < colors.size():
					var color := colors[vi]
					color.g = clampf(color.g + weight * clampf(speed / 22.0, 0.15, 0.7), 0.0, 1.0)
					color.b = 0.0
					colors[vi] = color
				touched.append(vi)
				moved += 1
		if not touched.is_empty():
			_recompute_normals(arrays, touched)
			arrays[Mesh.ARRAY_VERTEX] = verts
			arrays[Mesh.ARRAY_COLOR] = colors
	if moved > 0:
		_commit(panel["mesh"], surfaces)
	return moved


func _original_vert(panel: Dictionary, surface: int, index: int) -> Vector3:
	var original: Array = panel["original"]
	var arrays: Array = original[surface]
	var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	return verts[index]


func _recompute_normals(arrays: Array, touched: Array[int]) -> void:
	var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	var normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
	if normals.size() != verts.size():
		normals = PackedVector3Array()
		normals.resize(verts.size())
	var dirty := {}
	for vi in touched:
		dirty[vi] = true
		normals[vi] = Vector3.ZERO
	if indices.is_empty():
		arrays[Mesh.ARRAY_NORMAL] = normals
		return
	var count := indices.size() - (indices.size() % 3)
	for i in range(0, count, 3):
		var a := indices[i]
		var b := indices[i + 1]
		var c := indices[i + 2]
		if not (dirty.has(a) or dirty.has(b) or dirty.has(c)):
			continue
		var face := (verts[b] - verts[a]).cross(verts[c] - verts[a])
		if dirty.has(a):
			normals[a] += face
		if dirty.has(b):
			normals[b] += face
		if dirty.has(c):
			normals[c] += face
	for vi in touched:
		if normals[vi].length() > 0.0001:
			normals[vi] = normals[vi].normalized()
		else:
			normals[vi] = Vector3.UP
	arrays[Mesh.ARRAY_NORMAL] = normals


func _crack_glass(point: Vector3, speed: float) -> void:
	if speed < 6.0:
		return
	for glass in _glass:
		if glass == null:
			continue
		if _world_of(glass).origin.distance_to(point) > 2.4 and not ("windshield" in glass.name.to_lower() and speed > 9.0):
			continue
		var mat := glass.get_surface_override_material(0)
		if not (mat is ShaderMaterial):
			continue
		var local := (mat as ShaderMaterial).duplicate() as ShaderMaterial
		var raw = local.get_shader_parameter("crack")
		var crack := 0.0
		if typeof(raw) == TYPE_FLOAT or typeof(raw) == TYPE_INT:
			crack = float(raw)
		local.set_shader_parameter("crack", clampf(crack + speed / 28.0, 0.0, 1.0))
		glass.set_surface_override_material(0, local)


func _break_lamps(point: Vector3, speed: float) -> void:
	if speed < 5.0:
		return
	for lamp in _lamps:
		if lamp == null or not ("lens" in lamp.name.to_lower()):
			continue
		if _world_of(lamp).origin.distance_to(point) > 1.35:
			continue
		var dead := StandardMaterial3D.new()
		dead.albedo_color = Color(0.05, 0.05, 0.06)
		dead.roughness = 0.55
		dead.emission_enabled = false
		lamp.set_surface_override_material(0, dead)


func _pose_panels(point: Vector3, speed: float) -> void:
	# Light hits stay dents. A hard hit buckles the hood, springs a door, and drops a bumper.
	if speed < 11.0:
		return
	var truck := get_parent()
	if truck == null:
		return
	var local := _world_of(truck as Node3D).affine_inverse() * point
	var hood := _find(truck, "hood")
	if hood and local.z > 0.2:
		_bend(hood, Vector3(-0.72, 0.0, 0.08 if local.x >= 0.0 else -0.08))
	for node in _named(truck):
		var label := node.name.to_lower()
		if label.begins_with("door") and speed >= 12.0:
			var side := 1.0 if label.ends_with("r") else -1.0
			if signf(local.x) == signf(side) or speed > 16.0:
				_bend(node, Vector3(0.0, -side * 0.75, 0.0))
		elif "bumper" in label and speed >= 13.0:
			_bend(node, Vector3(0.15, 0.0, 0.42 if local.x >= 0.0 else -0.42))
		elif "fender" in label and speed >= 14.0 and signf(_world_of(node).origin.x) == signf(local.x):
			_bend(node, Vector3(0.0, 0.0, 0.18 * signf(local.x)))


func _bend(node: Node3D, euler: Vector3) -> void:
	if node.has_meta("posed"):
		return
	node.set_meta("posed", true)
	node.set_meta("rest_rot", node.rotation)
	node.rotation = euler


func _reset_poses(node: Node) -> void:
	if node == null:
		return
	if node is Node3D and node.has_meta("rest_rot"):
		(node as Node3D).rotation = node.get_meta("rest_rot")
		node.remove_meta("posed")
		node.remove_meta("rest_rot")
	for child in node.get_children():
		_reset_poses(child)


func _named(root: Node) -> Array[Node3D]:
	var found: Array[Node3D] = []
	_gather(root, found)
	return found


func _gather(node: Node, into: Array[Node3D]) -> void:
	if node is Node3D and node != get_parent():
		into.append(node as Node3D)
	for child in node.get_children():
		_gather(child, into)


func _maybe_detach(point: Vector3, direction: Vector3, speed: float) -> void:
	var truck := get_parent()
	if truck == null:
		return
	if speed > 9.0:
		var bumper := _find(truck, "bumperfront")
		if bumper and _world_of(bumper).origin.distance_to(point) < 1.8:
			_throw(bumper, direction * -1.2 + Vector3(0, 0.6, 0), speed)
	if speed > 7.5:
		for mirror_name in ["mirrorl", "mirrorr"]:
			var mirror := _find(truck, mirror_name)
			if mirror and _world_of(mirror).origin.distance_to(point) < 1.1:
				_throw(mirror, direction * -0.4 + Vector3(0, 0.8, 0), speed * 0.4)
	if speed > 8.5:
		var gate := _find(truck, "tailgate")
		if gate and _world_of(gate).origin.distance_to(point) < 1.6:
			_throw(gate, direction * -0.5 + Vector3(0, 0.4, 0), speed * 0.5)


func _throw(node: Node3D, impulse: Vector3, speed: float) -> void:
	if node.has_meta("detached"):
		return
	node.set_meta("detached", true)
	var host := _world_host()
	if host == null:
		return
	var body := RigidBody3D.new()
	body.add_to_group("bay_debris")
	body.mass = clampf(8.0, 4.0, 18.0)
	body.continuous_cd = false
	host.add_child(body)
	var keep := node.global_transform
	var parent := node.get_parent()
	if parent:
		parent.remove_child(node)
	body.global_transform = keep
	body.add_child(node)
	node.transform = Transform3D.IDENTITY
	node.name = "Detached" + node.name
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(0.45, 0.28, 0.18)
	shape.shape = box
	body.add_child(shape)
	body.apply_impulse(impulse.normalized() * clampf(speed * 0.35, 1.5, 9.0))


func _sparks(point: Vector3, direction: Vector3, speed: float) -> void:
	var host := _world_host()
	if host == null:
		return
	var particles := CPUParticles3D.new()
	particles.add_to_group("bay_debris")
	particles.one_shot = true
	particles.explosiveness = 0.92
	particles.amount = clampi(int(speed), 8, 24)
	particles.lifetime = 0.32
	particles.direction = direction.normalized()
	particles.spread = 36.0
	particles.initial_velocity_min = 1.5
	particles.initial_velocity_max = 6.0
	particles.gravity = Vector3(0, -7.0, 0)
	particles.scale_amount_min = 0.015
	particles.scale_amount_max = 0.05
	particles.color = Color(1.0, 0.72, 0.28)
	var quad := QuadMesh.new()
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.62, 0.2)
	mat.emission_energy_multiplier = 2.4
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	quad.material = mat
	particles.mesh = quad
	host.add_child(particles)
	particles.global_position = point
	particles.emitting = true
	var timer := get_tree().create_timer(1.2)
	timer.timeout.connect(func():
		if is_instance_valid(particles):
			particles.queue_free()
	)


func _chunks(point: Vector3, direction: Vector3, speed: float) -> void:
	var host := _world_host()
	if host == null:
		return
	for i in 5:
		var body := RigidBody3D.new()
		body.add_to_group("bay_debris")
		body.mass = 0.15
		host.add_child(body)
		var mesh := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(0.05, 0.035, 0.04)
		mesh.mesh = box
		mesh.material_override = MaterialsLib.plastic()
		body.add_child(mesh)
		var shape := CollisionShape3D.new()
		var col := BoxShape3D.new()
		col.size = box.size
		shape.shape = col
		body.add_child(shape)
		body.global_position = point + Vector3(randf_range(-0.15, 0.15), randf_range(0.0, 0.2), randf_range(-0.1, 0.1))
		body.apply_impulse((-direction + Vector3(randf_range(-0.4, 0.4), 0.6, randf_range(-0.4, 0.4))).normalized() * clampf(speed * 0.08, 0.4, 2.2))
		var timer := get_tree().create_timer(2.6)
		timer.timeout.connect(func():
			if is_instance_valid(body):
				body.queue_free()
		)


func _world_of(node: Node3D) -> Transform3D:
	if node.is_inside_tree():
		return node.global_transform
	var chain: Array[Node3D] = []
	var cursor: Node = node
	while cursor is Node3D:
		chain.append(cursor as Node3D)
		cursor = cursor.get_parent()
	chain.reverse()
	var current := Transform3D.IDENTITY
	for item in chain:
		current = current * item.transform
	return current


func _world_host() -> Node:
	var truck := get_parent()
	if truck and truck.get_parent():
		return truck.get_parent()
	return truck


func _commit(mesh: ArrayMesh, surfaces: Array) -> void:
	var materials: Array[Material] = []
	var primitives: Array[int] = []
	for surface in mesh.get_surface_count():
		materials.append(mesh.surface_get_material(surface))
		primitives.append(mesh.surface_get_primitive_type(surface))
	mesh.clear_surfaces()
	for index in surfaces.size():
		var primitive := Mesh.PRIMITIVE_TRIANGLES
		if index < primitives.size():
			primitive = int(primitives[index])
		mesh.add_surface_from_arrays(primitive, surfaces[index])
		if index < materials.size() and materials[index]:
			mesh.surface_set_material(index, materials[index])


func _clone_surfaces(surfaces: Array) -> Array:
	var copy: Array = []
	for arrays in surfaces:
		var next: Array = []
		next.resize(Mesh.ARRAY_MAX)
		for slot in arrays.size():
			var value = arrays[slot]
			if value is PackedVector3Array or value is PackedColorArray or value is PackedInt32Array or value is PackedFloat32Array or value is PackedVector2Array:
				next[slot] = value.duplicate()
			else:
				next[slot] = value
		copy.append(next)
	return copy


func _hash(verts: PackedVector3Array) -> Dictionary:
	var buckets := {}
	for i in verts.size():
		var key := _key(verts[i])
		if not buckets.has(key):
			buckets[key] = []
		(buckets[key] as Array).append(i)
	return buckets


func _key(point: Vector3) -> Vector3i:
	return Vector3i(int(floor(point.x / CELL)), int(floor(point.y / CELL)), int(floor(point.z / CELL)))


func _keys_near(point: Vector3, radius: float) -> Array[Vector3i]:
	var reach := int(ceil(radius / CELL)) + 1
	var center := _key(point)
	var keys: Array[Vector3i] = []
	for x in range(-reach, reach + 1):
		for y in range(-reach, reach + 1):
			for z in range(-reach, reach + 1):
				keys.append(center + Vector3i(x, y, z))
	return keys


func _collect(node: Node, into: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D and node.visible:
		into.append(node)
	for child in node.get_children():
		_collect(child, into)


func _skip(node: Node) -> bool:
	var cursor := node
	while cursor:
		var name := cursor.name.to_lower()
		if name == "spin" or name == "wheel" or "lod" in name:
			return true
		cursor = cursor.get_parent()
	return false


func _find(node: Node, needle: String) -> Node3D:
	if needle == node.name.to_lower() and node is Node3D and node != get_parent():
		return node as Node3D
	for child in node.get_children():
		var found := _find(child, needle)
		if found:
			return found
	return null


static func _scale(label: String) -> float:
	if "bumper" in label or "fascia" in label or "valence" in label:
		return 1.75
	if "fender" in label or "pontoon" in label or "skirt" in label:
		return 1.55
	if "hood" in label:
		return 1.25
	if "door" in label or "handle" in label:
		return 0.82
	if "tailgate" in label:
		return 0.8
	if "bed" in label:
		return 0.7
	if "cab" in label or "roof" in label or "sill" in label:
		return 0.36
	if "chassis" in label:
		return 0.4
	if "mirror" in label or "glass" in label or "lamp" in label or "lens" in label:
		return 0.0
	return 0.5
