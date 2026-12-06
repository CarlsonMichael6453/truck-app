class_name LotMotion
extends RefCounted

## Remote trucks render 100 ms behind the latest pose, then coast for a short beat.

const DELAY := 0.1
const EXTRAPOLATE := 0.18


static func sample(stamps: Array, now: float) -> Dictionary:
	if stamps.is_empty():
		return {}
	var when := now - DELAY
	var prev: Dictionary = stamps[0]
	if when <= float(prev.get("t", 0.0)):
		return _pose(prev, 0.0)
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
		var u := clampf((when - t0) / (t1 - t0), 0.0, 1.0)
		return {
			"x": lerpf(float(prev.get("x", 0.0)), float(nxt.get("x", 0.0)), u),
			"z": lerpf(float(prev.get("z", 0.0)), float(nxt.get("z", 0.0)), u),
			"yaw": lerp_angle(float(prev.get("yaw", 0.0)), float(nxt.get("yaw", 0.0)), u),
			"spd": lerpf(float(prev.get("spd", 0.0)), float(nxt.get("spd", 0.0)), u),
		}
	var last: Dictionary = stamps[stamps.size() - 1]
	var coast := clampf(when - float(last.get("t", when)), 0.0, EXTRAPOLATE)
	return _pose(last, coast)


static func _pose(stamp: Dictionary, coast: float) -> Dictionary:
	var yaw := float(stamp.get("yaw", 0.0))
	var spd := float(stamp.get("spd", 0.0))
	return {
		"x": float(stamp.get("x", 0.0)) + sin(yaw) * spd * coast,
		"z": float(stamp.get("z", 0.0)) + cos(yaw) * spd * coast,
		"yaw": yaw,
		"spd": spd,
	}
