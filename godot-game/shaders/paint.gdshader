shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx, cull_back;

// Body paint, chrome, and liner. Vertex color is authored as
// R = baked cavity AO, G = scratch, B = 0. A mesh with no authored color
// stays at white and is left alone, so wheels without that channel stay clean.
// Livery is a second atlas in truck space (triplanar). It is off unless a
// layer stack is bound, and the same path runs on Mobile and Compatibility.
uniform vec4 paint_color : source_color = vec4(0.62, 0.32, 0.14, 1.0);
uniform float metallic : hint_range(0.0, 1.0) = 0.12;
uniform float roughness : hint_range(0.02, 1.0) = 0.22;
uniform float coat : hint_range(0.0, 1.0) = 0.8;
uniform float coat_rough : hint_range(0.02, 1.0) = 0.08;
uniform float pearl : hint_range(0.0, 1.0) = 0.0;
uniform float ao_strength : hint_range(0.0, 1.0) = 0.85;
uniform float livery_on = 0.0;
uniform sampler2D livery_albedo : source_color, filter_linear, repeat_disable;
uniform sampler2D livery_pbr : filter_linear, repeat_disable;
uniform vec3 bounds_min = vec3(-1.2, 0.0, -3.0);
uniform vec3 bounds_max = vec3(1.2, 2.0, 3.0);
uniform mat4 mesh_to_body = mat4(1.0);
uniform vec3 shift_a = vec3(0.15, 0.45, 0.95);
uniform vec3 shift_b = vec3(0.95, 0.25, 0.55);
uniform float shift_on = 0.0;
uniform float grime : hint_range(0.0, 1.0) = 0.0;
uniform sampler2D body_normal : hint_normal, filter_linear;
uniform float body_normal_on = 0.0;

void fragment() {
	float authored = 1.0 - smoothstep(0.2, 0.85, COLOR.b);
	float ao = mix(1.0, COLOR.r, authored * ao_strength);
	float scratch = COLOR.g * authored;
	vec3 base = paint_color.rgb;
	float metal_out = metallic;
	float rough_out = roughness;
	float coat_out = coat;
	float shift_mask = 0.0;
	if (livery_on > 0.5) {
		vec3 world_pos = (INV_VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;
		vec3 mesh_pos = (inverse(MODEL_MATRIX) * vec4(world_pos, 1.0)).xyz;
		vec3 body_pos = (mesh_to_body * vec4(mesh_pos, 1.0)).xyz;
		vec3 world_n = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
		vec3 mesh_n = normalize((inverse(MODEL_MATRIX) * vec4(world_n, 0.0)).xyz);
		vec3 body_n = normalize((mesh_to_body * vec4(mesh_n, 0.0)).xyz);
		vec3 span = max(bounds_max - bounds_min, vec3(0.001));
		vec3 uvw = clamp((body_pos - bounds_min) / span, vec3(0.0), vec3(1.0));
		vec3 weights = pow(abs(body_n), vec3(3.5));
		weights /= max(weights.x + weights.y + weights.z, 0.0001);
		vec2 side_l = clamp(vec2(uvw.z, uvw.y), vec2(0.001), vec2(0.999));
		vec2 side_uv = vec2(side_l.x * 0.25, (1.0 - side_l.y) * 0.5);
		if (body_n.x > 0.0) {
			side_uv.x += 0.25;
		}
		vec2 top_l = clamp(vec2(uvw.x, uvw.z), vec2(0.001), vec2(0.999));
		vec2 top_uv = vec2(0.50 + top_l.x * 0.25, (1.0 - top_l.y) * 0.5);
		vec2 face_l = clamp(vec2(body_n.z > 0.0 ? uvw.x : 1.0 - uvw.x, uvw.y), vec2(0.001), vec2(0.999));
		vec2 face_uv = vec2(0.75 + face_l.x * 0.25, (1.0 - face_l.y) * 0.5);
		if (body_n.z <= 0.0) {
			face_uv = vec2(face_l.x * 0.25, 0.5 + (1.0 - face_l.y) * 0.5);
		}
		vec4 alb = texture(livery_albedo, side_uv) * weights.x;
		alb += texture(livery_albedo, top_uv) * weights.y;
		alb += texture(livery_albedo, face_uv) * weights.z;
		vec4 prm = texture(livery_pbr, side_uv) * weights.x;
		prm += texture(livery_pbr, top_uv) * weights.y;
		prm += texture(livery_pbr, face_uv) * weights.z;
		float cov = clamp(alb.a, 0.0, 1.0);
		vec3 liv = alb.rgb;
		shift_mask = prm.b * cov;
		if (shift_on > 0.5 && shift_mask > 0.04) {
			float facing = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
			float edge = pow(1.0 - facing, 1.35);
			vec3 irid = mix(shift_a, shift_b, smoothstep(0.12, 0.88, edge));
			liv = mix(liv, irid, clamp(shift_mask, 0.0, 1.0));
		}
		base = mix(base, liv, cov);
		metal_out = mix(metallic, prm.r, cov);
		rough_out = mix(roughness, clamp(prm.g, 0.04, 0.96), cov);
		coat_out = mix(coat, mix(coat, 0.12, step(0.55, prm.g)), cov);
	}
	base *= ao;
	float luma = dot(paint_color.rgb, vec3(0.3, 0.59, 0.11));
	if (luma > 0.55) {
		rough_out = max(rough_out, 0.25);
	}
	base = mix(base, base * vec3(0.72, 0.7, 0.66) + vec3(0.08, 0.07, 0.06), scratch);
	// Orange peel. A fine roughness wobble keeps the clearcoat from a single white line.
	float peel = fract(sin(dot(VERTEX.xy, vec2(127.1, 311.7))) * 43758.5);
	float peel_b = fract(sin(dot(VERTEX.zy, vec2(269.5, 183.3))) * 12543.2);
	rough_out = clamp(rough_out + (peel - 0.5) * 0.03 + (peel_b - 0.5) * 0.015, 0.04, 0.96);
	// Road film on the rocker. `grime` is the settings toggle.
	vec3 world_here = (INV_VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float body_y = (inverse(MODEL_MATRIX) * vec4(world_here, 1.0)).y;
	vec3 mesh_n = normalize((inverse(MODEL_MATRIX) * vec4(normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz), 0.0)).xyz);
	float rocker = (1.0 - clamp((body_y - 0.18) / 0.55, 0.0, 1.0)) * (0.4 + peel * 0.6);
	float arch = smoothstep(0.4, 0.85, abs(mesh_n.x)) * (1.0 - clamp((body_y - 0.15) / 0.5, 0.0, 1.0));
	float edge_wear = smoothstep(0.55, 0.95, abs(mesh_n.x) + abs(mesh_n.z) * 0.35) * peel * 0.25;
	float dirt = max(max(rocker, arch * 0.7), edge_wear) * grime;
	base = mix(base, base * vec3(0.42, 0.36, 0.28) + vec3(0.04, 0.03, 0.02), dirt);
	rough_out = mix(rough_out, min(rough_out + 0.28, 0.92), dirt);
	float ndv = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	float fresnel = pow(1.0 - ndv, 4.0);
	base += vec3(0.08, 0.1, 0.12) * pearl * fresnel;
	if (body_normal_on > 0.5) {
		NORMAL_MAP = texture(body_normal, UV2).rgb;
	}
	ALBEDO = base;
	METALLIC = metal_out * (1.0 - scratch * 0.45);
	// Keep the facing panel colored. Only the silhouette edge gets a little sharper.
	// Base coat stays at the authored roughness. The clearcoat lobe (native) is separate.
	// Compatibility has no lobe, so the edge gets a little sharper and that is the whole gloss.
	ROUGHNESS = mix(rough_out, max(rough_out * 0.55, 0.08), fresnel * coat_out * 0.65);
	ROUGHNESS = mix(ROUGHNESS, min(ROUGHNESS + 0.4, 0.96), scratch);
	SPECULAR = mix(0.22, 0.34, coat_out);
	if (luma > 0.55) {
		SPECULAR *= 0.65;
	}
	EMISSION = vec3(0.008, 0.009, 0.01) * fresnel * coat_out * (1.0 - scratch);
	if (shift_on > 0.5) {
		EMISSION += base * shift_mask * fresnel * 0.22;
	}
}
