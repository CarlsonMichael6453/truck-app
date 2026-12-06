class_name LiveryPanel
extends RefCounted

## Livery bay: stripes, wraps, decals, text, and the layer stack.
## Buttons stay in the focus chain so a pad or the keyboard can run the whole tab.


static func build(sub: String, on_sub: Callable) -> Control:
	var root := VBoxContainer.new()
	root.name = "LiveryAnchor"
	root.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	root.add_theme_constant_override("separation", 8)
	root.mouse_filter = Control.MOUSE_FILTER_PASS
	root.add_child(UiKit.label("Livery", 22, UiKit.CREAM, true))
	root.add_child(UiKit.label("Layers stack on the paint. Drag a decal on the truck, or use Place with the arrows and the right stick.", 14, UiKit.MUTED))
	var chips := HFlowContainer.new()
	chips.add_theme_constant_override("h_separation", 8)
	chips.add_theme_constant_override("v_separation", 8)
	for pair in [["Stripes", "stripe"], ["Wraps", "wrap"], ["Decals", "decal"], ["Text", "text"], ["Layers", "layers"]]:
		var chip := UiKit.button(str(pair[0]), "copper" if sub == str(pair[1]) else "panel")
		chip.pressed.connect(on_sub.bind(str(pair[1])))
		chips.add_child(chip)
	root.add_child(chips)
	var layers := _layers()
	root.add_child(UiKit.label("%d / %d layers" % [layers.size(), LiveryCatalog.MAX_LAYERS], 14, UiKit.COPPER))
	if sub == "layers":
		root.add_child(_layer_list(layers))
	else:
		root.add_child(_grid(sub))
	if Game.livery_selected >= 0 and Game.livery_selected < layers.size():
		root.add_child(_editor(layers[Game.livery_selected], Game.livery_selected))
	return root


static func _layers() -> Array:
	var livery = Game.loadout().get("livery", {})
	if livery is Dictionary and livery.get("layers") is Array:
		return livery["layers"]
	return []


static func _grid(cat: String) -> Control:
	var grid := GridContainer.new()
	grid.columns = 3
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	for entry in LiveryCatalog.of_cat(cat):
		grid.add_child(_thumb(entry))
	return grid


static func _thumb(entry: Dictionary) -> Control:
	var id := str(entry["id"])
	var owned := LiveryCatalog.owns(id, Game.owned)
	var button := Button.new()
	button.focus_mode = Control.FOCUS_ALL
	button.custom_minimum_size = Vector2(104, 132)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.icon = LiveryBake.thumbnail(id)
	button.expand_icon = true
	button.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	button.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
	button.text = str(entry["name"])
	button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	button.clip_text = true
	button.add_theme_font_size_override("font_size", 13)
	button.add_theme_stylebox_override("focus", UiKit.focus_style())
	var border := UiKit.COPPER if owned else Color(1, 1, 1, 0.08)
	button.add_theme_stylebox_override("normal", UiKit.box(UiKit.PANEL2, 14, border))
	button.pressed.connect(_activate.bind(id))
	return button


static func _activate(id: String) -> void:
	if LiveryCatalog.owns(id, Game.owned):
		Game.livery_add(id)
		return
	var entry := LiveryCatalog.item(id)
	var gate := str(entry.get("gate", "coins"))
	if gate == "coins":
		Game.buy_livery(id, "coins")
	elif gate == "store":
		Game.ui_click.emit("tap")
		Game.toast_emitted.emit("That one is in the store kit.")
	elif gate == "quest":
		Game.toast_emitted.emit("Finish the bay quest that unlocks it.")
	elif gate == "daily":
		Game.toast_emitted.emit("The daily bay hands this out.")


static func _layer_list(layers: Array) -> Control:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	if layers.is_empty():
		box.add_child(UiKit.label("No layers yet. Add a stripe, a wrap, or a decal.", 14, UiKit.MUTED))
		return box
	for index in range(layers.size() - 1, -1, -1):
		var layer: Dictionary = layers[index]
		var entry := LiveryCatalog.item(str(layer.get("item", "")))
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		var name := str(entry.get("name", "Layer"))
		var select := UiKit.button(name, "copper" if index == Game.livery_selected else "panel")
		select.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		select.pressed.connect(Game.livery_select.bind(index))
		row.add_child(select)
		var up := UiKit.button("Up", "panel")
		up.custom_minimum_size = Vector2(56, 48)
		up.pressed.connect(Game.livery_move.bind(index, 1))
		var down := UiKit.button("Down", "panel")
		down.custom_minimum_size = Vector2(72, 48)
		down.pressed.connect(Game.livery_move.bind(index, -1))
		var delete := UiKit.button("Del", "panel")
		delete.custom_minimum_size = Vector2(56, 48)
		delete.pressed.connect(Game.livery_delete.bind(index))
		row.add_child(up)
		row.add_child(down)
		row.add_child(delete)
		box.add_child(row)
	return box


static func _editor(layer: Dictionary, index: int) -> Control:
	var entry := LiveryCatalog.item(str(layer.get("item", "")))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 8)
	box.add_child(UiKit.label(str(entry.get("name", "Layer")), 20, UiKit.CREAM, true))
	var blurb := UiKit.label(str(entry.get("blurb", "")), 14, UiKit.MUTED)
	blurb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(blurb)
	var locked := not bool(entry.get("tint", true))
	if locked:
		box.add_child(UiKit.label("Official colors. Scale, rotate, mirror, and opacity only.", 14, UiKit.COPPER))
	else:
		box.add_child(_colors(layer, index, int(entry.get("colors", 1))))
		box.add_child(_choice_row("Finish", str(layer.get("finish", "gloss")), ["gloss", "matte", "metallic", "chrome"], func(value: String): Game.livery_patch(index, {"finish": value})))
	if str(entry.get("cat", "")) == "stripe" or str(entry.get("cat", "")) == "decal":
		box.add_child(_choice_row("Side", str(layer.get("side", "both")), ["both", "left", "right"], func(value: String): Game.livery_patch(index, {"side": value})))
	if str(entry.get("cat", "")) == "wrap":
		box.add_child(_choice_row("Cover", str(layer.get("region", "full")), ["full", "hood", "roof", "lower", "split"], func(value: String): Game.livery_patch(index, {"region": value})))
	if str(entry.get("cat", "")) == "text":
		var edit := LineEdit.new()
		edit.text = str(layer.get("text", ""))
		edit.max_length = 16
		edit.placeholder_text = "Text"
		edit.custom_minimum_size = Vector2(0, 48)
		edit.add_theme_color_override("font_color", UiKit.CREAM)
		edit.add_theme_color_override("caret_color", UiKit.COPPER)
		edit.focus_mode = Control.FOCUS_ALL
		edit.text_submitted.connect(func(value: String): Game.livery_patch(index, {"text": value}))
		edit.focus_exited.connect(func(): Game.livery_patch(index, {"text": edit.text}))
		box.add_child(edit)
		box.add_child(_choice_row("Font", str(layer.get("font", "oswald")), ["oswald", "figtree", "anton"], func(value: String): Game.livery_patch(index, {"font": value})))
	if str(entry.get("cat", "")) in ["decal", "text"]:
		box.add_child(_choice_row("Panel", str(layer.get("panel", "door")), ["hood", "roof", "door", "bed", "rocker", "tail", "nose", "plate", "windshield"], func(value: String): Game.livery_patch(index, {"panel": value, "u": 0.5, "v": 0.55})))
		box.add_child(_step_row(index))
		var place := UiKit.button("Orbit camera" if Game.livery_place else "Place on truck", "copper" if Game.livery_place else "panel")
		place.pressed.connect(Game.toggle_livery_place)
		box.add_child(place)
		var gesture := HBoxContainer.new()
		gesture.add_theme_constant_override("separation", 8)
		for mode in ["move", "rotate", "scale"]:
			var chip := UiKit.button(str(mode).capitalize(), "copper" if Game.livery_gesture == str(mode) else "panel")
			chip.pressed.connect(Game.set_livery_gesture.bind(str(mode), index))
			gesture.add_child(chip)
		box.add_child(gesture)
	return box


static func _colors(layer: Dictionary, index: int, count: int) -> Control:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 4)
	var colors: Array = layer.get("colors", [])
	for slot in count:
		box.add_child(UiKit.label("Color %d" % (slot + 1), 12, UiKit.MUTED))
		var row := HFlowContainer.new()
		row.add_theme_constant_override("h_separation", 6)
		row.add_theme_constant_override("v_separation", 6)
		var current := str(colors[slot]) if slot < colors.size() else ""
		for hex in LiveryCatalog.PALETTE:
			var swatch := Button.new()
			swatch.focus_mode = Control.FOCUS_ALL
			swatch.custom_minimum_size = Vector2(36, 36)
			var border := UiKit.COPPER if hex == current else Color(1, 1, 1, 0.08)
			swatch.add_theme_stylebox_override("normal", UiKit.box(Color.html(hex), 8, border))
			swatch.add_theme_stylebox_override("focus", UiKit.focus_style(Color.html(hex)))
			swatch.pressed.connect(_set_color.bind(index, slot, hex))
			row.add_child(swatch)
		box.add_child(row)
	return box


static func _set_color(index: int, slot: int, hex: String) -> void:
	var layers := _layers()
	if index < 0 or index >= layers.size():
		return
	var colors: Array = (layers[index] as Dictionary).get("colors", []).duplicate()
	while colors.size() <= slot:
		colors.append(hex)
	colors[slot] = hex
	Game.livery_patch(index, {"colors": colors})


static func _choice_row(title: String, current: String, values: Array, on_pick: Callable) -> Control:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 4)
	box.add_child(UiKit.label(title, 12, UiKit.MUTED))
	var row := HFlowContainer.new()
	row.add_theme_constant_override("h_separation", 6)
	row.add_theme_constant_override("v_separation", 6)
	for value in values:
		var chip := UiKit.button(str(value).capitalize(), "copper" if str(value) == current else "panel")
		chip.pressed.connect(on_pick.bind(str(value)))
		row.add_child(chip)
	box.add_child(row)
	return box


static func _step_row(index: int) -> Control:
	var row := HFlowContainer.new()
	row.add_theme_constant_override("h_separation", 6)
	row.add_theme_constant_override("v_separation", 6)
	var steps := [
		["Nudge left", {"u": -0.04}], ["Nudge right", {"u": 0.04}],
		["Nudge up", {"v": 0.04}], ["Nudge down", {"v": -0.04}],
		["Rotate −", {"rot": -15.0}], ["Rotate +", {"rot": 15.0}],
		["Smaller", {"scale": 0.85}], ["Larger", {"scale": 1.18}],
		["Fainter", {"opacity": -0.1}], ["Stronger", {"opacity": 0.1}],
	]
	for step in steps:
		var button := UiKit.button(str(step[0]), "panel")
		button.pressed.connect(Game.livery_nudge_layer.bind(index, step[1]))
		row.add_child(button)
	var mirror := UiKit.button("Mirror", "panel")
	mirror.pressed.connect(func():
		var layers := _layers()
		if index >= 0 and index < layers.size():
			Game.livery_patch(index, {"mirror": not bool((layers[index] as Dictionary).get("mirror", false))})
	)
	row.add_child(mirror)
	return row
