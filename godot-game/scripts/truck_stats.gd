class_name TruckStats
extends RefCounted

## Per-truck physical numbers, then the same numbers after the equipped parts.
## The garage suspension, the dyno, and the stats bars all read this.


static func evaluate(spec: Dictionary, loadout: Dictionary) -> Dictionary:
	var mass := float(spec.get("mass", 2100.0))
	var power := float(spec.get("power", 300.0))
	var grip := float(spec.get("grip", 0.9))
	var offroad := float(spec.get("offroad", 40.0))
	var handling := float(spec.get("handling", 50.0))
	var travel := float(spec.get("travel", 0.11))
	var stiffness := float(spec.get("stiffness", 120.0))
	var damping := float(spec.get("damping", 14.0))
	var com := float(spec.get("com", 0.62))
	var ride := float(spec.get("clearance", 0.26))
	match str(loadout.get("tire", "ti-hwy")):
		"ti-at":
			grip *= 1.06
			offroad += 8.0
			mass += 12.0
		"ti-mud":
			grip *= 1.1
			offroad += 18.0
			handling -= 8.0
			mass += 28.0
			travel += 0.02
		"ti-paddle":
			grip *= 1.02
			offroad += 24.0
			handling -= 12.0
			mass += 22.0
			travel += 0.025
	var lift := float(Catalog.part(str(loadout.get("lift", "lf-0"))).get("look", {}).get("amount", 0.0))
	ride += lift
	travel += lift * 0.55
	com += lift * 0.6
	handling -= lift * 90.0
	offroad += lift * 80.0
	stiffness *= maxf(0.42, 1.0 - lift * 0.95)
	damping *= maxf(0.55, 1.0 - lift * 0.4)
	match str(loadout.get("engine", "en-stock")):
		"en-tune":
			power *= 1.16
			mass += 10.0
		"en-cam":
			power *= 1.34
			mass += 18.0
			handling += 3.0
		"en-crate":
			power *= 1.58
			mass += 45.0
			handling -= 2.0
	match str(loadout.get("bumper", "")):
		"bp-winch":
			mass += 55.0
			offroad += 8.0
			handling -= 3.0
		"bp-pre":
			mass += 40.0
			offroad += 6.0
			handling -= 2.0
		"bp-tube":
			mass += 22.0
			offroad += 3.0
	match str(loadout.get("wheel", "")):
		"wh-bead":
			offroad += 4.0
		"wh-aero", "wh-blade":
			handling += 3.0
			mass = maxf(1200.0, mass - 8.0)
	if str(loadout.get("exhaust", "")) == "ex-stack":
		mass += 18.0
	handling = clampf(handling, 4.0, 99.0)
	offroad = clampf(offroad, 2.0, 99.0)
	grip = clampf(grip, 0.55, 1.45)
	return {
		"mass": mass,
		"power": power,
		"grip": grip,
		"offroad": offroad,
		"handling": handling,
		"travel": travel,
		"stiffness": stiffness,
		"damping": damping,
		"com": com,
		"ride": ride,
		"power_bar": clampf((power - 140.0) / 520.0, 0.05, 1.0),
		"weight_bar": clampf((mass - 1400.0) / 3200.0, 0.05, 1.0),
		"handling_bar": handling / 100.0,
		"offroad_bar": offroad / 100.0,
		"grip_bar": clampf((grip - 0.55) / 0.85, 0.05, 1.0),
	}
