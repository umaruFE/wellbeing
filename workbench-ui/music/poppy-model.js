  const sharedActionIds = new Set(sharedActions.map(action => action.id));
  const poppyOnly = id => !!id && !sharedActionIds.has(id) && poppyActions.some(action => action.id === id);
  const actionCatalog = sharedActions.map(action => poppyActions.find(item => item.id === action.id) || action)
    .concat(poppyActions.filter(action => !sharedActionIds.has(action.id)));
  function moverActions(d) {
    return moverCharacter(d) === 'poppy' ? actionCatalog : sharedActions;
  }

  function switchPoppyMoves(d, nextCharacter) {
    const leaving = moverCharacter(d) === 'poppy';
    if (!leaving && nextCharacter !== 'poppy') return;
    const library = moverLibrary(d);
    if (leaving) {
      d.poppyLibrarySelection = library.actions.filter(poppyOnly);
      d.moverLibrary = {...library, actions:library.actions.filter(id => !poppyOnly(id))};
    } else {
      const extras = d.poppyLibrarySelection || poppyActions.map(action => action.id).filter(poppyOnly);
      d.moverLibrary = {...library, actions:[...library.actions, ...extras]};
      delete d.poppyLibrarySelection;
    }
    d.moverCatalogVersion = 2;
    for (const placement of d.placements || []) {
      if (!placement) continue;
      if (leaving) {
        const exclusive = moverSelection(placement, 'actions').filter(poppyOnly);
        const beats = placement.beatActions?.map(action => poppyOnly(action) ? action : '');
        if (!exclusive.length && !beats?.some(Boolean)) continue;
        placement.poppyMoves = {actions:exclusive, beats};
        placement.actions = moverSelection(placement, 'actions').filter(id => !poppyOnly(id));
        delete placement.action;
        if (beats) placement.beatActions = placement.beatActions.map(action => poppyOnly(action) ? '' : action);
      } else if (placement.poppyMoves) {
        const stored = placement.poppyMoves;
        if (placement.beatActions) {
          placement.beatActions = placement.beatActions.map((action, i) => action || stored.beats?.[i] || '');
          placement.actions = [...new Set(placement.beatActions.filter(Boolean))];
        } else {
          placement.actions = [...new Set([...moverSelection(placement, 'actions'), ...stored.actions])];
        }
        delete placement.poppyMoves;
      }
    }
  }
