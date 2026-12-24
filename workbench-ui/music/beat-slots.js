let beatArrangementUndo;
function fillBeatSlots() {
  if (classroom || view !== 'edit' || stage !== 'mover' || !d.lines.length) return;
  const previous = clone(d.placements || []);
  M.arrangeSongActions(d);
  beatArrangementUndo = {draft:d, previous, after:JSON.stringify(d.placements)};
  mark(); refreshMoverWorkspace();
  toast(d.wholeTrack ? '已为整首歌曲编排循环动作' : '已为 ' + d.lines.length + ' 行歌词编排动作', true);
}
function beatSlotEditor(row) {
  const character=M.moverCharacter(d);
  return `<div class="mover-line-beats">${M.beatSlots(d,row).map((id,beat)=>
    `<button type="button" data-action="open-beat-options" data-drop-beat="${beat}" data-row="${row}" data-beat-slot="${beat}" aria-haspopup="dialog" aria-label="第 ${row+1} 句第 ${beat+1} 拍，${E(id?actionName(id):'选择动作')}">
      <small>${beat+1} ▾</small>${id?roleImage(character,id):'<b>＋</b>'}<span>${E(id?actionName(id):'选动作')}</span>
    </button>`).join('')}</div>`;
}
function showBeatOptions(row,beat){
  const character=M.moverCharacter(d),current=M.beatSlots(d,row)[beat];
  const button=(id,name)=>B((id?roleImage(character,id):'<b>×</b>')+'<span>'+E(name)+'</span>','choose-beat','beat-option',`data-row="${row}" data-beat="${beat}" data-value="${E(id)}" aria-pressed="${current===id}"`);
  modal('第 '+(row+1)+' 句 · 第 '+(beat+1)+' 拍',`<div class="beat-options">${button('','清空')}${M.arrangementActionIds(d).map(id=>button(id,actionName(id))).join('')}</div>`,B('取消','close'));
}
function changeBeatSlot(el) {
  setMoverBeat(Number(el.dataset.row), Number(el.dataset.beatSlot), el.value);
}
function clearMoverBeat(row, beat) {
  const slots = M.beatSlots(d, row);
  if (!Number.isInteger(row) || !Number.isInteger(beat) || !slots[beat]) return;
  slots[beat] = '';
  M.writeBeatSlots(d, row, slots);
  mark();
  refreshMoverWorkspace('[data-drop-beat="'+beat+'"]');
}
function setMoverBeat(row, beat, value) {
  if (classroom || view !== 'edit' || stage !== 'mover' || !d.lines[row]) return;
  const slots = M.beatSlots(d, row);
  const index = beat ?? slots.indexOf('');
  if (index < 0 || index >= slots.length) {
    toast('四拍已填满，请把动作拖到要替换的动作位。', true);
    return;
  }
  if (value && !M.moverLibrary(d).actions.includes(value)) {
    M.setMoverLibrary(d, 'actions', [...M.moverLibrary(d).actions, value]);
  }
  slots[index] = value;
  M.writeBeatSlots(d, row, slots);
  mark();
  refreshMoverWorkspace('[data-beat-slot="'+index+'"][data-row="'+row+'"]');
  return true;
}
function dropMoverPlacement(row, type, value, beat) {
  if (type === 'action') return setMoverBeat(row, beat, value);
  return applyPreparedPlacement({dataset:{row:String(row),type,value}}, false, false, true);
}
function assignMoverFromUi(row,type,value) {
  try { M.assign(d,row,type,value); return true; }
  catch (error) { toast(error.message,true); return false; }
}
function moverBeatStrip(row=currentLyricIndex()){
  const slots=M.beatSlots(d,row), char=M.moverCharacter(d);
  return '<div class="mover-beat-strip" data-beat-row="'+row+'" aria-label="本句四个动作位">'+slots.map((id,i)=>
    '<span data-beat-circle="'+i+'">'+(id?roleImage(char,id):'')+'<b>'+E((i+1)+' · '+(id?actionName(id):'自由动作'))+'</b></span>').join('')+'</div>';
}
function syncBeatCircles(){
  if (!classroom || stage !== 'mover') return;
  const row = moverClassView === 'arrange' ? moverClassRow : currentLyricIndex();
  const start = d.lines[row]?.time || 0, end = d.lines[row]?.end ?? d.lines[row+1]?.time ?? M.songDuration(d);
  const beatSeconds = d.wholeTrack ? 1 : (end - start) / 4;
  const beat = playing && playSeconds >= start && playSeconds < end ? Math.floor((playSeconds - start) / beatSeconds) % 4 : -1;
  const next = beat < 0 ? null : app.querySelector('[data-beat-row="'+row+'"] [data-beat-circle="'+beat+'"]');
  const previous = app.querySelector('[data-beat-circle].on');
  if (previous === next) return;
  previous?.classList.remove('on');
  previous?.removeAttribute('aria-current');
  next?.classList.add('on');
  next?.setAttribute('aria-current','step');
}
