class_name Sfx
extends Node

## Small synthesized sounds, built once in code so the export needs no audio files.
## Everything respects Game.sound. On the web the browser keeps audio locked
## until the first tap, and Godot resumes it on that tap.

const RATE := 22050
const HORN_GAIN_DB := -4.0
const OVERLAP_GAIN_DB := -6.0

var _players: Array[AudioStreamPlayer] = []
var _next := 0
var _streams := {}
var _engine: AudioStreamPlayer
var _engine_high: AudioStreamPlayer
var _engine_on := false
var _horn: AudioStreamPlayer
var _rev: AudioStreamPlayer
var _overlap := false


var _ambience: AudioStreamPlayer
var _trail_music: AudioStreamPlayer
var _trail_music_on := false
var _ui_names := ["tap", "purchase", "equip", "tick"]


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	add_to_group("sfx")
	_ensure_buses()
	_streams["coin"] = _tone([1318.5, 1760.0], 0.11, 0.32, "square")
	_streams["hit"] = _thud()
	_streams["crash"] = _thud(0.5)
	_streams["boost"] = _sweep(320.0, 1250.0, 0.32, 0.3)
	_streams["mud"] = _sweep(260.0, 90.0, 0.28, 0.32)
	_streams["lane"] = _noise(0.09, 0.12, 2400.0)
	_streams["finish"] = _tone([523.3, 659.3, 784.0, 1046.5], 0.5, 0.3, "triangle")
	_streams["tick"] = _tone([660.0], 0.12, 0.28, "triangle")
	_streams["go"] = _tone([990.0], 0.28, 0.3, "triangle")
	_streams["tap"] = _tone([880.0], 0.045, 0.18, "triangle")
	_streams["purchase"] = _tone([523.3, 659.3, 784.0], 0.28, 0.28, "triangle")
	_streams["equip"] = _tone([420.0, 680.0], 0.09, 0.22, "square")
	_streams["rev"] = _sweep(70.0, 160.0, 0.55, 0.28)
	for i in 6:
		var player := AudioStreamPlayer.new()
		player.bus = _bus("SFX")
		add_child(player)
		_players.append(player)
	# Repeated taps restart these sounds instead of stacking copies.
	_horn = AudioStreamPlayer.new()
	_horn.bus = _bus("SFX")
	_horn.volume_db = HORN_GAIN_DB
	add_child(_horn)
	_rev = AudioStreamPlayer.new()
	_rev.bus = _bus("SFX")
	_rev.stream = _streams["rev"]
	add_child(_rev)
	_engine = AudioStreamPlayer.new()
	var idle := _load_wav("engine_idle", true)
	_engine.stream = idle if idle else _engine_loop()
	_engine.volume_db = -12.0
	_engine.bus = _bus("SFX")
	add_child(_engine)
	var high := _load_wav("engine_high", true)
	if high:
		_engine_high = AudioStreamPlayer.new()
		_engine_high.stream = high
		_engine_high.volume_db = -28.0
		_engine_high.bus = _bus("SFX")
		add_child(_engine_high)
	_ambience = AudioStreamPlayer.new()
	_ambience.stream = _room_loop()
	_ambience.volume_db = -18.0
	_ambience.bus = _bus("Music")
	add_child(_ambience)
	var music := _load_wav("trail_music", true)
	if music:
		_trail_music = AudioStreamPlayer.new()
		_trail_music.stream = music
		_trail_music.volume_db = -9.0
		_trail_music.bus = _bus("Music")
		add_child(_trail_music)
	Game.changed.connect(_on_game)
	if not Game.ui_click.is_connected(_on_click):
		Game.ui_click.connect(_on_click)
	apply_volumes()


func apply_volumes() -> void:
	_set_bus("Master", Game.vol_master, not Game.sound)
	_set_bus("Music", Game.vol_music, false)
	_set_bus("SFX", Game.vol_sfx * db_to_linear(OVERLAP_GAIN_DB if _overlap else 0.0), false)
	_set_bus("UI", Game.vol_ui, false)


func ambience(on: bool) -> void:
	if _ambience == null:
		return
	if not on or not Game.sound:
		if _ambience.playing:
			_ambience.stop()
		return
	if not _ambience.playing:
		_ambience.play()


## The trail loop. It starts with the countdown, holds its place while the run is
## paused, and stops when the run ends. It sits on the Music bus with the room tone.
func trail_music(on: bool, hold: bool = false) -> void:
	if _trail_music == null:
		return
	if not on or not Game.sound:
		if _trail_music_on:
			_trail_music_on = false
			_trail_music.stream_paused = false
			_trail_music.stop()
		return
	if not _trail_music_on:
		_trail_music_on = true
		_trail_music.stream_paused = false
		_trail_music.play()
	if _trail_music.stream_paused != hold:
		_trail_music.stream_paused = hold


static func unlock_web_audio() -> String:
	if not OS.has_feature("web"):
		return "native"
	var bridge = Engine.get_singleton("JavaScriptBridge")
	if bridge == null:
		return "no-bridge"
	var result = bridge.eval("window.truckUnlockAudio ? window.truckUnlockAudio() : 'missing'", true)
	return str(result)


func _on_click(kind: String) -> void:
	play(kind if _streams.has(kind) else "tap")


func impact(kind: String, at: Vector3, speed: float, host: Node) -> void:
	var bank := "metal_light"
	if kind == "crunch" or speed > 13.0:
		bank = "crunch" if speed > 11.0 else "metal_heavy"
	elif kind == "glass":
		bank = "glass"
	elif kind == "scrape":
		bank = "scrape"
	elif speed > 8.0:
		bank = "metal_mid"
	var clip := _variant(bank)
	if clip == null:
		play("crash", clampf(0.7 + speed / 40.0, 0.6, 1.3))
		return
	_play_3d(clip, at, host, randf_range(0.92, 1.08), clampf(-6.0 + speed * 0.15, -8.0, -1.0))


func horn() -> void:
	horn_for("")


func horn_for(truck_id: String) -> void:
	if not Game.sound:
		return
	var pitches := {
		"ridgehaul-summit": 1.0,
		"veldt-meridian": 0.84,
		"northline-harbor": 1.12,
		"kestrel-talon": 1.28,
		"fieldstone-quarry": 0.78,
		"halcyon-broadside": 0.92,
		"pebble-wren": 1.36,
		"ashfall-cairn": 0.74,
		"vesper-lowline": 1.22,
		"haulwright-twinline": 0.68,
		"marigold-sundial": 0.96,
		"keel-deckhand": 0.88,
		"hexline-sextant": 0.62,
	}
	var clip := _load_wav("horn", false)
	_horn.stream = clip if clip else _streams["rev"]
	_horn.pitch_scale = float(pitches.get(truck_id, 1.0))
	_mix_overlap(_engine_on or _rev.playing)
	_horn.play()


# Web samples bypass bus effects. Reserve headroom only while the horn and engine overlap.
func _mix_overlap(active: bool) -> void:
	if _overlap == active:
		return
	_overlap = active
	_set_bus("SFX", Game.vol_sfx * db_to_linear(OVERLAP_GAIN_DB if active else 0.0), false)


func bottom(force: float) -> void:
	var clip := _variant("thud")
	if clip == null:
		play("hit", 0.8)
		return
	play_stream(clip, randf_range(0.9, 1.08))


func play_stream(stream: AudioStream, pitch: float) -> void:
	if not Game.sound or stream == null:
		return
	var player := _players[_next]
	_next = (_next + 1) % _players.size()
	player.bus = _bus("SFX")
	player.stream = stream
	player.pitch_scale = pitch
	player.play()


func _variant(bank: String) -> AudioStream:
	var options: Array[String] = []
	for suffix in ["a", "b", "c"]:
		var path := "res://assets/audio/%s_%s.wav" % [bank, suffix]
		if ResourceLoader.exists(path):
			options.append(path)
	var bare := "res://assets/audio/%s.wav" % bank
	if options.is_empty() and ResourceLoader.exists(bare):
		options.append(bare)
	if options.is_empty():
		return null
	return _load_wav(options[randi() % options.size()].get_file().get_basename(), false)


func _load_wav(name: String, loop: bool) -> AudioStream:
	var path := "res://assets/audio/%s.wav" % name
	if not ResourceLoader.exists(path):
		return null
	var stream := load(path)
	if stream is AudioStreamWAV and loop:
		var copy := (stream as AudioStreamWAV).duplicate() as AudioStreamWAV
		copy.loop_mode = AudioStreamWAV.LOOP_FORWARD
		# A file with no loop markers comes in with the loop ending at zero.
		if copy.loop_end <= 0:
			copy.loop_begin = 0
			copy.loop_end = int(copy.get_length() * copy.mix_rate)
		return copy
	return stream


func _play_3d(stream: AudioStream, at: Vector3, host: Node, pitch: float, volume_db: float) -> void:
	if not Game.sound or stream == null or host == null:
		return
	var player := AudioStreamPlayer3D.new()
	player.bus = _bus("SFX")
	player.stream = stream
	player.pitch_scale = pitch
	player.volume_db = volume_db
	player.max_distance = 28.0
	player.unit_size = 2.4
	host.add_child(player)
	player.global_position = at
	player.finished.connect(player.queue_free)
	player.play()


func play(name: String, pitch: float = 1.0) -> void:
	if not Game.sound:
		return
	if name == "rev":
		_mix_overlap(_horn.playing)
		_rev.pitch_scale = pitch
		_rev.play()
		return
	if not _streams.has(name):
		var clip := _load_wav(name, false)
		if clip:
			play_stream(clip, pitch * randf_range(0.96, 1.05))
		return
	var player := _players[_next]
	_next = (_next + 1) % _players.size()
	player.bus = _bus("UI" if name in _ui_names else "SFX")
	player.stream = _streams[name]
	player.pitch_scale = pitch
	player.play()


## Engine rumble for a run. speed01 is 0 at idle and 1 at full boost.
func engine(on: bool, speed01: float = 0.5) -> void:
	_engine_on = on
	_mix_overlap(_horn.playing and (on or _rev.playing))
	if not on or not Game.sound:
		if _engine.playing:
			_engine.stop()
		if _engine_high and _engine_high.playing:
			_engine_high.stop()
		return
	if not _engine.playing:
		_engine.play()
	_engine.pitch_scale = lerpf(0.82, 1.55, clampf(speed01, 0.0, 1.0))
	_engine.volume_db = lerpf(-14.0, -8.0, clampf(speed01, 0.0, 1.0))
	if _engine_high:
		if not _engine_high.playing:
			_engine_high.play()
		_engine_high.pitch_scale = lerpf(0.7, 1.75, clampf(speed01, 0.0, 1.0))
		_engine_high.volume_db = lerpf(-26.0, -7.0, clampf(speed01, 0.0, 1.0))


func _on_game() -> void:
	apply_volumes()
	if not Game.sound:
		_horn.stop()
		_rev.stop()
		_mix_overlap(false)
		if _engine.playing:
			_engine.stop()
		if _engine_high and _engine_high.playing:
			_engine_high.stop()
		if _ambience and _ambience.playing:
			_ambience.stop()
		trail_music(false)


func _ensure_buses() -> void:
	if AudioServer.get_bus_index("Music") >= 0 and AudioServer.get_bus_index("SFX") >= 0 and AudioServer.get_bus_index("UI") >= 0:
		return
	for bus_name in ["Music", "SFX", "UI"]:
		if AudioServer.get_bus_index(bus_name) >= 0:
			continue
		AudioServer.add_bus()
		var index := AudioServer.bus_count - 1
		AudioServer.set_bus_name(index, bus_name)
		AudioServer.set_bus_send(index, "Master")


func _bus(bus_name: String) -> String:
	return bus_name if AudioServer.get_bus_index(bus_name) >= 0 else "Master"


func _set_bus(bus_name: String, linear: float, mute: bool) -> void:
	var index := AudioServer.get_bus_index(bus_name)
	if index < 0:
		return
	AudioServer.set_bus_mute(index, mute)
	AudioServer.set_bus_volume_db(index, linear_to_db(clampf(linear, 0.001, 1.0)))


func _room_loop() -> AudioStreamWAV:
	var frames := int(RATE * 2.0)
	var samples := PackedFloat32Array()
	samples.resize(frames)
	var rng := RandomNumberGenerator.new()
	rng.seed = 19
	var low := 0.0
	var air := 0.0
	for i in frames:
		low = lerpf(low, rng.randf_range(-1.0, 1.0), 0.02)
		air = lerpf(air, rng.randf_range(-1.0, 1.0), 0.18)
		var t := float(i) / RATE
		var hum := sin(t * 58.0 * TAU) * 0.25 + sin(t * 120.0 * TAU) * 0.08
		samples[i] = (low * 0.55 + air * 0.12 + hum) * 0.22
	return _wav(samples, true)


func _tone(notes: Array, length: float, gain: float, wave: String) -> AudioStreamWAV:
	var frames := int(length * RATE)
	var samples := PackedFloat32Array()
	samples.resize(frames)
	var per := maxi(1, frames / notes.size())
	var phase := 0.0
	for i in frames:
		var freq := float(notes[mini(i / per, notes.size() - 1)])
		phase = fmod(phase + freq / RATE, 1.0)
		var v := 0.0
		if wave == "square":
			v = 0.6 if phase < 0.5 else -0.6
		else:
			v = 4.0 * absf(phase - 0.5) - 1.0
		var local := float(i % per) / float(per)
		var env := minf(1.0, local * 40.0) * pow(1.0 - local, 1.6)
		samples[i] = v * env * gain
	return _wav(samples, false)


func _thud(length: float = 0.24) -> AudioStreamWAV:
	var frames := int(length * RATE)
	var samples := PackedFloat32Array()
	samples.resize(frames)
	var phase := 0.0
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	var low := 0.0
	for i in frames:
		var t := float(i) / RATE
		var freq := lerpf(140.0, 42.0, minf(1.0, t / length))
		phase = fmod(phase + freq / RATE, 1.0)
		low = lerpf(low, rng.randf_range(-1.0, 1.0), 0.18)
		var env := pow(1.0 - float(i) / frames, 2.2)
		samples[i] = (sin(phase * TAU) * 0.75 + low * 0.55) * env * 0.55
	return _wav(samples, false)


func _sweep(from_hz: float, to_hz: float, length: float, gain: float) -> AudioStreamWAV:
	var frames := int(length * RATE)
	var samples := PackedFloat32Array()
	samples.resize(frames)
	var phase := 0.0
	for i in frames:
		var k := float(i) / frames
		var freq := lerpf(from_hz, to_hz, k)
		phase = fmod(phase + freq / RATE, 1.0)
		var v := 2.0 * phase - 1.0
		var env := minf(1.0, k * 30.0) * pow(1.0 - k, 1.2)
		samples[i] = v * env * gain
	return _wav(samples, false)


func _noise(length: float, gain: float, cutoff: float) -> AudioStreamWAV:
	var frames := int(length * RATE)
	var samples := PackedFloat32Array()
	samples.resize(frames)
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var a := clampf(cutoff / RATE * TAU, 0.01, 1.0)
	var y := 0.0
	for i in frames:
		var k := float(i) / frames
		y = lerpf(y, rng.randf_range(-1.0, 1.0), a)
		var env := sin(k * PI)
		samples[i] = y * env * gain * 3.0
	return _wav(samples, false)


func _engine_loop() -> AudioStreamWAV:
	# 0.5 s of a low two-cylinder-ish putter. Whole cycles, so the loop is seamless.
	var base := 44.0
	var frames := int(RATE * 0.5)
	var samples := PackedFloat32Array()
	samples.resize(frames)
	var rng := RandomNumberGenerator.new()
	rng.seed = 3
	var grit := 0.0
	for i in frames:
		var t := float(i) / RATE
		var p := fmod(t * base, 1.0)
		var saw := 2.0 * p - 1.0
		var pulse := 0.5 + 0.5 * sin(t * base * 0.5 * TAU)
		grit = lerpf(grit, rng.randf_range(-1.0, 1.0), 0.08)
		samples[i] = (saw * 0.45 + sin(t * base * 2.0 * TAU) * 0.25 + grit * 0.2) * (0.55 + 0.45 * pulse) * 0.35
	return _wav(samples, true)


func _wav(samples: PackedFloat32Array, loop: bool) -> AudioStreamWAV:
	var data := PackedByteArray()
	data.resize(samples.size() * 2)
	for i in samples.size():
		data.encode_s16(i * 2, int(clampf(samples[i], -1.0, 1.0) * 32767.0))
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = RATE
	wav.stereo = false
	wav.data = data
	if loop:
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_begin = 0
		wav.loop_end = samples.size()
	return wav
