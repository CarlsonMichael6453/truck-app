class_name SuspensionRig
extends Node3D

## Visible suspension for the bay. The body is sprung mass. Wheels stay on the
## ground and articulate into the arches. Parts change the spring, the squat,
## and how far a lifted truck can cross up.

var stats := {}
var peak_motion := 0.0
var revving := false
var articulate := false
var preview_spin := false

var _body: Node3D
var _body_base_y := 0.0
var _wheels: Array[Node3D] = []
var _spins: Array[Node3D] = []
var _rest_y: Array[float] = []
var _comp: Array[float] = []
var _vel: Array[float] = []
var _roll := 0.0
var _pitch := 0.0
var _roll_v := 0.0
var _pitch_v := 0.0
var _spin_rate := 0.0
var _tail: Node3D
var _tail_rest := 0.0
var _tail_target := 0.0
var _time := 0.0
var _tail_open := false
var _bottom_at := -1.0


func setup(body: Node3D, wheels: Array, spins: Array, stats_in: Dictionary) -> void:
	_body = body
	_body_base_y = body.position.y
	stats = stats_in
	_wheels.clear()
	_spins.clear()
	_rest_y.clear()
	_comp.clear()
	_vel.clear()
	for wheel in wheels:
		var node := wheel as Node3D
		_wheels.append(node)
		_rest_y.append(node.position.y)
		# Start extended so the truck drops onto the turntable.
		_comp.append(-float(stats_in.get("travel", 0.1)) * 0.9)
		_vel.append(0.0)
	for spin in spins:
		_spins.append(spin as Node3D)
	_tail = _find(self, "tailgate")
	if _tail:
		# Closed is identity. A leftover hinge angle was reading as a dropped gate.
		_tail.rotation = Vector3.ZERO
		_tail_rest = 0.0
		_tail_target = 0.0
		_tail_open = false
	set_physics_process(true)


func compression() -> float:
	if _comp.is_empty():
		return 0.0
	var sum := 0.0
	for value in _comp:
		sum += value
	return sum / float(_comp.size())


func nudge(amount := 1.0) -> void:
	for i in _vel.size():
		_vel[i] -= amount * randf_range(0.45, 0.85)
	_pitch_v -= amount * 0.7
	_roll_v += amount * randf_range(-0.25, 0.25)


func set_revving(on: bool) -> void:
	revving = on


func set_articulate(on: bool) -> void:
	articulate = on


func set_preview_spin(on: bool) -> void:
	preview_spin = on


func toggle_tailgate() -> bool:
	_tail_open = not _tail_open
	# Positive X swings the gate down from a bottom hinge in this axis setup.
	_tail_target = deg_to_rad(-68.0) if _tail_open else 0.0
	return _tail_open


func set_tailgate(open: bool) -> void:
	_tail_open = open
	_tail_target = deg_to_rad(-68.0) if open else 0.0


func step(delta: float) -> void:
	_time += delta
	var travel := float(stats.get("travel", 0.1))
	var stiffness := float(stats.get("stiffness", 120.0))
	var damp := float(stats.get("damping", 14.0))
	var inertia := clampf(float(stats.get("mass", 2100.0)) / 2100.0, 0.65, 2.4)
	var count := _comp.size()
	if count == 0:
		return
	var sum := 0.0
	for i in count:
		var target := 0.0
		if articulate and travel > 0.1:
			var side := -1.0 if _wheels[i].position.x < 0.0 else 1.0
			var axle := -1.0 if _wheels[i].position.z < 0.0 else 1.0
			target = sin(_time * 1.7) * travel * 0.62 * side * axle
		var offset := _comp[i] - target
		var accel := (-stiffness * offset - damp * _vel[i]) / inertia
		_vel[i] += accel * delta
		_comp[i] += _vel[i] * delta
		_comp[i] = clampf(_comp[i], -travel, travel * 0.55)
		if _time - _bottom_at > 0.45 and absf(_comp[i]) >= travel * 0.96 and absf(_vel[i]) > 0.45:
			_bottom_at = _time
			var host := get_tree().get_first_node_in_group("sfx") if get_tree() else null
			if host and host.has_method("bottom"):
				host.bottom(absf(_vel[i]))
		sum += _comp[i]
		peak_motion = maxf(peak_motion, absf(_comp[i]))
	var average := sum / float(count)
	var handling := float(stats.get("handling", 50.0))
	var com := float(stats.get("com", 0.6))
	var pitch_target := 0.0
	if revving:
		var power := clampf(float(stats.get("power", 300.0)) / 380.0, 0.35, 1.6)
		pitch_target = clampf(0.04 * power * (com / 0.55), 0.015, 0.1)
		_spin_rate = lerpf(_spin_rate, 16.0 * power, 1.0 - exp(-delta * 2.4))
	elif preview_spin:
		_spin_rate = lerpf(_spin_rate, 5.5, 1.0 - exp(-delta * 2.0))
	else:
		_spin_rate = lerpf(_spin_rate, 0.35, 1.0 - exp(-delta * 1.6))
	var left := 0.0
	var right := 0.0
	var left_n := 0
	var right_n := 0
	for i in count:
		if _wheels[i].position.x < 0.0:
			left += _comp[i]
			left_n += 1
		else:
			right += _comp[i]
			right_n += 1
	var roll_target := 0.0
	if left_n > 0 and right_n > 0:
		roll_target = (left / float(left_n) - right / float(right_n)) * (0.45 + com) * (1.2 - handling / 130.0)
	var spring := 26.0 + handling * 0.18
	_roll_v += (-spring * (_roll - roll_target) - 7.5 * _roll_v) * delta
	_roll += _roll_v * delta
	_pitch_v += (-spring * (_pitch - pitch_target) - 7.5 * _pitch_v) * delta
	_pitch += _pitch_v * delta
	if _body:
		_body.position.y = _body_base_y - average
		_body.rotation.z = _roll
		_body.rotation.x = _pitch
	for i in count:
		_wheels[i].position.y = _rest_y[i] + (_comp[i] - average)
	for spin in _spins:
		var sign := float(spin.get_meta("spin_sign", 1.0))
		spin.rotate_x(_spin_rate * delta * sign)
	if _tail:
		var current := _tail.rotation.x - _tail_rest
		var next := lerpf(current, _tail_target, 1.0 - exp(-delta * 5.0))
		_tail.rotation.x = _tail_rest + next


func _physics_process(delta: float) -> void:
	step(delta)


func _find(node: Node, needle: String) -> Node3D:
	if needle in node.name.to_lower() and node is Node3D and node != self:
		return node as Node3D
	for child in node.get_children():
		var found := _find(child, needle)
		if found:
			return found
	return null
