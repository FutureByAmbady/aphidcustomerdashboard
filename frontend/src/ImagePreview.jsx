import { useEffect, useState } from 'react';

export function ImageFrame({ detection, large = false }) {
  const [failed, setFailed] = useState([]);
  // A refreshed metadata record can retry a preview whose background upload was pending.
  useEffect(() => setFailed([]), [detection]);
  const preferred = detection?.result_thumbnail_url || detection?.thumbnail_url;
  // A missing result thumbnail may use the original thumbnail, never full size.
  const imageUrl = failed.includes(preferred) && detection?.thumbnail_url !== preferred
    ? detection?.thumbnail_url : preferred;
  const resultUrl = detection?.result_image_url;
  const label = resultUrl ? 'Detection result thumbnail' : 'Original image thumbnail';
  if (!imageUrl || failed.includes(imageUrl)) return <div className={`image-frame unavailable ${large ? 'large' : ''}`}>Preview unavailable{resultUrl && <span> — use View result to open the result image</span>}</div>;
  return <div className={`image-frame ${large ? 'large' : ''}`}><img src={imageUrl} alt={label} loading="lazy" decoding="async" onError={() => setFailed(current => [...current, imageUrl])} /></div>;
}

export function ImageLinks({ detection, compact = false }) {
  if (!detection?.result_image_url) return null;
  return (
    <div className={`image-links ${compact ? 'compact' : ''}`}>
      <a
        className={compact ? 'view-link' : 'primary-button'}
        href={detection.result_image_url}
        target="_blank"
        rel="noreferrer"
        aria-label="View result"
      >
        View result
      </a>
    </div>
  );
}
