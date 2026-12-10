## Exporte en GLB les consoles que Cartouche modélise lui-même (maillages Godot
## et marquages SVG), pour `public/models/consoles/` (voir ATTRIBUTION.md).
##
## Lancer sur le projet Godot amont, après un import :
## godot --headless --path <cartouche>/app --import
## godot --headless --path <cartouche>/app --script <placarr>/scripts/export-cartouche-consoles.gd -- <dossier-cible>
##
## Les matériaux de Cartouche sont des shaders maison, que glTF ne porte pas :
## chacun devient un StandardMaterial3D avec les mêmes valeurs (`solid` :
## couleur, rugosité, métal, vernis, émission ; `label` : le marquage SVG en
## texture de couleur ; `clear_plastic` : fenêtre translucide). L'axe de
## disque (`Spindle`), qui ne sert qu'aux animations de lancement, et les
## couleurs de sommets cuites sont retirés.
extends SceneTree

## Dossier Cartouche → clé de plateforme de l'app (suffixe = variante).
const CONSOLES = {
	"gb": "gb",
	"gba": "gba",
	"gc": "gamecube",
	"n64": "n64",
	"psx": "ps1",
	"ps2_slim": "ps2-slim",
	"wii": "wii",
	"xbox": "xbox",
	"xbox360": "xbox360",
}

func _param(material: ShaderMaterial, name: String, fallback: Variant) -> Variant:
	var value: Variant = material.get_shader_parameter(name)
	return fallback if value == null else value

func _standard(source: Material) -> Material:
	if not source is ShaderMaterial:
		return source
	var shader: ShaderMaterial = source
	var path := shader.shader.resource_path if shader.shader else ""
	var mat := StandardMaterial3D.new()
	mat.resource_name = source.resource_name
	if path.ends_with("label.gdshader"):
		var texture: Texture2D = shader.get_shader_parameter("label_texture")
		if _param(shader, "has_label", false) and texture:
			var image: Image = texture.get_image()
			if image.is_compressed():
				image.decompress()
			mat.albedo_texture = ImageTexture.create_from_image(image)
		else:
			var blank: Color = _param(shader, "blank_color", Color(0.92, 0.92, 0.92))
			mat.albedo_color = blank
		mat.roughness = _param(shader, "roughness", 0.4)
		var varnish: float = _param(shader, "varnish", 0.7)
		if varnish > 0.0:
			mat.clearcoat_enabled = true
			mat.clearcoat = varnish
			mat.clearcoat_roughness = 0.08
	elif path.ends_with("clear_plastic.gdshader"):
		var tint: Color = _param(shader, "tint", Color(0.5, 0.51, 0.54))
		tint.a = _param(shader, "opacity", 0.6)
		mat.albedo_color = tint
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.roughness = _param(shader, "roughness", 0.08)
	else:
		mat.albedo_color = _param(shader, "albedo", Color.WHITE)
		mat.roughness = _param(shader, "roughness", 1.0)
		mat.metallic = _param(shader, "metallic", 0.0)
		var clearcoat: float = _param(shader, "clearcoat", 0.0)
		if clearcoat > 0.0:
			mat.clearcoat_enabled = true
			mat.clearcoat = clearcoat
			mat.clearcoat_roughness = _param(shader, "clearcoat_roughness", 0.5)
		var emission: Color = _param(shader, "emission", Color.BLACK)
		if emission.get_luminance() > 0.0:
			mat.emission_enabled = true
			mat.emission = emission
			mat.emission_energy_multiplier = _param(shader, "emission_energy", 1.0)
	return mat

## Les maillages de Cartouche portent des couleurs de sommets cuites, que ses
## shaders ignorent mais qu'un lecteur glTF multiplie à la couleur (consoles
## presque noires) : retirées, comme dans export-cartouche-cartridges.gd.
func _strip_vertex_colors(instance: MeshInstance3D) -> void:
	var source := instance.mesh as ArrayMesh
	if not source:
		return
	var mesh := ArrayMesh.new()
	for surface in source.get_surface_count():
		var arrays := source.surface_get_arrays(surface)
		arrays[Mesh.ARRAY_COLOR] = null
		mesh.add_surface_from_arrays(source.surface_get_primitive_type(surface), arrays)
		mesh.surface_set_material(surface, source.surface_get_material(surface))
	instance.mesh = mesh

func _convert(node: Node) -> void:
	for child in node.get_children():
		if child.name == "Spindle":
			node.remove_child(child)
			child.free()
			continue
		_convert(child)
	if node is MeshInstance3D:
		var instance: MeshInstance3D = node
		_strip_vertex_colors(instance)
		if instance.material_override:
			instance.material_override = _standard(instance.material_override)
		for surface in instance.get_surface_override_material_count():
			var active := instance.get_active_material(surface)
			if active:
				instance.set_surface_override_material(surface, _standard(active))

func _initialize() -> void:
	var args: PackedStringArray = OS.get_cmdline_user_args()
	if args.size() != 1:
		push_error("Pass the output directory after --")
		quit(1)
		return
	var output: String = args[0]
	for folder: String in CONSOLES:
		var scene: PackedScene = load("res://carousel/consoles/%s/%s.tscn" % [folder, folder]) as PackedScene
		if not scene:
			push_error("Scene not found: " + folder)
			quit(1)
			return
		var console := scene.instantiate()
		console.set_script(null)
		_convert(console)
		# Cartouche modélise en décimètres ; les modèles repris de Sketchfab
		# sont en mètres : un seul étalon pour tout le dossier.
		var model := Node3D.new()
		model.name = CONSOLES[folder]
		model.scale = Vector3.ONE * 0.1
		model.add_child(console)
		var doc := GLTFDocument.new()
		var state := GLTFState.new()
		var status: Error = doc.append_from_scene(model, state)
		if status == OK:
			var key: String = CONSOLES[folder]
			status = doc.write_to_filesystem(state, output.path_join(key + ".glb"))
		model.free()
		if status != OK:
			push_error("Export failed: " + folder)
			quit(1)
			return
		print("%s.glb" % CONSOLES[folder])
	quit()
