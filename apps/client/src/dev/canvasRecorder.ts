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

/**
 * Dev-only tab recorder (HUD included): records the current tab via getDisplayMedia
 * until window.__stopTabRecording() is called, then saves it via the dev server.
 * Must be started from a real user click (browser rule).
 */
let stopTab: (() => Promise<string>) | null = null;

export async function startTabRecording(name: string): Promise<void> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: false,
    preferCurrentTab: true,
  } as DisplayMediaStreamOptions & { preferCurrentTab: boolean });
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(500);
  stopTab = async () => {
    recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
    await stopped;
    const res = await fetch(`/api/save-recording?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Blob(chunks, { type: 'video/webm' }) });
    stopTab = null;
    return (await res.json()).path as string;
  };
}

if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('recordTab')) {
  const w = window as unknown as { __stopTabRecording?: () => Promise<string>; __recordingState?: string };
  w.__stopTabRecording = () => (stopTab ? stopTab() : Promise.resolve('not recording'));
  const button = document.createElement('button');
  button.textContent = '● Record tab';
  button.style.cssText = 'position:fixed;left:6px;top:50%;z-index:99999;padding:4px 8px;font-size:11px;opacity:0.85';
  button.onclick = async () => {
    try {
      await startTabRecording(new URLSearchParams(window.location.search).get('recordTab') || 'session_hud');
      w.__recordingState = 'recording';
      button.remove();
    } catch (err) {
      w.__recordingState = 'ERROR ' + String(err);
      button.textContent = 'capture blocked';
    }
  };
  document.body.appendChild(button);
}
