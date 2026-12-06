class_name LotMotion
extends RefCounted

## Remote trucks render 180 ms behind live data. Hermite keeps the path smooth
## when the send rate drops, then a short coast covers a late packet.

const DELAY := 0.18
const EXTRAPOLATE := 0.2


static func sample(stamps: Array, now: float) -> Dictionary:
	if stamps.is_empty():
		return {}
	var when := now - DELAY
	var prev: Dictionary = stamps[0]
	if when <= float(prev.get("t", 0.0)):
		return _from(prev, 0.0)
	var nxt: Dictionary = prev
	for entry in stamps:
		if not (entry is Dictionary):
			continue
		nxt = entry
		if float(entry.get("t", 0.0)) >= when:
			break
		prev = entry
	var t0 := float(prev.get("t", 0.0))
	var t1 := float(nxt.get("t", t0))
	if t1 > t0 and when <= t1:
		return _hermite(prev, nxt, clampf((when - t0) / (t1 - t0), 0.0, 1.0))
	var last: Dictionary = stamps[stamps.size() - 1]
	var coast := clampf(when - float(last.get("t", when)), 0.0, EXTRAPOLATE)
	return _from(last, coast)


static func _hermite(a: Dictionary, b: Dictionary, u: float) -> Dictionary:
	var dt := maxf(float(b.get("t", 0.0)) - float(a.get("t", 0.0)), 0.001)
	var p0 := Vector2(float(a.get("x", 0.0)), float(a.get("z", 0.0)))
	var p1 := Vector2(float(b.get("x", 0.0)), float(b.get("z", 0.0)))
	var v0 := _vel(a) * dt
	var v1 := _vel(b) * dt
	var u2 := u * u
	var u3 := u2 * u
	var h00 := 2.0 * u3 - 3.0 * u2 + 1.0
	var h10 := u3 - 2.0 * u2 + u
	var h01 := -2.0 * u3 + 3.0 * u2
	var h11 := u3 - u2
	var pos := h00 * p0 + h10 * v0 + h01 * p1 + h11 * v1
	return {
		"x": pos.x,
		"z": pos.y,
		"yaw": lerp_angle(float(a.get("yaw", 0.0)), float(b.get("yaw", 0.0)), u),
		"spd": lerpf(float(a.get("spd", 0.0)), float(b.get("spd", 0.0)), u),
	}


static func _vel(stamp: Dictionary) -> Vector2:
	var yaw := float(stamp.get("yaw", 0.0))
	var spd := float(stamp.get("spd", 0.0))
	return Vector2(sin(yaw), cos(yaw)) * spd


static func _from(stamp: Dictionary, coast: float) -> Dictionary:
	var yaw := float(stamp.get("yaw", 0.0))
	var spd := float(stamp.get("spd", 0.0))
	return {
		"x": float(stamp.get("x", 0.0)) + sin(yaw) * spd * coast,
		"z": float(stamp.get("z", 0.0)) + cos(yaw) * spd * coast,
		"yaw": yaw,
		"spd": spd,
	}
