extends Control

var _margin: MarginContainer
var _vbox: VBoxContainer
var _top: HBoxContainer
var _mid: Container
var _nav: HBoxContainer
var _coins_label: Label
var _cores_label: Label
var _view: Control
var _vp_host: SubViewportContainer
var _vp: SubViewport
var _sheet: PanelContainer
var _sheet_stack: Control
var _garage_sheet: GarageSheet
var _play_sheet: PlaySheet
var _store_sheet: StoreSheet
var _hud: Control
var _hud_title: Label
var _hud_meters: Label
var _hud_coins: Label
var _hud_hearts: Label
var _hud_flag: Label
var _intro: PanelContainer
var _toasts: VBoxContainer
var _modal: Control
var _modal_title: Label
var _modal_body: Label
var _modal_actions: VBoxContainer
var _garage: GarageWorld
var _trail: TrailWorld
var _lot: LotWorld
var _lot_sheet: LotSheet
var _tab := "garage"
var _phase := "lobby"
var _layout_key := ""
var _modal_product := ""
var _modal_phase := "confirm"
var _modal_message := ""
var _busy := false
var _touch_lane_at := 0
var _sfx: Sfx
var _hud_count: Label
var _hud_progress: ColorRect
var _hud_flash: ColorRect
var _pause_btn: Button
var _pause: Control
var _pause_sound: Button
var _front: FrontDoor
var _settings: SettingsSheet
var _hint: Label
var _title_label: Label
var _gear: Button
var _coin_pill: PanelContainer
var _core_pill: PanelContainer
var _tip: PanelContainer
var _tip_label: Label
var _photo := false
var _photo_bar: Control
var _postcard: PostcardOverlay
var _articulate := false
var _touch_start := Vector2.ZERO
var _touch_down := false
var _touch_swiped := false
var _flash := 0.0
var _best_before := {}
var _capture_clean := false


func _ready() -> void:
	theme = UiKit.theme()
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_sfx = Sfx.new()
	_sfx.name = "Sfx"
	add_child(_sfx)
	_build()
	Game.changed.connect(_refresh_chrome)
	Game.changed.connect(_on_game_changed)
	Game.toast_emitted.connect(_push_toast)
	_refresh_chrome()
	if "--self-check" in OS.get_cmdline_user_args():
		var code := SelfCheck.run()
		get_tree().quit(code)
		return
	var cap := _arg("--capture")
	if cap != "":
		_busy = true
		await _run_capture(cap)


func _process(delta: float) -> void:
	_relayout()
	if _phase == "run" and _trail:
		_hud_title.text = str(Catalog.track(_trail.track_id).get("name", "Trail"))
		_hud_meters.text = "%s m" % Catalog.commas(_trail.meters())
		_hud_coins.text = "%s" % Catalog.commas(_trail.run_coins())
		_hud_hearts.text = _hearts(_trail.hits())
		_hud_flag.text = _trail.flag_text()
		var count := _trail.countdown_text()
		_hud_count.text = count
		_hud_count.visible = count != "" and not _trail.paused
		_hud_progress.anchor_right = _trail.progress()
		var boost := _trail.run != null and _trail.run.boost > 0.0
		var mud := _trail.run != null and _trail.run.mud > 0.0
		var speed01 := 0.15 if _trail.phase == "count" else (1.0 if boost else (0.2 if mud else 0.6))
		_sfx.engine(not _trail.paused and _trail.running() and _tab == "play", speed01)
	else:
		var revving := _tab == "garage" and _garage.revving()
		if _tab == "lot" and _lot and _lot.active:
			_sfx.engine(true, clampf(absf(_lot._speed) / 14.0, 0.0, 1.0))
		else:
			_sfx.engine(revving, 0.85 if revving else 0.0)
		if revving:
			pass
		_sfx.ambience(_tab == "garage" and not _photo and (_front == null or not _front.visible))
	if _tab == "garage" and _garage and (_front == null or not _front.visible or _front._mode == "tutorial"):
		var look := Input.get_vector("camera_left", "camera_right", "camera_up", "camera_down")
		var zoom := Input.get_action_strength("zoom_in") - Input.get_action_strength("zoom_out")
		if Game.livery_place and Game.livery_selected >= 0 and (look.length() > 0.12 or absf(zoom) > 0.08):
			Game.nudge_livery_stick(look, zoom, delta)
		elif look.length() > 0.08 or absf(zoom) > 0.05:
			_garage.orbit_stick(look, zoom, delta)
	if _flash > 0.0:
		_flash = maxf(0.0, _flash - delta * 2.6)
	_hud_flash.color = Color(UiKit.DANGER, _flash * 0.45)


func _notification(what: int) -> void:
	# Leaving the app or the browser tab mid-run pauses instead of crashing into a rock.
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_WM_WINDOW_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		if _phase == "run" and _trail and _trail.running() and not _busy:
			_set_paused(true)
		if _lot and _lot.session:
			_lot.session.note_suspended(true)
	elif what == NOTIFICATION_APPLICATION_FOCUS_IN or what == NOTIFICATION_WM_WINDOW_FOCUS_IN or what == NOTIFICATION_APPLICATION_RESUMED:
		if _lot and _lot.session:
			_lot.session.note_suspended(false)


func _input(event: InputEvent) -> void:
	if _tab != "lot" or _lot == null or not _lot.active:
		return
	if _lot_sheet and _lot_sheet._menu.visible:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var drive := [KEY_W, KEY_A, KEY_S, KEY_D, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_H, KEY_F, KEY_R, KEY_C]
		if event.keycode in drive or (event.keycode >= KEY_1 and event.keycode <= KEY_8):
			get_viewport().set_input_as_handled()


func _unhandled_input(event: InputEvent) -> void:
	if _front and _front.visible and _front._mode != "tutorial":
		return
	if _settings and _settings.visible:
		return
	if event.is_action_pressed("tab_next"):
		_cycle_tab(1)
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("tab_prev"):
		_cycle_tab(-1)
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("ui_cancel"):
		if _photo:
			_set_photo(false)
			get_viewport().set_input_as_handled()
			return
		if _modal.visible:
			_modal.visible = false
			get_viewport().set_input_as_handled()
			return
	if _tab == "play" and _phase == "run" and event.is_action_pressed("pause_game"):
		_set_paused(not _trail.paused)
		get_viewport().set_input_as_handled()
		return
	if _tab == "play" and _phase == "run" and event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_A or event.keycode == KEY_LEFT:
			_trail.nudge(-1)
		elif event.keycode == KEY_D or event.keycode == KEY_RIGHT:
			_trail.nudge(1)
		elif event.keycode == KEY_ESCAPE or event.keycode == KEY_P or event.keycode == KEY_SPACE:
			_set_paused(not _trail.paused)


func _build() -> void:
	_margin = MarginContainer.new()
	_margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_margin)
	_vbox = VBoxContainer.new()
	_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_vbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_vbox.add_theme_constant_override("separation", 0)
	_margin.add_child(_vbox)
	_top = HBoxContainer.new()
	_top.add_theme_constant_override("separation", 8)
	_top.custom_minimum_size.y = 64
	var brand := VBoxContainer.new()
	brand.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_title_label = UiKit.label("TRUCK APP", 28, UiKit.CREAM, true)
	brand.add_child(_title_label)
	brand.add_child(UiKit.label("KOIFLAME STUDIOS", 12, UiKit.MUTED))
	_top.add_child(brand)
	var pills := HBoxContainer.new()
	pills.add_theme_constant_override("separation", 8)
	_coins_label = UiKit.label("0", 16, UiKit.COPPER)
	_cores_label = UiKit.label("0 Cores", 16, UiKit.COPPER2)
	_coin_pill = _pill(_coins_label)
	_core_pill = _pill(_cores_label)
	pills.add_child(_coin_pill)
	pills.add_child(_core_pill)
	_top.add_child(pills)
	_gear = UiKit.button("Settings", "ghost")
	_gear.pressed.connect(_open_settings)
	_top.add_child(_gear)
	_vbox.add_child(_top)
	_hint = UiKit.label("", 18, UiKit.MUTED)
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_hint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_hint.custom_minimum_size = Vector2(0, 0)
	_vbox.add_child(_hint)
	_mid = VBoxContainer.new()
	_mid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_mid.set_meta("kind", "V")
	_vbox.add_child(_mid)
	_view = Control.new()
	_view.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_view.clip_contents = true
	_vp_host = SubViewportContainer.new()
	_vp_host.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vp_host.stretch = true
	_vp_host.mouse_filter = Control.MOUSE_FILTER_STOP
	_vp_host.gui_input.connect(_on_view_input)
	_view.add_child(_vp_host)
	_vp = SubViewport.new()
	_vp.own_world_3d = true
	_vp.transparent_bg = false
	# WebGL multisampled render targets often come back blank. The phone
	# build keeps 2x MSAA. The web canvas is already hidpi, so edges stay fine.
	_vp.msaa_3d = Viewport.MSAA_DISABLED if OS.has_feature("web") else Viewport.MSAA_2X
	_vp.positional_shadow_atlas_size = 1024
	_vp.audio_listener_enable_3d = true
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.size = Vector2i(1080, 1200)
	_vp_host.add_child(_vp)
	var vignette := ColorRect.new()
	vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var shade := ShaderMaterial.new()
	shade.shader = load("res://shaders/vignette.gdshader")
	vignette.material = shade
	_view.add_child(vignette)
	_hud = _build_hud()
	_view.add_child(_hud)
	_intro = _build_intro()
	_view.add_child(_intro)
	_garage = GarageWorld.new()
	_garage.name = "Garage"
	_vp.add_child(_garage)
	_trail = TrailWorld.new()
	_trail.name = "Trail"
	_trail.finished.connect(_on_finished)
	_trail.bumped.connect(_on_bumped)
	_vp.add_child(_trail)
	_lot = LotWorld.new()
	_lot.name = "Lot"
	_vp.add_child(_lot)
	_lot_sheet = LotSheet.new()
	_lot_sheet.bind_world(_lot)
	_lot_sheet.toast.connect(_push_toast)
	_lot_sheet.photo_requested.connect(func(): _set_photo(true))
	_view.add_child(_lot_sheet)
	_sheet = PanelContainer.new()
	_sheet.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sheet.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_sheet.add_theme_stylebox_override("panel", UiKit.box(UiKit.PANEL, 0))
	_sheet_stack = Control.new()
	_sheet_stack.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sheet_stack.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_sheet_stack.clip_contents = true
	_sheet.add_child(_sheet_stack)
	_garage_sheet = GarageSheet.new()
	_play_sheet = PlaySheet.new()
	_store_sheet = StoreSheet.new()
	for sheet in [_garage_sheet, _play_sheet, _store_sheet]:
		sheet.set_anchors_preset(Control.PRESET_FULL_RECT)
		sheet.offset_left = 14
		sheet.offset_top = 12
		sheet.offset_right = -14
		sheet.offset_bottom = -10
		_sheet_stack.add_child(sheet)
	_garage_sheet.open_store.connect(func(): _show_tab("store"))
	_garage_sheet.garage_action.connect(_on_garage_action)
	_garage_sheet.coach.connect(_on_coach)
	_garage_sheet.spin_preview.connect(_garage.focus_wheel)
	_play_sheet.start_run.connect(_start_run)
	_play_sheet.back_to_board.connect(func(): _phase = "lobby")
	_store_sheet.buy_pressed.connect(_open_purchase)
	_nav = HBoxContainer.new()
	_nav.custom_minimum_size.y = 76
	for id in ["garage", "play", "lot", "store"]:
		var btn := Button.new()
		btn.pressed.connect(func(): _sfx.play("tap"))
		btn.text = "Lot" if id == "lot" else id.capitalize()
		btn.focus_mode = Control.FOCUS_ALL
		btn.add_theme_stylebox_override("focus", UiKit.focus_style(Color(0, 0, 0, 0)))
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.custom_minimum_size.y = 64
		btn.set_meta("tab", id)
		btn.pressed.connect(_show_tab.bind(id))
		_nav.add_child(btn)
	_vbox.add_child(_nav)
	_toasts = VBoxContainer.new()
	_toasts.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_toasts.offset_top = 12
	_toasts.offset_bottom = 200
	_toasts.offset_left = -220
	_toasts.offset_right = 220
	_toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_toasts.z_index = 20
	add_child(_toasts)
	_build_modal()
	_show_tab("garage")
	_front = FrontDoor.new()
	_front.finished.connect(_on_front_finished)
	add_child(_front)
	_settings = SettingsSheet.new()
	_settings.replay_tutorial.connect(func():
		_photo = false
		_front.show_tutorial(0)
	)
	add_child(_settings)
	_build_tip()
	_build_photo_bar()
	_postcard = PostcardOverlay.new()
	_postcard.visible = false
	_postcard.z_index = 30
	add_child(_postcard)
	_apply_ui_scale()
	if not OS.has_feature("web") and not OS.has_feature("mobile"):
		_settings._apply_window()
	_refresh_hint()
	if not InputRig.device_changed.is_connected(_refresh_hint):
		InputRig.device_changed.connect(func(_kind): _refresh_hint())


func _fit_header(narrow: bool) -> void:
	var pad := 6 if narrow else 14
	for pill in [_coin_pill, _core_pill]:
		if pill == null:
			continue
		var style: StyleBox = pill.get_theme_stylebox("panel")
		if style is StyleBoxFlat:
			var box := (style as StyleBoxFlat).duplicate() as StyleBoxFlat
			box.content_margin_left = pad
			box.content_margin_right = pad
			box.content_margin_top = 4 if narrow else 10
			box.content_margin_bottom = 4 if narrow else 10
			pill.add_theme_stylebox_override("panel", box)
	if _coins_label:
		_coins_label.add_theme_font_size_override("font_size", 14 if narrow else 16)
	if _cores_label:
		_cores_label.add_theme_font_size_override("font_size", 14 if narrow else 16)
	if _gear == null:
		return
	_gear.text = "Settings"
	_gear.clip_text = false
	_gear.custom_minimum_size = Vector2(120, 80)
	_gear.add_theme_font_size_override("font_size", 22)
	_gear.add_theme_color_override("font_color", UiKit.CREAM)
	var gear_box := UiKit.box(UiKit.PANEL2, 12)
	gear_box.content_margin_left = 6 if narrow else 12
	gear_box.content_margin_right = 6 if narrow else 12
	gear_box.content_margin_top = 4
	gear_box.content_margin_bottom = 4
	for state in ["normal", "hover", "pressed", "focus"]:
		_gear.add_theme_stylebox_override(state, gear_box)


func _pill(text: Label) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", UiKit.box(UiKit.PANEL2, 16))
	panel.add_child(text)
	return panel


func _build_hud() -> Control:
	var hud := Control.new()
	hud.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.visible = false
	_hud_title = UiKit.label("Switchback", 28, UiKit.CREAM, true)
	_hud_title.position = Vector2(20, 16)
	_hud_meters = UiKit.label("0 m", 18, UiKit.CREAM)
	_hud_meters.position = Vector2(20, 52)
	_hud_coins = UiKit.label("0", 22, UiKit.COPPER, true)
	_hud_coins.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_hud_coins.offset_left = -160
	_hud_coins.offset_right = -20
	_hud_coins.offset_top = 18
	_hud_coins.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_hud_hearts = UiKit.label("●●●", 22, UiKit.CREAM)
	_hud_hearts.position = Vector2(20, 84)
	_hud_flag = UiKit.label("", 20, UiKit.COPPER2)
	_hud_flag.position = Vector2(20, 116)
	for node in [_hud_title, _hud_meters, _hud_coins, _hud_hearts, _hud_flag]:
		node.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.75))
		node.add_theme_constant_override("shadow_offset_x", 1)
		node.add_theme_constant_override("shadow_offset_y", 1)
		hud.add_child(node)
	var left := UiKit.label("‹", 64, Color(1, 1, 1, 0.35), true)
	left.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	left.offset_left = 12
	left.offset_top = -40
	left.offset_bottom = 40
	var right := UiKit.label("›", 64, Color(1, 1, 1, 0.35), true)
	right.set_anchors_preset(Control.PRESET_CENTER_RIGHT)
	right.offset_right = -12
	right.offset_left = -48
	right.offset_top = -40
	right.offset_bottom = 40
	hud.add_child(left)
	hud.add_child(right)
	_hud_flash = ColorRect.new()
	_hud_flash.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_flash.color = Color(UiKit.DANGER, 0.0)
	hud.add_child(_hud_flash)
	hud.move_child(_hud_flash, 0)
	# Trail progress along the very top of the view.
	var track_bar := ColorRect.new()
	track_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	track_bar.offset_bottom = 6
	track_bar.color = Color(0, 0, 0, 0.45)
	track_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_progress = ColorRect.new()
	_hud_progress.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_progress.anchor_right = 0.0
	_hud_progress.color = UiKit.COPPER
	_hud_progress.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track_bar.add_child(_hud_progress)
	hud.add_child(track_bar)
	_hud_count = UiKit.label("3", 140, UiKit.CREAM, true)
	_hud_count.set_anchors_preset(Control.PRESET_CENTER)
	_hud_count.offset_left = -120
	_hud_count.offset_right = 120
	_hud_count.offset_top = -110
	_hud_count.offset_bottom = 90
	_hud_count.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hud_count.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_hud_count.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.6))
	_hud_count.add_theme_constant_override("shadow_offset_x", 3)
	_hud_count.add_theme_constant_override("shadow_offset_y", 3)
	_hud_count.visible = false
	hud.add_child(_hud_count)
	_pause_btn = UiKit.button("Pause", "panel")
	_pause_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_pause_btn.offset_right = -16
	_pause_btn.offset_bottom = -16
	_pause_btn.offset_left = -150
	_pause_btn.offset_top = -68
	_pause_btn.mouse_filter = Control.MOUSE_FILTER_STOP
	_pause_btn.pressed.connect(func(): _set_paused(true))
	hud.add_child(_pause_btn)
	_pause = _build_pause()
	hud.add_child(_pause)
	var hint := UiKit.label("Tap or swipe to change lanes", 14, Color(1, 1, 1, 0.7))
	hint.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	hint.offset_left = 16
	hint.offset_bottom = -24
	hint.offset_top = -48
	hud.add_child(hint)
	return hud


func _build_pause() -> Control:
	var layer := Control.new()
	layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	layer.mouse_filter = Control.MOUSE_FILTER_STOP
	layer.visible = false
	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0, 0, 0, 0.55)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(dim)
	var card := PanelContainer.new()
	card.set_anchors_preset(Control.PRESET_CENTER)
	card.offset_left = -170
	card.offset_right = 170
	card.offset_top = -150
	card.offset_bottom = 150
	card.add_theme_stylebox_override("panel", UiKit.box(UiKit.PANEL, 22))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	box.add_child(UiKit.label("Paused", 40, UiKit.CREAM, true))
	var resume := UiKit.button("Keep driving", "copper")
	resume.pressed.connect(func(): _set_paused(false))
	box.add_child(resume)
	_pause_sound = UiKit.button("Sound on", "panel")
	_pause_sound.pressed.connect(func():
		Game.toggle_sound()
		_pause_sound.text = "Sound %s" % ("on" if Game.sound else "off")
	)
	box.add_child(_pause_sound)
	var bail := UiKit.button("Pull off and bank coins", "ghost")
	bail.pressed.connect(func():
		_set_paused(false)
		_bail()
	)
	box.add_child(bail)
	card.add_child(box)
	layer.add_child(card)
	return layer


func _set_paused(on: bool) -> void:
	if _trail == null or not _trail.running():
		on = false
	_trail.set_paused(on)
	_pause.visible = _trail.paused
	_pause_btn.visible = not _trail.paused
	_pause_sound.text = "Sound %s" % ("on" if Game.sound else "off")
	_sync_trail_music()


func _sync_trail_music() -> void:
	if _sfx == null:
		return
	var running := _phase == "run" and _trail != null and _trail.running()
	_sfx.trail_music(running, running and _trail.paused)


func _on_bumped(kind: String) -> void:
	match kind:
		"coin":
			_sfx.play("coin", randf_range(0.97, 1.05))
		"hit":
			_sfx.play("hit")
			_flash = 1.0
			Input.vibrate_handheld(60)
		"crash":
			_sfx.play("crash")
			_flash = 1.0
			Input.vibrate_handheld(160)
		"mud":
			_sfx.play("mud")
		"boost":
			_sfx.play("boost")
		"finish":
			_sfx.play("finish")
		"lane":
			_sfx.play("lane", randf_range(0.9, 1.1))
		"tick":
			_sfx.play("tick")
		"go":
			_sfx.play("go")


func _build_intro() -> PanelContainer:
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	panel.offset_left = 16
	panel.offset_right = -16
	panel.offset_bottom = -16
	panel.offset_top = -168
	panel.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.92), 22))
	panel.visible = not Game.seen_intro
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	box.add_child(UiKit.label("PROTOTYPE BAY", 12, UiKit.COPPER))
	var copy := UiKit.label("Fictional trucks, a trail that pays coins, and a test register. Nothing here charges a card.", 16, UiKit.CREAM)
	copy.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(copy)
	var roll := UiKit.button("Roll in", "copper")
	roll.pressed.connect(func(): Game.dismiss_intro())
	box.add_child(roll)
	panel.add_child(box)
	return panel


func _build_modal() -> void:
	_modal = Control.new()
	_modal.set_anchors_preset(Control.PRESET_FULL_RECT)
	_modal.visible = false
	_modal.z_index = 30
	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0, 0, 0, 0.62)
	dim.gui_input.connect(func(event):
		if event is InputEventMouseButton and event.pressed and _modal_phase != "pending":
			_modal.visible = false
	)
	_modal.add_child(dim)
	var card := PanelContainer.new()
	card.set_anchors_preset(Control.PRESET_CENTER)
	card.offset_left = -240
	card.offset_right = 240
	card.offset_top = -180
	card.offset_bottom = 180
	card.add_theme_stylebox_override("panel", UiKit.box(UiKit.PANEL, 22))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 8)
	box.add_child(UiKit.label("TEST PURCHASE · NO CHARGE", 12, UiKit.COPPER))
	_modal_title = UiKit.label("", 30, UiKit.CREAM, true)
	_modal_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_modal_body = UiKit.label("", 16, UiKit.MUTED)
	_modal_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_modal_title)
	box.add_child(_modal_body)
	_modal_actions = VBoxContainer.new()
	_modal_actions.add_theme_constant_override("separation", 8)
	box.add_child(_modal_actions)
	card.add_child(box)
	_modal.add_child(card)
	add_child(_modal)


func _on_front_finished() -> void:
	_maybe_tip("garage", "Drag to orbit the truck. Pinch or scroll to zoom. The list under it is parts, paint, and the dyno.")


func _open_settings() -> void:
	if _settings == null:
		return
	_settings.open_panel()
	_maybe_tip("settings", "Master, music, effects, and UI each have a slider. Replay tutorial is here.")


func _on_coach(id: String) -> void:
	if id == "livery":
		_maybe_tip("livery", "Stripes, wraps, and decals stack as layers. Drag a decal on the truck to place it. With a pad or the arrows, turn on Place, then move, rotate, or scale.")


func _on_garage_action(action: String) -> void:
	match action:
		"bump":
			_garage.nudge()
		"rev":
			_garage.rev_burst()
			_sfx.play("rev")
			_maybe_tip("dyno", "Rev squats the truck and spins the wheels. A stronger mill squats harder. Articulate shows travel, and lifted trucks travel further.")
		"articulate":
			_articulate = not _articulate
			_garage.set_articulate(_articulate)
		"tailgate":
			_garage.toggle_tailgate()
			_sfx.play("tailgate")
		"bed":
			_garage.look_into_bed()
		"reset":
			_garage.reset_view()
		"crash":
			_garage.crash_test(16.0)
		"repair":
			var note := Game.repair_truck()
			if note != "":
				_push_toast(note)
		"horn":
			_sfx.horn()
		"photo":
			_set_photo(true)
		"save":
			Game.save_build("Bay %d" % (Game.builds.size() + 1))


func _open_postcard() -> void:
	_photo_bar.visible = false
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	if image.get_format() != Image.FORMAT_RGBA8:
		image.convert(Image.FORMAT_RGBA8)
	_set_photo(false)
	_postcard.open(image)


func _set_photo(on: bool) -> void:
	_photo = on
	_layout_key = ""
	if on:
		_maybe_tip("photo", "Photo mode hides the bay UI. Orbit, then leave with Done or Esc.")
	_relayout()


func _cycle_tab(dir: int) -> void:
	if _phase == "run" or _photo:
		return
	if _front and _front.visible and _front._mode != "tutorial":
		return
	var tabs := ["garage", "play", "lot", "store"]
	var index := tabs.find(_tab)
	if index < 0:
		index = 0
	_show_tab(tabs[(index + dir + tabs.size()) % tabs.size()])
	_sfx.play("tap")


func _on_game_changed() -> void:
	if _lot and _tab == "lot":
		_lot.refresh_build()


func _refresh_hint() -> void:
	if _hint:
		_hint.text = InputRig.lot_hint() if _tab == "lot" else InputRig.bay_hint()


func _apply_ui_scale() -> void:
	if get_tree() and get_tree().root:
		get_tree().root.content_scale_factor = Game.ui_scale


func _dismiss_tip() -> void:
	if _tip:
		_tip.visible = false


func _maybe_tip(id: String, text: String) -> void:
	if not Game.tutorial_done or Game.tip_seen(id) or _tip == null:
		return
	Game.mark_tip(id)
	_tip_label.text = text
	var compact := id == "lot"
	_tip.offset_left = -168 if compact else -240
	_tip.offset_right = 168 if compact else 240
	_tip.offset_top = 168 if compact else 96
	_tip.offset_bottom = 268 if compact else 200
	_tip_label.add_theme_font_size_override("font_size", 13 if compact else 16)
	_tip.visible = true


func _build_tip() -> void:
	_tip = PanelContainer.new()
	_tip.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_tip.offset_left = -240
	_tip.offset_right = 240
	_tip.offset_top = 86
	_tip.offset_bottom = 190
	_tip.z_index = 25
	_tip.visible = false
	_tip.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.94), 18, UiKit.COPPER))
	var box := VBoxContainer.new()
	box.add_child(UiKit.label("FIRST LOOK", 12, UiKit.COPPER))
	_tip_label = UiKit.label("", 16, UiKit.CREAM)
	_tip_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_tip_label)
	var dismiss := UiKit.button("Got it", "copper")
	dismiss.pressed.connect(func(): _tip.visible = false)
	box.add_child(dismiss)
	_tip.add_child(box)
	add_child(_tip)


func _build_photo_bar() -> void:
	_photo_bar = PanelContainer.new()
	_photo_bar.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	_photo_bar.offset_left = 16
	_photo_bar.offset_right = -16
	_photo_bar.offset_top = -88
	_photo_bar.offset_bottom = -16
	_photo_bar.visible = false
	_photo_bar.z_index = 12
	_photo_bar.add_theme_stylebox_override("panel", UiKit.box(Color(UiKit.INK, 0.9), 18))
	var row := HBoxContainer.new()
	var label := UiKit.label("Photo  ·  %s" % InputRig.prompt("orbit"), 16, UiKit.CREAM)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(label)
	var postcard := UiKit.button("Postcard", "panel")
	postcard.pressed.connect(_open_postcard)
	row.add_child(postcard)
	var done := UiKit.button("Done", "copper")
	done.pressed.connect(func(): _set_photo(false))
	row.add_child(done)
	_photo_bar.add_child(row)
	add_child(_photo_bar)


func _show_tab(id: String) -> void:
	if _phase == "run" and id != "play":
		_bail()
	_tab = id
	if id != "play":
		_phase = "lobby"
	_dismiss_tip()
	_layout_key = ""
	_relayout()
	_refresh_chrome()
	if id == "play":
		_maybe_tip("play", "Trails pay coins. Claim the daily bay, finish the daily challenge, and check quests under the board.")
	elif id == "store":
		_maybe_tip("store", "Test register only. Confirming a purchase does not charge a card and does not contact Apple or Google.")
	elif id == "lot":
		_maybe_tip("lot", "The lot is a shared meetup. Honk, emote, and show the build. Coins stay in the garage.")


func _start_run(id: String) -> void:
	if not _trail.start(id):
		var track := Catalog.track(id)
		var note := str(track.get("unlock_text", "Finish more trails to open this one."))
		Game.toast_emitted.emit(note)
		return
	_best_before = {
		"coins": int(Game.stats.get("best_coins", 0)),
		"distance": int(Game.stats.get("best_distance", 0)),
	}
	_set_paused(false)
	_flash = 0.0
	_phase = "run"
	_layout_key = ""
	_relayout()
	_sync_trail_music()


func _bail() -> void:
	if _phase != "run":
		return
	_trail.bail()
	_sync_trail_music()


func _on_finished(payout: Dictionary) -> void:
	if _busy:
		return
	_set_paused(false)
	var result: Dictionary = Game.apply_run(payout)
	var best := ""
	if int(payout.get("coins", 0)) > int(_best_before.get("coins", 0)) and int(_best_before.get("coins", 0)) > 0:
		best = "New best haul"
	elif int(payout.get("distance", 0)) > int(_best_before.get("distance", 0)) and int(_best_before.get("distance", 0)) > 0:
		best = "New distance record"
	_phase = "result"
	_play_sheet.show_result(payout, result.get("notes", []), best)
	_layout_key = ""
	_relayout()
	_sync_trail_music()


func _relayout() -> void:
	var landscape := size.x > size.y + 40.0
	var running := _tab == "play" and _phase == "run"
	var lot_on := _tab == "lot"
	var key := "%s|%s|%s|%d|%d" % [_tab, _phase, landscape, int(size.x), int(size.y)]
	if key == _layout_key:
		_sync_vp()
		return
	_layout_key = key
	var insets := _insets()
	_margin.add_theme_constant_override("margin_left", int(insets.x) + 8)
	_margin.add_theme_constant_override("margin_right", int(insets.z) + 8)
	_margin.add_theme_constant_override("margin_top", int(insets.y) + 6)
	_margin.add_theme_constant_override("margin_bottom", int(insets.w) + 4)
	_top.visible = not running
	if _hint:
		_hint.visible = not running and not _photo
	var narrow := size.x < 760.0
	_top.add_theme_constant_override("separation", 4 if narrow else 8)
	if _title_label:
		_title_label.add_theme_font_size_override("font_size", 18 if narrow else 28)
	_fit_header(narrow)
	_nav.visible = not running
	_hud.visible = running
	_intro.visible = false
	_garage_sheet.visible = _tab == "garage"
	_play_sheet.visible = _tab == "play" and not running
	_store_sheet.visible = _tab == "store"
	if _lot_sheet:
		_lot_sheet.visible = lot_on
	_park(_view)
	_park(_sheet)
	var horizontal := landscape and _tab != "store" and not running
	var want := "H" if horizontal else "V"
	if str(_mid.get_meta("kind", "")) != want:
		var fresh: Container = HBoxContainer.new() if horizontal else VBoxContainer.new()
		fresh.size_flags_vertical = Control.SIZE_EXPAND_FILL
		fresh.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		fresh.set_meta("kind", want)
		_vbox.add_child(fresh)
		_vbox.move_child(fresh, 1)
		_mid.free()
		_mid = fresh
	_view.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_sheet.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sheet.size_flags_vertical = Control.SIZE_EXPAND_FILL
	if running or lot_on or _tab == "store":
		_mid.add_child(_sheet if _tab == "store" else _view)
		_sheet.visible = _tab == "store"
		_view.visible = running or lot_on or _tab != "store"
		if _tab == "store":
			_vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
		else:
			_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	else:
		_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		_view.visible = true
		_sheet.visible = true
		if horizontal:
			_sheet.custom_minimum_size = Vector2(minf(460.0, size.x * 0.4), 0)
			_view.custom_minimum_size = Vector2(0, 0)
			_mid.add_child(_view)
			_mid.add_child(_sheet)
		else:
			# The list needs a tall hit area. The truck view keeps the rest.
			var sheet_h := clampf(size.y * 0.48, 440.0, 720.0)
			_sheet.custom_minimum_size = Vector2(0, sheet_h)
			_view.custom_minimum_size = Vector2(0, 260)
			_mid.add_child(_view)
			_mid.add_child(_sheet)
	_garage.set_active(_tab == "garage")
	_trail.set_active(_tab == "play")
	if _lot:
		_lot.set_active(_tab == "lot")
	if _tab == "play" and _phase == "lobby" and _trail.is_inside_tree():
		_trail.preview(_play_sheet.track_id)
	for child in _nav.get_children():
		var on := str(child.get_meta("tab", "")) == _tab
		child.add_theme_color_override("font_color", UiKit.COPPER if on else UiKit.MUTED)
		child.add_theme_stylebox_override("normal", UiKit.box(Color(0, 0, 0, 0), 0))
		child.add_theme_stylebox_override("hover", UiKit.box(Color(0, 0, 0, 0), 0))
		child.add_theme_stylebox_override("pressed", UiKit.box(Color(0, 0, 0, 0), 0))
		child.add_theme_stylebox_override("focus", UiKit.focus_style(Color(0, 0, 0, 0)))
	if _photo:
		_top.visible = false
		if _hint:
			_hint.visible = false
		_nav.visible = false
		_sheet.visible = false
		_view.visible = true
		if _lot_sheet:
			_lot_sheet.visible = false
		if _photo_bar:
			_photo_bar.visible = not _capture_clean
	elif _photo_bar:
		_photo_bar.visible = false
	_sync_vp()


func _park(node: Node) -> void:
	if node.get_parent():
		node.get_parent().remove_child(node)


func _sync_vp() -> void:
	var s := _vp_host.size
	if s.x < 2.0 or s.y < 2.0:
		return
	var scale := 1.0
	if OS.has_feature("web"):
		# Cap the 3D buffer. A 3x iPhone canvas is larger than the GPU likes,
		# and the container stretches this texture to the full view.
		var longest := maxf(s.x, s.y)
		var cap := 1800.0
		if longest > cap:
			scale = cap / longest
	var want := Vector2i(maxi(int(s.x * scale), 2), maxi(int(s.y * scale), 2))
	if _vp.size != want:
		_vp.size = want


func _insets() -> Vector4:
	var safe := DisplayServer.get_display_safe_area()
	var win := DisplayServer.window_get_size()
	var from_display := Vector4.ZERO
	if safe.size.x >= 2 and safe.size.y >= 2:
		from_display = Vector4(
			clampf(safe.position.x, 0, 80),
			clampf(safe.position.y, 0, 80),
			clampf(win.x - safe.end.x, 0, 80),
			clampf(win.y - safe.end.y, 0, 80)
		)
	if from_display != Vector4.ZERO:
		return from_display
	if OS.has_feature("web"):
		return _web_css_insets()
	return Vector4.ZERO


func _web_css_insets() -> Vector4:
	var bridge := Engine.get_singleton("JavaScriptBridge")
	if bridge == null:
		return Vector4.ZERO
	var raw = bridge.call("eval", """
(function () {
  var probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left)';
  document.documentElement.appendChild(probe);
  var cs = getComputedStyle(probe);
  var dpr = window.devicePixelRatio || 1;
  var parts = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(function (value) {
    return String((parseFloat(value) || 0) * dpr);
  });
  probe.remove();
  return parts.join(',');
})()
""", true)
	if typeof(raw) != TYPE_STRING:
		return Vector4.ZERO
	var bits: PackedStringArray = str(raw).split(",")
	if bits.size() != 4:
		return Vector4.ZERO
	return Vector4(
		clampf(float(bits[0]), 0, 80),
		clampf(float(bits[1]), 0, 80),
		clampf(float(bits[2]), 0, 80),
		clampf(float(bits[3]), 0, 80)
	)


func _refresh_chrome() -> void:
	_coins_label.text = Catalog.commas(Game.coins)
	_cores_label.text = "%s Cores" % Catalog.commas(Game.cores)
	_intro.visible = false
	_apply_ui_scale()
	_sync_trail_music()
	if _photo_bar:
		_photo_bar.visible = _photo
	if _photo:
		_top.visible = false
		_nav.visible = false
		_sheet.visible = false


func _on_view_input(event: InputEvent) -> void:
	if _tab == "garage":
		_garage.handle(event)
	elif _tab == "lot" and _lot:
		_lot.handle_drag(event)
	elif _tab == "play" and _phase == "run":
		if _trail.paused:
			return
		# Swipe sideways steers the way you swipe. A tap steers toward that half.
		# A swipe fires as soon as it travels far enough, so it never waits for the lift.
		var swipe := maxf(36.0, _vp_host.size.x * 0.06)
		if event is InputEventScreenTouch:
			_touch_lane_at = Time.get_ticks_msec()
			if event.index != 0:
				return
			if event.pressed:
				_touch_down = true
				_touch_swiped = false
				_touch_start = event.position
			elif _touch_down:
				_touch_down = false
				if not _touch_swiped:
					_trail.nudge(-1 if _touch_start.x < _vp_host.size.x * 0.5 else 1)
		elif event is InputEventScreenDrag:
			if event.index == 0 and _touch_down and not _touch_swiped:
				var dx: float = event.position.x - _touch_start.x
				if absf(dx) >= swipe:
					_touch_swiped = true
					_trail.nudge(1 if dx > 0.0 else -1)
		elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			# A tap on the web page also synthesizes a mouse click. One lane change.
			if Time.get_ticks_msec() - _touch_lane_at < 450:
				return
			_trail.nudge(-1 if event.position.x < _vp_host.size.x * 0.5 else 1)


func _open_purchase(product_id: String) -> void:
	_modal_product = product_id
	_modal_phase = "confirm"
	_modal_message = ""
	_modal.visible = true
	_fill_modal()


func _fill_modal() -> void:
	for child in _modal_actions.get_children():
		child.free()
	var product := Catalog.product(_modal_product)
	_modal_title.text = str(product.get("title", "Test purchase"))
	if _modal_phase == "pending":
		_modal_body.text = "Talking to the test register…"
		return
	if _modal_phase == "confirm":
		_modal_body.text = "%s. %s" % [product.get("price", ""), product.get("detail", "")]
		var ok := UiKit.button("Confirm test purchase", "copper")
		ok.pressed.connect(_confirm_purchase.bind("success"))
		var cancel := UiKit.button("Cancel", "panel")
		cancel.pressed.connect(func(): _modal.visible = false)
		var fail := UiKit.button("Simulate a failed charge", "ghost")
		fail.pressed.connect(_confirm_purchase.bind("fail"))
		_modal_actions.add_child(ok)
		_modal_actions.add_child(cancel)
		_modal_actions.add_child(fail)
		return
	_modal_body.text = _modal_message
	var close := UiKit.button("Close", "copper")
	close.pressed.connect(func(): _modal.visible = false)
	_modal_actions.add_child(close)


func _confirm_purchase(outcome: String) -> void:
	if _modal_phase == "pending":
		return
	_modal_phase = "pending"
	_fill_modal()
	await get_tree().create_timer(0.45).timeout
	var result: Dictionary = Billing.current().purchase(_modal_product, outcome)
	if bool(result.get("ok", false)):
		var applied: Dictionary = Game.grant_product(_modal_product, str(result.get("transaction_id", "")))
		_modal_message = str(applied.get("message", ""))
		_modal_phase = "done" if bool(applied.get("ok", false)) else "error"
	else:
		_modal_message = str(result.get("message", "The test charge didn't go through."))
		_modal_phase = "error"
	_fill_modal()


func _push_toast(text: String) -> void:
	var btn := UiKit.button(text, "panel")
	btn.add_theme_color_override("font_color", UiKit.INK)
	btn.add_theme_stylebox_override("normal", UiKit.box(UiKit.CREAM, 20))
	btn.pressed.connect(btn.queue_free)
	_toasts.add_child(btn)
	var timer := get_tree().create_timer(3.4)
	timer.timeout.connect(func():
		if is_instance_valid(btn):
			btn.queue_free()
	)


func _hearts(hits: int) -> String:
	var left := clampi(3 - hits, 0, 3)
	var text := ""
	for i in 3:
		text += "●" if i < left else "○"
	return text


func _arg(flag: String) -> String:
	var args := OS.get_cmdline_user_args()
	var index := args.find(flag)
	if index >= 0 and index + 1 < args.size():
		return str(args[index + 1])
	return ""


func _run_capture(dir: String) -> void:
	Game.mute_toasts = true
	Game.autosave = false
	Game.reset_progress()
	Game.dismiss_intro()
	DirAccess.make_dir_recursive_absolute(dir)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	print("renderer ", RenderingServer.get_current_rendering_method())
	var mode := _arg("--capture-mode")
	if mode == "parts":
		await _capture_parts(dir)
		get_tree().quit()
		return
	if mode == "lot":
		await _capture_lot(dir)
		get_tree().quit()
		return
	if mode == "framing":
		await _capture_framing(dir, _arg("--capture-label"))
		get_tree().quit()
		return
	if mode == "wheels":
		Game.finish_tutorial()
		Game.select_truck("ridgehaul-summit")
		for part in Catalog.parts_for("wheel"):
			var id := str(part["id"])
			Game.debug_own(id)
			Game.equip(id)
			await _shot(dir.path_join("wheel-%s.png" % id), Vector2i(1280, 720), func():
				_phase = "lobby"
				_show_tab("garage")
				_garage.focus_wheel(true)
			)
		Game.select_truck("marigold-sundial")
		for part in Catalog.parts_for("tire"):
			var id := str(part["id"])
			Game.debug_own(id)
			Game.equip(id)
			await _shot(dir.path_join("tire-%s.png" % id), Vector2i(1280, 720), func():
				_show_tab("garage")
				_garage.focus_wheel(true)
			)
		get_tree().quit()
		return
	if mode == "studio":
		Game.finish_tutorial()
		for spec in Catalog.TRUCKS:
			var id := str(spec["id"])
			Game.select_truck(id)
			var length := float(spec["wheelbase"]) + float(spec["front_over"]) + float(spec["rear_over"])
			var dist := clampf(length * 1.42, 8.2, 16.5)
			await _shot(dir.path_join("godot-%s-front.png" % id), Vector2i(1280, 720), func():
				_phase = "lobby"
				_show_tab("garage")
				_garage.pose(0.95, 0.34, dist, 0.0)
			)
			await _shot(dir.path_join("godot-%s-rear.png" % id), Vector2i(1280, 720), func():
				_show_tab("garage")
				_garage.pose(0.95 + PI, 0.36, dist, 0.0)
			)
			await _shot(dir.path_join("godot-%s-bed.png" % id), Vector2i(1280, 720), func():
				_show_tab("garage")
				_garage.look_into_bed()
				_garage.open_tailgate(true)
			)
		get_tree().quit()
		return
	if mode == "crash":
		Game.finish_tutorial()
		Game.select_truck("ridgehaul-summit")
		await _shot(dir.path_join("crash-before.png"), Vector2i(1280, 720), func():
			_phase = "lobby"
			_show_tab("garage")
			_garage.pose(0.7, 0.32, 8.4, 0.05)
		)
		_garage.crash_test(18.0)
		await _shot(dir.path_join("crash-after.png"), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.7, 0.32, 8.4, 0.05)
		)
		get_tree().quit()
		return
	if mode == "beds":
		for spec in Catalog.TRUCKS:
			var id := str(spec["id"])
			Game.select_truck(id)
			await _shot(dir.path_join("after-%s-bed.png" % id), Vector2i(1280, 720), func():
				_show_tab("garage")
				_garage.look_into_bed()
				_garage.open_tailgate(true)
			)
		get_tree().quit()
		return
	if mode == "trucks" or mode == "before" or mode == "after":
		await _capture_trucks(dir, mode)
		get_tree().quit()
		return
	if mode == "hero":
		await _capture_heroes(dir)
		get_tree().quit()
		return
	if mode == "ui":
		await _capture_ui(dir)
		get_tree().quit()
		return
	if mode == "audit":
		await _capture_audit(dir)
		get_tree().quit()
		return
	if mode == "recheck":
		await _capture_recheck(dir)
		get_tree().quit()
		return
	if mode == "fronts":
		Game.finish_tutorial()
		for view in [["kestrel-talon", 2.35, 8.2], ["vesper-lowline", 2.35, 7.8]]:
			Game.select_truck(str(view[0]))
			var yaw: float = view[1]
			var dist: float = view[2]
			await _shot(dir.path_join("after-%s-front.png" % str(view[0])), Vector2i(1280, 720), func():
				_phase = "lobby"
				_photo = false
				_show_tab("garage")
				_garage.pose(yaw, 0.22, dist, 0.05)
			)
		get_tree().quit()
		return
	if mode == "livery":
		await _capture_livery(dir)
		get_tree().quit()
		return
	# Beauty camera stays on the lit side (+Z). That is the nose after import.
	await _shot(dir.path_join("01-garage.png"), Vector2i(1080, 1920), func():
		_show_tab("garage")
		_garage.pose(0.72, 0.24, 6.2, 0.12)
	)
	await _shot(dir.path_join("03-store.png"), Vector2i(1080, 1920), func():
		_show_tab("store")
	)
	await _shot(dir.path_join("02-custom-truck.png"), Vector2i(1080, 1920), func():
		_apply_show_loadout()
		_show_tab("garage")
		_garage.pose(0.34, 0.2, 5.35, 0.0)
	)
	await _shot(dir.path_join("04-play.png"), Vector2i(1080, 1920), func():
		_show_tab("play")
		_phase = "run"
		_layout_key = ""
		_relayout()
		_trail.pose_run("switchback", 175.0)
	)
	await _shot(dir.path_join("05-garage-landscape.png"), Vector2i(1920, 1080), func():
		_phase = "lobby"
		_show_tab("garage")
		_garage.pose(0.78, 0.22, 7.05, 0.1)
	)
	get_tree().quit()


func _shot(path: String, window_size: Vector2i, setup: Callable) -> void:
	var window := get_window()
	window.mode = Window.MODE_WINDOWED
	window.size = window_size
	DisplayServer.window_set_size(window_size)
	for _i in 4:
		await RenderingServer.frame_post_draw
	print("window ", DisplayServer.window_get_size(), " viewport ", get_viewport().size)
	setup.call()
	for child in _toasts.get_children():
		child.free()
	_layout_key = ""
	var frames := 6 if "part" in path or "lot" in path else (10 if "bounce" in path else (32 if "bed" in path or "garage" in path else 12))
	for _i in frames:
		_relayout()
		await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	if image.get_format() != Image.FORMAT_RGBA8:
		image.convert(Image.FORMAT_RGBA8)
	var err := image.save_png(path)
	print("captured %s %s %dx%d" % [path, error_string(err), image.get_width(), image.get_height()])


func _capture_parts(dir: String) -> void:
	Game.finish_tutorial()
	var label := _arg("--capture-label")
	if label == "":
		label = "before"
	var trucks := ["ridgehaul-summit", "ashfall-cairn", "kestrel-talon", "pebble-wren", "haulwright-twinline"]
	for id in trucks:
		Game.select_truck(id)
		await _shot(dir.path_join("part-%s-%s-front.png" % [label, id]), Vector2i(1280, 720), func():
			_phase = "lobby"
			_show_tab("garage")
			_garage.pose(0.68, 0.3, 9.4, 0.0)
		)
		await _shot(dir.path_join("part-%s-%s-side.png" % [label, id]), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(1.25, 0.26, 10.2, 0.0)
		)
	for id in ["ridgehaul-summit", "ashfall-cairn", "pebble-wren"]:
		_dress(id)
		await _shot(dir.path_join("part-%s-%s-dressed.png" % [label, id]), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.58, 0.28, 9.6, 0.0)
		)
	print("captured parts ", label)


func _capture_lot(dir: String) -> void:
	Game.finish_tutorial()
	_lot.seed_showcase()
	await _shot(dir.path_join("lot-trucks.png"), Vector2i(1280, 720), func():
		_phase = "lobby"
		_show_tab("lot")
		_lot.seed_showcase()
		_lot._rig.position = Vector3(0.2, 0.02, 6.4)
		_lot._yaw = 0.15
		_lot.hold_camera = true
		_lot._camera.position = Vector3(0.6, 3.6, 12.8)
		_lot._camera.look_at(Vector3(0.4, 1.1, 0.2), Vector3.UP)
	)
	await _shot(dir.path_join("lot-emotes.png"), Vector2i(1280, 720), func():
		_show_tab("lot")
		_lot_sheet.open_wheel(true)
	)
	await _shot(dir.path_join("lot-report.png"), Vector2i(1280, 720), func():
		_show_tab("lot")
		_lot.seed_showcase()
		_lot.report("show-b")
		_lot_sheet.open_menu(true)
		_lot_sheet._selected = "show-b"
		_lot_sheet._fill_roster()
	)
	print("captured lot")


func _dress(id: String) -> void:
	Game.select_truck(id)
	for part_id in ["wh-blade", "ti-mud", "lf-6", "bp-pre", "lt-dual", "ex-stack", "sp-wing", "wr-circuit"]:
		Game.debug_own(part_id)
		Game.equip(part_id)


func _capture_framing(dir: String, label: String) -> void:
	# Default fit, no posed override, so the shot is the framing a player gets.
	if label == "":
		label = "before"
	Game.finish_tutorial()
	var views := [
		["phone-portrait", Vector2i(1080, 1920)],
		["phone-landscape", Vector2i(2400, 1080)],
		["desktop", Vector2i(1920, 1080)],
	]
	for spec in [Catalog.truck("ridgehaul-summit"), Catalog.truck("haulwright-twinline"), Catalog.truck("hexline-sextant")]:
		Game.select_truck(str(spec["id"]))
		for view in views:
			await _shot(dir.path_join("%s-%s-%s.png" % [label, spec["id"], view[0]]), view[1], func():
				_phase = "lobby"
				_photo = false
				_show_tab("garage")
			)
	print("captured framing ", label)


func _capture_trucks(dir: String, mode: String) -> void:
	for spec in Catalog.TRUCKS:
		var id := str(spec["id"])
		Game.select_truck(id)
		await _shot(dir.path_join("%s-%s-garage.png" % [mode, id]), Vector2i(1280, 720), func():
			_phase = "lobby"
			_show_tab("garage")
			_garage.pose(0.62, 0.28, 6.6, 0.0)
		)
		await _shot(dir.path_join("%s-%s-bed.png" % [mode, id]), Vector2i(1280, 720), func():
			_show_tab("garage")
			# High angle over the tailgate, into the bed.
			_garage.look_into_bed()
			_garage.open_tailgate(true)
		)
	if mode == "after":
		Game.select_truck("ridgehaul-summit")
		await _shot(dir.path_join("after-ridgehaul-summit-bounce.png"), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.7, 0.32, 6.4, 0.2)
			_garage.nudge()
		)
	print("captured trucks ", mode, " ", Catalog.TRUCKS.size())


func _capture_heroes(dir: String) -> void:
	Game.finish_tutorial()
	for truck_id in ["ridgehaul-summit", "ridgehaul-crest", "fieldstone-quarry", "fieldstone-ledger"]:
		Game.select_truck(truck_id)
		await _shot(dir.path_join("garage-%s.png" % truck_id), Vector2i(1280, 720), func():
			_phase = "lobby"
			_show_tab("garage")
			_garage.pose(0.95, 0.32, 7.6, 0.0)
		)
		await _shot(dir.path_join("side-%s.png" % truck_id), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.95 + PI / 2.0, 0.18, 8.0, 0.0)
		)
		await _shot(dir.path_join("rear-%s.png" % truck_id), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.95 + PI, 0.32, 7.8, 0.0)
		)
	for hero_id in ["ridgehaul-crest", "fieldstone-ledger"]:
		Game.select_truck(hero_id)
		await _shot(dir.path_join("grille-%s.png" % hero_id), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.22, 0.16, 5.8, 0.0)
		)
		await _shot(dir.path_join("interior-%s.png" % hero_id), Vector2i(1280, 720), func():
			_show_tab("garage")
			_garage.pose(0.7, 0.28, 4.6, 0.0)
		)
	# Real lot. Full bodies, both heroes in front of the showcase trucks.
	Game.mark_tip("lot")
	Game.select_truck("ridgehaul-crest")
	await _shot(dir.path_join("lot-heroes.png"), Vector2i(1280, 720), func():
		_phase = "lobby"
		_show_tab("lot")
		if _tip:
			_tip.visible = false
		_lot.seed_showcase()
		var guest := TruckBuilder.build("fieldstone-ledger", Catalog.starter_loadout(Catalog.truck("fieldstone-ledger")), false, 0)
		guest.name = "LotGuest"
		guest.position = Vector3(2.4, 0.02, 3.6)
		guest.rotation.y = -0.4
		_lot.add_child(guest)
		if _lot._rig:
			_lot._rig.position = Vector3(-2.6, 0.02, 3.8)
			_lot._yaw = 0.45
		_lot.hold_camera = true
		_lot._camera.position = Vector3(0.2, 4.6, 13.6)
		_lot._camera.look_at(Vector3(0.2, 0.9, 1.2), Vector3.UP)
	)
	print("captured heroes")


func _capture_recheck(dir: String) -> void:
	Game.finish_tutorial()
	for tip_id in ["garage", "lot", "photo", "play", "store"]:
		Game.mark_tip(tip_id)
	if _tip:
		_tip.visible = false
	InputRig.device = "touch"
	InputRig.device_changed.emit("touch")
	var views: Array = [
		["kestrel-talon", "side", PI * 0.5, 0.14, 9.2],
		["kestrel-talon", "front", 2.35, 0.22, 8.2],
		["vesper-lowline", "side", PI * 0.5, 0.14, 8.8],
		["vesper-lowline", "front", 2.35, 0.22, 7.8],
	]
	for view in views:
		Game.select_truck(str(view[0]))
		var yaw: float = view[2]
		var pitch: float = view[3]
		var dist: float = view[4]
		await _shot(dir.path_join("after-%s-%s.png" % [str(view[0]), str(view[1])]), Vector2i(1280, 720), func():
			_phase = "lobby"
			_photo = false
			_show_tab("garage")
			_garage.pose(yaw, pitch, dist, 0.0)
		)
	await _shot(dir.path_join("after-ui-lot-iphone.png"), Vector2i(390, 844), func():
		_phase = "lobby"
		_photo = false
		_show_tab("lot")
		if _tip:
			_tip.visible = false
		InputRig.device = "touch"
		InputRig.device_changed.emit("touch")
		_refresh_hint()
		_lot.seed_showcase()
		_lot.hold_camera = true
		_lot._rig.position = Vector3(-1.2, 0.02, 2.4)
		_lot._yaw = 0.35
		_lot._camera.position = Vector3(0.2, 7.4, 15.2)
		_lot._camera.look_at(Vector3(0.0, 0.2, -4.5), Vector3.UP)
	)
	print("captured recheck")


func _capture_audit(dir: String) -> void:
	Game.finish_tutorial()
	for tip_id in ["garage", "lot", "photo", "play", "store"]:
		Game.mark_tip(tip_id)
	if _tip:
		_tip.visible = false
	InputRig.device = "touch"
	InputRig.device_changed.emit("touch")
	_refresh_hint()
	var views: Array = [
		["kestrel-talon", "front", 2.35, 0.22, 8.2],
		["kestrel-talon", "side", PI * 0.5, 0.14, 9.2],
		["vesper-lowline", "front", 2.35, 0.22, 7.8],
		["vesper-lowline", "side", PI * 0.5, 0.14, 8.8],
		["ridgehaul-crest", "side", PI * 0.5, 0.14, 9.4],
		["fieldstone-ledger", "side", PI * 0.5, 0.14, 9.0],
	]
	for view in views:
		Game.select_truck(str(view[0]))
		var yaw: float = view[2]
		var pitch: float = view[3]
		var dist: float = view[4]
		await _shot(dir.path_join("after-%s-%s.png" % [str(view[0]), str(view[1])]), Vector2i(1280, 720), func():
			_phase = "lobby"
			_photo = false
			_show_tab("garage")
			_garage.pose(yaw, pitch, dist, 0.05)
		)
	var parts := dir.path_join("contact-parts")
	DirAccess.make_dir_recursive_absolute(parts)
	for spec in Catalog.TRUCKS:
		var id := str(spec["id"])
		Game.select_truck(id)
		await _shot(parts.path_join("%s.png" % id), Vector2i(480, 270), func():
			_show_tab("garage")
			_garage.pose(0.72, 0.22, 7.4, 0.08)
		)
	await _shot(dir.path_join("after-ui-lot-iphone.png"), Vector2i(390, 844), func():
		_phase = "lobby"
		_photo = false
		_show_tab("lot")
		if _tip:
			_tip.visible = false
		InputRig.device = "touch"
		InputRig.device_changed.emit("touch")
		_refresh_hint()
		_lot.seed_showcase()
		_lot.hold_camera = true
		_lot._rig.position = Vector3(-1.2, 0.02, 2.4)
		_lot._yaw = 0.35
		_lot._camera.position = Vector3(0.2, 7.4, 15.2)
		_lot._camera.look_at(Vector3(0.0, 0.2, -4.5), Vector3.UP)
	)
	print("captured audit")


func _capture_ui(dir: String) -> void:
	Game.tutorial_done = false
	_front.show_splash()
	await _shot(dir.path_join("ui-splash.png"), Vector2i(1280, 720), func():
		_front.show_splash()
	)
	await _shot(dir.path_join("ui-title.png"), Vector2i(1280, 720), func():
		_front.show_title()
	)
	await _shot(dir.path_join("ui-tutorial.png"), Vector2i(1280, 720), func():
		_front.show_tutorial(0)
	)
	_front.skip_all()
	Game.finish_tutorial()
	await _shot(dir.path_join("ui-focus.png"), Vector2i(1280, 720), func():
		_phase = "lobby"
		_show_tab("garage")
		if _nav.get_child_count() > 0:
			var btn := _nav.get_child(0) as Control
			btn.grab_focus()
	)
	await _shot(dir.path_join("ui-settings.png"), Vector2i(1280, 720), func():
		_settings.open_panel()
	)
	_settings.visible = false
	await _shot(dir.path_join("ui-play.png"), Vector2i(1080, 1920), func():
		_show_tab("play")
	)
	await _shot(dir.path_join("ui-garage-phone.png"), Vector2i(1080, 1920), func():
		_show_tab("garage")
		_garage.pose(0.7, 0.28, 6.8, 0.15)
	)
	await _shot(dir.path_join("ui-garage-desktop.png"), Vector2i(1920, 1080), func():
		_show_tab("garage")
		_garage.pose(0.75, 0.26, 7.2, 0.1)
	)
	print("captured ui")


func _capture_livery(dir: String) -> void:
	Game.finish_tutorial()
	Game.mark_tip("livery")
	Game.mark_tip("photo")
	Game.mark_tip("garage")
	_capture_clean = true
	if _tip:
		_tip.visible = false
	var shots := [
		["livery-stripes-kestrel.png", "kestrel-talon", "violet", "gloss", [
			{"item": "lv-st-dual", "side": "both"},
			{"item": "lv-st-hood", "side": "both"},
		]],
		["livery-camo-veldt.png", "veldt-meridian", "sand", "matte", [
			{"item": "lv-wr-desert", "region": "full"},
		]],
		["livery-chameleon-vesper.png", "vesper-lowline", "ink", "metallic", [
			{"item": "lv-wr-chameleon", "region": "full"},
		]],
		["livery-sponsors-halcyon.png", "halcyon-broadside", "sage", "gloss", [
			{"item": "lv-dc-pylon", "panel": "door", "u": 0.62, "v": 0.58, "scale": 0.9},
			{"item": "lv-dc-driftwick", "panel": "hood", "u": 0.5, "v": 0.78, "scale": 0.8},
			{"item": "lv-tx-number", "panel": "door", "u": 0.42, "v": 0.62, "text": "17"},
		]],
		["livery-flames-marigold.png", "marigold-sundial", "crimson", "gloss", [
			{"item": "lv-st-flames", "side": "both"},
			{"item": "lv-st-scallop", "side": "both"},
		]],
		["livery-koiflame-light.png", "haulwright-twinline", "porcelain", "gloss", [
			{"item": "lv-dc-koi-word", "panel": "door", "u": 0.58, "v": 0.58, "scale": 1.4},
			{"item": "lv-dc-koi-lock", "panel": "hood", "u": 0.5, "v": 0.8, "scale": 1.2},
		]],
		["livery-koiflame-dark.png", "northline-harbor", "ink", "gloss", [
			{"item": "lv-dc-koi-word-blue", "panel": "door", "u": 0.58, "v": 0.6, "scale": 1.35},
			{"item": "lv-dc-koi-mark", "panel": "hood", "u": 0.48, "v": 0.78, "scale": 0.9},
		]],
	]
	for shot in shots:
		_wear_livery(str(shot[1]), str(shot[2]), str(shot[3]), shot[4])
		await _shot(dir.path_join(str(shot[0])), Vector2i(1280, 720), func():
			_phase = "lobby"
			_set_photo(true)
			_capture_clean = true
			_garage.pose(0.62, 0.28, 8.2, 0.0)
		)
	_capture_clean = false
	_set_photo(false)
	_wear_livery("ridgehaul-summit", "copper", "gloss", [
		{"item": "lv-st-tri70", "side": "both"},
		{"item": "lv-dc-star", "panel": "door", "u": 0.7, "v": 0.7, "scale": 0.45},
		{"item": "lv-tx-name", "panel": "door", "u": 0.45, "v": 0.55, "text": "SUMMIT"},
	])
	await _shot(dir.path_join("livery-ui.png"), Vector2i(1440, 900), func():
		_phase = "lobby"
		_show_tab("garage")
		_garage_sheet.show_livery("stripe")
		_garage.pose(0.9, 0.32, 9.0, 0.0)
	)
	await _shot(dir.path_join("livery-layers.png"), Vector2i(1440, 900), func():
		_show_tab("garage")
		_garage_sheet.show_livery("layers")
		_garage.pose(0.9, 0.32, 9.0, 0.0)
	)
	print("captured livery")


func _wear_livery(truck_id: String, paint_id: String, finish_id: String, layers: Array) -> void:
	for spec in layers:
		Game.debug_own(str(spec["item"]))
	Game.select_truck(truck_id)
	Game.set_paint(paint_id)
	Game.set_finish(finish_id)
	var built: Array = []
	for spec in layers:
		var layer := LiveryCatalog.make_layer(str(spec["item"]))
		for key in spec.keys():
			if key != "item":
				layer[key] = spec[key]
		built.append(LiveryCatalog._clean_layer(layer, Game.owned))
	Game.loadout()["livery"] = {"layers": built}
	Game.livery_selected = built.size() - 1
	Game._commit([])


func _apply_show_loadout() -> void:
	for part_id in ["wh-blade", "ti-mud", "lf-4", "bp-pre", "lt-dual", "ex-stack", "sp-wing", "wr-circuit"]:
		Game.debug_own(part_id)
	Game.select_truck("ridgehaul-summit")
	Game.set_paint("sea")
	Game.set_finish("metallic")
	for part_id in ["wh-blade", "ti-mud", "lf-4", "bp-pre", "lt-dual", "ex-stack", "sp-wing", "wr-circuit"]:
		Game.equip(part_id)
