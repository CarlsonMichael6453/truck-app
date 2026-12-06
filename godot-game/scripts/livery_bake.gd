class_name LiveryBake
extends RefCounted

## Bakes the layer stack into one atlas the body shader can sample on Mobile
## and on the Compatibility renderer. Decals are stamped in that same UV space,
## so a dent that moves the vertices drags the graphic with the panel.

const ATLAS_W := 1024
const ATLAS_H := 512
const TILE := 256
const ORIGINS: Array[Vector2i] = [
	Vector2i(0, 0), Vector2i(256, 0), Vector2i(512, 0), Vector2i(768, 0), Vector2i(0, 256),
]
const SLOT_L := 0
const SLOT_R := 1
const SLOT_TOP := 2
const SLOT_NOSE := 3
const SLOT_TAIL := 4

const KOI_PATHS := {
	"koi-word": "res://assets/livery/decals/koiflame_wordmark_default.png",
	"koi-word-blue": "res://assets/livery/decals/koiflame_wordmark_bluepink.png",
	"koi-lock": "res://assets/livery/decals/koiflame_lockup_default.png",
	"koi-lock-blue": "res://assets/livery/decals/koiflame_lockup_bluepink.png",
	"koi-mark": "res://assets/livery/decals/koiflame_koi_mark.png",
}

static var _albedo_tex: ImageTexture
static var _pbr_tex: ImageTexture
static var _banner_tex: ImageTexture
static var _art_cache := {}
static var _thumbs := {}
static var _font_cache := {}


static func bind(body_root: Node, _spec: Dictionary, loadout: Dictionary) -> void:
	if not _active(loadout) or body_root == null:
		return
	var paints: Array[MeshInstance3D] = []
	var glasses: Array[MeshInstance3D] = []
	_gather(body_root, paints, glasses)
	if paints.is_empty():
		return
	var bounds := _bounds(paints, body_root)
	var baked := _publish(loadout)
	for node in paints:
		_swap(node, body_root, baked, bounds, "Paint")
		_hit(node)
	for node in glasses:
		_swap(node, body_root, baked, bounds, "Glass")
		_hit(node)
	body_root.set_meta("livery_root", true)
	body_root.set_meta("livery_min", bounds[0])
	body_root.set_meta("livery_max", bounds[1])


static func repaint(truck: Node, loadout: Dictionary) -> void:
	if truck == null:
		return
	var baked := _publish(loadout)
	_push(truck, baked)


static func thumbnail(id: String) -> Texture2D:
	if _thumbs.has(id):
		return _thumbs[id]
	var entry := LiveryCatalog.item(id)
	var image := Image.create(96, 64, false, Image.FORMAT_RGBA8)
	image.fill(Color(0.11, 0.12, 0.15, 1.0))
	if entry.is_empty():
		return ImageTexture.create_from_image(image)
	var cat := str(entry["cat"])
	if cat == "wrap":
		var tile := _pattern(entry, LiveryCatalog.make_layer(id))
		tile.resize(96, 64, Image.INTERPOLATE_BILINEAR)
		image.blit_rect(tile, Rect2i(0, 0, 96, 64), Vector2i.ZERO)
	elif cat == "stripe":
		_mini_stripe(image, entry)
	else:
		var art := _artwork(entry, LiveryCatalog.make_layer(id))
		_fit(image, art)
	var tex := ImageTexture.create_from_image(image)
	_thumbs[id] = tex
	return tex


static func describe_hit(root: Node3D, point: Vector3, normal: Vector3) -> Dictionary:
	if root == null or not root.has_meta("livery_min"):
		return {}
	var bmin: Vector3 = root.get_meta("livery_min")
	var bmax: Vector3 = root.get_meta("livery_max")
	var span := bmax - bmin
	span.x = maxf(span.x, 0.001)
	span.y = maxf(span.y, 0.001)
	span.z = maxf(span.z, 0.001)
	var uvw := Vector3(
		clampf((point.x - bmin.x) / span.x, 0.0, 1.0),
		clampf((point.y - bmin.y) / span.y, 0.0, 1.0),
		clampf((point.z - bmin.z) / span.z, 0.0, 1.0))
	var n := normal.normalized()
	var ax := absf(n.x)
	var ay := absf(n.y)
	var az := absf(n.z)
	var panel := "door"
	var u := uvw.z
	var v := uvw.y
	var side := "left" if n.x < 0.0 else "right"
	if ay >= ax and ay >= az:
		side = "both"
		u = uvw.x
		v = uvw.z
		if uvw.z > 0.62:
			panel = "hood"
		elif uvw.z > 0.36:
			panel = "roof"
		else:
			panel = "bed"
	elif az >= ax:
		side = "both"
		v = uvw.y
		if n.z > 0.0:
			panel = "windshield" if uvw.y > 0.56 else "nose"
			u = uvw.x
		else:
			panel = "plate" if uvw.y < 0.48 and uvw.y > 0.16 and uvw.x > 0.28 and uvw.x < 0.72 else "tail"
			u = 1.0 - uvw.x
	elif uvw.y < 0.34:
		panel = "rocker"
	return {"panel": panel, "u": clampf(u, 0.04, 0.96), "v": clampf(v, 0.04, 0.96), "side": side}


static func _active(loadout: Dictionary) -> bool:
	var livery = loadout.get("livery", null)
	if not (livery is Dictionary):
		return false
	var layers = (livery as Dictionary).get("layers", [])
	return layers is Array and (layers as Array).size() > 0


static func _publish(loadout: Dictionary) -> Dictionary:
	var baked := _compose(loadout)
	var albedo: Image = baked["albedo"]
	var pbr: Image = baked["pbr"]
	var banner: Image = baked["banner"]
	if _albedo_tex == null:
		_albedo_tex = ImageTexture.create_from_image(albedo)
		_pbr_tex = ImageTexture.create_from_image(pbr)
		_banner_tex = ImageTexture.create_from_image(banner)
	else:
		_albedo_tex.set_image(albedo)
		_pbr_tex.set_image(pbr)
		_banner_tex.set_image(banner)
	baked["albedo_tex"] = _albedo_tex
	baked["pbr_tex"] = _pbr_tex
	baked["banner_tex"] = _banner_tex
	return baked


static func _compose(loadout: Dictionary) -> Dictionary:
	var albedo := Image.create(ATLAS_W, ATLAS_H, false, Image.FORMAT_RGBA8)
	var pbr := Image.create(ATLAS_W, ATLAS_H, false, Image.FORMAT_RGBA8)
	var banner := Image.create(512, 96, false, Image.FORMAT_RGBA8)
	albedo.fill(Color(0, 0, 0, 0))
	pbr.fill(Color(0, 0, 0, 0))
	banner.fill(Color(0, 0, 0, 0))
	var shift_a := Color(0.2, 0.45, 0.95)
	var shift_b := Color(0.95, 0.28, 0.55)
	var shift_on := false
	var banner_on := false
	var livery = loadout.get("livery", {})
	var layers: Array = livery.get("layers", []) if livery is Dictionary else []
	for layer in layers:
		if not (layer is Dictionary):
			continue
		var entry := LiveryCatalog.item(str(layer.get("item", "")))
		if entry.is_empty():
			continue
		var cat := str(entry["cat"])
		if cat == "stripe":
			_stripes(albedo, pbr, layer, entry)
		elif cat == "wrap":
			_wrap(albedo, pbr, layer, entry)
			if str(entry["kind"]) == "chameleon":
				shift_on = true
				shift_a = _color(layer, 1, shift_a)
				shift_b = _color(layer, 2, shift_b)
		elif str(layer.get("panel", entry.get("panel", ""))) == "windshield" or str(entry["kind"]) == "banner":
			_paint_banner(banner, layer, entry)
			banner_on = true
		else:
			_decal(albedo, pbr, layer, entry)
	return {
		"albedo": albedo, "pbr": pbr, "banner": banner,
		"banner_on": banner_on, "shift_a": shift_a, "shift_b": shift_b, "shift_on": shift_on,
		"on": layers.size() > 0,
	}


static func _stripes(atlas: Image, pbr: Image, layer: Dictionary, entry: Dictionary) -> void:
	var kind := str(entry["kind"])
	var c0 := _color(layer, 0, Color.WHITE)
	var c1 := _color(layer, 1, Color(0.1, 0.1, 0.12))
	var c2 := _color(layer, 2, c0)
	var op := float(layer.get("opacity", 1.0))
	var finish := str(layer.get("finish", "gloss"))
	var side: String = str(layer.get("side", "both"))
	c0.a = op
	c1.a = op
	c2.a = op
	match kind:
		"single":
			_band(atlas, pbr, side, 0.50, 0.60, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.45, 0.0, 0.55, 1.0, c0, finish)
		"dual":
			_band(atlas, pbr, side, 0.44, 0.50, c0, finish)
			_band(atlas, pbr, side, 0.60, 0.66, c1, finish)
			_box(atlas, pbr, SLOT_TOP, 0.40, 0.0, 0.46, 1.0, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.54, 0.0, 0.60, 1.0, c1, finish)
		"offset":
			_band(atlas, pbr, side, 0.58, 0.66, c0, finish)
			_band(atlas, pbr, side, 0.68, 0.73, c1, finish)
			_box(atlas, pbr, SLOT_TOP, 0.58, 0.0, 0.66, 1.0, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.68, 0.0, 0.74, 1.0, c1, finish)
		"triple":
			_band(atlas, pbr, side, 0.40, 0.45, c0, finish)
			_band(atlas, pbr, side, 0.52, 0.58, c1, finish)
			_band(atlas, pbr, side, 0.65, 0.70, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.42, 0.0, 0.46, 1.0, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.48, 0.0, 0.52, 1.0, c1, finish)
			_box(atlas, pbr, SLOT_TOP, 0.54, 0.0, 0.58, 1.0, c0, finish)
		"pinstripe":
			for i in 4:
				var y := 0.40 + float(i) * 0.08
				_band(atlas, pbr, side, y, y + 0.012, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.492, 0.0, 0.508, 1.0, c0, finish)
		"hood":
			_box(atlas, pbr, SLOT_TOP, 0.46, 0.45, 0.54, 1.0, c0, finish)
			_box(atlas, pbr, SLOT_TOP, 0.42, 0.72, 0.58, 0.84, c1, finish)
			_box(atlas, pbr, SLOT_NOSE, 0.40, 0.62, 0.60, 0.78, c0, finish)
		"cstripe":
			for slot in _sides(side):
				_box(atlas, pbr, slot, 0.55, 0.30, 0.63, 0.78, c0, finish)
				_box(atlas, pbr, slot, 0.12, 0.70, 0.63, 0.78, c0, finish)
				_box(atlas, pbr, slot, 0.12, 0.30, 0.20, 0.78, c1, finish)
		"hockey":
			for slot in _sides(side):
				_box(atlas, pbr, slot, 0.0, 0.42, 0.62, 0.52, c0, finish)
				for i in 8:
					var t := float(i) / 7.0
					_box(atlas, pbr, slot, 0.58 + t * 0.28, 0.42 + t * 0.28, 0.66 + t * 0.28, 0.52 + t * 0.28, c0, finish)
		"strobe":
			for slot in _sides(side):
				for i in 7:
					if i % 2 == 0:
						var x := float(i) / 7.0
						_box(atlas, pbr, slot, x, 0.50, x + 0.09, 0.60, c0 if i % 4 == 0 else c1, finish)
		"fade":
			for slot in _sides(side):
				for i in 24:
					var t := float(i) / 24.0
					var fade := c0
					fade.a = op * (1.0 - t)
					_box(atlas, pbr, slot, t, 0.48, t + 0.05, 0.60, fade, finish)
		"tri70":
			for slot in _sides(side):
				_box(atlas, pbr, slot, 0.0, 0.28, 1.0, 0.46, c0, finish)
				_box(atlas, pbr, slot, 0.0, 0.46, 1.0, 0.62, c1, finish)
				_box(atlas, pbr, slot, 0.0, 0.62, 1.0, 0.80, c2, finish)
			_box(atlas, pbr, SLOT_TOP, 0.0, 0.0, 1.0, 1.0, c2, finish)
		"tri80":
			for slot in _sides(side):
				_box(atlas, pbr, slot, 0.0, 0.30, 1.0, 0.44, c0, finish)
				_box(atlas, pbr, slot, 0.0, 0.44, 0.34, 0.62, c1, finish)
				_box(atlas, pbr, slot, 0.66, 0.44, 1.0, 0.62, c1, finish)
				_box(atlas, pbr, slot, 0.34, 0.44, 0.66, 0.50, c2, finish)
				_box(atlas, pbr, slot, 0.34, 0.56, 0.66, 0.62, c2, finish)
				_box(atlas, pbr, slot, 0.0, 0.62, 1.0, 0.76, c2, finish)
		"tape":
			for slot in _sides(side):
				for i in 14:
					var x := float(i) / 14.0
					_box(atlas, pbr, slot, x, 0.46, x + 0.03, 0.64, c0, finish)
		"lightning":
			for slot in _sides(side):
				_poly(atlas, pbr, slot, [Vector2(0.12, 0.74), Vector2(0.34, 0.58), Vector2(0.26, 0.54), Vector2(0.55, 0.36), Vector2(0.44, 0.32), Vector2(0.86, 0.14)], c0, finish)
				_poly(atlas, pbr, slot, [Vector2(0.16, 0.70), Vector2(0.36, 0.56), Vector2(0.30, 0.52), Vector2(0.58, 0.34), Vector2(0.48, 0.30), Vector2(0.90, 0.12)], c1, finish)
		"sweep":
			for slot in _sides(side):
				for i in 32:
					var t := float(i) / 32.0
					var y := 0.34 + 0.22 * sin(t * PI)
					_box(atlas, pbr, slot, t, y, t + 0.04, y + 0.08, c0, finish)
					_box(atlas, pbr, slot, t, y + 0.09, t + 0.04, y + 0.11, c1, finish)
		"rocker":
			_band(atlas, pbr, side, 0.14, 0.26, c0, finish)
		"bed":
			for slot in _sides(side):
				_box(atlas, pbr, slot, 0.0, 0.62, 0.42, 0.74, c0, finish)
			_box(atlas, pbr, SLOT_TAIL, 0.08, 0.55, 0.92, 0.68, c0, finish)
			_box(atlas, pbr, SLOT_TAIL, 0.2, 0.40, 0.8, 0.50, c1, finish)
		"tail":
			_box(atlas, pbr, SLOT_TAIL, 0.06, 0.58, 0.94, 0.70, c0, finish)
			_box(atlas, pbr, SLOT_TAIL, 0.06, 0.36, 0.94, 0.46, c1, finish)
		"scallop":
			_band(atlas, pbr, side, 0.46, 0.50, c1, finish)
		"flames":
			for slot in _sides(side):
				_flames(atlas, pbr, slot, c0, c1, c2, finish)
			_flames_hood(atlas, pbr, c0, c1, c2, finish)
		_:
			_band(atlas, pbr, side, 0.50, 0.58, c0, finish)
	if kind == "scallop":
		for slot in _sides(side):
			for i in 9:
				var x := 0.06 + float(i) * 0.10
				_arc(atlas, pbr, slot, x, 0.50, 0.05, c0, finish)


static func _wrap(atlas: Image, pbr: Image, layer: Dictionary, entry: Dictionary) -> void:
	var tile := _pattern(entry, layer)
	var finish := str(layer.get("finish", "gloss"))
	var region := str(layer.get("region", "full"))
	var chameleon := str(entry["kind"]) == "chameleon"
	var side := str(layer.get("side", "both"))
	var slots: Array = []
	match region:
		"hood":
			slots = [SLOT_TOP, SLOT_NOSE]
		"roof":
			slots = [SLOT_TOP]
		"lower", "split":
			slots = _sides(side)
			slots.append(SLOT_NOSE)
			slots.append(SLOT_TAIL)
		_:
			slots = _sides(side)
			slots.append(SLOT_TOP)
			slots.append(SLOT_NOSE)
			slots.append(SLOT_TAIL)
	for slot in slots:
		var area := _region_rect(slot, region)
		_blit(atlas, pbr, slot, tile, area, finish, chameleon)
	if region == "split":
		var lower := _color(layer, 1, _color(layer, 0, Color.WHITE))
		lower.a = float(layer.get("opacity", 1.0))
		for slot in _sides(side):
			_box(atlas, pbr, slot, 0.0, 0.0, 1.0, 0.46, lower, finish)
		_box(atlas, pbr, SLOT_NOSE, 0.0, 0.0, 1.0, 0.46, lower, finish)
		_box(atlas, pbr, SLOT_TAIL, 0.0, 0.0, 1.0, 0.46, lower, finish)


static func _region_rect(slot: int, region: String) -> Rect2:
	if region == "hood":
		if slot == SLOT_TOP:
			return Rect2(0, 0.62, 1, 0.38)
		return Rect2(0, 0.55, 1, 0.45)
	if region == "roof":
		return Rect2(0, 0.38, 1, 0.30)
	if region == "lower":
		return Rect2(0, 0, 1, 0.42)
	return Rect2(0, 0, 1, 1)


static func _decal(atlas: Image, pbr: Image, layer: Dictionary, entry: Dictionary) -> void:
	var art := _artwork(entry, layer)
	if art == null:
		return
	var panel := str(layer.get("panel", entry.get("panel", "door")))
	var slots := _panel_slots(panel, str(layer.get("side", "both")))
	var finish := "gloss" if not bool(entry.get("tint", true)) else str(layer.get("finish", "gloss"))
	for slot in slots:
		var image: Image = art
		var flip: bool = bool(layer.get("mirror", false))
		if slot == SLOT_R and panel in ["door", "rocker", "bed"]:
			flip = not flip
		if flip:
			image = art.duplicate() as Image
			image.flip_x()
		_stamp(atlas, pbr, slot, image, float(layer.get("u", 0.5)), float(layer.get("v", 0.5)), float(layer.get("scale", 1.0)), float(layer.get("rot", 0.0)), float(layer.get("opacity", 1.0)), finish)


static func _paint_banner(banner: Image, layer: Dictionary, entry: Dictionary) -> void:
	var art := _artwork(entry, layer)
	if art == null:
		return
	var fitted := art.duplicate()
	var target_h := 78
	var target_w := int(float(art.get_width()) / maxf(float(art.get_height()), 1.0) * float(target_h))
	target_w = clampi(target_w, 40, 480)
	fitted.resize(target_w, target_h, Image.INTERPOLATE_LANCZOS)
	var x := (512 - target_w) / 2
	_blend_image(banner, null, fitted, x, 8, float(layer.get("opacity", 1.0)), "", false)


static func _pattern(entry: Dictionary, layer: Dictionary) -> Image:
	var kind := str(entry["kind"])
	var c0 := _color(layer, 0, Color(0.2, 0.45, 0.5))
	var c1 := _color(layer, 1, c0.darkened(0.35))
	var c2 := _color(layer, 2, c0.lightened(0.25))
	var op := float(layer.get("opacity", 1.0))
	c0.a = op
	c1.a = op
	c2.a = op
	var tile := Image.create(TILE, TILE, false, Image.FORMAT_RGBA8)
	tile.fill(Color(c0.r, c0.g, c0.b, op))
	var rng := RandomNumberGenerator.new()
	rng.seed = kind.hash() & 0x7fffffff
	match kind:
		"solid", "chameleon":
			pass
		"gradient":
			for x in TILE:
				var t := float(x) / float(TILE - 1)
				tile.fill_rect(Rect2i(x, 0, 1, TILE), c0.lerp(c1, t))
		"woodland", "desert", "urban", "arctic", "splatter", "patina":
			_blobs(tile, rng, kind, c0, c1, c2)
		"digital":
			_blocks(tile, rng, 10, 22, [c0, c1, c2, c1.lerp(c2, 0.5)])
		"carbon":
			_carbon(tile, c0, c1)
		"brushed":
			_brushed(tile, c0, c1, rng)
		"geometric":
			for i in 6:
				var x := i * 48 - 20
				tile.fill_rect(Rect2i(x, 0, 22, TILE), c1 if i % 2 == 0 else c2)
		"lowpoly":
			_blocks(tile, rng, 28, 64, [c0, c1, c2, c0.lerp(c1, 0.5), c1.lerp(c2, 0.4)])
		"hex":
			_hex(tile, c0, c1)
		"drip":
			for i in 18:
				var x := rng.randi_range(0, TILE - 4)
				var h := rng.randi_range(40, TILE)
				tile.fill_rect(Rect2i(x, 0, rng.randi_range(2, 6), h), c1 if i % 2 == 0 else c2)
		"topo":
			_topo(tile, c0, c1)
		"checker":
			var cell := 32
			for y in range(0, TILE, cell):
				for x in range(0, TILE, cell):
					if ((x / cell) + (y / cell)) % 2 == 0:
						tile.fill_rect(Rect2i(x, y, cell, cell), c1)
		"wood":
			_wood(tile, c0, c1, rng)
		"rally":
			_rally(tile, c0, c1, c2)
		"drift":
			_drift(tile, c0, c1, c2)
		"overland":
			tile.fill(c2)
			tile.fill_rect(Rect2i(0, 40, TILE, 50), c0)
			tile.fill_rect(Rect2i(0, 140, TILE, 36), c1)
			_stamp_label(tile, "LANTERN YARD", c0.lightened(0.4), 22)
		"sunset":
			for y in TILE:
				var t := float(y) / float(TILE)
				tile.fill_rect(Rect2i(0, y, TILE, 1), c2.lerp(c0, t))
			_disc_img(tile, 150, 150, 48, c2)
			_stamp_label(tile, "LOWBARN", Color(0.08, 0.07, 0.1, op), 28)
		_:
			pass
	return tile


static func _blobs(tile: Image, rng: RandomNumberGenerator, kind: String, c0: Color, c1: Color, c2: Color) -> void:
	var palette: Array[Color] = [c0, c1, c2]
	var count := 36
	var lo := 18
	var hi := 70
	if kind == "splatter":
		count = 48
		lo = 6
		hi = 28
	elif kind == "patina":
		count = 40
		lo = 8
		hi = 36
	for i in count:
		var bw := rng.randi_range(lo, hi)
		var bh := rng.randi_range(lo, hi)
		var x := rng.randi_range(-10, TILE)
		var y := rng.randi_range(-10, TILE)
		var color: Color = palette[i % palette.size()]
		if kind == "splatter" or kind == "patina":
			_disc_img(tile, x, y, maxi(bw, bh) / 2, color)
		else:
			tile.fill_rect(Rect2i(x, y, bw, bh), color)


static func _blocks(tile: Image, rng: RandomNumberGenerator, lo: int, hi: int, palette: Array) -> void:
	for i in 50:
		var bw := rng.randi_range(lo, hi)
		var bh := rng.randi_range(lo, hi)
		var color: Color = palette[rng.randi() % palette.size()]
		tile.fill_rect(Rect2i(rng.randi_range(0, TILE), rng.randi_range(0, TILE), bw, bh), color)


static func _carbon(tile: Image, c0: Color, c1: Color) -> void:
	for y in TILE:
		for x in TILE:
			var cell := int(x / 4) + int(y / 4)
			var fiber := (x + int(y / 2)) % 5 == 0
			var color := c1.lightened(0.08) if fiber else (c0 if cell % 2 == 0 else c0.lightened(0.05))
			tile.set_pixel(x, y, color)


static func _brushed(tile: Image, c0: Color, c1: Color, rng: RandomNumberGenerator) -> void:
	for y in TILE:
		var t := 0.5 + 0.5 * sin(float(y) * 0.35)
		var grain := c0.lerp(c1, t)
		if rng.randf() > 0.92:
			grain = grain.lightened(0.15)
		tile.fill_rect(Rect2i(0, y, TILE, 1), grain)


static func _hex(tile: Image, c0: Color, c1: Color) -> void:
	tile.fill(c0)
	for y in range(0, TILE, 18):
		var shift := 16 if (y / 18) % 2 == 0 else 0
		for x in range(-16, TILE, 32):
			tile.fill_rect(Rect2i(x + shift, y, 22, 2), c1)
			tile.fill_rect(Rect2i(x + shift, y, 2, 16), c1)
			tile.fill_rect(Rect2i(x + shift + 20, y, 2, 16), c1)


static func _topo(tile: Image, c0: Color, c1: Color) -> void:
	tile.fill(c0)
	for y in TILE:
		for x in TILE:
			var field := sin(float(x) * 0.05) + cos(float(y) * 0.04) * 1.3 + sin((float(x) + float(y)) * 0.02)
			if absf(fmod(field, 0.85)) < 0.08:
				tile.set_pixel(x, y, c1)


static func _wood(tile: Image, c0: Color, c1: Color, rng: RandomNumberGenerator) -> void:
	for y in TILE:
		var t := 0.35 + 0.65 * absf(sin(float(y) * 0.17 + float(rng.randi() % 3)))
		var line := c0.lerp(c1, t)
		if y % 37 < 2:
			line = line.darkened(0.25)
		tile.fill_rect(Rect2i(0, y, TILE, 1), line)


static func _rally(tile: Image, c0: Color, c1: Color, c2: Color) -> void:
	tile.fill(c2)
	tile.fill_rect(Rect2i(0, 0, 90, TILE), c0)
	tile.fill_rect(Rect2i(90, 0, 28, TILE), c1)
	for i in 5:
		tile.fill_rect(Rect2i(140 + i * 22, 0, 10, TILE), c0 if i % 2 == 0 else c1)
	_stamp_label(tile, "PYLON", c1, 36)


static func _drift(tile: Image, c0: Color, c1: Color, c2: Color) -> void:
	tile.fill(c1)
	for i in 8:
		var x := i * 36
		tile.fill_rect(Rect2i(x, 20 + (i % 3) * 30, 48, 70), c0 if i % 2 == 0 else c2)
	_stamp_label(tile, "DRIFTWICK", c1, 26)


static func _flames(atlas: Image, pbr: Image, slot: int, c0: Color, c1: Color, c2: Color, finish: String) -> void:
	for i in 5:
		var x := 0.18 + float(i) * 0.16
		var lift := 0.10 + float(i % 3) * 0.06
		_disc(atlas, pbr, slot, x, 0.42, 0.11, c1, finish, false)
		_disc(atlas, pbr, slot, x + 0.02, 0.42 + lift, 0.08, c0, finish, false)
		_disc(atlas, pbr, slot, x + 0.03, 0.42 + lift * 1.7, 0.045, c2, finish, false)


static func _flames_hood(atlas: Image, pbr: Image, c0: Color, c1: Color, c2: Color, finish: String) -> void:
	for i in 5:
		var z := 0.72 + float(i) * 0.05
		_disc(atlas, pbr, SLOT_TOP, 0.42 + float(i) * 0.04, z, 0.035, c0, finish, false)
		_disc(atlas, pbr, SLOT_TOP, 0.58 - float(i) * 0.04, z, 0.035, c1, finish, false)
		_disc(atlas, pbr, SLOT_TOP, 0.50, z + 0.04, 0.02, c2, finish, false)


static func _arc(atlas: Image, pbr: Image, slot: int, cx: float, cy: float, radius: float, color: Color, finish: String) -> void:
	var origin := ORIGINS[slot]
	var px := origin.x + int(cx * float(TILE))
	var py := origin.y + int((1.0 - cy) * float(TILE))
	var r := maxi(int(radius * float(TILE)), 2)
	var fin := _finish_color(finish, false)
	for y in range(-r, 1):
		for x in range(-r, r + 1):
			var d2 := x * x + y * y
			if d2 <= r * r and d2 >= (r - 2) * (r - 2):
				_blend_at(atlas, pbr, px + x, py + y, color, fin)


static func _poly(atlas: Image, pbr: Image, slot: int, points: Array, color: Color, finish: String) -> void:
	for i in points.size() - 1:
		var a: Vector2 = points[i]
		var b: Vector2 = points[i + 1]
		for step in 10:
			var t := float(step) / 9.0
			var p := a.lerp(b, t)
			_disc(atlas, pbr, slot, p.x, p.y, 0.02, color, finish, false)


static func _band(atlas: Image, pbr: Image, side: String, y0: float, y1: float, color: Color, finish: String) -> void:
	for slot in _sides(side):
		_box(atlas, pbr, slot, 0.0, y0, 1.0, y1, color, finish)


static func _box(atlas: Image, pbr: Image, slot: int, x0: float, y0: float, x1: float, y1: float, color: Color, finish: String) -> void:
	_paint_rect(atlas, pbr, _rect(slot, x0, y0, x1, y1), color, finish, false)


static func _disc(atlas: Image, pbr: Image, slot: int, cx: float, cy: float, radius: float, color: Color, finish: String, chameleon: bool) -> void:
	if color.a <= 0.001:
		return
	var origin := ORIGINS[slot]
	var px := origin.x + int(cx * float(TILE))
	var py := origin.y + int((1.0 - cy) * float(TILE))
	var r := maxi(int(radius * float(TILE)), 1)
	var fin := _finish_color(finish, chameleon)
	for y in range(-r, r + 1):
		for x in range(-r, r + 1):
			if x * x + y * y <= r * r:
				_blend_at(atlas, pbr, px + x, py + y, color, fin)


static func _blit(atlas: Image, pbr: Image, slot: int, tile: Image, area: Rect2, finish: String, chameleon: bool) -> void:
	var src := _rect(slot, area.position.x, area.position.y, area.position.x + area.size.x, area.position.y + area.size.y)
	var local := Rect2i(src.position.x - ORIGINS[slot].x, src.position.y - ORIGINS[slot].y, src.size.x, src.size.y)
	local = local.intersection(Rect2i(0, 0, TILE, TILE))
	if local.size.x <= 0 or local.size.y <= 0:
		return
	var dest := Vector2i(ORIGINS[slot].x + local.position.x, ORIGINS[slot].y + local.position.y)
	atlas.blit_rect(tile, local, dest)
	pbr.fill_rect(Rect2i(dest, local.size), _finish_color(finish, chameleon))


static func _stamp(atlas: Image, pbr: Image, slot: int, image: Image, u: float, v: float, scale: float, rot: float, opacity: float, finish: String) -> void:
	var aspect := float(image.get_width()) / maxf(float(image.get_height()), 1.0)
	var dw := clampf(float(TILE) * 0.42 * scale, 12.0, 230.0)
	var dh := clampf(dw / maxf(aspect, 0.2), 12.0, 230.0)
	var resized := image.duplicate() as Image
	resized.resize(maxi(int(dw), 1), maxi(int(dh), 1), Image.INTERPOLATE_LANCZOS)
	var origin := ORIGINS[slot]
	var cx := u * float(TILE)
	var cy := (1.0 - v) * float(TILE)
	var rad := deg_to_rad(rot)
	var hw := dw * 0.5
	var hh := dh * 0.5
	var reach := int(ceil(sqrt(hw * hw + hh * hh))) + 1
	var fin := _finish_color(finish, false)
	var rw := int(resized.get_width())
	var rh := int(resized.get_height())
	for y in range(-reach, reach + 1):
		for x in range(-reach, reach + 1):
			var lx := float(x) * cos(rad) + float(y) * sin(rad)
			var ly := -float(x) * sin(rad) + float(y) * cos(rad)
			if absf(lx) > hw or absf(ly) > hh:
				continue
			var sx := clampi(int((lx / dw + 0.5) * float(rw)), 0, rw - 1)
			var sy := clampi(int((ly / dh + 0.5) * float(rh)), 0, rh - 1)
			var sample: Color = resized.get_pixel(sx, sy)
			sample.a *= opacity
			_blend_at(atlas, pbr, origin.x + int(cx) + x, origin.y + int(cy) + y, sample, fin)


static func _paint_rect(atlas: Image, pbr: Image, rect: Rect2i, color: Color, finish: String, chameleon: bool) -> void:
	var area := rect.intersection(Rect2i(0, 0, atlas.get_width(), atlas.get_height()))
	if area.size.x <= 0 or area.size.y <= 0 or color.a <= 0.001:
		return
	var fin := _finish_color(finish, chameleon)
	if color.a >= 0.985:
		atlas.fill_rect(area, Color(color.r, color.g, color.b, 1.0))
		pbr.fill_rect(area, fin)
		return
	for y in area.size.y:
		for x in area.size.x:
			_blend_at(atlas, pbr, area.position.x + x, area.position.y + y, color, fin)


static func _rect(slot: int, x0: float, y0: float, x1: float, y1: float) -> Rect2i:
	var origin := ORIGINS[slot]
	var left := origin.x + int(minf(x0, x1) * float(TILE))
	var right := origin.x + int(maxf(x0, x1) * float(TILE))
	var top := origin.y + int((1.0 - maxf(y0, y1)) * float(TILE))
	var bottom := origin.y + int((1.0 - minf(y0, y1)) * float(TILE))
	return Rect2i(left, top, maxi(1, right - left), maxi(1, bottom - top))


static func _sides(side: String) -> Array[int]:
	if side == "left":
		return [SLOT_L]
	if side == "right":
		return [SLOT_R]
	return [SLOT_L, SLOT_R]


static func _panel_slots(panel: String, side: String) -> Array[int]:
	match panel:
		"hood", "roof", "bed":
			return [SLOT_TOP]
		"nose":
			return [SLOT_NOSE]
		"tail", "plate":
			return [SLOT_TAIL]
		"windshield":
			return []
		_:
			return _sides(side)


static func _artwork(entry: Dictionary, layer: Dictionary) -> Image:
	var kind := str(entry["kind"])
	var key := "%s|%s|%s|%s" % [kind, str(layer.get("text", "")), str(layer.get("font", "")), str(layer.get("colors", []))]
	if bool(entry.get("tint", true)) == false:
		key = "locked|" + kind
	if _art_cache.has(key):
		return _art_cache[key]
	var image: Image = null
	if KOI_PATHS.has(kind):
		image = _load_png(str(KOI_PATHS[kind]))
		if image == null:
			image = _render_text("KoiFlame", "anton", Color(0.96, 0.94, 0.9), 64)
	elif str(entry["cat"]) == "text" or kind in ["number", "name", "banner", "tailname"]:
		var fill := _color(layer, 0, Color.WHITE)
		var edge := _color(layer, 1, Color(0.08, 0.08, 0.1))
		image = _outlined(str(layer.get("text", "04")), str(layer.get("font", "oswald")), fill, edge, 72)
	elif str(entry.get("group", "")) == "sponsor":
		image = _sponsor(kind, str(entry["name"]), _color(layer, 0, Color.WHITE), _color(layer, 1, Color(0.08, 0.08, 0.1)))
	elif str(entry.get("group", "")) == "plate" or kind.begins_with("frame"):
		image = _frame(kind, _color(layer, 0, Color(0.89, 0.75, 0.48)), _color(layer, 1, Color(0.1, 0.1, 0.12)))
	else:
		image = _icon(kind, _color(layer, 0, Color.WHITE), _color(layer, 1, Color(0.1, 0.1, 0.12)))
	_art_cache[key] = image
	return image


static func _load_png(path: String) -> Image:
	if not ResourceLoader.exists(path):
		return null
	var tex := load(path) as Texture2D
	if tex == null:
		return null
	var image := tex.get_image()
	if image == null:
		return null
	if image.get_format() != Image.FORMAT_RGBA8:
		image.convert(Image.FORMAT_RGBA8)
	return image


static func _sponsor(kind: String, name: String, c0: Color, c1: Color) -> Image:
	var image := Image.create(420, 168, false, Image.FORMAT_RGBA8)
	image.fill(Color(0, 0, 0, 0))
	_motif(image, kind, c0, c1)
	var label := _outlined(name.to_upper(), "anton", c1, c0.darkened(0.45), 40)
	_blend_image(image, null, label, 150, int((168 - label.get_height()) * 0.5), 1.0, "", false)
	return image


static func _motif(image: Image, kind: String, c0: Color, c1: Color) -> void:
	match kind:
		"peak":
			_tri(image, 70, 28, 20, 120, 130, c0)
		"bars":
			image.fill_rect(Rect2i(24, 40, 90, 16), c0)
			image.fill_rect(Rect2i(24, 68, 70, 16), c1)
			image.fill_rect(Rect2i(24, 96, 50, 16), c0)
		"slash":
			for i in 8:
				image.fill_rect(Rect2i(20 + i * 8, 120 - i * 12, 18, 14), c0)
		"ring":
			_disc_img(image, 70, 84, 48, c0)
			_disc_img(image, 70, 84, 28, Color(0, 0, 0, 0))
		"drop":
			_disc_img(image, 70, 96, 36, c0)
			_tri(image, 70, 36, 48, 92, 96, c0)
		"lantern":
			image.fill_rect(Rect2i(40, 48, 60, 78), c0)
			image.fill_rect(Rect2i(58, 28, 24, 20), c1)
		"quill":
			image.fill_rect(Rect2i(30, 40, 10, 90), c0)
			_tri(image, 70, 36, 24, 50, 90, c1)
		"axle":
			_disc_img(image, 70, 84, 40, c0)
			image.fill_rect(Rect2i(20, 78, 100, 12), c1)
		"wave":
			for i in 12:
				image.fill_rect(Rect2i(16 + i * 8, 70 + int(sin(float(i)) * 18.0), 10, 8), c0)
		"roof":
			_tri(image, 70, 36, 18, 122, 92, c0)
			image.fill_rect(Rect2i(36, 90, 68, 40), c1)
		"diamond":
			_tri(image, 70, 30, 30, 110, 84, c0)
			_tri(image, 70, 138, 30, 110, 84, c0)
		"tree":
			_tri(image, 70, 28, 24, 116, 102, c0)
			image.fill_rect(Rect2i(62, 100, 16, 36), c1)
		"cone":
			_tri(image, 70, 24, 36, 104, 132, c0)
		"hex":
			image.fill_rect(Rect2i(36, 48, 68, 68), c0)
			image.fill_rect(Rect2i(52, 36, 36, 12), c1)
		"cloud":
			_disc_img(image, 52, 90, 28, c0)
			_disc_img(image, 84, 80, 34, c1)
			_disc_img(image, 108, 96, 22, c0)
		"oval":
			_disc_img(image, 70, 88, 46, c0)
			image.fill_rect(Rect2i(40, 70, 60, 36), c0)
		"spur":
			_disc_img(image, 70, 84, 18, c0)
			for i in 6:
				var a := float(i) / 6.0 * TAU
				image.fill_rect(Rect2i(70 + int(cos(a) * 36.0), 84 + int(sin(a) * 36.0), 10, 10), c1)
		"well":
			_disc_img(image, 70, 90, 42, c0)
			image.fill_rect(Rect2i(28, 48, 84, 12), c1)
		"leaf":
			_disc_img(image, 78, 70, 36, c0)
			_disc_img(image, 58, 100, 22, c1)
		"gauge":
			_disc_img(image, 70, 100, 48, c0)
			_disc_img(image, 70, 108, 30, Color(0, 0, 0, 0))
		"whistle":
			image.fill_rect(Rect2i(30, 70, 70, 22), c0)
			_disc_img(image, 100, 80, 18, c1)
		"sticks":
			image.fill_rect(Rect2i(28, 96, 80, 12), c0)
			image.fill_rect(Rect2i(36, 78, 72, 12), c1)
		"box":
			image.fill_rect(Rect2i(40, 40, 60, 80), c0)
			image.fill_rect(Rect2i(52, 52, 36, 36), c1)
		"ticks":
			_disc_img(image, 70, 100, 46, c0)
			for i in 5:
				image.fill_rect(Rect2i(66, 58 + i * 12, 16, 4), c1)
		_:
			_disc_img(image, 70, 84, 36, c0)


static func _icon(kind: String, c0: Color, c1: Color) -> Image:
	var image := Image.create(160, 160, false, Image.FORMAT_RGBA8)
	image.fill(Color(0, 0, 0, 0))
	match kind:
		"flame":
			_disc_img(image, 80, 108, 34, c0)
			_disc_img(image, 62, 78, 22, c0)
			_disc_img(image, 98, 74, 20, c1)
			_disc_img(image, 80, 52, 14, c1)
		"star":
			for i in 5:
				var a := float(i) / 5.0 * TAU - PI * 0.5
				_disc_img(image, 80 + int(cos(a) * 48.0), 80 + int(sin(a) * 48.0), 16, c0)
			_disc_img(image, 80, 80, 22, c0)
		"skull":
			_disc_img(image, 80, 70, 40, c0)
			image.fill_rect(Rect2i(52, 78, 56, 36), c0)
			image.fill_rect(Rect2i(62, 64, 14, 16), c1)
			image.fill_rect(Rect2i(86, 64, 14, 16), c1)
		"mountain":
			_tri(image, 50, 36, 16, 84, 120, c0)
			_tri(image, 100, 28, 60, 140, 120, c1)
		"bolt":
			_tri(image, 90, 16, 48, 112, 78, c0)
			_tri(image, 70, 144, 40, 100, 72, c0)
		"paw":
			_disc_img(image, 80, 100, 32, c0)
			_disc_img(image, 42, 62, 14, c0)
			_disc_img(image, 68, 46, 14, c0)
			_disc_img(image, 96, 46, 14, c0)
			_disc_img(image, 118, 66, 14, c0)
		"heart":
			_disc_img(image, 58, 64, 28, c0)
			_disc_img(image, 102, 64, 28, c0)
			_tri(image, 80, 132, 28, 132, 78, c0)
		_:
			_disc_img(image, 80, 80, 40, c0)
	return image


static func _frame(kind: String, c0: Color, c1: Color) -> Image:
	var image := Image.create(360, 150, false, Image.FORMAT_RGBA8)
	image.fill(Color(0, 0, 0, 0))
	var thick := 10
	if kind.ends_with("banner"):
		thick = 8
		image.fill_rect(Rect2i(16, 10, 328, 28), c1)
	if kind.ends_with("vintage"):
		image.fill_rect(Rect2i(8, 8, 344, 134), c0)
		image.fill_rect(Rect2i(16, 16, 328, 118), Color(0, 0, 0, 0))
		image.fill_rect(Rect2i(24, 24, 312, 102), c1)
		image.fill_rect(Rect2i(32, 32, 296, 86), Color(0, 0, 0, 0))
		return image
	image.fill_rect(Rect2i(12, 12, 336, thick), c0)
	image.fill_rect(Rect2i(12, 150 - 12 - thick, 336, thick), c0)
	image.fill_rect(Rect2i(12, 12, thick, 126), c0)
	image.fill_rect(Rect2i(360 - 12 - thick, 12, thick, 126), c0)
	if kind.ends_with("bolt"):
		for corner in [Vector2i(18, 18), Vector2i(318, 18), Vector2i(18, 112), Vector2i(318, 112)]:
			_disc_img(image, corner.x, corner.y, 7, c1)
	return image


static func _outlined(text: String, font_id: String, fill: Color, edge: Color, size: int) -> Image:
	var face := _render_text(text, font_id, fill, size)
	var shadow := _render_text(text, font_id, edge, size)
	var image := Image.create(face.get_width() + 8, face.get_height() + 8, false, Image.FORMAT_RGBA8)
	image.fill(Color(0, 0, 0, 0))
	for offset in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1), Vector2i(2, 2)]:
		_blend_image(image, null, shadow, 4 + offset.x, 4 + offset.y, 1.0, "", false)
	_blend_image(image, null, face, 4, 4, 1.0, "", false)
	return image


static func _stamp_label(tile: Image, text: String, color: Color, size: int) -> void:
	var label := _render_text(text, "anton", color, size)
	var x := maxi((TILE - label.get_width()) / 2, 0)
	var y := maxi((TILE - label.get_height()) / 2, 0)
	_blend_image(tile, null, label, x, y, 1.0, "", false)


static func _render_text(text: String, font_id: String, color: Color, size: int) -> Image:
	var clean := text.strip_edges()
	if clean == "":
		clean = " "
	if clean.length() > 18:
		clean = clean.substr(0, 18)
	var key := "%s|%s|%s|%d" % [font_id, clean, color.to_html(false), size]
	if _font_cache.has(key):
		return _font_cache[key]
	var image := _font_image(clean, font_id, color, size)
	if image == null:
		image = _bitmap(clean, color, size)
	_font_cache[key] = image
	return image


static func _font_image(text: String, font_id: String, color: Color, size: int) -> Image:
	var font := _font(font_id)
	if font == null or font.get_rids().is_empty():
		return null
	var server := TextServerManager.get_primary_interface()
	var rid: RID = font.get_rids()[0]
	var font_size := Vector2i(size, 0)
	var ascent := font.get_ascent(size)
	var height := int(font.get_height(size)) + 8
	var glyphs: Array[Dictionary] = []
	var pen := 2.0
	var width := 4.0
	for i in text.length():
		var glyph := int(server.font_get_glyph_index(rid, size, text.unicode_at(i), 0))
		font.render_glyph(0, font_size, glyph)
		var advance: Vector2 = font.get_glyph_advance(0, size, glyph)
		var gl_size: Vector2 = font.get_glyph_size(0, font_size, glyph)
		if gl_size.x < 1.0 or gl_size.y < 1.0:
			pen += maxf(advance.x, float(size) * 0.35)
			continue
		var uv: Rect2 = font.get_glyph_uv_rect(0, font_size, glyph)
		var idx := int(font.get_glyph_texture_idx(0, font_size, glyph))
		var atlas: Image = font.get_texture_image(0, font_size, idx)
		if atlas == null:
			pen += advance.x
			continue
		var region := Rect2i(int(uv.position.x), int(uv.position.y), maxi(int(uv.size.x), 1), maxi(int(uv.size.y), 1))
		var glyph_image := _coverage_tint(atlas.get_region(region), color)
		var offset: Vector2 = font.get_glyph_offset(0, font_size, glyph)
		glyphs.append({"image": glyph_image, "x": pen + offset.x, "y": ascent + offset.y})
		pen += advance.x
		width = pen + 4.0
	if glyphs.is_empty():
		return null
	var image := Image.create(maxi(int(width), 8), maxi(height, 8), false, Image.FORMAT_RGBA8)
	image.fill(Color(0, 0, 0, 0))
	for glyph in glyphs:
		var glyph_image: Image = glyph["image"]
		_blend_image(image, null, glyph_image, int(glyph["x"]), int(glyph["y"]) - glyph_image.get_height(), 1.0, "", false)
	return image


static func _coverage_tint(src: Image, color: Color) -> Image:
	var image := Image.create(maxi(src.get_width(), 1), maxi(src.get_height(), 1), false, Image.FORMAT_RGBA8)
	var use_alpha := src.get_format() == Image.FORMAT_RGBA8 or src.get_format() == Image.FORMAT_LA8
	for y in src.get_height():
		for x in src.get_width():
			var pixel := src.get_pixel(x, y)
			var coverage := pixel.a if use_alpha else pixel.r
			image.set_pixel(x, y, Color(color.r, color.g, color.b, coverage * color.a))
	return image


static func _font(font_id: String) -> Font:
	match font_id:
		"figtree":
			return load("res://fonts/Figtree.ttf")
		"anton":
			return load("res://fonts/Anton-Regular.ttf")
		_:
			return load("res://fonts/Oswald.ttf")


static func _bitmap(text: String, color: Color, size: int) -> Image:
	var scale := maxi(size / 10, 2)
	var width := text.length() * 6 * scale + scale
	var image := Image.create(maxi(width, scale), 8 * scale, false, Image.FORMAT_RGBA8)
	image.fill(Color(0, 0, 0, 0))
	var rows := {
		"0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
		"1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
		"2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
		"3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
		"4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
		"5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
		"6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
		"7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
		"8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
		"9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
		"A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
		"E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
		"H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
		"I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
		"K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
		"L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
		"M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
		"N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
		"O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
		"R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
		"S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
		"T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
		"U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
		" ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
	}
	for i in text.length():
		var ch := text.substr(i, 1).to_upper()
		var glyph: Array = rows.get(ch, rows["O"])
		for y in glyph.size():
			var bits: String = glyph[y]
			for x in bits.length():
				if bits.substr(x, 1) != "1":
					continue
				image.fill_rect(Rect2i((i * 6 + x) * scale, (y + 1) * scale, scale, scale), color)
	return image


static func _disc_img(image: Image, cx: int, cy: int, radius: int, color: Color) -> void:
	var r2 := radius * radius
	for y in range(cy - radius, cy + radius + 1):
		for x in range(cx - radius, cx + radius + 1):
			if x < 0 or y < 0 or x >= image.get_width() or y >= image.get_height():
				continue
			var dx := x - cx
			var dy := y - cy
			if dx * dx + dy * dy <= r2:
				if color.a <= 0.01:
					image.set_pixel(x, y, Color(0, 0, 0, 0))
				else:
					image.set_pixel(x, y, color)


static func _tri(image: Image, apex_x: int, apex_y: int, base_left: int, base_right: int, base_y: int, color: Color) -> void:
	var span := base_y - apex_y
	if span == 0:
		return
	var top := mini(apex_y, base_y)
	var bot := maxi(apex_y, base_y)
	for y in range(top, bot + 1):
		var t := clampf(float(y - apex_y) / float(span), 0.0, 1.0)
		var x0 := int(lerpf(float(apex_x), float(base_left), t))
		var x1 := int(lerpf(float(apex_x), float(base_right), t))
		if x1 < x0:
			var swap := x0
			x0 = x1
			x1 = swap
		if y < 0 or y >= image.get_height():
			continue
		image.fill_rect(Rect2i(x0, y, maxi(x1 - x0, 1), 1), color)


static func _mini_stripe(image: Image, entry: Dictionary) -> void:
	var swatches: Array = entry.get("swatches", ["#f4f4f1"])
	var c0 := Color.html(str(swatches[0]))
	var c1 := Color.html(str(swatches[1])) if swatches.size() > 1 else c0.darkened(0.4)
	var kind := str(entry["kind"])
	image.fill(Color(0.22, 0.24, 0.28))
	if kind in ["tri70", "tri80"]:
		image.fill_rect(Rect2i(0, 16, 96, 14), c0)
		image.fill_rect(Rect2i(0, 30, 96, 14), c1)
		image.fill_rect(Rect2i(0, 44, 96, 14), Color.html(str(swatches[2])) if swatches.size() > 2 else c0)
	elif kind == "flames":
		image.fill_rect(Rect2i(40, 28, 50, 16), c0)
		image.fill_rect(Rect2i(52, 16, 18, 20), c1)
	else:
		image.fill_rect(Rect2i(8, 26, 80, 8), c0)
		image.fill_rect(Rect2i(8, 38, 80, 4), c1)


static func _fit(dest: Image, art: Image) -> void:
	if art == null:
		return
	var copy := art.duplicate()
	var scale := minf(88.0 / maxf(float(copy.get_width()), 1.0), 56.0 / maxf(float(copy.get_height()), 1.0))
	var w := maxi(int(float(copy.get_width()) * scale), 1)
	var h := maxi(int(float(copy.get_height()) * scale), 1)
	copy.resize(w, h, Image.INTERPOLATE_LANCZOS)
	_blend_image(dest, null, copy, (96 - w) / 2, (64 - h) / 2, 1.0, "", false)


static func _blend_image(dest: Image, _pbr, src: Image, at_x: int, at_y: int, opacity: float, _finish: String, _chameleon: bool) -> void:
	for y in src.get_height():
		for x in src.get_width():
			var sample := src.get_pixel(x, y)
			sample.a *= opacity
			if sample.a <= 0.004:
				continue
			var dx := at_x + x
			var dy := at_y + y
			if dx < 0 or dy < 0 or dx >= dest.get_width() or dy >= dest.get_height():
				continue
			var under := dest.get_pixel(dx, dy)
			var out_a := sample.a + under.a * (1.0 - sample.a)
			dest.set_pixel(dx, dy, Color(
				(sample.r * sample.a + under.r * under.a * (1.0 - sample.a)) / maxf(out_a, 0.001),
				(sample.g * sample.a + under.g * under.a * (1.0 - sample.a)) / maxf(out_a, 0.001),
				(sample.b * sample.a + under.b * under.a * (1.0 - sample.a)) / maxf(out_a, 0.001),
				out_a))


static func _blend_at(atlas: Image, pbr: Image, x: int, y: int, color: Color, fin: Color) -> void:
	if x < 0 or y < 0 or x >= atlas.get_width() or y >= atlas.get_height() or color.a <= 0.001:
		return
	if color.a >= 0.985:
		atlas.set_pixel(x, y, Color(color.r, color.g, color.b, 1.0))
		pbr.set_pixel(x, y, fin)
		return
	var under := atlas.get_pixel(x, y)
	var out_a := color.a + under.a * (1.0 - color.a)
	atlas.set_pixel(x, y, Color(
		(color.r * color.a + under.r * under.a * (1.0 - color.a)) / maxf(out_a, 0.001),
		(color.g * color.a + under.g * under.a * (1.0 - color.a)) / maxf(out_a, 0.001),
		(color.b * color.a + under.b * under.a * (1.0 - color.a)) / maxf(out_a, 0.001),
		out_a))
	var prev := pbr.get_pixel(x, y)
	pbr.set_pixel(x, y, Color(lerpf(prev.r, fin.r, color.a), lerpf(prev.g, fin.g, color.a), lerpf(prev.b, fin.b, color.a), maxf(prev.a, color.a)))


static func _finish_color(finish: String, chameleon: bool) -> Color:
	var metal := 0.12
	var rough := 0.18
	match finish:
		"matte":
			metal = 0.04
			rough = 0.84
		"metallic":
			metal = 0.88
			rough = 0.28
		"chrome":
			metal = 1.0
			rough = 0.07
		"satin":
			metal = 0.42
			rough = 0.46
	return Color(metal, rough, 1.0 if chameleon else 0.0, 1.0)


static func _color(layer: Dictionary, index: int, fallback: Color) -> Color:
	var colors: Array = layer.get("colors", []) if layer.get("colors") is Array else []
	if index >= colors.size():
		return fallback
	var code := str(colors[index])
	if not code.begins_with("#"):
		return fallback
	return Color.html(code)


static func _gather(node: Node, paints: Array[MeshInstance3D], glasses: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		var mesh_node := node as MeshInstance3D
		if mesh_node.mesh != null:
			for surface in mesh_node.mesh.get_surface_count():
				var mat := mesh_node.get_surface_override_material(surface)
				if _named(mat, "Paint"):
					paints.append(mesh_node)
					break
				if _named(mat, "Glass"):
					glasses.append(mesh_node)
					break
	for child in node.get_children():
		_gather(child, paints, glasses)


static func _named(mat: Material, name: String) -> bool:
	return mat is ShaderMaterial and str(mat.resource_name) == name


static func _bounds(nodes: Array[MeshInstance3D], root: Node) -> Array:
	var bmin := Vector3(INF, INF, INF)
	var bmax := Vector3(-INF, -INF, -INF)
	for node in nodes:
		var xform := _chain(node, root)
		var aabb := node.mesh.get_aabb()
		for corner in _corners(aabb):
			var point := xform * corner
			bmin = bmin.min(point)
			bmax = bmax.max(point)
	var pad := (bmax - bmin) * 0.03 + Vector3(0.02, 0.02, 0.02)
	return [bmin - pad, bmax + pad]


static func _corners(aabb: AABB) -> Array[Vector3]:
	var p := aabb.position
	var s := aabb.size
	return [
		p, p + Vector3(s.x, 0, 0), p + Vector3(0, s.y, 0), p + Vector3(0, 0, s.z),
		p + Vector3(s.x, s.y, 0), p + Vector3(s.x, 0, s.z), p + Vector3(0, s.y, s.z), p + s,
	]


static func _chain(node: Node3D, root: Node) -> Transform3D:
	var xform := Transform3D.IDENTITY
	var current: Node = node
	while current != null and current != root:
		if current is Node3D:
			xform = (current as Node3D).transform * xform
		current = current.get_parent()
	return xform


static func _swap(node: MeshInstance3D, root: Node, baked: Dictionary, bounds: Array, role: String) -> void:
	var copy: ShaderMaterial = null
	for surface in node.mesh.get_surface_count():
		var mat := node.get_surface_override_material(surface)
		if not _named(mat, role):
			continue
		if copy == null:
			copy = (mat as ShaderMaterial).duplicate() as ShaderMaterial
			var xform := _chain(node, root)
			if role == "Paint":
				copy.set_shader_parameter("livery_on", 1.0 if baked["on"] else 0.0)
				copy.set_shader_parameter("livery_albedo", baked["albedo_tex"])
				copy.set_shader_parameter("livery_pbr", baked["pbr_tex"])
				copy.set_shader_parameter("shift_a", baked["shift_a"])
				copy.set_shader_parameter("shift_b", baked["shift_b"])
				copy.set_shader_parameter("shift_on", 1.0 if baked["shift_on"] else 0.0)
			else:
				copy.set_shader_parameter("banner_on", 1.0 if baked["banner_on"] else 0.0)
				copy.set_shader_parameter("banner_tex", baked["banner_tex"])
			copy.set_shader_parameter("bounds_min", bounds[0])
			copy.set_shader_parameter("bounds_max", bounds[1])
			copy.set_shader_parameter("mesh_to_body", xform)
		node.set_surface_override_material(surface, copy)


static func _push(node: Node, baked: Dictionary) -> void:
	if node is MeshInstance3D:
		var mesh_node := node as MeshInstance3D
		if mesh_node.mesh != null:
			for surface in mesh_node.mesh.get_surface_count():
				var mat := mesh_node.get_surface_override_material(surface)
				if not (mat is ShaderMaterial):
					continue
				var shader_mat := mat as ShaderMaterial
				if _named(shader_mat, "Paint"):
					shader_mat.set_shader_parameter("livery_on", 1.0 if baked["on"] else 0.0)
					shader_mat.set_shader_parameter("livery_albedo", baked["albedo_tex"])
					shader_mat.set_shader_parameter("livery_pbr", baked["pbr_tex"])
					shader_mat.set_shader_parameter("shift_a", baked["shift_a"])
					shader_mat.set_shader_parameter("shift_b", baked["shift_b"])
					shader_mat.set_shader_parameter("shift_on", 1.0 if baked["shift_on"] else 0.0)
				elif _named(shader_mat, "Glass"):
					shader_mat.set_shader_parameter("banner_on", 1.0 if baked["banner_on"] else 0.0)
					shader_mat.set_shader_parameter("banner_tex", baked["banner_tex"])
	for child in node.get_children():
		_push(child, baked)


static func _hit(node: MeshInstance3D) -> void:
	if node.get_node_or_null("LiveryHit") != null:
		return
	var shape := node.mesh.create_trimesh_shape()
	if shape == null:
		return
	var body := StaticBody3D.new()
	body.name = "LiveryHit"
	body.collision_layer = 8
	body.collision_mask = 0
	var collision := CollisionShape3D.new()
	collision.shape = shape
	body.add_child(collision)
	node.add_child(body)
