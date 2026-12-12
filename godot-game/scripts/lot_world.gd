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
var names_visible := true
var _heading := 0.2
var _focus := Vector3(0.0, 1.2, 8.0)
var _local_stage := false
var _featured_id := ""
var _featured_who := ""
var _ease := false
var _ease_to := Vector3.ZERO
var _ease_yaw := 0.0
var _stall := -1
var _stalls: Array = []
var _chat_line := ""
var _chat_hold := false
var _chat_at := 0.0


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
	var c := Catalog.starter_loadout(Catalog.truck("vesper-lowline"))
	c["paint"] = "crimson"
	c["wheel"] = "wh-deep"
	c["spoiler"] = "sp-lip"
	var d := Catalog.starter_loadout(Catalog.truck("pebble-wren"))
	d["paint"] = "sage"
	d["bumper"] = "bp-tube"
	d["light"] = "lt-bar"
	_add_remote("show-a", "Copper Wren", LotBuild.encode("kestrel-talon", a))
	_add_remote("show-b", "Dune Scout", LotBuild.encode("ashfall-cairn", b))
	_add_remote("show-c", "Kiln Ferry", LotBuild.encode("vesper-lowline", c))
	_add_remote("show-d", "Bay Lantern", LotBuild.encode("pebble-wren", d))
	var spots := [
		["show-a", Vector3(-4.6, 0.02, -1.2), 0.35],
		["show-b", Vector3(-1.4, 0.02, 0.4), -0.2],
		["show-c", Vector3(2.2, 0.02, -0.6), 0.15],
		["show-d", Vector3(5.0, 0.02, 0.8), -0.45],
	]
	for spot in spots:
		var truck: Node3D = _remotes[spot[0]]["truck"]
		truck.position = spot[1]
		truck.rotation.y = spot[2]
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
	_update_names()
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
			if _emote_t > 0.0:
				_bubble.visible = true
			elif _chat_line != "":
				_chat_hold = true
				_bubble.text = _chat_line
				_bubble.visible = true
			else:
				_bubble.visible = false
	elif _chat_hold and _bubble:
		_bubble.text = _chat_line
		_bubble.visible = _chat_line != ""


func _drive(delta: float) -> void:
	if _ease:
		var flat := Vector2(_ease_to.x - _rig.position.x, _ease_to.z - _rig.position.z)
		var dist := flat.length()
		_yaw = lerp_angle(_yaw, _ease_yaw, 1.0 - exp(-delta * 3.2))
		if dist < 0.06:
			_rig.position.x = _ease_to.x
			_rig.position.z = _ease_to.z
			_yaw = _ease_yaw
			_speed = 0.0
			_ease = false
			if session:
				session.park_at(_rig.position.x, _rig.position.z, _yaw)
		else:
			var step := minf(dist, 7.0 * delta)
			_rig.position.x += flat.x / dist * step
			_rig.position.z += flat.y / dist * step
			_speed = step / maxf(delta, 0.016)
		_rig.position.y = _height(_rig.position.x, _rig.position.z)
		_rig.rotation.y = _yaw
		_note_stage()
		return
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
	_note_stage()


func _note_stage() -> void:
	var on_stage := _rig.position.distance_to(STAGE) < STAGE_R and absf(_speed) < 1.6
	_local_stage = on_stage
	if _stage_light:
		_stage_light.light_energy = 9.0 if on_stage else 3.2
	if on_stage:
		_set_featured(session.player_id, LotSocial.display_name())
	elif _featured_id == session.player_id:
		_set_featured("", "")


func _set_featured(id: String, who: String) -> void:
	if id == _featured_id and who == _featured_who:
		return
	_featured_id = id
	_featured_who = who
	featured_changed.emit(id, who)


func featured_votes() -> int:
	if _featured_id == "":
		return 0
	if session and _featured_id == session.player_id:
		return int(likes.get("self", 0))
	return int(likes.get(_featured_id, 0))


func featured_who() -> String:
	return _featured_who


func say(line: String) -> String:
	var clean := LotSocial.filter_chat(line)
	if clean == "" or session == null:
		return ""
	var now := Time.get_ticks_msec() / 1000.0
	if now < _chat_at:
		return ""
	_chat_at = now + 3.0
	_chat_line = clean
	_chat_hold = true
	_emote_t = 0.0
	if _bubble:
		_bubble.text = clean
		_bubble.visible = true
	session.send_event("chat", {"m": clean})
	return clean


func park() -> bool:
	if _stalls.is_empty() or _rig == null or session == null:
		return false
	var taken := {}
	for id in session.peers.keys():
		var row: Dictionary = session.peers[id]
		var stall := int(row.get("s", -1))
		if stall >= 0:
			taken[stall] = true
	var best := -1
	var best_d := 1.0e9
	var origin := Vector2(_rig.position.x, _rig.position.z)
	for i in _stalls.size():
		if taken.has(i) and i != _stall:
			continue
		var spot: Dictionary = _stalls[i]
		var dist := origin.distance_to(Vector2(float(spot["x"]), float(spot["z"])))
		if dist < best_d:
			best_d = dist
			best = i
	if best < 0:
		return false
	_stall = best
	var chosen: Dictionary = _stalls[best]
	_ease_to = Vector3(float(chosen["x"]), 0.0, float(chosen["z"]))
	_ease_yaw = float(chosen["yaw"])
	_ease = true
	session.set_stall(best)
	return true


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
	_cam_yaw -= look.x * delta * 1.6
	_cam_pitch = clampf(_cam_pitch - look.y * delta * 0.9, 0.18, 0.95)
	_heading = lerp_angle(_heading, _yaw, 1.0 - exp(-delta * 2.2))
	var focus := _rig.position + Vector3(0.0, 1.25, 0.0)
	_focus = _focus.lerp(focus, 1.0 - exp(-delta * 4.5))
	var orbit := _heading + PI + _cam_yaw
	var desired := _focus + Vector3(sin(orbit) * _cam_dist, 1.45 + _cam_pitch * 2.4, cos(orbit) * _cam_dist)
	desired.y = maxf(desired.y, _height(desired.x, desired.z) + 1.15)
	_camera.position = _camera.position.lerp(desired, 1.0 - exp(-delta * 3.2))
	_camera.look_at(_focus, Vector3.UP)


func _sync_pose() -> void:
	if session == null:
		return
	session.note_pose(_rig.position.x, _rig.position.z, _yaw)
	if not session.connected:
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
	var saw_stage := false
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
		truck.position = target
		var yaw := float(pose["yaw"])
		truck.rotation.y = yaw
		var spd := float(pose.get("spd", 0.0))
		_spin_remote(truck, remote, spd, delta)
		if not _local_stage and truck.position.distance_to(STAGE) < STAGE_R and absf(spd) < 1.6:
			_set_featured(id, str(remote.get("name", "Driver")))
			saw_stage = true
		var bubble := remote.get("bubble") as Label3D
		var until := float(remote.get("bubble_until", 0.0))
		if bubble:
			if bool(remote.get("chat_hold", false)):
				bubble.visible = str(remote.get("chat", "")) != ""
			elif until > now:
				bubble.visible = true
			elif str(remote.get("chat", "")) != "":
				bubble.text = str(remote.get("chat", ""))
				bubble.visible = true
				remote["chat_hold"] = true
				_remotes[id] = remote
			else:
				bubble.visible = false
	if not _local_stage and not saw_stage and _featured_id != "" and session and _featured_id != session.player_id:
		var held: Dictionary = _remotes.get(_featured_id, {})
		var held_stamps: Array = held.get("stamps", [])
		if not held_stamps.is_empty():
			_set_featured("", "")


func _spawn_local() -> void:
	if _rig:
		_rig.queue_free()
		_rig = null
	var built := TruckBuilder.build(Game.truck_id, Game.loadout(), true, 0)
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
	_bubble = _plate("", 0, true)
	_bubble.visible = false
	_bubble.position = Vector3(0.0, 2.6, 0.0)
	_rig.add_child(_bubble)


func _add_remote(id: String, raw_name: String, blob: String) -> void:
	if LotSocial.is_blocked(id):
		return
	var who := LotSocial.remote_name(raw_name)
	var decoded := LotBuild.decode(blob)
	if _remotes.has(id):
		var old: Node = _remotes[id].get("truck")
		if old:
			old.queue_free()
	var truck := TruckBuilder.build(str(decoded["truck_id"]), decoded["loadout"], false, 2)
	if truck is SuspensionRig:
		(truck as SuspensionRig).set_physics_process(false)
	add_child(truck)
	var plate := _plate(who, int(likes.get(id, 0)))
	truck.add_child(plate)
	var bubble := _plate("", 0, true)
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
	elif event_name == "chat":
		var line := LotSocial.filter_chat(str(data.get("m", "")))
		var bubble := remote.get("bubble") as Label3D
		if bubble and line != "":
			bubble.text = line
			bubble.visible = true
		remote["chat"] = line
		remote["chat_hold"] = line != ""
		remote["bubble_until"] = 0.0
		_remotes[id] = remote
	elif event_name == "emote":
		var label := str(data.get("m", ""))
		for entry in EMOTES:
			if str(entry["id"]) == label:
				label = str(entry["label"])
		var bubble := remote.get("bubble") as Label3D
		if bubble:
			bubble.text = label
			bubble.visible = true
		remote["chat_hold"] = false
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
	_chat_hold = false
	if _bubble:
		_bubble.text = label
		_bubble.visible = true


func toggle_names() -> void:
	names_visible = not names_visible


func _spin_remote(truck: Node3D, remote: Dictionary, spd: float, delta: float) -> void:
	var radius := maxf(float(truck.get_meta("tire_radius", 0.38)), 0.2)
	for spin in truck.get_meta("spins", []):
		if spin is Node3D:
			var sign := float((spin as Node3D).get_meta("spin_sign", 1.0))
			(spin as Node3D).rotate_x(spd / radius * delta * sign)
	var body := truck.get_node_or_null("Body") as Node3D
	if body:
		var prev := float(remote.get("spd", spd))
		var accel := (spd - prev) / maxf(delta, 0.001)
		body.rotation.x = lerpf(body.rotation.x, clampf(-accel * 0.012, -0.05, 0.05), 1.0 - exp(-delta * 3.0))
	remote["spd"] = spd


func _update_names() -> void:
	if _camera == null:
		return
	var rows: Array = []
	if _nameplate and _rig:
		rows.append({"node": _nameplate, "at": _rig.global_position})
	for id in _remotes.keys():
		var plate: Variant = _remotes[id].get("plate")
		var truck: Variant = _remotes[id].get("truck")
		if plate is Label3D and truck is Node3D:
			rows.append({"node": plate, "at": (truck as Node3D).global_position})
	rows.sort_custom(func(a, b):
		return _camera.global_position.distance_squared_to(a["at"]) < _camera.global_position.distance_squared_to(b["at"])
	)
	var forward := -_camera.global_transform.basis.z
	var kept := 0
	for row in rows:
		var label := row["node"] as Label3D
		var at: Vector3 = row["at"]
		var dist := _camera.global_position.distance_to(at)
		var toward := (at - _camera.global_position)
		var looking := toward.length() > 0.1 and forward.dot(toward.normalized()) > 0.94
		var show := names_visible and dist < 20.0 and (kept < 4 or looking)
		if show and kept < 4:
			kept += 1
		label.visible = show
		if not show:
			continue
		label.modulate.a = clampf(1.2 - dist / 16.0, 0.25, 1.0)
		label.pixel_size = minf(0.0034, 0.00048 * maxf(dist, 2.5))
		label.no_depth_test = false


func _plate(text: String, count: int, bubble := false) -> Label3D:
	var label := Label3D.new()
	label.text = text if count <= 0 else "%s  %d" % [text, count]
	label.font = load("res://fonts/Oswald.ttf")
	label.font_size = 28 if bubble else 20
	label.pixel_size = 0.0042 if bubble else 0.0024
	label.modulate = Color("f3efe6")
	label.outline_size = 6 if bubble else 4
	label.outline_modulate = Color(0, 0, 0, 0.8)
	label.position = Vector3(0.0, 2.45 if bubble else 1.78, 0.0)
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = false
	label.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return label


func _build_lot() -> void:
	var compat := MaterialsLib.compatibility_renderer()
	_env = Environment.new()
	_env.background_mode = Environment.BG_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_env.ambient_light_color = Color(0.16, 0.18, 0.24)
	_env.ambient_light_energy = 0.72 if compat else 0.48
	_env.tonemap_mode = Environment.TONE_MAPPER_ACES
	_env.tonemap_exposure = 1.22 if compat else 1.02
	_env.fog_enabled = true
	_env.fog_light_color = Color(0.18, 0.14, 0.12)
	_env.fog_density = 0.008
	_env.glow_enabled = not compat
	_env.glow_intensity = 0.45
	_env.glow_hdr_threshold = 0.9
	var sky := Sky.new()
	var mat := ProceduralSkyMaterial.new()
	mat.sky_top_color = Color(0.03, 0.05, 0.1)
	mat.sky_horizon_color = Color(0.32, 0.18, 0.1)
	mat.ground_bottom_color = Color(0.04, 0.04, 0.05)
	mat.ground_horizon_color = Color(0.12, 0.09, 0.08)
	sky.sky_material = mat
	_env.sky = sky
	var world_env := WorldEnvironment.new()
	world_env.environment = null
	add_child(world_env)

	var asphalt := StandardMaterial3D.new()
	asphalt.albedo_color = Color(0.07, 0.08, 0.1)
	asphalt.metallic = 0.62
	asphalt.roughness = 0.18
	var ground := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(70, 56)
	ground.mesh = plane
	ground.material_override = asphalt
	add_child(ground)

	var paint := StandardMaterial3D.new()
	paint.albedo_color = Color("f4efe4")
	paint.roughness = 0.55
	paint.emission_enabled = true
	paint.emission = Color("f4efe4")
	paint.emission_energy_multiplier = 0.15
	for i in 8:
		_box(Vector3(-14.0 + i * 3.3, 0.025, -12.5), Vector3(2.35, 0.015, 0.07), paint)
		_box(Vector3(-14.0 + i * 3.3, 0.025, 12.5), Vector3(2.35, 0.015, 0.07), paint)
		_box(Vector3(-15.1 + i * 3.3, 0.025, -10.6), Vector3(0.07, 0.015, 3.6), paint)
		_box(Vector3(-15.1 + i * 3.3, 0.025, 10.6), Vector3(0.07, 0.015, 3.6), paint)
	var curb := StandardMaterial3D.new()
	curb.albedo_color = Color("c8c2b6")
	curb.roughness = 0.72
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
	_stage_light.light_energy = 6.5
	_stage_light.spot_range = 18.0
	_stage_light.spot_angle = 36.0
	_stage_light.shadow_enabled = false
	_stage_light.position = STAGE + Vector3(0, 7.5, 0)
	_stage_light.rotation.x = deg_to_rad(-90)
	add_child(_stage_light)

	var pole := StandardMaterial3D.new()
	pole.albedo_color = Color("2a241c")
	pole.metallic = 0.35
	pole.roughness = 0.5
	var pool := _pool_texture()
	var spots := [Vector3(-16, 0, -10), Vector3(16, 0, -10), Vector3(-16, 0, 10), Vector3(16, 0, 10), Vector3(0, 0, -2)]
	for index in spots.size():
		var at: Vector3 = spots[index]
		var warm := index % 2 == 0
		_box(at + Vector3(0, 3.1, 0), Vector3(0.14, 6.2, 0.14), pole)
		var head := StandardMaterial3D.new()
		head.albedo_color = Color(1.0, 0.72, 0.35) if warm else Color(0.75, 0.86, 1.0)
		head.emission_enabled = true
		head.emission = head.albedo_color
		head.emission_energy_multiplier = 3.0
		head.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_box(at + Vector3(0, 6.15, 0), Vector3(0.55, 0.12, 0.28), head)
		var lamp := OmniLight3D.new()
		lamp.light_color = head.albedo_color
		lamp.light_energy = 2.4 if compat else 1.7
		lamp.omni_range = 16.0
		lamp.shadow_enabled = false
		lamp.position = at + Vector3(0, 5.9, 0)
		add_child(lamp)
		_decal(at + Vector3(0, 0.03, 0), 9.5, pool, Color(head.albedo_color, 0.55))
	_props()
	_build_stalls()
	_skyline()

	var sun := DirectionalLight3D.new()
	sun.light_color = Color(0.62, 0.68, 0.85)
	sun.light_energy = 0.42
	sun.rotation = Vector3(deg_to_rad(-48), deg_to_rad(28), 0)
	sun.shadow_enabled = true
	add_child(sun)

	_camera = Camera3D.new()
	_camera.current = false
	_camera.fov = 48.0
	add_child(_camera)


func _build_stalls() -> void:
	var pad_mat := StandardMaterial3D.new()
	pad_mat.albedo_color = Color("2a241c")
	pad_mat.roughness = 0.82
	var line_mat := StandardMaterial3D.new()
	line_mat.albedo_color = Color("f4efe4")
	line_mat.emission_enabled = true
	line_mat.emission = Color("f4efe4")
	line_mat.emission_energy_multiplier = 0.35
	line_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for i in 6:
		_add_stall(Vector3(-12.6 + float(i) * 4.3, 0.03, -11.0), 0.0, i + 1, pad_mat, line_mat)
	for i in 6:
		_add_stall(Vector3(-12.6 + float(i) * 4.3, 0.03, 10.8), PI, i + 7, pad_mat, line_mat)


func _add_stall(at: Vector3, yaw: float, number: int, pad_mat: Material, line_mat: Material) -> void:
	_stalls.append({"x": at.x, "z": at.z, "yaw": yaw})
	var pad := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(2.6, 0.02, 4.8)
	pad.mesh = mesh
	pad.position = at
	pad.rotation.y = yaw
	pad.material_override = pad_mat
	pad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(pad)
	var forward := Vector3(sin(yaw), 0.0, cos(yaw))
	var right := Vector3(cos(yaw), 0.0, -sin(yaw))
	for end in [-1.0, 1.0]:
		var stripe := MeshInstance3D.new()
		var bar := BoxMesh.new()
		bar.size = Vector3(2.35, 0.025, 0.06)
		stripe.mesh = bar
		stripe.position = at + forward * end * 2.2 + Vector3(0.0, 0.02, 0.0)
		stripe.rotation.y = yaw
		stripe.material_override = line_mat
		stripe.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(stripe)
	var side_bar := MeshInstance3D.new()
	var side_mesh := BoxMesh.new()
	side_mesh.size = Vector3(0.05, 0.025, 4.4)
	side_bar.mesh = side_mesh
	side_bar.position = at + right * 1.22 + Vector3(0.0, 0.02, 0.0)
	side_bar.rotation.y = yaw
	side_bar.material_override = line_mat
	side_bar.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(side_bar)
	var label := Label3D.new()
	label.text = str(number)
	label.font = load("res://fonts/Oswald.ttf")
	label.font_size = 72
	label.pixel_size = 0.01
	label.width = 240.0
	label.modulate = Color("f3efe6")
	label.outline_size = 10
	label.outline_modulate = Color(0, 0, 0, 0.85)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.position = at - forward * 1.55 + Vector3(0.0, 0.08, 0.0)
	label.rotation = Vector3(-PI * 0.5, yaw, 0.0)
	label.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(label)


func _pool_texture() -> Texture2D:
	var image := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in 64:
		for x in 64:
			var d := Vector2(float(x) - 31.5, float(y) - 31.5).length() / 32.0
			var alpha := clampf(1.0 - smoothstep(0.05, 1.0, d), 0.0, 1.0)
			image.set_pixel(x, y, Color(1, 1, 1, alpha * alpha * 0.85))
	return ImageTexture.create_from_image(image)


func _decal(at: Vector3, size: float, tex: Texture2D, tint: Color) -> void:
	var node := MeshInstance3D.new()
	var mesh := PlaneMesh.new()
	mesh.size = Vector2(size, size)
	node.mesh = mesh
	node.position = at
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = tex
	mat.albedo_color = tint
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	node.material_override = mat
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)


func _props() -> void:
	var cone := StandardMaterial3D.new()
	cone.albedo_color = Color("ff8a3d")
	cone.emission_enabled = true
	cone.emission = Color("ff8a3d")
	cone.emission_energy_multiplier = 0.4
	for at in [Vector3(10.4, 0.18, 5.6), Vector3(11.2, 0.18, 8.2), Vector3(15.6, 0.18, 5.4), Vector3(16.0, 0.18, 8.0)]:
		var node := MeshInstance3D.new()
		var mesh := CylinderMesh.new()
		mesh.top_radius = 0.02
		mesh.bottom_radius = 0.16
		mesh.height = 0.36
		node.mesh = mesh
		node.position = at
		node.material_override = cone
		add_child(node)
	var rail := StandardMaterial3D.new()
	rail.albedo_color = Color("d7d2c8")
	rail.roughness = 0.6
	_box(Vector3(-8.5, 0.45, 6.5), Vector3(2.4, 0.7, 0.18), rail)
	_box(Vector3(-5.6, 0.45, 6.5), Vector3(2.4, 0.7, 0.18), rail)
	var truck_body := StandardMaterial3D.new()
	truck_body.albedo_color = Color("1d6e76")
	truck_body.metallic = 0.35
	truck_body.roughness = 0.4
	_box(Vector3(18.5, 1.15, -8.5), Vector3(2.4, 2.1, 6.2), truck_body)
	_box(Vector3(18.5, 2.55, -6.2), Vector3(2.2, 0.7, 1.6), truck_body)
	var stripe := StandardMaterial3D.new()
	stripe.albedo_color = Color("ff8a3d")
	stripe.emission_enabled = true
	stripe.emission = Color("ff8a3d")
	stripe.emission_energy_multiplier = 0.8
	stripe.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_box(Vector3(18.5, 1.35, -8.5), Vector3(2.46, 0.12, 6.3), stripe)
	var sign := MeshInstance3D.new()
	var quad := QuadMesh.new()
	quad.size = Vector2(3.4, 0.85)
	sign.mesh = quad
	sign.position = Vector3(18.5, 3.5, -8.5)
	var logo := load("res://assets/livery/decals/koiflame_wordmark_default.png") as Texture2D
	var glow := StandardMaterial3D.new()
	glow.albedo_texture = logo
	glow.albedo_color = Color(0.75, 0.95, 1.0)
	glow.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glow.emission_enabled = true
	glow.emission_texture = logo
	glow.emission = Color(0.45, 0.85, 1.0)
	glow.emission_energy_multiplier = 2.4
	glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	glow.cull_mode = BaseMaterial3D.CULL_DISABLED
	sign.material_override = glow
	sign.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(sign)
	var awning := OmniLight3D.new()
	awning.light_color = Color(0.45, 0.85, 1.0)
	awning.light_energy = 1.4
	awning.omni_range = 8.0
	awning.shadow_enabled = false
	awning.position = Vector3(16.5, 3.2, -8.5)
	add_child(awning)


func _skyline() -> void:
	var tower := StandardMaterial3D.new()
	tower.albedo_color = Color(0.08, 0.09, 0.12)
	tower.roughness = 0.8
	var window := StandardMaterial3D.new()
	window.albedo_color = Color(1.0, 0.82, 0.45)
	window.emission_enabled = true
	window.emission = Color(1.0, 0.78, 0.4)
	window.emission_energy_multiplier = 1.6
	window.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for i in 16:
		var h := 3.0 + float((i * 5) % 9)
		var x := -28.0 + float(i) * 3.6
		_box(Vector3(x, h * 0.5, -26.0), Vector3(2.2, h, 2.4), tower)
		if i % 2 == 0:
			_box(Vector3(x, h * 0.62, -24.7), Vector3(1.2, 0.35, 0.08), window)
	var hill := StandardMaterial3D.new()
	hill.albedo_color = Color(0.07, 0.08, 0.1)
	for at in [Vector3(-18, 2.2, -32), Vector3(0, 3.4, -34), Vector3(16, 2.6, -31)]:
		var node := MeshInstance3D.new()
		var mesh := CylinderMesh.new()
		mesh.top_radius = 0.4
		mesh.bottom_radius = 7.0
		mesh.height = at.y * 2.0
		node.mesh = mesh
		node.position = Vector3(at.x, at.y, at.z)
		node.material_override = hill
		add_child(node)


func _box(at: Vector3, size: Vector3, mat: Material) -> void:
	var node := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	node.mesh = mesh
	node.position = at
	node.material_override = mat
	add_child(node)
