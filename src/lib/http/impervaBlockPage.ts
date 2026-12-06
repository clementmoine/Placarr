export function isImpervaBlockPage(html: string): boolean {
  return (
    /<iframe\b[^>]*\bsrc\s*=\s*["'][^"']*\/_Incapsula_Resource\b/i.test(html) &&
    /\b(?:request unsuccessful|access denied|incident id)\b/i.test(html)
  );
}
