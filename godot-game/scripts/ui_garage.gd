class_name GarageSheet
extends DragScroll

signal open_store
signal garage_action(action: String)
signal spin_preview(on: bool)
signal coach(id: String)

var _category := "paint"
var _livery_sub := "stripe"
var _pin_livery := false
var _more_actions := false
var _scroll_px := 0
var _scroller: ScrollContainer


func _ready() -> void:
	horizontal_scroll_mode = SCROLL_MODE_DISABLED
	vertical_scroll_mode = SCROLL_MODE_AUTO
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	size_flags_vertical = Control.SIZE_EXPAND_FILL
	super._ready()
	Game.changed.connect(func(): refresh.call_deferred())
	refresh()


func refresh() -> void:
	if _scroller:
		_scroll_px = _scroller.scroll_horizontal
	var keep_y := scroll_vertical
	for child in get_children():
		remove_child(child)
		child.queue_free()
	_scroller = null
	var box := VBoxContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	box.add_theme_constant_override("separation", 8)
	box.mouse_filter = Control.MOUSE_FILTER_PASS
	var spec := Game.truck()
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	var prev := UiKit.button("‹", "panel")
	prev.custom_minimum_size = Vector2(88, 80)
	var index := 0
	for i in Catalog.TRUCKS.size():
		if Catalog.TRUCKS[i]["id"] == spec["id"]:
			index = i
	prev.pressed.connect(func(): Game.select_truck(str(Catalog.TRUCKS[(index + Catalog.TRUCKS.size() - 1) % Catalog.TRUCKS.size()]["id"])))
	var nxt := UiKit.button("›", "panel")
	nxt.custom_minimum_size = Vector2(88, 80)
	nxt.pressed.connect(func(): Game.select_truck(str(Catalog.TRUCKS[(index + 1) % Catalog.TRUCKS.size()]["id"])))
	var title_box := VBoxContainer.new()
	title_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var brand := UiKit.label(str(spec["brand"]).to_upper(), 20, UiKit.MUTED)
	brand.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var model := UiKit.label(str(spec["model"]), 36, UiKit.CREAM, true)
	model.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var role := UiKit.label("%s  ·  %d / %d" % [str(spec["role"]), index + 1, Catalog.TRUCKS.size()], 20, UiKit.COPPER)
	role.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title_box.add_child(brand)
	title_box.add_child(model)
	title_box.add_child(role)
	row.add_child(prev)
	row.add_child(title_box)
	row.add_child(nxt)
	box.add_child(row)
	var blurb := UiKit.label(str(spec["blurb"]), 20, UiKit.MUTED)
	blurb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(blurb)
	box.add_child(_stats_block())
	box.add_child(_action_row())
	box.add_child(_builds_block())
	# Wraps to a second line on a phone so every category stays in view.
	var chips := HFlowContainer.new()
	chips.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	chips.add_theme_constant_override("h_separation", 8)
	chips.add_theme_constant_override("v_separation", 8)
	for cat in Catalog.CATEGORIES:
		var id := str(cat["id"])
		var chip := UiKit.button(str(cat["label"]), "copper" if id == _category else "panel")
		chip.custom_minimum_size.y = 68
		chip.add_theme_font_size_override("font_size", 22)
		chip.pressed.connect(_pick_category.bind(id))
		chips.add_child(chip)
	box.add_child(chips)
	if _category == "paint":
		box.add_child(_paint_block())
	elif _category == "livery":
		box.add_child(LiveryPanel.build(_livery_sub, _set_livery_sub))
	else:
		if _category == "wheel":
			box.add_child(_rim_finishes())
		box.add_child(_part_row())
	spin_preview.emit(_category == "wheel" or _category == "tire")
	var part_owned := 0
	for owned_id in Game.owned:
		if not Catalog.part(str(owned_id)).is_empty():
			part_owned += 1
	var count := UiKit.label("%d of %d parts in the bay" % [part_owned, Catalog.PARTS.size()], 20, UiKit.MUTED)
	box.add_child(count)
	add_child(box)
	scroll_vertical = keep_y
	set_deferred("scroll_vertical", keep_y)
	if _scroller:
		_scroller.scroll_horizontal = _scroll_px
		_scroller.set_deferred("scroll_horizontal", _scroll_px)


func _stats_block() -> Control:
	var stats := TruckStats.evaluate(Game.truck(), Game.loadout())
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 6)
	var rows := [
		["Power", "%d hp" % int(stats["power"]), float(stats["power_bar"])],
		["Weight", "%d kg" % int(stats["mass"]), float(stats["weight_bar"])],
		["Handling", "%d" % int(stats["handling"]), float(stats["handling_bar"])],
		["Off-road", "%d" % int(stats["offroad"]), float(stats["offroad_bar"])],
		["Grip", "%.2f" % float(stats["grip"]), float(stats["grip_bar"])],
	]
	for row in rows:
		var label := UiKit.label("%s  %s" % [row[0], row[1]], 20, UiKit.CREAM)
		label.custom_minimum_size = Vector2(150, 0)
		grid.add_child(label)
		var bar := ColorRect.new()
		bar.custom_minimum_size = Vector2(120, 10)
		bar.color = UiKit.INK
		bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var fill := ColorRect.new()
		fill.color = UiKit.COPPER
		fill.set_anchors_preset(Control.PRESET_FULL_RECT)
		fill.anchor_right = float(row[2])
		fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
		bar.add_child(fill)
		grid.add_child(bar)
	return grid


func _action_row() -> Control:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 8)
	var primary := _action_buttons([
		["Rev", "rev"], ["Horn", "horn"], ["Photo", "photo"], ["Save build", "save"],
	])
	var extra := _action_buttons([
		["Bump", "bump"], ["Articulate", "articulate"], ["Tailgate", "tailgate"],
		["Bed view", "bed"], ["Reset view", "reset"], ["Crash test", "crash"], ["Repair", "repair"],
	])
	var more := UiKit.button("Less" if _more_actions else "More", "copper")
	more.custom_minimum_size = Vector2(100, 84)
	more.add_theme_font_size_override("font_size", 22)
	extra.visible = _more_actions
	more.pressed.connect(func():
		_more_actions = not _more_actions
		extra.visible = _more_actions
		more.text = "Less" if _more_actions else "More"
	)
	primary.add_child(more)
	box.add_child(primary)
	box.add_child(extra)
	return box


func _action_buttons(actions: Array) -> HFlowContainer:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 8)
	flow.add_theme_constant_override("v_separation", 8)
	for pair in actions:
		var btn := UiKit.button(str(pair[0]), "panel")
		btn.custom_minimum_size = Vector2(104, 84)
		btn.add_theme_font_size_override("font_size", 22)
		btn.pressed.connect(_emit_action.bind(str(pair[1])))
		flow.add_child(btn)
	return flow


func _builds_block() -> Control:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	if Game.builds.is_empty():
		box.add_child(UiKit.label("Save a build to compare it later.", 20, UiKit.MUTED))
		return box
	box.add_child(UiKit.label("Saved builds", 20, UiKit.COPPER))
	var current := TruckStats.evaluate(Game.truck(), Game.loadout())
	for index in Game.builds.size():
		var entry: Dictionary = Game.builds[index]
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		var spec := Catalog.truck(str(entry.get("truck_id", "")))
		var other := TruckStats.evaluate(spec, entry.get("loadout", {}))
		var text := UiKit.label("%s  ·  %d hp vs %d now" % [str(entry.get("name", "Bay")), int(other["power"]), int(current["power"])], 14, UiKit.CREAM)
		text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(text)
		var load := UiKit.button("Load", "copper")
		load.pressed.connect(Game.load_build.bind(index))
		row.add_child(load)
		box.add_child(row)
	return box


func _emit_action(action: String) -> void:
	garage_action.emit(action)


func _process(delta: float) -> void:
	super._process(delta)
	if not _pin_livery:
		return
	var anchor := find_child("LiveryAnchor", true, false)
	if anchor:
		scroll_vertical = maxi(int(anchor.position.y) - 8, 0)


func show_livery(sub: String) -> void:
	_category = "livery"
	_livery_sub = sub
	_pin_livery = true
	refresh()


func _set_livery_sub(id: String) -> void:
	_livery_sub = id
	refresh()


func _pick_category(id: String) -> void:
	_category = id
	_scroll_px = 0
	_pin_livery = false
	if id == "livery":
		coach.emit("livery")
	# The chip that emitted this is still inside the signal. Free it next frame.
	refresh.call_deferred()


func _paint_block() -> Control:
	var box := VBoxContainer.new()
	box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	box.add_theme_constant_override("separation", 8)
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	var current := str(Game.loadout().get("paint", ""))
	for paint in Catalog.PAINTS:
		var id := str(paint["id"])
		var swatch := Button.new()
		swatch.text = ""
		swatch.custom_minimum_size = Vector2(0, 58)
		swatch.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		swatch.focus_mode = Control.FOCUS_ALL
		swatch.add_theme_stylebox_override("focus", UiKit.focus_style(Color.html(str(paint["hex"]))))
		var border := UiKit.COPPER if id == current else Color(1, 1, 1, 0.08)
		swatch.add_theme_stylebox_override("normal", UiKit.box(Color.html(str(paint["hex"])), 16, border))
		swatch.add_theme_stylebox_override("hover", UiKit.box(Color.html(str(paint["hex"])), 16, border))
		swatch.add_theme_stylebox_override("pressed", UiKit.box(Color.html(str(paint["hex"])), 16, UiKit.COPPER))
		swatch.pressed.connect(Game.set_paint.bind(id))
		grid.add_child(swatch)
	box.add_child(grid)
	var name := UiKit.label(str(Catalog.paint(current).get("name", "")), 18, UiKit.CREAM)
	box.add_child(name)
	var finishes := HBoxContainer.new()
	finishes.add_theme_constant_override("separation", 8)
	var finish_id := str(Game.loadout().get("finish", "gloss"))
	for finish in Catalog.FINISHES:
		var id := str(finish["id"])
		var chip := UiKit.button(str(finish["name"]), "copper" if id == finish_id else "panel")
		chip.pressed.connect(Game.set_finish.bind(id))
		finishes.add_child(chip)
	var finish_scroll := DragScroll.new()
	finish_scroll.name = "FinishScroll"
	finish_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	finish_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	finish_scroll.custom_minimum_size = Vector2(0, 76)
	finish_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	finish_scroll.add_child(finishes)
	box.add_child(finish_scroll)
	return box


func _rim_finishes() -> Control:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 8)
	flow.add_theme_constant_override("v_separation", 8)
	var current := str(Game.loadout().get("rimfinish", "polished"))
	for finish in Catalog.RIM_FINISHES:
		var id := str(finish["id"])
		var chip := UiKit.button(str(finish["name"]), "copper" if id == current else "panel")
		chip.pressed.connect(Game.set_rim_finish.bind(id))
		flow.add_child(chip)
	return flow


func _part_row() -> Control:
	_scroller = DragScroll.new()
	_scroller.name = "PartScroll"
	_scroller.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_scroller.custom_minimum_size = Vector2(0, 250)
	_scroller.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	_scroller.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	var equipped := str(Game.loadout().get(_category, ""))
	for part in Catalog.parts_for(_category):
		row.add_child(_card(part, equipped))
	_scroller.add_child(row)
	return _scroller


func _card(part: Dictionary, equipped: String) -> Control:
	var id := str(part["id"])
	var rarity := str(part["rarity"])
	var on := id == equipped
	var border := Color(1, 1, 1, 0.08)
	if on:
		border = UiKit.COPPER
	elif rarity == "legendary":
		border = Color.html(str(Catalog.RARITY_COLOR["legendary"]))
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(230, 0)
	panel.add_theme_stylebox_override("panel", UiKit.box(UiKit.PANEL2, 18, border))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 4)
	var tag := UiKit.label(Catalog.rarity_label(rarity).to_upper(), 12, Color.html(str(Catalog.RARITY_COLOR.get(rarity, "#b7c0cc"))))
	var title := UiKit.label(str(part["name"]), 26, UiKit.CREAM, true)
	title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var blurb := UiKit.label(str(part["blurb"]), 14, UiKit.MUTED)
	blurb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	blurb.custom_minimum_size = Vector2(200, 52)
	box.add_child(tag)
	box.add_child(title)
	box.add_child(blurb)
	if Game.owned.has(id):
		var btn := UiKit.button("Equipped" if on else "Equip", "panel" if on else "copper")
		btn.pressed.connect(Game.equip.bind(id))
		box.add_child(btn)
	else:
		var coins := UiKit.button("%s coins" % Catalog.commas(int(part["coins"])), "copper")
		coins.disabled = Game.coins < int(part["coins"])
		coins.pressed.connect(Game.buy.bind(id, "coins"))
		var cores := UiKit.button("%d Cores" % int(part["cores"]), "panel")
		cores.disabled = Game.cores < int(part["cores"])
		cores.pressed.connect(Game.buy.bind(id, "cores"))
		box.add_child(coins)
		box.add_child(cores)
		if Game.cores < int(part["cores"]):
			var link := UiKit.button("Get Cores", "ghost")
			link.custom_minimum_size.y = 32
			link.pressed.connect(open_store.emit)
			box.add_child(link)
	panel.add_child(box)
	return panel
