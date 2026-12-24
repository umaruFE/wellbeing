import React from 'react';
import { PictureBookArtwork } from './PictureBookArtwork';
import { pageDisplay } from './pictureBookPages';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function PictureBookPresentation({ pages, title, music, trigger, onExit }) {
  const { t } = useTranslation();
  const screenRef = React.useRef(null);
  const audioRef = React.useRef(null);
  const [index, setIndex] = React.useState(0);
  const [failedImage, setFailedImage] = React.useState('');
  const [musicError, setMusicError] = React.useState(false);
  const page = pages[index];

  React.useLayoutEffect(() => {
    const background = document.getElementById('root');
    const wasInert = background?.inert;
    const previousOverflow = document.body.style.overflow;
    if (background) background.inert = true;
    document.body.style.overflow = 'hidden';
    screenRef.current?.focus({preventScroll:true});
    const audio = audioRef.current;
    if (audio) {
      audio.volume = 0.35;
      audio.play().catch(() => { /* Manual playback remains available. */ });
    }
    return () => {
      audio?.pause();
      if (background) background.inert = wasInert;
      document.body.style.overflow = previousOverflow;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);

  const turnPage = delta => setIndex(current => Math.max(0, Math.min(pages.length - 1, current + delta)));
  const handleKey = event => {
    if (event.key === 'Escape') { event.preventDefault(); onExit(); return; }
    if (event.target === audioRef.current || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    turnPage(event.key === 'ArrowLeft' ? -1 : 1);
  };
  const { showImage, failed, caption, alt } = pageDisplay(page, failedImage);

  return createPortal(
    <main ref={screenRef} className="picture-book-studio-v2 pbv2-presentation" tabIndex={-1}
      aria-labelledby="pbv2-teaching-title" onKeyDown={handleKey}>
      <header className="pbv2-presentation-header">
        <h2 id="pbv2-teaching-title">{title}</h2>
        <button type="button" data-wb-button="secondary" onClick={onExit}>
          <X size={16} aria-hidden="true" />{t('pictureBook.exitTeaching')}
        </button>
      </header>
      <figure className={`pbv2-presentation-page${showImage ? '' : ' text-only'}`}>
        {showImage && (page.textPosition ? (
          <PictureBookArtwork key={page.image} src={page.image} text={page.text} position={page.textPosition}
            label={t('pictureBook.pageNumber', {page:index+1})} onError={setFailedImage} />
        ) : <img key={page.image} src={page.image} alt={alt || t('pictureBook.pageNumber', { page: index + 1 })}
          onError={() => setFailedImage(page.image)} />)}
        {failed && <div className="pbv2-presentation-unavailable">
          <span role="status">{t('pictureBook.illustrationUnavailable')}</span>
          <button type="button" data-wb-button="quiet" onClick={() => setFailedImage('')}>{t('common.retry')}</button>
        </div>}
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
      <footer className="pbv2-presentation-footer">
        <div className="pbv2-presentation-pagination">
          <button type="button" data-wb-button="secondary" disabled={index === 0} onClick={() => turnPage(-1)} aria-label={t('pictureBook.previousPage')}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <span role="status" aria-live="polite" aria-atomic="true">{index + 1} / {pages.length}</span>
          <button type="button" data-wb-button="secondary" disabled={index === pages.length - 1} onClick={() => turnPage(1)} aria-label={t('pictureBook.nextPage')}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
        {music?.url && <div className="pbv2-presentation-music">
          <span>{musicError ? t('pictureBook.musicUnavailable') : music.name || t('pictureBook.bgmFallback')}</span>
          <audio ref={audioRef} src={music.url} controls loop aria-label={music.name || t('pictureBook.bgmFallback')}
            onError={() => setMusicError(true)} onCanPlay={() => setMusicError(false)} />
        </div>}
      </footer>
    </main>, document.body
  );
}
