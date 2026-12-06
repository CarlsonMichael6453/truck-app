class_name LotWorld
extends Node3D

## Night meetup lot. Arcade driving uses the truck's power, mass, and grip.
## Remote trucks interpolate. Likes last for the session only.

signal status_changed(text: String)
signal roster_changed
signal featured_changed(id: String, who: String)

const STAGE := Vector3(-8.0, 0.0, 2.0)
const STAGE_R := 3.4
const EMOTES := [
	{"id": "nice", "label": "Nice build!"},
	{"id": "wheels", "label": "Love the wheels"},
	{"id": "race", "label": "Race?"},
	{"id": "gg", "label": "GG"},
	{"id": "follow", "label": "Follow me"},
	{"id": "wave", "label": "Wave"},
	{"id": "thumb", "label": "Thumbs up"},
	{"id": "fire", "label": "Fire"},
]

var active := false
var touch_throttle := 0.0
var touch_steer := 0.0
var session: LotSession
var likes := {}
var reported := {}

var _env: Environment
var _camera: Camera3D
var _rig: Node3D
var _yaw := 0.2
var _speed := 0.0
var _steer := 0.0
var _cam_yaw := 0.4
var _cam_pitch := 0.42
var _cam_dist := 8.5
var _rev := 0.0
var _flash := 0.0
var _emote := ""
var _emote_t := 0.0
var _signature := ""
var _remotes := {}
var _stage_light: SpotLight3D
var _head_light: SpotLight3D
var _bubble: Label3D
var _nameplate: Label3D
var _drag := false
var hold_camera := false


func _ready() -> void:
	_build_lot()
	session = LotSession.new()
	session.name = "Session"
	add_child(session)
	session.status_changed.connect(func(text): status_changed.emit(text))
	session.peer_pose.connect(_on_pose)
	session.peer_build.connect(_on_build)
	session.peer_event.connect(_on_event)
	session.peer_left.connect(_on_left)
	session.room_changed.connect(func(_room, _count): roster_changed.emit())
	set_active(false)


func set_active(on: bool) -> void:
	if on == active:
		visible = on
		if _camera:
			_camera.current = on
		return
	active = on
	visible = on
	set_process(on)
	if _camera:
		_camera.current = on
	var env_node := get_node_or_null("WorldEnvironment") as WorldEnvironment
	if env_node:
		env_node.environment = _env if on else null
	if on:
		_spawn_local()
		var blob := LotBuild.encode(Game.truck_id, Game.loadout())
		_signature = Game.signature()
		session.start(LotSocial.display_name(), blob)
	else:
		session.stop()
		_clear_remotes()


func refresh_build() -> void:
	if not active:
		return
	var sig := Game.signature()
	if sig == _signature:
		return
	_signature = sig
	_spawn_local()
	session.set_build(LotBuild.encode(Game.truck_id, Game.loadout()))


func roster() -> Array:
	var rows: Array = []
	for id in _remotes.keys():
		var remote: Dictionary = _remotes[id]
		rows.append({
			"id": id,
			"name": str(remote.get("name", "Driver")),
			"likes": int(likes.get(id, 0)),
			"reported": reported.has(id),
			"blocked": LotSocial.is_blocked(id),
		})
	return rows


func like(id: String) -> void:
	if id == "" or id == session.player_id or not _remotes.has(id):
		return
	var mine: Dictionary = likes.get("_mine", {})
	if mine.has(id):
		return
	mine[id] = true
	likes["_mine"] = mine
	likes[id] = int(likes.get(id, 0)) + 1
	session.send_event("like", {"t": id})
	_refresh_plate(id)
	roster_changed.emit()


func block(id: String) -> void:
	if id == "" or not _remotes.has(id):
		return
	LotSocial.block(id)
	_drop_remote(id)
	roster_changed.emit()


func report(id: String) -> void:
	if id == "" or not _remotes.has(id) or reported.has(id):
		return
	var remote: Dictionary = _remotes[id]
	LotSocial.report(id, str(remote.get("name", "Driver")))
	reported[id] = true
	roster_changed.emit()


func emote(id: String) -> void:
	var label := ""
	for entry in EMOTES:
		if str(entry["id"]) == id:
			label = str(entry["label"])
	if label == "":
		return
	_show_bubble(label)
	session.send_event("emote", {"m": id})


func horn() -> void:
	var host := get_tree().get_first_node_in_group("sfx") if get_tree() else null
	if host and host.has_method("horn_for"):
		host.horn_for(Game.truck_id)
	session.send_event("horn", {})


func flash() -> void:
	_flash = 0.35
	session.send_event("flash", {})


func rev() -> void:
	_rev = 0.7
	if _rig is SuspensionRig:
		(_rig as SuspensionRig).set_revving(true)
	var host := get_tree().get_first_node_in_group("sfx") if get_tree() else null
	if host and host.has_method("play"):
		host.play("rev", 0.9)
	session.send_event("rev", {})


func seed_showcase() -> void:
	var a := {
		"paint": "sea", "finish": "metallic", "wheel": "wh-blade", "tire": "ti-mud",
		"lift": "lf-4", "bumper": "bp-pre", "light": "lt-dual", "exhaust": "ex-stack",
		"spoiler": "sp-wing", "wrap": "wr-circuit", "decal": "dc-none",
		"livery": {"layers": [LiveryCatalog.make_layer("lv-st-dual")]},
	}
	var b := Catalog.starter_loadout(Catalog.truck("ashfall-cairn"))
	b["paint"] = "sand"
	b["bumper"] = "bp-winch"
	b["wheel"] = "wh-bead"
	_add_remote("show-a", "Copper Wren", LotBuild.encode("kestrel-talon", a))
	_add_remote("show-b", "Dune Scout", LotBuild.encode("ashfall-cairn", b))
	var truck_a: Node3D = _remotes["show-a"]["truck"]
	truck_a.position = Vector3(4.2, 0.0, -6.5)
	truck_a.rotation.y = 0.4
	var truck_b: Node3D = _remotes["show-b"]["truck"]
	truck_b.position = STAGE
	truck_b.rotation.y = -0.6
	likes["show-b"] = 3
	_refresh_plate("show-b")
	featured_changed.emit("show-b", "Dune Scout")
	if _stage_light:
		_stage_light.light_energy = 8.0


func handle_drag(event: InputEvent) -> void:
	if not active:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_drag = event.pressed
	elif event is InputEventMouseMotion and _drag:
		_cam_yaw -= event.relative.x * 0.006
		_cam_pitch = clampf(_cam_pitch - event.relative.y * 0.003, 0.15, 1.05)
	elif event is InputEventScreenDrag:
		_cam_yaw -= event.relative.x * 0.007
		_cam_pitch = clampf(_cam_pitch - event.relative.y * 0.004, 0.15, 1.05)


func _process(delta: float) -> void:
	if not active or _rig == null:
		return
	_drive(delta)
	_animate_local(delta)
	_follow_camera(delta)
	_sync_pose()
	_step_remotes(delta)
	if _rev > 0.0:
		_rev = maxf(0.0, _rev - delta)
		if _rev == 0.0 and _rig is SuspensionRig:
			(_rig as SuspensionRig).set_revving(false)
	if _flash > 0.0:
		_flash = maxf(0.0, _flash - delta)
	if _head_light:
		_head_light.light_energy = 6.0 if _flash > 0.0 else 1.4
	if _emote_t > 0.0:
		_emote_t -= delta
		if _bubble:
			_bubble.visible = _emote_t > 0.0


func _drive(delta: float) -> void:
	var throttle := touch_throttle
	var steer_in := touch_steer
	if Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
		throttle += 1.0
	if Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
		throttle -= 1.0
	if Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
		steer_in -= 1.0
	if Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
		steer_in += 1.0
	var pads := Input.get_connected_joypads()
	if not pads.is_empty():
		var pad := int(pads[0])
		throttle += Input.get_joy_axis(pad, JOY_AXIS_TRIGGER_RIGHT)
		throttle -= Input.get_joy_axis(pad, JOY_AXIS_TRIGGER_LEFT)
		steer_in += Input.get_joy_axis(pad, JOY_AXIS_LEFT_X)
	throttle = clampf(throttle, -1.0, 1.0)
	steer_in = clampf(steer_in, -1.0, 1.0)
	var stats: Dictionary = _rig.get_meta("stats", {})
	var power := float(stats.get("power", 300.0))
	var mass := maxf(900.0, float(stats.get("mass", 2100.0)))
	var grip := float(stats.get("grip", 1.0))
	var accel := power / mass * 18.0
	var drive := throttle * accel
	if throttle < -0.05 and _speed > 0.6:
		drive = throttle * (10.0 + grip * 6.0)
	_speed += (drive - _speed * 0.42) * delta
	_speed = clampf(_speed, -6.5, 16.0 + power / 80.0)
	_steer = lerpf(_steer, steer_in, 1.0 - exp(-delta * 8.0))
	if absf(_speed) > 0.15:
		_yaw += _steer * clampf(_speed, -10.0, 10.0) * (0.22 + grip * 0.08) * delta
	var step := Vector3(sin(_yaw), 0.0, cos(_yaw)) * _speed * delta
	_rig.position += step
	_rig.position.x = clampf(_rig.position.x, -22.0, 22.0)
	_rig.position.z = clampf(_rig.position.z, -16.0, 16.0)
	_rig.position.y = _height(_rig.position.x, _rig.position.z)
	_rig.rotation.y = _yaw
	var on_stage := _rig.position.distance_to(STAGE) < STAGE_R and absf(_speed) < 1.6
	if _stage_light:
		_stage_light.light_energy = 9.0 if on_stage else 3.2
	if on_stage:
		featured_changed.emit(session.player_id, LotSocial.display_name())


func _height(x: float, z: float) -> float:
	if x > 9.0 and x < 15.5 and absf(z - 6.0) < 2.4:
		return clampf((x - 9.0) / 6.5, 0.0, 1.0) * 0.62
	return 0.02


func _animate_local(delta: float) -> void:
	if _rig is SuspensionRig:
		var rig := _rig as SuspensionRig
		rig.preview_spin = absf(_speed) > 0.4
		for spin in rig.get_meta("spins", []):
			if spin is Node3D:
				var sign := float((spin as Node3D).get_meta("spin_sign", 1.0))
				(spin as Node3D).rotate_x(_speed * delta * 1.6 * sign)


func _follow_camera(delta: float) -> void:
	if hold_camera or _camera == null or _rig == null:
		return
	var look := Input.get_vector("camera_left", "camera_right", "camera_up", "camera_down")
	_cam_yaw -= look.x * delta * 1.4
	_cam_pitch = clampf(_cam_pitch + look.y * delta * 0.8, 0.15, 1.05)
	var focus := _rig.position + Vector3(0.0, 1.15, 0.0)
	var orbit := _yaw + PI + _cam_yaw
	var pos := focus + Vector3(sin(orbit) * _cam_dist, 1.2 + _cam_pitch * 3.2, cos(orbit) * _cam_dist)
	pos.y = maxf(pos.y, _height(pos.x, pos.z) + 0.8)
	_camera.position = _camera.position.lerp(pos, 1.0 - exp(-delta * 6.0))
	_camera.look_at(focus, Vector3.UP)


func _sync_pose() -> void:
	if session == null or not session.connected:
		return
	session.send_pose({
		"x": _rig.position.x,
		"z": _rig.position.z,
		"yaw": _yaw,
		"spd": _speed,
		"t": Time.get_ticks_msec() / 1000.0,
	})


func _step_remotes(delta: float) -> void:
	var now := Time.get_ticks_msec() / 1000.0
	for id in _remotes.keys():
		var remote: Dictionary = _remotes[id]
		var truck := remote.get("truck") as Node3D
		if truck == null:
			continue
		var stamps: Array = remote.get("stamps", [])
		if stamps.is_empty():
			continue
		var pose := LotMotion.sample(stamps, now)
		if pose.is_empty():
			continue
		var target := Vector3(float(pose["x"]), _height(float(pose["x"]), float(pose["z"])), float(pose["z"]))
		truck.position = truck.position.lerp(target, 1.0 - exp(-delta * 10.0))
		var yaw := float(pose["yaw"])
		truck.rotation.y = lerp_angle(truck.rotation.y, yaw, 1.0 - exp(-delta * 8.0))
		var spd := float(pose.get("spd", 0.0))
		var rig := truck as SuspensionRig
		if rig:
			rig.preview_spin = absf(spd) > 0.4
		if truck.position.distance_to(STAGE) < STAGE_R and absf(spd) < 1.6:
			featured_changed.emit(id, str(remote.get("name", "Driver")))
		var bubble := remote.get("bubble") as Label3D
		var until := float(remote.get("bubble_until", 0.0))
		if bubble:
			bubble.visible = until > now


func _spawn_local() -> void:
	if _rig:
		_rig.queue_free()
		_rig = null
	var built := TruckBuilder.build(Game.truck_id, Game.loadout())
	built.position = Vector3(0.0, 0.02, 8.0)
	add_child(built)
	_rig = built
	_head_light = SpotLight3D.new()
	_head_light.light_color = Color(1.0, 0.93, 0.8)
	_head_light.light_energy = 1.4
	_head_light.spot_range = 18.0
	_head_light.spot_angle = 28.0
	_head_light.position = Vector3(0.0, 0.7, 1.4)
	_head_light.rotation.x = deg_to_rad(-12.0)
	_rig.add_child(_head_light)
	_nameplate = _plate(LotSocial.display_name(), 0)
	_rig.add_child(_nameplate)
	_bubble = _plate("", 0)
	_bubble.visible = false
	_bubble.position = Vector3(0.0, 2.6, 0.0)
	_rig.add_child(_bubble)


func _add_remote(id: String, who: String, blob: String) -> void:
	if LotSocial.is_blocked(id):
		return
	var decoded := LotBuild.decode(blob)
	if _remotes.has(id):
		var old: Node = _remotes[id].get("truck")
		if old:
			old.queue_free()
	var truck := TruckBuilder.build(str(decoded["truck_id"]), decoded["loadout"], false)
	add_child(truck)
	var plate := _plate(who, int(likes.get(id, 0)))
	truck.add_child(plate)
	var bubble := _plate("", 0)
	bubble.visible = false
	bubble.position = Vector3(0.0, 2.6, 0.0)
	truck.add_child(bubble)
	var keep: Array = []
	if _remotes.has(id):
		keep = _remotes[id].get("stamps", [])
	_remotes[id] = {
		"name": who, "truck": truck, "blob": blob, "stamps": keep,
		"plate": plate, "bubble": bubble, "bubble_until": 0.0, "truck_id": decoded["truck_id"],
	}
	roster_changed.emit()


func _on_pose(id: String, pose: Dictionary) -> void:
	if not _remotes.has(id):
		return
	var remote: Dictionary = _remotes[id]
	var stamps: Array = remote.get("stamps", [])
	var stamp := {
		"t": float(pose.get("t", Time.get_ticks_msec() / 1000.0)),
		"x": float(pose.get("x", 0.0)),
		"z": float(pose.get("z", 0.0)),
		"yaw": float(pose.get("yaw", 0.0)),
		"spd": float(pose.get("spd", 0.0)),
	}
	stamps.append(stamp)
	if stamps.size() > 24:
		stamps = stamps.slice(stamps.size() - 24)
	remote["stamps"] = stamps
	_remotes[id] = remote


func _on_build(id: String, blob: String, who: String) -> void:
	if LotSocial.is_blocked(id):
		return
	_add_remote(id, who, blob)


func _on_event(id: String, event_name: String, data: Dictionary) -> void:
	if event_name == "like":
		var target := str(data.get("t", ""))
		if target == session.player_id:
			likes["self"] = int(likes.get("self", 0)) + 1
			if _nameplate:
				_nameplate.text = "%s   %d" % [LotSocial.display_name(), int(likes["self"])]
		elif _remotes.has(target):
			likes[target] = int(likes.get(target, 0)) + 1
			_refresh_plate(target)
		roster_changed.emit()
		return
	if not _remotes.has(id):
		return
	var remote: Dictionary = _remotes[id]
	if event_name == "horn":
		var host := get_tree().get_first_node_in_group("sfx") if get_tree() else null
		if host and host.has_method("horn_for"):
			host.horn_for(str(remote.get("truck_id", "")))
	elif event_name == "emote":
		var label := str(data.get("m", ""))
		for entry in EMOTES:
			if str(entry["id"]) == label:
				label = str(entry["label"])
		var bubble := remote.get("bubble") as Label3D
		if bubble:
			bubble.text = label
			bubble.visible = true
		remote["bubble_until"] = Time.get_ticks_msec() / 1000.0 + 3.4
		_remotes[id] = remote
	elif event_name == "flash":
		var truck := remote.get("truck") as Node3D
		if truck:
			var lamp := truck.get_node_or_null("HeadFlash") as SpotLight3D
			if lamp == null:
				lamp = SpotLight3D.new()
				lamp.name = "HeadFlash"
				lamp.light_energy = 0.0
				lamp.position = Vector3(0, 0.7, 1.2)
				truck.add_child(lamp)
			lamp.light_energy = 5.0
			var tween := create_tween()
			tween.tween_property(lamp, "light_energy", 0.0, 0.35)


func _on_left(id: String) -> void:
	_drop_remote(id)


func _drop_remote(id: String) -> void:
	if not _remotes.has(id):
		return
	var truck: Node = _remotes[id].get("truck")
	if truck:
		truck.queue_free()
	_remotes.erase(id)


func _clear_remotes() -> void:
	for id in _remotes.keys():
		_drop_remote(id)
	_remotes.clear()


func _refresh_plate(id: String) -> void:
	if not _remotes.has(id):
		return
	var plate := _remotes[id].get("plate") as Label3D
	if plate:
		var count := int(likes.get(id, 0))
		var who := str(_remotes[id].get("name", "Driver"))
		plate.text = who if count == 0 else "%s   %d" % [who, count]


func _show_bubble(label: String) -> void:
	_emote = label
	_emote_t = 3.4
	if _bubble:
		_bubble.text = label
		_bubble.visible = true


func _plate(text: String, count: int) -> Label3D:
	var label := Label3D.new()
	label.text = text if count <= 0 else "%s   %d" % [text, count]
	label.font = load("res://fonts/Oswald.ttf")
	label.font_size = 48
	label.pixel_size = 0.012
	label.modulate = Color("f3efe6")
	label.outline_size = 8
	label.outline_modulate = Color(0, 0, 0, 0.85)
	label.position = Vector3(0.0, 2.15, 0.0)
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return label


func _build_lot() -> void:
	var compat := MaterialsLib.compatibility_renderer()
	_env = Environment.new()
	_env.background_mode = Environment.BG_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_env.ambient_light_color = Color(0.09, 0.11, 0.16)
	_env.ambient_light_energy = 0.55 if compat else 0.35
	_env.tonemap_mode = Environment.TONE_MAPPER_ACES
	_env.tonemap_exposure = 1.15 if compat else 0.92
	_env.fog_enabled = true
	_env.fog_light_color = Color(0.08, 0.09, 0.12)
	_env.fog_density = 0.012
	_env.glow_enabled = not compat
	_env.glow_intensity = 0.35
	_env.glow_hdr_threshold = 1.05
	var sky := Sky.new()
	var mat := ProceduralSkyMaterial.new()
	mat.sky_top_color = Color(0.02, 0.03, 0.06)
	mat.sky_horizon_color = Color(0.16, 0.1, 0.08)
	mat.ground_bottom_color = Color(0.03, 0.03, 0.04)
	mat.ground_horizon_color = Color(0.08, 0.07, 0.06)
	sky.sky_material = mat
	_env.sky = sky
	var world_env := WorldEnvironment.new()
	world_env.environment = null
	add_child(world_env)

	var asphalt := StandardMaterial3D.new()
	asphalt.albedo_color = Color("1c1f27")
	asphalt.roughness = 0.92
	var ground := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(48, 36)
	ground.mesh = plane
	ground.material_override = asphalt
	add_child(ground)

	var paint := StandardMaterial3D.new()
	paint.albedo_color = Color("f3efe6")
	paint.roughness = 0.7
	for i in 8:
		_box(Vector3(-14.0 + i * 3.3, 0.03, -12.5), Vector3(2.4, 0.02, 0.08), paint)
		_box(Vector3(-14.0 + i * 3.3, 0.03, 12.5), Vector3(2.4, 0.02, 0.08), paint)
	var curb := StandardMaterial3D.new()
	curb.albedo_color = Color("2a313c")
	_box(Vector3(0, 0.18, -16.2), Vector3(46, 0.36, 0.4), curb)
	_box(Vector3(0, 0.18, 16.2), Vector3(46, 0.36, 0.4), curb)
	_box(Vector3(-22.2, 0.18, 0), Vector3(0.4, 0.36, 32), curb)
	_box(Vector3(22.2, 0.18, 0), Vector3(0.4, 0.36, 32), curb)

	var ramp_mat := StandardMaterial3D.new()
	ramp_mat.albedo_color = Color("3a332c")
	ramp_mat.roughness = 0.8
	var ramp := MeshInstance3D.new()
	var ramp_mesh := BoxMesh.new()
	ramp_mesh.size = Vector3(6.6, 0.12, 4.6)
	ramp.mesh = ramp_mesh
	ramp.material_override = ramp_mat
	ramp.position = Vector3(12.2, 0.28, 6.0)
	ramp.rotation.z = deg_to_rad(-5.4)
	add_child(ramp)

	var stage_mat := StandardMaterial3D.new()
	stage_mat.albedo_color = Color("c4622d")
	stage_mat.emission_enabled = true
	stage_mat.emission = Color("ff8a3d")
	stage_mat.emission_energy_multiplier = 0.35
	var stage := MeshInstance3D.new()
	var disc := CylinderMesh.new()
	disc.top_radius = STAGE_R
	disc.bottom_radius = STAGE_R
	disc.height = 0.04
	stage.mesh = disc
	stage.position = STAGE + Vector3(0, 0.04, 0)
	stage.material_override = stage_mat
	add_child(stage)

	_stage_light = SpotLight3D.new()
	_stage_light.light_color = Color(1.0, 0.72, 0.45)
	_stage_light.light_energy = 3.2
	_stage_light.spot_range = 16.0
	_stage_light.spot_angle = 32.0
	_stage_light.position = STAGE + Vector3(0, 7.5, 0)
	_stage_light.rotation.x = deg_to_rad(-90)
	add_child(_stage_light)

	var pole := StandardMaterial3D.new()
	pole.albedo_color = Color("14161c")
	pole.metallic = 0.4
	pole.roughness = 0.45
	for at in [Vector3(-16, 0, -10), Vector3(16, 0, -10), Vector3(-16, 0, 10), Vector3(16, 0, 10), Vector3(0, 0, 0)]:
		_box(at + Vector3(0, 2.6, 0), Vector3(0.16, 5.2, 0.16), pole)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color(1.0, 0.78, 0.55)
		lamp.light_energy = 1.6 if compat else 1.1
		lamp.omni_range = 14.0
		lamp.position = at + Vector3(0, 5.1, 0)
		add_child(lamp)

	var sun := DirectionalLight3D.new()
	sun.light_color = Color(0.55, 0.62, 0.8)
	sun.light_energy = 0.35
	sun.rotation = Vector3(deg_to_rad(-50), deg_to_rad(30), 0)
	sun.shadow_enabled = true
	add_child(sun)

	_camera = Camera3D.new()
	_camera.current = false
	_camera.fov = 48.0
	add_child(_camera)


func _box(at: Vector3, size: Vector3, mat: Material) -> void:
	var node := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	node.mesh = mesh
	node.position = at
	node.material_override = mat
	add_child(node)
