import { physicalPerspective } from "./physicalPerspective";
import {
  HOUSE_SHINE_GLSL,
  HOUSE_SHINE_OFF,
  houseShineBandCenter,
} from "./objectPresentation/finishes";

const vertexSource = `
attribute vec3 aPosition;
attribute vec2 aUv;
attribute vec3 aNormal;
uniform vec2 uAngles;
uniform vec2 uFit;
uniform float uInverseDistance;
varying vec2 vUv;
varying float vLight;
void main() {
  float cx = cos(uAngles.x), sx = sin(uAngles.x);
  float cy = cos(uAngles.y), sy = sin(uAngles.y);
  mat3 rotation = mat3(cy, sx * sy, -cx * sy, 0., cx, sx, sy, -sx * cy, cx * cy);
  vec3 p = rotation * aPosition;
  vec3 n = rotation * aNormal;
  gl_Position = vec4(p.xy * uFit, -p.z * 0.4, 1.0 - p.z * uInverseDistance);
  vUv = aUv;
  vLight = 0.58 + 0.42 * max(0., dot(n, normalize(vec3(-0.25, 0.45, 1.))));
}`;

const fragmentSource = `
precision mediump float;
uniform sampler2D uScan;
uniform float uShine;
uniform int uFace;
uniform bool uHasScan;
uniform bool uCard;
varying vec2 vUv;
varying float vLight;
${HOUSE_SHINE_GLSL}
void main() {
  vec3 color = vec3(0.23, 0.235, 0.25);
  if (uFace == 0 && uHasScan) color = texture2D(uScan, vUv).rgb;
  if (uFace == 1) {
    if (vUv.y > 0.68 && vUv.y < 0.9 && vUv.x > 0.11 && vUv.x < 0.89) {
      color = vec3(0.07);
      if (uCard && fract(vUv.x * 18.) < 0.66) color = vec3(0.57, 0.43, 0.23);
    }
    if (vUv.y > 0.16 && vUv.y < 0.48 && vUv.x > 0.15 && vUv.x < 0.85) color *= 0.8;
  }
  color *= vLight;
  // Brillant maison : le reflet de la face avant, comme sa version CSS.
  if (uFace == 0) color = houseShine(color, vUv.y, uShine);
  gl_FragColor = vec4(color, 1.);
}`;

type Point = [number, number, number];

/** La boîte dessinée occupe presque toute la part de la face. */
const FLAT_FACE_FILL = 0.948;

export function createCartridgeRenderer(
  canvas: HTMLCanvasElement,
  depth: number,
  card: boolean,
  /** Part de la toile occupée par la face (`cartridgeCanvasBox`). */
  faceShare: { x: number; y: number },
) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) return null;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  };
  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const dispose = () => {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
  };

  if (!vertex || !fragment || !program || !buffer || !texture) {
    dispose();
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, count, offset] of [
    ["aPosition", 3, 0],
    ["aUv", 2, 12],
    ["aNormal", 3, 20],
  ] as const) {
    const index = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, count, gl.FLOAT, false, 32, offset);
  }
  const angles = gl.getUniformLocation(program, "uAngles");
  const inverseDistance = gl.getUniformLocation(program, "uInverseDistance");
  const fit = gl.getUniformLocation(program, "uFit");
  const face = gl.getUniformLocation(program, "uFace");
  const hasScan = gl.getUniformLocation(program, "uHasScan");
  const shine = gl.getUniformLocation(program, "uShine");
  gl.uniform1f(shine, HOUSE_SHINE_OFF);
  gl.uniform1i(gl.getUniformLocation(program, "uCard"), Number(card));
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  );

  let lastAspect = 0;
  return {
    dispose,
    // The flat scan covers the whole face: a label print and a photo map alike.
    texture(image: HTMLImageElement, _fit?: "label" | "photo") {
      try {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          image,
        );
        gl.uniform1i(hasScan, 1);
        return true;
      } catch {
        return false;
      }
    },
    /** Balayage du brillant maison (`houseShineSweep`), ou `null` : éteint. */
    shine(sweep: number | null) {
      gl.uniform1f(
        shine,
        sweep === null ? HOUSE_SHINE_OFF : houseShineBandCenter(sweep),
      );
    },
    draw(yaw: number, pitch: number) {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth || !clientHeight) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      const width = Math.round(clientWidth * dpr);
      const height = Math.round(clientHeight * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      const aspect = width / height;
      const pixelsPerUnit = Math.max(clientWidth, clientHeight) / 2;
      const faceWidth = FLAT_FACE_FILL * faceShare.x * clientWidth;
      gl.uniform1f(
        inverseDistance,
        pixelsPerUnit / physicalPerspective(faceWidth),
      );
      if (lastAspect !== aspect) {
        lastAspect = aspect;
        const x = Math.min(1, aspect) * FLAT_FACE_FILL * faceShare.x;
        const y = Math.min(1, 1 / aspect) * FLAT_FACE_FILL * faceShare.y;
        const z = depth / 180;
        const a: Point = [-x, y, z],
          b: Point = [x, y, z],
          c: Point = [x, -y, z],
          d: Point = [-x, -y, z];
        const e: Point = [-x, y, -z],
          f: Point = [x, y, -z],
          g: Point = [x, -y, -z],
          h: Point = [-x, -y, -z];
        const quad = (corners: Point[], normal: Point) =>
          [0, 1, 2, 0, 2, 3].flatMap((i) => [
            ...corners[i],
            i === 1 || i === 2 ? 1 : 0,
            i >= 2 ? 1 : 0,
            ...normal,
          ]);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([
            ...quad([a, b, c, d], [0, 0, 1]),
            ...quad([f, e, h, g], [0, 0, -1]),
            ...quad([e, a, d, h], [-1, 0, 0]),
            ...quad([b, f, g, c], [1, 0, 0]),
            ...quad([e, f, b, a], [0, 1, 0]),
            ...quad([d, c, g, h], [0, -1, 0]),
          ]),
          gl.STATIC_DRAW,
        );
        gl.uniform2f(fit, Math.max(1, 1 / aspect), Math.max(1, aspect));
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(angles, (pitch * Math.PI) / 180, (yaw * Math.PI) / 180);
      for (let i = 0; i < 6; i++) {
        gl.uniform1i(face, i);
        gl.drawArrays(gl.TRIANGLES, i * 6, 6);
      }
    },
  };
}
