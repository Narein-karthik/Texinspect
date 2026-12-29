import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { isStoredPhoto, readPhoto } from '../../services/firebase/photoStorage';

export function EvidenceImage({ src, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [image, setImage] = useState<{ path: string; url?: string }>();
  const [attempt, setAttempt] = useState(0);
  const remote = !!src && isStoredPhoto(src);
  useEffect(() => {
    if (!remote) {
      setImage(undefined);
      return;
    }
    let active = true;
    let url: string;
    readPhoto(src).then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setImage({ path: src, url });
    }).catch(() => { if (active) setImage({ path: src }); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, remote, attempt]);

  if (!remote) return <img {...props} src={src} />;
  if (!image || image.path !== src) return <span data-photo-pending role="status">Loading photo…</span>;
  if (!image.url) return (
    <button data-photo-pending type="button" onClick={() => { setImage(undefined); setAttempt(n => n + 1); }}>
      Retry photo
    </button>
  );
  return <img {...props} src={image.url} loading="eager" onError={() => setImage({ path: src })} />;
}
