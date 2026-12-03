/** Texte littéral à placer dans une expression régulière (`.`, `(`, `$`… échappés). */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
