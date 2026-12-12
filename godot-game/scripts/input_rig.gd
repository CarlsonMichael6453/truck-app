extends Node

## Last-used device, InputMap bindings, and plain-text prompts.
## Glyphs are drawn as words. No pad-logo artwork.

signal device_changed(kind: String)

var device := "keyboard"


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	if _prefers_touch():
		device = "touch"
	_install_map()


func _prefers_touch() -> bool:
	if OS.has_feature("mobile") or OS.has_feature("android") or OS.has_feature("ios"):
		return true
	# A phone browser reports a touch screen before the first finger lands.
	if OS.has_feature("web") and DisplayServer.is_touchscreen_available():
		return true
	return false


func _input(event: InputEvent) -> void:
	var next := device
	if event is InputEventScreenTouch or event is InputEventScreenDrag:
		next = "touch"
	elif event is InputEventJoypadButton and event.pressed:
		next = _pad_kind()
	elif event is InputEventJoypadMotion and absf(event.axis_value) > 0.35:
		next = _pad_kind()
	elif event is InputEventKey and event.pressed and not event.echo:
		next = "keyboard"
	elif event is InputEventMouseButton and event.pressed:
		next = "keyboard"
	if next == device:
		return
	device = next
	device_changed.emit(device)


func lot_hint() -> String:
	match device:
		"touch":
			return "Gas and brake on the right  ·  Steer on the left  ·  Horn, lights, rev, emotes"
		"xbox":
			return "RT gas  ·  LT brake  ·  LS steer  ·  RB horn  ·  Y lights  ·  X rev  ·  D-pad up emotes"
		"playstation":
			return "R2 gas  ·  L2 brake  ·  L stick steer  ·  R1 horn  ·  Triangle lights  ·  Square rev  ·  D-pad up emotes"
		"generic":
			return "R2 gas  ·  L2 brake  ·  L stick steer  ·  R bumper horn  ·  North lights  ·  West rev  ·  D-pad up emotes"
		_:
			return "WASD drive  ·  H horn  ·  F lights  ·  R rev  ·  C emotes  ·  1–8 quick chat  ·  Right stick camera"


func bay_hint() -> String:
	match device:
		"touch":
			return "Drag orbits  ·  Pinch zooms  ·  Tap the truck to bounce it"
		"xbox":
			return "RS orbit  ·  LT/RT zoom  ·  LB/RB tabs  ·  A confirm  ·  B back"
		"playstation":
			return "R stick orbit  ·  L2/R2 zoom  ·  L1/R1 tabs  ·  Cross confirm  ·  Circle back"
		"generic":
			return "R stick orbit  ·  Triggers zoom  ·  L/R tabs  ·  South confirm  ·  East back"
		_:
			return "Arrows orbit  ·  +/- zoom  ·  WASD moves focus  ·  Q/E tabs  ·  Enter confirm  ·  Esc back"


func prompt(action: String) -> String:
	var table := {
		"touch": {
			"confirm": "Tap", "cancel": "Back", "tab_prev": "Garage", "tab_next": "Next tab",
			"orbit": "Drag", "zoom": "Pinch",
		},
		"xbox": {
			"confirm": "A", "cancel": "B", "tab_prev": "LB", "tab_next": "RB",
			"orbit": "RS", "zoom": "LT RT",
		},
		"playstation": {
			"confirm": "Cross", "cancel": "Circle", "tab_prev": "L1", "tab_next": "R1",
			"orbit": "R", "zoom": "L2 R2",
		},
		"generic": {
			"confirm": "South", "cancel": "East", "tab_prev": "L", "tab_next": "R",
			"orbit": "R-stick", "zoom": "L2 R2",
		},
		"keyboard": {
			"confirm": "Enter", "cancel": "Esc", "tab_prev": "Q", "tab_next": "E",
			"orbit": "Arrows", "zoom": "+/-",
		},
	}
	var kind := device if table.has(device) else "keyboard"
	return str(table[kind].get(action, ""))


func _pad_kind() -> String:
	var pads := Input.get_connected_joypads()
	if pads.is_empty():
		return "generic"
	var name := Input.get_joy_name(int(pads[0])).to_lower()
	if "xbox" in name or "xinput" in name or "microsoft" in name:
		return "xbox"
	if "sony" in name or "dual" in name or "playstation" in name or "ps4" in name or "ps5" in name or "wireless controller" in name:
		return "playstation"
	return "generic"


func _install_map() -> void:
	_rebind("ui_left", [_key(KEY_A), _joy(JOY_BUTTON_DPAD_LEFT), _axis(JOY_AXIS_LEFT_X, -1.0)])
	_rebind("ui_right", [_key(KEY_D), _joy(JOY_BUTTON_DPAD_RIGHT), _axis(JOY_AXIS_LEFT_X, 1.0)])
	_rebind("ui_up", [_key(KEY_W), _joy(JOY_BUTTON_DPAD_UP), _axis(JOY_AXIS_LEFT_Y, -1.0)])
	_rebind("ui_down", [_key(KEY_S), _joy(JOY_BUTTON_DPAD_DOWN), _axis(JOY_AXIS_LEFT_Y, 1.0)])
	_rebind("ui_accept", [_key(KEY_ENTER), _key(KEY_KP_ENTER), _joy(JOY_BUTTON_A)])
	_rebind("ui_cancel", [_key(KEY_ESCAPE), _joy(JOY_BUTTON_B)])
	_rebind("tab_prev", [_key(KEY_Q), _joy(JOY_BUTTON_LEFT_SHOULDER)])
	_rebind("tab_next", [_key(KEY_E), _joy(JOY_BUTTON_RIGHT_SHOULDER)])
	_rebind("camera_left", [_key(KEY_LEFT), _axis(JOY_AXIS_RIGHT_X, -1.0)])
	_rebind("camera_right", [_key(KEY_RIGHT), _axis(JOY_AXIS_RIGHT_X, 1.0)])
	_rebind("camera_up", [_key(KEY_UP), _axis(JOY_AXIS_RIGHT_Y, -1.0)])
	_rebind("camera_down", [_key(KEY_DOWN), _axis(JOY_AXIS_RIGHT_Y, 1.0)])
	_rebind("zoom_in", [_key(KEY_EQUAL), _key(KEY_KP_ADD), _axis(JOY_AXIS_TRIGGER_RIGHT, 1.0)])
	_rebind("zoom_out", [_key(KEY_MINUS), _key(KEY_KP_SUBTRACT), _axis(JOY_AXIS_TRIGGER_LEFT, 1.0)])
	_rebind("pause_game", [_key(KEY_P), _key(KEY_SPACE), _joy(JOY_BUTTON_START)])
	_rebind("lot_horn", [_key(KEY_H), _joy(JOY_BUTTON_RIGHT_SHOULDER)])
	_rebind("lot_flash", [_key(KEY_F), _joy(JOY_BUTTON_Y)])
	_rebind("lot_rev", [_key(KEY_R), _joy(JOY_BUTTON_X)])
	_rebind("lot_emote", [_key(KEY_C), _joy(JOY_BUTTON_DPAD_UP)])
	for i in 8:
		_rebind("lot_quick_%d" % (i + 1), [_key(KEY_1 + i)])


func _rebind(action: String, events: Array) -> void:
	if not InputMap.has_action(action):
		InputMap.add_action(action, 0.28)
	InputMap.action_erase_events(action)
	for event in events:
		InputMap.action_add_event(action, event)


func _key(code: Key) -> InputEventKey:
	var event := InputEventKey.new()
	event.physical_keycode = code
	return event


func _joy(button: JoyButton) -> InputEventJoypadButton:
	var event := InputEventJoypadButton.new()
	event.button_index = button
	return event


func _axis(axis: JoyAxis, value: float) -> InputEventJoypadMotion:
	var event := InputEventJoypadMotion.new()
	event.axis = axis
	event.axis_value = value
	return event
