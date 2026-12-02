export function texturePathId(texEnv: unknown): string | null {
  if (!texEnv || typeof texEnv !== "object") return null;
  const tex = (texEnv as { m_Texture?: { m_PathID?: bigint | number } })
    .m_Texture;
  const pid = tex?.m_PathID;
  if (pid == null || pid === 0 || pid === 0n) return null;
  return String(pid);
}
