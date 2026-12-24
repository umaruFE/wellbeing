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

export const defaultIllustration = {
  visualStyle: 'A single full-bleed landscape illustration for young children. Delicate pen outlines, soft translucent watercolor washes, warm and playful faces, natural paper grain, gentle sunlight, a restrained palette with touches of bright color. Wordless art with clean, unmarked surfaces.',
  negative: 'text, letters, handwriting, numbers, typography, logos, signatures, watermark, labels, border, book mockup, multiple panels',
};

export const textPositions = ['left', 'top', 'right', 'bottom'];

const composition = {
  left: 'Asymmetrical composition. Cluster the characters and important details in the RIGHT half. The entire LEFT half is wide open pale negative space with a delicate light wash.',
  right: 'Asymmetrical composition. Cluster the characters and important details in the LEFT half. The entire RIGHT half is wide open pale negative space with a delicate light wash.',
  top: 'Place all characters and important objects in the lower two thirds. The top third is airy and empty, a pale wash fading to ivory.',
  bottom: 'Place the scene and faces above the lower third. Keep the lower third a spacious and empty pale foreground.',
};

export function pageEnglish(page) {
  return String(page.text ?? page.subtitle ?? page.englishText ?? '').trim();
}

export function illustrationPosition(page) {
  if (textPositions.includes(page.textPosition)) return page.textPosition;
  return page.pageType === 'cover' ? 'left' : 'top';
}

// Older drafts can contain the English and an unlettered image but no placement.
// Only keep the original pixels when a previous renderer wrote into them, or
// the teacher explicitly chose the original. Never change saved data on open.
export function pageTextPosition(page) {
  if (!page) return '';
  if (textPositions.includes(page.textPosition)) return page.textPosition;
  if (page.textPosition === 'original' || String(page.imageText || '').trim() || !page.imageUrl || !pageEnglish(page)) return '';
  return illustrationPosition(page);
}

export function illustrationPrompt(page, { visualStyle, negative } = defaultIllustration) {
  const scene = [page.imagePrompt, page.imageDescription]
    .map(input => sceneOnly(input, pageEnglish(page)))
    .find(value => /[a-z\u3400-\u9fff]/i.test(value)) ||
    'Children using art materials, colorful shapes and a space to draw.';
  return {
    prompt: [scene, composition[illustrationPosition(page)], visualStyle].join(' '),
    negative_prompt: negative,
  };
}

export function illustratedPage(page, imageUrl) {
  return { ...page, imageUrl, imageText: undefined, textPosition: illustrationPosition(page), status: 'done', error: '' };
}
