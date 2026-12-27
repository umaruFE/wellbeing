import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Monitor, Minimize2 } from 'lucide-react';
import { Modal } from 'antd';
import { useTranslation } from 'react-i18next';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import { PageLoading } from '../../components/PageLoading';
import { AddToPackButton } from '../collections/PackActivity';
import { packModules } from '../collections/packApi';
import { useAuth } from '../../contexts/AuthContext';
import {
  INTEGRATED_MODULES, isModuleResumeMessage, mayOpenModule, moduleAtPath, moduleFromMessage,
  prepareModuleLeave, setModuleVisible, storageScope, userStorageIdentity,
} from './bridge.mjs';
import { setFrameLanguage } from './frameLanguage.mjs';
import './ModuleHost.css';

// Route authorization stays in App. The persistent host is owned by Layout.
export function IntegratedModuleRoute() {
  return null;
}

// All six studios use the same personal card markup. Cards are replaced
// when the teacher filters the library or changes tabs inside the frame.
function FramePackActions({frames, active}) {
  const [cards,setCards] = useState([]);
  useLayoutEffect(()=>{
    const frame=frames.current[active];
    if(!frame)return;
    const selector='article.lh-card[data-work-id]:not(.wb-case-card) .lh-card-actions:not(.wb-case-actions)';
    function sync(){
      const targets=frame.contentDocument?.querySelectorAll(selector) || [];
      setCards(Array.from(targets, actions=>{
        const card=actions.closest('[data-work-id]');
        const title=card.querySelector('.lh-card-title, h3, h2')?.textContent.trim();
        return {actions,workId:card.dataset.workId,title};
      }));
    }
    const observer=new MutationObserver(changes=>{
      if(changes.some(change=>[...change.addedNodes,...change.removedNodes].some(node=>
        node.nodeType===1 && (node.matches('.lh-card-actions') || node.querySelector('.lh-card-actions')))))sync();
    });
    function observe(){
      observer.disconnect();
      if(frame.contentDocument?.body)observer.observe(frame.contentDocument.body,{childList:true,subtree:true});
      sync();
    }
    observe();
    frame.addEventListener('load',observe);
    return ()=>{observer.disconnect();frame.removeEventListener('load',observe);};
  },[frames,active]);
  return cards.map(({actions,workId,title})=>createPortal(
    <AddToPackButton moduleId={packModules[active]} studio workId={workId} title={title}/>,actions,workId
  ));
}

export function IntegratedModuleHost() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const language = i18n.language?.startsWith('en') ? 'en' : 'zh';
  const location = useLocation();
  const navigate = useNavigate();
  const moduleTitle = id => t(INTEGRATED_MODULES[id].titleKey);
  const requested = moduleAtPath(location.pathname);
  const active = mayOpenModule(requested, user?.role) ? requested : null;
  const identity = userStorageIdentity(user);
  const [scope, setScope] = useState('');
  const [scopeError, setScopeError] = useState(false);
  const [visited, setVisited] = useState(() => active ? [active] : []);
  const [workLaunches, setWorkLaunches] = useState({});
  const params = new URLSearchParams(location.search);
  // Sidebar entries always open the library. Work links still open a specific
  // snapshot, and internal return links may resume a retained frame.
  const fromMenu = active && location.state?.library === INTEGRATED_MODULES[active].path;
  if (active && (fromMenu || params.get('work')) && workLaunches[active]?.key !== location.key) {
    const target = new URLSearchParams();
    if (!fromMenu) {
      target.set('work', params.get('work'));
      if (params.get('action') === 'teach') target.set('action', 'teach');
    }
    setWorkLaunches({ ...workLaunches, [active]: { key: location.key, search: fromMenu ? '' : '&' + target.toString() } });
  }
  const [status, setStatus] = useState({});
  const statusRef = useRef(status);
  useLayoutEffect(() => { statusRef.current = status; }, [status]);
  const [attempt, setAttempt] = useState({});
  const [notice, setNotice] = useState('');
  const [yogaLeaveTarget, setYogaLeaveTarget] = useState(null);
  const frames = useRef({});
  const timers = useRef({});
  const [toolbar, setToolbar] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const ready = status[active] === 'ready';
  useLayoutEffect(() => {
    const frame = frames.current[active];
    if (!frame || !ready) return;
    const selector = {
      song: '.song-experience', music: '.activity-preview, .music-reference-preview[open]',
      yoga: '#app .fullscreen[role="dialog"]', speak: '#player[open], .speak-preview-window[open]',
      doodle: '.doodle-session', 'move-match': '#stage:not([hidden])',
    }[active];
    let observer, previous, slot;
    const toolbarSelector = {
      song: '.scene-settings', music: '.unified-experience-actions, .music-reference-bar',
      yoga: '.unified-experience-actions', speak: '.player-head, .preview-toolbar',
      doodle: '.doodle-session-header .row', 'move-match': '.stage-header-actions',
    }[active];
    function update() {
      const doc = frame.contentDocument;
      const classroom = (active === 'music' && doc?.querySelector('.music-reference-preview[open]')) || (active === 'speak' && doc?.querySelector('#player[open]')) || doc?.querySelector(selector);
      const row = classroom?.querySelector(toolbarSelector);
      if (row && slot?.parentNode !== row) {
        slot?.remove();
        slot = doc.createElement('span');
        slot.style.cssText = 'display:inline-flex;align-items:center;flex:none;margin-inline-start:auto';
        const exit = row.querySelector('#player-close,.unified-return,.music-reference-exit,[data-action="exit-stage"],[data-action="session-exit"],[data-action="preview-large"]');
        row.insertBefore(slot, exit?.parentNode === row ? exit : null);
        setToolbar({id:active, slot});
      } else if (!row && slot) {
        slot.remove(); slot = null; setToolbar(null);
      }
      const mode = !classroom ? null : classroom.matches('.speak-preview-window:not(:modal)') ? 'inline' : 'teaching';
      if (mode === previous) return;
      previous = mode;
      setExpanded(mode === 'teaching' ? active : null);
    }
    function observe() {
      observer?.disconnect();
      previous = undefined;
      if (!frame.contentDocument?.body) return;
      observer = new MutationObserver(update);
      observer.observe(frame.contentDocument.body, {subtree:true, childList:true, attributes:true, attributeFilter:['open','hidden']});
      update();
    }
    observe();
    frame.addEventListener('load', observe);
    return () => {
      observer?.disconnect();
      slot?.remove();
      frame.removeEventListener('load', observe);
      setToolbar(null);
      setExpanded(null);
    };
  }, [active, ready, scope, attempt, workLaunches]);

  // Opening the existing iframe's parent in the page's top layer keeps the running lesson intact.
  useLayoutEffect(() => {
    const frame = frames.current[expanded];
    const pane = frame?.parentElement;
    if (!pane || !expanded) return;
    pane.close();
    pane.showModal();
    const leave = event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !frame.contentDocument?.querySelector('dialog:modal')) {
        event.preventDefault(); setExpanded(null);
      }
    };
    frame.contentWindow?.addEventListener('keydown',leave);
    return () => {
      frame.contentWindow?.removeEventListener('keydown',leave);
      pane.close(); pane.setAttribute('open','');
    };
  }, [expanded]);

  function togglePresentation(id) {
    const doc = frames.current[id]?.contentDocument;
    const panel = id === 'speak' && !doc?.querySelector('#player[open]') && doc?.querySelector('.speak-preview-window[open]');
    if (panel && panel.matches(':modal') === (expanded === id)) {
      panel.querySelector('[data-action="preview-large"]')?.click();
    }
    setExpanded(current => current === id ? null : id);
  }
  useEffect(() => {
    Object.values(frames.current).forEach(frame => setFrameLanguage(frame, language));
  }, [language]);
  useEffect(() => {
    const onDeleted = event => {
      const id = ({ 'interactive-yoga':'yoga', 'music-star-quest':'music', 'song-writing':'song', 'spin-speak':'speak', doodle:'doodle', 'move-match':'move-match' })[event.detail];
      if (!id || !frames.current[id]) return;
      // The user has left this module through its save guard to delete from My Works.
      frames.current[id].contentWindow?.WBWebModule?.dispose();
      delete frames.current[id];
      clearTimeout(timers.current[id]);
      setVisited(previous => previous.filter(value => value !== id));
      setWorkLaunches(previous => { const next = {...previous}; delete next[id]; return next; });
    };
    window.addEventListener('wellbeing:work-deleted', onDeleted);
    return () => window.removeEventListener('wellbeing:work-deleted', onDeleted);
  }, []);
  const lastModule = useRef(null);
  const returnTargets = useRef({});
  // Remember a visited route while retaining the existing frame instances.
  if (active && !visited.includes(active)) setVisited([...visited, active]);

  useEffect(() => {
    let alive = true;
    storageScope(identity).then(value => { if (alive) setScope(value); }, () => { if (alive) setScopeError(true); });
    return () => { alive = false; };
  }, [identity]);

  const blocker = useBlocker(useCallback(({ nextLocation }) => (
    !!active && (active !== moduleAtPath(nextLocation.pathname)
      || nextLocation.state?.library === INTEGRATED_MODULES[active].path
      || new URLSearchParams(nextLocation.search).has('work'))
  ), [active]));

  const proceed = useCallback(() => {
    setYogaLeaveTarget(null);
    setNotice('');
    setModuleVisible(frames.current[active], false, window.location.origin);
    if (blocker.location.state?.library) {
      const target = moduleAtPath(blocker.location.pathname);
      if (target) {
        frames.current[target]?.contentWindow?.WBWebModule?.dispose();
        setExpanded(null);
        setToolbar(null);
      }
    }
    blocker.proceed();
  }, [active, blocker]);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    let cancelled = false;
    prepareModuleLeave(frames.current[active]).then(ok => {
      if (cancelled) return;
      if (ok) {
        proceed();
      } else if (active === 'yoga') {
        setYogaLeaveTarget(blocker.location.key);
      } else {
        setNotice('workbench.leaveBlocked');
        blocker.reset();
      }
    });
    return () => { cancelled = true; };
  }, [blocker, active, proceed]);

  useEffect(() => {
    for (const [id, frame] of Object.entries(frames.current)) {
      setModuleVisible(frame, id === active && !document.hidden, window.location.origin);
    }
    const visibility = () => setModuleVisible(frames.current[active], !document.hidden, window.location.origin);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [active]);

  useLayoutEffect(() => {
    if (!active || active === lastModule.current) return;
    if (lastModule.current) returnTargets.current[active] = lastModule.current;
    lastModule.current = active;
  }, [active]);

  useLayoutEffect(() => {
    const mountedFrames = frames.current;
    const pendingTimers = timers.current;
    return () => {
      for (const timer of Object.values(pendingTimers)) clearTimeout(timer);
      for (const frame of Object.values(mountedFrames)) {
        try {
          setModuleVisible(frame, false, window.location.origin);
          frame?.contentWindow?.WBWebModule?.dispose();
        } catch { /* The frame may already have been removed during logout. */ }
      }
    };
  }, []);

  const attach = (id, node) => {
    // Retain the old window for cleanup after React starts removing its DOM.
    if (!node || frames.current[id] === node) return;
    frames.current[id] = node;
    setStatus(previous => ({ ...previous, [id]: 'loading' }));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => setStatus(previous => ({ ...previous, [id]: 'error' })), 20000);
  };

  const loaded = useCallback(id => {
    clearTimeout(timers.current[id]);
    const frame = frames.current[id];
    setFrameLanguage(frame, language);
    const deadline = Date.now() + 15000;
    // An iframe can finish loading its scripts before the activity API responds.
    const check = () => {
      if (frames.current[id] !== frame) return;
      try {
        const api = frame?.contentWindow?.WBWebModule;
        if (api?.module === id) {
          if (api.ready() || frame.contentDocument?.querySelector('[data-workbench-load-error]')) {
            setModuleVisible(frame, !frame.parentElement.hidden && !document.hidden, window.location.origin);
            setStatus(previous => ({ ...previous, [id]: 'ready' }));
            return;
          }
          if (Date.now() < deadline) {
            timers.current[id] = setTimeout(check, 100);
            return;
          }
        }
      } catch { /* Leave the recovery controls visible if the frame failed. */ }
      setStatus(previous => ({ ...previous, [id]: 'error' }));
    };
    check();
  }, [language]);

  useEffect(() => {
    const receive = event => {
      if (event.origin === window.location.origin && event.data?.type === 'wellbeing:request-language') {
        const id = event.data.module;
        if (Object.hasOwn(INTEGRATED_MODULES, id) && frames.current[id]?.contentWindow === event.source) {
          if (statusRef.current[id] === 'ready') setFrameLanguage(frames.current[id], language);
          else loaded(id);
        }
        return;
      }
      if (!document.hidden && isModuleResumeMessage(event, frames.current, window.location.origin, active)) {
        setModuleVisible(frames.current.speak, true, window.location.origin);
        return;
      }
      const id = moduleFromMessage(event, frames.current, window.location.origin, active, user?.role, returnTargets.current[active] || 'music');
      if (id) navigate(INTEGRATED_MODULES[id].path);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [active, language, loaded, navigate, user?.role]);

  const retry = id => {
    clearTimeout(timers.current[id]);
    setModuleVisible(frames.current[id], false, window.location.origin);
    try { frames.current[id]?.contentWindow?.WBWebModule?.dispose(); } catch { /* Failed frame recovery. */ }
    setStatus(previous => ({ ...previous, [id]: 'loading' }));
    setAttempt(previous => ({ ...previous, [id]: (previous[id] || 0) + 1 }));
  };

  return (
    <section className="integrated-workbench" hidden={!active} aria-label={active ? moduleTitle(active) : t('workbench.activities')}>
      {active && ready && <FramePackActions key={active} active={active} frames={frames}/>}
      {scope && visited.filter(id => mayOpenModule(id, user?.role)).map(id => (
        <dialog open key={id} aria-label={moduleTitle(id)} onCancel={event => { event.preventDefault(); setExpanded(null); }} className={`integrated-module-pane integrated-activity-pane${expanded === id ? ' is-expanded' : ''}`} hidden={active !== id}>
          {toolbar?.id === id && createPortal(
            <button type="button" aria-pressed={expanded === id}
              style={{display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6, minHeight:34,
                padding:'6px 10px', border:'1px solid #cfd5d2', borderRadius:8, background:'#fff', color:'#283c34',
                font:'600 14px/1.25 system-ui, sans-serif', cursor:'pointer', whiteSpace:'nowrap'}}
              onClick={() => togglePresentation(id)}>
              {expanded === id ? <Minimize2 size={16} /> : <Monitor size={16} />}
              {t(expanded === id ? 'workbench.exitFullscreen' : 'workbench.fullscreen')}
            </button>, toolbar.slot)}
          <iframe
            key={`${id}-${attempt[id] || 0}-${workLaunches[id]?.key || ''}`}
            ref={node => attach(id, node)}
            src={`/workbench-v6/${INTEGRATED_MODULES[id].entry}?embedded=1&scope=${scope}${id === 'music' ? '&v=0c71009c8689' : id === 'move-match' ? '&v=20261216a' : id === 'doodle' ? '&v=a6e26d877b85' : id === 'speak' ? '&v=20261224b' : ''}${workLaunches[id]?.search || ''}`}
            title={moduleTitle(id)}
            allow={id === 'move-match' ? "camera; fullscreen 'none'" : id === 'speak' ? "microphone; fullscreen 'none'" : "fullscreen 'none'"}
            onLoad={() => loaded(id)}
          />
        </dialog>
      ))}
      {active && (!scope || !ready) && (
        <div className="integrated-module-status" role={scopeError || (scope && status[active] === 'error') ? 'alert' : undefined}>
          {scopeError ? (
            <>
              <h2>{t('workbench.storageError')}</h2>
              <p>{t('workbench.storageHelp')}</p>
            </>
          ) : scope && status[active] === 'error' ? (
            <>
              <h2>{t('workbench.openFailed', { module: moduleTitle(active) })}</h2>
              <p>{t('workbench.recovery')}</p>
              <button type="button" data-wb-button="primary" onClick={() => retry(active)}>{t('workbench.reload')}</button>
            </>
          ) : (
            <PageLoading label={t('workbench.opening', { module: moduleTitle(active) })} />
          )}
          <button type="button" data-wb-button="secondary" onClick={() => navigate('/')}>{t('workbench.back')}</button>
        </div>
      )}
      {notice && active && <div className="integrated-module-notice" role="alert"><span>{t(notice)}</span><button type="button" data-wb-button="quiet" data-wb-size="sm" data-wb-icon aria-label={t('workbench.dismiss')} onClick={() => setNotice('')}>×</button></div>}
      {active === 'yoga' && blocker.state === 'blocked' && yogaLeaveTarget === blocker.location.key && (
        <Modal
          open
          title={t('workbench.leaveYoga')}
          cancelText={t('workbench.stay')}
          okText={t('workbench.leave')}
          onCancel={() => { setYogaLeaveTarget(null); blocker.reset(); }}
          onOk={proceed}
        >
          <p>{t('workbench.leaveExplanation')}</p>
        </Modal>
      )}
    </section>
  );
}
