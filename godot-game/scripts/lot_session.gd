class_name LotSession
extends Node

## One parking-lot room, about 24 drivers, presence for who's here and
## broadcast for pose and emotes. Reconnects. Never sends coins.

signal status_changed(text: String)
signal room_changed(room: int, count: int)
signal peer_pose(id: String, pose: Dictionary)
signal peer_build(id: String, blob: String, who: String)
signal peer_event(id: String, event_name: String, data: Dictionary)
signal peer_left(id: String)

const ROOM_CAP := 16
const ROOM_BUDGET := 30.0
const MAX_ROOM := 6

var player_id := ""
var room := 0
var peers := {}
var connected := false

var _client: RealtimeClient
var _want := false
var _topic := ""
var _joined := false
var _send_wait := 0.0
var _retry := 1.0
var _retry_wait := 0.0
var _suspended := false
var _build := ""
var _name := ""
var _probing := false
var _motion := 0.0
var _keepalive := 0.0
var _px := 0.0
var _pz := 8.0
var _yaw := 0.2
var _stall := -1
var _stopped := true


func start(who: String, build_blob: String) -> void:
	_name = who
	_build = build_blob
	if player_id == "":
		player_id = "p-%s" % str(randi() % 1000000000)
	_want = true
	room = 0
	_retry = 1.0
	_ensure_client()
	_client.connect_project()
	status_changed.emit("Finding a lot…")


func stop() -> void:
	_want = false
	connected = false
	_leave()
	if _client:
		_client.disconnect_project()
	peers.clear()
	status_changed.emit("")


func set_build(build_blob: String) -> void:
	if build_blob == _build:
		return
	_build = build_blob
	_track()
	if _joined:
		_client.broadcast(_topic, "build", {"id": player_id, "b": _build, "n": _name})


func set_driver(who: String) -> void:
	_name = who
	_track()


func note_pose(x: float, z: float, yaw: float) -> void:
	_px = x
	_pz = z
	_yaw = yaw


func set_stall(index: int) -> void:
	if index == _stall:
		_track()
		return
	_stall = index
	_track()


func park_at(x: float, z: float, yaw: float) -> void:
	_px = x
	_pz = z
	_yaw = yaw
	_stopped = false
	_track()
	send_pose({"x": x, "z": z, "yaw": yaw, "spd": 0.0, "t": Time.get_ticks_msec() / 1000.0})


func send_pose(pose: Dictionary) -> void:
	var speed := absf(float(pose.get("spd", 0.0)))
	_motion = speed
	_px = float(pose.get("x", _px))
	_pz = float(pose.get("z", _pz))
	_yaw = float(pose.get("yaw", _yaw))
	if not _joined or _suspended:
		return
	if speed < 0.2:
		if _stopped:
			return
		# One last packet at the real spot, so a remote truck does not coast past the stall.
		_stopped = true
		var parked := pose.duplicate()
		parked["id"] = player_id
		parked["spd"] = 0.0
		_client.broadcast(_topic, "pose", parked)
		_track()
		return
	_stopped = false
	_send_wait -= get_process_delta_time()
	if _send_wait > 0.0:
		return
	_send_wait = _interval(speed)
	var packet := pose.duplicate()
	packet["id"] = player_id
	_client.broadcast(_topic, "pose", packet)


func _interval(speed: float) -> float:
	var drivers := maxi(1, peers.size() + 1)
	var share := ROOM_BUDGET / float(drivers)
	var want := 5.0 if speed >= 1.2 else 1.0
	return 1.0 / maxf(minf(want, share), 0.2)


func send_event(event_name: String, data: Dictionary) -> void:
	if not _joined or _suspended:
		return
	var packet := data.duplicate()
	packet["id"] = player_id
	packet["e"] = event_name
	_client.broadcast(_topic, "ev", packet)


func note_suspended(on: bool) -> void:
	_suspended = on
	if not on and _want and not connected:
		_retry_wait = 0.2


func _ensure_client() -> void:
	if _client != null:
		return
	_client = RealtimeClient.new()
	_client.name = "Realtime"
	add_child(_client)
	_client.opened.connect(_on_open)
	_client.closed.connect(_on_closed)
	_client.received.connect(_on_message)


func _process(delta: float) -> void:
	if _joined and _motion < 0.2 and not _suspended:
		_keepalive -= delta
		if _keepalive <= 0.0:
			_keepalive = 2.0
			_track()
	if not _want or connected or _client == null:
		return
	if _client._sock != null:
		return
	_retry_wait -= delta
	if _retry_wait > 0.0:
		return
	_retry_wait = _retry
	_retry = minf(_retry * 2.0, 8.0)
	_client.connect_project()


func _on_open() -> void:
	_retry = 1.0
	_joined = false
	_probing = true
	if room <= 0:
		room = 1
	_join_current()


func _on_closed(reason: String) -> void:
	connected = false
	_joined = false
	if not _want:
		return
	status_changed.emit("Lot unavailable")
	if reason != "":
		push_warning("lot socket %s" % reason)


func _join_current() -> void:
	_topic = "realtime:truck-lot-%d" % room
	_client.join_channel(_topic, player_id)
	status_changed.emit("Joining lot %d…" % room)


func _leave() -> void:
	if _client and _topic != "":
		_client.leave_channel(_topic)
	_joined = false
	_topic = ""


func _track() -> void:
	if not _joined:
		return
	# Two presence keys. The build is one string, under the free-plan key cap.
	_client.track(_topic, {
		"n": _name,
		"b": _build,
		"x": snappedf(_px, 0.05),
		"z": snappedf(_pz, 0.05),
		"yaw": snappedf(_yaw, 0.01),
		"s": _stall,
	})


func _on_message(message: Dictionary) -> void:
	var topic := str(message.get("topic", ""))
	if topic != _topic and topic != "phoenix":
		return
	var event := str(message.get("event", ""))
	var payload: Dictionary = message.get("payload", {}) if message.get("payload") is Dictionary else {}
	if event == "phx_reply":
		# Heartbeats reply on the phoenix topic. Only the lot channel is a join.
		if topic != _topic:
			return
		var status := str(payload.get("status", ""))
		if status == "ok" and not _joined:
			_joined = true
			_track()
		elif status != "ok" and _want:
			status_changed.emit("Lot busy, try another room")
			_advance_room()
		return
	if event == "presence_state":
		_apply_presence(payload, true)
		return
	if event == "presence_diff":
		var joins: Dictionary = payload.get("joins", {}) if payload.get("joins") is Dictionary else {}
		var leaves: Dictionary = payload.get("leaves", {}) if payload.get("leaves") is Dictionary else {}
		for id in leaves.keys():
			peers.erase(str(id))
			peer_left.emit(str(id))
		_apply_presence(joins, false)
		return
	if event == "broadcast":
		_on_broadcast(payload)


func _apply_presence(state: Dictionary, replace_missing: bool) -> void:
	var seen := {}
	for id in state.keys():
		var key := str(id)
		if key == player_id:
			continue
		seen[key] = true
		var metas: Array = []
		var row: Variant = state[id]
		if row is Dictionary and (row as Dictionary).get("metas") is Array:
			metas = (row as Dictionary)["metas"]
		if metas.is_empty():
			continue
		var meta: Dictionary = metas[0] if metas[0] is Dictionary else {}
		var blob := str(meta.get("b", ""))
		var who := str(meta.get("n", "Driver"))
		var px := float(meta.get("x", 0.0))
		var pz := float(meta.get("z", 0.0))
		var yaw := float(meta.get("yaw", 0.0))
		var stall := int(meta.get("s", -1))
		peers[key] = {"n": who, "b": blob, "x": px, "z": pz, "yaw": yaw, "s": stall}
		if blob != "":
			peer_build.emit(key, blob, who)
		if absf(px) > 0.05 or absf(pz) > 0.05:
			peer_pose.emit(key, {"x": px, "z": pz, "yaw": yaw, "spd": 0.0, "t": Time.get_ticks_msec() / 1000.0})
	if replace_missing:
		for id in peers.keys():
			if not seen.has(str(id)):
				peers.erase(id)
				peer_left.emit(str(id))
		var count := peers.size() + 1
		if _probing and count > ROOM_CAP and room < MAX_ROOM:
			_advance_room()
			return
		_probing = false
		connected = true
		room_changed.emit(room, count)
		status_changed.emit("Lot %d · %d drivers" % [room, count])
	else:
		room_changed.emit(room, peers.size() + 1)


func _advance_room() -> void:
	_probing = true
	_joined = false
	_leave()
	room += 1
	if room > MAX_ROOM:
		connected = false
		status_changed.emit("Lot busy, try another room")
		return
	_join_current()


func _on_broadcast(payload: Dictionary) -> void:
	var inner: Dictionary = payload.get("payload", {}) if payload.get("payload") is Dictionary else {}
	var id := str(inner.get("id", ""))
	if id == "" or id == player_id or LotSocial.is_blocked(id):
		return
	var kind := str(payload.get("event", ""))
	if kind == "pose":
		peer_pose.emit(id, inner)
	elif kind == "build":
		var blob := str(inner.get("b", ""))
		var who := str(inner.get("n", "Driver"))
		var prev: Dictionary = peers.get(id, {})
		prev["n"] = who
		prev["b"] = blob
		peers[id] = prev
		peer_build.emit(id, blob, who)
	elif kind == "ev":
		peer_event.emit(id, str(inner.get("e", "")), inner)
