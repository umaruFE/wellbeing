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
  }
  function arrangeSongActions(draft, random=Math.random) {
    const pool = moverLibrary(draft).actions.slice();
    for (const {id} of moverActions(draft)) {
      if (pool.length >= 4) break;
      if (!pool.includes(id)) pool.push(id);
    }
    let previous = [];
    draft.lines.forEach((_, row) => {
      const choices = pool.filter(id => !previous.includes(id));
      const take = () => choices.splice(Math.floor(random() * choices.length), 1)[0];
      const a = take(), b = take();
      writeBeatSlots(draft, row, [a,b,a,b]);
      previous = [a,b];
    });
  }
