let beatArrangementUndo;
function fillBeatSlots() {
  if (classroom || view !== 'edit' || stage !== 'mover' || !d.lines.length) return;
  const previous = clone(d.placements || []);
  M.arrangeSongActions(d);
  beatArrangementUndo = {draft:d, previous, after:JSON.stringify(d.placements)};
  mark(); refreshMoverWorkspace();
  toast('已为 ' + d.lines.length + ' 行歌词编排动作', true);
}
function beatSlotEditor(row) {
  const slots = M.beatSlots(d,row), catalog = M.moverActions(d);
  const action = id => catalog.find(item => item.id === id);
  return '<div class="mover-line-beats" role="group" aria-label="第 '+(row+1)+' 行四拍动作，拖动右侧动作卡片到动作位">'+slots.map((id,i)=>{
    const item = action(id), name = item ? actionName(id) : '拖入动作';
    return '<div class="mover-beat-slot" data-drop-beat="'+i+'" aria-label="第 '+(row+1)+' 行第 '+(i+1)+' 拍动作">'+
      '<span class="mover-beat-slot-number">'+(i+1)+'</span>'+
      (item ? '<div class="mover-beat-selected">'+roleImage(M.moverCharacter(d),id)+'<strong>'+E(name)+'</strong><button type="button" class="mover-beat-remove" data-action="mover-beat-remove" data-row="'+row+'" data-beat="'+i+'" aria-label="移除第 '+(row+1)+' 行第 '+(i+1)+' 拍动作">×</button></div>' : '<span class="mover-beat-empty">拖入动作卡片</span>')+
      '</div>';
  }).join('')+'</div>';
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
  const beat = playing && playSeconds >= start && playSeconds < end ? Math.floor(4*(playSeconds-start)/(end-start)) : -1;
  const next = beat < 0 ? null : app.querySelector('[data-beat-row="'+row+'"] [data-beat-circle="'+beat+'"]');
  const previous = app.querySelector('[data-beat-circle].on');
  if (previous === next) return;
  previous?.classList.remove('on');
  previous?.removeAttribute('aria-current');
  next?.classList.add('on');
  next?.setAttribute('aria-current','step');
}
