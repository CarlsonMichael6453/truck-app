class_name PostcardOverlay
extends Control

## Bay postcard, ported from the web app. The captured bay photo sits on a
## cream card; pick a sticker, tap the photo to place it, save the PNG.
## The card itself carries no text, same as the web postcard.

signal closed

const CARD := Vector2(1000, 760)
const PHOTO := Rect2(44, 44, 912, 610)
const STICKER_SIZE := 40.0
const KINDS: Array[String] = ["star", "flame", "sun", "bolt", "heart", "shield"]
const LABELS := {
	"star": "Star", "flame": "Flame", "sun": "Sun",
	"bolt": "Lightning", "heart": "Heart", "shield": "Route shield",
}

var _selected := "star"
var _placed: Array[Dictionary] = []
var _viewport: SubViewport
var _canvas: Canvas
var _display: TextureRect
var _chips: Dictionary = {}


class Canvas:
	extends Control

	var photo: Texture2D
	var placed: Array = []

	func _draw() -> void:
		var card := Rect2(Vector2.ZERO, Vector2(1000, 760))
		draw_rect(card, Color("f1e7d0"))
		draw_rect(Rect2(14, 14, 972, 732), Color("c9b48a"), false, 3.0)
		# Photo frame: a soft shadow, then the white mat.
		var frame := PostcardOverlay.PHOTO.grow(10.0)
		draw_rect(frame.grow(2.0).grow_individual(0, 6, 0, 6), Color(0.12, 0.08, 0.04, 0.18))
		draw_rect(frame, Color.WHITE)
		if photo:
			var tex_size := photo.get_size()
			var scale := maxf(PostcardOverlay.PHOTO.size.x / tex_size.x, PostcardOverlay.PHOTO.size.y / tex_size.y)
			var src_size := Vector2(PostcardOverlay.PHOTO.size.x / scale, PostcardOverlay.PHOTO.size.y / scale)
			var src_pos := (tex_size - src_size) * 0.5
			draw_texture_rect_region(photo, PostcardOverlay.PHOTO, Rect2(src_pos, src_size))
		for item in placed:
			var at := PostcardOverlay.PHOTO.position + Vector2(float(item["x"]), float(item["y"])) * PostcardOverlay.PHOTO.size
			_sticker(str(item["kind"]), at, PostcardOverlay.STICKER_SIZE)

	func _cubic(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, t: float) -> Vector2:
		var u := 1.0 - t
		return u * u * u * p0 + 3.0 * u * u * t * p1 + 3.0 * u * t * t * p2 + t * t * t * p3

	func _path(segments: Array, steps := 10) -> PackedVector2Array:
		# segments: [start, [c1, c2, end], [c1, c2, end], ...] in local coords.
		var pts := PackedVector2Array()
		var from: Vector2 = segments[0]
		pts.append(from)
		for i in range(1, segments.size()):
			var seg: Array = segments[i]
			for s in range(1, steps + 1):
				pts.append(_cubic(from, seg[0], seg[1], seg[2], float(s) / float(steps)))
			from = seg[2]
		return pts

	func _fill(pts: PackedVector2Array, fill: Color, outline: Color, width: float) -> void:
		draw_colored_polygon(pts, fill)
		var ring := PackedVector2Array(pts)
		ring.append(pts[0])
		draw_polyline(ring, outline, width, true)

	func _sticker(kind: String, at: Vector2, s: float) -> void:
		match kind:
			"star":
				var pts := PackedVector2Array()
				for i in 10:
					var r := s if i % 2 == 0 else s * 0.45
					var a := -PI / 2.0 + float(i) * PI / 5.0
					pts.append(at + Vector2(cos(a), sin(a)) * r)
				_fill(pts, Color("f2c56e"), Color("8a5a18"), 3.0)
			"flame":
				var raw := _path([
					Vector2(0, 1.0),
					[Vector2(-0.9, 0.45), Vector2(-0.55, -0.1), Vector2(-0.28, -0.55)],
					[Vector2(-0.12, -0.25), Vector2(0.05, -0.3), Vector2(0.12, -0.95)],
					[Vector2(0.55, -0.35), Vector2(0.85, 0.1), Vector2(0.62, 0.55)],
					[Vector2(0.45, 0.85), Vector2(0.2, 1.0), Vector2(0, 1.0)],
				])
				var pts := PackedVector2Array()
				for p in raw:
					pts.append(at + p * s)
				_fill(pts, Color("f07f2e"), Color("8a2f1d"), 3.0)
				var inner := PackedVector2Array()
				for p in raw:
					inner.append(at + Vector2(p.x * 0.5, 0.35 + p.y * 0.55) * s)
				draw_colored_polygon(inner, Color("f7c948"))
			"sun":
				for i in 8:
					var a := float(i) * PI / 4.0
					draw_line(at + Vector2(cos(a), sin(a)) * s * 0.62, at + Vector2(cos(a), sin(a)) * s * 0.95, Color("d98a16"), 5.0, true)
				draw_circle(at, s * 0.52, Color("f6b73c"))
				draw_arc(at, s * 0.52, 0, TAU, 40, Color("b96f0e"), 3.0, true)
			"bolt":
				var pts := PackedVector2Array([
					at + Vector2(0.25, -1.0) * s, at + Vector2(-0.45, 0.18) * s,
					at + Vector2(-0.02, 0.18) * s, at + Vector2(-0.25, 1.0) * s,
					at + Vector2(0.5, -0.22) * s, at + Vector2(0.05, -0.22) * s,
				])
				_fill(pts, Color("ffe45e"), Color("a8740a"), 3.0)
			"heart":
				var raw := _path([
					Vector2(0, 0.85),
					[Vector2(-1.05, 0.1), Vector2(-0.72, -0.85), Vector2(0, -0.3)],
					[Vector2(0.72, -0.85), Vector2(1.05, 0.1), Vector2(0, 0.85)],
				])
				var pts := PackedVector2Array()
				for p in raw:
					pts.append(at + p * s)
				_fill(pts, Color("e14b5a"), Color("8e2432"), 3.0)
			"shield":
				var raw := _path([
					Vector2(-0.8, -0.55),
					[Vector2(-0.267, -0.55), Vector2(0.267, -0.55), Vector2(0.8, -0.55)],
					[Vector2(0.8, -0.333), Vector2(0.8, -0.117), Vector2(0.8, 0.1)],
					[Vector2(0.8, 0.62), Vector2(0.4, 0.82), Vector2(0, 1.0)],
					[Vector2(-0.4, 0.82), Vector2(-0.8, 0.62), Vector2(-0.8, 0.1)],
					[Vector2(-0.8, -0.117), Vector2(-0.8, -0.333), Vector2(-0.8, -0.55)],
				])
				var pts := PackedVector2Array()
				for p in raw:
					pts.append(at + p * s)
				_fill(pts, Color("f4f4f1"), Color("1c1e22"), 4.0)
				draw_rect(Rect2(at + Vector2(-0.8, -0.55) * s, Vector2(1.6, 0.34) * s), Color("1c1e22"))
				draw_circle(at + Vector2(0, 0.28) * s, s * 0.2, Color("1c1e22"))


func _init() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	var bg := ColorRect.new()
	bg.color = Color(UiKit.INK, 0.95)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	_viewport = SubViewport.new()
	_viewport.size = Vector2i(CARD)
	_viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_viewport.transparent_bg = false
	add_child(_viewport)
	_canvas = Canvas.new()
	_canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	_viewport.add_child(_canvas)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 16)
	margin.add_theme_constant_override("margin_right", 16)
	margin.add_theme_constant_override("margin_top", 12)
	margin.add_theme_constant_override("margin_bottom", 12)
	add_child(margin)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 8)
	margin.add_child(col)

	var head := HBoxContainer.new()
	var title := UiKit.label("BAY POSTCARD", 12, UiKit.COPPER)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var close := UiKit.button("Close", "ghost")
	close.pressed.connect(_close)
	head.add_child(close)
	col.add_child(head)
	col.add_child(UiKit.label("Pick a sticker, then tap the photo to place it.", 14, UiKit.MUTED))

	var chips := HBoxContainer.new()
	chips.add_theme_constant_override("separation", 8)
	for kind in KINDS:
		var chip := UiKit.button(str(LABELS[kind]), "panel")
		chip.pressed.connect(_select.bind(kind))
		chips.add_child(chip)
		_chips[kind] = chip
	col.add_child(chips)
	_style_chips()

	_display = TextureRect.new()
	_display.texture = _viewport.get_texture()
	_display.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_display.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_display.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_display.mouse_filter = Control.MOUSE_FILTER_STOP
	_display.gui_input.connect(_on_display_input)
	col.add_child(_display)

	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 8)
	var undo := UiKit.button("Undo", "panel")
	undo.pressed.connect(func():
		if not _placed.is_empty():
			_placed.pop_back()
			_sync_canvas()
	)
	bar.add_child(undo)
	var clear := UiKit.button("Clear", "panel")
	clear.pressed.connect(func():
		_placed.clear()
		_sync_canvas()
	)
	bar.add_child(clear)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(spacer)
	var save := UiKit.button("Save postcard", "copper")
	save.pressed.connect(_save)
	bar.add_child(save)
	col.add_child(bar)


func open(image: Image) -> void:
	_placed.clear()
	_selected = "star"
	_style_chips()
	_canvas.photo = ImageTexture.create_from_image(image)
	_sync_canvas()
	visible = true


func _select(kind: String) -> void:
	_selected = kind
	_style_chips()


func _style_chips() -> void:
	for kind in KINDS:
		var chip: Button = _chips[kind]
		if kind == _selected:
			chip.add_theme_stylebox_override("normal", UiKit.box(UiKit.COPPER, 18))
			chip.add_theme_color_override("font_color", UiKit.INK)
		else:
			chip.add_theme_stylebox_override("normal", UiKit.box(UiKit.PANEL2, 18))
			chip.add_theme_color_override("font_color", UiKit.CREAM)


func _sync_canvas() -> void:
	_canvas.placed = _placed.duplicate()
	_canvas.queue_redraw()


func _on_display_input(event: InputEvent) -> void:
	var tap := false
	var at := Vector2.ZERO
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		tap = true
		at = event.position
	elif event is InputEventScreenTouch and event.pressed:
		tap = true
		at = event.position
	if not tap:
		return
	var size := _display.size
	var scale := minf(size.x / CARD.x, size.y / CARD.y)
	var drawn := CARD * scale
	var offset := (size - drawn) * 0.5
	var card_pos := (at - offset) / scale
	if not PHOTO.has_point(card_pos):
		return
	var rel := (card_pos - PHOTO.position) / PHOTO.size
	_placed.append({"kind": _selected, "x": rel.x, "y": rel.y})
	_sync_canvas()


func _save() -> void:
	await RenderingServer.frame_post_draw
	var image := _viewport.get_texture().get_image()
	if image.get_format() != Image.FORMAT_RGBA8:
		image.convert(Image.FORMAT_RGBA8)
	if OS.has_feature("web") and Engine.has_singleton("JavaScriptBridge"):
		var b64 := Marshalls.raw_to_base64(image.save_png_to_buffer())
		var bridge = Engine.get_singleton("JavaScriptBridge")
		bridge.eval("(function(){var a=document.createElement('a');a.href='data:image/png;base64," + b64 + "';a.download='truck-postcard.png';a.click();})()")
		Game.toast_emitted.emit("Postcard downloaded.")
		return
	var dir := "user://postcards"
	DirAccess.make_dir_recursive_absolute(dir)
	var path := "%s/postcard-%d.png" % [dir, int(Time.get_unix_time_from_system())]
	if image.save_png(path) == OK:
		Game.toast_emitted.emit("Postcard saved to the app folder.")
	else:
		Game.toast_emitted.emit("That postcard would not save.")


func _close() -> void:
	visible = false
	closed.emit()
