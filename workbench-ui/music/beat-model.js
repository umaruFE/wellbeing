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
  function arrangementActionIds(draft) {
    const pool = moverLibrary(draft).actions.slice();
    const required = Math.min(8, draft.lines.length * 4);
    for (const {id} of moverActions(draft)) {
      if (pool.length >= required) break;
      if (!pool.includes(id)) pool.push(id);
    }
    return pool;
  }
  function arrangeSongActions(draft, random=Math.random) {
    const pool = arrangementActionIds(draft);
    let previous = [];
    draft.lines.forEach((_, row) => {
      const choices = pool.filter(id => !previous.includes(id));
      const slots = Array.from({length:4}, () => choices.splice(Math.floor(random() * choices.length), 1)[0]);
      writeBeatSlots(draft, row, slots);
      previous = slots;
    });
  }
