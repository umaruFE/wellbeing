// Keep legacy scene descriptions from supplying a second, conflicting caption.
function sceneOnly(input, pageText) {
  let scene = String(input || '').replace(/\s+/g, ' ').trim();
  if (!scene) return '';
  const caption = String(pageText || '').replace(/\s+/g, ' ').trim();
  scene = scene.replace(/"[^"]*"|“[^”]*”|「[^」]*」|‘[^’]*’|(?:^|\s)'[^']*'(?=\s|[.,!?]|$)/g,
    quote => /[.!?。！？]["”」’']$/.test(quote) ? '.' : ' ');
  if (caption && /\s/.test(caption)) scene = scene.replaceAll(caption, /[.!?]$/.test(caption) ? '.' : '');
  return scene
    .replace(/\b(?:wordless|text[- ]free|unlettered|without (?:any )?(?:text|writing)|no (?:visible )?(?:writing|lettering|text))\b/gi, '')
    .replace(/\b(?:with\s+)?(?:a\s+|the\s+)?(?:handwritten\s+|printed\s+)?(?:title|caption|heading)\s+(?:above|below|beside)\s+/gi, 'featuring ')
    .replace(/\b(?:school\s+)?(?:posters?|banners?|worksheets?|signs?|flashcards?)\b/gi, 'colorful crayon drawing')
    .replace(/\b(?:blackboard|whiteboard|chalkboard)s?\b/gi, 'plain pastel wall')
    .replace(/黑板|白板/g, '浅色墙面').replace(/海报|标语牌|单词卡/g, '彩色蜡笔画')
    .replace(/\b(?:with\s+)?(?:a\s+|the\s+)?(?:(?:only|exact|visible|english|handwritten|large|short|page|printed|bold)\s+)*(?:caption|title|heading|text|typography|lettering|labels?|labelled|labeled|speech bubbles?|words?|inscription|slogan)\b[^.!?。！？]*/gi, '')
    .replace(/\b(?:says|reads|saying|reading|write|written|display)\s*:\s*[^.!?。！？]*/gi, '')
    .replace(/(?:画面只允许出现|写着|上书|标题|标注|题字|文字|字幕|标签|对话框|英文单词)[^。！？.!?]*/g, '')
    .replace(/(?:\s*[.。]){2,}/g, '.').replace(/\s+([.,!?。！？])/g, '$1')
    .replace(/^[.,，。\s]+/, '').replace(/\s+/g, ' ').trim();
}

export const defaultLettering = {
  visualStyle: 'Loose watercolor washes with expressive fine pen-and-ink lines, muted coral, blue and yellow. One landscape composition.',
  negative: 'duplicated words, additional text, watermark, misspelled words, logos, signatures, book mockup',
};

export function pageEnglish(page) {
  return String(page.text ?? page.subtitle ?? page.englishText ?? '').trim();
}

export function illustrationPrompt(page, { visualStyle, negative } = defaultLettering) {
  const text = pageEnglish(page);
  const scene = [page.imagePrompt, page.imageDescription]
    .map(input => sceneOnly(input, text))
    .find(value => /[a-z\u3400-\u9fff]/i.test(value)) ||
    'Children using art materials, colorful shapes and a space to draw.';
  if (!text) {
    return {
      prompt: [scene, visualStyle, 'Wordless illustration with blank surfaces.'].join(' '),
      negative_prompt: 'text, letters, typography, ' + negative,
    };
  }
  return {
    prompt: [
      `A full-page English language children’s illustration with the following exact visible English text: ${JSON.stringify(text)}.`,
      'Write every word once, with exact spelling, capitalization and punctuation.',
      'Very large legible, rounded, dark navy printed type, on empty warm cream space in the upper left of the illustration. The text is the focal point.',
      scene, visualStyle, 'The only lettering on this page is the requested English.',
    ].join(' '),
    negative_prompt: negative,
  };
}

// Save the requested text alongside the exact image it was generated with.
// Manual uploads and older books have no such marker and keep their captions.
export function illustratedPage(page, imageUrl) {
  return { ...page, imageUrl, imageText: pageEnglish(page), status: 'done', error: '' };
}
