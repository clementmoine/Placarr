/**
 * Rendu WebGL d'une console nue (support `console`, ADR-048) : son GLB
 * (`core/render/consoleModels.ts`), centré et cadré dans la toile, tourné
 * selon la pose que donne la couche de mouvements. Aucune image à poser :
 * le modèle est l'objet.
 */
import {
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Inclinaison de la vue (degrés) ajoutée à la pose : une console posée à
 * plat se regarde d'un peu au-dessus, comme sa miniature
 * (`scripts/render-console-thumbnails.gd`, 22° au repos).
 */
export const CONSOLE_VIEW_TILT = 18;

/** Ouverture verticale de la caméra (degrés), celle des miniatures. */
const FOV = 30;

function disposeMaterial(material: Material, textures: Set<Texture>) {
  for (const value of Object.values(material)) {
    if (value instanceof Texture) textures.add(value);
  }
  material.dispose();
}

export async function createConsoleModel(
  canvas: HTMLCanvasElement,
  url: string,
  signal: AbortSignal,
) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  const textures = new Set<Texture>();
  const dispose = () => {
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      for (const material of [object.material].flat())
        disposeMaterial(material, textures);
    });
    textures.forEach((texture) => texture.dispose());
    renderer?.dispose();
  };
  let renderer: WebGLRenderer | undefined;
  try {
    signal.throwIfAborted();
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    const gl = renderer;
    const scene = new Scene();
    const pivot = new Group();
    const bounds = new Box3().setFromObject(model, true);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    model.position.sub(center);
    pivot.add(model);
    // Toutes les consoles à la même taille apparente : la plus grande
    // dimension vaut 2 ; la sphère englobante fixe le recul de la caméra.
    pivot.scale.setScalar(2 / Math.max(size.x, size.y, size.z));
    const radius = (size.length() / 2) * pivot.scale.x;
    scene.add(pivot, new HemisphereLight(0xffffff, 0x4a4a4a, 2.2));
    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(-3, 5, 6);
    const fill = new DirectionalLight(0xffffff, 0.6);
    fill.position.set(4, 2, -3);
    scene.add(key, fill);
    const camera = new PerspectiveCamera(FOV);
    const distance = radius / Math.sin(((FOV / 2) * Math.PI) / 180);
    camera.position.z = distance;
    camera.near = Math.max(0.01, distance - radius * 1.5);
    camera.far = distance + radius * 1.5;
    let previous = "";
    return {
      dispose,
      draw(yaw: number, pitch: number) {
        const width = canvas.clientWidth,
          height = canvas.clientHeight;
        if (!width || !height) return;
        const ratio = Math.min(window.devicePixelRatio, 2);
        const state = [width, height, ratio, yaw.toFixed(2), pitch.toFixed(2)];
        if (state.join("/") === previous) return;
        previous = state.join("/");
        if (
          canvas.width !== Math.floor(width * ratio) ||
          canvas.height !== Math.floor(height * ratio)
        ) {
          gl.setDrawingBufferSize(width, height, ratio);
          camera.aspect = width / height;
          // Une toile en paysage garde la sphère entière dans sa hauteur.
          camera.zoom = Math.min(1, camera.aspect);
          camera.updateProjectionMatrix();
        }
        pivot.rotation.set(
          ((pitch + CONSOLE_VIEW_TILT) * Math.PI) / 180,
          (yaw * Math.PI) / 180,
          0,
        );
        gl.render(scene, camera);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
