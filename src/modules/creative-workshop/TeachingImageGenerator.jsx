import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ImageAssetWizard } from '../../figma-restore/course-workflow/ppt/right-asset-panel/ImageAssetWizard';
import { getImageAssetTypes } from '../../figma-restore/course-workflow/ppt/right-asset-panel/assetPanelData';
import '../../figma-restore/course-workflow/ppt/css/PptAssetPanel.css';

const imageCodes = { flashcards: 'B3', comic: 'B10', 'pose-guide': 'B11' };

export function TeachingImageGenerator() {
  const { t } = useTranslation();
  const { assetType } = useParams();
  const navigate = useNavigate();
  const asset = getImageAssetTypes(t).find((item) => item.code === imageCodes[assetType]);
  if (!asset) return <Navigate replace to="/workshop/teaching-materials" />;
  return (
    <div className="wb-standard-page wb-standard-page--narrow">
      <header className="wb-library-header">
        <h1>{asset.title}</h1>
        <Link to="/workshop/teaching-materials" data-wb-button="secondary">{t('common.back')}</Link>
      </header>
      <section id="ed-ppt" className="wb-surface-panel">
        <ImageAssetWizard personalLibrary key={asset.code} asset={asset}
          onClose={() => navigate('/workshop/teaching-materials')}
          insertLabel={t('sidebar.imageLibrary')} onInsert={(_, result) => navigate('/ppt-images?work=' + result.libraryId)} />
      </section>
    </div>
  );
}
