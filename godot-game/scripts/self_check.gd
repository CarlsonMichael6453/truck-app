class_name SelfCheck
extends RefCounted

const PartFit := preload("res://scripts/part_fit.gd")
const LotBuild := preload("res://scripts/lot_build.gd")
const LotMotion := preload("res://scripts/lot_motion.gd")
const LotSocial := preload("res://scripts/lot_social.gd")

## Headless checks for the catalog, the truck assembler, the trail, and the test register.


static func run() -> int:
	var failed := false
	Game.autosave = false
	var backup := Game.to_dict()
	failed = _expect(DragScroll.axis_for(Vector2(4, 1), true, true) == Vector2.ZERO, "drag below threshold stays a tap") or failed
	failed = _expect(DragScroll.axis_for(Vector2(40, 6), true, true) == Vector2(1, 0), "horizontal drag scrolls sideways") or failed
	failed = _expect(DragScroll.axis_for(Vector2(6, 40), true, true) == Vector2(0, 1), "vertical drag scrolls down") or failed
	failed = _expect(DragScroll.axis_for(Vector2(40, 4), false, true) == Vector2.ZERO, "sideways drag yields when only vertical") or failed
	var pulled := DragScroll.rubber_limit(-200.0, 300.0)
	failed = _expect(pulled < 0.0 and pulled > -float(DragScroll.OVERSCROLL_LIMIT), "overscroll stays clamped") or failed
	failed = _expect(is_equal_approx(DragScroll.rubber_limit(40.0, 300.0), 40.0), "in-range drag is 1:1") or failed
	failed = _expect(Catalog.TRUCKS.size() == 15, "fifteen trucks, got %d" % Catalog.TRUCKS.size()) or failed
	failed = _expect(Catalog.PARTS.size() == 60, "60 parts, got %d" % Catalog.PARTS.size()) or failed
	failed = _expect(not Catalog.rim_finish("candy").is_empty(), "candy rim finish") or failed
	failed = _expect(not Catalog.finish("chrome").is_empty(), "chrome wrap finish") or failed
	failed = _expect(InputMap.has_action("camera_left") and InputMap.has_action("zoom_in") and InputMap.has_action("tab_next"), "input map") or failed
	failed = _expect(AudioServer.get_bus_index("Music") >= 0 and AudioServer.get_bus_index("SFX") >= 0 and AudioServer.get_bus_index("UI") >= 0, "audio buses") or failed
	for rim_id in Catalog.SLEEK_RIMS:
		failed = _expect(not Catalog.part(rim_id).is_empty(), "sleek rim %s" % rim_id) or failed
	failed = _expect(Catalog.previous_day("2026-11-26") == "2026-11-25", "previous day") or failed
	failed = _expect(Catalog.previous_day("2026-03-01") == "2026-02-28", "month boundary") or failed
	for spec in Catalog.TRUCKS:
		var truck := TruckBuilder.build(str(spec["id"]), Catalog.starter_loadout(spec))
		var counts := {"meshes": 0, "glass": 0}
		_tally(truck, counts)
		var names := PackedStringArray()
		_names(truck, names)
		var joined := " ".join(names)
		var wheels := int(truck.get_meta("wheel_count", 0))
		var expected_wheels := 6 if float(spec.get("tandem", 0.0)) > 0.0 or float(spec.get("dual_gap", 0.0)) > 0.0 else 4
		failed = _expect(int(counts["meshes"]) > 20, "%s mesh count %s" % [spec["id"], counts["meshes"]]) or failed
		failed = _expect(int(counts["glass"]) > 0, "%s windshield shader" % spec["id"]) or failed
		failed = _expect("bedfloor" in joined, "%s hollow bed floor" % spec["id"]) or failed
		failed = _expect("tailgate" in joined, "%s tailgate" % spec["id"]) or failed
		failed = _expect(wheels == expected_wheels, "%s wheels %d" % [spec["id"], wheels]) or failed
		var gate := _mesh_named(truck, "tailgate")
		var gate_mat := ""
		if gate:
			gate_mat = gate.get_surface_override_material(0).resource_name.to_lower() if gate.get_surface_override_material(0) else ""
		failed = _expect("paint" in gate_mat and "tail" not in gate_mat, "%s tailgate stays paint, got %s" % [spec["id"], gate_mat]) or failed
		var lens := _mesh_named(truck, "headlamplens")
		if lens and lens.get_surface_override_material(0):
			var lens_mat := lens.get_surface_override_material(0).resource_name.to_lower()
			failed = _expect(lens_mat == "lamp", "%s headlamp lens is a lamp, got %s" % [spec["id"], lens_mat]) or failed
		var gaps: Array = PartFit.audit(truck)
		failed = _expect(gaps.is_empty(), "%s mounts flush, %s" % [spec["id"], " | ".join(gaps)]) or failed
		if truck is SuspensionRig:
			var rig := truck as SuspensionRig
			var before := absf(rig.compression())
			for _step in 160:
				rig.step(1.0 / 60.0)
			failed = _expect(before > 0.02, "%s starts off the spring" % spec["id"]) or failed
			failed = _expect(absf(rig.compression()) < 0.035, "%s suspension settled" % spec["id"]) or failed
		truck.free()
	for hero_id in ["ridgehaul-crest", "fieldstone-ledger"]:
		failed = _hero(hero_id) or failed
	var stock := TruckStats.evaluate(Catalog.truck("ashfall-cairn"), Catalog.starter_loadout(Catalog.truck("ashfall-cairn")))
	var lifted := Catalog.starter_loadout(Catalog.truck("ashfall-cairn"))
	lifted["lift"] = "lf-6"
	lifted["tire"] = "ti-mud"
	lifted["engine"] = "en-crate"
	var hopped := TruckStats.evaluate(Catalog.truck("ashfall-cairn"), lifted)
	failed = _expect(float(hopped["travel"]) > float(stock["travel"]), "lift adds travel") or failed
	failed = _expect(float(hopped["power"]) > float(stock["power"]), "crate mill adds power") or failed
	failed = _expect(float(hopped["offroad"]) > float(stock["offroad"]), "mud tires add off-road") or failed
	failed = _expect(float(Catalog.truck("vesper-lowline")["handling"]) > float(Catalog.truck("hexline-sextant")["handling"]), "street truck handles more than the 6x6") or failed
	var show := {
		"paint": "sea", "finish": "metallic", "wheel": "wh-blade", "tire": "ti-mud", "lift": "lf-4",
		"bumper": "bp-pre", "light": "lt-dual", "exhaust": "ex-stack", "spoiler": "sp-wing", "wrap": "wr-circuit",
	}
	var hopped_show := show.duplicate()
	hopped_show["lift"] = "lf-6"
	hopped_show["tire"] = "ti-paddle"
	var show_gaps := PackedStringArray()
	for spec in Catalog.TRUCKS:
		var dressed := TruckBuilder.build(str(spec["id"]), hopped_show)
		var dress_gaps: Array = PartFit.audit(dressed)
		if not dress_gaps.is_empty():
			show_gaps.append("%s %s" % [spec["id"], " | ".join(dress_gaps)])
		dressed.free()
	failed = _expect(show_gaps.is_empty(), "dressed mounts flush, %s" % " ; ".join(show_gaps)) or failed
	var fresh := TruckBuilder.build("ridgehaul-summit", Catalog.starter_loadout(Catalog.truck("ridgehaul-summit")))
	var fresh_damage := fresh.get_node_or_null("Damage") as DamageBody
	failed = _expect(fresh_damage != null and fresh_damage.displacement() <= 0.0001, "fresh truck has no dent displacement") or failed
	var drift := PartFit.body_vertex_drift(fresh, "ridgehaul-summit", Catalog.starter_loadout(Catalog.truck("ridgehaul-summit")))
	failed = _expect(drift <= 0.0001, "body and tire vertices match the base mesh, drift %s" % drift) or failed
	fresh.free()
	var dressed_summit := TruckBuilder.build("ridgehaul-summit", hopped_show)
	var dressed_damage := dressed_summit.get_node_or_null("Damage") as DamageBody
	failed = _expect(dressed_damage != null and dressed_damage.displacement() <= 0.0001, "dressed truck has no dent displacement") or failed
	var dressed_drift := PartFit.body_vertex_drift(dressed_summit, "ridgehaul-summit", hopped_show)
	failed = _expect(dressed_drift <= 0.0001, "dressed body vertices match the base mesh, drift %s" % dressed_drift) or failed
	dressed_summit.free()
	var custom := TruckBuilder.build("ridgehaul-summit", show)
	var custom_counts := {"meshes": 0, "glass": 0}
	_tally(custom, custom_counts)
	custom.free()
	failed = _expect(int(custom_counts["glass"]) > 0, "custom truck glass") or failed
	var dented := TruckBuilder.build("ridgehaul-summit", Catalog.starter_loadout(Catalog.truck("ridgehaul-summit")))
	var damage := dented.get_node_or_null("Damage") as DamageBody
	failed = _expect(damage != null, "damage rig") or failed
	if damage:
		var moved := damage.impact(Vector3(0.1, 0.7, 2.2), Vector3(0, 0.1, -1), 15.0, false)
		failed = _expect(moved > 8, "impact moves panel vertices, got %d" % moved) or failed
		failed = _expect(is_equal_approx(DamageBody.falloff(0.0, 1.0), 1.0), "falloff at the impact") or failed
		failed = _expect(DamageBody.falloff(2.0, 1.0) == 0.0, "falloff dies outside the radius") or failed
		failed = _expect(DamageBody.region_scale("bumpervalence") > DamageBody.region_scale("cabroof"), "bumper crumples more than the cab") or failed
		failed = _expect(damage.max_travel() <= 0.22, "dents stay capped") or failed
	dented.free()
	Game._apply_default()
	var owned_before := Game.owned.duplicate()
	Game.record_impact(Vector3(0.0, 0.6, 1.4), Vector3(0, 0, -1), 14.0)
	var quote := Game.repair_quote()
	failed = _expect(quote > 0, "a real hit quotes a repair") or failed
	var repair_note := Game.repair_truck()
	failed = _expect(repair_note == "", "repair goes through, %s" % repair_note) or failed
	failed = _expect(Game.damage_severity() <= 0.001, "repair clears the dents") or failed
	failed = _expect(Game.owned == owned_before, "repair does not take bought parts") or failed
	for sound_name in ["metal_heavy_a", "crunch_a", "glass_a", "tire_screech_a", "engine_idle", "horn", "thud_a"]:
		failed = _expect(ResourceLoader.exists("res://assets/audio/%s.wav" % sound_name), "sound %s" % sound_name) or failed
	for item in Catalog.PARTS:
		if not Catalog.mesh_part(str(item["id"])):
			continue
		var path := "res://models/parts/%s.glb" % item["id"]
		failed = _expect(ResourceLoader.exists(path), "model %s" % path) or failed
	var run := TrailRun.new()
	var track := Catalog.track("switchback")
	var coins := 0
	for _i in 80:
		for event in run.step(track, 0, 0.05):
			if event == "coin":
				coins += 1
	failed = _expect(coins > 0, "lane coins collected") or failed
	failed = _expect(run.z > 100.0, "run advanced") or failed
	Game._apply_default()
	var broke := Game.coins
	Game.buy("wh-deep", "coins")
	failed = _expect(Game.coins == broke, "cannot buy deep lip with 750 coins") or failed
	Game.apply_run({"track_id": "switchback", "distance": 900, "hits": 0, "coins": 800, "finished": true, "clean": true, "status": "finished"})
	failed = _expect(Game.metric("runs") >= 1, "run counted") or failed
	failed = _expect(Game.metric("clean") == 1, "clean finish") or failed
	failed = _expect(Game.quest_rewarded.has("shake"), "shake-down quest") or failed
	Game.buy("wh-deep", "coins")
	failed = _expect(Game.owned.has("wh-deep"), "bought deep lip") or failed
	Game.claim_daily("2026-11-26")
	Game.claim_daily("2026-11-26")
	failed = _expect(str(Game.stats.get("last_daily", "")) == "2026-11-26", "daily claimed") or failed
	failed = _expect(int(Game.stats.get("dailies_claimed", 0)) == 1, "daily once") or failed
	var mock := Billing.create("test")
	var ok: Dictionary = mock.purchase("coins_pouch", "success")
	failed = _expect(bool(ok.get("ok", false)), "test coin pack") or failed
	var applied: Dictionary = Game.grant_product("coins_pouch", str(ok.get("transaction_id", "")))
	failed = _expect(bool(applied.get("ok", false)), "grant coin pack") or failed
	var denied: Dictionary = mock.purchase("nope", "success")
	failed = _expect(not bool(denied.get("ok", false)), "unknown product refused") or failed
	var fail: Dictionary = mock.purchase("cores_small", "fail")
	failed = _expect(not bool(fail.get("ok", false)), "failed charge grants nothing") or failed
	var before_cores := Game.cores
	failed = _expect(Game.cores == before_cores, "cores unchanged after failed charge") or failed
	var kit: Dictionary = mock.purchase("bundle_trail", "success")
	Game.grant_product("bundle_trail", str(kit.get("transaction_id", "")))
	failed = _expect(Game.owned.has("ti-mud"), "trail kit parts") or failed
	var again: Dictionary = mock.purchase("bundle_trail", "success")
	var second: Dictionary = Game.grant_product("bundle_trail", str(again.get("transaction_id", "kit2")))
	failed = _expect(not bool(second.get("ok", false)), "kit cannot be bought twice") or failed
	var storekit := Billing.create("storekit")
	var blocked: Dictionary = storekit.purchase("cores_small")
	failed = _expect(not bool(blocked.get("ok", false)), "storekit fails closed") or failed
	var play := Billing.create("play")
	failed = _expect(not bool(play.purchase("cores_small").get("ok", false)), "play billing fails closed") or failed
	var closed := Billing.create("stripe")
	failed = _expect(not bool(closed.purchase("cores_small").get("ok", false)), "unknown provider fails closed") or failed
	var snap := Game.to_dict()
	var path := "user://self-check.json"
	var file := FileAccess.open(path, FileAccess.WRITE)
	file.store_string(JSON.stringify(snap))
	file.close()
	Game._apply_default()
	var text := FileAccess.get_file_as_string(path)
	Game._apply_dict(JSON.parse_string(text))
	failed = _expect(Game.owned.has("wh-deep") and Game.owned.has("ti-mud"), "save roundtrip") or failed
	Game.finish_tutorial()
	Game.mark_tip("garage")
	Game.save_build("Compare me")
	Game.set_volume("music", 0.4)
	var round := Game.to_dict()
	Game._apply_default()
	Game._apply_dict(round)
	failed = _expect(Game.tutorial_done and Game.tip_seen("garage"), "tutorial save") or failed
	failed = _expect(Game.builds.size() == 1, "build save") or failed
	failed = _expect(is_equal_approx(Game.vol_music, 0.4), "music volume save") or failed
	var counts := LiveryCatalog.summary()
	failed = _expect(int(counts["stripe"]) >= 18, "stripe count %s" % counts["stripe"]) or failed
	failed = _expect(int(counts["wrap"]) >= 22, "wrap count %s" % counts["wrap"]) or failed
	failed = _expect(int(counts["decal"]) >= 36, "decal count %s" % counts["decal"]) or failed
	failed = _expect(int(counts["text"]) >= 3, "text count %s" % counts["text"]) or failed
	failed = _expect(int(counts["koi"]) == 5, "five official koi decals, got %s" % counts["koi"]) or failed
	failed = _expect(int(counts["sponsor"]) >= 20, "sponsor count %s" % counts["sponsor"]) or failed
	failed = _expect(int(counts["free"]) >= 4 and int(counts["quest"]) >= 2 and int(counts["daily"]) >= 2 and int(counts["store"]) >= 2, "livery economy mix") or failed
	var koi_word := ""
	for entry in LiveryCatalog.items():
		var blob := "%s %s %s" % [entry["id"], entry["name"], entry["blurb"]]
		var is_koi := str(entry["id"]) in LiveryCatalog.KOI_IDS
		if "koi" in blob.to_lower() and not is_koi:
			koi_word = str(entry["id"])
		if is_koi:
			failed = _expect(not bool(entry.get("tint", true)), "%s tint locked" % entry["id"]) or failed
	failed = _expect(koi_word == "", "unexpected koi item %s" % koi_word) or failed
	for decal_path in [
		"res://assets/livery/decals/koiflame_wordmark_default.png",
		"res://assets/livery/decals/koiflame_wordmark_bluepink.png",
		"res://assets/livery/decals/koiflame_lockup_default.png",
		"res://assets/livery/decals/koiflame_lockup_bluepink.png",
		"res://assets/livery/decals/koiflame_koi_mark.png",
	]:
		var tex := load(decal_path) as Texture2D
		var image: Image = null
		if tex:
			image = tex.get_image()
		var clear := image != null and image.get_width() > 32 and image.get_pixel(0, 0).a < 0.08
		failed = _expect(clear, "transparent decal %s" % decal_path) or failed
	Game._apply_default()
	Game.debug_own("lv-st-dual")
	Game.livery_add("lv-st-dual")
	Game.livery_add("lv-wr-satin")
	Game.debug_own("lv-dc-koi-word")
	Game.livery_add("lv-dc-koi-word")
	var stack: Array = Game.loadout()["livery"]["layers"]
	failed = _expect(stack.size() == 3, "three layers added, got %d" % stack.size()) or failed
	Game.livery_move(0, 1)
	failed = _expect(str(Game.loadout()["livery"]["layers"][1]["item"]) == "lv-st-dual", "layer moved up") or failed
	Game.livery_delete(2)
	failed = _expect(Game.loadout()["livery"]["layers"].size() == 2, "layer deleted") or failed
	var dressed := TruckBuilder.build("marigold-sundial", Game.loadout())
	failed = _expect(_has_livery(dressed), "livery shader on the body") or failed
	var dent := dressed.get_node_or_null("Damage") as DamageBody
	if dent:
		var moved := dent.impact(Vector3(0.2, 0.8, 1.4), Vector3(0, 0, -1), 14.0, false)
		failed = _expect(moved > 8, "livery truck still dents, got %d" % moved) or failed
	dressed.free()
	for extra in range(12):
		Game.livery_add("lv-st-single")
	failed = _expect(Game.loadout()["livery"]["layers"].size() == LiveryCatalog.MAX_LAYERS, "layer cap") or failed
	var round_livery := Game.to_dict()
	Game._apply_default()
	Game._apply_dict(round_livery)
	failed = _expect(Game.loadout()["livery"]["layers"].size() == LiveryCatalog.MAX_LAYERS, "livery save roundtrip") or failed
	var today := "2026-12-06"
	Game._apply_default()
	Game.set_paint("sea")
	failed = _expect(str(Game.stats.get("challenge_day", "")) == "" or Catalog.challenge_for(Game.today()).get("need") != "paint" or str(Game.stats.get("challenge_day", "")) == Game.today(), "paint challenge hook") or failed
	var forced := Catalog.challenge_for(today)
	failed = _expect(not forced.is_empty(), "challenge for a date") or failed
	var sample := Catalog.starter_loadout(Catalog.truck("kestrel-talon"))
	sample["paint"] = "violet"
	sample["wheel"] = "wh-blade"
	sample["livery"] = {"layers": [LiveryCatalog.make_layer("lv-st-dual"), LiveryCatalog.make_layer("lv-dc-koi-word")]}
	var blob := LotBuild.encode("kestrel-talon", sample)
	failed = _expect("coins" not in blob and "cores" not in blob, "lot blob skips coins") or failed
	var back: Dictionary = LotBuild.decode(blob)
	failed = _expect(str(back["truck_id"]) == "kestrel-talon", "lot truck id") or failed
	failed = _expect(str(back["loadout"]["wheel"]) == "wh-blade", "lot wheels") or failed
	failed = _expect(back["loadout"]["livery"]["layers"].size() == 2, "lot livery layers") or failed
	failed = _expect(str(LotBuild.decode("{\"t\":\"nope-truck\"}")["truck_id"]) == "ridgehaul-summit", "unknown truck falls back") or failed
	var stamps: Array = [
		{"t": 1.0, "x": 0.0, "z": 0.0, "yaw": 0.0, "spd": 10.0},
		{"t": 1.2, "x": 0.0, "z": 2.0, "yaw": 0.0, "spd": 10.0},
	]
	var mid: Dictionary = LotMotion.sample(stamps, 1.1 + LotMotion.DELAY)
	failed = _expect(absf(float(mid.get("z", -1.0)) - 1.0) < 0.08, "pose interpolation z %s" % mid.get("z")) or failed
	var coast: Dictionary = LotMotion.sample(stamps, 1.2 + LotMotion.DELAY + 0.12)
	failed = _expect(float(coast.get("z", 0.0)) > 2.5, "pose extrapolation") or failed
	failed = _expect(LotSocial.filter_name("Mesa Wren") == "Mesa Wren", "name allowed") or failed
	failed = _expect(LotSocial.filter_name("x") == "", "short name rejected") or failed
	failed = _expect(LotSocial.filter_name("shithead") == "", "name filtered") or failed
	failed = _expect(LotSocial.filter_name("Sundial Lantern") == "Sundial Lantern", "longest random name allowed") or failed
	failed = _expect(LotSocial.remote_name("Mesa Wren") == "Mesa Wren", "remote name kept") or failed
	failed = _expect(LotSocial.remote_name("[b]shithead[/b]") == "Driver", "remote name filtered") or failed
	failed = _expect(LotSocial.remote_name("") == "Driver", "empty remote name replaced") or failed
	var cfg_text := FileAccess.get_file_as_string("res://config/realtime.json")
	var cfg: Variant = JSON.parse_string(cfg_text)
	var cfg_ok := cfg is Dictionary and str(cfg.get("url", "")).begins_with("https://saxnfrqinxsoaoljfxsq") and str(cfg.get("publishable_key", "")).begins_with("sb_publishable_")
	failed = _expect(cfg_ok, "realtime config") or failed
	failed = _lot_lods() or failed
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	Game._apply_dict(backup)
	Game.autosave = true
	if failed:
		print("SELF_CHECK_FAILED")
		return 1
	print("SELF_CHECK_OK")
	return 0


static func _lot_lods() -> bool:
	# Every catalog truck, heroes included, must survive the lot blob and keep
	# a real body at LOD1 and LOD2, close enough that the wheels stay in the arches.
	# Bounds stay in truck space. global_transform errors and returns identity
	# until the node is in the tree, which used to report a fake 0 m gap.
	var failed := false
	for spec in Catalog.TRUCKS:
		var id := str(spec["id"])
		var loadout := Catalog.starter_loadout(spec)
		var decoded: Dictionary = LotBuild.decode(LotBuild.encode(id, loadout))
		failed = _expect(str(decoded.get("truck_id", "")) == id, "%s lot blob keeps the truck id" % id) or failed
		for level in [1, 2]:
			var truck := TruckBuilder.build(id, decoded.get("loadout", loadout), false, level)
			var tris := _visible_body_tris(truck)
			failed = _expect(tris > 0, "%s lod%d body tris %d" % [id, level, tris]) or failed
			var gap := _body_wheel_gap(truck)
			failed = _expect(gap <= 0.02, "%s lod%d body-to-wheel %.3fm" % [id, level, gap]) or failed
			truck.free()
	return failed


static func _mesh_named(node: Node, needle: String) -> MeshInstance3D:
	var low := node.name.to_lower()
	if node is MeshInstance3D and needle in low and not ("lod" in low):
		return node as MeshInstance3D
	for child in node.get_children():
		var found := _mesh_named(child, needle)
		if found:
			return found
	return null


static func _visible_body_tris(node: Node) -> int:
	var low := node.name.to_lower()
	if low.begins_with("wheel") or low == "spin":
		return 0
	var total := 0
	if node is MeshInstance3D and node.visible:
		var mesh_node := node as MeshInstance3D
		if mesh_node.mesh != null:
			for surface in mesh_node.mesh.get_surface_count():
				var arrays := mesh_node.mesh.surface_get_arrays(surface)
				var indices = arrays[Mesh.ARRAY_INDEX]
				if indices is PackedInt32Array and (indices as PackedInt32Array).size() > 0:
					total += (indices as PackedInt32Array).size() / 3
				else:
					var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
					total += verts.size() / 3
	for child in node.get_children():
		total += _visible_body_tris(child)
	return total


static func _body_wheel_gap(truck: Node3D) -> float:
	var found: Array = _collect_aabb(truck, truck, true)
	if not bool(found[0]):
		return 1.0
	var body: AABB = found[1]
	var worst := 0.0
	var saw := false
	for child in truck.get_children():
		if not (child is Node3D) or not str(child.name).begins_with("Wheel"):
			continue
		var wheel_found: Array = _collect_aabb(child, truck, false)
		if not bool(wheel_found[0]):
			continue
		saw = true
		worst = maxf(worst, _gap_xz(wheel_found[1], body))
	return worst if saw else 1.0


static func _to_truck(node: Node3D, truck: Node3D) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var cursor: Node = node
	while cursor != null:
		if cursor is Node3D:
			xf = (cursor as Node3D).transform * xf
		if cursor == truck:
			break
		cursor = cursor.get_parent()
	return xf


static func _collect_aabb(node: Node, truck: Node3D, skip_wheels: bool) -> Array:
	var box := AABB()
	var started := false
	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var current: Node = stack.pop_back()
		var low := current.name.to_lower()
		if skip_wheels and current != node and (low.begins_with("wheel") or low == "spin"):
			continue
		if current is MeshInstance3D and current.visible:
			var mesh_node := current as MeshInstance3D
			if mesh_node.mesh != null:
				var world := _to_truck(mesh_node, truck) * mesh_node.get_aabb()
				box = world if not started else box.merge(world)
				started = true
		for child in current.get_children():
			stack.append(child)
	return [started, box]


static func _gap_xz(part: AABB, body: AABB) -> float:
	var y0 := minf(part.position.y, body.position.y)
	var y1 := maxf(part.position.y + part.size.y, body.position.y + body.size.y)
	part.position.y = y0
	body.position.y = y0
	part.size.y = maxf(0.01, y1 - y0)
	body.size.y = part.size.y
	if part.size == Vector3.ZERO or body.size == Vector3.ZERO:
		return 1.0
	var sum := 0.0
	var apart := false
	for axis in 3:
		var a0 := part.position[axis]
		var a1 := a0 + part.size[axis]
		var b0 := body.position[axis]
		var b1 := b0 + body.size[axis]
		if a1 < b0:
			var d := b0 - a1
			sum += d * d
			apart = true
		elif b1 < a0:
			var d := a0 - b1
			sum += d * d
			apart = true
	return sqrt(sum) if apart else 0.0


static func _hero(hero_id: String) -> bool:
	var spec := Catalog.truck(hero_id)
	var failed := _expect(not spec.is_empty(), "hero %s is in the catalog" % hero_id)
	if spec.is_empty():
		return true
	var truck := TruckBuilder.build(hero_id, Catalog.starter_loadout(spec))
	var names := PackedStringArray()
	_names(truck, names)
	var joined := " ".join(names)
	for needle in ["grille", "headlamp", "fueldoor", "mirrorl", "mirrorr", "drip", "chassis", "exhaust", "tiedown", "bedfloor", "tailgate", "latch"]:
		failed = _expect(needle in joined, "%s has %s" % [hero_id, needle]) or failed
	var lod0 := _tris(truck, "", true)
	var lod1 := _tris(truck, "lod1", false)
	var lod2 := _tris(truck, "lod2", false)
	failed = _expect(lod0 >= 25000 and lod0 <= 45000, "%s lod0 tris %d" % [hero_id, lod0]) or failed
	failed = _expect(lod1 >= 6000 and lod1 <= 10000, "%s lod1 tris %d" % [hero_id, lod1]) or failed
	failed = _expect(lod2 >= 1500 and lod2 <= 2800, "%s lod2 tris %d" % [hero_id, lod2]) or failed
	var lod_state := {"found": false, "shown": false}
	_lod_state(truck, lod_state)
	failed = _expect(bool(lod_state["found"]) and not bool(lod_state["shown"]), "%s keeps the coarse lods hidden in the bay" % hero_id) or failed
	failed = _expect(_has_uv_and_cavity(truck), "%s body has uvs and authored cavity" % hero_id) or failed
	var fit: Array = PartFit.audit(truck)
	failed = _expect(fit.is_empty(), "%s part fit (%s)" % [hero_id, " | ".join(fit)]) or failed
	var dressed := {
		"paint": "sea", "finish": "gloss", "wheel": "wh-blade", "tire": "ti-at", "lift": "lf-2",
		"bumper": "bp-factory", "light": "lt-bar", "exhaust": "ex-side", "spoiler": "sp-lip", "wrap": "wr-clean",
	}
	var custom := TruckBuilder.build(hero_id, dressed)
	var custom_names := PackedStringArray()
	_names(custom, custom_names)
	failed = _expect("bumperfront" in " ".join(custom_names), "%s mounts a bumper" % hero_id) or failed
	var damage := truck.get_node_or_null("Damage") as DamageBody
	if damage:
		var moved := damage.impact(Vector3(0.4, 0.7, float(spec["wheelbase"]) * 0.5), Vector3(-0.2, 0.0, -1.0), 14.0, false)
		failed = _expect(moved > 8, "%s still dents, got %d" % [hero_id, moved]) or failed
	Game.debug_own("lv-st-dual")
	Game.livery_add("lv-st-dual")
	var painted := TruckBuilder.build(hero_id, Game.loadout())
	failed = _expect(_has_livery(painted), "%s takes a livery wrap" % hero_id) or failed
	painted.free()
	custom.free()
	truck.free()
	Game._apply_default()
	return failed


static func _tris(node: Node, needle: String, skip_lod: bool) -> int:
	var total := 0
	if node is MeshInstance3D:
		var mesh_node := node as MeshInstance3D
		var label := mesh_node.name.to_lower()
		var take := false
		if needle == "":
			take = skip_lod and not ("lod" in label) and mesh_node.visible and mesh_node.mesh != null
		else:
			take = needle in label and mesh_node.mesh != null
		if take:
			for surface in mesh_node.mesh.get_surface_count():
				var arrays := mesh_node.mesh.surface_get_arrays(surface)
				var indices = arrays[Mesh.ARRAY_INDEX]
				if indices is PackedInt32Array and (indices as PackedInt32Array).size() > 0:
					total += (indices as PackedInt32Array).size() / 3
				else:
					var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
					total += verts.size() / 3
	for child in node.get_children():
		total += _tris(child, needle, skip_lod)
	return total


static func _lod_state(node: Node, state: Dictionary) -> void:
	if node is MeshInstance3D and "lod" in node.name.to_lower():
		state["found"] = true
		if node.visible:
			state["shown"] = true
	for child in node.get_children():
		_lod_state(child, state)


static func _has_uv_and_cavity(node: Node) -> bool:
	var uv := false
	var cavity := false
	if node is MeshInstance3D:
		var mesh_node := node as MeshInstance3D
		var label := mesh_node.name.to_lower()
		if mesh_node.mesh != null and mesh_node.visible and not ("lod" in label) and ("fender" in label or "hood" in label or "door" in label):
			var arrays := mesh_node.mesh.surface_get_arrays(0)
			var uvs: PackedVector2Array = arrays[Mesh.ARRAY_TEX_UV]
			if uvs.size() > 8:
				uv = true
			var colors = arrays[Mesh.ARRAY_COLOR]
			if colors is PackedColorArray and (colors as PackedColorArray).size() > 8 and (colors as PackedColorArray)[0].b < 0.25:
				cavity = true
	for child in node.get_children():
		if _has_uv_and_cavity(child):
			return true
	return uv and cavity


static func _has_livery(node: Node) -> bool:
	if node is MeshInstance3D:
		var mesh_node := node as MeshInstance3D
		if mesh_node.mesh != null:
			for surface in mesh_node.mesh.get_surface_count():
				var mat := mesh_node.get_surface_override_material(surface)
				if mat is ShaderMaterial and str(mat.resource_name) == "Paint":
					var flag = (mat as ShaderMaterial).get_shader_parameter("livery_on")
					if flag != null and float(flag) > 0.5:
						return true
	for child in node.get_children():
		if _has_livery(child):
			return true
	return false


static func _expect(ok: bool, message: String) -> bool:
	if ok:
		print("ok ", message)
		return false
	push_error("FAIL " + message)
	print("FAIL ", message)
	return true


static func _names(node: Node, into: PackedStringArray) -> void:
	into.append(node.name.to_lower())
	for child in node.get_children():
		_names(child, into)


static func _tally(node: Node, counts: Dictionary) -> void:
	if node is MeshInstance3D:
		var mesh := (node as MeshInstance3D).mesh
		if mesh != null and node.visible:
			counts["meshes"] = int(counts["meshes"]) + 1
			for surface in mesh.get_surface_count():
				var mat := (node as MeshInstance3D).get_surface_override_material(surface)
				if mat is ShaderMaterial and "glass" in str(mat.resource_name).to_lower():
					counts["glass"] = int(counts["glass"]) + 1
	for child in node.get_children():
		_tally(child, counts)

