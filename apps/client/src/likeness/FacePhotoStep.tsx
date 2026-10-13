import React, { useEffect, useRef, useState } from 'react';
import type { BodyTypeId, CharacterLikeness } from '@naija-life/shared';
import { checkPhoto, getLikenessProvider } from './provider';

interface FacePhotoStepProps {
  bodyTypeId: BodyTypeId;
  onLikenessChange: (likeness: CharacterLikeness) => void;
}

interface Photo {
  file: File;
  url: string;
  width: number;
  height: number;
}

/**
 * Optional face photo for a personalised likeness. Consent comes first; the photo
 * stays in memory on this device (object URL) and is dropped on Remove, on leaving
 * the creator, or on reload. Generation goes through the provider adapter, which
 * reports "unavailable" while no provider is connected.
 */
export const FacePhotoStep: React.FC<FacePhotoStepProps> = ({ bodyTypeId, onLikenessChange }) => {
  const [consent, setConsent] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genMessage, setGenMessage] = useState<string | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const lastSource = useRef<'camera' | 'upload'>('camera');
  const photoRef = useRef<Photo | null>(null);
  photoRef.current = photo;

  const provider = getLikenessProvider();
  const providerStatus = provider.status();

  // Release the photo when the step unmounts (leaving the creator discards it).
  useEffect(() => () => {
    if (photoRef.current) URL.revokeObjectURL(photoRef.current.url);
  }, []);

  const open = (source: 'camera' | 'upload') => {
    if (!consent) return;
    lastSource.current = source;
    setError(null);
    (source === 'camera' ? cameraInput : uploadInput).current?.click();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again on retry
    if (!file) return;
    setChecking(true);
    setError(null);
    setGenMessage(null);
    const result = await checkPhoto(file);
    setChecking(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ file, url: URL.createObjectURL(file), width: result.width, height: result.height });
    onLikenessChange({ mode: 'photo', status: 'photo_only' });
  };

  const remove = () => {
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
    setError(null);
    setGenMessage(null);
    onLikenessChange({ mode: 'photo', status: 'none' });
  };

  const generate = async () => {
    if (!photo) return;
    const result = await provider.generate(photo.file, bodyTypeId);
    // Only a real provider result may mark the likeness as generated.
    if (result.ok) {
      setGenMessage('Likeness generated.');
      onLikenessChange({ mode: 'photo', status: 'generated', generatedAvatarId: result.avatarId });
    } else {
      setGenMessage(result.message);
    }
  };

  return (
    <div className="creator-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className={`creator-status ${providerStatus.available ? 'ok' : 'warn'}`} role="status">
        {providerStatus.available
          ? `Likeness provider: ${providerStatus.name}`
          : `${providerStatus.reason} You can still add a photo now, or use the preset appearance.`}
      </div>

      <label className="creator-consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          I agree to use a photo of my own face to try to build an in-game likeness. In this demo the photo
          stays on this device and is never uploaded. I can remove it at any time.{' '}
          <strong>This is not identity or age verification.</strong>
        </span>
      </label>

      <input ref={cameraInput} type="file" accept="image/*" capture="user" hidden onChange={onFile} />
      <input ref={uploadInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onFile} />

      {!photo && (
        <div className="creator-row">
          <button type="button" className="btn-primary creator-btn" disabled={!consent || checking} onClick={() => open('camera')}>
            📷 Take photo
          </button>
          <button type="button" className="btn-secondary creator-btn" disabled={!consent || checking} onClick={() => open('upload')}>
            ⬆ Upload photo
          </button>
        </div>
      )}
      {!consent && !photo && <div className="creator-hint">Tick the consent box to take or upload a photo.</div>}
      {checking && <div className="creator-hint">Checking photo…</div>}

      {error && (
        <div className="creator-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary creator-btn" onClick={() => open(lastSource.current)}>
            Retry
          </button>
        </div>
      )}

      {photo && (
        <div className="creator-photo">
          <img src={photo.url} alt="Your face photo preview" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
            <div className="creator-hint">
              {photo.width}×{photo.height} · kept on this device only
            </div>
            <div className="creator-row">
              <button type="button" className="btn-secondary creator-btn" onClick={() => open('camera')}>
                Replace (camera)
              </button>
              <button type="button" className="btn-secondary creator-btn" onClick={() => open('upload')}>
                Replace (file)
              </button>
              <button type="button" className="btn-secondary creator-btn danger" onClick={remove}>
                Remove photo
              </button>
            </div>
            <button
              type="button"
              className="btn-primary creator-btn"
              disabled={!providerStatus.available}
              onClick={generate}
              title={providerStatus.available ? undefined : providerStatus.reason}
            >
              {providerStatus.available ? 'Generate likeness' : 'Generate likeness (unavailable)'}
            </button>
            {genMessage && <div className="creator-hint">{genMessage}</div>}
          </div>
        </div>
      )}
    </div>
  );
};
