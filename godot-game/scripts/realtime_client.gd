class_name RealtimeClient
extends Node

## Phoenix channel over the Supabase Realtime websocket.
## Broadcast and presence only. No database channel and no table writes.

signal opened
signal closed(reason: String)
signal received(message: Dictionary)

var _sock: WebSocketPeer
var _url := ""
var _token := ""
var _ref := 1
var _heartbeat := 0.0
var _open := false


func connect_project() -> void:
	var cfg := _config()
	_token = str(cfg.get("anon_key", ""))
	if _token == "":
		_token = str(cfg.get("publishable_key", ""))
	var base := str(cfg.get("url", "")).trim_suffix("/")
	if base == "" or _token == "":
		closed.emit("missing config")
		return
	var ws := base.replace("https://", "wss://").replace("http://", "ws://")
	_url = "%s/realtime/v1/websocket?apikey=%s&vsn=1.0.0" % [ws, _token.uri_encode()]
	_sock = WebSocketPeer.new()
	var err := _sock.connect_to_url(_url)
	if err != OK:
		closed.emit("socket %s" % err)
		_sock = null


func disconnect_project() -> void:
	if _sock != null:
		_sock.close()
	_sock = null
	_open = false


func join_channel(topic: String, presence_key: String) -> void:
	send(topic, "phx_join", {
		"config": {
			"broadcast": {"ack": false, "self": false},
			"presence": {"key": presence_key},
			"private": false,
		},
		"access_token": _token,
	})


func leave_channel(topic: String) -> void:
	send(topic, "phx_leave", {})


func track(topic: String, payload: Dictionary) -> void:
	send(topic, "presence", {"type": "presence", "event": "track", "payload": payload})


func broadcast(topic: String, event_name: String, payload: Dictionary) -> void:
	send(topic, "broadcast", {"type": "broadcast", "event": event_name, "payload": payload})


func send(topic: String, event: String, payload: Dictionary) -> void:
	if _sock == null or _sock.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return
	var packet := {"topic": topic, "event": event, "payload": payload, "ref": str(_ref)}
	_ref += 1
	_sock.send_text(JSON.stringify(packet))


func _process(delta: float) -> void:
	if _sock == null:
		return
	_sock.poll()
	var state := _sock.get_ready_state()
	if state == WebSocketPeer.STATE_OPEN:
		if not _open:
			_open = true
			opened.emit()
		_heartbeat -= delta
		if _heartbeat <= 0.0:
			_heartbeat = 25.0
			send("phoenix", "heartbeat", {})
		while _sock.get_available_packet_count() > 0:
			var text := _sock.get_packet().get_string_from_utf8()
			var parsed: Variant = JSON.parse_string(text)
			if parsed is Dictionary:
				received.emit(parsed)
	elif state == WebSocketPeer.STATE_CLOSED and _open:
		_open = false
		var why := _sock.get_close_reason()
		_sock = null
		closed.emit(why if why != "" else "closed")


static func _config() -> Dictionary:
	var file := FileAccess.open("res://config/realtime.json", FileAccess.READ)
	if file == null:
		return {}
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	return parsed if parsed is Dictionary else {}
