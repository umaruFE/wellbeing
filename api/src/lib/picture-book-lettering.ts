type PageFields = {
  pageType?: string;
  imageUrl?: string;
  imageText?: string;
  textPosition?: string;
  text?: string;
  subtitle?: string;
  englishText?: string;
};

// An older editor can finish an image job after a deployment and submit only
// the image and English. Store its layout on write, without changing originals
// that already have lettering baked in or an explicit placement preference.
export function bookTextPosition(page?: PageFields | null) {
  if (!page) return '';
  const position = page.textPosition;
  if (position && ['left', 'top', 'right', 'bottom'].includes(position)) return position;
  if (position === 'original' || !page.imageUrl || String(page.imageText || '').trim()) return '';
  if (!String(page.text ?? page.subtitle ?? page.englishText ?? '').trim()) return '';
  return page.pageType === 'cover' ? 'left' : 'top';
}

export function withBookLettering<T extends { pages?: PageFields[] }>(book: T): T {
  if (!Array.isArray(book?.pages)) return book;
  const pages = book.pages.map(page => {
    const textPosition = bookTextPosition(page);
    return textPosition && page.textPosition !== textPosition ? { ...page, textPosition } : page;
  });
  return { ...book, pages };
}
