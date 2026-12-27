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
  PlaneGeometry,
  Raycaster,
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
  cartridgeEndLabelCrop,
  cartridgeShape,
  cartridgeLabelCrop,
  traceCartridgeLabel,
} from "@/core/render/cartridgeGeometry";
import {
  cartridgeEndLabelSize,
  type CartridgeModelSpec,
  type LabelShape,
} from "@/core/render/cartridgeModels";
import {
  labelAtlasTransform,
  labelFrame,
  labelVerticalInAtlas,
  type LabelMesh,
} from "@/core/render/labelFrame";
import {
  HOUSE_SHINE_GLSL,
  HOUSE_SHINE_OFF,
  houseShineBandCenter,
} from "@/core/render/objectPresentation/finishes";

/** Matériau à texture de base (standard ou unlit). */
function hasMap(
  material: Material,
): material is Material & { map: Texture | null } {
  return "map" in material;
}

/** Taille de la face dans sa part de la toile (un peu plus que le cadre). */
const FACE_FILL = 0.983;

/** Côté de l'atlas créé pour une étiquette sans texture d'origine. */
const BLANK_ATLAS = 1024;
/** Largeur de la texture de l'étiquette de tranche. */
const END_LABEL_PIXELS = 1024;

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

type EndLabel = {
  mesh: Mesh;
  material: MeshStandardMaterial;
  /** Largeur et épaisseur du dessus, dans le repère du modèle. */
  top: { width: number; depth: number };
};

/**
 * Support de l'étiquette de tranche : un plan posé sur le dessus de la coque
 * (là où un rayon venu d'en haut la touche, au centre déclaré), tourné pour se
 * lire du côté déclaré. Invisible tant qu'aucune image n'est posée.
 */
function createEndLabel(
  model: Group,
  frame: { up: number[]; right: number[]; normal: number[] },
  area: NonNullable<CartridgeModelSpec["endLabel"]>,
): EndLabel | null {
  const up = new Vector3(...frame.up);
  const right = new Vector3(...frame.right);
  const normal = new Vector3(...frame.normal);
  const bounds = new Box3().setFromObject(model, true);
  const size = bounds.getSize(new Vector3());
  const extent = (axis: Vector3) =>
    Math.abs(axis.x) * size.x +
    Math.abs(axis.y) * size.y +
    Math.abs(axis.z) * size.z;
  const at = area.center ?? { x: 0.5, depth: 0.5 };
  const origin = bounds
    .getCenter(new Vector3())
    .addScaledVector(up, extent(up))
    .addScaledVector(right, extent(right) * (at.x - 0.5))
    .addScaledVector(normal, extent(normal) * (0.5 - at.depth));
  const hit = new Raycaster(origin, up.clone().negate())
    .intersectObject(model, true)
    .find(({ object }) => object.visible);
  if (!hit) return null;
  const material = new MeshStandardMaterial({
    roughness: 0.6,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.quaternion.setFromRotationMatrix(
    area.readFrom === "back"
      ? new Matrix4().makeBasis(right.clone().negate(), normal, up)
      : new Matrix4().makeBasis(right, normal.clone().negate(), up),
  );
  mesh.position.copy(hit.point).addScaledVector(up, extent(up) * 0.002);
  const top = { width: extent(right), depth: extent(normal) };
  // À sa taille la plus grande dès le départ : le cadrage de la caméra mesure
  // le modèle avec lui, même caché.
  const { width, height } = cartridgeEndLabelSize(top, area, 0);
  mesh.scale.set(width, height, 1);
  mesh.visible = false;
  model.add(mesh);
  return { mesh, material, top };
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

/**
 * Pose le reflet du brillant maison sur les matériaux qui portent l'atlas de
 * l'étiquette, borné à la fenêtre de l'étiquette : `y` est sa hauteur, lue
 * sur l'axe de l'atlas où elle court (`labelVerticalInAtlas`).
 */
function addLabelShine(
  material: Material,
  uniforms: {
    uShine: { value: number };
    uShineAxis: { value: [number, number, number, number] };
    uShineRect: { value: [number, number, number, number] };
  },
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `uniform float uShine;
uniform vec4 uShineAxis;
uniform vec4 uShineRect;
${HOUSE_SHINE_GLSL}
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  // Atlas en coordonnées d'image (haut à 0), comme la fenêtre de l'étiquette.
  vec2 atlasUv = vec2(vMapUv.x, uShineAxis.w > 0.5 ? 1.0 - vMapUv.y : vMapUv.y);
  float along = uShineAxis.x > 0.5 ? atlasUv.x : atlasUv.y;
  float across = uShineAxis.x > 0.5 ? atlasUv.y : atlasUv.x;
  float labelY = (along - uShineAxis.y) / uShineAxis.z;
  float acrossMin = uShineAxis.x > 0.5 ? uShineRect.y : uShineRect.x;
  float acrossSpan = uShineAxis.x > 0.5 ? uShineRect.w : uShineRect.z;
  if (labelY >= 0.0 && labelY <= 1.0 && across >= acrossMin && across <= acrossMin + acrossSpan)
    diffuseColor.rgb = houseShine(diffuseColor.rgb, labelY, uShine);
}`,
      );
  };
  material.needsUpdate = true;
}

export async function createCartridgeModel(
  canvas: HTMLCanvasElement,
  spec: CartridgeModelSpec,
  signal: AbortSignal,
  /** Part de la toile occupée par la face (`cartridgeCanvasBox`). */
  face: { x: number; y: number },
  platformKey?: string | null,
) {
  const revision = spec.revision ? `?v=${spec.revision}` : "";
  const url = `/models/cartridges/${spec.file}${revision}`;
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
    const endLabel = spec.endLabel
      ? createEndLabel(model, frame, spec.endLabel)
      : null;
    if (endLabel) {
      geometry.add(endLabel.mesh.geometry);
      materials.add(endLabel.material);
    }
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

    // Brillant maison : éteint tant que la face n'est pas déclarée brillante.
    const axis = labelVerticalInAtlas(frame, rect);
    const shineUniforms = {
      uShine: { value: HOUSE_SHINE_OFF },
      uShineAxis: {
        value: [
          Number(axis.onU),
          axis.origin,
          axis.span,
          Number(map.flipY),
        ] as [number, number, number, number],
      },
      uShineRect: {
        value: [rect.left, rect.top, rect.width, rect.height] as [
          number,
          number,
          number,
          number,
        ],
      },
    };
    for (const material of materials) {
      if (hasMap(material) && material.map === map)
        addLabelShine(material, shineUniforms);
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
        // The crop is what shows from the front: it sits below the part of the
        // sticker folded over the top, which a flat scan fills by itself.
        const crop = cartridgeLabelCrop(image, fit, platformKey);
        const { labelFold } = cartridgeShape(platformKey);
        const scaleY = (1 - labelFold) / crop.height;
        ctx.fillRect(0, 0, 1, 1);
        ctx.drawImage(
          image,
          -crop.left / crop.width,
          labelFold - crop.top * scaleY,
          1 / crop.width,
          scaleY,
        );
        map.needsUpdate = true;
        previous = "";
        return true;
      },
      /** Étiquette de tranche recadrée et posée sur le dessus, ou retirée. */
      endTexture(image: HTMLImageElement | null, isLabel = false) {
        if (!endLabel || !spec.endLabel) return false;
        const previousMap = endLabel.material.map;
        if (previousMap) {
          previousMap.dispose();
          textures.delete(previousMap);
        }
        endLabel.material.map = null;
        endLabel.mesh.visible = false;
        if (image?.naturalWidth) {
          const crop = isLabel
            ? { left: 0, top: 0, width: 1, height: 1 }
            : cartridgeEndLabelCrop(image, spec.endLabel.photoFrame);
          // Par un canvas : une image `srcset` annonce une taille corrigée de
          // sa densité, inférieure à ses pixels, et WebGL refuse son envoi.
          // Dessinée entière et décalée : un rectangle source, lui, se compte
          // en vrais pixels.
          const cropWidth = crop.width * image.naturalWidth;
          const cropHeight = crop.height * image.naturalHeight;
          const canvas = document.createElement("canvas");
          canvas.width = END_LABEL_PIXELS;
          canvas.height = Math.max(
            1,
            Math.round((END_LABEL_PIXELS * cropHeight) / cropWidth),
          );
          const endCtx = canvas.getContext("2d");
          if (!endCtx) return false;
          endCtx.imageSmoothingQuality = "high";
          endCtx.drawImage(
            image,
            (-crop.left / crop.width) * canvas.width,
            (-crop.top / crop.height) * canvas.height,
            canvas.width / crop.width,
            canvas.height / crop.height,
          );
          const endMap = new CanvasTexture(canvas);
          endMap.colorSpace = SRGBColorSpace;
          endMap.anisotropy = map.anisotropy;
          endMap.needsUpdate = true;
          textures.add(endMap);
          endLabel.material.map = endMap;
          const { width, height } = cartridgeEndLabelSize(
            endLabel.top,
            spec.endLabel,
            cropWidth / cropHeight,
          );
          endLabel.mesh.scale.set(width, height, 1);
          endLabel.mesh.visible = true;
        }
        endLabel.material.needsUpdate = true;
        previous = "";
        return true;
      },
      /** Balayage du brillant maison (`houseShineSweep`), ou `null` : éteint. */
      shine(sweep: number | null) {
        shineUniforms.uShine.value =
          sweep === null ? HOUSE_SHINE_OFF : houseShineBandCenter(sweep);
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
          shineUniforms.uShine.value.toFixed(3),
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
          // La face remplit sa part de la toile (à 2 % près), la toile garde
          // de la place autour pour les orientations.
          const halfHeight =
            (FACE_FILL *
              Math.max(size.y / face.y, (size.x * height) / (width * face.x))) /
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
