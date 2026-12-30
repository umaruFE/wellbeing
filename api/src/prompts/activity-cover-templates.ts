/** Each brief is individually configurable through the existing prompt library. */
export const coverDirections: Record<string, [string, string]> = {
  song: ['歌曲编唱屋', 'Design a children’s illustrated single cover. Stage one memorable moment from the lyrics: show the named subjects interacting, and express the mood or rhythm through posture, colour and a musical gesture.'],
  music: ['星光音乐棚', 'Design a children’s record sleeve. Show a performer or ensemble bringing this particular song to life through rhythm or movement in the setting suggested by the lyrics.'],
  yoga: ['情境瑜伽', 'Create a serene storybook landscape from the lesson with one main character demonstrating an actual pose named in the activity. Keep the whole body, balanced limbs and points of contact clearly visible.'],
  'spin-speak': ['口语翻翻乐', 'Illustrate the moment of speaking or responding in this particular language challenge. Show what the speakers are talking about through expressive faces, gestures and a concrete object or setting.'],
  doodle: ['涂鸦游戏', 'Illustrate a drawing coming to life: anchor the composition on a real target object from the vocabulary, with a few playful crayon marks around it.'],
  'move-match': ['动作答题', 'Stage a playful visual comparison with one or two recognizable examples from the actual groups. For grammar, depict a concrete situation illustrating the distinction.'],
  'picture-books': ['艺术表达 · 绘本', 'Compose the opening cover of a children’s picture book. Show the story’s main character at a specific turning point in their own world, keeping described character details consistent.'],
  courses: ['完整课程', 'Select one concrete experience linking the course theme and learning goal. Create a memorable landscape or tabletop narrative that suggests what learners will explore.'],
  'complete-course': ['整课教案作品', 'Frame the central inquiry of the lesson as a single discovery scene. Choose the setting and props from the actual lesson subject.'],
  'english-plus': ['英语融合活动', 'Choose the specific creative medium of the activity. Illustrate a concrete moment connecting its language goal with art, music or movement.'],
  'skills-training': ['能力训练', 'Illustrate learners practising the named skill in a recognizable situation. Let their gestures and a meaningful object reveal the target language task.'],
  'fun-practice': ['趣味练习', 'Illustrate one playful challenge tied to the actual exercise, such as finding an object or solving a clue. Center the object or action that makes this exercise distinctive.'],
  'themed-activities': ['主题活动', 'Create a scene for this specific event, holiday or growth theme. Emphasize one meaningful interaction with a setting and props drawn from the activity.'],
  'teaching-audio': ['教学音频', 'Paint an illustrated audio sleeve: show the source of the sounds or the scene evoked by the narration or music. Convey its tempo and mood through the composition.'],
  'teaching-video': ['教学视频', 'Create a landscape film poster for this classroom short: choose the main character, action and setting suggested by the saved video synopsis, with a single cinematic focal point.'],
  'teaching-materials': ['教学素材', 'Use one representative subject or action from the material. Compose it like an illustrated editorial plate with a clear silhouette at thumbnail size.'],
};

// Each studio owns its medium, palette, framing and visual motif. Keep the
// common instructions free of stylistic choices so the series stay distinct.
const libraryStyles = new Map<string, { art: string; scene: string }>([
  ['picture-books', {
    art: 'Transparent watercolour and fine graphite on ivory paper, delicate washes of dusty rose, lavender and honey. Intimate framing with a pale, quiet lower quarter.',
    scene: 'Frame one turning point in this story through a foreground detail. Keep the protagonist’s described features and one meaningful prop in the upper two thirds.',
  }],
  ['song', {
    art: 'Sunlit folk-art gouache with opaque brush marks, warm ochre, tomato red and petrol blue. A close, eye-level singalong with expressive faces and hands grouped in a gentle arc.',
    scene: 'In the world of the lyrics, show one or two of the song’s subjects singing, clapping or playing a small acoustic instrument. Echo the beat in repeating painted shapes.',
  }],
  ['music', {
    art: 'Polished 3D animated dance stage in midnight indigo, electric violet and luminous cyan, with star-shaped rim lights. A low, wide camera frames a full-body dancer mid-step.',
    scene: 'Keep hands and feet in view. A curved light trail follows the movement to the beat. Turn a single motif from this song into a glowing stage prop.',
  }],
  ['yoga', {
    art: 'Minimal flat vector landscape, broad smooth shapes in sage, mist blue and pale sand. Level horizon, soft morning light and generous open sky around a single balanced figure.',
    scene: 'Use the lesson’s setting and show one character holding the named yoga pose, or a relaxed standing pose if unspecified. Show the complete silhouette, natural joints, clear limb spacing and grounded points of contact.',
  }],
  ['doodle', {
    art: 'Chunky wax crayon drawing on warm white sketch paper, grainy strokes, uneven outlines and bright primary colours. Overhead close-up of a single large object on bare paper.',
    scene: 'Choose one easily recognised target from the vocabulary. A matching crayon at the edge has just finished its outline. Keep the surrounding paper bare except for a few short playful strokes. No scenery.',
  }],
  ['move-match', {
    art: 'Bold screen-printed sports comic, thick navy ink contours, lemon yellow and vermilion colour blocks, sparse halftone shadows. A strong diagonal pose with short speed lines.',
    scene: 'Show a learner reaching or stepping towards one of two contrasting examples from the actual answer groups. Use concrete objects or actions for grammar. Keep both choices legible in one continuous scene.',
  }],
]);

export function libraryCoverStyle(moduleId: string) {
  return libraryStyles.get(moduleId)?.art;
}

const coverRules = 'Full-bleed landscape 16:9 illustration for children. Keep the main silhouette readable at thumbnail size. Use the activity only for subject matter. No text, letters, numbers, logos, watermarks, borders or interface elements.';
const content = 'Activity content: {{subject}}';

// Preserve the exact template used to find historical prompt-keyed images.
// Other modules still use this template for generation.
const artDirection = 'Landscape 16:9 full-bleed cover for a children’s English learning library. Warm picture-book colours, soft coloured outlines, layered matte paper shapes. One clear focal point in the central crop. Use the supplied content as subject matter. No text, lettering, labels, logos, frames, interface, screenshots or collages.';
export function originalCoverTemplate(moduleId: string) {
  return [artDirection, coverDirections[moduleId][1], content].join('\n');
}

export const coverTemplates = Object.fromEntries(Object.keys(coverDirections).map(id => {
  const style = libraryStyles.get(id);
  return ['cover.' + id, { main: style ? [style.art, style.scene, coverRules, content].join('\n') : originalCoverTemplate(id) }];
}));
