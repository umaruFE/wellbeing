import sharp from 'sharp';

export class IncompleteWordArt extends Error {
  constructor() { super('未能分离完整的单词配图，请重新生成。'); }
}

// The word illustration brief asks for one outlined object on white. Work on
// that artwork only. A global white-to-alpha conversion also erases white fur,
// teeth and highlights inside the outline.
export async function doodleWordArt(input: Buffer, openCenter = false): Promise<Buffer> {
  const { data, info: { width, height } } = await sharp(input, { limitInputPixels: 16_777_216 })
    .resize(1536, 1536, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const size = width * height;
  const mask = new Uint8Array(size);
  const queue = new Uint32Array(size);
  for (let p = 0; p < size; p++) {
    const i = p * 4;
    const lo = Math.min(data[i], data[i + 1], data[i + 2]);
    const hi = Math.max(data[i], data[i + 1], data[i + 2]);
    // Retain dark outlines and saturated fills. Allow neutral shadows on the paper.
    if (data[i + 3] && (hi < 115 || hi - lo > 45)) mask[p] = 1;
  }

  function fill(start: number, from: number, to: number) {
    let count = 0;
    const add = (p: number) => {
      if (mask[p] !== from) return;
      mask[p] = to;
      queue[count++] = p;
    };
    add(start);
    for (let k = 0; k < count; k++) {
      const p = queue[k], x = p % width;
      if (x) add(p - 1);
      if (x + 1 < width) add(p + 1);
      if (p >= width) add(p - width);
      if (p + width < size) add(p + width);
    }
    return count;
  }

  // Ignore stray stars, borders and other detached decorations. The principal
  // object must be fully inside the canvas, with room for a transparent margin.
  let main = -1, largest = 0;
  for (let p = 0; p < size; p++) {
    if (mask[p] !== 1) continue;
    const count = fill(p, 1, 2);
    if (count <= largest) continue;
    const onEdge = queue.subarray(0, count).some(q =>
      q < width || q >= size - width || q % width === 0 || q % width === width - 1);
    if (!onEdge) { largest = count; main = p; }
  }
  if (main < 0 || largest < size * 0.01) throw new IncompleteWordArt();
  fill(main, 2, 3);
  for (let p = 0; p < size; p++) if (mask[p] !== 3) mask[p] = 0;
  fill(0, 0, 1);
  // Keep white interiors by default. For a loop (a necklace, ring, etc.)
  // clear its largest neutral opening, leaving small highlights untouched.
  if (openCenter) {
    let hole = -1, area = largest * 0.01;
    for (let p = 0; p < size; p++) {
      if (mask[p] !== 0) continue;
      const count = fill(p, 0, 2);
      if (count > area) { area = count; hole = p; }
    }
    if (hole !== -1) fill(hole, 2, 1);
  }
  for (let p = 0; p < size; p++) if (mask[p] === 1) data[p * 4 + 3] = 0;

  return sharp(data, { raw: { width, height, channels: 4 } })
    .trim({ threshold: 1 }).extend({ top: 24, bottom: 24, left: 24, right: 24, background: '#00000000' })
    .png().toBuffer();
}
