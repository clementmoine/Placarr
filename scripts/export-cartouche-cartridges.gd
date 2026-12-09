## Run against the upstream Godot project:
## godot --headless --path <cartouche>/app --script <placarr>/scripts/export-cartouche-cartridges.gd -- <output-dir>
extends SceneTree

const VARIANTS = {
	"famicom": {
		"Label": [Color(0.86, 0.69, 0.20), 0.45],
		"Shell": [Color(0.86, 0.69, 0.20), 0.4],
		"Opening": [Color(0.04, 0.04, 0.04), 0.9],
	},
	"snes-us": {
		"Label": [Color(0.55, 0.54, 0.575), 0.5],
		"Shell": [Color(0.55, 0.54, 0.575), 0.62],
		"Metal": [Color(0.85, 0.72, 0.45), 0.35],
		"Dark": [Color(0.16, 0.165, 0.17), 0.9],
		"Board": [Color(0.2, 0.42, 0.24), 0.45],
	},
}

func _initialize() -> void:
	var args = OS.get_cmdline_user_args()
	if args.size() != 1:
		push_error("Pass the output directory after --")
		quit(1)
		return
	var output = args[0]
	for variant in VARIANTS:
		var upstream = variant.replace("-", "_") + "_cart"
		var model = Node3D.new()
		model.name = upstream
		model.scale = Vector3.ONE * 0.1
		for part in VARIANTS[variant]:
			var source = load("res://carousel/media/%s/%s_%s.res" % [upstream, upstream, part.to_lower()]) as ArrayMesh
			if not source:
				model.free()
				quit(1)
				return
			var arrays = source.surface_get_arrays(0)
			# The original shader uses its own albedo. In glTF the baked black
			# vertex colors would multiply both the albedo and the label.
			arrays[Mesh.ARRAY_COLOR] = null
			var mesh = ArrayMesh.new()
			mesh.add_surface_from_arrays(source.surface_get_primitive_type(0), arrays)
			var mat = StandardMaterial3D.new()
			mat.resource_name = part
			mat.albedo_color = VARIANTS[variant][part][0]
			mat.roughness = VARIANTS[variant][part][1]
			mat.metallic = 1.0 if part == "Metal" else 0.0
			mesh.surface_set_material(0, mat)
			var instance = MeshInstance3D.new()
			instance.name = part + "Mesh"
			instance.mesh = mesh
			model.add_child(instance)
		var doc = GLTFDocument.new()
		var state = GLTFState.new()
		var status = doc.append_from_scene(model, state)
		if status == OK:
			status = doc.write_to_filesystem(state, output.path_join(variant + ".glb"))
		model.free()
		if status != OK:
			quit(1)
			return
	quit()
