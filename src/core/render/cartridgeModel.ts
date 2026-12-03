import {
  AmbientLight,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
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
  cartridgeLabelCrop,
  traceCartridgeLabel,
} from "@/core/render/cartridgeGeometry";
import type {
  CartridgeModelSpec,
  LabelShape,
} from "@/core/render/cartridgeModels";
import {
  labelAtlasTransform,
  labelFrame,
  type LabelMesh,
} from "@/core/render/labelFrame";

/** Matériau à texture de base (standard ou unlit). */
function hasMap(
  material: Material,
): material is Material & { map: Texture | null } {
  return "map" in material;
}

/** Côté de l'atlas créé pour une étiquette sans texture d'origine. */
const BLANK_ATLAS = 1024;

type LabelPath = Pick<
  CanvasRenderingContext2D,
  "moveTo" | "lineTo" | "quadraticCurveTo" | "closePath" | "rect" | "arc"
>;

/** Contour de l'autocollant dans un carré unité, selon sa forme déclarée. */
const LABEL_OUTLINES: Record<LabelShape, (path: LabelPath) => void> = {
  rect: (path) => path.rect(0, 0, 1, 1),
  notched: traceCartridgeLabel,
  round: (path) => path.arc(0.5, 0.5, 0.5, 0, Math.PI * 2),
};

/**
 * Matériau éclairé à la place d'un matériau « unlit » (aplat sans ombre) :
 * même nom, même teinte, même texture.
 */
function shaded(material: Material | Material[]): Material | Material[] {
  if (Array.isArray(material))
    return material.map((item) => shaded(item) as Material);
  if (!(material instanceof MeshBasicMaterial)) return material;
  const lit = new MeshStandardMaterial({
    name: material.name,
    color: material.color,
    map: material.map,
    roughness: 0.55,
    metalness: 0.05,
    transparent: material.transparent,
    opacity: material.opacity,
  });
  material.dispose();
  return lit;
}

/** Géométrie de l'étiquette dans le repère du modèle (tous ses maillages). */
function labelMesh(meshes: Mesh[]): LabelMesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = new Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    if (!uv) continue;
    const base = positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      positions.push(point.x, point.y, point.z);
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) {
      indices.push(base + (index ? index.getX(i) : i));
    }
  }
  return { positions, uvs, indices };
}

export async function createCartridgeModel(
  canvas: HTMLCanvasElement,
  spec: CartridgeModelSpec,
  signal: AbortSignal,
) {
  const url = `/models/cartridges/${spec.file}`;
  // Le chargeur de three fait la requête (asset statique local) : pas de
  // fetch() nu dans le cœur (sharedClientGuard).
  const { scene: model } = await new GLTFLoader().loadAsync(url);
  signal.throwIfAborted();
  const textures = new Set<Texture>();
  const materials = new Set<Material>();
  const geometry = new Set<Mesh["geometry"]>();
  let insert: Mesh | undefined;
  let shell: Mesh | undefined;
  let labelMaterial: (Material & { map: Texture | null }) | undefined;
  const labelMeshes: Mesh[] = [];
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometry.add(object.geometry);
    if (spec.shade) object.material = shaded(object.material);
    for (const material of [object.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
      const tint = spec.tints?.[material.name];
      if (tint && "color" in material && material.color instanceof Color) {
        material.color.set(tint);
      }
      if (spec.hide?.includes(material.name)) object.visible = false;
      if (material.name === spec.flattenInsert?.insert) insert = object;
      if (material.name === spec.flattenInsert?.shell) shell = object;
      const isLabel = spec.labelMaterial
        ? material.name === spec.labelMaterial
        : !labelMaterial && hasMap(material) && Boolean(material.map);
      // Un matériau sans texture reçoit l'atlas de l'étiquette créé plus bas.
      if (isLabel && hasMap(material)) {
        labelMaterial ??= material;
        if (material === labelMaterial) labelMeshes.push(object);
      }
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
    if (!labelMaterial) throw new Error("Missing cartridge label material");
    const sourceMap = labelMaterial.map;
    const original = sourceMap?.image ?? null;
    if (
      original !== null &&
      !(
        original instanceof HTMLImageElement ||
        (typeof ImageBitmap !== "undefined" && original instanceof ImageBitmap)
      )
    ) {
      throw new Error("Unsupported cartridge atlas");
    }
    // Sans texture d'origine, l'atlas est une toile carrée à la teinte de la coque.
    const source = original ?? { width: BLANK_ATLAS, height: BLANK_ATLAS };
    model.updateMatrixWorld(true);
    const rect = spec.label;
    const middle = new Box3()
      .setFromObject(model, true)
      .getCenter(new Vector3());
    const frame = labelFrame(labelMesh(labelMeshes), rect, spec.labelTop, [
      middle.x,
      middle.y,
      middle.z,
    ]);
    if (!frame) throw new Error("Cartridge label not found in its mesh");
    // Tourne le modèle pour que l'étiquette regarde la caméra, haut en haut.
    const basis = new Matrix4().makeBasis(
      new Vector3(...frame.right),
      new Vector3(...frame.up),
      new Vector3(...frame.normal),
    );
    model.quaternion.setFromRotationMatrix(basis).invert();

    const atlas = document.createElement("canvas");
    // Keep the shell pixels while giving a high-resolution scan room in the atlas.
    const labelSide = Math.max(
      rect.width * source.width,
      rect.height * source.height,
    );
    const scale = Math.min(
      Math.max(1, 1024 / labelSide),
      4096 / Math.max(source.width, source.height),
    );
    atlas.width = Math.round(source.width * scale);
    atlas.height = Math.round(source.height * scale);
    const ctx = atlas.getContext("2d");
    if (!ctx) throw new Error("Cannot prepare cartridge label");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = spec.fill;
    if (original) ctx.drawImage(original, 0, 0, atlas.width, atlas.height);
    else ctx.fillRect(0, 0, atlas.width, atlas.height);
    for (const area of spec.blank ?? []) {
      ctx.fillRect(
        area.left * atlas.width,
        area.top * atlas.height,
        area.width * atlas.width,
        area.height * atlas.height,
      );
    }

    // Follow the physical sticker boundary in the model's base-color atlas,
    // in the direction and mirror its UV imposes.
    ctx.setTransform(
      ...labelAtlasTransform(frame, rect, atlas.width, atlas.height),
    );
    const traceLabel = LABEL_OUTLINES[spec.labelShape ?? "rect"];
    ctx.beginPath();
    traceLabel(ctx);
    ctx.clip();
    ctx.fillRect(0, 0, 1, 1);
    const map = new CanvasTexture(atlas);
    map.colorSpace = SRGBColorSpace;
    // Convention glTF : l'UV part du haut de l'image.
    map.flipY = sourceMap?.flipY ?? false;
    textures.add(map);
    for (const material of materials) {
      if (hasMap(material) && sourceMap && material.map === sourceMap)
        material.map = map;
    }
    if (!sourceMap) {
      labelMaterial.map = map;
      // La teinte du matériau multiplierait l'étiquette : l'atlas la porte.
      if ("color" in labelMaterial && labelMaterial.color instanceof Color)
        labelMaterial.color.set(0xffffff);
      labelMaterial.needsUpdate = true;
    }

    if (insert && shell) {
      const { left, top, width, height } = rect;
      // The donor GLB splits the header and illustration across different depths.
      // Make one sticker on the shell's front plane, using its planar atlas mapping.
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
      traceCartridgeLabel(outline);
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
      const stickerMaterial = [shell.material].flat()[0].clone();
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
        const crop = cartridgeLabelCrop(image, fit);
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
