class_name LotBuild
extends RefCounted

## Cosmetic truck blob for the lot. Coins, Cores, and ownership never travel.

const KEYS: PackedStringArray = [
	"paint", "finish", "wheel", "tire", "rimfinish", "lift", "bumper", "light",
	"exhaust", "spoiler", "wrap", "engine", "decal",
]


static func encode(truck_id: String, loadout: Dictionary) -> String:
	var clean := {"t": _truck(truck_id)}
	for key in KEYS:
		var value := str(loadout.get(key, ""))
		if value != "" and _known_part(key, value):
			clean[key] = value
	var layers: Array = []
	var livery: Variant = loadout.get("livery", {})
	if livery is Dictionary:
		var stack: Variant = (livery as Dictionary).get("layers", [])
		if stack is Array:
			for layer in stack:
				if layer is Dictionary and layers.size() < LiveryCatalog.MAX_LAYERS:
					layers.append(layer)
	clean["l"] = layers
	return JSON.stringify(clean)


static func decode(blob: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(blob)
	var raw: Dictionary = parsed if parsed is Dictionary else {}
	var truck_id := _truck(str(raw.get("t", "")))
	var spec := Catalog.truck(truck_id)
	var loadout := Catalog.starter_loadout(spec)
	for key in KEYS:
		var value := str(raw.get(key, ""))
		if value != "" and _known_part(key, value):
			loadout[key] = value
	var owned := _display_owned()
	loadout["livery"] = LiveryCatalog.sanitize({"layers": raw.get("l", [])}, owned)
	return {"truck_id": truck_id, "loadout": loadout}


static func _truck(id: String) -> String:
	if Catalog.truck(id).is_empty():
		return "ridgehaul-summit"
	return id


static func _known_part(key: String, id: String) -> bool:
	if key == "paint":
		return not Catalog.paint(id).is_empty()
	if key == "finish":
		return not Catalog.finish(id).is_empty()
	if key == "rimfinish":
		return not Catalog.rim_finish(id).is_empty()
	return not Catalog.part(id).is_empty()


static func _display_owned() -> Array:
	var owned: Array = []
	for item in Catalog.PARTS:
		owned.append(str(item["id"]))
	for entry in LiveryCatalog.items():
		owned.append(str(entry["id"]))
	return owned
