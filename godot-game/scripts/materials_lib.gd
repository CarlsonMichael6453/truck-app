class_name MaterialsLib
extends RefCounted

## PBR slots shared with the web garage: clearcoat paint, chrome, rubber, tinted glass.
## Glass is a fixed-exposure shader. Clearcoat on a transparent StandardMaterial3D
## is what blew the windshield out in the earlier showroom.

const GLASS_SHADER := preload("res://shaders/windshield.gdshader")
const PAINT_SHADER := preload("res://shaders/paint.gdshader")
const RIM_SHADER := preload("res://shaders/rim.gdshader")


static func paint(color: Color, finish_id: String) -> ShaderMaterial:
	var finish: Dictionary = Catalog.finish(finish_id)
	if finish.is_empty():
		finish = Catalog.FINISHES[0]
	var mat := _paint_shader(color, float(finish["metal"]), float(finish["rough"]), float(finish["coat"]), float(finish["coat_rough"]), float(finish.get("iridescence", 0.0)))
	mat.resource_name = "Paint"
	return mat


static func chrome() -> ShaderMaterial:
	# Broad enough to pick up the studio sky without a pure-white mirror.
	var mat := _paint_shader(Color.html("#c5ced6"), 1.0, 0.22, 0.15, 0.28, 0.0)
	mat.resource_name = "Chrome"
	return mat


static func rim(_color: Color, _metal: float, _rough: float) -> ShaderMaterial:
	# Cool grey, not metallic. A metal wheel was mirroring the body paint into the spokes.
	var mat := ShaderMaterial.new()
	mat.shader = RIM_SHADER
	mat.resource_name = "Rim"
	mat.set_shader_parameter("rim_color", Color(0.62, 0.65, 0.70, 1.0))
	return mat


static func rim_detail(color: Color, metal: float, rough: float) -> StandardMaterial3D:
	return _pbr(color, metal, rough, 0.0, 0.5)


static func rubber() -> ShaderMaterial:
	var mat := _paint_shader(Color.html("#1a1c1e"), 0.0, 0.85, 0.0, 0.7, 0.0)
	mat.resource_name = "Rubber"
	return mat


static func wood() -> StandardMaterial3D:
	return _pbr(Color(0.50, 0.33, 0.18), 0.02, 0.62, 0.04, 0.4)


static func plastic() -> ShaderMaterial:
	var mat := _paint_shader(Color.html("#2a2c30"), 0.08, 0.72, 0.04, 0.4, 0.0)
	mat.resource_name = "Plastic"
	return mat


static func liner() -> ShaderMaterial:
	var mat := _paint_shader(Color.html("#2c2e28"), 0.02, 0.88, 0.0, 0.5, 0.0)
	mat.resource_name = "Plastic"
	return mat


static func glass() -> ShaderMaterial:
	var mat := ShaderMaterial.new()
	mat.shader = GLASS_SHADER
	mat.resource_name = "Glass"
	mat.render_priority = 2
	return mat


static func interior() -> StandardMaterial3D:
	return _pbr(Color.html("#1a120e"), 0.04, 0.78, 0.0, 0.5)


static func plate() -> StandardMaterial3D:
	return _pbr(Color.html("#d8c99e"), 0.0, 0.45, 0.15, 0.3)


static func rotor() -> StandardMaterial3D:
	return _pbr(Color.html("#8d9298"), 0.85, 0.42, 0.1, 0.3)


static func caliper() -> StandardMaterial3D:
	return _pbr(Color.html("#3e4248"), 0.35, 0.5, 0.08, 0.4)


static func lamp() -> StandardMaterial3D:
	var mat := _pbr(Color.html("#fff8ee"), 0.0, 0.28, 0.2, 0.15)
	mat.emission_enabled = true
	mat.emission = Color.html("#ffe6bf")
	mat.emission_energy_multiplier = 1.6
	return mat


static func tail() -> StandardMaterial3D:
	var mat := _pbr(Color.html("#ff4a4a"), 0.0, 0.36, 0.15, 0.2)
	mat.emission_enabled = true
	mat.emission = Color.html("#ff2424")
	mat.emission_energy_multiplier = 1.35
	return mat


static func concrete(tex: Texture2D, rough: float, metal: float, tint: Color) -> StandardMaterial3D:
	var mat := _pbr(tint, metal, rough, 0.0, 0.5)
	if tex:
		mat.albedo_texture = tex
		mat.uv1_scale = Vector3(6, 6, 1)
		mat.uv1_triplanar = true
		mat.uv1_triplanar_sharpness = 1.1
	return mat


static func emissive(color: Color, energy: float) -> StandardMaterial3D:
	var mat := _pbr(color, 0.0, 0.4, 0.0, 0.5)
	mat.emission_enabled = true
	mat.emission = color
	mat.emission_energy_multiplier = energy
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return mat


static func compatibility_renderer() -> bool:
	return RenderingServer.get_current_rendering_method() == "gl_compatibility"


static func _paint_shader(color: Color, metal: float, rough: float, coat: float, coat_rough: float, pearl: float) -> ShaderMaterial:
	var mat := ShaderMaterial.new()
	mat.shader = PAINT_SHADER
	var compat := compatibility_renderer()
	var peak := maxf(color.r, maxf(color.g, color.b))
	if peak > 0.82:
		color = color * (0.82 / peak)
	mat.set_shader_parameter("paint_color", Color(color.r, color.g, color.b, 1.0))
	mat.set_shader_parameter("metallic", metal)
	# Compatibility has no separate clearcoat lobe. The shader fakes the coat
	# with a fresnel roughness dip, and a slightly tighter base roughness keeps
	# gloss from going flat on the web build.
	# Native uses the authored roughness and a real clearcoat lobe (next_pass).
	# Compatibility has no clearcoat, so the shader fresnel is the whole gloss.
	mat.set_shader_parameter("roughness", clampf(rough, 0.04, 0.96))
	mat.set_shader_parameter("coat", coat if not compat else coat * 0.55)
	mat.set_shader_parameter("coat_rough", clampf(coat_rough, 0.03, 0.96))
	mat.set_shader_parameter("pearl", pearl)
	mat.set_shader_parameter("ao_strength", 0.35 if compat else 0.4)
	mat.set_shader_parameter("grime", 1.0 if Game.show_grime else 0.0)
	if coat > 0.02:
		# Real clearcoat lobe. Compatibility ignores it; the shader still carries the gloss there.
		var coat_mat := StandardMaterial3D.new()
		coat_mat.resource_name = "Clearcoat"
		coat_mat.clearcoat_enabled = true
		coat_mat.clearcoat = clampf(coat, 0.0, 1.0)
		coat_mat.clearcoat_roughness = clampf(coat_rough, 0.03, 0.45)
		coat_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		coat_mat.albedo_color = Color(1, 1, 1, 0)
		mat.next_pass = coat_mat
	return mat


static func _pbr(color: Color, metal: float, rough: float, coat: float, coat_rough: float) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, 1.0)
	mat.metallic = metal
	mat.roughness = rough
	mat.specular_mode = BaseMaterial3D.SPECULAR_SCHLICK_GGX
	if coat > 0.02 and not compatibility_renderer():
		mat.clearcoat_enabled = true
		mat.clearcoat = coat
		mat.clearcoat_roughness = coat_rough
	elif coat > 0.02:
		# Compatibility has no clearcoat lobe. A tighter roughness and a short
		# rim keep gloss, metallic, and satin from going flat on the web build.
		mat.roughness = clampf(rough * (1.0 - 0.28 * coat), 0.05, 0.95)
		mat.metallic_specular = clampf(0.5 + coat * (0.35 if metal >= 0.5 else 0.16), 0.0, 1.0)
		mat.rim_enabled = true
		mat.rim = clampf(0.08 + coat * 0.22, 0.0, 0.32)
		mat.rim_tint = 0.22
	return mat
