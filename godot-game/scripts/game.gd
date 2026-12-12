extends Node

## Local garage save. user://truck_bay.json survives an app restart.
## The web app keeps its own localStorage key and is not read or written here.

const SAVE_PATH := "user://truck_bay.json"

signal changed
signal toast_emitted(text: String)
signal ui_click(kind: String)
signal livery_moved

var autosave := true
var mute_toasts := false
var coins := 750
var cores := 0
var owned: Array[String] = []
var truck_id := "ridgehaul-summit"
var loadouts := {}
var stats := {}
var quest_rewarded: Array[String] = []
var seen_intro := false
var tutorial_done := false
var seen_tips: Array[String] = []
var sound := true
var vol_master := 1.0
var vol_music := 0.7
var vol_sfx := 1.0
var vol_ui := 1.0
var ui_scale := 1.0
var builds: Array = []
var window_mode := "windowed"
var resolution := "1600x900"
## Road film on the rockers. Off until the player turns it on.
var show_grime := false
## Cosmetic dents, per truck. Parts the player bought are not changed.
var damage := {}
## Session-only placement. Not written into the save.
var livery_place := false
var livery_selected := -1
var livery_gesture := "move"
var livery_snap := true
var _livery_save_ms := 0


func _process(_delta: float) -> void:
	if _livery_save_ms > 0 and Time.get_ticks_msec() >= _livery_save_ms:
		_livery_save_ms = 0
		if autosave:
			save_save()


func _ready() -> void:
	_apply_default()
	load_save()


func truck() -> Dictionary:
	var spec := Catalog.truck(truck_id)
	return spec if not spec.is_empty() else Catalog.TRUCKS[0]


func loadout() -> Dictionary:
	if not loadouts.has(truck_id):
		loadouts[truck_id] = Catalog.starter_loadout(truck())
	return loadouts[truck_id]


func signature() -> String:
	return truck_id + "|" + JSON.stringify(loadout())


func metric(name: String) -> int:
	match name:
		"runs":
			return int(stats.get("runs", 0))
		"clean":
			return int(stats.get("clean_finishes", 0))
		"best_coins":
			return int(stats.get("best_coins", 0))
		"best_distance":
			return int(stats.get("best_distance", 0))
		"gulch":
			return int(stats.get("gulch_finishes", 0))
		"parts":
			return int(stats.get("parts_bought", 0))
		"dailies":
			return int(stats.get("dailies_claimed", 0))
	return 0


func quest_views() -> Array[Dictionary]:
	var views: Array[Dictionary] = []
	for quest in Catalog.QUESTS:
		var raw := metric(str(quest["metric"]))
		var goal := int(quest["goal"])
		views.append({
			"id": quest["id"],
			"title": quest["title"],
			"detail": quest["detail"],
			"goal": goal,
			"value": mini(raw, goal),
			"done": quest_rewarded.has(str(quest["id"])),
		})
	return views


func preview_streak(today: String) -> int:
	var last := str(stats.get("last_daily", ""))
	if last == today:
		return int(stats.get("streak", 0))
	if last != "" and last == Catalog.previous_day(today):
		return int(stats.get("streak", 0)) + 1
	return 1


func today() -> String:
	return Time.get_date_string_from_system()


func select_truck(id: String) -> void:
	if Catalog.truck(id).is_empty():
		_fail("That truck isn't in the bay.")
		return
	truck_id = id
	_commit([])


func set_paint(id: String) -> void:
	if Catalog.paint(id).is_empty():
		_fail("Unknown paint.")
		return
	loadout()["paint"] = id
	_note_challenge("paint")
	_commit([])


func set_rim_finish(id: String) -> void:
	if Catalog.rim_finish(id).is_empty():
		_fail("That finish is not in the bay.")
		return
	loadout()["rimfinish"] = id
	_commit([])


func set_finish(id: String) -> void:
	if Catalog.finish(id).is_empty():
		_fail("Unknown finish.")
		return
	loadout()["finish"] = id
	if id == "matte":
		_note_challenge("matte")
	_commit([])


func equip(part_id: String) -> void:
	var item := Catalog.part(part_id)
	if item.is_empty():
		_fail("Unknown part.")
		return
	if not owned.has(part_id):
		_fail("You don't own that yet.")
		return
	loadout()[str(item["slot"])] = part_id
	ui_click.emit("equip")
	if str(item["slot"]) == "lift" and part_id != "lf-0":
		_note_challenge("lift")
	_commit([])


func debug_own(part_id: String) -> void:
	if Catalog.part(part_id).is_empty() and LiveryCatalog.item(part_id).is_empty():
		return
	if not owned.has(part_id):
		owned.append(part_id)
	_commit([])


func buy_livery(id: String, currency: String) -> void:
	var entry := LiveryCatalog.item(id)
	if entry.is_empty():
		_fail("Unknown livery.")
		return
	if str(entry.get("gate", "")) != "coins":
		_fail("That one isn't sold for coins.")
		return
	if owned.has(id):
		livery_add(id)
		return
	var price := int(entry["coins"] if currency == "coins" else entry["cores"])
	var balance := coins if currency == "coins" else cores
	if price <= 0:
		livery_add(id)
		return
	if balance < price:
		_fail("Not enough coins yet." if currency == "coins" else "Not enough Cores.")
		return
	if currency == "coins":
		coins -= price
	else:
		cores -= price
	owned.append(id)
	stats["parts_bought"] = int(stats.get("parts_bought", 0)) + 1
	_note_challenge("buy")
	livery_add(id)


func livery_add(id: String) -> void:
	if not LiveryCatalog.owns(id, owned):
		_fail("You don't own that yet.")
		return
	var livery := _ensure_livery()
	var layers: Array = livery["layers"]
	if layers.size() >= LiveryCatalog.MAX_LAYERS:
		_fail("Twelve layers is the stack.")
		return
	layers.append(LiveryCatalog.make_layer(id))
	livery_selected = layers.size() - 1
	var entry := LiveryCatalog.item(id)
	if str(entry.get("cat", "")) in ["decal", "text"]:
		livery_place = true
	_note_challenge("livery")
	_commit(["%s is on the truck." % str(entry.get("name", "Layer"))])


func livery_delete(index: int) -> void:
	var layers: Array = _ensure_livery()["layers"]
	if index < 0 or index >= layers.size():
		return
	layers.remove_at(index)
	livery_selected = mini(index, layers.size() - 1)
	if layers.is_empty():
		livery_place = false
	_commit([])


func livery_move(index: int, dir: int) -> void:
	var layers: Array = _ensure_livery()["layers"]
	var target := index + dir
	if index < 0 or target < 0 or index >= layers.size() or target >= layers.size():
		return
	var moved = layers[index]
	layers.remove_at(index)
	layers.insert(target, moved)
	livery_selected = target
	_commit([])


func livery_select(index: int) -> void:
	livery_selected = index
	changed.emit()


func toggle_livery_place() -> void:
	livery_place = not livery_place
	changed.emit()


func set_livery_gesture(mode: String, index: int) -> void:
	livery_gesture = mode if mode in ["move", "rotate", "scale"] else "move"
	livery_place = true
	livery_selected = index
	changed.emit()


func livery_patch(index: int, patch: Dictionary) -> void:
	var layers: Array = _ensure_livery()["layers"]
	if index < 0 or index >= layers.size() or not (layers[index] is Dictionary):
		return
	var layer: Dictionary = layers[index]
	for key in patch.keys():
		layer[key] = patch[key]
	var clean := LiveryCatalog._clean_layer(layer, owned)
	if clean.is_empty():
		return
	layers[index] = clean
	_commit([])


func livery_nudge_layer(index: int, delta: Dictionary) -> void:
	var layers: Array = _ensure_livery()["layers"]
	if index < 0 or index >= layers.size() or not (layers[index] is Dictionary):
		return
	var layer: Dictionary = layers[index]
	if delta.has("u"):
		layer["u"] = float(layer.get("u", 0.5)) + float(delta["u"])
	if delta.has("v"):
		layer["v"] = float(layer.get("v", 0.5)) + float(delta["v"])
	if delta.has("rot"):
		layer["rot"] = float(layer.get("rot", 0.0)) + float(delta["rot"])
	if delta.has("scale"):
		layer["scale"] = float(layer.get("scale", 1.0)) * float(delta["scale"])
	if delta.has("opacity"):
		layer["opacity"] = float(layer.get("opacity", 1.0)) + float(delta["opacity"])
	var clean := LiveryCatalog._clean_layer(layer, owned)
	if not clean.is_empty():
		layers[index] = clean
	_commit([])


func livery_drop(panel: String, u: float, v: float, side: String) -> void:
	var layers: Array = _ensure_livery()["layers"]
	var index := livery_selected
	if index < 0 or index >= layers.size() or not (layers[index] is Dictionary):
		return
	var layer: Dictionary = layers[index]
	layer["panel"] = panel
	layer["u"] = snapped(u, 0.05) if livery_snap else u
	layer["v"] = snapped(v, 0.05) if livery_snap else v
	if side in ["left", "right", "both"]:
		layer["side"] = side
	var clean := LiveryCatalog._clean_layer(layer, owned)
	if clean.is_empty():
		return
	layers[index] = clean
	livery_moved.emit()
	_livery_save_ms = Time.get_ticks_msec() + 450


func nudge_livery_stick(look: Vector2, zoom: float, delta: float) -> void:
	var layers: Array = _ensure_livery()["layers"]
	var index := livery_selected
	if index < 0 or index >= layers.size() or not (layers[index] is Dictionary):
		return
	var layer: Dictionary = layers[index]
	match livery_gesture:
		"rotate":
			layer["rot"] = float(layer.get("rot", 0.0)) + look.x * delta * 90.0
		"scale":
			layer["scale"] = float(layer.get("scale", 1.0)) * (1.0 + look.y * delta * 0.9)
		_:
			layer["u"] = float(layer.get("u", 0.5)) + look.x * delta * 0.45
			layer["v"] = float(layer.get("v", 0.5)) - look.y * delta * 0.45
	if absf(zoom) > 0.05:
		layer["scale"] = float(layer.get("scale", 1.0)) * (1.0 + zoom * delta * 0.7)
	var clean := LiveryCatalog._clean_layer(layer, owned)
	if clean.is_empty():
		return
	layers[index] = clean
	livery_moved.emit()
	_livery_save_ms = Time.get_ticks_msec() + 450


func _ensure_livery() -> Dictionary:
	var current := loadout()
	if not (current.get("livery") is Dictionary):
		current["livery"] = {"layers": []}
	var livery: Dictionary = current["livery"]
	if not (livery.get("layers") is Array):
		livery["layers"] = []
	return livery


func buy(part_id: String, currency: String) -> void:
	var item := Catalog.part(part_id)
	if item.is_empty():
		_fail("Unknown part.")
		return
	if owned.has(part_id):
		_fail("Already in the garage.")
		return
	var price := int(item["coins"] if currency == "coins" else item["cores"])
	var balance := coins if currency == "coins" else cores
	if price <= 0:
		_fail("That part is already included.")
		return
	if balance < price:
		_fail("Not enough coins yet." if currency == "coins" else "Not enough Cores.")
		return
	if currency == "coins":
		coins -= price
	else:
		cores -= price
	owned.append(part_id)
	stats["parts_bought"] = int(stats.get("parts_bought", 0)) + 1
	loadout()[str(item["slot"])] = part_id
	var notes: Array[String] = ["%s equipped." % item["name"]]
	notes.append_array(_grant_ready())
	ui_click.emit("purchase")
	_note_challenge("buy")
	if str(item["slot"]) == "lift" and part_id != "lf-0":
		_note_challenge("lift")
	_commit(notes)


func claim_daily(day: String) -> void:
	if day.length() != 10:
		_fail("Bad date.")
		return
	if str(stats.get("last_daily", "")) == day:
		_fail("Already claimed today.")
		return
	var last := str(stats.get("last_daily", ""))
	var streak := 1
	if last != "" and last == Catalog.previous_day(day):
		streak = int(stats.get("streak", 0)) + 1
	var reward: Dictionary = Catalog.DAILY[(streak - 1) % Catalog.DAILY.size()]
	stats["streak"] = streak
	stats["last_daily"] = day
	stats["dailies_claimed"] = int(stats.get("dailies_claimed", 0)) + 1
	var notes: Array[String] = []
	var part_id := str(reward.get("part", ""))
	if part_id != "":
		var granted := _take_new(part_id)
		if granted != "":
			notes.append("%s is in the garage." % granted)
		else:
			var extra := int(reward.get("duplicate_coins", 0))
			coins += extra
			notes.append("You already had that part. +%s coins instead." % Catalog.commas(extra))
	var bonus := int(reward.get("coins", 0))
	if bonus > 0:
		coins += bonus
		notes.append("Daily bay: +%s coins." % Catalog.commas(bonus))
	notes.append_array(_grant_ready())
	_commit(notes)


func apply_run(payout: Dictionary) -> Dictionary:
	var counted := bool(payout.get("finished", false)) or int(payout.get("distance", 0)) >= 40
	coins += maxi(0, int(payout.get("coins", 0)))
	if counted:
		stats["runs"] = int(stats.get("runs", 0)) + 1
	if bool(payout.get("finished", false)):
		stats["finishes"] = int(stats.get("finishes", 0)) + 1
	if bool(payout.get("clean", false)):
		stats["clean_finishes"] = int(stats.get("clean_finishes", 0)) + 1
	if bool(payout.get("finished", false)) and str(payout.get("track_id", "")) == "gulch":
		stats["gulch_finishes"] = int(stats.get("gulch_finishes", 0)) + 1
	stats["best_distance"] = maxi(int(stats.get("best_distance", 0)), int(payout.get("distance", 0)))
	stats["best_coins"] = maxi(int(stats.get("best_coins", 0)), int(payout.get("coins", 0)))
	_roll_week()
	stats["week_distance"] = int(stats.get("week_distance", 0)) + int(payout.get("distance", 0))
	var notes: Array[String] = ["Banked %s coins from the trail." % Catalog.commas(int(payout.get("coins", 0)))]
	notes.append_array(_grant_ready())
	if int(stats.get("week_distance", 0)) >= int(Catalog.WEEKLY["goal"]) and str(stats.get("week_rewarded", "")) != _week_key():
		stats["week_rewarded"] = _week_key()
		coins += int(Catalog.WEEKLY["coins"])
		notes.append("Long week: +%s coins." % Catalog.commas(int(Catalog.WEEKLY["coins"])))
	if bool(payout.get("finished", false)):
		_note_challenge("run")
	_commit(notes)
	return {"notes": notes}


func grant_product(product_id: String, transaction_id: String) -> Dictionary:
	var product := Catalog.product(product_id)
	if product.is_empty():
		return {"ok": false, "message": "Unknown product."}
	for receipt in stats.get("receipts", []):
		if str(receipt.get("id", "")) == transaction_id:
			return {"ok": false, "message": "That receipt was already applied."}
	var purchased: Array = stats.get("purchased_product_ids", [])
	if str(product["kind"]) == "nonconsumable" and product_id in purchased:
		return {"ok": false, "message": "You already own this kit."}
	cores += int(product.get("cores", 0))
	coins += int(product.get("coins", 0))
	if str(product["kind"]) == "nonconsumable" and not purchased.has(product_id):
		purchased.append(product_id)
		stats["purchased_product_ids"] = purchased
	var names: Array[String] = []
	for id in product.get("parts", []):
		var granted := _take_new(str(id))
		if granted != "":
			names.append(granted)
	var receipts: Array = stats.get("receipts", [])
	receipts.append({
		"id": transaction_id,
		"product_id": product_id,
		"at": Time.get_datetime_string_from_system(),
		"mode": "test",
	})
	if receipts.size() > 40:
		receipts = receipts.slice(receipts.size() - 40)
	stats["receipts"] = receipts
	var notes: Array[String] = []
	if int(product.get("cores", 0)) > 0:
		notes.append("%d Cores added. No charge was made." % int(product["cores"]))
	if int(product.get("coins", 0)) > 0:
		notes.append("%s coins added. No charge was made." % Catalog.commas(int(product["coins"])))
	if names.size() > 0:
		notes.append("%s landed in the garage." % ", ".join(names))
	if notes.is_empty():
		notes.append("Nothing new to add. No charge was made.")
	_grant_ready()
	_commit(notes)
	return {"ok": true, "message": " ".join(notes)}


func restore_purchases() -> Dictionary:
	var gained: Array[String] = []
	var purchased: Array = stats.get("purchased_product_ids", [])
	for receipt in stats.get("receipts", []):
		var product := Catalog.product(str(receipt.get("product_id", "")))
		if product.is_empty() or str(product.get("kind", "")) != "nonconsumable":
			continue
		for id in product.get("parts", []):
			var granted := _take_new(str(id))
			if granted != "":
				gained.append(granted)
		if not purchased.has(product["id"]):
			purchased.append(product["id"])
	stats["purchased_product_ids"] = purchased
	var message := "Restored %s." % ", ".join(gained) if gained.size() else "Nothing to restore."
	_commit([message])
	return {"ok": true, "message": message}


func reset_progress() -> void:
	_apply_default()
	_commit(["This device was reset. No charge was involved."])


func dismiss_intro() -> void:
	seen_intro = true
	_commit([])


func finish_tutorial() -> void:
	tutorial_done = true
	seen_intro = true
	_commit([])


func replay_tutorial() -> void:
	tutorial_done = false
	_commit([])


func mark_tip(id: String) -> void:
	if seen_tips.has(id):
		return
	seen_tips.append(id)
	_commit([])


func tip_seen(id: String) -> bool:
	return seen_tips.has(id)


func set_volume(bus: String, value: float) -> void:
	var clamped := clampf(value, 0.0, 1.0)
	match bus:
		"master":
			vol_master = clamped
		"music":
			vol_music = clamped
		"sfx":
			vol_sfx = clamped
		"ui":
			vol_ui = clamped
		_:
			return
	_commit([])


func set_ui_scale(value: float) -> void:
	ui_scale = clampf(value, 0.8, 1.4)
	_commit([])


func set_window(mode: String, res: String) -> void:
	if mode in ["windowed", "fullscreen", "borderless"]:
		window_mode = mode
	if res.split("x").size() == 2:
		resolution = res
	_commit([])


func save_build(build_name: String) -> void:
	var label := build_name.strip_edges()
	if label == "":
		label = "Bay %d" % (builds.size() + 1)
	if builds.size() >= 6:
		builds.pop_front()
	builds.append({
		"name": label,
		"truck_id": truck_id,
		"loadout": loadout().duplicate(true),
	})
	_commit(["Saved %s." % label])


func load_build(index: int) -> void:
	if index < 0 or index >= builds.size():
		return
	var entry: Dictionary = builds[index]
	var id := str(entry.get("truck_id", ""))
	if Catalog.truck(id).is_empty():
		return
	truck_id = id
	loadouts[id] = _clean_loadout(entry.get("loadout", {}), Catalog.starter_loadout(truck()))
	_commit(["Loaded %s." % str(entry.get("name", "build"))])


func _week_key() -> String:
	return str(int(Time.get_unix_time_from_system() / 604800.0))


func _roll_week() -> void:
	var key := _week_key()
	if str(stats.get("week_key", "")) != key:
		stats["week_key"] = key
		stats["week_distance"] = 0


func weekly_view() -> Dictionary:
	_roll_week()
	return {
		"title": Catalog.WEEKLY["title"],
		"detail": Catalog.WEEKLY["detail"],
		"coins": int(Catalog.WEEKLY["coins"]),
		"goal": int(Catalog.WEEKLY["goal"]),
		"value": mini(int(stats.get("week_distance", 0)), int(Catalog.WEEKLY["goal"])),
		"done": str(stats.get("week_rewarded", "")) == _week_key(),
	}


func challenge_view() -> Dictionary:
	var spec := Catalog.challenge_for(today())
	var done := str(stats.get("challenge_day", "")) == today()
	return {
		"title": spec.get("title", ""),
		"detail": spec.get("detail", ""),
		"coins": int(spec.get("coins", 0)),
		"done": done,
	}


func impacts_for(id: String) -> Array:
	var raw = damage.get(id, [])
	return raw if raw is Array else []


func record_impact(point: Vector3, dir: Vector3, speed: float) -> void:
	var list: Array = impacts_for(truck_id).duplicate()
	if list.size() >= 14:
		list.pop_front()
	list.append({
		"p": [point.x, point.y, point.z],
		"d": [dir.x, dir.y, dir.z],
		"s": speed,
	})
	damage[truck_id] = list
	if autosave:
		save_save()


func damage_severity(id := "") -> float:
	var which := id if id != "" else truck_id
	var sum := 0.0
	for item in impacts_for(which):
		if item is Dictionary:
			sum += float(item.get("s", 0.0))
	return clampf(sum / 36.0, 0.0, 1.0)


func repair_quote() -> int:
	var severity := damage_severity()
	if severity <= 0.001:
		return 0
	if severity < 0.18:
		return 0
	return int(round(140.0 + severity * 760.0))


func repair_truck() -> String:
	if damage_severity() <= 0.001:
		return "The panels are already straight."
	var cost := repair_quote()
	if cost > coins:
		return "Not enough coins to repair the panels."
	coins -= cost
	damage[truck_id] = []
	var note := "The panels are straight again."
	if cost > 0:
		note = "Repair was %s coins. The panels are straight again." % Catalog.commas(cost)
	_commit([note])
	return ""


func toggle_sound() -> void:
	sound = not sound
	_commit([])


func toggle_grime() -> void:
	show_grime = not show_grime
	_commit([])


func to_dict() -> Dictionary:
	return {
		"version": 3,
		"coins": coins,
		"cores": cores,
		"owned": owned.duplicate(),
		"truck_id": truck_id,
		"loadouts": loadouts.duplicate(true),
		"stats": stats.duplicate(true),
		"quest_rewarded": quest_rewarded.duplicate(),
		"seen_intro": seen_intro,
		"tutorial_done": tutorial_done,
		"seen_tips": seen_tips.duplicate(),
		"sound": sound,
		"vol_master": vol_master,
		"vol_music": vol_music,
		"vol_sfx": vol_sfx,
		"vol_ui": vol_ui,
		"ui_scale": ui_scale,
		"builds": builds.duplicate(true),
		"damage": damage.duplicate(true),
		"window_mode": window_mode,
		"resolution": resolution,
		"show_grime": show_grime,
	}


func save_save() -> void:
	var file := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if file == null:
		push_error("Could not write %s" % SAVE_PATH)
		return
	file.store_string(JSON.stringify(to_dict(), "\t"))


func load_save() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var text := FileAccess.get_file_as_string(SAVE_PATH)
	var parsed = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	_apply_dict(parsed)


func _apply_default() -> void:
	coins = 750
	cores = 0
	owned = []
	for item in Catalog.PARTS:
		if Catalog.is_free(item):
			owned.append(str(item["id"]))
	truck_id = "ridgehaul-summit"
	loadouts = {}
	for spec in Catalog.TRUCKS:
		loadouts[str(spec["id"])] = Catalog.starter_loadout(spec)
	stats = {
		"runs": 0,
		"finishes": 0,
		"clean_finishes": 0,
		"best_distance": 0,
		"best_coins": 0,
		"gulch_finishes": 0,
		"week_key": "",
		"week_distance": 0,
		"week_rewarded": "",
		"parts_bought": 0,
		"dailies_claimed": 0,
		"streak": 0,
		"last_daily": "",
		"purchased_product_ids": [],
		"receipts": [],
	}
	quest_rewarded = []
	seen_intro = false
	tutorial_done = false
	seen_tips = []
	sound = true
	show_grime = false
	vol_master = 1.0
	vol_music = 0.7
	vol_sfx = 1.0
	vol_ui = 1.0
	ui_scale = 1.0
	builds = []
	damage = {}
	window_mode = "windowed"
	resolution = "1600x900"


func _apply_dict(data: Dictionary) -> void:
	_apply_default()
	var keep: Array[String] = owned.duplicate()
	if data.get("owned") is Array:
		for id in data["owned"]:
			var text := str(id)
			if (not Catalog.part(text).is_empty() or not LiveryCatalog.item(text).is_empty()) and not keep.has(text):
				keep.append(text)
	owned = keep
	var wanted := str(data.get("truck_id", truck_id))
	truck_id = wanted if not Catalog.truck(wanted).is_empty() else truck_id
	if data.get("loadouts") is Dictionary:
		for spec in Catalog.TRUCKS:
			var candidate = data["loadouts"].get(spec["id"], {})
			loadouts[str(spec["id"])] = _clean_loadout(candidate, Catalog.starter_loadout(spec))
	coins = _count(data.get("coins"), coins)
	cores = _count(data.get("cores"), cores)
	if data.get("stats") is Dictionary:
		stats = _clean_stats(data["stats"])
	quest_rewarded = []
	if data.get("quest_rewarded") is Array:
		for id in data["quest_rewarded"]:
			var text := str(id)
			for quest in Catalog.QUESTS:
				if quest["id"] == text and not quest_rewarded.has(text):
					quest_rewarded.append(text)
	seen_intro = data.get("seen_intro") == true
	if data.has("tutorial_done"):
		tutorial_done = data.get("tutorial_done") == true
	elif seen_intro:
		# A save from before the guided tutorial already left the bay. Don't replay it.
		tutorial_done = true
	if data.get("seen_tips") is Array:
		for tip_id in data["seen_tips"]:
			var tip := str(tip_id)
			if tip != "" and not seen_tips.has(tip):
				seen_tips.append(tip)
	# Version 1 saves stored sound off by default before the Godot build had any
	# audio, so that value was never a player's choice. Turn it on for them once.
	if int(data.get("version", 1)) >= 2:
		sound = data.get("sound") != false
	else:
		sound = true
	vol_master = _unit(data.get("vol_master"), 1.0)
	vol_music = _unit(data.get("vol_music"), 0.7)
	vol_sfx = _unit(data.get("vol_sfx"), 1.0)
	vol_ui = _unit(data.get("vol_ui"), 1.0)
	ui_scale = clampf(_unit(data.get("ui_scale"), 1.0), 0.8, 1.4)
	var mode := str(data.get("window_mode", "windowed"))
	if mode in ["windowed", "fullscreen", "borderless"]:
		window_mode = mode
	var res := str(data.get("resolution", "1600x900"))
	if res.split("x").size() == 2:
		resolution = res
	show_grime = data.get("show_grime") == true
	builds = []
	if data.get("builds") is Array:
		for entry in data["builds"]:
			if not (entry is Dictionary):
				continue
			var id := str(entry.get("truck_id", ""))
			if Catalog.truck(id).is_empty():
				continue
			builds.append({
				"name": str(entry.get("name", "Bay")),
				"truck_id": id,
				"loadout": _clean_loadout(entry.get("loadout", {}), Catalog.starter_loadout(Catalog.truck(id))),
			})
		if builds.size() > 6:
			builds = builds.slice(builds.size() - 6)
	damage = {}
	if data.get("damage") is Dictionary:
		for id in data["damage"].keys():
			if Catalog.truck(str(id)).is_empty():
				continue
			var list: Array = []
			var raw = data["damage"][id]
			if raw is Array:
				for item in raw:
					if item is Dictionary and item.get("p") is Array and item.get("d") is Array:
						list.append(item)
			if list.size() > 14:
				list = list.slice(list.size() - 14)
			damage[str(id)] = list


func _clean_loadout(candidate, fallback: Dictionary) -> Dictionary:
	var source: Dictionary = candidate if candidate is Dictionary else {}
	var next := fallback.duplicate()
	if not Catalog.paint(str(source.get("paint", ""))).is_empty():
		next["paint"] = str(source["paint"])
	if not Catalog.finish(str(source.get("finish", ""))).is_empty():
		next["finish"] = str(source["finish"])
	if not Catalog.rim_finish(str(source.get("rimfinish", ""))).is_empty():
		next["rimfinish"] = str(source["rimfinish"])
	for slot in ["wheel", "tire", "lift", "bumper", "light", "exhaust", "spoiler", "wrap", "engine", "decal"]:
		next[slot] = _owned_slot(source.get(slot), slot, str(fallback[slot]))
	next["livery"] = LiveryCatalog.sanitize(source.get("livery", {}), owned)
	return next


func _owned_slot(id, slot: String, fallback: String) -> String:
	var text := str(id)
	var item := Catalog.part(text)
	if item.is_empty() or str(item["slot"]) != slot or not owned.has(text):
		return fallback
	return text


func _clean_stats(raw: Dictionary) -> Dictionary:
	var next := stats.duplicate(true)
	for key in ["runs", "finishes", "clean_finishes", "best_distance", "best_coins", "gulch_finishes", "parts_bought", "dailies_claimed", "streak"]:
		next[key] = _count(raw.get(key), 0)
	var last := str(raw.get("last_daily", ""))
	next["last_daily"] = last if last.length() == 10 else ""
	var purchased: Array = []
	if raw.get("purchased_product_ids") is Array:
		for id in raw["purchased_product_ids"]:
			if not Catalog.product(str(id)).is_empty():
				purchased.append(str(id))
	next["purchased_product_ids"] = purchased
	var receipts: Array = []
	if raw.get("receipts") is Array:
		for receipt in raw["receipts"]:
			if not (receipt is Dictionary):
				continue
			if str(receipt.get("id", "")) == "" or Catalog.product(str(receipt.get("product_id", ""))).is_empty():
				continue
			receipts.append({
				"id": str(receipt["id"]),
				"product_id": str(receipt["product_id"]),
				"at": str(receipt.get("at", "")),
				"mode": "test",
			})
	if receipts.size() > 40:
		receipts = receipts.slice(receipts.size() - 40)
	next["receipts"] = receipts
	return next


func _unit(value, fallback: float) -> float:
	if typeof(value) != TYPE_INT and typeof(value) != TYPE_FLOAT:
		return fallback
	return clampf(float(value), 0.0, 2.0)


func _note_challenge(need: String) -> void:
	if str(stats.get("challenge_day", "")) == today():
		return
	var spec := Catalog.challenge_for(today())
	if str(spec.get("need", "")) != need:
		return
	stats["challenge_day"] = today()
	var bonus := int(spec.get("coins", 0))
	coins += bonus
	if not mute_toasts:
		toast_emitted.emit("%s: +%s coins." % [str(spec.get("title", "Challenge")), Catalog.commas(bonus)])


func _take_new(id: String) -> String:
	if id == "" or owned.has(id):
		return ""
	var part := Catalog.part(id)
	if not part.is_empty():
		owned.append(id)
		return str(part["name"])
	var livery := LiveryCatalog.item(id)
	if not livery.is_empty():
		owned.append(id)
		return str(livery["name"])
	return ""


func _count(value, fallback: int) -> int:
	if typeof(value) != TYPE_INT and typeof(value) != TYPE_FLOAT:
		return fallback
	return clampi(int(value), 0, 1000000)


func _grant_ready() -> Array[String]:
	var notes: Array[String] = []
	for quest in Catalog.QUESTS:
		var id := str(quest["id"])
		if quest_rewarded.has(id):
			continue
		if metric(str(quest["metric"])) < int(quest["goal"]):
			continue
		quest_rewarded.append(id)
		var bonus := int(quest.get("coins", 0))
		if bonus > 0:
			coins += bonus
			notes.append("%s: +%s coins." % [quest["title"], Catalog.commas(bonus)])
		var part_id := str(quest.get("part", ""))
		if part_id == "":
			continue
		var granted := _take_new(part_id)
		if granted != "":
			notes.append("%s unlocked. It's in the garage." % granted)
		else:
			var extra := int(quest.get("duplicate_coins", 0))
			coins += extra
			notes.append("%s: you already had that part. +%s coins." % [quest["title"], Catalog.commas(extra)])
	return notes


func _commit(notes: Array) -> void:
	if autosave:
		save_save()
	changed.emit()
	if mute_toasts:
		return
	for note in notes:
		var text := str(note)
		if text != "":
			toast_emitted.emit(text)


func _fail(message: String) -> void:
	if not mute_toasts:
		toast_emitted.emit(message)
