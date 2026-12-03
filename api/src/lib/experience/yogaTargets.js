(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YogaTargetRanges = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Keep offsets in the original subtitle so speech, editing and highlighting share the same text.
  function targetRanges(text, goals) {
    const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = [];
    for (const goal of goals) {
      const parts = goal.split(/\.{3,}|…+|_{2,}|\{word\}/i);
      const literals = parts.map(part => part.trim().replace(/[.!?,;:]+$/, '').trim()).filter(Boolean);
      if (!literals.length) continue;
      const token = "[a-zA-Z]+(?:['’-][a-zA-Z]+)*";
      const fixed = literals.map(part => escapeRegex(part).replace(/\s+/g, '\\s+').replace(/['’]/g, "['’]"));
      // Treat each fixed fragment independently in a multi-blank grammar exercise.
      // This also bounds matching work when a teacher enters many repeated blanks.
      let pattern = fixed.length <= 2 ? fixed.join(`(?:\\s+${token}){1,4}\\s+`) : '(?:' + fixed.join('|') + ')';
      if (fixed.length === 1 && parts.length > 1 && !parts[parts.length-1].trim().replace(/[.!?]/g,'')) {
        // A trailing blank completes the sentence frame, including its spoken noun phrase.
        pattern += `(?:\\s+${token}){1,4}`;
      }
      const re = new RegExp('(^|[^a-zA-Z0-9])(' + pattern + ')(?![a-zA-Z0-9])', 'gi');
      let match;
      while ((match = re.exec(text))) matches.push([match.index + match[1].length, re.lastIndex]);
    }
    matches.sort((a,b) => a[0]-b[0] || b[1]-a[1]);
    const ranges = [];
    for (const [start,end] of matches) {
      const last = ranges[ranges.length-1];
      if (last && (start < last[1] || /^\s+$/.test(text.slice(last[1],start)))) last[1] = Math.max(last[1],end);
      else ranges.push([start,end]);
    }
    return ranges;
  }
  return targetRanges;
});
