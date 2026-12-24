// Work in the illustration's native pixels so the downloaded PNG, editor and
// classroom share the same line breaks at every display size.
export const bookFont = '"Book Nunito", "Arial Rounded MT Bold", sans-serif';

function wrapLines(text, width, measure) {
  const paragraphs = text.split(/\r?\n/);
  // A teacher's explicit short lines are intentional. Fit them as written
  // instead of splitting phrases such as “Good night,” in two.
  if (paragraphs.length > 1 && paragraphs.every(line => line.trim().length <= 36)) {
    return paragraphs.map(line => line.trim());
  }
  const lines = [];
  for (const paragraph of paragraphs) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && measure(next) > width) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function layoutLettering(text, position, width, height, measure) {
  const side = position === 'left' || position === 'right';
  const boxWidth = width * (side ? 0.37 : 0.89);
  const boxHeight = height * (side ? 0.65 : 0.225);
  let lo = 1, hi = Math.floor(height * (side ? 0.185 : 0.112));
  let result;
  while (lo <= hi) {
    const size = Math.floor((lo + hi) / 2);
    const lengths = new Map();
    const length = value => {
      if (!lengths.has(value)) lengths.set(value, measure(value, size));
      return lengths.get(value);
    };
    const lines = wrapLines(text, boxWidth, length);
    const lineHeight = size * 1.16;
    const total = lines.length * lineHeight;
    if (size > 1 && (total > boxHeight || lines.some(line => length(line) > boxWidth))) {
      hi = size - 1;
    } else {
      const center = position === 'top' ? 0.137 : position === 'bottom' ? 0.86 : 0.46;
      const x = width * (position === 'left' ? 0.228 : position === 'right' ? 0.742 : 0.5);
      result = { lines, size, lineHeight, x, y: height * center - (total - lineHeight) / 2, boxWidth };
      lo = size + 1;
    }
  }
  return result;
}

export function drawIllustration(canvas, image, text, position) {
  const scale = Math.min(1, 2560 / Math.max(image.naturalWidth, image.naturalHeight));
  const w = canvas.width = Math.round(image.naturalWidth * scale);
  const h = canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, w, h);
  if (!text.trim()) return;
  const font = size => '900 ' + size + 'px ' + bookFont;
  const {lines, size, lineHeight, x, y, boxWidth} = layoutLettering(text.trim(), position, w, h, (value, px) => {
    ctx.font = font(px);
    return ctx.measureText(value).width;
  });
  // Feather the paper gently into the illustration; avoid a separate caption box.
  const direction = {
    left: [0,0,w*.52,0], right: [w,0,w*.46,0],
    top: [0,0,0,h*.32], bottom: [0,h,0,h*.68],
  }[position];
  const paper = ctx.createLinearGradient(...direction);
  paper.addColorStop(0, 'rgba(255,250,234,.74)');
  paper.addColorStop(.64, 'rgba(255,250,234,.52)');
  paper.addColorStop(1, 'rgba(255,250,234,0)');
  ctx.fillStyle = paper;
  ctx.fillRect(0,0,w,h);
  ctx.font = font(size);
  ctx.fillStyle = '#233854';
  ctx.strokeStyle = 'rgba(255,250,234,.7)';
  ctx.lineWidth = size * .064;
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, index) => {
    const baseline = y + lineHeight * index;
    ctx.strokeText(line, x, baseline, boxWidth);
    ctx.fillText(line, x, baseline, boxWidth);
  });
}
