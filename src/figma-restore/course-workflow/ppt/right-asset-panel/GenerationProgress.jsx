import { LoaderCircle, Pause } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function GenerationProgress({ title, subtitle, progress, batch, onHang, onViewResult }) {
  const { t } = useTranslation();
  return (
    <div className="ppt-gen-progress">
      <LoaderCircle className="ppt-gen-spinner" size={34} />
      <strong>{title}</strong>
      <span>{subtitle}</span>
      {batch ? (
        <div className="ppt-gen-batch">
          {t('generationProgress.completed')} <b>{batch.done}</b> / <b>{batch.total}</b> {batch.unit}
        </div>
      ) : null}
      {Number.isFinite(progress) && <div className="ppt-gen-bar"><span style={{ width: `${progress}%` }} /></div>}
      <small>{t('generationProgress.preparing')}</small>
      <button type="button" className="ppt-hang-btn" onClick={onHang}>
        <Pause size={13} />{t('generationProgress.background')}
      </button>
      {onViewResult ? (
        <button type="button" className="ppt-primary-btn" onClick={onViewResult}>{t('generationProgress.view')}</button>
      ) : null}
    </div>
  );
}
