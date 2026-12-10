  // Older activities may have one shared four-beat pattern per character.
  function beatSlots(draft, row) {
    const placement = draft.placements?.[row];
    const legacy = moverSelection(placement, 'actions');
    const saved = placement?.beatActions || (legacy.length ? legacy : draft.moverSlots?.[moverCharacter(draft)]);
    return Array.from({length:4}, (_, i) => moverActions(draft).some(a => a.id === saved?.[i]) ? saved[i] : '');
  }
  function writeBeatSlots(draft, row, slots) {
    draft.placements ??= [];
    const previous = draft.placements[row] || {};
    draft.placements[row] = {...previous, actions:[...new Set(slots.filter(Boolean))], beatActions:slots};
    delete draft.placements[row].action;
    if (draft.lyricReview?.placements && Object.prototype.hasOwnProperty.call(draft.lyricReview.placements, String(row))) {
      delete draft.lyricReview.placements[String(row)];
      if (Object.values(draft.lyricReview).every(items => !Object.keys(items).length)) delete draft.lyricReview;
    }
  }
  function arrangementActionIds(draft) {
    const pool = moverLibrary(draft).actions.slice();
    const required = draft.lines.length ? 2 : 0;
    for (const {id} of moverActions(draft)) {
      if (pool.length >= required) break;
      if (!pool.includes(id)) pool.push(id);
    }
    return pool;
  }
  function arrangeSongActions(draft, random=Math.random) {
    const pool = arrangementActionIds(draft);
    if (pool.length < 2) return;
    let prev = null, prevFirst = '', prevSecond = '';
    draft.lines.forEach((_, row) => {
      let first, second;
      if (pool.length >= 4) {
        const candidates = pool.filter(id => !prev?.has(id));
        first = candidates.splice(Math.floor(random() * candidates.length), 1)[0];
        second = candidates[Math.floor(random() * candidates.length)];
      } else if (pool.length === 3) {
        const fresh = pool.filter(id => !prev?.has(id));
        first = fresh[Math.floor(random() * fresh.length)];
        const rest = pool.filter(id => id !== first);
        second = rest[Math.floor(random() * rest.length)];
      } else if (row === 0) {
        const copy = pool.slice();
        first = copy.splice(Math.floor(random() * copy.length), 1)[0];
        second = copy[0];
      } else {
        first = prevSecond;
        second = prevFirst;
      }
      writeBeatSlots(draft, row, [first, second, first, second]);
      prev = new Set([first, second]);
      prevFirst = first;
      prevSecond = second;
    });
  }
