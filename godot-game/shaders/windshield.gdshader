shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

// Fixed exposure for the cab glass. The showroom demo's clearcoat glass turned
// white wherever the pane faced the key light. This shader ignores lights and
// keeps the tint under a hard cap so the windshield cannot blow out.
uniform vec4 tint : source_color = vec4(0.07, 0.13, 0.16, 1.0);
uniform float alpha : hint_range(0.05, 0.95) = 0.82;
uniform float fresnel_power : hint_range(0.5, 6.0) = 2.1;
uniform float edge : hint_range(0.0, 1.0) = 0.92;
uniform float cap : hint_range(0.05, 0.85) = 0.55;
uniform float crack : hint_range(0.0, 1.0) = 0.0;
uniform vec2 crack_at = vec2(0.42, 0.48);
uniform float banner_on = 0.0;
uniform sampler2D banner_tex : source_color, filter_linear, repeat_disable;
uniform vec3 bounds_min = vec3(-1.2, 0.0, -3.0);
uniform vec3 bounds_max = vec3(1.2, 2.0, 3.0);
uniform mat4 mesh_to_body = mat4(1.0);

void fragment() {
	float facing = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	float fresnel = pow(1.0 - facing, fresnel_power);
	vec3 body = tint.rgb;
	vec3 sheen = vec3(0.62, 0.68, 0.72);
	vec3 color = mix(body, sheen, fresnel * edge);
	color = min(color, vec3(cap));
	vec2 uv = UV;
	if (uv.x + uv.y < 0.001) {
		uv = FRAGCOORD.xy / vec2(1280.0, 720.0);
	}
	vec2 delta = uv - crack_at;
	float ang = atan(delta.y, delta.x);
	float rays = abs(fract(ang * 1.15) - 0.5);
	float fine = abs(fract(ang * 3.4 + 0.2) - 0.5);
	float spoke = max(smoothstep(0.07, 0.0, rays), smoothstep(0.045, 0.0, fine) * 0.7);
	float reach = smoothstep(0.85, 0.05, length(delta));
	float line = spoke * reach * crack;
	color = mix(color, vec3(0.02, 0.025, 0.03), line);
	float banner = 0.0;
	if (banner_on > 0.5) {
		vec3 world_pos = (INV_VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;
		vec3 mesh_pos = (inverse(MODEL_MATRIX) * vec4(world_pos, 1.0)).xyz;
		vec3 body_pos = (mesh_to_body * vec4(mesh_pos, 1.0)).xyz;
		vec3 span = max(bounds_max - bounds_min, vec3(0.001));
		vec3 uvw = clamp((body_pos - bounds_min) / span, vec3(0.0), vec3(1.0));
		float across = smoothstep(0.16, 0.26, uvw.x) * (1.0 - smoothstep(0.74, 0.84, uvw.x));
		float band_y = smoothstep(0.58, 0.66, uvw.y) * (1.0 - smoothstep(0.80, 0.90, uvw.y));
		float forward = smoothstep(0.52, 0.64, uvw.z);
		banner = across * band_y * forward;
		vec2 buv = vec2(clamp((uvw.x - 0.16) / 0.68, 0.0, 1.0), clamp((uvw.y - 0.58) / 0.32, 0.0, 1.0));
		vec4 mark = texture(banner_tex, vec2(buv.x, 1.0 - buv.y));
		color = mix(color, mark.rgb, mark.a * banner);
		banner *= mark.a;
	}
	ALBEDO = color;
	METALLIC = 0.0;
	ROUGHNESS = mix(0.08, 0.03, fresnel);
	SPECULAR = 0.5;
	// Clear enough that the seats read through the pane. The edge stays reflective.
	ALPHA = clamp(mix(0.34, 0.62, fresnel) + line * 0.2 + banner * 0.42, 0.22, 0.78);
}
