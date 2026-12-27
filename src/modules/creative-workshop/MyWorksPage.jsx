import ActivityCover from '../../components/ActivityCover';
import { AddToPackButton } from '../collections/PackActivity';
import { packModules } from '../collections/packApi';
import { ContentTabPanel, ContentTabs, LibrarySearch, MetadataTag, StatusFilters } from '../../components/LibraryControls';
import { useTranslation } from 'react-i18next';
import { Modal } from 'antd';
import { PageLoading } from '../../components/PageLoading';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, FileText, FolderOpen, Trash2 } from 'lucide-react';
import { deletePersonalWork, getCreativeWorks, getLibraryWorks, gameModules, libraryModules } from './workshopStorage';
import { DraftDialog } from './DraftDialog';
import { WORKSHOP_MODULES, workStatusKey, workStatusTone } from './workshopData';
import { useAuth } from '../../contexts/AuthContext';
import { WorkshopTeaching } from './WorkshopTeaching';
import './creativeWorkshop.css';

const illustratedActivities = new Set(['song-writing', 'music-star-quest', 'interactive-yoga', 'move-match', 'doodle', 'picture-books']);
const packable = new Set([...Object.values(packModules), 'picture-books']);
const workRoutes = {
  'spin-speak': ['/workshop/spin-speak', 'sidebar.spinSpeak'],
  doodle: ['/workshop/doodle', 'sidebar.doodleGame'],
  'move-match': ['/workshop/move-match', 'sidebar.moveMatch'],
  'interactive-yoga': ['/workshop/interactive-yoga', 'sidebar.interactiveYoga'],
  'music-star-quest': ['/workshop/music-star-quest', 'sidebar.musicStarQuest'],
  'picture-books': ['/picture-books', 'sidebar.artExpression'],
  'song-writing': ['/song-writing', 'sidebar.songWorkshop'],
  courses: ['/figma-courses', 'sidebar.completeCourse'],
  'teaching-image': ['/ppt-images', 'header.imageLibrary', 'journey.openAsset'],
  'teaching-audio': ['/voices', 'header.audioLibrary', 'journey.openAsset'],
  'teaching-video': ['/video-materials', 'header.videoLibrary', 'journey.openAsset'],
};


export const MyWorksPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [works, setWorks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [lesson, setLesson] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleteWork, setDeleteWork] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const searchInput = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const libraries = libraryModules.filter(id => id === 'courses' ? user?.role !== 'picture_song_creator' : user?.role !== 'viewer');
    Promise.allSettled([getCreativeWorks(), ...[...gameModules, ...libraries].map(getLibraryWorks)]).then(results => {
      if (cancelled) return;
      const found = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      found.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
      setWorks(found);
      setLoadError(results.filter(result => result.status === 'rejected').map(result => result.reason.message).join(' · '));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [attempt, user?.id, user?.role]);

  const moduleLabel = work => {
    if (workRoutes[work.moduleId]) return t(workRoutes[work.moduleId][1]);
    return WORKSHOP_MODULES[work.moduleId] ? t(`workshopPage.modules.${work.moduleId}.title`) : work.moduleName;
  };
  const moduleCounts = new Map();
  for (const work of works) {
    const id = work.moduleId || work.moduleName;
    if (id) {
      const count = (moduleCounts.get(id)?.count || 0) + 1;
      moduleCounts.set(id, { value: id, label: moduleLabel(work), count });
    }
  }
  const tabs = [
    { value: '', label: t('common.all'), count: loading || loadError ? '—' : works.length },
    ...moduleCounts.values(),
  ];
  const activeCategory = moduleCounts.has(category) ? category : '';
  const moduleWorks = activeCategory ? works.filter(work => (work.moduleId || work.moduleName) === activeCategory) : works;
  const statusKeys = [...new Set(moduleWorks.map((work) => workStatusKey(work.status)))];
  const activeStatus = statusKeys.includes(status) ? status : '';
  const keyword = query.trim().toLowerCase();
  const filtered = moduleWorks.filter((work) => (!activeStatus || workStatusKey(work.status) === activeStatus)
    && [work.title, moduleLabel(work), work.moduleName].join(' ').toLowerCase().includes(keyword));
  const locale = i18n.resolvedLanguage || i18n.language;
  const formatDate = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale]);

  const clearSearch = () => {
    setQuery('');
    setStatus('');
    searchInput.current?.focus();
  };

  const remove = async () => {
    if (!deleteWork || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deletePersonalWork(deleteWork);
      window.dispatchEvent(new CustomEvent('wellbeing:work-deleted', {detail: deleteWork.moduleId}));
      setWorks((prev) => prev.filter((work) => work.id !== deleteWork.id));
      setDeleteWork(null);
    } catch (err) {
      setDeleteError(err.message || t('myWorksUi.deleteFailedRetry'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="works-page">
      <header className="works-header wb-library-header">
        <h1><span className="cw-title-icon"><FolderOpen size={20} aria-hidden="true" /></span>{t('sidebar.myWorks')}</h1>
        <Link to="/workshop/english-plus" data-wb-button="primary">
          {t('myWorksUi.d997bd1f74')} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      <div className="works-toolbar wb-library-tools">
        <ContentTabs group="works-module" label={t('myWorksUi.workModule')} items={tabs} value={activeCategory} onChange={setCategory} />
        <LibrarySearch label={t('myWorksUi.1c450446f3')} value={query} onChange={setQuery} inputRef={searchInput} aria-controls="works-module-panel" />
      </div>
      <ContentTabPanel group="works-module" value={activeCategory} className="works-results" aria-busy={loading}>
        {!loading && statusKeys.length > 0 && (
          <StatusFilters
            className="works-status-filters"
            value={activeStatus}
            onChange={setStatus}
            options={[
              { value: '', label: t('course.allStatus') },
              ...statusKeys.map((key) => ({ value: key, label: t(key) })),
            ]}
          />
        )}
        {loadError && (
          <div className="wb-library-empty" role="alert">
            <p>{loadError}</p>
            <button type="button" data-wb-button="primary" onClick={() => { setLoadError(''); setLoading(true); setAttempt((value) => value + 1); }}>{t('common.retry')}</button>
          </div>
        )}
        {loading ? <PageLoading /> : filtered.length ? (
          <div className="works-grid wb-work-grid">
            {filtered.map((work) => {
              const [path, , openLabel = 'pictureBook.continuePreparing'] = workRoutes[work.moduleId] || [];
              const target = path && `${path}?work=${encodeURIComponent(work.activityId ?? work.id)}`;
              const isMediaWork = ['teaching-audio', 'teaching-video'].includes(work.moduleId);
              const mediaCover = illustratedActivities.has(work.moduleId)
                ? undefined : work.result?.thumbnail_url || work.result?.thumbnailUrl || work.coverUrl;
              const isActivity = isMediaWork || Boolean(WORKSHOP_MODULES[work.moduleId] || (path && openLabel !== 'journey.openAsset'));
              const created = work.createdAt ? new Date(work.createdAt) : null;
              return (
                <article className="work-card" key={work.id}>
                  {isActivity && <ActivityCover className="cw-work-cover" module={work.moduleId} workId={work.sourceCaseId || (work.activityId ?? work.id)} scope={work.sourceCaseId ? 'case' : 'work'} title={work.title}
                    description={work.parameters?.theme || work.parameters?.goals || work.parameters?.notes} imageUrl={mediaCover} />}
                  {work.moduleId === 'teaching-image' && work.result?.url &&
                    <img className="cw-work-cover cw-material-image" src={work.result.url} alt="" loading="lazy" />}
                  <div className="work-card-top">
                    {!isActivity && <span className="work-type-icon"><FileText size={20} aria-hidden="true" /></span>}
                    <MetadataTag tone={workStatusTone(work.status)}>{t(workStatusKey(work.status))}{work.teachingVersion ? ` V${work.teachingVersion}` : ''}</MetadataTag>
                  </div>
                  <small>{moduleLabel(work)}</small>
                  <h2 className={work.moduleId === 'spin-speak' ? 'cw-speaking-title' : undefined}>{work.title}
                    {work.moduleId === 'spin-speak' && <img alt="" width="46" height="46" src={window.WBSpeakingTopic?.(work.title, work.topic, work.parameters?.notes)}/>}
                  </h2>
                  <p>{work.parameters?.goals || work.parameters?.notes || work.parameters?.description || (openLabel === 'journey.openAsset' ? '' : t('myWorksUi.pendingContent'))}</p>
                  <footer>
                    <span>{created && !Number.isNaN(created.getTime()) && <><Clock size={14} aria-hidden="true" /><time dateTime={created.toISOString()}>{formatDate.format(created)}</time></>}</span>
                    {target ? (
                      <>
                        <Link to={target} data-wb-button="secondary" data-wb-size="sm">{t(openLabel)}</Link>
                        {work.canTeach && <Link to={target + '&action=teach'} data-wb-button="primary" data-wb-size="sm">{t('pictureBook.startTeaching')}</Link>}
                      </>
                    ) : WORKSHOP_MODULES[work.moduleId] ? (
                      <><button type="button" data-wb-button="secondary" data-wb-size="sm" onClick={() => setEditing(work)}>{t('pictureBook.continuePreparing')}</button>
                      {work.result?.teachingEdition && <button type="button" data-wb-button="primary" data-wb-size="sm" onClick={() => setLesson(work.result.teachingEdition)}>{t('pictureBook.startTeaching')}</button>}</>
                    ) : null}
                    {work.canDelete && <button type="button" data-wb-button="danger" data-wb-size="sm" data-wb-icon aria-haspopup="dialog" aria-label={`${t('common.delete')} ${work.title}`} onClick={() => { setDeleteError(''); setDeleteWork(work); }}><Trash2 size={16} aria-hidden="true" /></button>}
                  </footer>
                  {packable.has(work.moduleId) && <AddToPackButton moduleId={work.moduleId} workId={work.activityId ?? work.id} title={work.title}/>}
                </article>
              );
            })}
          </div>
        ) : (!loadError || works.length > 0) && (
          <div className="wb-library-empty">
            <p role="status">{t(works.length ? 'myWorksUi.noMatchingWorks' : 'myWorksUi.noWorks')}</p>
            {works.length > 0 && <button type="button" data-wb-button="secondary" onClick={clearSearch}>{t(activeStatus ? 'common.clearFilters' : 'common.clearSearch')}</button>}
          </div>
        )}
      </ContentTabPanel>
      {lesson && <WorkshopTeaching edition={lesson} onExit={() => setLesson(null)} />}
      {editing && <DraftDialog module={WORKSHOP_MODULES[editing.moduleId]} moduleId={editing.moduleId} work={editing}
        onClose={() => setEditing(null)} onCreated={updated => setWorks(current => current.map(work => work.id === updated.id ? updated : work))} />}
      <Modal
        open={Boolean(deleteWork)}
        title={t('myWorksUi.deleteWorkTitle')}
        centered
        okText={t('imageLib.confirmDeleteBtn')}
        cancelText={t('common.cancel')}
        okButtonProps={{ danger: true }}
        onOk={remove}
        onCancel={() => setDeleteWork(null)}
        closable={!deleting}
        maskClosable={!deleting}
        keyboard={!deleting}
        cancelButtonProps={{ disabled: deleting }}
        confirmLoading={deleting}
      >
        <p>{t('myWorksUi.confirmDeleteWork', { title: deleteWork?.title || '' })}</p>
        {deleteError && <p className="cw-dialog-error" role="alert">{deleteError}</p>}
      </Modal>
    </div>
  );
};

export default MyWorksPage;

