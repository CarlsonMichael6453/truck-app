shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx, cull_back;

// Body paint, chrome, and liner. Vertex color is authored as
// R = baked cavity AO, G = scratch, B = 0. A mesh with no authored color
// stays at white and is left alone, so wheels without that channel stay clean.
uniform vec4 paint_color : source_color = vec4(0.62, 0.32, 0.14, 1.0);
uniform float metallic : hint_range(0.0, 1.0) = 0.12;
uniform float roughness : hint_range(0.02, 1.0) = 0.22;
uniform float coat : hint_range(0.0, 1.0) = 0.8;
uniform float coat_rough : hint_range(0.02, 1.0) = 0.08;
uniform float pearl : hint_range(0.0, 1.0) = 0.0;
uniform float ao_strength : hint_range(0.0, 1.0) = 0.85;

void fragment() {
	float authored = 1.0 - smoothstep(0.2, 0.85, COLOR.b);
	float ao = mix(1.0, COLOR.r, authored * ao_strength);
	float scratch = COLOR.g * authored;
	vec3 base = paint_color.rgb * ao;
	base = mix(base, base * vec3(0.72, 0.7, 0.66) + vec3(0.08, 0.07, 0.06), scratch);
	float ndv = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	float fresnel = pow(1.0 - ndv, 4.0);
	float pearl_tint = pearl * fresnel;
	base += vec3(0.08, 0.1, 0.12) * pearl_tint;
	ALBEDO = base;
	METALLIC = metallic * (1.0 - scratch * 0.45);
	float coat_mix = fresnel * coat;
	ROUGHNESS = mix(mix(roughness, coat_rough, coat_mix), min(roughness + 0.55, 0.96), scratch);
	SPECULAR = mix(0.5, 1.0, coat);
	EMISSION = vec3(0.05, 0.055, 0.06) * fresnel * coat * (1.0 - scratch);
}

void light() {
	// Wrap the diffuse lobe so the beltline and rocker still read in a
	// studio that only has a few lights. Mobile and Compatibility both run this.
	float ndl = dot(NORMAL, LIGHT);
	float wrap = clamp(ndl * 0.62 + 0.38, 0.0, 1.0);
	float metal = METALLIC;
	DIFFUSE_LIGHT += ALBEDO * LIGHT_COLOR * ATTENUATION * wrap * (1.0 - metal * 0.82);
	vec3 half_vec = normalize(LIGHT + VIEW);
	float spec_pow = mix(10.0, 72.0, clamp(1.0 - ROUGHNESS, 0.0, 1.0));
	float spec = pow(clamp(dot(NORMAL, half_vec), 0.0, 1.0), spec_pow);
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 4.0);
	SPECULAR_LIGHT += LIGHT_COLOR * ATTENUATION * spec * (0.25 + fres * 0.75) * (0.35 + metal);
}
