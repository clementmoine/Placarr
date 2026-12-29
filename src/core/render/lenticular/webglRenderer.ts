/**
 * Rendu WebGL d'une carte lenticulaire. Même contrat que les foils du moteur
 * (`WebglFoilRenderer`) : la face d'une carte le pilote sans savoir lequel
 * dessine. Il ne redessine que ce qui bouge : une carte posée ne coûte rien.
 */
import { tiltedBasis, type CardBasis } from "@/core/render/foil/cardPose";
import { FOIL_MAX_TILT_DEG } from "@/core/render/foil/leanPolicy";
import type { WebglFoilRenderer } from "@/core/render/foil/webgl/webglTypes";

import {
  lenticularIdleNorm,
  resolveLenticularStripQuad,
} from "../kayouLenticularArt";
import { createLenticularMotion, type LenticularView } from "./motion";
import { lensGrid } from "./optics";
import { LENTICULAR_FRAGMENT, LENTICULAR_VERTEX } from "./shader";
import { faceLayout, type LenticularSheet } from "./sheet";

export type LenticularRenderer = WebglFoilRenderer & {
  /** Vue de la carte, de 0 à 1 par axe : quelle image elle montre. */
  setView(view: LenticularView): void;
};

const REST: CardBasis = {
  tangent: [1, 0, 0],
  bitangent: [0, 1, 0],
  normal: [0, 0, 1],
};

function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? "shader lenticulaire");
  }
  return shader;
}

export function createLenticularRenderer(
  canvas: HTMLCanvasElement,
  image: TexImageSource,
  sheet: LenticularSheet,
  options: { reducedMotion?: boolean } = {},
): LenticularRenderer {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
  });
  if (!gl || gl.isContextLost()) throw new Error("WebGL2 indisponible");

  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, LENTICULAR_VERTEX));
  gl.attachShader(
    program,
    compile(gl, gl.FRAGMENT_SHADER, LENTICULAR_FRAGMENT),
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "shader lenticulaire");
  }
  gl.useProgram(program);

  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const cornerLocation = gl.getAttribLocation(program, "aCorner");
  gl.enableVertexAttribArray(cornerLocation);
  gl.vertexAttribPointer(cornerLocation, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // Décodée par la carte graphique : deux images se mélangent comme leur
  // lumière dans l'œil, pas comme des valeurs d'écran.
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.SRGB8_ALPHA8,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    image,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const at = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = {
    faces: at("uFaces"),
    fraction: at("uFraction"),
    canvas: at("uCanvas"),
    pitch: at("uPitch"),
    detail: at("uDetail"),
    card: at("uCard"),
  };
  const { grid, natural } = sheet;
  gl.uniform2f(at("uSheetSize"), natural.w, natural.h);
  gl.uniform2f(at("uAxes"), grid.cols > 1 ? 1 : 0, grid.rows > 1 ? 1 : 0);

  const motion = createLenticularMotion(
    grid,
    lenticularIdleNorm(grid),
    options,
  );
  const reach = Math.tan((FOIL_MAX_TILT_DEG * Math.PI) / 180);
  let tilt: readonly [number, number] = [0, 0];
  let frame = 0;
  let destroyed = false;

  function draw(now: number) {
    frame = 0;
    if (destroyed || !gl || gl.isContextLost()) return;
    const { width, height } = canvas;
    const { view, moving } = motion.step(now);
    if (width > 0 && height > 0) {
      const quad = resolveLenticularStripQuad(grid, view.x, view.y);
      const windows = [quad.tl, quad.tr, quad.bl, quad.br].flatMap((index) => {
        const layout = faceLayout(sheet, index, width, height)!;
        return [
          -layout.left / layout.width,
          -layout.top / layout.height,
          width / layout.width,
          height / layout.height,
        ];
      });
      const lens = lensGrid(width, height);
      const { tangent, bitangent, normal } = tiltedBasis(
        REST,
        tilt[0] * reach,
        -tilt[1] * reach,
      );
      gl.viewport(0, 0, width, height);
      gl.uniform4fv(uniforms.faces, windows);
      gl.uniform2f(uniforms.fraction, quad.blendX, quad.blendY);
      gl.uniform2f(uniforms.canvas, width, height);
      gl.uniform1f(uniforms.pitch, lens.pitchPx);
      gl.uniform1f(uniforms.detail, lens.detail);
      gl.uniformMatrix3fv(uniforms.card, false, [
        ...tangent,
        ...bitangent,
        ...normal,
      ]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (moving) request();
  }

  function request() {
    if (!frame && !destroyed) frame = requestAnimationFrame(draw);
  }

  draw(performance.now());

  return {
    ready: Promise.resolve(),
    setView(view) {
      motion.setTarget(view, performance.now());
      request();
    },
    setTilt(x, y) {
      tilt = [x, y];
      request();
    },
    // Ni horloge ni angle propre : la vue et l'inclinaison disent tout.
    setLeanDegrees() {},
    setScrollMode() {},
    setDeviceGravity() {},
    destroy() {
      destroyed = true;
      if (frame) cancelAnimationFrame(frame);
      gl.deleteTexture(texture);
      gl.deleteBuffer(corners);
      gl.deleteProgram(program);
    },
  };
}
