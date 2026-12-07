class_name GarageWorld
extends Node3D

## Studio bay. The truck sits on a turntable. One finger orbits, a pinch zooms.
## Lighting stays in a fixed exposure: no auto-exposure, no SSR, glass is unshaded.

var yaw := 0.95
var pitch := 0.34
var distance := 9.6
var _yaw_s := 0.95
var _pitch_s := 0.34
var _dist_s := 9.6
var _target := Vector3(0.0, 0.85, 0.0)
var _target_s := Vector3(0.0, 0.85, 0.0)
var _user_framed := false
var _fitted_aspect := 0.0
const DIST_MIN := 3.15
const DIST_MAX := 26.0
const PITCH_MIN := -0.08
const PITCH_MAX := 1.46
var _camera: Camera3D
var _cam_fill: DirectionalLight3D
var _env: Environment
var _table: Node3D
var _truck: Node3D
var _blob: MeshInstance3D
var _sign_brand: Label3D
var _sign_line: Label3D
var _signature := ""
var _fitted_truck := ""
var _spin := true
var _hold := 0.0
var _active := true
var _touches := {}
var _touch_block_until := 0
var _press_pos := Vector2.ZERO
var _press_moved := false
var _rev_for := 0.0
var _slowmo_until := 0


func _ready() -> void:
	_build_room()
	_rebuild()
	Game.changed.connect(_rebuild)
	Game.livery_moved.connect(_repaint_livery)
	set_process(true)


func set_active(active: bool) -> void:
	_active = active
	visible = active
	set_process(active)
	if _camera:
		_camera.current = active
	var env_node := get_node_or_null("WorldEnvironment") as WorldEnvironment
	if env_node:
		env_node.environment = _env if active else null


func frame_for_shot() -> void:
	# Fit the whole truck in the bay pane, then add about 10% so the nose is not cropped.
	_user_framed = false
	_fitted_truck = ""
	_fitted_aspect = 0.0
	_fit_to_truck()
	_dist_s = distance
	_user_framed = true
	_spin = false
	_hold = 999.0


func pose_ortho_side() -> void:
	# True side, no perspective. The painted profile is what the silhouette cannot show.
	yaw = PI * 0.5
	pitch = 0.0
	distance = 16.0
	_target = Vector3(0.0, 0.85, 0.0)
	_yaw_s = yaw
	_pitch_s = pitch
	_dist_s = distance
	_target_s = _target
	_user_framed = true
	_spin = false
	_hold = 999.0
	if _table:
		_table.rotation.y = 0.0
	if _camera:
		_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
		_camera.size = 7.6
	_apply_camera()


func pose_ortho_rear() -> void:
	# Straight at the tail, so gate width can be compared to the bed.
	yaw = PI
	pitch = 0.0
	distance = 14.0
	_target = Vector3(0.0, 0.9, 0.0)
	_yaw_s = yaw
	_pitch_s = pitch
	_dist_s = distance
	_target_s = _target
	_user_framed = true
	_spin = false
	_hold = 999.0
	if _table:
		_table.rotation.y = 0.0
	if _camera:
		_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
		_camera.size = 3.6
	_apply_camera()


func pose_ortho_top() -> void:
	# Overhead, but stay under the ceiling. A camera above y=12 looks at the roof slab.
	yaw = PI
	pitch = 1.02
	distance = 8.2
	_target = Vector3(0.0, 0.85, 0.0)
	_yaw_s = yaw
	_pitch_s = pitch
	_dist_s = distance
	_target_s = _target
	_user_framed = true
	_spin = false
	_hold = 999.0
	if _table:
		_table.rotation.y = 0.0
	if _camera:
		_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
		_camera.size = 7.0
	_apply_camera()


func pose(yaw_value: float, pitch_value: float, dist: float, table_yaw := 0.15, look_y := -1.0) -> void:
	if _camera:
		_camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	yaw = yaw_value
	pitch = pitch_value
	distance = dist
	_yaw_s = yaw_value
	_pitch_s = pitch_value
	_dist_s = dist
	if look_y >= 0.0:
		_target.y = look_y
	_target_s = _target
	_user_framed = true
	_spin = false
	_hold = 999.0
	if _table:
		_table.rotation.y = table_yaw
	_apply_camera()


func handle(event: InputEvent) -> void:
	if not _active:
		return
	if Game.livery_place and _place(event):
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			_touches[event.index] = event.position
			if event.index == 0:
				_press_pos = event.position
				_press_moved = false
			_hold = 1.3
		else:
			if event.index == 0 and not _press_moved and _touches.size() <= 1:
				_nudge()
			_touches.erase(event.index)
		# The browser also emits a pointermove for the same finger. Orbit once.
		_touch_block_until = Time.get_ticks_msec() + 120
	elif event is InputEventScreenDrag:
		if not _touches.has(event.index):
			_touches[event.index] = event.position
		_touch_block_until = Time.get_ticks_msec() + 120
		if _touches.size() >= 2:
			var before := _span()
			_touches[event.index] = event.position
			var after := _span()
			if before > 8.0 and after > 8.0:
				distance = clampf(distance * before / after, DIST_MIN, DIST_MAX)
				_user_framed = true
		else:
			var rel: Vector2 = event.position - _touches[event.index]
			_touches[event.index] = event.position
			if rel.length() > 8.0:
				_press_moved = true
			yaw -= rel.x * 0.007
			pitch = clampf(pitch - rel.y * 0.004, PITCH_MIN, PITCH_MAX)
			_user_framed = true
		_hold = 1.3
		_spin = false
	elif event is InputEventMouseMotion and (event.button_mask & MOUSE_BUTTON_MASK_LEFT) != 0:
		if OS.has_feature("web") and (not _touches.is_empty() or Time.get_ticks_msec() < _touch_block_until):
			return
		if event.relative.length() > 2.0:
			_press_moved = true
		yaw -= event.relative.x * 0.006
		pitch = clampf(pitch - event.relative.y * 0.0035, PITCH_MIN, PITCH_MAX)
		_hold = 1.3
		_spin = false
		_user_framed = true
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_press_pos = event.position
			_press_moved = false
		elif not _press_moved and event.position.distance_to(_press_pos) < 12.0:
			if OS.has_feature("web") and Time.get_ticks_msec() < _touch_block_until:
				pass
			else:
				_nudge()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			distance = clampf(distance - 0.55, DIST_MIN, DIST_MAX)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			distance = clampf(distance + 0.55, DIST_MIN, DIST_MAX)
		_user_framed = true


func _process(delta: float) -> void:
	if not _active:
		return
	if _rev_for > 0.0:
		_rev_for = maxf(0.0, _rev_for - delta)
		if _rev_for <= 0.0 and _truck and _truck.has_method("set_revving"):
			_truck.set_revving(false)
	if _slowmo_until > 0 and Time.get_ticks_msec() >= _slowmo_until:
		Engine.time_scale = 1.0
		_slowmo_until = 0
	_hold = maxf(0.0, _hold - delta)
	if _spin and _hold <= 0.0 and _table:
		_table.rotation.y += delta * 0.22
	_fit_fov()
	var damp := 1.0 - exp(-delta * 8.0)
	_yaw_s = lerp_angle(_yaw_s, yaw, damp)
	_pitch_s = lerpf(_pitch_s, pitch, damp)
	_dist_s = lerpf(_dist_s, distance, damp)
	_target_s = _target_s.lerp(_target, damp)
	_apply_camera()


func _repaint_livery() -> void:
	if _truck == null:
		return
	LiveryBake.repaint(_truck, Game.loadout())
	_signature = Game.signature()


func _place(event: InputEvent) -> bool:
	var dragging := false
	var pos := Vector2.ZERO
	if event is InputEventScreenDrag and event.index == 0:
		dragging = true
		pos = event.position
		_press_moved = true
	elif event is InputEventMouseMotion and (event.button_mask & MOUSE_BUTTON_MASK_LEFT) != 0:
		dragging = true
		pos = event.position
		_press_moved = true
	elif event is InputEventScreenTouch and event.pressed:
		_press_pos = event.position
		_press_moved = false
		return true
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		_press_pos = event.position
		_press_moved = false
		return true
	elif event is InputEventScreenTouch or (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT):
		return true
	if not dragging:
		return false
	var hit := _livery_hit(_view_pos(pos))
	if hit.is_empty():
		return true
	Game.livery_drop(str(hit["panel"]), float(hit["u"]), float(hit["v"]), str(hit["side"]))
	_hold = 1.3
	_spin = false
	return true


func _view_pos(local_pos: Vector2) -> Vector2:
	var vp := get_viewport()
	if vp == null:
		return local_pos
	var host := vp.get_parent() as Control
	if host == null or host.size.x < 2.0 or host.size.y < 2.0:
		return local_pos
	return Vector2(local_pos.x / host.size.x * float(vp.size.x), local_pos.y / host.size.y * float(vp.size.y))


func _livery_hit(screen: Vector2) -> Dictionary:
	if _camera == null:
		return {}
	var from := _camera.project_ray_origin(screen)
	var to := from + _camera.project_ray_normal(screen) * 80.0
	var space := get_world_3d().direct_space_state
	if space == null:
		return {}
	var query := PhysicsRayQueryParameters3D.create(from, to)
	query.collision_mask = 8
	var hit := space.intersect_ray(query)
	if hit.is_empty():
		return {}
	var root := _livery_root()
	if root == null:
		return {}
	var inv := root.global_transform.affine_inverse()
	var point: Vector3 = inv * hit["position"]
	var normal := (inv.basis * (hit["normal"] as Vector3)).normalized()
	return LiveryBake.describe_hit(root, point, normal)


func _livery_root() -> Node3D:
	if _truck == null:
		return null
	var found := _find_meta(_truck)
	return found


func _find_meta(node: Node) -> Node3D:
	if node is Node3D and node.has_meta("livery_root"):
		return node as Node3D
	for child in node.get_children():
		var found := _find_meta(child)
		if found:
			return found
	return null


func _rebuild() -> void:
	var sig := Game.signature()
	if sig == _signature and _truck != null:
		return
	_signature = sig
	if _table == null:
		return
	var existing := _table.get_node_or_null("Truck")
	if existing:
		_table.remove_child(existing)
		existing.free()
	_clear_debris()
	_truck = TruckBuilder.build(Game.truck_id, Game.loadout())
	_truck.name = "Truck"
	_table.add_child(_truck)
	_refresh_bay_sign()
	_fit_to_truck()


func _refresh_bay_sign() -> void:
	if _sign_brand == null or _sign_line == null:
		return
	var spec := Game.truck()
	_sign_brand.text = str(spec.get("brand", "")).to_upper()
	_sign_line.text = "%s  ·  SHOWROOM" % str(spec.get("model", "")).to_upper()


func current_stats() -> Dictionary:
	if _truck and _truck.has_meta("stats"):
		return _truck.get_meta("stats")
	return TruckStats.evaluate(Game.truck(), Game.loadout())


func revving() -> bool:
	return _truck != null and _truck.has_method("set_revving") and bool(_truck.get("revving"))


func nudge() -> void:
	_nudge()


func rev_burst() -> void:
	if _truck and _truck.has_method("set_revving"):
		_truck.set_revving(true)
		_rev_for = 1.8


func set_articulate(on: bool) -> void:
	if _truck and _truck.has_method("set_articulate"):
		_truck.set_articulate(on)


func toggle_tailgate() -> void:
	if _truck and _truck.has_method("toggle_tailgate"):
		_truck.toggle_tailgate()


func look_into_bed() -> void:
	var spec := Game.truck()
	var rear := -float(spec.get("wheelbase", 3.2)) * 0.5 - float(spec.get("rear_over", 0.8)) * 0.42
	_target = Vector3(0.12, float(spec.get("clearance", 0.26)) + 0.72, rear + 0.15)
	# A steep 3/4 from behind, so the bed floor and the tailgate opening both read.
	yaw = 0.46
	pitch = 1.12
	distance = clampf(4.1 + float(spec.get("rear_over", 0.8)) * 1.15, 4.6, 9.0)
	_spin = false
	_hold = 999.0
	_user_framed = true
	if _table:
		_table.rotation.y = 0.05


func focus_wheel(on: bool) -> void:
	if _truck and _truck.has_method("set_preview_spin"):
		_truck.set_preview_spin(on)
	if not on:
		return
	var spec := Game.truck()
	var tire := Catalog.part(str(Game.loadout().get("tire", "ti-hwy")))
	var radius := float(tire.get("look", {}).get("radius", 0.38))
	var local := Vector3(float(spec.get("track", 1.6)) * 0.5, radius, float(spec.get("wheelbase", 3.2)) * 0.5)
	_target = _table.global_transform * local if _table else local
	yaw = 1.35
	pitch = 0.42
	distance = 1.25
	_spin = false
	_hold = 999.0
	_user_framed = true


func reset_view() -> void:
	if _truck and _truck.has_method("set_preview_spin"):
		_truck.set_preview_spin(false)
	_user_framed = false
	_fitted_truck = ""
	_fitted_aspect = 0.0
	_fit_to_truck()
	_spin = true
	_hold = 2.2
	if _table:
		_table.rotation.y = 0.15


func open_tailgate(open: bool) -> void:
	if _truck and _truck.has_method("set_tailgate"):
		_truck.set_tailgate(open)


func orbit_stick(look: Vector2, zoom: float, delta: float) -> void:
	if not _active:
		return
	if look.length() > 0.08:
		yaw -= look.x * delta * 1.7
		pitch = clampf(pitch - look.y * delta * 1.1, PITCH_MIN, PITCH_MAX)
		_hold = 1.3
		_spin = false
		_user_framed = true
	if absf(zoom) > 0.05:
		distance = clampf(distance - zoom * delta * 4.0, DIST_MIN, DIST_MAX)
		_user_framed = true


func _nudge() -> void:
	if _truck and _truck.has_method("nudge"):
		_truck.nudge(1.0)
		_hold = 0.4


func _fit_to_truck() -> void:
	var spec := Game.truck()
	var id := str(spec.get("id", ""))
	var length := float(spec.get("wheelbase", 3.2)) + float(spec.get("front_over", 0.8)) + float(spec.get("rear_over", 0.8))
	var width := float(spec.get("width", 1.9))
	var height := float(spec.get("roof", 1.6)) + 0.55
	if _blob and _blob.mesh is PlaneMesh:
		(_blob.mesh as PlaneMesh).size = Vector2(width + 1.4, length + 1.1)
	var vp := get_viewport().get_visible_rect().size
	var aspect := vp.x / maxf(vp.y, 1.0)
	if id == _fitted_truck and absf(aspect - _fitted_aspect) < 0.04:
		return
	if _user_framed and id == _fitted_truck:
		return
	_fitted_truck = id
	_fitted_aspect = aspect
	_frame_truck(length, width, height, float(spec.get("clearance", 0.26)), float(spec.get("roof", 1.6)), aspect, true)


func _frame_truck(length: float, width: float, height: float, clearance: float, roof: float, aspect: float, snap: bool) -> void:
	# The 3D view is the area beside or above the bay panel. Fit the whole
	# truck inside that view, with margin, and sit the look target on the
	# body so a short portrait view does not crop the roof or the tires.
	var fov_v := deg_to_rad(_camera.fov if _camera else 34.0)
	var fov_h := 2.0 * atan(tan(fov_v * 0.5) * maxf(aspect, 0.35))
	var horiz := sqrt(length * length + width * width) * 0.58
	var vert := height * 0.58 + length * 0.08
	var margin := 1.18
	var dist_h := (horiz * margin) / maxf(tan(fov_h * 0.5), 0.2)
	var dist_v := (vert * margin) / maxf(tan(fov_v * 0.5), 0.2)
	distance = clampf(maxf(dist_h, dist_v), 8.5, 24.0)
	pitch = 0.16
	yaw = 0.98
	# Portrait viewports are the short band above the parts list. Bias the
	# target down a touch so the truck sits in the visible middle, not under
	# the top bar's shadow and not on the sheet edge.
	var drop := height * (0.06 if aspect < 1.05 else 0.0)
	_target = Vector3(0.0, clearance * 0.25 + roof * 0.4 - drop, -length * 0.03)
	if snap:
		_yaw_s = yaw
		_pitch_s = pitch
		_dist_s = distance
		_target_s = _target


func _contact_texture() -> Texture2D:
	var image := Image.create(128, 128, false, Image.FORMAT_RGBA8)
	for y in 128:
		for x in 128:
			var d := Vector2(float(x) - 63.5, float(y) - 63.5).length() / 64.0
			var alpha := clampf(1.0 - smoothstep(0.05, 1.0, d), 0.0, 1.0)
			alpha = alpha * alpha * 0.62
			image.set_pixel(x, y, Color(0, 0, 0, alpha))
	return ImageTexture.create_from_image(image)


func _build_room() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	var compat := MaterialsLib.compatibility_renderer()
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	# Compatibility is LDR and has no glow or clearcoat. Lift the studio so the
	# paint still has a highlight and chrome has something to reflect.
	env.tonemap_exposure = 0.90 if compat else 0.96
	env.ambient_light_energy = 1.35 if compat else 1.45
	env.background_energy_multiplier = 0.85 if compat else 0.7
	env.glow_enabled = not compat
	env.glow_intensity = 0.35
	env.glow_strength = 0.55
	env.glow_bloom = 0.12
	env.glow_hdr_threshold = 1.05
	var method := RenderingServer.get_current_rendering_method()
	# SSR is Forward+ only. Mobile (the phone build) and Compatibility have no screen reflections.
	env.ssr_enabled = method == "forward_plus"
	env.ssr_max_steps = 32
	env.ssr_fade_in = 0.15
	env.ssr_fade_out = 1.5
	env.ssr_depth_tolerance = 0.2
	# Godot 4.5 enables SSAO on Forward+ only. Mobile and Compatibility keep the
	# contact blob under the truck, which is what the phone and the web build use.
	env.ssao_enabled = method == "forward_plus"
	env.ssao_radius = 1.05
	env.ssao_intensity = 1.8
	env.ssao_power = 1.35
	env.ssao_detail = 0.45
	env.ssao_horizon = 0.12
	env.ssao_sharpness = 0.55
	env.ssao_light_affect = 0.35
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.08 if compat else 1.05
	env.adjustment_saturation = 1.08 if compat else 1.06
	var sky := Sky.new()
	var hdr := load("res://environment/studio.hdr")
	if hdr is Texture2D:
		var panorama := PanoramaSkyMaterial.new()
		panorama.panorama = hdr
		panorama.energy_multiplier = 1.25 if compat else 0.95
		sky.sky_material = panorama
	else:
		var fallback := ProceduralSkyMaterial.new()
		fallback.sky_top_color = Color(0.07, 0.08, 0.1)
		fallback.sky_horizon_color = Color(0.16, 0.14, 0.12)
		fallback.ground_bottom_color = Color(0.04, 0.04, 0.05)
		sky.sky_material = fallback
	env.sky = sky
	_env = env
	var world_env := WorldEnvironment.new()
	world_env.name = "WorldEnvironment"
	world_env.environment = env
	add_child(world_env)

	var concrete := load("res://environment/concrete.png") as Texture2D
	var floor := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(48, 48)
	floor.mesh = plane
	floor.material_override = MaterialsLib.concrete(concrete, 0.72, 0.02, Color(0.34, 0.35, 0.37))
	floor.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(floor)

	_table = Node3D.new()
	_table.name = "Turntable"
	add_child(_table)
	var disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 3.05
	cyl.bottom_radius = 3.05
	cyl.height = 0.04
	cyl.radial_segments = 64
	disc.mesh = cyl
	disc.position.y = 0.02
	var disc_mat := MaterialsLib.concrete(null, 0.62, 0.08, Color(0.26, 0.27, 0.29))
	disc.material_override = disc_mat
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_table.add_child(disc)
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 2.82
	torus.outer_radius = 3.02
	torus.rings = 48
	torus.ring_segments = 12
	ring.mesh = torus
	ring.position.y = 0.045
	var ring_mat := StandardMaterial3D.new()
	ring_mat.albedo_color = Color.html("#2a2c30")
	ring_mat.metallic = 0.04
	ring_mat.roughness = 0.82
	ring_mat.emission_enabled = false
	ring.material_override = ring_mat
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_table.add_child(ring)
	_blob = MeshInstance3D.new()
	var blob_mesh := PlaneMesh.new()
	blob_mesh.size = Vector2(2.4, 5.2)
	_blob.mesh = blob_mesh
	_blob.position.y = 0.05
	var blob_mat := StandardMaterial3D.new()
	blob_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	blob_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	blob_mat.albedo_color = Color(1, 1, 1, 1)
	blob_mat.albedo_texture = _contact_texture()
	blob_mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
	blob_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	blob_mat.disable_receive_shadows = true
	_blob.material_override = blob_mat
	_blob.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_table.add_child(_blob)

	var wall := MaterialsLib.concrete(null, 0.84, 0.03, Color(0.16, 0.165, 0.18))
	# Nose of the imported truck points down -Z, so the front-view backdrop is +Z.
	# The bay is wide enough that a pulled-back camera still sits inside the
	# walls. A tight box put the loosened framing outside the room.
	_box(Vector3(40, 12, 0.24), Vector3(0, 6, 18), wall)
	_box(Vector3(40, 12, 0.24), Vector3(0, 6, -18), wall)
	_box(Vector3(0.24, 12, 38), Vector3(-18, 6, 0.0), wall)
	_box(Vector3(0.24, 12, 38), Vector3(18, 6, 0.0), wall)
	_box(Vector3(40, 0.24, 38), Vector3(0, 12.1, 0.0), wall)
	_light_panel(Vector3(3.6, 0.08, 1.1), Vector3(0.0, 8.4, -0.6), Color(1, 0.96, 0.9), 0.38)
	_light_panel(Vector3(0.08, 2.4, 1.6), Vector3(14.5, 3.4, 2.2), Color(1.0, 0.78, 0.62), 0.85)
	_light_panel(Vector3(0.08, 2.2, 1.4), Vector3(-14.5, 3.6, -1.2), Color(0.72, 0.8, 1.0), 0.7)

	var title := Label3D.new()
	title.text = "THE BAY"
	title.font = load("res://fonts/Oswald.ttf")
	title.font_size = 128
	title.pixel_size = 0.005
	title.modulate = Color.html("#f3efe6")
	title.outline_size = 0
	title.position = Vector3(0, 3.25, -6.18)
	title.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	add_child(title)
	var sub := Label3D.new()
	sub.text = "KOIFLAME"
	sub.font = load("res://fonts/Figtree-SemiBold.ttf")
	sub.font_size = 64
	sub.pixel_size = 0.004
	sub.modulate = Color.html("#ff8a3d")
	sub.position = Vector3(0, 2.62, -6.18)
	sub.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	add_child(sub)
	var poster := MeshInstance3D.new()
	poster.name = "BaySign"
	var poster_mesh := QuadMesh.new()
	poster_mesh.size = Vector2(2.2, 0.62)
	poster.mesh = poster_mesh
	poster.position = Vector3(-4.6, 1.85, -6.18)
	var poster_mat := StandardMaterial3D.new()
	poster_mat.albedo_color = Color.html("#14161c")
	poster_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	poster_mat.roughness = 0.6
	poster_mat.emission_enabled = true
	poster_mat.emission = Color.html("#14161c")
	poster_mat.emission_energy_multiplier = 0.15
	poster.material_override = poster_mat
	poster.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(poster)
	var frame := MeshInstance3D.new()
	var frame_mesh := QuadMesh.new()
	frame_mesh.size = Vector2(2.28, 0.7)
	frame.mesh = frame_mesh
	frame.position = Vector3(0, 0, -0.01)
	var frame_mat := StandardMaterial3D.new()
	frame_mat.albedo_color = Color.html("#c9844a")
	frame_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	frame_mat.roughness = 0.55
	frame.material_override = frame_mat
	frame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	poster.add_child(frame)
	_sign_brand = Label3D.new()
	_sign_brand.name = "BayBrand"
	_sign_brand.font = load("res://fonts/Oswald.ttf")
	_sign_brand.font_size = 72
	_sign_brand.pixel_size = 0.0034
	_sign_brand.modulate = Color.html("#f3efe6")
	_sign_brand.outline_size = 0
	_sign_brand.position = Vector3(0, 0.08, 0.02)
	_sign_brand.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_sign_brand.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	poster.add_child(_sign_brand)
	_sign_line = Label3D.new()
	_sign_line.name = "BayLine"
	_sign_line.font = load("res://fonts/Figtree-SemiBold.ttf")
	_sign_line.font_size = 32
	_sign_line.pixel_size = 0.0032
	_sign_line.modulate = Color.html("#e07a32")
	_sign_line.outline_size = 0
	_sign_line.position = Vector3(0, -0.14, 0.02)
	_sign_line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_sign_line.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	poster.add_child(_sign_line)
	_refresh_bay_sign()

	var cabinet := MeshInstance3D.new()
	var cab := BoxMesh.new()
	cab.size = Vector3(0.72, 1.05, 0.42)
	cabinet.mesh = cab
	# Far corner, off every capture sightline. The old spot sat in front of the rear cameras.
	cabinet.position = Vector3(-14.2, 0.52, 13.2)
	var cab_mat := StandardMaterial3D.new()
	cab_mat.albedo_color = Color.html("#2a241e")
	cab_mat.roughness = 0.62
	cabinet.material_override = cab_mat
	add_child(cabinet)

	# Key light is off to the side. A head-on key is what clipped the old windshield.
	# Matched key and fill so the shadow side stays the same paint, not a black panel.
	_sun(Vector3(6.2, 3.2, 3.4), Vector3(0, 0.9, 0.1), Color(1.0, 0.97, 0.92), 0.85 if compat else 0.75, true)
	_sun(Vector3(-6.4, 2.8, 2.8), Vector3(0, 0.95, 0), Color(0.96, 0.97, 1.0), 1.55 if compat else 1.25, false)
	_sun(Vector3(0.2, 2.4, -7.0), Vector3(0, 1.05, 0.3), Color(1.0, 0.96, 0.9), 0.7 if compat else 0.55, false)
	_spot(Vector3(0.0, 7.6, 0.2), Vector3(0, 0.8, 0.1), Color(1, 0.98, 0.94), 0.12 if compat else 0.16)
	var probe := ReflectionProbe.new()
	probe.size = Vector3(14, 7, 14)
	probe.origin_offset = Vector3(0, 1.8, 0)
	probe.intensity = 0.9 if compat else 0.75
	probe.interior = true
	probe.box_projection = true
	probe.enable_shadows = false
	probe.update_mode = ReflectionProbe.UPDATE_ONCE
	probe.max_distance = 16.0
	add_child(probe)

	var floor_body := StaticBody3D.new()
	floor_body.name = "FloorBody"
	var floor_shape := CollisionShape3D.new()
	var floor_box := BoxShape3D.new()
	floor_box.size = Vector3(18, 0.2, 18)
	floor_shape.shape = floor_box
	floor_shape.position = Vector3(0, -0.1, 0)
	floor_body.add_child(floor_shape)
	add_child(floor_body)

	_camera = Camera3D.new()
	_camera.name = "Camera"
	_camera.current = true
	_camera.fov = 32.0
	_camera.near = 0.08
	_camera.far = 50.0
	add_child(_camera)
	_apply_camera()


func _box(size: Vector3, pos: Vector3, mat: Material) -> void:
	var node := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	node.mesh = mesh
	node.position = pos
	node.material_override = mat
	add_child(node)


func _light_panel(size: Vector3, pos: Vector3, color: Color, energy: float) -> void:
	var node := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	node.mesh = mesh
	node.position = pos
	node.material_override = MaterialsLib.emissive(color, energy)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)


func _sun(from: Vector3, to: Vector3, color: Color, energy: float, shadows: bool) -> void:
	var light := DirectionalLight3D.new()
	light.light_color = color
	light.light_energy = energy
	light.shadow_enabled = shadows
	if shadows:
		light.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
		light.directional_shadow_blend_splits = true
		light.directional_shadow_max_distance = 16.0
		light.directional_shadow_fade_start = 0.86
		light.shadow_bias = 0.025
		light.shadow_normal_bias = 0.65
		light.shadow_blur = 1.35
		light.light_angular_distance = 0.65
	add_child(light)
	light.look_at_from_position(from, to, Vector3.UP)


func _spot(from: Vector3, to: Vector3, color: Color, energy: float) -> void:
	var light := SpotLight3D.new()
	light.light_color = color
	light.light_energy = energy
	light.spot_range = 12.0
	light.spot_angle = 42.0
	light.spot_attenuation = 0.7
	light.shadow_enabled = false
	add_child(light)
	light.look_at_from_position(from, to, Vector3.UP)


func _fit_fov() -> void:
	if _camera == null:
		return
	var vp := get_viewport().get_visible_rect().size
	if vp.y < 2.0:
		return
	var aspect := vp.x / maxf(vp.y, 1.0)
	if aspect > 1.35:
		_camera.fov = 30.0
	elif aspect > 1.05:
		_camera.fov = 32.0
	else:
		_camera.fov = 34.0
	if not _user_framed and absf(aspect - _fitted_aspect) > 0.08:
		_fitted_aspect = 0.0
		_fit_to_truck()


func _apply_camera() -> void:
	if _camera == null:
		return
	var planar := cos(_pitch_s) * _dist_s
	var eye := _target_s + Vector3(sin(_yaw_s) * planar, sin(_pitch_s) * _dist_s, cos(_yaw_s) * planar)
	# The bay walls sit at ±18 and the ceiling at y=12. A camera outside that box frames the wall.
	eye.x = clampf(eye.x, -15.0, 15.0)
	eye.y = clampf(eye.y, 0.45, 10.2)
	eye.z = clampf(eye.z, -15.0, 15.0)
	_camera.global_position = eye
	if eye.distance_to(_target_s) > 0.05:
		_camera.look_at(_target_s, Vector3.UP)
	# Fill from the camera side so a vertical door is the same paint as the roof.
	if _cam_fill == null:
		_cam_fill = DirectionalLight3D.new()
		_cam_fill.name = "CameraFill"
		_cam_fill.light_color = Color(0.94, 0.95, 1.0)
		_cam_fill.light_energy = 0.35 if RenderingServer.get_current_rendering_method() != "gl_compatibility" else 0.7
		_cam_fill.shadow_enabled = false
		add_child(_cam_fill)
	_cam_fill.look_at_from_position(eye.lerp(_target_s, 0.15) + Vector3(0, 0.6, 0), _target_s, Vector3.UP)


func truck_framed() -> String:
	# Empty string means the truck's bounds overlap the 3D view. A wall-only shot fails.
	if _truck == null or _camera == null:
		return "no truck"
	var box := _world_aabb(_truck)
	if box.size.length() < 0.4:
		return "truck bounds are empty"
	var vp := _camera.get_viewport().get_visible_rect().size
	if vp.x < 8.0 or vp.y < 8.0:
		return "viewport is empty"
	var min_s := Vector2(1.0e9, 1.0e9)
	var max_s := Vector2(-1.0e9, -1.0e9)
	var ahead := 0
	for corner in _aabb_corners(box):
		if _camera.is_position_behind(corner):
			continue
		ahead += 1
		var point := _camera.unproject_position(corner)
		min_s.x = minf(min_s.x, point.x)
		min_s.y = minf(min_s.y, point.y)
		max_s.x = maxf(max_s.x, point.x)
		max_s.y = maxf(max_s.y, point.y)
	if ahead < 1:
		return "truck is behind the camera"
	var overlap_x := minf(max_s.x, vp.x) - maxf(min_s.x, 0.0)
	var overlap_y := minf(max_s.y, vp.y) - maxf(min_s.y, 0.0)
	if overlap_x < vp.x * 0.16 or overlap_y < vp.y * 0.16:
		return "truck bbox off screen overlap %s %s viewport %s" % [overlap_x, overlap_y, vp]
	return ""


func _world_aabb(node: Node) -> AABB:
	var box := AABB()
	var has := false
	if node is VisualInstance3D:
		var inst := node as VisualInstance3D
		var world := inst.global_transform * inst.get_aabb()
		box = world
		has = world.size.length() > 0.001
	for child in node.get_children():
		var child_box := _world_aabb(child)
		if child_box.size.length() < 0.001:
			continue
		if not has:
			box = child_box
			has = true
		else:
			box = box.merge(child_box)
	return box if has else AABB()


func _aabb_corners(box: AABB) -> Array:
	var p := box.position
	var s := box.size
	return [
		p,
		p + Vector3(s.x, 0, 0),
		p + Vector3(0, s.y, 0),
		p + Vector3(0, 0, s.z),
		p + Vector3(s.x, s.y, 0),
		p + Vector3(s.x, 0, s.z),
		p + Vector3(0, s.y, s.z),
		p + s,
	]


func crash_test(speed_mps: float) -> void:
	_spin = false
	_hold = 999.0
	if _truck == null:
		return
	var damage := _truck.get_node_or_null("Damage") as DamageBody
	if damage == null:
		return
	var spec := Game.truck()
	var nose := Vector3(0.05, float(spec.get("clearance", 0.26)) + 0.55, float(spec.get("wheelbase", 3.2)) * 0.5 + float(spec.get("front_over", 0.8)) - 0.05)
	var point := _truck.global_transform * nose
	var into := Vector3(0, 0.05, -1).normalized()
	var direction := (_truck.global_transform.basis * into).normalized()
	_place_barrier(nose + Vector3(0, 0.1, 0.35))
	Engine.time_scale = 0.32
	_slowmo_until = Time.get_ticks_msec() + 1400
	damage.impact(point, direction, speed_mps, true)
	Game.record_impact(nose, into, speed_mps)
	_speak("crunch" if speed_mps > 12.0 else "metal", point, speed_mps)
	if speed_mps > 11.0:
		_speak("glass", point, speed_mps)
	if _truck.has_method("nudge"):
		_truck.nudge(clampf(speed_mps / 14.0, 0.4, 1.6))


func _place_barrier(local_pos: Vector3) -> void:
	if _table == null:
		return
	var old := _table.get_node_or_null("CrashBarrier")
	if old:
		old.queue_free()
	var barrier := MeshInstance3D.new()
	barrier.name = "CrashBarrier"
	var box := BoxMesh.new()
	box.size = Vector3(2.4, 0.9, 0.35)
	barrier.mesh = box
	barrier.position = local_pos
	barrier.material_override = MaterialsLib.concrete(null, 0.86, 0.02, Color(0.72, 0.42, 0.22))
	_table.add_child(barrier)
	var body := StaticBody3D.new()
	var shape := CollisionShape3D.new()
	var col := BoxShape3D.new()
	col.size = box.size
	shape.shape = col
	body.add_child(shape)
	barrier.add_child(body)


func _speak(kind: String, point: Vector3, speed: float) -> void:
	var host := get_tree().get_first_node_in_group("sfx")
	if host and host.has_method("impact"):
		host.impact(kind, point, speed, self)


func _clear_debris() -> void:
	if get_tree() == null:
		return
	for node in get_tree().get_nodes_in_group("bay_debris"):
		if is_instance_valid(node):
			node.queue_free()


func _span() -> float:
	var pts: Array = _touches.values()
	if pts.size() < 2:
		return 0.0
	return (pts[0] as Vector2).distance_to(pts[1])
