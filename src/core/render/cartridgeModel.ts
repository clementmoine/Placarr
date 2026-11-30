import {
  AmbientLight,
  Box3,
  CanvasTexture,
  DirectionalLight,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { cartridgeCameraProjection } from "./physicalPerspective";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { CartridgeFaceFit } from "@/core/enrich/media/resolveBoxFaces";
import {
  detectCartridgeLabelCrop,
  type LabelCrop,
} from "@/core/render/cartridgeLabelCrop";

/** Cadre de l'étiquette lu dans la photo ; `null` si l'image est illisible. */
function readLabelCrop(image: HTMLImageElement): LabelCrop | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return null;
  // Une image réduite suffit à situer l'étiquette.
  const scale = Math.min(1, 256 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return detectCartridgeLabelCrop(pixels);
  } catch {
    // Image d'une autre origine sans CORS : pixels illisibles.
    return null;
  }
}

function traceLabel(
  path: Pick<
    CanvasRenderingContext2D,
    "moveTo" | "lineTo" | "quadraticCurveTo" | "closePath"
  >,
) {
  path.moveTo(0.034, 0);
  path.lineTo(0.966, 0);
  path.quadraticCurveTo(1, 0, 1, 0.034);
  path.lineTo(1, 0.966);
  path.quadraticCurveTo(1, 1, 0.966, 1);
  path.lineTo(0.075, 1);
  path.lineTo(0, 0.93);
  path.lineTo(0, 0.034);
  path.quadraticCurveTo(0, 0, 0.034, 0);
  path.closePath();
}

export async function createCartridgeModel(
  canvas: HTMLCanvasElement,
  platform: "ds" | "3ds",
  signal: AbortSignal,
) {
  const url = `/models/cartridges/${platform}.glb`;
  // Le chargeur de three fait la requête (asset statique local) : pas de
  // fetch() nu dans le cœur (sharedClientGuard).
  const { scene: model } = await new GLTFLoader().loadAsync(url);
  signal.throwIfAborted();
  const textures = new Set<Texture>();
  const materials = new Set<Material>();
  const geometry = new Set<Mesh["geometry"]>();
  let insert: Mesh | undefined;
  let shell: Mesh | undefined;
  const frontMaterials: MeshBasicMaterial[] = [];
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometry.add(object.geometry);
    for (const material of [object.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
      if (platform === "ds" && material.name === "presetNdsiCartridgeFront4") {
        // This mesh fills the opening below the DS header.
        insert = object;
      }
      const isFront =
        platform === "ds"
          ? material.name === "Material" || material.name === "Material.001"
          : material.name === "Cartridge_Backuplambert2";
      if (isFront) frontMaterials.push(material);
      if (platform === "ds" && material.name === "Material") shell = object;
    }
  });
  let renderer: WebGLRenderer | undefined;
  const dispose = () => {
    geometry.forEach((item) => item.dispose());
    materials.forEach((item) => item.dispose());
    textures.forEach((item) => {
      item.dispose();
      if (
        typeof ImageBitmap !== "undefined" &&
        item.image instanceof ImageBitmap
      )
        item.image.close();
    });
    renderer?.dispose();
  };
  try {
    signal.throwIfAborted();
    const sourceMap = frontMaterials[0]?.map;
    if (!sourceMap) throw new Error("Missing cartridge label material");
    const original = sourceMap.image;
    if (!(
      original instanceof HTMLImageElement ||
      (typeof ImageBitmap !== "undefined" && original instanceof ImageBitmap)
    )) {
      throw new Error("Unsupported cartridge atlas");
    }
    const atlas = document.createElement("canvas");
    // Keep the shell pixels while giving a high-resolution scan room in the atlas.
    const scale = Math.max(1, 1024 / original.width);
    atlas.width = Math.round(original.width * scale);
    atlas.height = Math.round(original.height * scale);
    const ctx = atlas.getContext("2d");
    if (!ctx) throw new Error("Cannot prepare cartridge label");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(original, 0, 0, atlas.width, atlas.height);

    // Follow the physical sticker boundary in each model's base-color atlas.
    // The bottom-left corner is clipped diagonally on both cartridge types.
    const [left, top, width, height] =
      platform === "ds"
        ? [0.126, 0.076, 0.744, 0.784]
        : [0.549, 0.043, 0.393, 0.42];
    const rect = [
      left * atlas.width,
      top * atlas.height,
      width * atlas.width,
      height * atlas.height,
    ] as const;
    ctx.translate(rect[0], rect[1]);
    ctx.scale(rect[2], rect[3]);
    ctx.beginPath();
    traceLabel(ctx);
    ctx.clip();
    ctx.fillStyle = platform === "ds" ? "#29292b" : "#dbdad6";
    ctx.fillRect(0, 0, 1, 1);
    const map = new CanvasTexture(atlas);
    map.colorSpace = SRGBColorSpace;
    map.flipY = false;
    textures.add(map);
    for (const material of frontMaterials) material.map = map;

    if (insert && shell) {
      // The donor GLB splits the header and illustration across different depths.
      // Make one sticker on the shell's front plane, using its planar atlas mapping.
      model.updateMatrixWorld(true);
      const shellPositions = shell.geometry.getAttribute("position");
      const shellUvs = shell.geometry.getAttribute("uv");
      const p0 = new Vector3().fromBufferAttribute(shellPositions, 0);
      let ux = 0,
        vz = 0;
      for (let i = 1; i < shellPositions.count && (!ux || !vz); i++) {
        const dx = shellPositions.getX(i) - p0.x;
        const dz = shellPositions.getZ(i) - p0.z;
        if (!ux && Math.abs(dx) > 0.5)
          ux = (shellUvs.getX(i) - shellUvs.getX(0)) / dx;
        if (!vz && Math.abs(dz) > 0.5)
          vz = (shellUvs.getY(i) - shellUvs.getY(0)) / dz;
      }
      const outline = new Shape();
      traceLabel(outline);
      const sticker = new ShapeGeometry(outline);
      geometry.add(sticker);
      const positions = sticker.getAttribute("position");
      const uvs = sticker.getAttribute("uv");
      // Vertex zero of the DS shell is on its flat front rim. Work entirely in
      // shell coordinates so the donor insert's independent scale cannot recess the print.
      for (let i = 0; i < positions.count; i++) {
        const u = left + positions.getX(i) * width;
        const v = top + positions.getY(i) * height;
        positions.setXYZ(
          i,
          p0.x + (u - shellUvs.getX(0)) / ux,
          p0.y,
          p0.z + (v - shellUvs.getY(0)) / vz,
        );
        uvs.setXY(i, u, v);
      }
      sticker.computeVertexNormals();
      insert.visible = false;
      const stickerMaterial = frontMaterials[0].clone();
      stickerMaterial.polygonOffset = true;
      stickerMaterial.polygonOffsetFactor = -1;
      stickerMaterial.polygonOffsetUnits = -1;
      materials.add(stickerMaterial);
      shell.add(new Mesh(sticker, stickerMaterial));
    }

    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    const gl = renderer;
    map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const scene = new Scene();
    const pivot = new Group();
    model.rotation.x += Math.PI / 2;
    const bounds = new Box3().setFromObject(model, true);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    model.position.sub(center);
    pivot.add(model);
    scene.add(pivot, new AmbientLight(0xffffff, 2));
    const light = new DirectionalLight(0xffffff, 2.4);
    light.position.set(-3, 5, 6);
    scene.add(light);
    const camera = new PerspectiveCamera();
    let viewWidth = 0,
      viewHeight = 0;
    pivot.scale.setScalar(2 / Math.max(size.x, size.y));
    let previous = "";
    return {
      dispose,
      texture(image: HTMLImageElement, fit: CartridgeFaceFit = "photo") {
        // Draw the entire decoded candidate into the clipped label. A responsive
        // image's naturalWidth is density-corrected and can differ from its pixels.
        // A label print already is the sticker and fills it edge to edge. A
        // photo of the whole cartridge is cropped to the label read from its
        // pixels (sources frame the shell differently), else to a typical box.
        const crop =
          fit === "label"
            ? { left: 0, top: 0, width: 1, height: 1 }
            : (readLabelCrop(image) ?? {
                left: 0.09,
                top: 0.045,
                width: 0.82,
                height: 0.84,
              });
        ctx.drawImage(
          image,
          -crop.left / crop.width,
          -crop.top / crop.height,
          1 / crop.width,
          1 / crop.height,
        );
        map.needsUpdate = true;
        previous = "";
        return true;
      },
      draw(yaw: number, pitch: number) {
        const width = canvas.clientWidth,
          height = canvas.clientHeight;
        if (!width || !height) return;
        const ratio = Math.min(window.devicePixelRatio, 2);
        const state = [
          width,
          height,
          ratio,
          yaw.toFixed(2),
          pitch.toFixed(2),
        ].join("/");
        if (state === previous) return;
        previous = state;
        if (
          canvas.width !== Math.floor(width * ratio) ||
          canvas.height !== Math.floor(height * ratio)
        ) {
          gl.setDrawingBufferSize(width, height, ratio);
        }
        if (width !== viewWidth || height !== viewHeight) {
          viewWidth = width;
          viewHeight = height;
          const halfHeight =
            (1.18 * Math.max(size.y, (size.x * height) / width)) /
            Math.max(size.x, size.y);
          const { distance, verticalFov } = cartridgeCameraProjection(
            height,
            halfHeight,
            size.x * pivot.scale.x,
          );
          camera.aspect = width / height;
          camera.fov = verticalFov;
          camera.position.z = distance;
          camera.near = Math.max(0.01, distance - 3);
          camera.far = distance + 3;
          camera.updateProjectionMatrix();
        }
        pivot.rotation.set((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0);
        gl.render(scene, camera);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
