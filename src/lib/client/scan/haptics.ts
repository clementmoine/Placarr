export function hapticShort(): void {
  try {
    navigator.vibrate?.(40);
  } catch {
    /* ignore */
  }
}

export function hapticLong(): void {
  try {
    navigator.vibrate?.(120);
  } catch {
    /* ignore */
  }
}
