import { PictureBookPresentation } from '../picture-book/PictureBookPresentation';
import { useTranslation } from 'react-i18next';

export function WorkshopTeaching({ edition, onExit }) {
  const { t } = useTranslation();
  const { parameters, title } = edition;
  const lines = (parameters.classroomTasks || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const pages = [parameters.goals, ...lines].filter(Boolean).map(text => ({ text }));
  return pages.length ? <PictureBookPresentation pages={pages} title={title} onExit={onExit} />
    : <div role="alert">{t('journey.emptyClass')} <button data-wb-button="secondary" onClick={onExit}>{t('common.back')}</button></div>;
}
