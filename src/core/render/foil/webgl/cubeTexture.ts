/**
 * Cubemaps d'un kit foil : `taille, premier niveau, niveaux` (trois u32), puis
 * six faces RGBA par niveau (écrits par `lib/unity/cubemap`).
 */

function applyCubeState(gl: WebGL2RenderingContext, levels: number): void {
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAX_LEVEL, levels - 1);
  gl.texParameteri(
    gl.TEXTURE_CUBE_MAP,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, parameter, gl.CLAMP_TO_EDGE);
  }
}

/** `null` : fichier tronqué. */
export function uploadCubeTexture(
  gl: WebGL2RenderingContext,
  data: ArrayBuffer,
  srgb: boolean,
): { texture: WebGLTexture; baseLevel: number } | null {
  if (data.byteLength < 12) return null;
  const header = new DataView(data);
  const size = header.getUint32(0, true);
  const baseLevel = header.getUint32(4, true);
  const levels = header.getUint32(8, true);
  let expected = 12;
  for (let level = 0; level < levels; level++) {
    expected += 6 * 4 * Math.max(1, size >> level) ** 2;
  }
  if (!size || !levels || data.byteLength < expected) return null;

  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
  let cursor = 12;
  for (let level = 0; level < levels; level++) {
    const edge = Math.max(1, size >> level);
    const length = edge * edge * 4;
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(
        gl.TEXTURE_CUBE_MAP_POSITIVE_X + face,
        level,
        srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8,
        edge,
        edge,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(data, cursor, length),
      );
      cursor += length;
    }
  }
  applyCubeState(gl, levels);
  return { texture, baseLevel };
}

/**
 * Reflet absent du kit : blanc, l'élément neutre d'une couleur multipliée. Un
 * noir donnerait `log(0)` aux fragments qui prennent le logarithme du reflet.
 */
export function neutralCubeTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
  for (let face = 0; face < 6; face++) {
    gl.texImage2D(
      gl.TEXTURE_CUBE_MAP_POSITIVE_X + face,
      0,
      gl.RGBA8,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]),
    );
  }
  applyCubeState(gl, 1);
  return texture;
}
