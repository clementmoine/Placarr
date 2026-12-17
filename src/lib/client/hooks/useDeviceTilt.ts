"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { leanFromGravity, type Lean } from "@/core/render/deviceTilt";
import {
  type OrientationSnapshot,
  getOrientationSnapshot,
  isOrientationMotionEnabled,
  orientationPermissionPending,
  orientationTiltAvailable,
  requestOrientationPermission,
  subscribeToDeviceOrientation,
  toggleOrientationMotion,
} from "@/lib/client/deviceOrientationStore";

export type DeviceTilt = {
  /** Latest lean, or `null` while motion is off or the sensor has nothing yet. */
  lean: Lean | null;
  /** Ce que l'appareil fait vraiment, hors de l'inclinaison de l'app. */
  turn: OrientationSnapshot["turn"] | null;
  acceleration: OrientationSnapshot["acceleration"] | null;
  /** This handset can tilt a card. Desktop stays false. */
  available: boolean;
  /** The viewer has motion switched on. */
  active: boolean;
  /** True when the platform will only hand the sensor over after a tap. */
  needsPermission: boolean;
  /** Ask for it. Must be called from a real user gesture, or iOS refuses. */
  requestPermission: () => void;
  /** On/off. The first enable on iOS is also the permission gesture. */
  toggleMotion: () => void;
};

const NO_SUBSCRIPTION = () => () => {};

/**
 * The lean of a card held in the hand, from the phone's own orientation.
 *
 * On a touch screen there is no pointer to follow, so a foil card sat
 * completely still — the effect that exists to be played with could not be.
 * Tilting the phone is the gesture people already make with a real card.
 *
 * Nothing happens on a device without the sensor, which is every desktop, so
 * the pointer path is left alone there rather than competing with it.
 *
 * The sensor itself is read once for the whole page — see
 * `deviceOrientationStore`. `maxTilt` stays per caller, because how far a card
 * leans is a property of that card, not of the phone.
 */
export function useDeviceTilt(maxTilt: number, enabled = true): DeviceTilt {
  const subscribe = useCallback(
    (onChange: () => void) =>
      enabled ? subscribeToDeviceOrientation(onChange) : NO_SUBSCRIPTION(),
    [enabled],
  );

  const snapshot = useSyncExternalStore(
    subscribe,
    getOrientationSnapshot,
    // No sensor during the server render, so the markup matches on arrival.
    () => null,
  );

  /**
   * Whether this platform gates the sensor. Read through the store because a tap
   * on any card's prompt grants it for all of them.
   */
  const gated = useSyncExternalStore(
    subscribe,
    orientationPermissionPending,
    () => false,
  );
  const available = useSyncExternalStore(
    subscribe,
    orientationTiltAvailable,
    () => false,
  );
  const active = useSyncExternalStore(
    subscribe,
    isOrientationMotionEnabled,
    () => false,
  );

  const lean = useMemo(
    () =>
      enabled && active && snapshot
        ? leanFromGravity(snapshot.gravity, snapshot.baseline, maxTilt)
        : null,
    [enabled, active, snapshot, maxTilt],
  );

  return {
    lean,
    turn: (enabled && active && snapshot?.turn) || null,
    acceleration: (enabled && active && snapshot?.acceleration) || null,
    available: enabled && available,
    active: enabled && active,
    needsPermission: enabled && gated,
    requestPermission: requestOrientationPermission,
    toggleMotion: toggleOrientationMotion,
  };
}
