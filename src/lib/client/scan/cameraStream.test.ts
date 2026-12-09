import { afterEach, describe, expect, it, vi } from "vitest";

import { startCameraStream } from "./cameraStream";

const constraints = { audio: false, video: true };

function fakeStream() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { stream, stop };
}

function fakeCamera() {
  const getUserMedia = vi.fn<() => Promise<MediaStream>>();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const play = vi.fn().mockResolvedValue(undefined);
  const video = { srcObject: null, play } as unknown as HTMLVideoElement;
  const onReady = vi.fn();
  const onError = vi.fn();
  return { getUserMedia, play, video, onReady, onError };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("startCameraStream", () => {
  it("binds the acquired stream and releases its tracks exactly once", async () => {
    const camera = fakeCamera();
    const { stream, stop } = fakeStream();
    camera.getUserMedia.mockResolvedValue(stream);
    const close = startCameraStream(
      camera.video,
      constraints,
      camera.onReady,
      camera.onError,
    );

    await vi.waitFor(() => expect(camera.onReady).toHaveBeenCalledWith(stream));
    expect(camera.getUserMedia).toHaveBeenCalledWith(constraints);
    expect(camera.video.srcObject).toBe(stream);
    close();
    close();
    expect(camera.video.srcObject).toBeNull();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(camera.onError).not.toHaveBeenCalled();
  });

  it("stops a late stream without replacing the preview of a reopened scanner", async () => {
    const camera = fakeCamera();
    const late = Promise.withResolvers<MediaStream>();
    const old = fakeStream();
    const current = fakeStream();
    camera.getUserMedia
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(current.stream);
    const closeOld = startCameraStream(
      camera.video,
      constraints,
      camera.onReady,
      camera.onError,
    );
    closeOld();
    const closeCurrent = startCameraStream(
      camera.video,
      constraints,
      camera.onReady,
      camera.onError,
    );
    await vi.waitFor(() =>
      expect(camera.onReady).toHaveBeenCalledWith(current.stream),
    );
    late.resolve(old.stream);
    await late.promise;

    expect(old.stop).toHaveBeenCalledTimes(1);
    expect(current.stop).not.toHaveBeenCalled();
    expect(camera.video.srcObject).toBe(current.stream);
    expect(camera.play).toHaveBeenCalledTimes(1);
    expect(camera.onReady).toHaveBeenCalledTimes(1);
    closeCurrent();
  });

  it.each(["resolved", "rejected"] as const)(
    "ignores playback that %s after the scanner closes",
    async (result) => {
      const camera = fakeCamera();
      const playback = Promise.withResolvers<void>();
      const { stream, stop } = fakeStream();
      camera.getUserMedia.mockResolvedValue(stream);
      camera.play.mockReturnValue(playback.promise);
      const close = startCameraStream(
        camera.video,
        constraints,
        camera.onReady,
        camera.onError,
      );
      await vi.waitFor(() => expect(camera.play).toHaveBeenCalled());
      close();
      if (result === "resolved") playback.resolve();
      else playback.reject(new DOMException("Playback aborted", "AbortError"));
      await playback.promise.catch(() => {});

      expect(stop).toHaveBeenCalledTimes(1);
      expect(camera.video.srcObject).toBeNull();
      expect(camera.onReady).not.toHaveBeenCalled();
      expect(camera.onError).not.toHaveBeenCalled();
    },
  );

  it("releases the acquired tracks if active playback fails", async () => {
    const camera = fakeCamera();
    const { stream, stop } = fakeStream();
    const error = new DOMException("Playback failed", "NotAllowedError");
    camera.getUserMedia.mockResolvedValue(stream);
    camera.play.mockRejectedValue(error);
    const close = startCameraStream(
      camera.video,
      constraints,
      camera.onReady,
      camera.onError,
    );

    await vi.waitFor(() => expect(camera.onError).toHaveBeenCalledWith(error));
    expect(camera.onReady).not.toHaveBeenCalled();
    expect(camera.video.srcObject).toBeNull();
    close();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
