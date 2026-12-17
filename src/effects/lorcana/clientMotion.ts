/**
 * Ce que le client Lorcana fait du mouvement de l'appareil, lu dans son code
 * natif (`libil2cpp.so`, app 2026.5, 2026-12-17). L'extraction complète cette
 * déclaration avec les constantes nommées du client installé et écrit le tout
 * dans `scene.json`.
 *
 * Les constantes nommées sont relues à chaque Sync. Les nombres ci-dessous sont
 * écrits au fil du code compilé, sans nom : ils sont transcrits, et à relire si
 * le client change ces méthodes.
 */
export const LORCANA_CLIENT_MOTION = {
  /**
   * `DeviceTilt.CalculateTilt` cumule la vitesse du gyroscope
   * (`x += ωy × GYRO_ROTATION_SPEED × dt`, `y -= ωx × …`), `GetTilt` multiplie
   * par `TILT_ANIMATION_SPEED`, lisse et ajoute le décalage de `Recenter`.
   */
  tilt: {
    type: "Lorcana.CardFX.DeviceTilt",
    factors: ["TILT_ANIMATION_SPEED", "GYRO_ROTATION_SPEED"],
    smoothTime: "SMOOTH_TIME",
    /** `Recenter` : `_offset = (1, 0) − tilt`. */
    rest: [1, 0],
  },
  rotation: {
    type: "Lorcana.CardFX.RotationProvider",
    uprightLimit: "UPRIGHT_THRESHOLD",
    /** `DeviceRotation.GetDeviceRotation` : durée passée à `SmoothDamp`. */
    smoothTime: 0.5,
    /** `BucketRotationProvider..ctor`, dans l'ordre du tableau. */
    buckets: [
      { min: null, max: -0.4, degrees: -90 },
      { min: -0.6, max: 0.6, degrees: 0 },
      { min: 0.4, max: null, degrees: 90 },
    ],
  },
} as const;
