class_name LiveryCatalog
extends RefCounted

## Stripes, wraps, decals, and text for the layered livery bay.
## Every sponsor is fictional. The only koi art is the five official KoiFlame decals.

const MAX_LAYERS := 12

const PALETTE: Array[String] = [
	"#f4f4f1", "#e6e0d4", "#c5d0dc", "#1b1e26", "#14161c",
	"#c4622d", "#ff8a3d", "#8d2e2e", "#d23a2f", "#e3c07a",
	"#c4a56d", "#7e8d72", "#2f8f4e", "#1d6e76", "#2f6fd2",
	"#3d2b58", "#c99bff", "#c6d24a", "#f7f4ee", "#ffd7a8",
]

const KOI_IDS: Array[String] = [
	"lv-dc-koi-word",
	"lv-dc-koi-word-blue",
	"lv-dc-koi-lock",
	"lv-dc-koi-lock-blue",
	"lv-dc-koi-mark",
]

static var _items: Array[Dictionary] = []
static var _by_id := {}


static func items() -> Array[Dictionary]:
	_ensure()
	return _items


static func item(id: String) -> Dictionary:
	_ensure()
	return _by_id.get(id, {})


static func of_cat(cat: String) -> Array[Dictionary]:
	var list: Array[Dictionary] = []
	for entry in items():
		if str(entry["cat"]) == cat:
			list.append(entry)
	return list


static func summary() -> Dictionary:
	var counts := {
		"stripe": 0, "wrap": 0, "decal": 0, "text": 0,
		"koi": 0, "sponsor": 0, "icon": 0, "plate": 0,
		"free": 0, "coins": 0, "quest": 0, "daily": 0, "store": 0,
		"total": 0,
	}
	for entry in items():
		var cat := str(entry["cat"])
		var group := str(entry["group"])
		var gate := str(entry["gate"])
		counts["total"] = int(counts["total"]) + 1
		if counts.has(cat):
			counts[cat] = int(counts[cat]) + 1
		if group != cat and counts.has(group):
			counts[group] = int(counts[group]) + 1
		if counts.has(gate):
			counts[gate] = int(counts[gate]) + 1
	return counts


static func owns(id: String, owned: Array) -> bool:
	var entry := item(id)
	if entry.is_empty():
		return false
	if str(entry["gate"]) == "free":
		return true
	return owned.has(id)


static func tint_locked(id: String) -> bool:
	return not bool(item(id).get("tint", true))


static func make_layer(id: String) -> Dictionary:
	var entry := item(id)
	var swatches: Array = entry.get("swatches", ["#f4f4f1"])
	return {
		"item": id,
		"colors": swatches.duplicate(),
		"side": "both",
		"finish": str(entry.get("finish", "gloss")),
		"region": "full",
		"panel": str(entry.get("panel", "door")),
		"u": float(entry.get("u", 0.5)),
		"v": float(entry.get("v", 0.55)),
		"scale": float(entry.get("scale", 1.0)),
		"rot": 0.0,
		"mirror": false,
		"opacity": 1.0,
		"text": str(entry.get("text", "")),
		"font": str(entry.get("font", "oswald")),
	}


static func sanitize(raw, owned: Array) -> Dictionary:
	var source: Dictionary = raw if raw is Dictionary else {}
	var layers: Array = []
	var incoming: Array = source.get("layers", []) if source.get("layers") is Array else []
	for entry in incoming:
		if layers.size() >= MAX_LAYERS or not (entry is Dictionary):
			continue
		var clean := _clean_layer(entry, owned)
		if not clean.is_empty():
			layers.append(clean)
	return {"layers": layers}


static func _clean_layer(entry: Dictionary, owned: Array) -> Dictionary:
	var id := str(entry.get("item", ""))
	var spec := item(id)
	if spec.is_empty() or not owns(id, owned):
		return {}
	var made := make_layer(id)
	var count := int(spec.get("colors", 1))
	var colors: Array = []
	var given: Array = entry.get("colors", []) if entry.get("colors") is Array else []
	for i in count:
		var fallback := str(made["colors"][i] if i < made["colors"].size() else "#f4f4f1")
		var code := str(given[i]) if i < given.size() else fallback
		if not bool(spec.get("tint", true)):
			code = fallback
		colors.append(code if code.begins_with("#") else fallback)
	made["colors"] = colors
	var side := str(entry.get("side", "both"))
	made["side"] = side if side in ["both", "left", "right"] else "both"
	var finish := str(entry.get("finish", made["finish"]))
	if bool(spec.get("tint", true)) and finish in ["gloss", "matte", "metallic", "chrome"]:
		made["finish"] = finish
	var region := str(entry.get("region", "full"))
	made["region"] = region if region in ["full", "hood", "roof", "lower", "split"] else "full"
	var panel := str(entry.get("panel", made["panel"]))
	if panel in ["hood", "roof", "bed", "door", "rocker", "nose", "tail", "plate", "windshield"]:
		made["panel"] = panel
	made["u"] = clampf(float(entry.get("u", made["u"])), 0.02, 0.98)
	made["v"] = clampf(float(entry.get("v", made["v"])), 0.02, 0.98)
	made["scale"] = clampf(float(entry.get("scale", made["scale"])), 0.25, 3.0)
	made["rot"] = clampf(float(entry.get("rot", 0.0)), -180.0, 180.0)
	made["mirror"] = entry.get("mirror", false) == true
	made["opacity"] = clampf(float(entry.get("opacity", 1.0)), 0.15, 1.0)
	var font := str(entry.get("font", made["font"]))
	made["font"] = font if font in ["oswald", "figtree", "anton"] else "oswald"
	var text := str(entry.get("text", made["text"])).strip_edges()
	if text.length() > 16:
		text = text.substr(0, 16)
	made["text"] = text if text != "" else str(made["text"])
	return made


static func _ensure() -> void:
	if not _items.is_empty():
		return
	_stripes()
	_wraps()
	_decals()
	_text()
	for entry in _items:
		_by_id[str(entry["id"])] = entry


static func _add(id: String, cat: String, name: String, blurb: String, rarity: String, coins: int, cores: int, gate: String, kind: String, colors: int, swatches: Array, extra: Dictionary = {}) -> void:
	var entry := {
		"id": id, "cat": cat, "name": name, "blurb": blurb, "rarity": rarity,
		"coins": coins, "cores": cores, "gate": gate, "kind": kind,
		"colors": colors, "tint": true, "swatches": swatches,
		"panel": "door", "font": "oswald", "text": "", "scale": 1.0,
		"finish": "gloss", "group": cat, "u": 0.5, "v": 0.55,
	}
	for key in extra.keys():
		entry[key] = extra[key]
	_items.append(entry)


static func _stripes() -> void:
	_add("lv-st-single", "stripe", "Single", "One center stripe over the hood and a belt along the doors.", "common", 0, 0, "free", "single", 2, ["#f4f4f1", "#1b1e26"])
	_add("lv-st-dual", "stripe", "Dual", "Two racing stripes, spaced like a pit lane.", "common", 320, 4, "coins", "dual", 2, ["#f4f4f1", "#c4622d"])
	_add("lv-st-offset", "stripe", "Offset", "The pair sits off the center, the way a hand-masked car would.", "rare", 880, 12, "coins", "offset", 2, ["#ff8a3d", "#1b1e26"])
	_add("lv-st-triple", "stripe", "Triple", "Three narrow stripes. The middle one can be a second color.", "rare", 960, 14, "coins", "triple", 2, ["#f4f4f1", "#d23a2f"])
	_add("lv-st-pin", "stripe", "Pinstripe", "Hairlines. They read at the curb and disappear at a glance.", "common", 0, 0, "free", "pinstripe", 1, ["#e3c07a"])
	_add("lv-st-hood", "stripe", "Hood spear", "A single spear down the hood. The sides stay paint.", "common", 280, 4, "coins", "hood", 2, ["#f4f4f1", "#1b1e26"])
	_add("lv-st-c", "stripe", "C-stripe", "A belt that turns up at the door, the rally C.", "rare", 1100, 16, "coins", "cstripe", 2, ["#d23a2f", "#f4f4f1"])
	_add("lv-st-hockey", "stripe", "Hockey stick", "A side stripe that kicks up over the front fender.", "rare", 0, 0, "quest", "hockey", 2, ["#f4f4f1", "#1d6e76"])
	_add("lv-st-strobe", "stripe", "Strobe", "Broken blocks along the belt. They flicker when you walk past.", "rare", 1240, 16, "coins", "strobe", 2, ["#c6d24a", "#1b1e26"])
	_add("lv-st-fade", "stripe", "Fade stripe", "A belt that gives up its color toward the tail.", "epic", 2100, 28, "coins", "fade", 2, ["#ff8a3d", "#1b1e26"])
	_add("lv-st-tri70", "stripe", "70s tri-color", "Three full bands. The decade that liked a stripe to be a stripe.", "epic", 2400, 32, "coins", "tri70", 3, ["#d23a2f", "#f4f4f1", "#2f6fd2"])
	_add("lv-st-tri80", "stripe", "80s boxed", "Three colors with a break through the door, like a showroom decal sheet.", "epic", 2600, 34, "coins", "tri80", 3, ["#c99bff", "#f4f4f1", "#1b1e26"])
	_add("lv-st-tape", "stripe", "Tape stripe", "Short diagonal ticks, the kind a crew puts on with a roll.", "common", 420, 6, "coins", "tape", 1, ["#e3c07a"])
	_add("lv-st-bolt", "stripe", "Lightning", "A bolt down the door. It is a graphic, not a sponsor.", "rare", 1400, 18, "coins", "lightning", 2, ["#c6d24a", "#1b1e26"])
	_add("lv-st-sweep", "stripe", "Sweep", "A long modern curve. No tribal shapes, just one clean arc.", "epic", 2800, 36, "coins", "sweep", 2, ["#ff8a3d", "#f4f4f1"])
	_add("lv-st-rocker", "stripe", "Rocker", "A low band on the rocker, where the gravel actually hits.", "common", 360, 5, "coins", "rocker", 1, ["#1b1e26"])
	_add("lv-st-bed", "stripe", "Bed rail", "A stripe along the bed and a bar on the tailgate.", "rare", 980, 12, "coins", "bed", 2, ["#1d6e76", "#f4f4f1"])
	_add("lv-st-tail", "stripe", "Tailgate bars", "Two bars across the tailgate. The bed sides stay quiet.", "common", 300, 4, "coins", "tail", 2, ["#d23a2f", "#f4f4f1"])
	_add("lv-st-scallop", "stripe", "Scallops", "Pinstripe scallops for the Sundial, and anyone else who wants them.", "epic", 2200, 30, "coins", "scallop", 2, ["#e3c07a", "#8d2e2e"])
	_add("lv-st-flames", "stripe", "Hot-rod flames", "Tongues from the front fender. Drawn for the vintage truck.", "legendary", 4600, 60, "coins", "flames", 3, ["#ff8a3d", "#d23a2f", "#e3c07a"])


static func _wraps() -> void:
	_add("lv-wr-woodland", "wrap", "Woodland", "Green, brown, and a darker green. It wants a trail, not a podium.", "rare", 0, 0, "quest", "woodland", 3, ["#3d4f32", "#6b5533", "#1d2a1c"], {"finish": "matte"})
	_add("lv-wr-desert", "wrap", "Desert", "Sand, dust, and a dull olive. The daily bay sometimes leaves this one.", "rare", 0, 0, "daily", "desert", 3, ["#c4a56d", "#8a7044", "#4d5a3a"], {"finish": "matte"})
	_add("lv-wr-digital", "wrap", "Digital", "Hard-edged blocks. A pattern, not a uniform from anywhere real.", "rare", 1320, 18, "coins", "digital", 3, ["#6d7356", "#2c3124", "#c5c3a4"], {"finish": "matte"})
	_add("lv-wr-urban", "wrap", "Urban", "Concrete, asphalt, and a chalk block.", "rare", 1280, 16, "coins", "urban", 3, ["#8d9198", "#2a2c30", "#d5d8de"], {"finish": "matte"})
	_add("lv-wr-arctic", "wrap", "Arctic", "White, ice, and a gray that reads as shadow on snow.", "epic", 2400, 32, "coins", "arctic", 3, ["#f4f7fb", "#9eb0c4", "#3d4652"], {"finish": "satin"})
	_add("lv-wr-carbon", "wrap", "Carbon look", "A dark weave. It is a print, not a panel of real fiber.", "epic", 3200, 42, "coins", "carbon", 2, ["#1a1c20", "#3a3e46"], {"finish": "gloss"})
	_add("lv-wr-brushed", "wrap", "Brushed metal", "Fine horizontal grain, like a billet that never was.", "epic", 3000, 40, "coins", "brushed", 2, ["#c5ccd4", "#8d939c"], {"finish": "metallic"})
	_add("lv-wr-chameleon", "wrap", "Chameleon", "Color that shifts with the view. The bay lights do half the work.", "legendary", 0, 0, "store", "chameleon", 3, ["#1a2744", "#2f6fd2", "#ff4fa8"], {"finish": "metallic"})
	_add("lv-wr-satin", "wrap", "Satin sheet", "One color, satin, over the whole body or just a panel.", "common", 0, 0, "free", "solid", 1, ["#1d6e76"], {"finish": "satin"})
	_add("lv-wr-matte", "wrap", "Matte sheet", "Flat color. It makes the panel gaps louder.", "common", 240, 4, "coins", "solid", 1, ["#2a2c30"], {"finish": "matte"})
	_add("lv-wr-gradient", "wrap", "Gradient", "A fade from nose to tail. Two colors, one direction.", "rare", 1600, 22, "coins", "gradient", 2, ["#ff8a3d", "#3d2b58"])
	_add("lv-wr-geo", "wrap", "Geometric", "Broad chevrons. They stay modern because they stay simple.", "rare", 1480, 20, "coins", "geometric", 3, ["#1b1e26", "#f4f4f1", "#ff8a3d"])
	_add("lv-wr-lowpoly", "wrap", "Low-poly", "Big facets. A wrap pretending to be a paper model.", "epic", 2600, 34, "coins", "lowpoly", 3, ["#2f6fd2", "#c6d24a", "#f4f4f1"])
	_add("lv-wr-hex", "wrap", "Honeycomb", "A hex field. Light enough that the paint still shows in the cells.", "rare", 1540, 20, "coins", "hex", 2, ["#1b1e26", "#e3c07a"])
	_add("lv-wr-splatter", "wrap", "Splatter", "Thrown color. It looks like the booth door was open.", "rare", 1180, 16, "coins", "splatter", 3, ["#d23a2f", "#f4f4f1", "#1b1e26"], {"finish": "matte"})
	_add("lv-wr-drip", "wrap", "Paint drip", "Vertical runs, as if the clear sat too long.", "epic", 2100, 28, "coins", "drip", 2, ["#c4622d", "#1b1e26"], {"finish": "gloss"})
	_add("lv-wr-topo", "wrap", "Topographic", "Contour lines. A map of a hill that is not on any trail.", "epic", 2700, 36, "coins", "topo", 2, ["#1d6e76", "#e6e0d4"])
	_add("lv-wr-checker", "wrap", "Checker", "A finish-line check, scaled for a door instead of a flag.", "rare", 900, 12, "coins", "checker", 2, ["#f4f4f1", "#1b1e26"])
	_add("lv-wr-wood", "wrap", "Wood grain", "A printed grain for the Sundial. The planks are not real.", "epic", 2500, 34, "coins", "wood", 2, ["#8a5a32", "#c4a56d"], {"finish": "matte"})
	_add("lv-wr-patina", "wrap", "Patina", "Orange bloom and dull metal. Wear, printed on purpose.", "epic", 2800, 36, "coins", "patina", 3, ["#6d4a32", "#c4622d", "#3d4f44"], {"finish": "matte"})
	_add("lv-wr-rally", "wrap", "Rally team", "Blocks, a number field, and the fictional Pylon Club name.", "legendary", 0, 0, "store", "rally", 3, ["#d23a2f", "#f4f4f1", "#1b1e26"])
	_add("lv-wr-drift", "wrap", "Drift", "Sharp angles and the fictional Driftwick wordmark.", "legendary", 5400, 72, "coins", "drift", 3, ["#c6d24a", "#1b1e26", "#f4f4f1"])
	_add("lv-wr-overland", "wrap", "Overland", "Earth bands and the fictional Lantern Yard name.", "epic", 3400, 46, "coins", "overland", 3, ["#6b5533", "#c4a56d", "#2c3124"], {"finish": "matte"})
	_add("lv-wr-sunset", "wrap", "Retro sunset", "A printed sun and the fictional Lowbarn name. No skyline from anywhere real.", "epic", 3600, 48, "coins", "sunset", 3, ["#ff8a3d", "#3d2b58", "#e3c07a"])


static func _decals() -> void:
	_add("lv-dc-koi-word", "decal", "KoiFlame wordmark", "Official wordmark. Ivory Koi, burning orange Flame. Scale, rotate, mirror, and opacity only.", "common", 0, 0, "free", "koi-word", 0, [], {"tint": false, "group": "koi", "scale": 1.35, "panel": "door"})
	_add("lv-dc-koi-word-blue", "decal", "KoiFlame wordmark, blue", "Official blue and pink wordmark. Ivory Koi stays ivory. No tint.", "rare", 1400, 18, "coins", "koi-word-blue", 0, [], {"tint": false, "group": "koi", "scale": 1.35, "panel": "door"})
	_add("lv-dc-koi-lock", "decal", "KoiFlame lockup", "Official orange lockup. The mark is the studio's, and it is not recolored here.", "epic", 2800, 36, "coins", "koi-lock", 0, [], {"tint": false, "group": "koi", "scale": 1.5, "panel": "door"})
	_add("lv-dc-koi-lock-blue", "decal", "KoiFlame lockup, blue", "Official blue and pink lockup. Store kit only. No tint.", "legendary", 0, 0, "store", "koi-lock-blue", 0, [], {"tint": false, "group": "koi", "scale": 1.5, "panel": "door"})
	_add("lv-dc-koi-mark", "decal", "KoiFlame mark", "The official orange mark on its own. Earned, not recolored.", "epic", 0, 0, "quest", "koi-mark", 0, [], {"tint": false, "group": "koi", "scale": 0.85, "panel": "door"})
	var sponsors := [
		["vellum", "Vellum Peak", "A peak and a word. Neither is a real outfitter.", "peak", "#2f6fd2", "#f4f4f1"],
		["copperline", "Copperline", "Two bars and a name from the bay, not a catalog.", "bars", "#c4622d", "#f4f4f1"],
		["driftwick", "Driftwick", "A slash and a name. The series it belongs to is fictional.", "slash", "#c6d24a", "#1b1e26"],
		["sable", "Sable Orbit", "A ring. It does not orbit anything you can buy.", "ring", "#c5ccd4", "#1b1e26"],
		["mire", "Mire Co", "A drop. The company hauls mud that does not exist.", "drop", "#3d4f32", "#e6e0d4"],
		["lantern", "Lantern Yard", "A lantern. The yard is not on a map.", "lantern", "#e3c07a", "#1b1e26"],
		["quill", "Quill Motor", "A nib. They do not build motors. The decal says they might.", "quill", "#f4f4f1", "#8d2e2e"],
		["ashaxle", "Ash Axle", "A circle and an axle line. Fictional hardware.", "axle", "#8d939c", "#ff8a3d"],
		["bright", "Brightcurrent", "A wave of light. Not a utility.", "wave", "#1d6e76", "#f4f4f1"],
		["lowbarn", "Lowbarn", "A roof pitch. The barn is a drawing.", "roof", "#8d2e2e", "#f4f4f1"],
		["glassferry", "Glassferry", "A diamond. The ferry does not run.", "diamond", "#9eb0c4", "#1b1e26"],
		["redcedar", "Redcedar", "A simple tree. Not a nursery, not a brand.", "tree", "#2f8f4e", "#e6e0d4"],
		["pylon", "Pylon Club", "A cone. The club meets only on this truck.", "cone", "#ff8a3d", "#1b1e26"],
		["harborhex", "Harbor Hex", "A hex. The harbor is the one in the name, and nowhere else.", "hex", "#1d6e76", "#f4f4f1"],
		["nimbus", "Nimbus Cut", "A cloud cut in half. Weather, fictional.", "cloud", "#d5d8de", "#2f6fd2"],
		["kettle", "Stonekettle", "An oval kettle. It does not boil.", "oval", "#6b5533", "#f4f4f1"],
		["spur", "Yellowspur", "A spur of color. Not a boot brand.", "spur", "#e3c07a", "#1b1e26"],
		["cinder", "Cinderwell", "A well. The water is a circle.", "well", "#c4622d", "#1b1e26"],
		["oak", "Oakswitch", "A leaf, simplified. The switch is the name.", "leaf", "#2f8f4e", "#e6e0d4"],
		["velvet", "Velvet RPM", "An arc like a gauge. The velvet is a word.", "gauge", "#c99bff", "#f4f4f1"],
		["whistle", "Southwhistle", "A small whistle shape. No railroad owns it.", "whistle", "#d23a2f", "#f4f4f1"],
		["kindling", "Kindling Co", "Two sticks. They are not a logo you have seen.", "sticks", "#c4a56d", "#1b1e26"],
		["paper", "Paperlantern", "A paper box with a glow. Festival, unnamed.", "box", "#ff8a3d", "#f4f4f1"],
		["bramble", "Bramble Gauge", "An arc with ticks. The bramble is just the name.", "ticks", "#7e8d72", "#f4f4f1"],
	]
	for row in sponsors:
		_add("lv-dc-%s" % row[0], "decal", row[1], row[2], "rare", 760, 10, "coins", row[3], 2, [row[4], row[5]], {"group": "sponsor", "scale": 0.9})
	_add("lv-dc-flame", "decal", "Flame", "A small fire shape. A sticker, not a brand mark.", "common", 180, 2, "coins", "flame", 2, ["#ff8a3d", "#e3c07a"], {"group": "icon", "scale": 0.55})
	_add("lv-dc-star", "decal", "Star", "One star. It does not stand for a country.", "common", 0, 0, "free", "star", 1, ["#e3c07a"], {"group": "icon", "scale": 0.5})
	_add("lv-dc-skull", "decal", "Skull", "A simple skull. No club, no city.", "rare", 640, 8, "coins", "skull", 2, ["#f4f4f1", "#1b1e26"], {"group": "icon", "scale": 0.55})
	_add("lv-dc-mountain", "decal", "Mountain", "Two peaks. The daily bay sometimes hands this out.", "common", 0, 0, "daily", "mountain", 2, ["#c5d0dc", "#1b1e26"], {"group": "icon", "scale": 0.6})
	_add("lv-dc-bolt", "decal", "Bolt", "A lightning sticker. Smaller than the side stripe.", "common", 220, 3, "coins", "bolt", 1, ["#c6d24a"], {"group": "icon", "scale": 0.5})
	_add("lv-dc-paw", "decal", "Paw", "A paw print. The animal is not specified, and not a fish.", "common", 200, 3, "coins", "paw", 1, ["#1b1e26"], {"group": "icon", "scale": 0.5})
	_add("lv-dc-heart", "decal", "Heart", "A heart. That is the whole sticker.", "common", 160, 2, "coins", "heart", 1, ["#d23a2f"], {"group": "icon", "scale": 0.48})
	_add("lv-dc-frame-line", "decal", "Line frame", "A thin frame for the plate on the tailgate.", "common", 280, 4, "coins", "frame-line", 1, ["#e3c07a"], {"group": "plate", "panel": "plate", "scale": 1.15, "u": 0.5, "v": 0.36})
	_add("lv-dc-frame-bolt", "decal", "Bolt frame", "A frame with a bolt in each corner. They do not turn.", "rare", 720, 10, "coins", "frame-bolt", 2, ["#c5ccd4", "#1b1e26"], {"group": "plate", "panel": "plate", "scale": 1.15, "u": 0.5, "v": 0.36})
	_add("lv-dc-frame-banner", "decal", "Banner frame", "A heavier top bar, like a plate frame from a catalog that is not real.", "rare", 860, 12, "coins", "frame-banner", 2, ["#1b1e26", "#ff8a3d"], {"group": "plate", "panel": "plate", "scale": 1.2, "u": 0.5, "v": 0.36})
	_add("lv-dc-frame-vintage", "decal", "Vintage frame", "A double line for the Sundial's plate.", "epic", 1400, 18, "coins", "frame-vintage", 2, ["#e3c07a", "#8d2e2e"], {"group": "plate", "panel": "plate", "scale": 1.15, "u": 0.5, "v": 0.36})


static func _text() -> void:
	_add("lv-tx-number", "text", "Racing number", "A number for the door. Oswald, Figtree, or Anton.", "common", 0, 0, "free", "number", 2, ["#f4f4f1", "#1b1e26"], {"text": "04", "font": "oswald", "scale": 0.7, "panel": "door"})
	_add("lv-tx-name", "text", "Driver name", "A short name. Sixteen characters, and none of them a real team.", "common", 200, 3, "coins", "name", 2, ["#1b1e26", "#f4f4f1"], {"text": "HALCYON", "font": "anton", "scale": 0.85, "panel": "door"})
	_add("lv-tx-banner", "text", "Windshield banner", "A line across the top of the glass. It stays on the windshield.", "rare", 640, 8, "coins", "banner", 2, ["#f4f4f1", "#1b1e26"], {"text": "KOIFLAME", "font": "anton", "panel": "windshield", "scale": 1.0})
	_add("lv-tx-tail", "text", "Tailgate name", "Letters on the tailgate, under the bars if you have them.", "rare", 540, 8, "coins", "tailname", 2, ["#f4f4f1", "#8d2e2e"], {"text": "SUNDIAL", "font": "figtree", "panel": "tail", "scale": 0.8, "v": 0.62})
