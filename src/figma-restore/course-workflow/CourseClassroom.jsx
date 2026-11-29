import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { PageLoading } from '../../components/PageLoading';
import { getDisplayCourseTitle } from '../courseImages';
import { courseTeachingPages } from '../../../api/src/lib/course/course-teaching.mjs';
import { LayerContent } from './ppt/PptCanvas';
import { fitLayerToSlide, PPT_SLIDE_HEIGHT, PPT_SLIDE_WIDTH } from './ppt/pptData';
import { resolvePptMediaUrl } from './ppt/pptMediaUrl';
import './CourseClassroom.css';

function Slide({ slide }) {
  const { t } = useTranslation();
  const viewport = useRef(null);
  const [scale, setScale] = useState(1);
  const layers = useMemo(() => slide.layers.map(layer => fitLayerToSlide(layer)), [slide]);
  const [imagesLoading, setImagesLoading] = useState(() => Boolean(slide.backgroundImage || layers.some(layer => !['text', 'video', 'audio'].includes(layer.type) && layer.url)));
  const [imageFailed, setImageFailed] = useState(false);
  useLayoutEffect(() => {
    let active = true;
    const images = [...viewport.current.querySelectorAll('img')];
    if (slide.backgroundImage) {
      const background = new Image();
      background.src = resolvePptMediaUrl(slide.backgroundImage);
      images.push(background);
    }
    if (!images.length) return;
    Promise.allSettled(images.map(img => img.decode())).then(results => {
      if (!active) return;
      setImagesLoading(false);
      setImageFailed(results.some(result => result.status === 'rejected'));
    });
    return () => { active = false; };
  }, [slide]);
  useLayoutEffect(() => {
    const element = viewport.current;
    const fit = () => setScale(element.clientWidth / PPT_SLIDE_WIDTH);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={viewport} className="fr-class-slide">
      <div className="fr-class-slide-content" style={{
        width: PPT_SLIDE_WIDTH, height: PPT_SLIDE_HEIGHT, transform: `scale(${scale})`,
        backgroundColor: slide.background || 'white',
        backgroundImage: slide.backgroundImage ? `url("${resolvePptMediaUrl(slide.backgroundImage)}")` : undefined,
        backgroundSize: slide.backgroundSize || 'cover', backgroundPosition: slide.backgroundPosition || 'center',
        backgroundRepeat: slide.backgroundRepeat || 'no-repeat',
      }}>
        {layers.map((layer, i) => (
          <div key={layer.id || i} style={{
            position: 'absolute', left: layer.x, top: layer.y, width: layer.width, height: layer.height,
            transform: `rotate(${layer.rotation || 0}deg)`,
          }}>
            <LayerContent layer={layer} t={t} playback />
          </div>
        ))}
      </div>
      {imagesLoading && <div className="fr-class-loading"><PageLoading /></div>}
      {imageFailed && <span className="fr-class-media-error" role="status">{t('pictureBook.illustrationUnavailable')}</span>}
    </div>
  );
}

export function CourseClassroom({ course, pages: preparedPages, onExit }) {
  const { t } = useTranslation();
  const pages = useMemo(() => preparedPages || courseTeachingPages(course), [course, preparedPages]);
  const [index, setIndex] = useState(0);
  const page = pages[index];
  const exit = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    exit.current?.focus();
    return () => { if (previousFocus?.isConnected) previousFocus.focus(); };
  }, []);
  useEffect(() => {
    const keyDown = event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') { event.preventDefault(); onExit(); return; }
      if (event.target.closest?.('video,audio,input,textarea,select')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        setIndex(i => Math.max(0, Math.min(pages.length - 1, i + (event.key === 'ArrowRight' ? 1 : -1))));
      }
    };
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, [onExit, pages.length]);

  return (
    <section className="fr-classroom" aria-label={t('pictureBook.startTeaching')}>
      <header className="fr-class-toolbar">
        <button ref={exit} type="button" data-wb-button="secondary" onClick={onExit}>
          <ArrowLeft size={16} aria-hidden="true" />{t('pictureBook.exitTeaching')}
        </button>
        <h1>{getDisplayCourseTitle(course, t('course.newCourse'))}</h1>
      </header>
      {page ? <>
        <main key={index} className="fr-class-stage">
          {page.slide ? <Slide slide={page.slide} /> : <article className="fr-class-notes">
            <h2>{page.titleKey ? t(page.titleKey) : page.title}</h2>
            {page.text && <p>{page.text}</p>}
            {page.sections?.map(([label, body]) => <section key={label}><h3>{t(label)}</h3><p>{body}</p></section>)}
          </article>}
        </main>
        <footer className="fr-class-controls">
          <button type="button" data-wb-button="secondary" aria-label={t('pictureBook.previousPage')} disabled={index === 0} onClick={() => setIndex(index - 1)}><ChevronLeft size={18} /></button>
          <span role="status">{index + 1} / {pages.length}</span>
          <button type="button" data-wb-button="secondary" aria-label={t('pictureBook.nextPage')} disabled={index >= pages.length - 1} onClick={() => setIndex(index + 1)}><ChevronRight size={18} /></button>
        </footer>
      </> : <p className="wb-library-empty" role="status">{t('lesson.noData')}</p>}
    </section>
  );
}
