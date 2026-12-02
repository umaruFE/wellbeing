import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { useTranslation } from 'react-i18next';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import { PageLoading } from '../../components/PageLoading';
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
  // Keep the iframe URL stable when navigating away. An explicit work link
  // opens a fresh account-scoped snapshot even if this module was visited.
  if (active && params.get('work') && workLaunches[active]?.key !== location.key) {
    const target = new URLSearchParams({ work: params.get('work') });
    if (params.get('action') === 'teach') target.set('action', 'teach');
    setWorkLaunches({ ...workLaunches, [active]: { key: location.key, search: '&' + target.toString() } });
  }
  const [status, setStatus] = useState({});
  const [attempt, setAttempt] = useState({});
  const [notice, setNotice] = useState('');
  const [yogaLeaveTarget, setYogaLeaveTarget] = useState(null);
  const frames = useRef({});
  useEffect(() => {
    Object.values(frames.current).forEach(frame => setFrameLanguage(frame, language));
  }, [language]);
  const timers = useRef({});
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
      || new URLSearchParams(nextLocation.search).has('work'))
  ), [active]));

  const proceed = useCallback(() => {
    setYogaLeaveTarget(null);
    setNotice('');
    setModuleVisible(frames.current[active], false, window.location.origin);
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
          loaded(id);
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
  }, [active, loaded, navigate, user?.role]);

  const retry = id => {
    clearTimeout(timers.current[id]);
    setModuleVisible(frames.current[id], false, window.location.origin);
    try { frames.current[id]?.contentWindow?.WBWebModule?.dispose(); } catch { /* Failed frame recovery. */ }
    setStatus(previous => ({ ...previous, [id]: 'loading' }));
    setAttempt(previous => ({ ...previous, [id]: (previous[id] || 0) + 1 }));
  };

  return (
    <section className="integrated-workbench" hidden={!active} aria-label={active ? moduleTitle(active) : t('workbench.activities')}>
      {scope && visited.filter(id => mayOpenModule(id, user?.role)).map(id => (
        <div key={id} className="integrated-module-pane" hidden={active !== id}>
          <iframe
            key={`${id}-${attempt[id] || 0}-${workLaunches[id]?.key || ''}`}
            ref={node => attach(id, node)}
            src={`/workbench-v6/${INTEGRATED_MODULES[id].entry}?embedded=1&scope=${scope}${workLaunches[id]?.search || ''}`}
            title={moduleTitle(id)}
            allow={id === 'move-match' ? 'camera; fullscreen' : 'fullscreen'}
            onLoad={() => loaded(id)}
          />
          {status[id] !== 'ready' && (
            <div className="integrated-module-status" role={status[id] === 'error' ? 'alert' : undefined}>
              {status[id] === 'error' ? (
                <>
                  <h2>{t('workbench.openFailed', { module: moduleTitle(id) })}</h2>
                  <p>{t('workbench.recovery')}</p>
                  <button type="button" data-wb-button="primary" onClick={() => retry(id)}>{t('workbench.reload')}</button>
                </>
              ) : (
                <PageLoading label={t('workbench.opening', { module: moduleTitle(id) })} />
              )}
              <button type="button" data-wb-button="secondary" onClick={() => navigate('/')}>{t('workbench.back')}</button>
            </div>
          )}
        </div>
      ))}
      {!scope && active && (
        <div className="integrated-module-status" role={scopeError ? 'alert' : undefined}>
          {scopeError ? (
            <>
              <h2>{t('workbench.storageError')}</h2>
              <p>{t('workbench.storageHelp')}</p>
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
