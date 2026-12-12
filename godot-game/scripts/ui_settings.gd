class_name SettingsSheet
extends Control

signal closed
signal replay_tutorial

var _master: HSlider
var _music: HSlider
var _sfx: HSlider
var _ui: HSlider
var _scale: HSlider
var _sound: Button
var _grime: Button
var _first: Button


func _ready() -> void:
	visible = false
	_fill_screen()
	z_index = 35
	mouse_filter = Control.MOUSE_FILTER_STOP
	_build()
	set_process(true)


func _process(_delta: float) -> void:
	if visible:
		_fill_screen()


func _fill_screen() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	offset_left = 0
	offset_top = 0
	offset_right = 0
	offset_bottom = 0
	var rect := get_viewport().get_visible_rect()
	position = Vector2.ZERO
	size = rect.size


func open_panel() -> void:
	visible = true
	_sync()
	if _first:
		_first.grab_focus()


func _build() -> void:
	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0, 0, 0, 0.62)
	dim.gui_input.connect(func(event):
		if event is InputEventMouseButton and event.pressed:
			_close()
	)
	add_child(dim)
	var card := PanelContainer.new()
	card.set_anchors_preset(Control.PRESET_CENTER)
	card.offset_left = -260
	card.offset_right = 260
	card.offset_top = -340
	card.offset_bottom = 340
	card.add_theme_stylebox_override("panel", UiKit.box(UiKit.PANEL, 22))
	var scroll := DragScroll.new()
	scroll.custom_minimum_size = Vector2(480, 620)
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	box.add_child(UiKit.label("SETTINGS", 14, UiKit.COPPER))
	box.add_child(UiKit.label("Bay", 36, UiKit.CREAM, true))
	_sound = UiKit.button("Sound", "panel")
	_sound.pressed.connect(func():
		Game.toggle_sound()
		_sync()
	)
	_first = _sound
	box.add_child(_sound)
	_grime = UiKit.button("Road film", "panel")
	_grime.pressed.connect(func():
		Game.toggle_grime()
		_sync()
	)
	box.add_child(_grime)
	box.add_child(UiKit.label("Master", 14, UiKit.MUTED))
	_master = _slider(box)
	_master.value_changed.connect(func(v): Game.set_volume("master", v))
	box.add_child(UiKit.label("Music  ·  trail and garage", 14, UiKit.MUTED))
	_music = _slider(box)
	_music.value_changed.connect(func(v): Game.set_volume("music", v))
	box.add_child(UiKit.label("SFX  ·  engine, trail, rev", 14, UiKit.MUTED))
	_sfx = _slider(box)
	_sfx.value_changed.connect(func(v): Game.set_volume("sfx", v))
	box.add_child(UiKit.label("UI  ·  clicks and purchase", 14, UiKit.MUTED))
	_ui = _slider(box)
	_ui.value_changed.connect(func(v): Game.set_volume("ui", v))
	box.add_child(UiKit.label("UI scale", 14, UiKit.MUTED))
	_scale = _slider(box)
	_scale.min_value = 0.85
	_scale.max_value = 1.35
	_scale.step = 0.05
	_scale.value_changed.connect(func(v): Game.set_ui_scale(v))
	var desktop := not OS.has_feature("web") and not OS.has_feature("mobile")
	if desktop:
		box.add_child(UiKit.label("Window", 14, UiKit.MUTED))
		var modes := HBoxContainer.new()
		modes.add_theme_constant_override("separation", 8)
		for mode in ["windowed", "fullscreen", "borderless"]:
			var btn := UiKit.button(mode.capitalize(), "panel")
			btn.pressed.connect(_set_mode.bind(mode))
			modes.add_child(btn)
		box.add_child(modes)
		box.add_child(UiKit.label("Resolution", 14, UiKit.MUTED))
		var resolutions := HFlowContainer.new()
		resolutions.add_theme_constant_override("h_separation", 8)
		resolutions.add_theme_constant_override("v_separation", 8)
		for res in ["1280x720", "1600x900", "1920x1080", "2560x1440"]:
			var btn := UiKit.button(res, "panel")
			btn.pressed.connect(_set_res.bind(res))
			resolutions.add_child(btn)
		box.add_child(resolutions)
	else:
		var note := UiKit.label("This build uses the full screen. Resolution lives on the desktop app.", 15, UiKit.MUTED)
		note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		box.add_child(note)
	var replay := UiKit.button("Replay tutorial", "copper")
	replay.pressed.connect(func():
		Game.replay_tutorial()
		replay_tutorial.emit()
		_close()
	)
	box.add_child(replay)
	var close := UiKit.button("Close", "ghost")
	close.pressed.connect(_close)
	box.add_child(close)
	var credit := UiKit.label("KoiFlame Studios LLC", 13, UiKit.MUTED)
	credit.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(credit)
	scroll.add_child(box)
	card.add_child(scroll)
	add_child(card)


func _slider(parent: Node) -> HSlider:
	var slider := HSlider.new()
	slider.min_value = 0.0
	slider.max_value = 1.0
	slider.step = 0.01
	slider.custom_minimum_size = Vector2(0, 36)
	slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	slider.focus_mode = Control.FOCUS_ALL
	parent.add_child(slider)
	return slider


func _sync() -> void:
	_sound.text = "Sound %s" % ("on" if Game.sound else "off")
	if _grime:
		_grime.text = "Road film %s" % ("on" if Game.show_grime else "off")
	_assign(_master, Game.vol_master)
	_assign(_music, Game.vol_music)
	_assign(_sfx, Game.vol_sfx)
	_assign(_ui, Game.vol_ui)
	_assign(_scale, Game.ui_scale)


func _assign(slider: HSlider, value: float) -> void:
	slider.set_value_no_signal(value)


func _set_mode(mode: String) -> void:
	Game.set_window(mode, Game.resolution)
	_apply_window()


func _set_res(res: String) -> void:
	Game.set_window("windowed", res)
	_apply_window()


func _apply_window() -> void:
	if OS.has_feature("web") or OS.has_feature("mobile"):
		return
	var mode := Game.window_mode
	if mode == "fullscreen":
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
	elif mode == "borderless":
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
		DisplayServer.window_set_flag(DisplayServer.WINDOW_FLAG_BORDERLESS, true)
	else:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
		DisplayServer.window_set_flag(DisplayServer.WINDOW_FLAG_BORDERLESS, false)
		var bits := Game.resolution.split("x")
		if bits.size() == 2:
			DisplayServer.window_set_size(Vector2i(int(bits[0]), int(bits[1])))


func _close() -> void:
	visible = false
	closed.emit()


func _unhandled_input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		_close()
		get_viewport().set_input_as_handled()
