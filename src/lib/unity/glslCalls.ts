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
export function rewriteCalls(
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
