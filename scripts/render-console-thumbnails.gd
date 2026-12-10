## Vue fixe de chaque console (miniature d'étagère et repli sans WebGL),
## rendue depuis son GLB sous l'angle de la vue 3D au repos.
##
## godot --path <dossier-vide-avec-project.godot> --script <placarr>/scripts/render-console-thumbnails.gd -- <dossier-png> <fichier.glb>...
## puis `node scripts/console-thumbnails-webp.mjs <dossier-png>` pour les WebP.
## Il faut une fenêtre (pas --headless) : le rendu passe par le GPU.
extends SceneTree

## Même pose que `CONSOLE_REST_PITCH` / `HERO_REST_YAW` côté app (degrés).
const YAW := 14.0
const PITCH := 22.0
const SIZE := 512

var files: PackedStringArray
var out: String
var index := 0
var frames := 0
var loaded := false
var holder: Node3D
var cam: Camera3D

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	out = args[0]
	files = args.slice(1)
	root.transparent_bg = true
	root.size = Vector2i(SIZE, SIZE)
	var world := Node3D.new()
	root.add_child(world)
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_CLEAR_COLOR
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color.WHITE
	env.environment.ambient_light_energy = 0.7
	world.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-45, -25, 0)
	key.light_energy = 1.3
	world.add_child(key)
	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(-20, 150, 0)
	fill.light_energy = 0.4
	world.add_child(fill)
	cam = Camera3D.new()
	cam.fov = 30.0
	world.add_child(cam)
	holder = Node3D.new()
	world.add_child(holder)

func _load() -> void:
	for child in holder.get_children():
		child.free()
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(files[index], state) != OK:
		push_error("Unreadable: " + files[index])
		return
	var scene := doc.generate_scene(state)
	holder.add_child(scene)
	var box := AABB()
	var first := true
	for node in scene.find_children("*", "MeshInstance3D", true, false):
		var mesh := node as MeshInstance3D
		var bounds := mesh.global_transform * mesh.get_aabb()
		box = bounds if first else box.merge(bounds)
		first = false
	var radius := box.size.length() * 0.5
	var direction := Basis.from_euler(Vector3(deg_to_rad(-PITCH), deg_to_rad(YAW), 0)) * Vector3.BACK
	var distance := radius / sin(deg_to_rad(cam.fov * 0.5)) * 1.02
	cam.position = box.get_center() + direction * distance
	cam.look_at(box.get_center())
	cam.near = distance * 0.05
	cam.far = distance * 4.0

func _process(_delta: float) -> bool:
	if not loaded:
		_load()
		loaded = true
		frames = 0
		return false
	frames += 1
	if frames < 4:
		return false
	var image := root.get_texture().get_image()
	image.save_png(out.path_join(files[index].get_file().get_basename() + ".png"))
	print(files[index].get_file())
	index += 1
	if index >= files.size():
		return true
	loaded = false
	return false
