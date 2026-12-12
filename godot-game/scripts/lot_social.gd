class_name LotSocial
extends RefCounted

## Display names, local blocks, and local reports. Nothing here is written to Supabase.

const SAVE_PATH := "user://lot_social.json"
const MAX_NAME := 15
const MAX_CHAT := 40
const FALLBACK_NAME := "Driver"
const FIRST: PackedStringArray = [
	"Mesa", "Copper", "Harbor", "Pebble", "Kiln", "Switch", "Dune", "Glacier",
	"Signal", "Pit", "Bay", "Ridge", "Quarry", "Sundial", "Deck", "Cairn",
]
const SECOND: PackedStringArray = [
	"Wren", "Haul", "Scout", "Drift", "Lantern", "Ferry", "Sable", "Marl",
	"Kite", "Sparrow", "Oxbow", "Lumen", "Bracken", "Nock",
]
const BLOCKED: PackedStringArray = [
	"fuck", "shit", "bitch", "cunt", "nigger", "faggot", "retard", "slut",
]


static func random_name() -> String:
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	return "%s %s" % [FIRST[rng.randi() % FIRST.size()], SECOND[rng.randi() % SECOND.size()]]


static func filter_name(raw: String) -> String:
	var text := raw.strip_edges()
	# The longest name random_name() can make is 15 characters, so the cap has to allow it.
	if text.length() < 2 or text.length() > MAX_NAME:
		return ""
	var lower := text.to_lower()
	for banned in BLOCKED:
		if banned in lower:
			return ""
	for i in text.length():
		var ch := text.unicode_at(i)
		var ok := (ch >= 65 and ch <= 90) or (ch >= 97 and ch <= 122) or (ch >= 48 and ch <= 57) or ch == 32
		if not ok:
			return ""
	return text


## Same letters, digits, and spaces as a display name, capped at a short chat line.
static func filter_chat(raw: String) -> String:
	var text := raw.strip_edges()
	if text.length() > MAX_CHAT:
		text = text.substr(0, MAX_CHAT).strip_edges()
	if text == "":
		return ""
	var lower := text.to_lower()
	for banned in BLOCKED:
		if banned in lower:
			return ""
	var kept := ""
	for i in text.length():
		var ch := text.unicode_at(i)
		var ok := (ch >= 65 and ch <= 90) or (ch >= 97 and ch <= 122) or (ch >= 48 and ch <= 57) or ch == 32
		if ok:
			kept += String.chr(ch)
	while "  " in kept:
		kept = kept.replace("  ", " ")
	return kept.strip_edges()


## A name sent by another player gets the same check as one typed on this device
## before it is shown on a plate, in the roster, or kept in a report.
static func remote_name(raw: String) -> String:
	var clean := filter_name(raw)
	return clean if clean != "" else FALLBACK_NAME


static func load_state() -> Dictionary:
	if not FileAccess.file_exists(SAVE_PATH):
		return {"name": "", "blocked": [], "reports": []}
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	if not (parsed is Dictionary):
		return {"name": "", "blocked": [], "reports": []}
	var data: Dictionary = parsed
	if not (data.get("blocked") is Array):
		data["blocked"] = []
	if not (data.get("reports") is Array):
		data["reports"] = []
	return data


static func save_state(data: Dictionary) -> void:
	var file := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify(data))


static func display_name() -> String:
	var saved := str(load_state().get("name", ""))
	var clean := filter_name(saved)
	if clean == "":
		clean = random_name()
		var data := load_state()
		data["name"] = clean
		save_state(data)
	return clean


static func set_name(raw: String) -> String:
	var clean := filter_name(raw)
	if clean == "":
		return ""
	var data := load_state()
	data["name"] = clean
	save_state(data)
	return clean


static func blocked_ids() -> Array:
	var ids: Array = []
	for entry in load_state().get("blocked", []):
		ids.append(str(entry))
	return ids


static func is_blocked(id: String) -> bool:
	return blocked_ids().has(id)


static func block(id: String) -> void:
	if id == "":
		return
	var data := load_state()
	var ids: Array = data.get("blocked", [])
	if not ids.has(id):
		ids.append(id)
	data["blocked"] = ids
	save_state(data)


static func report(id: String, who: String) -> void:
	if id == "":
		return
	var data := load_state()
	var rows: Array = data.get("reports", [])
	rows.append({"id": id, "name": who, "at": Time.get_datetime_string_from_system()})
	data["reports"] = rows
	save_state(data)
