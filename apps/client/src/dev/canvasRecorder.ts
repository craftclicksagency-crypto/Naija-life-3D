/**
 * Dev-only canvas recorder. Captures a WebGL canvas with MediaRecorder and
 * posts the WebM to the Vite dev server (/api/save-recording), which writes it
 * under docs/recordings/. Exposed as window.__recordCanvas for automation.
 */
export async function recordCanvas(seconds: number, name: string, canvas?: HTMLCanvasElement | null): Promise<string> {
  const target = canvas ?? document.querySelector('canvas');
  if (!target) throw new Error('No canvas to record');
  const stream = target.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(250);
  await new Promise((r) => setTimeout(r, seconds * 1000));
  recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: 'video/webm' });
  const res = await fetch(`/api/save-recording?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  const json = await res.json();
  return json.path as string;
}

if (import.meta.env.DEV) {
  (window as unknown as { __recordCanvas: typeof recordCanvas }).__recordCanvas = recordCanvas;
}
