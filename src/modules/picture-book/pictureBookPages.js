import { pageTextPosition, textPositions } from './illustrationPrompt.mjs';

const firstText = (...values) => values.find(value => typeof value === 'string' && value.trim())?.trim() || '';

// Older saved books use img/subtitle; the editor writes imageUrl/text.
export function teachingButtonProps({ pages, title, music }, onPresent, emptyLabel) {
  const slides = Array.isArray(pages) ? pages.map(page => {
    const textPosition = pageTextPosition(page);
    return {
      image: firstText(page?.imageUrl, page?.img),
      text: firstText(page?.text, page?.subtitle, page?.englishText),
      ...(textPosition ? { textPosition } : {}),
      ...(typeof page?.imageText === 'string' && page.imageText.trim() ? { imageText: page.imageText } : {}),
    };
  }).filter(slide => slide.image || slide.text) : [];

  if (!slides.length) return { disabled: true, title: emptyLabel };
  return {
    onClick: event => onPresent({ pages: slides, title, music, trigger: event?.currentTarget }),
  };
}

// Historical books and uploaded pictures still need a caption. A revised
// sentence supersedes its old image until the teacher regenerates that page.
export function pageDisplay(page, failedImage) {
  const generated = !page.textPosition && typeof page.imageText === 'string';
  const changed = generated && page.text && page.imageText !== page.text;
  const image = changed ? '' : page.image;
  const failed = Boolean(image && image === failedImage);
  const showImage = Boolean(image && !failed);
  const embedded = showImage && (textPositions.includes(page.textPosition) || (generated && page.imageText === page.text));
  return { showImage, failed, caption: embedded ? '' : page.text, alt: embedded ? page.text : '' };
}
