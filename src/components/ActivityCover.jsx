import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image as ImageIcon } from 'lucide-react';
import './ActivityCover.css';

// The same ES module also runs inside the independently packaged classroom iframes.
const clientUrl = '/activity-cover-client.mjs';
async function request(path, {method = 'GET', body, signal}) {
  const token = localStorage.getItem('token');
  const response = await fetch(path, {method, signal, cache:'no-store',
    headers:{'Content-Type':'application/json', ...(token && {Authorization:'Bearer ' + token})},
    body:body === undefined ? undefined : JSON.stringify(body)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '封面暂时无法加载');
  return result;
}

export default function ActivityCover({module: moduleId, workId, scope = 'work', title, imageUrl, className = '', style, children, interactive = true, renderOverlay, create = true}) {
  const { t } = useTranslation();
  const host = useRef(null);
  const [result, setResult] = useState(null);
  const [broken, setBroken] = useState('');
  const [attempt, setAttempt] = useState(0);
  // Old song covers were text-only SVG placeholders. Let those be upgraded.
  const dedicated = imageUrl && !/^data:image\/svg/i.test(imageUrl) && imageUrl !== broken ? imageUrl : '';
  const key = JSON.stringify([moduleId, workId, scope]);
  useEffect(() => {
    if (dedicated || !moduleId || workId == null || workId === '') return;
    const controller = new AbortController();
    const start = () => import(/* @vite-ignore */ clientUrl)
      .then(({watchActivityCover}) => watchActivityCover({moduleId,id:workId,scope}, state => setResult({key,state}), {
        request, signal:controller.signal, retry:attempt > 0, create,
      })).catch(() => { if (!controller.signal.aborted) setResult({key,state:{status:'failed'}}); });
    let observer;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
      });
      if (host.current) observer.observe(host.current);
    } else start();
    return () => { observer?.disconnect(); controller.abort(); };
  }, [moduleId, workId, scope, key, attempt, dedicated, create]);
  const state = result?.key === key ? result.state : null;
  const src = [dedicated,state?.url].find(url => url && url !== broken);
  return <span ref={host} className={'activity-cover ' + className} style={style} data-cover-status={state?.status}>
    {children || <ImageIcon size={28} aria-hidden="true" />}
    {src && <img className="activity-cover-image" src={src} alt={title || ''} loading="lazy" onError={() => setBroken(src)} />}
    {renderOverlay?.(src)}
    {interactive && state?.status === 'failed' && !src && <button type="button" className="activity-cover-retry" onClick={event => {
      event.stopPropagation(); event.preventDefault(); setAttempt(count => count + 1);
    }}>{t('workbench.retryCover')}</button>}
  </span>;
}
