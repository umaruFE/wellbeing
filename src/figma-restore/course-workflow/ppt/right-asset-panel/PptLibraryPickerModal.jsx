import { getTeachingMaterials } from '../../../../modules/material-management/teachingAssets';
import { LocalizedText } from '../../../../i18n/LocalizedText.jsx';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { CirclePlus, Music, Play, Search, X } from 'lucide-react';
import { Button, Input, Modal, Pagination, Select, Tag } from 'antd';
import { AssetPreviewModal } from '../../../image-library/AssetPreviewModal';
import { createImageTaskDetail } from '../../../image-library/ImageLibrary';
import { AudioPreviewModal } from '../../../audio-library/AudioPreviewModal';
import { createAudioTaskDetail } from '../../../audio-library/AudioLibrary';
import { VideoPreviewModal } from '../../../video-library/VideoPreviewModal';
import { createVideoTaskDetail } from '../../../video-library/VideoLibrary';
import { TaskDetailModal, createCanvasAssetPayload } from '../../../TaskDetailModal';

const getModalTitleByType = (t) => ({
  image: t('pptPickerUi.titleImage'),
  video: t('pptPickerUi.titleVideo'),
  audio: t('pptPickerUi.titleAudio'),
});

const getSearchPlaceholderByType = (t) => ({
  image: t('pptPickerUi.searchImage'),
  video: t('pptPickerUi.searchVideo'),
  audio: t('pptPickerUi.searchAudio'),
});

const emptyAssets = [];

const taskFactory = {
  image: createImageTaskDetail,
  video: createVideoTaskDetail,
  audio: createAudioTaskDetail,
};

function uniqueOptions(assets, key, fallback) {
  const values = Array.from(new Set(assets.map((asset) => asset[key]).filter(Boolean)));
  return [
    { label: fallback, value: '' },
    ...values.map((value) => ({ label: value, value })),
  ];
}

function ImageArt({ asset }) {
  if (asset.previewUrl) {
    return <img className="ppt-library-real-img" src={asset.previewUrl} alt={asset.name} />;
  }

  return (
    <div className={`fr-img-scene scene-${asset.scene}`}>
      <span className="shape orb a" />
      <span className="shape orb b" />
      <span className="shape orb c" />
      <span className="shape block d" />
    </div>
  );
}

function VideoArt({ asset }) {
  return (
    <div className={`fr-vid-frame tone-${asset.tone}`}>
      <Tag className="fr-vid-source-tag">{asset.source}</Tag>
      <span className="fr-vid-moon" />
      <span className="fr-vid-line line-a" />
      <span className="fr-vid-line line-b" />
      <span className="fr-vid-line line-c" />
      <span className="fr-vid-play"><Play size={28} fill="currentColor" /></span>
      <span className="fr-vid-duration">{asset.duration}</span>
    </div>
  );
}

function AudioArt({ asset }) {
  return (
    <div className={`fr-aud-wave tone-${asset.tone}`}>
      <Tag className="fr-aud-source-tag">{asset.source}</Tag>
      <div className="fr-aud-bars" aria-hidden="true">
        {Array.from({ length: 18 }).map((_, index) => (
          <span key={index} style={{ height: `${30 + ((index * 17) % 54)}px` }} />
        ))}
      </div>
      <span className="fr-aud-play"><Music size={28} /></span>
      <span className="fr-aud-duration">{asset.duration}</span>
    </div>
  );
}

function AssetArt({ type, asset }) {
  if (type === 'video') return <VideoArt asset={asset} />;
  if (type === 'audio') return <AudioArt asset={asset} />;
  return <ImageArt asset={asset} />;
}

function getMeta(type, asset) {
  if (type === 'video') return `${asset.format} · ${asset.fileSize}`;
  if (type === 'audio') return `${asset.format} · ${asset.fileSize}`;
  return asset.size;
}

function getDateLine(type, asset) {
  if (type === 'video') return `${asset.source} · ${asset.created}`;
  if (type === 'audio') return `${asset.source} · ${asset.created}`;
  return `${asset.source} · ${asset.created}`;
}

function DetailModal({ type, asset, onClose, onViewTask }) {

  if (type === 'video') {
    return (
      <VideoPreviewModal
        asset={asset}
        open={Boolean(asset)}
        onClose={onClose}
        onViewTask={onViewTask}
      />
    );
  }

  if (type === 'audio') {
    return (
      <AudioPreviewModal
        asset={asset}
        open={Boolean(asset)}
        onClose={onClose}
        onViewTask={onViewTask}
      />
    );
  }

  return (
    <AssetPreviewModal
      asset={asset}
      open={Boolean(asset)}
      onClose={onClose}
      onViewTask={onViewTask}
    />
  );
}

export function PptLibraryPickerModal({ type, open, onClose, onInsert }) {
  const { t } = useTranslation();
  const modalTitleByType = getModalTitleByType(t);
  const searchPlaceholderByType = getSearchPlaceholderByType(t);
  const [libraryAssets, setLibraryAssets] = React.useState([]);
  const [loadedKind, setLoadedKind] = React.useState(null);
  const assets = type === loadedKind ? libraryAssets : emptyAssets;
  const [search, setSearch] = React.useState('');
  const [source, setSource] = React.useState('');
  const [assetType, setAssetType] = React.useState('');
  const [selectedId, setSelectedId] = React.useState(null);
  const [detailAsset, setDetailAsset] = React.useState(null);
  const [taskDetail, setTaskDetail] = React.useState(null);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState(false);
  const [loadAttempt, setLoadAttempt] = React.useState(0);

  const normalizePptImage = React.useCallback((item) => {
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const imageUrl = item.image_url || item.imageUrl || item.url || '';
    const typeTag = tags.find((tag) => tag && tag !== 'AI生成' && !/^B\d+/i.test(tag));
    const sourceTag = tags.includes('AI生成') ? 'AI生成' : '素材库';
    return {
      id: item.id,
      name: item.name || '图片素材',
      source: sourceTag,
      type: item.category?.name || typeTag || 'PPT素材',
      size: item.size || '图片素材',
      created: item.created_at
        ? new Date(item.created_at).toLocaleString('zh-CN', { hour12: false })
        : '',
      scene: 'manual',
      previewUrl: imageUrl,
      imageUrl,
      tags,
      raw: item,
    };
  }, []);

  const normalizeAudioAsset = React.useCallback((item) => {
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const audioUrl = item.audio_url || item.audioUrl || item.url || '';
    const typeTag = tags.find((tag) => tag && tag !== 'AI生成');
    return {
      id: item.id,
      name: item.name || '音频素材',
      source: tags.includes('AI生成') ? 'AI生成' : '素材库',
      type: typeTag || '音频',
      format: item.format || audioUrl.split('?')[0].split('.').pop()?.toUpperCase() || 'AUDIO',
      fileSize: item.fileSize || item.file_size || '--',
      duration: item.duration || '--',
      created: item.created_at
        ? new Date(item.created_at).toLocaleString('zh-CN', { hour12: false })
        : '',
      tone: 'lavender',
      audioUrl,
      objectUrl: audioUrl,
      info: {
        audioType: typeTag || '音频素材',
        theme: item.description || item.name || '素材库音频',
        style: tags.join(' / ') || '未标注',
        lyric: '无歌词',
      },
      raw: item,
    };
  }, []);

  const normalizeVideoAsset = React.useCallback((item) => {
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const videoUrl = item.video_url || item.videoUrl || item.url || '';
    const typeTag = tags.find((tag) => tag && tag !== 'AI生成' && tag !== '课程同步');
    return {
      id: item.id,
      name: item.name || '视频素材',
      source: tags.includes('AI生成') ? 'AI生成' : tags.includes('课程同步') ? '课程同步' : '素材库',
      type: typeTag || '视频',
      format: item.format || videoUrl.split('?')[0].split('.').pop()?.toUpperCase() || 'VIDEO',
      fileSize: item.fileSize || item.file_size || '--',
      duration: item.duration || '--',
      ratio: item.ratio || '16:9',
      created: item.created_at
        ? new Date(item.created_at).toLocaleString('zh-CN', { hour12: false })
        : '',
      tone: 'blue',
      videoUrl,
      objectUrl: videoUrl,
      thumbnailUrl: item.thumbnail_url || item.thumbnailUrl,
      info: {
        videoType: typeTag || '视频素材',
        scene: item.description || item.name || '素材库视频',
        language: tags.join(' / ') || '未标注',
        spec: item.description || '素材库视频',
      },
      raw: item,
    };
  }, []);

  const loadLibraryAssets = React.useCallback(async (signal) => {
    setLoading(true);
    setLoadedKind(null);
    setLoadError(false);
    try {
      const result = await getTeachingMaterials(type, 100, signal);
      if (signal.aborted) return;
      const rows = Array.isArray(result.data) ? result.data : [];
      const normalize = type === 'video'
        ? normalizeVideoAsset
        : type === 'audio'
          ? normalizeAudioAsset
          : normalizePptImage;
      setLoadedKind(type);
      setLibraryAssets(rows.map(normalize).filter((asset) => asset.previewUrl || asset.audioUrl || asset.videoUrl || asset.objectUrl));
    } catch (error) {
      if (signal.aborted) return;
      setLoadError(true);
      console.error('[PptLibraryPickerModal] 素材库加载失败:', error);
      setLibraryAssets([]);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [normalizeAudioAsset, normalizePptImage, normalizeVideoAsset, type]);

  React.useEffect(() => {
    if (!open) {
      setLoadedKind(null);
      return;
    }
    const controller = new AbortController();
    loadLibraryAssets(controller.signal);
    setSearch('');
    setSource('');
    setAssetType('');
    setSelectedId(null);
    setDetailAsset(null);
    setTaskDetail(null);
    setPage(1);
    return () => controller.abort();
  }, [loadAttempt, loadLibraryAssets, open]);

  const filteredAssets = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return assets.filter((asset) => {
      const haystack = `${asset.name} ${asset.type} ${asset.source} ${asset.format || ''}`.toLowerCase();
      return (!keyword || haystack.includes(keyword))
        && (!source || asset.source === source)
        && (!assetType || asset.type === assetType);
    });
  }, [assetType, assets, search, source]);

  React.useEffect(() => {
    if (!open) return;
    setPage(1);
  }, [assetType, open, search, source]);

  const visibleAssets = React.useMemo(() => {
    const pageSize = 9;
    return filteredAssets.slice((page - 1) * pageSize, page * pageSize);
  }, [filteredAssets, page]);

  React.useEffect(() => {
    if (!open) return;
    if (!filteredAssets.some((asset) => asset.id === selectedId)) {
      setSelectedId(filteredAssets[0]?.id || null);
    }
  }, [filteredAssets, open, selectedId]);

  const selectedAsset = filteredAssets.find((asset) => asset.id === selectedId) || null;

  const createTaskDetail = React.useCallback((asset) => {
    if (!asset) return null;
    return taskFactory[type]?.(asset, t) || null;
  }, [t, type]);

  const insertAsset = (asset) => {
    const task = createTaskDetail(asset);
    if (!task) return;
    onInsert?.(createCanvasAssetPayload(task));
    setDetailAsset(null);
    onClose?.();
  };

  return (
    <>
      <Modal
        open={open}
        onCancel={onClose}
        footer={null}
        centered
        width="50vw"
        className={`ppt-library-modal ppt-library-modal-${type}`}
        closeIcon={<X size={16} />}
        title={(
          <div className="ppt-library-title-wrap">
            <div className="ppt-library-title">{modalTitleByType[type] || modalTitleByType.image}</div>
            <div className="ppt-library-subtitle"><LocalizedText id="pptPickerUi.5915bf52cb" /></div>
          </div>
        )}
      >
        <div className="ppt-library-picker-body">
          <div className="ppt-library-toolbar">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={searchPlaceholderByType[type] || searchPlaceholderByType.image}
              prefix={<Search size={16} />}
              allowClear
            />
            <Select
              value={source}
              onChange={setSource}
              options={uniqueOptions(assets, 'source', t('imageLib.sourceAll'))}
            />
            <Select
              value={assetType}
              onChange={setAssetType}
              options={uniqueOptions(assets, 'type', t('imageLib.typeAll'))}
            />
          </div>

          <div className="ppt-library-grid">
            {visibleAssets.map((asset) => {
              const selected = selectedId === asset.id;
              return (
                <article
                  className={`ppt-library-card ${selected ? 'is-selected' : ''}`}
                  key={asset.id}
                  onClick={() => setSelectedId(asset.id)}
                >
                  <button
                    type="button"
                    className="ppt-library-detail-btn"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDetailAsset(asset);
                    }}
                  >
                    <LocalizedText id="common.detail" />
                  </button>
                  <div className="ppt-library-thumb">
                    <AssetArt type={type} asset={asset} />
                  </div>
                  <div className="ppt-library-meta">
                    <div className="ppt-library-name">{asset.name}</div>
                    <div className="ppt-library-line">
                      <span className="ppt-library-type">{asset.type}</span>
                      <span>{getMeta(type, asset)}</span>
                    </div>
                    <div className="ppt-library-date">{getDateLine(type, asset)}</div>
                  </div>
                </article>
              );
            })}
          </div>

          {loadError ? (
            <div className="ppt-library-empty">
              <p role="alert">{t('teachingAsset.libraryError')}</p>
              <Button onClick={() => setLoadAttempt((attempt) => attempt + 1)}>{t('common.retry')}</Button>
            </div>
          ) : filteredAssets.length === 0 ? (
            <div className="ppt-library-empty">{loading ? t('pptPickerUi.loadingLibrary') : t('pptPickerUi.noMatch')}</div>
          ) : null}

          <Pagination
            className="ppt-library-pager"
            current={page}
            pageSize={9}
            total={filteredAssets.length}
            showSizeChanger={false}
            onChange={setPage}
          />
        </div>

        <div className="ppt-library-footer">
          <Button onClick={onClose}><LocalizedText id="common.cancel" /></Button>
          <Button
            type="primary"
            className="ppt-library-insert-btn"
            disabled={!selectedAsset}
            icon={<CirclePlus size={15} />}
            onClick={() => insertAsset(selectedAsset)}
          >
            <LocalizedText id="pptPickerUi.d9bd84c847" />
          </Button>
        </div>
      </Modal>

      <DetailModal
        type={type}
        asset={detailAsset}
        onClose={() => setDetailAsset(null)}
        onViewTask={(asset) => {
          const task = createTaskDetail(asset);
          if (!task) return;
          setTaskDetail(task);
          setDetailAsset(null);
        }}
      />

      <TaskDetailModal
        task={taskDetail}
        open={Boolean(taskDetail)}
        onClose={() => setTaskDetail(null)}
        onInsertTaskAsset={(payload) => {
          onInsert?.(payload);
          setTaskDetail(null);
          onClose?.();
        }}
      />
    </>
  );
}
