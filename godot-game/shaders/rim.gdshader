shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx, cull_back;

// Machined aluminium. Rough enough that the spokes do not mirror the paint as a flat colour.
uniform vec4 rim_color : source_color = vec4(0.72, 0.74, 0.76, 1.0);

void fragment() {
	ALBEDO = rim_color.rgb;
	METALLIC = 0.92;
	ROUGHNESS = 0.28;
	SPECULAR = 0.5;
}
