import { useEffect, useRef, useState } from 'react';
import type { CharacterLikeness } from '@naija-life/shared';
import { checkPhoto } from './provider';

type Props = { value: CharacterLikeness; onChange: (v:CharacterLikeness) => void; busy: (v:boolean) => void };

/** Only coarse shape ratios leave this function. No image or landmark cloud is stored. */
export async function scanFace(file: File): Promise<CharacterLikeness> {
  const check = await checkPhoto(file);
  if (!check.ok) throw new Error(check.message);
  const { FaceLandmarker } = await import('@mediapipe/tasks-vision');
  const root = '/models/vision/vision_wasm_nosimd_internal';
  const detector = await FaceLandmarker.createFromOptions({
    wasmLoaderPath: root + '.js', wasmBinaryPath: root + '.wasm',
  }, { baseOptions: {modelAssetPath:'/models/face_landmarker.task', delegate:'CPU'}, runningMode:'IMAGE', numFaces:2 });
  try {
    const scale = Math.min(1, 1024 / Math.max(check.width, check.height));
    const frame = await createImageBitmap(file, { resizeWidth: Math.round(check.width * scale), resizeHeight: Math.round(check.height * scale) });
    try {
      const faces = detector.detect(frame).faceLandmarks;
      if (faces.length !== 1) throw new Error('Use a clear, well-lit photo with just your face.');
      const points = faces[0];
      const distance = (a:number,b:number) => Math.hypot((points[a].x-points[b].x)*frame.width,(points[a].y-points[b].y)*frame.height);
      const width = distance(234,454), height = distance(10,152);
      if (width < 90 || height < 110 || Math.abs(distance(1,234)-distance(1,454)) > width*.23)
        throw new Error('Move closer and look straight at the camera.');
      const ratio = (v:number,base:number) => +Math.min(1.17,Math.max(.83,v/base)).toFixed(3);
      return { mode:'photo', status:'generated', features: {
        width:ratio(width/height,.79), jaw:ratio(distance(172,397)/width,.82),
        eyes:ratio(distance(33,263)/width,.66), nose:ratio(distance(98,327)/width,.25),
        mouth:ratio(distance(61,291)/width,.36), chin:ratio(distance(17,152)/height,.19),
      }};
    } finally { frame.close(); }
  } finally { detector.close(); }
}

export function FacePhotoStep({ value, onChange, busy }: Props) {
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [camera, setCamera] = useState<'closed' | 'opening' | 'preview'>('closed');
  const [canCapture, setCanCapture] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const cameraRequest = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const preview = useRef<HTMLVideoElement>(null);

  function stopStream() {
    cameraRequest.current++;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (preview.current) preview.current.srcObject = null;
  }

  function closeCamera() {
    stopStream();
    setCamera('closed');
    setCanCapture(false);
  }

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      stopStream();
    };
  }, []);

  useEffect(() => {
    if (camera === 'closed') return;
    function onVisibility() {
      if (document.visibilityState === 'hidden') closeCamera();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [camera]);

  useEffect(() => {
    if (camera === 'preview' && preview.current && stream.current) {
      preview.current.srcObject = stream.current;
    }
  }, [camera]);

  async function openCamera() {
    if (!consent || loading || camera !== 'closed') return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(window.isSecureContext
        ? 'This browser cannot open a live camera.'
        : 'Open the game over HTTPS or on localhost to use the camera.');
      return;
    }
    const request = ++cameraRequest.current;
    setCamera('opening');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'user' }, width: { ideal: 960 }, height: { ideal: 720 } },
      });
      if (!active.current || request !== cameraRequest.current) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = media;
      media.getVideoTracks().forEach(track => {
        track.onended = () => {
          if (request !== cameraRequest.current) return;
          closeCamera();
          setError('The camera was disconnected.');
        };
      });
      setCamera('preview');
    } catch (err) {
      if (!active.current || request !== cameraRequest.current) return;
      closeCamera();
      const name = err instanceof DOMException ? err.name : '';
      setError(name === 'NotAllowedError'
        ? 'Allow camera access in your browser or device settings, then try again.'
        : name === 'NotFoundError' ? 'No camera was found.' : 'The camera could not start. Close other apps using it and try again.');
    }
  }

  async function scan(image: () => Promise<File>) {
    if (!consent || loading) return;
    busy(true);
    setLoading(true);
    setError('');
    try {
      const result = await scanFace(await image());
      if (active.current) onChange(result);
    } catch (err) {
      if (active.current) setError(err instanceof Error ? err.message : 'Unable to scan. Please try again.');
    } finally {
      if (active.current) { busy(false); setLoading(false); }
    }
  }

  function capture() {
    const video = preview.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    const frame = document.createElement('canvas');
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
    frame.width = Math.round(video.videoWidth * scale);
    frame.height = Math.round(video.videoHeight * scale);
    const context = frame.getContext('2d');
    if (!context) { setError('That camera frame could not be captured.'); return; }
    context.drawImage(video, 0, 0, frame.width, frame.height);
    closeCamera();
    void scan(() => new Promise<File>((resolve, reject) => {
      frame.toBlob(blob => {
        frame.width = 0;
        frame.height = 0;
        if (blob) resolve(new File([blob], 'selfie.jpg', { type: 'image/jpeg' }));
        else reject(new Error('That camera frame could not be captured.'));
      }, 'image/jpeg', .9);
    }));
  }

  return <section className="selfie-step">
    <h3>Make it look like you</h3>
    <p>Your photo stays on this device. Only six face proportions are saved to your profile.</p>
    <label><input type="checkbox" disabled={loading} checked={consent} onChange={event => {
      setConsent(event.target.checked);
      if (!event.target.checked) closeCamera();
    }} /> I agree to scan my own face.</label>
    {consent && camera === 'closed' && <div className="creator-grid-2">
      <button type="button" className="creator-choice" disabled={loading} onClick={() => void openCamera()}>Take selfie</button>
      <label className="creator-choice">Choose photo
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={loading} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void scan(async () => file);
        }} />
      </label>
    </div>}
    {camera === 'preview' && <video ref={preview} className="selfie-preview" aria-label="Live selfie preview" autoPlay muted playsInline onPlaying={() => setCanCapture(true)} />}
    {camera !== 'closed' && <div className="creator-grid-2">
      {camera === 'preview' && <button type="button" className="creator-choice" disabled={!canCapture || loading} onClick={capture}>Capture selfie</button>}
      <button type="button" className="creator-choice" onClick={closeCamera}>Close camera</button>
    </div>}
    <p role="status">{loading ? 'Scanning your face?' : error || (camera === 'opening' ? 'Waiting for camera access?' : camera === 'preview' ? 'Look straight at the camera.' : value.features ? 'Face shape applied.' : 'Optional. You can keep the original face.')}</p>
    {value.features && <button type="button" disabled={loading} className="creator-choice" onClick={() => onChange({ mode: 'preset', status: 'none' })}>Remove scan</button>}
  </section>;
}
