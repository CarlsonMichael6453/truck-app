class_name LotSheet
extends Control

## Lot overlay: drive buttons, emote wheel, and the report / block card.
## Prompts follow the last keyboard, touch, or gamepad.

signal toast(text: String)

var world: LotWorld
var _status: Label
var _hint: Label
var _wheel: PanelContainer
var _menu: PanelContainer
var _list: VBoxContainer
var _name_edit: LineEdit
var _selected := ""
var _throttle := 0.0
var _steer := 0.0


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_status = UiKit.label("Lot", 18, UiKit.CREAM, true)
	_status.position = Vector2(16, 12)
	add_child(_status)
	_hint = UiKit.label("", 14, UiKit.MUTED)
	_hint.position = Vector2(16, 44)
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_hint.custom_minimum_size = Vector2(420, 40)
	add_child(_hint)
	_build_controls()
	_build_wheel()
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
		if id != "":
			_status.text = "%s  ·  on stage" % who
	)


func open_wheel(on: bool) -> void:
	_wheel.visible = on
	_menu.visible = false


func open_menu(on: bool) -> void:
	_menu.visible = on
	_wheel.visible = false
	if on:
		_fill_roster()


func _process(_delta: float) -> void:
	if world == null or not world.active:
		return
	world.touch_throttle = _throttle
	world.touch_steer = _steer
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


func _build_controls() -> void:
	var gas := _hold("Gas", Vector2(1, 1))
	gas.position = Vector2(0, 0)
	gas.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	gas.offset_left = -156
	gas.offset_top = -210
	gas.offset_right = -20
	gas.offset_bottom = -122
	gas.button_down.connect(func(): _throttle = 1.0)
	gas.button_up.connect(func(): _throttle = 0.0)
	add_child(gas)
	var brake := _hold("Brake", Vector2(1, 1))
	brake.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	brake.offset_left = -156
	brake.offset_top = -112
	brake.offset_right = -20
	brake.offset_bottom = -24
	brake.button_down.connect(func(): _throttle = -1.0)
	brake.button_up.connect(func(): _throttle = 0.0)
	add_child(brake)
	var left := _hold("Left", Vector2(1, 1))
	left.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	left.offset_left = 16
	left.offset_top = -118
	left.offset_right = 132
	left.offset_bottom = -24
	left.button_down.connect(func(): _steer = -1.0)
	left.button_up.connect(func(): _steer = 0.0)
	add_child(left)
	var right := _hold("Right", Vector2(1, 1))
	right.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	right.offset_left = 140
	right.offset_top = -118
	right.offset_right = 256
	right.offset_bottom = -24
	right.button_down.connect(func(): _steer = 1.0)
	right.button_up.connect(func(): _steer = 0.0)
	add_child(right)
	var row := HBoxContainer.new()
	row.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	row.offset_left = -700
	row.offset_top = 12
	row.offset_right = -12
	row.offset_bottom = 68
	row.add_theme_constant_override("separation", 8)
	for spec in [["Horn", "horn"], ["Lights", "flash"], ["Rev", "rev"], ["Emotes", "emote"], ["Names", "names"], ["Drivers", "menu"]]:
		var btn := UiKit.button(spec[0], "ghost")
		btn.custom_minimum_size = Vector2(88, 48)
		var action := str(spec[1])
		btn.pressed.connect(func(): _tap(action))
		row.add_child(btn)
	add_child(row)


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
		btn.custom_minimum_size = Vector2(200, 44)
		btn.pressed.connect(func():
			if world:
				world.emote(id)
			_wheel.visible = false
		)
		grid.add_child(btn)
	box.add_child(grid)
	_wheel.add_child(box)
	add_child(_wheel)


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
