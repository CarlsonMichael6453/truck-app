class_name FrontDoor
extends Control

## Splash, title, and the first-run tutorial. The title tap is also the
## gesture that resumes Web Audio on iOS Safari.

signal finished
signal entered_bay

const STEPS: Array[Dictionary] = [
	{"title": "Your first truck", "body": "Every name in the bay is fictional. Use the arrows beside the model to park a different truck."},
	{"title": "Orbit and zoom", "body": "Drag on the truck to orbit. Pinch, or the mouse wheel, zooms. A controller uses the right stick and the triggers."},
	{"title": "Parts", "body": "Open Wheels, Tires, Lift, Mills, and the rest. Buy with coins you earn, or equip what you already own. Paint and finish are free."},
	{"title": "Coins and quests", "body": "The Play tab has trails. A run pays coins. Quests, the daily bay, and a daily challenge pay more."},
	{"title": "The store", "body": "The store is a test register. Confirming a purchase never charges a card, and it does not contact Apple or Google."},
]

var _layer: Control
var _card: PanelContainer
var _kicker: Label
var _title: Label
var _body: Label
var _primary: Button
var _secondary: Button
var _step := 0
var _mode := ""


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_fill_screen()
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	z_index = 40
	_build()
	set_process(true)
	if _capturing() and _capture_mode() != "ui":
		visible = false
		return
	show_splash()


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
	if _layer:
		_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
		_layer.offset_left = 0
		_layer.offset_top = 0
		_layer.offset_right = 0
		_layer.offset_bottom = 0
		_layer.position = Vector2.ZERO
		_layer.size = rect.size


func show_splash() -> void:
	_mode = "splash"
	visible = true
	_layer.mouse_filter = Control.MOUSE_FILTER_STOP
	_fill_card("KOIFLAME STUDIOS LLC", "KoiFlame", "A fictional truck bay.", "Skip", "")
	_title.add_theme_font_size_override("font_size", 72)
	if _capturing():
		return
	var timer := get_tree().create_timer(2.1)
	timer.timeout.connect(func():
		if _mode == "splash":
			show_title()
	)


func show_title() -> void:
	_mode = "title"
	visible = true
	_layer.mouse_filter = Control.MOUSE_FILTER_STOP
	var verb := "Tap to start"
	if InputRig.device == "xbox":
		verb = "Press A to start"
	elif InputRig.device == "playstation":
		verb = "Press Cross to start"
	elif InputRig.device == "keyboard":
		verb = "Press Enter to start"
	_fill_card("TRUCK APP", "The Bay", "Sound starts with this press. On a phone browser that unlocks audio.", verb, "")
	_title.add_theme_font_size_override("font_size", 64)


func show_tutorial(step := 0) -> void:
	_mode = "tutorial"
	_step = clampi(step, 0, STEPS.size() - 1)
	visible = true
	# The card catches its own clicks. The truck and the lists stay usable.
	_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_card.mouse_filter = Control.MOUSE_FILTER_STOP
	var spec: Dictionary = STEPS[_step]
	_fill_card("TUTORIAL  %d / %d" % [_step + 1, STEPS.size()], str(spec["title"]), str(spec["body"]), "Next" if _step < STEPS.size() - 1 else "Into the bay", "Skip tutorial")
	_title.add_theme_font_size_override("font_size", 36)
	_primary.grab_focus()


func skip_all() -> void:
	_mode = ""
	visible = false
	_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE


func _capturing() -> bool:
	return "--capture" in OS.get_cmdline_user_args()


func _capture_mode() -> String:
	var args := OS.get_cmdline_user_args()
	var index := args.find("--capture-mode")
	if index >= 0 and index + 1 < args.size():
		return str(args[index + 1])
	return ""


func _build() -> void:
	_layer = Control.new()
	_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_layer)
	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.035, 0.04, 0.05, 0.55)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer.add_child(dim)
	_card = PanelContainer.new()
	_card.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_card.offset_left = -280
	_card.offset_right = 280
	_card.offset_top = -280
	_card.offset_bottom = -28
	_card.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.94), 22, Color(UiKit.COPPER, 0.45)))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 8)
	_kicker = UiKit.label("", 13, UiKit.COPPER)
	_title = UiKit.label("", 48, UiKit.CREAM, true)
	_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body = UiKit.label("", 18, UiKit.MUTED)
	_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_primary = UiKit.button("Continue", "copper")
	_primary.pressed.connect(_primary_pressed)
	_secondary = UiKit.button("Skip", "ghost")
	_secondary.pressed.connect(_skip_pressed)
	box.add_child(_kicker)
	box.add_child(_title)
	box.add_child(_body)
	box.add_child(_primary)
	box.add_child(_secondary)
	_card.add_child(box)
	_layer.add_child(_card)


func _fill_card(kicker: String, title: String, body: String, primary: String, secondary: String) -> void:
	_kicker.text = kicker
	_title.text = title
	_body.text = body
	_primary.text = primary
	_secondary.text = secondary
	_secondary.visible = secondary != ""


func _primary_pressed() -> void:
	if _mode == "splash":
		show_title()
	elif _mode == "title":
		_begin()
	elif _mode == "tutorial":
		if _step >= STEPS.size() - 1:
			_complete()
		else:
			show_tutorial(_step + 1)


func _skip_pressed() -> void:
	if _mode == "splash":
		show_title()
	else:
		_complete()


func _begin() -> void:
	var state := Sfx.unlock_web_audio()
	print("audio unlock ", state)
	Game.ui_click.emit("tap")
	if Game.tutorial_done:
		_complete()
	else:
		show_tutorial(0)


func _complete() -> void:
	Game.finish_tutorial()
	skip_all()
	finished.emit()
	entered_bay.emit()


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event.is_action_pressed("ui_accept") and _mode != "":
		_primary_pressed()
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("ui_cancel") and _mode == "tutorial":
		_complete()
		get_viewport().set_input_as_handled()
