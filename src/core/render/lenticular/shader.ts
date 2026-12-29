/**
 * Carte lenticulaire en WebGL : trame de lentilles cylindriques éclairée.
 *
 * Écrit pour Placarr d'après l'optique d'une vraie carte (`optics.ts`), sans
 * code repris. Trois étapes :
 * 1. l'image vue sous chaque lentille, selon l'angle, mélangée en lumière
 *    linéaire ;
 * 2. la lumière : une lampe et un œil fixes, la carte pivote. Une rangée de
 *    cylindres étire le reflet en travers des lentilles : une traînée claire
 *    qui glisse quand on penche la carte ;
 * 3. de près, le même reflet se resserre dans chaque lentille. Plus fine que
 *    l'écran, la trame rend sa moyenne exacte : ni moiré ni scintillement.
 */
import { CARD_LONG_SIDE_MM, TRANSITION } from "./optics";

const glsl = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

export const LENTICULAR_VERTEX = `#version 300 es
in vec2 aCorner;
out vec2 vCard;
void main() {
  vCard = vec2(aCorner.x, 1.0 - aCorner.y);
  gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const LENTICULAR_FRAGMENT = `#version 300 es
precision highp float;

const float BLEND = ${glsl(TRANSITION.blend)};
const float SWEEP = ${glsl(TRANSITION.sweep)};
const float LENS_SPREAD = ${glsl(TRANSITION.lens)};
const float LONG_SIDE_MM = ${glsl(CARD_LONG_SIDE_MM)};
/** Pente du bord d'une lentille. */
const float LENS_SLOPE = 0.6;
/** L'œil et la lampe, en millimètres, devant la carte au repos. */
const vec3 EYE = vec3(0.0, 0.0, 380.0);
const vec3 LAMP = vec3(-150.0, 175.0, 300.0);

uniform sampler2D uSheet;
uniform vec2 uSheetSize;
/** Les quatre images voisines : place de la carte dans la planche (origine, taille). */
uniform vec4 uFaces[4];
/** Position de la vue entre deux images, par axe. */
uniform vec2 uFraction;
/** 1 sur l'axe où les images changent. */
uniform vec2 uAxes;
uniform vec2 uCanvas;
uniform float uPitch;
uniform float uDetail;
/** Colonnes : tangente, bitangente et normale de la carte penchée. */
uniform mat3 uCard;

in vec2 vCard;
out vec4 outColor;

float nextFaceWeight(float fraction, float across, float lens) {
  float local = fraction + SWEEP * (across - 0.5) + LENS_SPREAD * lens;
  float t = clamp((local - 0.5) / BLEND + 0.5, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

vec3 tap(vec2 texel) {
  return textureLod(uSheet, texel / uSheetSize, 0.0).rgb;
}

/** Agrandissement bicubique (Catmull-Rom) : les scans sont petits. */
vec3 face(int index, vec2 card) {
  vec4 window = uFaces[index];
  vec2 position = (window.xy + card * window.zw) * uSheetSize;
  vec2 center = floor(position - 0.5) + 0.5;
  vec2 f = position - center;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = center - 1.0;
  vec2 p3 = center + 2.0;
  vec2 p12 = center + w2 / w12;
  vec3 sum =
    tap(vec2(p12.x, p0.y)) * w12.x * w0.y +
    tap(vec2(p0.x, p12.y)) * w0.x * w12.y +
    tap(p12) * w12.x * w12.y +
    tap(vec2(p3.x, p12.y)) * w3.x * w12.y +
    tap(vec2(p12.x, p3.y)) * w12.x * w3.y;
  float weight = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(sum / weight, vec3(0.0));
}

vec3 mixedFaces(int first, vec2 card, float weight) {
  if (weight <= 0.0) return face(first, card);
  if (weight >= 1.0) return face(first + 1, card);
  return mix(face(first, card), face(first + 1, card), weight);
}

/**
 * Reflet d'une rangée de cylindres, par couleur. \`across\` et \`along\` : pentes
 * que la surface devrait avoir pour renvoyer la lampe vers l'œil, en travers et
 * le long des lentilles. La courbure fournit la première, pas la seconde.
 */
vec3 cylinderGlint(float across, float along, float lens) {
  float covered = 1.0 - smoothstep(0.75, 1.15, abs(across) / LENS_SLOPE);
  // Le plastique disperse un peu la lumière : le bord du reflet s'irise.
  vec3 lane = vec3(along) + vec3(-0.016, 0.0, 0.016);
  vec3 streak = exp(-pow(lane / 0.045, vec3(2.0))) + 0.22 * exp(-pow(lane / 0.13, vec3(2.0)));
  if (uDetail <= 0.0) return streak * covered;
  float width = max(0.16, 0.9 / uPitch);
  float spot = 0.5 * across / LENS_SLOPE;
  float inside = exp(-pow((lens - spot) / width, 2.0));
  float average = width * 1.7724539;
  return streak * covered * mix(1.0, inside / average, 0.5 * uDetail);
}

void main() {
  // Place dans la lentille, de -0,5 à 0,5, sur chaque axe.
  vec2 pixel = vCard * uCanvas;
  vec2 lens = uPitch > 0.0 ? (fract(pixel / uPitch) - 0.5) * uAxes : vec2(0.0);

  // Une lentille grossit la bande qu'elle montre : on lit plus près de son centre.
  vec2 card = vCard - lens * 0.5 * uDetail * uPitch / uCanvas;
  vec2 weight = vec2(
    nextFaceWeight(uFraction.x, vCard.x, lens.x * uDetail),
    nextFaceWeight(uFraction.y, vCard.y, lens.y * uDetail)
  ) * uAxes;
  vec3 printed;
  if (weight.y <= 0.0) printed = mixedFaces(0, card, weight.x);
  else if (weight.y >= 1.0) printed = mixedFaces(2, card, weight.x);
  else printed = mix(mixedFaces(0, card, weight.x), mixedFaces(2, card, weight.x), weight.y);

  // La lampe et l'œil dans le repère de la carte, vus de ce point.
  float mm = LONG_SIDE_MM / max(uCanvas.x, uCanvas.y);
  vec3 point = vec3((vCard - 0.5) * uCanvas * mm * vec2(1.0, -1.0), 0.0);
  vec3 toLamp = normalize(LAMP * uCard - point);
  vec3 toEye = normalize(EYE * uCard - point);
  vec3 middle = normalize(toLamp + toEye);
  vec2 slope = middle.xy / max(middle.z, 0.05);
  // L'axe Y de la carte monte, celui des pixels descend.
  vec3 glint =
    cylinderGlint(slope.x, slope.y, lens.x) * uAxes.x +
    cylinderGlint(-slope.y, slope.x, lens.y) * uAxes.y;
  glint /= max(1.0, uAxes.x + uAxes.y);

  // Éclairage de l'image : de face elle garde ses couleurs, en fuite elle fonce.
  float facing = clamp(toLamp.z, 0.0, 1.0);
  float shade = 0.62 + 0.4 * facing;
  // Creux entre deux lentilles, sans changer la clarté moyenne.
  vec2 groove = pow(abs(2.0 * lens), vec2(4.0)) - 0.2 * uAxes;
  shade *= 1.0 - 0.045 * uDetail * (groove.x + groove.y);

  float fresnel = 0.8 + 2.0 * pow(1.0 - max(dot(middle, toEye), 0.0), 5.0);
  vec3 light = printed * shade + glint * 0.3 * fresnel * (vec3(1.0) - 0.45 * printed);

  vec3 low = light * 12.92;
  vec3 high = 1.055 * pow(max(light, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  outColor = vec4(clamp(mix(low, high, step(vec3(0.0031308), light)), 0.0, 1.0), 1.0);
}
`;
