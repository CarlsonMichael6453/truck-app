class_name LotSheet
extends Control

## Lot overlay: drive buttons, emote wheel, and the report / block card.
## Prompts follow the last keyboard, touch, or gamepad.

signal toast(text: String)
signal photo_requested

var world: LotWorld
var _status: Label
var _hint: Label
var _votes: Label
var _wheel: PanelContainer
var _menu: PanelContainer
var _chat: PanelContainer
var _chat_edit: LineEdit
var _list: VBoxContainer
var _name_edit: LineEdit
var _selected := ""
var _throttle := 0.0
var _steer := 0.0
var _gas_held := false
var _brake_held := false
var _left_held := false
var _right_held := false
var _stage_id := ""
var _stage_who := ""


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_status = UiKit.label("Lot", 18, UiKit.CREAM, true)
	_status.position = Vector2(16, 12)
	add_child(_status)
	_hint = UiKit.label("", 14, UiKit.MUTED)
	_hint.position = Vector2(16, 44)
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_hint.custom_minimum_size = Vector2(0, 32)
	_hint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	add_child(_hint)
	_build_controls()
	_build_wheel()
	_build_chat()
	_build_menu()
	if not InputRig.device_changed.is_connected(_refresh_hint):
		InputRig.device_changed.connect(_refresh_hint)
	_refresh_hint("")


func bind_world(lot: LotWorld) -> void:
	world = lot
	lot.status_changed.connect(func(text):
		_status.text = text if text != "" else "Lot"
	)
	lot.roster_changed.connect(_fill_roster)
	lot.featured_changed.connect(func(id, who):
		_stage_id = id
		_stage_who = who
		_refresh_stage()
	)
	lot.roster_changed.connect(func(): _refresh_stage())


func open_wheel(on: bool) -> void:
	_wheel.visible = on
	_menu.visible = false
	if _chat:
		_chat.visible = false


func open_menu(on: bool) -> void:
	_menu.visible = on
	_wheel.visible = false
	if on:
		_fill_roster()


func _process(_delta: float) -> void:
	if world == null or not world.active:
		return
	_apply_touch()
	world.touch_throttle = _throttle
	world.touch_steer = _steer
	_layout_overlays()
	if Input.is_action_just_pressed("lot_horn"):
		world.horn()
	if Input.is_action_just_pressed("lot_flash"):
		world.flash()
	if Input.is_action_just_pressed("lot_rev"):
		world.rev()
	if Input.is_action_just_pressed("lot_emote"):
		open_wheel(not _wheel.visible)
	for i in LotWorld.EMOTES.size():
		if Input.is_action_just_pressed("lot_quick_%d" % (i + 1)):
			world.emote(str(LotWorld.EMOTES[i]["id"]))


func _apply_touch() -> void:
	if _gas_held and not _brake_held:
		_throttle = 1.0
	elif _brake_held and not _gas_held:
		_throttle = -1.0
	elif _gas_held and _brake_held:
		_throttle = 0.0
	else:
		_throttle = 0.0
	if _left_held and not _right_held:
		_steer = -1.0
	elif _right_held and not _left_held:
		_steer = 1.0
	else:
		_steer = 0.0


func _build_controls() -> void:
	var gas := _hold("Gas", Vector2(1, 1))
	gas.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	gas.offset_left = -132
	gas.offset_top = -196
	gas.offset_right = -12
	gas.offset_bottom = -112
	gas.button_down.connect(func(): _gas_held = true)
	gas.button_up.connect(func(): _gas_held = false)
	add_child(gas)
	var brake := _hold("Brake", Vector2(1, 1))
	brake.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	brake.offset_left = -132
	brake.offset_top = -104
	brake.offset_right = -12
	brake.offset_bottom = -16
	brake.button_down.connect(func(): _brake_held = true)
	brake.button_up.connect(func(): _brake_held = false)
	add_child(brake)
	var left := _hold("Left", Vector2(1, 1))
	left.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	left.offset_left = 12
	left.offset_top = -104
	left.offset_right = 112
	left.offset_bottom = -16
	left.button_down.connect(func(): _left_held = true)
	left.button_up.connect(func(): _left_held = false)
	add_child(left)
	var right := _hold("Right", Vector2(1, 1))
	right.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	right.offset_left = 120
	right.offset_top = -104
	right.offset_right = 220
	right.offset_bottom = -16
	right.button_down.connect(func(): _right_held = true)
	right.button_up.connect(func(): _right_held = false)
	add_child(right)
	var bar := VBoxContainer.new()
	bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	bar.offset_left = 8
	bar.offset_top = 64
	bar.offset_right = -8
	bar.offset_bottom = 168
	bar.add_theme_constant_override("separation", 6)
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var actions := [
		["Horn", "horn"], ["Lights", "flash"], ["Rev", "rev"], ["Chat", "chat"],
		["Emotes", "emote"], ["Names", "names"], ["Drivers", "menu"], ["Park", "park"], ["Photo", "photo"],
	]
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 6)
	flow.add_theme_constant_override("v_separation", 6)
	flow.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for spec in actions:
		var btn := UiKit.button(spec[0], "ghost")
		btn.custom_minimum_size = Vector2(72, 40)
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var action := str(spec[1])
		btn.pressed.connect(func(): _tap(action))
		flow.add_child(btn)
	bar.add_child(flow)
	_votes = UiKit.label("", 14, UiKit.CREAM)
	_votes.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	bar.add_child(_votes)
	add_child(bar)
	_hint.custom_minimum_size = Vector2(0, 0)
	_hint.size_flags_horizontal = Control.SIZE_EXPAND_FILL


func _tap(action: String) -> void:
	if world == null:
		return
	match action:
		"horn":
			world.horn()
		"flash":
			world.flash()
		"rev":
			world.rev()
		"emote":
			open_wheel(not _wheel.visible)
		"names":
			world.toggle_names()
		"menu":
			open_menu(not _menu.visible)
		"chat":
			_open_chat(not _chat.visible)
		"park":
			if world and not world.park():
				toast.emit("Every stall in view is taken.")
		"photo":
			_wheel.visible = false
			_menu.visible = false
			_chat.visible = false
			photo_requested.emit()


func _build_wheel() -> void:
	_wheel = PanelContainer.new()
	_wheel.visible = false
	_wheel.set_anchors_preset(Control.PRESET_CENTER)
	_wheel.offset_left = -220
	_wheel.offset_top = -180
	_wheel.offset_right = 220
	_wheel.offset_bottom = 180
	_wheel.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.94), 18, UiKit.COPPER))
	var box := VBoxContainer.new()
	box.add_child(UiKit.label("QUICK CHAT", 13, UiKit.COPPER))
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	for entry in LotWorld.EMOTES:
		var id := str(entry["id"])
		var btn := UiKit.button(str(entry["label"]), "ghost")
		btn.custom_minimum_size = Vector2(0, 40)
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.pressed.connect(func():
			if world:
				world.emote(id)
			_wheel.visible = false
		)
		grid.add_child(btn)
	box.add_child(grid)
	_wheel.add_child(box)
	add_child(_wheel)


func _build_chat() -> void:
	_chat = PanelContainer.new()
	_chat.visible = false
	_chat.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_chat.offset_left = -168
	_chat.offset_right = 168
	_chat.offset_top = -340
	_chat.offset_bottom = -220
	_chat.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.94), 18, UiKit.COPPER))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 8)
	box.add_child(UiKit.label("LIVE CHAT", 13, UiKit.COPPER))
	_chat_edit = LineEdit.new()
	_chat_edit.placeholder_text = "40 characters"
	_chat_edit.max_length = 40
	_chat_edit.custom_minimum_size.y = 40
	box.add_child(_chat_edit)
	var send := UiKit.button("Send", "copper")
	send.pressed.connect(_send_chat)
	box.add_child(send)
	var close := UiKit.button("Close", "ghost")
	close.pressed.connect(func(): _chat.visible = false)
	box.add_child(close)
	_chat.add_child(box)
	add_child(_chat)


func _open_chat(on: bool) -> void:
	_chat.visible = on
	_wheel.visible = false
	_menu.visible = false
	if on and _chat_edit:
		_chat_edit.grab_focus()


func _send_chat() -> void:
	if world == null or _chat_edit == null:
		return
	var sent := world.say(_chat_edit.text)
	if sent == "":
		toast.emit("Wait a moment, or use letters and numbers.")
		return
	_chat_edit.text = ""
	_chat.visible = false


func _refresh_stage(_unused = null) -> void:
	if _votes == null or world == null:
		return
	if _stage_id == "":
		_votes.text = ""
		return
	_votes.text = "%s  ·  %d current-room votes" % [_stage_who, world.featured_votes()]


func _layout_overlays() -> void:
	var vp := get_viewport().get_visible_rect().size
	if vp.x < 8.0:
		return
	_hint.size.x = maxf(80.0, vp.x - 28.0)
	var panel_w := minf(340.0, vp.x - 20.0)
	var panel_h := minf(280.0, maxf(160.0, vp.y - 360.0))
	if _wheel:
		_wheel.offset_left = -panel_w * 0.5
		_wheel.offset_right = panel_w * 0.5
		_wheel.offset_top = -panel_h * 0.5 - 30.0
		_wheel.offset_bottom = panel_h * 0.5 - 30.0
	if _chat:
		var chat_w := minf(300.0, vp.x - 24.0)
		_chat.offset_left = -chat_w * 0.5
		_chat.offset_right = chat_w * 0.5


func _build_menu() -> void:
	_menu = PanelContainer.new()
	_menu.visible = false
	_menu.set_anchors_preset(Control.PRESET_CENTER)
	_menu.offset_left = -240
	_menu.offset_top = -220
	_menu.offset_right = 240
	_menu.offset_bottom = 220
	_menu.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.94), 18, UiKit.COPPER))
	var box := VBoxContainer.new()
	box.add_child(UiKit.label("DRIVERS", 13, UiKit.COPPER))
	_name_edit = LineEdit.new()
	_name_edit.placeholder_text = "Your name"
	_name_edit.text = LotSocial.display_name()
	_name_edit.custom_minimum_size.y = 40
	box.add_child(_name_edit)
	var save := UiKit.button("Use this name", "copper")
	save.pressed.connect(_save_name)
	box.add_child(save)
	_list = VBoxContainer.new()
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(0, 220)
	scroll.add_child(_list)
	box.add_child(scroll)
	var actions := HBoxContainer.new()
	var like := UiKit.button("Like", "copper")
	like.pressed.connect(func():
		if world:
			world.like(_selected)
			_fill_roster()
	)
	var report := UiKit.button("Report", "ghost")
	report.pressed.connect(func():
		if world:
			world.report(_selected)
			toast.emit("Reported")
			_fill_roster()
	)
	var block := UiKit.button("Block", "ghost")
	block.pressed.connect(func():
		if world:
			world.block(_selected)
			_selected = ""
			_fill_roster()
	)
	actions.add_child(like)
	actions.add_child(report)
	actions.add_child(block)
	box.add_child(actions)
	var close := UiKit.button("Close", "ghost")
	close.pressed.connect(func(): _menu.visible = false)
	box.add_child(close)
	_menu.add_child(box)
	add_child(_menu)


func _save_name() -> void:
	var clean := LotSocial.set_name(_name_edit.text)
	if clean == "":
		toast.emit("That name is not allowed.")
		_name_edit.text = LotSocial.display_name()
		return
	if world and world.session:
		world.session.set_driver(clean)
	toast.emit("Name saved.")


func _fill_roster() -> void:
	if _list == null or world == null:
		return
	for child in _list.get_children():
		child.queue_free()
	var rows: Array = world.roster()
	if rows.is_empty():
		_list.add_child(UiKit.label("No other drivers in this lot yet.", 15, UiKit.MUTED))
		return
	for row in rows:
		var id := str(row["id"])
		var note := str(row["name"])
		if int(row["likes"]) > 0:
			note += "  ·  %d" % int(row["likes"])
		if row["reported"]:
			note += "  ·  Reported"
		var btn := UiKit.button(note, "copper" if id == _selected else "ghost")
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.pressed.connect(func():
			_selected = id
			_fill_roster()
		)
		_list.add_child(btn)


func _refresh_hint(_kind: String) -> void:
	_hint.text = InputRig.lot_hint()


func _hold(text: String, _anchor: Vector2) -> Button:
	var btn := Button.new()
	btn.text = text
	btn.focus_mode = Control.FOCUS_NONE
	btn.custom_minimum_size = Vector2(112, 76)
	btn.add_theme_font_size_override("font_size", 18)
	btn.add_theme_color_override("font_color", Color("f3efe6"))
	var normal := StyleBoxFlat.new()
	normal.bg_color = Color(1.0, 0.54, 0.24, 0.38)
	normal.corner_radius_top_left = 18
	normal.corner_radius_top_right = 18
	normal.corner_radius_bottom_left = 18
	normal.corner_radius_bottom_right = 18
	var pressed := normal.duplicate() as StyleBoxFlat
	pressed.bg_color = Color(1.0, 0.54, 0.24, 0.62)
	btn.add_theme_stylebox_override("normal", normal)
	btn.add_theme_stylebox_override("hover", normal)
	btn.add_theme_stylebox_override("pressed", pressed)
	btn.add_theme_stylebox_override("focus", normal)
	return btn
