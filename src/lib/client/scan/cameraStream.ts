/**
 * Own one camera request and the tracks it acquires, even if the request
 * resolves after the viewfinder closes.
 */
export function startCameraStream(
  video: HTMLVideoElement,
  constraints: MediaStreamConstraints,
  onReady: (stream: MediaStream) => void,
  onError: (error: unknown) => void,
): () => void {
  let stopped = false;
  let stream: MediaStream | null = null;

  const stop = () => {
    stopped = true;
    if (!stream) return;
    if (video.srcObject === stream) video.srcObject = null;
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  };

  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (stopped) {
        stop();
        return;
      }

      video.srcObject = stream;
      await video.play();
    } catch (error) {
      if (!stopped) {
        stop();
        onError(error);
      }
      return;
    }

    if (!stopped) onReady(stream);
  })();

  return stop;
}
