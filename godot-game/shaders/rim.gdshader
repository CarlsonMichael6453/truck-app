shader_type spatial;
render_mode unshaded, cull_back;

// Fixed cool grey. Shaded metal was reflecting the body paint into the spokes.
uniform vec4 rim_color : source_color = vec4(0.62, 0.65, 0.70, 1.0);

void fragment() {
	float light = clamp(dot(NORMAL, normalize(vec3(0.35, 0.85, 0.25))), 0.0, 1.0);
	ALBEDO = rim_color.rgb * (0.42 + 0.58 * light);
}
