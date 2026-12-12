class_name PartFit
extends RefCounted

## Seats bolt-on parts and body hardware against the panels they belong to.
## A gap over GAP_M (2 cm) fails the headless check. Overlap counts as flush.

const GAP_M := 0.02
const EMBED := 0.01


static func seat(truck: Node3D) -> void:
	if truck == null or OS.get_cmdline_user_args().has("--no-fit"):
		return
	var nodes := _all(truck)
	var body := _panels(nodes, ["fender", "cabl", "cabr", "door", "hood", "fascia", "grille", "bed", "tailgate", "roof", "pontoon"])
	var fascia := _panels(nodes, ["fascia", "grille"])
	var valence := _named(nodes, "bumpervalence")
	var cab := _skin_panels(nodes)
	var roof := _named(nodes, "cabroof")
	var tail := _panels(nodes, ["tailgate"])
	var bed := _named(nodes, "bedfloor")
	var chassis := _panels(nodes, ["chassis"])
	var fenders := _panels(nodes, ["fender", "pontoon"])
	_seat_lamps(nodes, fascia)
	_seat_valence(valence, fascia)
	var skin_verts := _world_verts(cab)
	_seat_mirrors(nodes, skin_verts)
	_seat_snorkel(nodes, skin_verts)
	_seat_fuel(nodes, fenders, cab)
	_seat_handles(nodes, cab)
	_seat_badge(nodes, fascia)
	_seat_mount(truck, "BumperFront", fascia, valence, true)
	_seat_mount(truck, "BumperRear", tail, chassis, false)
	_seat_lights(truck, fascia, valence, roof, cab)
	_seat_exhaust(truck, chassis, bed, cab, fenders)
	_seat_spoiler(truck, tail, bed)


static func audit(truck: Node3D) -> Array:
	var bad: Array = []
	if truck == null:
		return bad
	var nodes := _all(truck)
	var cab := _skin_panels(nodes)
	var fascia := _panels(nodes, ["fascia", "grille"])
	var fenders := _panels(nodes, ["fender", "pontoon"])
	var chassis := _panels(nodes, ["chassis"])
	var tail := _panels(nodes, ["tailgate"])
	var bed := _named(nodes, "bedfloor")
	var roof := _named(nodes, "cabroof")
	var shell := _panels(nodes, ["fender", "cabl", "cabr", "door", "hood", "fascia", "grille", "bed", "tailgate", "roof", "pontoon", "chassis"])
	var skin_verts := _world_verts(cab)
	for mirror_name in ["MirrorL", "MirrorR"]:
		var mirror := _find(truck, mirror_name)
		if mirror:
			_note(bad, mirror_name, _side_vertex_gap(mirror, skin_verts, 0.08))
	for lamp_name in ["HeadlampL", "HeadlampR"]:
		var lamp := _find(truck, lamp_name)
		if lamp:
			_note(bad, lamp_name, _nearest(_aabb_of(lamp), fascia))
	var valence := _find(truck, "BumperValence")
	if valence:
		_note(bad, "BumperValence", _nearest(_aabb_of(valence), fascia))
	var snorkel := _snorkel_node(nodes)
	if snorkel:
		_note(bad, "Snorkel", _side_vertex_gap(snorkel, skin_verts, 0.2))
	var fuel := _find(truck, "FuelDoor")
	if fuel:
		_note(bad, "FuelDoor", _face_gap(_aabb_of(fuel), fenders if not fenders.is_empty() else cab))
	var handles := _find(truck, "DoorHandles")
	if handles:
		_note(bad, "DoorHandles", _outer_gap(_aabb_of(handles), cab))
	for slot in ["BumperFront", "BumperRear", "Lights", "Exhaust", "Spoiler"]:
		var mount := _child_named(truck, slot)
		if mount == null:
			continue
		var targets: Array = shell
		if slot == "BumperFront":
			targets = fascia.duplicate()
			targets.append_array(_named(nodes, "bumpervalence"))
		elif slot == "BumperRear" or slot == "Spoiler":
			targets = tail if not tail.is_empty() else bed
			if targets.is_empty():
				targets = shell
		elif slot == "Lights":
			var kind := str(mount.get_meta("part_id", ""))
			if kind == "lt-bar":
				targets = roof if not roof.is_empty() else shell
			else:
				targets = fascia.duplicate()
				targets.append_array(_named(nodes, "bumpervalence"))
		_note(bad, slot, _nearest(_aabb_of(mount), targets))
	_note(bad, "Wheels", _wheel_gap(truck, fenders))
	return bad


static func _note(bad: Array, label: String, gap: float) -> void:
	if gap > GAP_M + 0.004:
		bad.append("%s gap %.3fm" % [label, gap])


static func _seat_lamps(nodes: Array, fascia: Array) -> void:
	if fascia.is_empty():
		return
	for side in ["L", "R"]:
		var group: Array[Node] = []
		for node in nodes:
			var low := str(node.name).to_lower()
			if low == "headlamp%s" % side.to_lower() or low == "headlamplens%s" % side.to_lower():
				group.append(node)
		if group.is_empty():
			continue
		var box := _union(group)
		var face := _face_z_at(fascia, box)
		var front := box.position.z + box.size.z
		var delta := (face - EMBED) - front
		delta = clampf(delta, -0.2, 0.2)
		for node in group:
			if node is Node3D:
				(node as Node3D).position.z += delta


static func _face_z_at(nodes: Array, box: AABB) -> float:
	var x0 := box.position.x - 0.05
	var x1 := box.position.x + box.size.x + 0.05
	var best := -1000.0
	var found := false
	for node in nodes:
		if not (node is MeshInstance3D):
			continue
		var mesh_node := node as MeshInstance3D
		if mesh_node.mesh == null:
			continue
		var xf := _xform(mesh_node)
		for surface in mesh_node.mesh.get_surface_count():
			var arrays := mesh_node.mesh.surface_get_arrays(surface)
			var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			for vert in verts:
				var world := xf * vert
				if world.x < x0 or world.x > x1:
					continue
				if world.z > best:
					best = world.z
					found = true
	return best if found else _max_z(nodes)


static func _seat_valence(valence: Array, fascia: Array) -> void:
	if valence.is_empty() or fascia.is_empty():
		return
	var node := valence[0] as Node3D
	var box := _aabb_of(node)
	var face := _max_z(fascia)
	var top := box.position.z + box.size.z
	var delta := (face - EMBED) - top
	node.position.z += clampf(delta, -0.2, 0.2)
	var fascia_box := _union(fascia)
	var lift := fascia_box.position.y - (box.position.y + box.size.y)
	if lift > 0.004:
		node.position.y += clampf(lift + 0.012, 0.0, 0.12)


static func _seat_mirrors(nodes: Array, skin_verts: PackedVector3Array) -> void:
	if skin_verts.is_empty():
		return
	for node in nodes:
		var low := str(node.name).to_lower()
		if low != "mirrorl" and low != "mirrorr" or not (node is Node3D):
			continue
		var mirror := node as Node3D
		var gap := _side_vertex_gap(mirror, skin_verts, 0.08)
		if gap > 0.012:
			var right := low.ends_with("r")
			mirror.position.x += (-gap + EMBED) if right else (gap - EMBED)


static func _seat_snorkel(nodes: Array, skin_verts: PackedVector3Array) -> void:
	var node := _snorkel_node(nodes)
	if node == null or skin_verts.is_empty() or not (node is Node3D):
		return
	var mesh := node as Node3D
	var gap := _side_vertex_gap(mesh, skin_verts, 0.2)
	if gap > 0.012:
		var right := _aabb_of(mesh).get_center().x > 0.0
		mesh.position.x += (-gap + EMBED) if right else (gap - EMBED)


static func _seat_fuel(nodes: Array, fenders: Array, cab: Array) -> void:
	var node := _find_in(nodes, "fueldoor")
	if node == null or not (node is Node3D):
		return
	var targets := fenders if not fenders.is_empty() else cab
	if targets.is_empty():
		return
	var door := node as Node3D
	var gap := _face_gap(_aabb_of(door), targets)
	if gap <= GAP_M:
		return
	var right := _aabb_of(door).get_center().x > 0.0
	door.position.x += (-(gap - 0.004)) if right else (gap - 0.004)


static func _seat_handles(nodes: Array, cab: Array) -> void:
	var node := _find_in(nodes, "doorhandles")
	if node == null or cab.is_empty() or not (node is Node3D):
		return
	var handles := node as Node3D
	var box := _aabb_of(handles)
	var outer := maxf(absf(box.position.x), absf(box.position.x + box.size.x))
	var skin := maxf(absf(_side_face(cab, false)), absf(_side_face(cab, true)))
	if outer < 0.05 or skin < 0.05:
		return
	if outer > skin + GAP_M:
		handles.scale.x *= clampf((skin + 0.004) / outer, 0.72, 1.0)


static func _seat_badge(nodes: Array, fascia: Array) -> void:
	var node := _find_in(nodes, "badge")
	if node == null or fascia.is_empty() or not (node is Node3D):
		return
	var badge := node as Node3D
	var box := _aabb_of(badge)
	var face := _max_z(fascia)
	var front := box.position.z + box.size.z
	badge.position.z += clampf((face + 0.006) - front, -0.12, 0.12)


static func _seat_mount(truck: Node3D, slot: String, primary: Array, extra: Array, front: bool) -> void:
	var mount := _child_named(truck, slot)
	if mount == null:
		return
	var targets := primary.duplicate()
	targets.append_array(extra)
	if targets.is_empty():
		return
	var width := _span_x(primary if not primary.is_empty() else targets)
	if width > 0.4:
		_scale_width(mount, width * (0.98 if front else 0.92))
	var box := _aabb_of(mount)
	if front:
		var face := _max_z(targets)
		mount.position.z += (face - EMBED) - box.position.z
	else:
		var face := _min_z(targets)
		var back := box.position.z + box.size.z
		mount.position.z += (face + EMBED) - back
	box = _aabb_of(mount)
	var band := _aabb_union(primary if not primary.is_empty() else targets)
	if band.size.y > 0.02:
		var center := band.get_center().y
		if not front:
			center = band.position.y + band.size.y * 0.32
		mount.position.y += center - box.get_center().y
		box = _aabb_of(mount)
		if box.position.y < 0.04:
			mount.position.y += 0.04 - box.position.y


static func _seat_lights(truck: Node3D, fascia: Array, valence: Array, roof: Array, cab: Array) -> void:
	var mount := _child_named(truck, "Lights")
	if mount == null:
		return
	var kind := str(mount.get_meta("part_id", ""))
	if kind == "lt-bar":
		if roof.is_empty():
			return
		var top := _aabb_union(roof)
		var cab_box := _aabb_union(cab) if not cab.is_empty() else top
		_scale_width(mount, maxf(0.55, cab_box.size.x * 0.62))
		_place(mount, Vector3(0.0, top.position.y + top.size.y, cab_box.get_center().z))
		var box := _aabb_of(mount)
		_nudge(mount, Vector3(0.0, (top.position.y + top.size.y - 0.004) - box.position.y, 0.0))
		return
	var nose_targets := fascia if not fascia.is_empty() else valence
	if nose_targets.is_empty():
		return
	var nose := _aabb_union(nose_targets)
	var valence_box := _aabb_union(valence) if not valence.is_empty() else nose
	_scale_width(mount, maxf(0.7, nose.size.x * 0.7))
	_place(mount, Vector3(0.0, valence_box.get_center().y, nose.position.z + nose.size.z))
	var box := _aabb_of(mount)
	_nudge(mount, Vector3(0.0, valence_box.get_center().y - box.get_center().y, (nose.position.z + nose.size.z - EMBED) - box.position.z))


static func _seat_exhaust(truck: Node3D, chassis: Array, bed: Array, cab: Array, fenders: Array) -> void:
	var mount := _child_named(truck, "Exhaust")
	if mount == null:
		return
	var kind := str(mount.get_meta("part_id", ""))
	var rail := _aabb_union(chassis) if not chassis.is_empty() else AABB(Vector3(-0.4, 0.15, -1.0), Vector3(0.8, 0.1, 2.0))
	var floor := _aabb_union(bed) if not bed.is_empty() else rail
	var cab_box := _aabb_union(cab) if not cab.is_empty() else floor
	if kind == "ex-stack":
		_place(mount, Vector3(0.0, floor.position.y, cab_box.position.z - 0.08))
		var box := _aabb_of(mount)
		_nudge(mount, Vector3(0.0, floor.position.y - box.position.y, 0.0))
		box = _aabb_of(mount)
		var gap := cab_box.position.z - (box.position.z + box.size.z)
		if gap > 0.0:
			_nudge(mount, Vector3(0.0, 0.0, gap + EMBED))
		_pull_to(mount, _exhaust_targets(truck, chassis, bed, cab, fenders))
		return
	if kind == "ex-side":
		var side_nodes := fenders if not fenders.is_empty() else cab
		var side := _side_face(side_nodes, true)
		var axle := _rear_axle(truck)
		_place(mount, Vector3(side - 0.08, rail.position.y + rail.size.y, axle + 0.42))
		var box := _aabb_of(mount)
		_nudge(mount, Vector3((side + 0.03) - (box.position.x + box.size.x), (rail.position.y + rail.size.y) - box.position.y, 0.0))
		_pull_to(mount, _exhaust_targets(truck, chassis, bed, cab, fenders))
		return
	var rear_nodes := _panels(_all(truck), ["tailgate", "bedside"])
	var rear := _min_z(rear_nodes)
	if rear > 50.0:
		rear = floor.position.z
	_place(mount, Vector3(0.35, rail.position.y + rail.size.y, rear))
	var stock := _aabb_of(mount)
	_nudge(mount, Vector3(0.0, (rail.position.y + rail.size.y + 0.01) - stock.position.y, (rear - 0.02) - stock.position.z))
	_pull_to(mount, _exhaust_targets(truck, chassis, bed, cab, fenders))


static func _seat_spoiler(truck: Node3D, tail: Array, bed: Array) -> void:
	var mount := _child_named(truck, "Spoiler")
	if mount == null:
		return
	var gate := _aabb_union(tail if not tail.is_empty() else bed)
	if gate.size == Vector3.ZERO:
		return
	_scale_width(mount, maxf(0.55, gate.size.x * 0.9))
	_place(mount, Vector3(0.0, gate.position.y + gate.size.y, gate.get_center().z))
	var box := _aabb_of(mount)
	_nudge(mount, Vector3(0.0, (gate.position.y + gate.size.y - 0.006) - box.position.y, 0.0))
	box = _aabb_of(mount)
	var face := gate.position.z
	var near := box.position.z + box.size.z
	if absf(near - face) > 0.004:
		_nudge(mount, Vector3(0.0, 0.0, (face + 0.01) - near))


static func _seat_wheels(truck: Node3D, fenders: Array) -> void:
	if fenders.is_empty():
		return
	var wheels := _wheel_nodes(truck)
	if wheels.is_empty():
		return
	for wheel in wheels:
		var box := _aabb_of(wheel)
		var gap := _gap_xz(box, fenders)
		if gap <= GAP_M:
			continue
		var center := box.get_center()
		var nearest := _nearest_center_x(fenders, center)
		var delta := clampf(nearest - center.x, -0.22, 0.22)
		wheel.position.x += delta


static func _wheel_gap(truck: Node3D, fenders: Array) -> float:
	var worst := 0.0
	if fenders.is_empty():
		return 0.0
	for wheel in _wheel_nodes(truck):
		worst = maxf(worst, _gap_xz(_aabb_of(wheel), fenders))
	return worst


static func _wheel_nodes(truck: Node3D) -> Array[Node3D]:
	var found: Array[Node3D] = []
	for child in truck.get_children():
		if child is Node3D and str(child.name).begins_with("Wheel"):
			found.append(child)
	return found


static func _place(mount: Node3D, world_pos: Vector3) -> void:
	var parent := mount.get_parent() as Node3D
	if parent:
		mount.position = _xform(parent).affine_inverse() * world_pos
	else:
		mount.position = world_pos


static func _nudge(mount: Node3D, world_delta: Vector3) -> void:
	var parent := mount.get_parent() as Node3D
	if parent == null:
		mount.position += world_delta
		return
	mount.position += _xform(parent).basis.inverse() * world_delta


static func _rear_axle(truck: Node3D) -> float:
	var z := 0.0
	var hit := false
	for wheel in _wheel_nodes(truck):
		if not hit or wheel.position.z < z:
			z = wheel.position.z
			hit = true
	return z


static func body_vertex_drift(truck: Node, truck_id: String, loadout: Dictionary) -> float:
	## Local vertex positions of body panels and tires versus the untouched GLB.
	var worst := 0.0
	var packed := load("res://models/trucks/%s.glb" % truck_id) as PackedScene
	if packed == null:
		return 1.0
	var raw := packed.instantiate()
	worst = maxf(worst, _named_drift(truck, raw, true))
	raw.free()
	for slot in ["tire", "wheel"]:
		var part_id := str(loadout.get(slot, ""))
		if part_id == "":
			continue
		var part_scene := load("res://models/parts/%s.glb" % part_id) as PackedScene
		if part_scene == null:
			continue
		var part := part_scene.instantiate()
		for wheel in _wheel_nodes(truck):
			worst = maxf(worst, _named_drift(wheel, part, false))
		part.free()
	return worst


static func _named_drift(built: Node, raw: Node, body_only: bool) -> float:
	var source := {}
	for node in _all(raw):
		if node is MeshInstance3D:
			source[str(node.name)] = node
	var worst := 0.0
	for node in _all(built):
		if not (node is MeshInstance3D):
			continue
		if body_only and not _protected_body(str(node.name)):
			continue
		if not source.has(str(node.name)):
			continue
		worst = maxf(worst, _mesh_delta(node as MeshInstance3D, source[str(node.name)] as MeshInstance3D))
	return worst


static func _protected_body(name: String) -> bool:
	var low := name.to_lower()
	if "handle" in low or "mirror" in low or "lod" in low:
		return false
	for key in ["fender", "hood", "cabl", "cabr", "cabroof", "door", "bed", "fascia", "grille", "tailgate", "pontoon", "bumpervalence", "glass", "chassis"]:
		if key in low:
			return true
	return false


static func _mesh_delta(built: MeshInstance3D, raw: MeshInstance3D) -> float:
	if built.mesh == null or raw.mesh == null:
		return 0.0
	var count := mini(built.mesh.get_surface_count(), raw.mesh.get_surface_count())
	if built.mesh.get_surface_count() != raw.mesh.get_surface_count():
		return 1.0
	var worst := 0.0
	for surface in count:
		var left: PackedVector3Array = built.mesh.surface_get_arrays(surface)[Mesh.ARRAY_VERTEX]
		var right: PackedVector3Array = raw.mesh.surface_get_arrays(surface)[Mesh.ARRAY_VERTEX]
		if left.size() != right.size():
			return 1.0
		var step := 1 if left.size() < 800 else 3
		var index := 0
		while index < left.size():
			worst = maxf(worst, left[index].distance_to(right[index]))
			index += step
	return worst


static func _world_verts(nodes: Array) -> PackedVector3Array:
	var out := PackedVector3Array()
	for node in nodes:
		if not (node is MeshInstance3D):
			continue
		var mesh_node := node as MeshInstance3D
		if mesh_node.mesh == null or not mesh_node.visible:
			continue
		var xf := _xform(mesh_node)
		for surface in mesh_node.mesh.get_surface_count():
			var arrays: Array = mesh_node.mesh.surface_get_arrays(surface)
			var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			var step := 2 if verts.size() > 400 else 1
			var index := 0
			for point in verts:
				if index % step == 0:
					out.append(xf * point)
				index += 1
	return out


static func _side_vertex_gap(part: Node, body: PackedVector3Array, percentile: float) -> float:
	var mine := _world_verts(_mesh_nodes(part))
	if mine.is_empty() or body.is_empty():
		return 0.0
	var cy := 0.0
	var cz := 0.0
	for point in mine:
		cy += point.y
		cz += point.z
	cy /= float(mine.size())
	cz /= float(mine.size())
	var skin := PackedFloat32Array()
	for point in body:
		if absf(point.y - cy) > 0.16 or absf(point.z - cz) > 0.18:
			continue
		skin.append(point.x)
	if skin.is_empty():
		return 0.0
	var xs := PackedFloat32Array()
	for point in mine:
		xs.append(point.x)
	xs.sort()
	skin.sort()
	var right := mine[0].x > 0.0 or xs[xs.size() / 2] > 0.0
	var inner := xs[int(clampf(percentile, 0.0, 0.45) * float(xs.size() - 1))] if right else xs[int((1.0 - clampf(percentile, 0.0, 0.45)) * float(xs.size() - 1))]
	var face := skin[skin.size() - 1] if right else skin[0]
	return (inner - face) if right else (face - inner)


static func _skin_panels(nodes: Array) -> Array:
	var found: Array = []
	for node in nodes:
		if not (node is MeshInstance3D):
			continue
		var low := str(node.name).to_lower()
		if "handle" in low or "fuel" in low or "glass" in low or "sill" in low or "mirror" in low:
			continue
		if low.begins_with("door") or low.begins_with("cabl") or low.begins_with("cabr"):
			found.append(node)
	return found


static func _exhaust_targets(truck: Node3D, chassis: Array, bed: Array, cab: Array, fenders: Array) -> Array:
	var targets: Array = []
	targets.append_array(chassis)
	targets.append_array(bed)
	targets.append_array(cab)
	targets.append_array(fenders)
	targets.append_array(_panels(_all(truck), ["tailgate", "bedside"]))
	return targets


static func _pull_to(mount: Node3D, targets: Array) -> void:
	if mount == null or targets.is_empty():
		return
	var box := _aabb_of(mount)
	var best := 1000.0
	var other := AABB()
	for node in targets:
		if not (node is Node):
			continue
		var candidate := _aabb_of(node)
		var gap := _gap(box, candidate)
		if gap < best:
			best = gap
			other = candidate
	if best <= 0.012 or best > 1.5:
		return
	var delta := Vector3.ZERO
	for axis in 3:
		var a0 := box.position[axis]
		var a1 := a0 + box.size[axis]
		var b0 := other.position[axis]
		var b1 := b0 + other.size[axis]
		if a1 < b0:
			delta[axis] = (b0 - a1) + EMBED
		elif b1 < a0:
			delta[axis] = -((a0 - b1) + EMBED)
	_nudge(mount, delta)


static func _scale_width(mount: Node3D, width: float) -> void:
	mount.scale.x = 1.0
	var box := _aabb_of(mount)
	if box.size.x < 0.05 or width < 0.2:
		return
	mount.scale.x = clampf(width / box.size.x, 0.62, 1.45)


static func _snorkel_node(nodes: Array) -> Node:
	for node in nodes:
		if not (node is MeshInstance3D):
			continue
		if not str(node.name).to_lower().begins_with("plastic"):
			continue
		if _under_mirror(node):
			continue
		var box := _aabb_of(node)
		if box.size.y > 0.5 and box.size.x < 0.22 and box.size.z < 0.4 and absf(box.get_center().x) > 0.4:
			return node
	return null


static func _under_mirror(node: Node) -> bool:
	var cur := node.get_parent()
	while cur:
		var low := str(cur.name).to_lower()
		if low.begins_with("mirror"):
			return true
		cur = cur.get_parent()
	return false


static func _child_named(truck: Node, slot: String) -> Node3D:
	var body := truck.get_node_or_null("Body")
	var host: Node = body if body else truck
	for child in host.get_children():
		if str(child.name) == slot and child is Node3D:
			return child as Node3D
	return null


static func _find(root: Node, name: String) -> Node:
	var want := name.to_lower()
	for node in _all(root):
		if str(node.name).to_lower() == want:
			return node
	return null


static func _find_in(nodes: Array, name: String) -> Node:
	for node in nodes:
		if str(node.name).to_lower() == name:
			return node
	return null


static func _named(nodes: Array, needle: String) -> Array:
	var found: Array = []
	for node in nodes:
		if needle in str(node.name).to_lower() and node is MeshInstance3D:
			found.append(node)
	return found


static func _panels(nodes: Array, needles: Array) -> Array:
	var found: Array = []
	for node in nodes:
		if not (node is MeshInstance3D):
			continue
		var low := str(node.name).to_lower()
		if "lod" in low or low.begins_with("anchor"):
			continue
		for needle in needles:
			if str(needle) in low:
				found.append(node)
				break
	return found


static func _all(node: Node) -> Array:
	var found: Array = []
	var stack: Array = [node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		found.append(cur)
		for child in cur.get_children():
			stack.append(child)
	return found


static func _aabb_of(node: Node) -> AABB:
	return _union(_mesh_nodes(node))


static func _union(nodes: Array) -> AABB:
	var acc := AABB()
	var hit := false
	for node in nodes:
		if not (node is MeshInstance3D):
			continue
		var mesh_node := node as MeshInstance3D
		if not mesh_node.visible or mesh_node.mesh == null:
			continue
		var world: AABB = _xform(mesh_node) * mesh_node.mesh.get_aabb()
		if not hit:
			acc = world
			hit = true
		else:
			acc = acc.merge(world)
	return acc


static func _mesh_nodes(node: Node) -> Array:
	var found: Array = []
	for cur in _all(node):
		if cur is MeshInstance3D:
			found.append(cur)
	return found


static func _xform(node: Node3D) -> Transform3D:
	var xf := node.transform
	var cur := node.get_parent()
	while cur is Node3D:
		xf = (cur as Node3D).transform * xf
		cur = cur.get_parent()
	return xf


static func _aabb_union(nodes: Array) -> AABB:
	return _union(nodes)


static func _max_z(nodes: Array) -> float:
	var box := _union(nodes)
	return box.position.z + box.size.z


static func _min_z(nodes: Array) -> float:
	if nodes.is_empty():
		return 80.0
	return _union(nodes).position.z


static func _span_x(nodes: Array) -> float:
	return _union(nodes).size.x


static func _side_face(nodes: Array, right: bool) -> float:
	var box := _union(nodes)
	if right:
		return box.position.x + box.size.x
	return box.position.x


static func _nearest(part: AABB, targets: Array) -> float:
	if part.size == Vector3.ZERO or targets.is_empty():
		return 0.0
	var best := 1000.0
	for node in targets:
		if not (node is Node):
			continue
		best = minf(best, _gap(part, _aabb_of(node)))
	return best if best < 900.0 else 0.0


static func _gap(a: AABB, b: AABB) -> float:
	if a.size == Vector3.ZERO or b.size == Vector3.ZERO:
		return 0.0
	var sum := 0.0
	var apart := false
	for axis in 3:
		var a0 := a.position[axis]
		var a1 := a0 + a.size[axis]
		var b0 := b.position[axis]
		var b1 := b0 + b.size[axis]
		if a1 < b0:
			var d := b0 - a1
			sum += d * d
			apart = true
		elif b1 < a0:
			var d := a0 - b1
			sum += d * d
			apart = true
	return sqrt(sum) if apart else 0.0


static func _gap_xz(part: AABB, targets: Array) -> float:
	var best := 1000.0
	for node in targets:
		var box := _aabb_of(node)
		var wide_a := part
		var wide_b := box
		var y0 := minf(part.position.y, box.position.y)
		var y1 := maxf(part.position.y + part.size.y, box.position.y + box.size.y)
		wide_a.position.y = y0
		wide_b.position.y = y0
		wide_a.size.y = maxf(0.01, y1 - y0)
		wide_b.size.y = wide_a.size.y
		best = minf(best, _gap(wide_a, wide_b))
	return best if best < 900.0 else 0.0


static func _nearest_center_x(targets: Array, point: Vector3) -> float:
	var best := point.x
	var best_d := 1000.0
	for node in targets:
		var box := _aabb_of(node)
		var center := box.get_center()
		var d := Vector2(center.x - point.x, center.z - point.z).length()
		if d < best_d:
			best_d = d
			best = center.x
	return best


static func _face_gap(part: AABB, targets: Array) -> float:
	if targets.is_empty():
		return 0.0
	var right := part.get_center().x > 0.0
	var skin := _side_face(targets, right)
	var inner := part.position.x if right else part.position.x + part.size.x
	var gap := inner - skin if right else skin - inner
	return maxf(0.0, gap)


static func _outer_gap(part: AABB, targets: Array) -> float:
	if targets.is_empty():
		return 0.0
	var outer := maxf(absf(part.position.x), absf(part.position.x + part.size.x))
	var skin := maxf(absf(_side_face(targets, false)), absf(_side_face(targets, true)))
	return maxf(0.0, outer - skin)
