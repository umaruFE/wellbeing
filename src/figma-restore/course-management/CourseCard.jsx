import { MetadataTag } from '../../components/LibraryControls';
import React from 'react';
import { Users, Clock, Award, CircleDot, CheckCircle2, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CourseArtwork } from '../CourseArtwork';

export function CourseCard({
  course,
  onOpen,
  onDelete,
}) {
  const { t } = useTranslation();
  const isPublished = course.status === 'published';

  return (
    <article className="fr-cm-card">
      <div className={`fr-cm-cover tone-${course.coverTone}`}>
        <CourseArtwork course={course} className="fr-cm-cover-image" />
      </div>

      <div className="fr-cm-card-body">
        <div className="fr-cm-card-head">
          <h3>
            <button type="button" className="fr-cm-open" onClick={() => onOpen(course)}>
              {course.title}
            </button>
          </h3>
          <MetadataTag tone={isPublished ? 'ready' : 'draft'}>
            {isPublished ? <CheckCircle2 /> : <CircleDot />}
            {isPublished ? t('course.published') : t('course.draft')}
          </MetadataTag>
        </div>

        <div className="fr-cm-meta">
          <Award size={12} />
          <span className="meta-text">{course.age}</span>
          <span className="meta-divider">·</span>
          <Clock size={12} />
          <span className="meta-text">{course.duration}</span>
          <span className="meta-divider">·</span>
          <Users size={12} />
          <span className="meta-text">{course.classSize || t('course.defaultClassSize')}</span>
        </div>

        <div className="fr-cm-footer">
          <Clock size={14} aria-hidden="true" />
          <span className="time-text">{course.updatedAt}</span>
          {onDelete && (
            <button
              type="button"
              className="fr-cm-delete-btn"
              data-wb-button="danger"
              data-wb-size="sm"
              data-wb-icon
              aria-label={`${t('course.deleteCourse')} ${course.title}`}
              title={t('course.deleteCourse')}
              onClick={() => onDelete(course)}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
