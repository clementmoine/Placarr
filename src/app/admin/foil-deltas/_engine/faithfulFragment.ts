/**
 * Adaptation fidèle d'un fragment traduit de Metal, pour le banc.
 *
 * L'adaptation du produit (`lib/unity/webglAdapt`) fait tenir le fragment
 * dans le renderer partagé en simplifiant : tableaux de textures aplatis,
 * cubemap remplacé par du blanc, échantillonneurs au-delà de seize supprimés,
 * nombre de niveaux de mip figé à 1, temps renommé. Ici rien n'est retiré :
 * chaque entrée du fragment reste une entrée, et c'est le matériau qui dit
 * lesquelles sont liées.
 *
 * Mathématiques de texte pures : aucun nom de jeu ni de shader.
 */

import { repairClientGlsl } from "@/lib/unity/webglAdapt";

/** Ce que le vertex du client met dans chaque interpolateur. */
export type VaryingRole = "uv" | "worldPosition" | "worldNormal";

const STRUCT = /struct\s+(\w+)\s*\{([^}]*)\}\s*;?/g;

/** Nom de l'uniforme qui porte le nombre de niveaux de mip d'une texture. */
export function mipCountUniform(sampler: string): string {
  // Pas de double tiret bas : GLSL le réserve.
  return `uMipCount${sampler}`;
}

/** Nom de l'uniforme qui porte le premier niveau de mip livré d'un cubemap. */
export function baseLevelUniform(sampler: string): string {
  return `uBaseLevel${sampler}`;
}

/** Position qui suit la parenthèse fermant un appel ouvert avant `from`. */
function callEnd(source: string, from: number): number {
  let depth = 1;
  let end = from;
  for (; end < source.length && depth > 0; end++) {
    if (source[end] === "(") depth += 1;
    else if (source[end] === ")") depth -= 1;
  }
  return end;
}

/** Réécrit chaque appel `fonction(nom, …)` à partir de ses arguments. */
function rewriteCalls(
  source: string,
  opening: RegExp,
  rewrite: (args: string) => string,
): string {
  let out = "";
  let last = 0;
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    const start = match.index + match[0].length;
    const end = callEnd(source, start);
    out +=
      source.slice(last, match.index) + rewrite(source.slice(start, end - 1));
    last = end;
    opening.lastIndex = end;
  }
  return out + source.slice(last);
}

/**
 * La traduction de Metal perd la tranche et le niveau des lectures de
 * tableaux de textures (`t.sample(s, uv, round(z), level(l))` devient
 * `texture(t, uv)`). On les remet depuis la source Metal, appel par appel.
 */
export function restoreArraySamples(glsl: string, metal: string): string {
  let out = glsl;
  for (const declared of metal.matchAll(
    /texture2d_array<[^>]*>\s*(\w+)\s*\[\[/g,
  )) {
    const name = declared[1]!;
    const samples = [
      ...metal.matchAll(
        new RegExp(
          `${name}\\.sample\\([^,]+,\\s*([^,]+),\\s*round\\(([^)]+)\\)(?:,\\s*level\\(([^)]+)\\))?\\)`,
          "g",
        ),
      ),
    ];
    let index = 0;
    out = rewriteCalls(
      out,
      new RegExp(`texture\\(\\s*${name}\\s*,`, "g"),
      (args) => {
        const sample = samples[index++];
        if (!sample) return `texture(${name},${args})`;
        const coordinate = `vec3(${args.trim()}, round(${sample[2]}))`;
        return sample[3]
          ? `textureLod(${name}, ${coordinate}, ${sample[3]})`
          : `texture(${name}, ${coordinate})`;
      },
    );
  }
  return out;
}

/** Les blocs d'uniformes d'Unity deviennent des uniformes simples. */
function flattenUniformBlocks(source: string): string {
  type Field = { type: string; name: string; array: string };
  const blocks = new Map<string, Field[]>();
  let out = source.replace(STRUCT, (_all, name: string, body: string) => {
    const fields: Field[] = [];
    for (const raw of body.split(";")) {
      const line = raw
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .trim()
        .replace(/\s+/g, " ");
      const match = /^(\w+) (\w+)(\[[^\]]+\])?$/.exec(line);
      if (match) {
        fields.push({
          type: match[1]!,
          name: match[2]!,
          array: match[3] ?? "",
        });
      }
    }
    blocks.set(name, fields);
    return "";
  });
  const declared = new Set<string>();
  for (const [block, fields] of blocks) {
    const instance = new RegExp(`uniform\\s+${block}\\s+(\\w+)\\s*;`).exec(out);
    if (!instance) continue;
    const lines: string[] = [];
    for (const field of fields) {
      out = out.replaceAll(`${instance[1]}.${field.name}`, field.name);
      if (declared.has(field.name)) continue;
      declared.add(field.name);
      lines.push(`uniform ${field.type} ${field.name}${field.array};`);
    }
    out = out.replace(instance[0], lines.join("\n"));
  }
  return out;
}

/**
 * Rend un fragment traduit de Metal compilable en WebGL2 sans rien lui
 * retirer. `varyings` dit ce que porte chaque interpolateur du client.
 */
export function adaptMetalFragment(
  source: string,
  varyings: Readonly<Record<string, VaryingRole>>,
): string {
  let out = flattenUniformBlocks(source);

  // Nombre de niveaux de mip : une entrée du renderer, pas une constante.
  const mipSamplers = new Set<string>();
  out = out.replace(/(\w+)\.get_num_mip_levels\(\)/g, (_all, name: string) => {
    mipSamplers.add(name);
    return `uint(${mipCountUniform(name)})`;
  });

  const locals: string[] = [];
  const inputs = new Set<string>();
  out = out.replace(
    /^in\s+(\w+)\s+(\w+)\s*;\s*$/gm,
    (_all, type: string, name: string) => {
      const role = varyings[name];
      if (role === "uv") {
        inputs.add("in highp vec4 vs_INTERP0;");
        locals.push(`${type} ${name} = ${type}(vs_INTERP0);`);
      } else if (role === "worldPosition") {
        inputs.add("in highp vec4 vs_TEXCOORD4;");
        locals.push(`${type} ${name} = vs_TEXCOORD4.xyz;`);
      } else if (role === "worldNormal") {
        inputs.add("in highp vec3 vs_WORLD_NORMAL;");
        locals.push(`${type} ${name} = vs_WORLD_NORMAL;`);
      } else {
        locals.push(`${type} ${name} = ${type}(0);`);
      }
      return "";
    },
  );
  out = out.replace(
    "void main() {",
    `${[...inputs].join("\n")}\nvoid main() {\n${locals.join("\n")}`,
  );

  // Un cubemap n'est livré qu'à partir du niveau le plus fin que le fragment
  // lit : ses niveaux se comptent depuis ce premier niveau.
  const cubes = [...out.matchAll(/^uniform samplerCube (\w+);/gm)].map(
    (match) => match[1]!,
  );
  for (const cube of cubes) {
    out = rewriteCalls(
      out,
      new RegExp(`textureLod\\(\\s*${cube}\\s*,`, "g"),
      (args) => {
        const comma = args.lastIndexOf(",");
        const level = args.slice(comma + 1).trim();
        return `textureLod(${cube},${args.slice(0, comma)}, (${level}) - ${baseLevelUniform(cube)})`;
      },
    );
  }

  // Les réparations de syntaxe du produit plafonnent aussi les textures :
  // on lui cache les déclarations le temps de l'appel.
  const hidden = out.replace(
    /uniform sampler2D /g,
    "uniform PLACARR_SAMPLER2D ",
  );
  out = repairClientGlsl(hidden).replace(
    /uniform PLACARR_SAMPLER2D /g,
    "uniform sampler2D ",
  );

  const header = [
    "precision highp sampler2DArray;",
    "precision highp samplerCube;",
    ...[...mipSamplers].map(
      (name) => `uniform float ${mipCountUniform(name)};`,
    ),
    ...cubes.map((name) => `uniform float ${baseLevelUniform(name)};`),
  ].join("\n");
  return out.replace(/(precision highp int;)/, `$1\n${header}`);
}

/** Textures qu'un fragment déclare : nom → type d'échantillonneur. */
export function declaredSamplers(source: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of source.matchAll(
    /^uniform\s+(sampler2D|sampler2DArray|samplerCube)\s+(\w+)\s*;/gm,
  )) {
    out.set(match[2]!, match[1]!);
  }
  return out;
}

/**
 * Une texture que le matériau ne lie pas vaut une couleur constante dans
 * Unity (la texture par défaut de la propriété). On remplace ses lectures par
 * cette constante : elle ne consomme plus d'unité de texture.
 */
export function inlineUnboundSamplers(
  source: string,
  bound: ReadonlySet<string>,
  defaultColor: readonly [number, number, number, number],
): { source: string; inlined: string[] } {
  const constant = `vec4(${defaultColor.map((v) => v.toFixed(4)).join(", ")})`;
  const inlined: string[] = [];
  let out = source;
  for (const name of declaredSamplers(source).keys()) {
    if (bound.has(name)) continue;
    inlined.push(name);
    for (const declaration of [
      `^uniform\\s+\\w+\\s+${name}\\s*;\\n?`,
      `^uniform float ${mipCountUniform(name)};\\n?`,
      `^uniform float ${baseLevelUniform(name)};\\n?`,
    ]) {
      out = out.replace(new RegExp(declaration, "m"), "");
    }
    out = out.replaceAll(`uint(${mipCountUniform(name)})`, "1u");
    out = rewriteCalls(
      out,
      new RegExp(`texture(?:Lod|Grad)?\\(\\s*${name}\\s*,`, "g"),
      () => constant,
    );
  }
  return { source: out, inlined };
}

/**
 * Le niveau de mip le plus fin qu'un fragment lit dans un cubemap, quand
 * tous ses niveaux sont des constantes ; 0 sinon.
 */
export function finestCubeLevel(source: string, cube: string): number {
  const levels = [
    ...source.matchAll(
      new RegExp(`\\(([^()]+)\\) - ${baseLevelUniform(cube)}`, "g"),
    ),
  ].map((match) => Number(match[1]));
  if (levels.length === 0 || levels.some((level) => !Number.isFinite(level))) {
    return 0;
  }
  return Math.floor(Math.min(...levels));
}
