/** Each brief is individually configurable through the existing prompt library. */
export const coverDirections: Record<string, [string, string]> = {
  song: ['歌曲编唱屋', 'Design a children’s illustrated single cover. Stage one memorable moment from the lyrics: show the named subjects interacting, and express the mood or rhythm through posture, colour and a musical gesture.'],
  music: ['星光音乐棚', 'Design a children’s record sleeve. Show a performer or ensemble bringing this particular song to life through rhythm or movement in the setting suggested by the lyrics.'],
  yoga: ['情境瑜伽', 'Create a serene storybook landscape from the lesson with one main character demonstrating an actual pose named in the activity. Keep the whole body, balanced limbs and points of contact clearly visible.'],
  'spin-speak': ['口语翻翻乐', 'Illustrate the moment of speaking or responding in this particular language challenge. Show what the speakers are talking about through expressive faces, gestures and a concrete object or setting.'],
  doodle: ['涂鸦游戏', 'Illustrate a drawing coming to life: anchor the composition on a real target object from the vocabulary, with a few playful crayon marks around it.'],
  'move-match': ['分类游戏', 'Stage a playful visual comparison with one or two recognizable examples from the actual groups. For grammar, depict a concrete situation illustrating the distinction.'],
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
const artDirection = 'Landscape 16:9 full-bleed cover for a children’s English learning library. Warm picture-book colours, soft coloured outlines, layered matte paper shapes. One clear focal point in the central crop. Use the supplied content as subject matter. No text, lettering, labels, logos, frames, interface, screenshots or collages.';
export const coverTemplates = Object.fromEntries(Object.entries(coverDirections).map(([id, [, brief]]) =>
  ['cover.' + id, { main: [artDirection, brief, 'Activity content: {{subject}}'].join('\n') }]));
