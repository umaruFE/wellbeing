import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Pause, Play, RotateCcw } from 'lucide-react';
import { ContentTabs, ContentTabPanel } from '../../components/LibraryControls';
import { PageLoading } from '../../components/PageLoading';
import './YogaMotionLibrary.css';

const characterName = id => id.slice(0,1).toUpperCase() + id.slice(1);
const initialPose = 'tree';

function Frame({ clip, frame, label }) {
  return (
    <svg viewBox="0 0 240 218" aria-label={label} role={label ? 'img' : undefined} aria-hidden={!label}>
      <use href={clip.url + '&playback=hold#f' + frame} />
    </svg>
  );
}

function MotionPlayer({ clip }) {
  const { t, i18n } = useTranslation();
  const english = i18n.language?.startsWith('en');
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const heldFrame = Math.round((clip.frameCount - 1) * .52);
  const [position, setPosition] = useState(() => playing ? 0 : heldFrame);
  const progress = useRef(position);
  const [speed, setSpeed] = useState(1);
  const fps = clip.frameCount * 1000 / clip.durationMs;
  useEffect(() => {
    if (!playing) return;
    const started = performance.now(), from = progress.current;
    let raf;
    function tick(now) {
      progress.current = Math.min(heldFrame, from + (now - started) * fps * speed / 1000);
      setPosition(Math.floor(progress.current));
      if (progress.current >= heldFrame) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, heldFrame, speed, fps]);
  function seek(frame) {
    setPlaying(false);
    progress.current = frame;
    setPosition(frame);
  }
  return (
    <article className="ym-player">
      <div className="ym-pose-heading">
        <div><h2>{english ? clip.english || clip.name : clip.name}</h2>{!english && <span lang="en">{clip.english}</span>}</div>
        <a data-wb-button="quiet" data-wb-size="sm" href={clip.url + '&playback=hold'} download={clip.characterId + '-' + clip.poseId + '.svg'}><Download size={15} />{t('motionLibrary.download')}</a>
      </div>
      <div className="ym-stage">
        <Frame clip={clip} frame={position} label={characterName(clip.characterId) + ' · ' + (english ? clip.english || clip.name : clip.name)} />
      </div>
      <div className="ym-playback">
        <button type="button" data-wb-button="primary" onClick={() => { if (!playing && position === heldFrame) seek(0); setPlaying(!playing); }} aria-label={playing ? t('motionLibrary.pause') : t('motionLibrary.play')}>{playing ? <Pause size={16} /> : <Play size={16} />}{playing ? t('common.pause') : t('common.play')}</button>
        <button type="button" data-wb-button="quiet" aria-label={t('motionLibrary.first')} title={t('motionLibrary.first')} onClick={() => seek(0)}><RotateCcw size={16} /></button>
        <input type="range" aria-label={t('motionLibrary.position')} min="0" max={heldFrame} value={position} onInput={e => seek(e.currentTarget.valueAsNumber)} />
        <span className="ym-time">{(position / fps).toFixed(1)} / {(heldFrame / fps).toFixed(1)} s</span>
        <select aria-label={t('motionLibrary.speed')} value={speed} onChange={e => setSpeed(Number(e.target.value))}><option value={.5}>0.5×</option><option value={1}>1×</option></select>
      </div>
      <div className="ym-notes"><strong>{t('motionLibrary.notes')}</strong><p>{clip.teacher && t(`motionLibrary.teacherCues.${clip.teacher}`, { defaultValue: clip.teacher })}</p><div lang="en">{clip.instruction}</div></div>
    </article>
  );
}

export function YogaMotionLibrary() {
  const { t, i18n } = useTranslation();
  const english = i18n.language?.startsWith('en');
  const [clips, setClips] = useState(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [character, setCharacter] = useState('poppy'), [pose, setPose] = useState(initialPose);
  useEffect(() => {
    const abort = new AbortController();
    setError('');
    fetch('/api/yoga-motions', {signal:abort.signal}).then(async response => {
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.data) || !body.data.length) throw Error(body.error || 'motionLibrary.empty');
      setClips(body.data);
    }).catch(e => { if (!abort.signal.aborted) setError(e.message || 'motionLibrary.loadFailed'); });
    return () => abort.abort();
  }, [attempt]);
  const roles = [...new Set((clips || []).map(c => c.characterId))];
  const currentRole = roles.includes(character) ? character : roles[0];
  const choices = (clips || []).filter(c => c.characterId === currentRole);
  const selected = choices.find(c => c.poseId === pose) || choices[0];

  return (
    <main className="ym-library">
      <Link to="/workshop/interactive-yoga" className="ym-back"><ArrowLeft size={15} />{t('sidebar.interactiveYoga')}</Link>
      <header className="ym-heading"><h1>{t('motionLibrary.title')}</h1>{clips && <span>{t('motionLibrary.counts', { roles: roles.length, clips: clips.length })}</span>}</header>
      {error ? <div className="ym-error" role="alert">{t(error, { defaultValue: error })}<button data-wb-button="secondary" onClick={() => setAttempt(attempt + 1)}>{t('motionLibrary.reload')}</button></div> : !clips ? <PageLoading label={t('motionLibrary.loading')} /> : <>
        <ContentTabs group="yoga-role" label={t('motionLibrary.role')} items={roles.map(value => ({value, label:characterName(value)}))} value={currentRole} onChange={setCharacter} />
        <ContentTabPanel className="ym-workspace" group="yoga-role" value={currentRole}>
          <section className="ym-choices" aria-label={t('motionLibrary.pose')}><div className="ym-list-heading"><h2>{t('motionLibrary.list')}</h2><span>{choices.length}</span></div>
            <div className="ym-pose-choices">{choices.map(c => <button type="button" key={c.poseId} aria-pressed={c.poseId === selected.poseId} onClick={() => setPose(c.poseId)}>
              <span className="ym-thumb"><Frame clip={c} frame={Math.round((c.frameCount - 1) * .52)} /></span>
              <span><strong>{english ? c.english || c.name : c.name}</strong>{!english && <small lang="en">{c.english}</small>}</span>
            </button>)}</div>
          </section>
          <MotionPlayer clip={selected} key={selected.url} />
        </ContentTabPanel>
      </>}
    </main>
  );
}
