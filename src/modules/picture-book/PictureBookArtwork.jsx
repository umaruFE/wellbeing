import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bookFont, drawIllustration } from './pageLettering.mjs';

async function loadIllustration(src, signal) {
  const url = new URL(src, window.location.href);
  const image = new Image();
  const remote = /^https?:$/.test(url.protocol) && url.origin !== window.location.origin;
  if (remote) image.crossOrigin = 'anonymous';
  image.src = src;
  try {
    await image.decode();
  } catch (error) {
    if (!remote || signal.aborted) throw error;
    // Use the existing authenticated media export route for CDN images that
    // are visible to an <img> but cannot be directly exported from canvas.
    try {
      const token = localStorage.getItem('token');
      const result = await fetch('/api/media/export?url=' + encodeURIComponent(url.href), {
        signal, headers: token ? { Authorization: 'Bearer ' + token } : {},
      });
      if (!result.ok) throw error;
      const local = URL.createObjectURL(await result.blob());
      try {
        image.src = local;
        await image.decode();
      } finally {
        URL.revokeObjectURL(local);
      }
    } catch (proxyError) {
      if (signal.aborted) throw proxyError;
      // Browsers can still paint the picture AND the English when the CDN
      // permits display only. Never read or export pixels from that canvas.
      const preview = new Image();
      preview.src = src;
      await preview.decode();
      return { image: preview, previewOnly: true };
    }
  }
  return { image, previewOnly: false };
}

export function PictureBookArtwork({ src, text, position, canvasRef, onError, onReady, onPreviewOnly, label }) {
  const ref = useRef(null);
  const [asset, setAsset] = useState(null);
  const [failure, setFailure] = useState('');
  const target = canvasRef || ref;
  useEffect(() => {
    const request = new AbortController();
    const font = document.fonts?.load('900 50px ' + bookFont).catch(() => {});
    Promise.all([loadIllustration(src, request.signal), font]).then(([result]) => {
      if (!request.signal.aborted) setAsset({src, ...result});
    }).catch(() => {
      if (!request.signal.aborted) setFailure(src);
    });
    return () => request.abort();
  }, [src]);

  useLayoutEffect(() => {
    if (asset?.src !== src || !target.current) return;
    drawIllustration(target.current, asset.image, text, position);
    if (asset.previewOnly) onPreviewOnly?.(src);
    else onReady?.(src);
  }, [asset, src, text, position, target, onReady, onPreviewOnly]);

  useEffect(() => {
    if (failure === src) onError?.(src);
  }, [failure, src, onError]);

  return <canvas width="0" height="0" className="pbv2-lettered-page" role="img" aria-label={text || label} ref={target} />;
}
