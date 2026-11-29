/** CSS focal length in pixels for a physical object's displayed width. */
export function physicalPerspective(width: number) {
  return Math.max(1400, width * 4);
}

/** Match CSS perspective at z=0 while keeping the model's fitted size. */
export function cartridgeCameraProjection(
  height: number,
  halfHeight: number,
  modelWidth: number,
) {
  const pixelsPerUnit = height / (2 * halfHeight);
  const focalLength = physicalPerspective(modelWidth * pixelsPerUnit);
  return {
    distance: focalLength / pixelsPerUnit,
    verticalFov: (2 * Math.atan(height / (2 * focalLength)) * 180) / Math.PI,
  };
}
