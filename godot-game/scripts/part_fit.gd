class_name PartFit
extends RefCounted

## Bolt-on sockets. The bumper and the tires have to meet the body.
## A gap past this tolerance is a floating part. A fender inside the hub is a miss.


static func seated(truck: Node3D, spec: Dictionary) -> String:
	var body := truck.get_node_or_null("Body") as Node3D
	if body == null:
		return "no body"
	var points := _body_points(body)
	if points.is_empty():
		return "no body vertices"
	var front := float(spec["wheelbase"]) * 0.5 + float(spec["front_over"])
	var anchor_z := front - 0.02
	var clearance := float(spec["clearance"])
	var fascia := -1000.0
	for point in points:
		if point.y < clearance + 0.28 or point.y > clearance + 0.85:
			continue
		if absf(point.x) > float(spec["width"]) * 0.42:
			continue
		fascia = maxf(fascia, point.z)
	# The factory bar's back face sits about 3cm ahead of the socket.
	var gap := fascia - anchor_z
	if fascia < -100.0:
		return "no fascia in front of the bumper"
	if gap < -0.22:
		return "bumper floats ahead of the clip by %.2f" % -gap
	if gap > 0.14:
		return "clip buries the bumper by %.2f" % gap
	var half := float(spec["track"]) * 0.5
	var front_axle := float(spec["wheelbase"]) * 0.5
	for axle_z in [front_axle, -front_axle]:
		var cover := 0.0
		for point in points:
			if absf(point.z - axle_z) > 0.28:
				continue
			if point.y < 0.45 or point.y > float(spec["belt"]) + 0.05:
				continue
			cover = maxf(cover, absf(point.x))
		if cover < half + 0.04:
			return "fender misses the tire at z=%.2f (cover %.2f, hub %.2f)" % [axle_z, cover, half]
	return ""


static func _body_points(body: Node3D) -> PackedVector3Array:
	var out := PackedVector3Array()
	var meshes: Array[MeshInstance3D] = []
	_collect(body, meshes)
	for mesh_node in meshes:
		var label := mesh_node.name.to_lower()
		if "lod" in label or "wheel" in label or "spin" in label:
			continue
		if mesh_node.mesh == null:
			continue
		var xform := _chain(mesh_node, body)
		for surface in mesh_node.mesh.get_surface_count():
			var arrays := mesh_node.mesh.surface_get_arrays(surface)
			var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			var step := maxi(1, verts.size() / 400)
			var index := 0
			while index < verts.size():
				out.append(xform * verts[index])
				index += step
	return out


static func _collect(node: Node, into: Array[MeshInstance3D]) -> void:
	var label := node.name.to_lower()
	if label in ["bumperfront", "bumperrear", "lights", "exhaust", "spoiler"]:
		return
	if node is MeshInstance3D:
		into.append(node)
	for child in node.get_children():
		_collect(child, into)


static func _chain(node: Node3D, root: Node) -> Transform3D:
	var xform := Transform3D.IDENTITY
	var current: Node = node
	while current != null and current != root:
		if current is Node3D:
			xform = (current as Node3D).transform * xform
		current = current.get_parent()
	return xform
