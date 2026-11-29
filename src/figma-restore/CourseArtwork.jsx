import ActivityCover from '../components/ActivityCover';
import { useAuth } from '../contexts/AuthContext';

export function CourseArtwork({ course, className, interactive = true }) {
  const { user } = useAuth();
  const isOwner = user?.id != null && String(user.id) === String(course.ownerId);
  return (
    <ActivityCover interactive={interactive} className={className} module="courses" scope={course.publicCase ? 'case' : 'work'}
      workId={isOwner || course.publicCase ? course.id : null}
      title={course.title} description={course.theme || course.storyTheme} imageUrl={course.dedicatedCover}>
      {course.thumbnail && <img src={course.thumbnail} alt="" loading="lazy" className="block h-full w-full object-cover" />}
    </ActivityCover>
  );
}
