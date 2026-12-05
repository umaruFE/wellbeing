let beatArrangementUndo;
function fillBeatSlots() {
  if (classroom || view !== 'edit' || stage !== 'mover' || !d.lines.length) return;
  const previous = clone(d.placements || []);
  M.arrangeSongActions(d);
  beatArrangementUndo = {draft:d, previous, after:JSON.stringify(d.placements)};
  mark(); refreshMoverWorkspace();
  toast('已为 ' + d.lines.length + ' 行歌词编排四拍动作', true);
}
function beatSlotEditor(row) {
  const slots = M.beatSlots(d,row), options = M.moverLibrary(d).actions;
  const catalog = M.moverActions(d);
  const extra = M.moverCharacter(d)==='poppy' ? catalog.filter(a=>a.description && !options.includes(a.id)) : [];
  const option = (a,id) => '<option value="'+E(a.id)+'"'+(a.id===id?' selected':slots.includes(a.id)?' disabled':'')+'>'+E(a.name)+'</option>';
  return '<div class="mover-line-beats" role="group" aria-label="第 '+(row+1)+' 行四拍动作">'+slots.map((id,i)=>
    '<label><span>第 '+(i+1)+' 拍</span><select data-beat-slot="'+i+'" data-row="'+row+'" aria-label="第 '+(row+1)+' 行第 '+(i+1)+' 拍动作"><option value="">待填</option>'+
    catalog.filter(a=>options.includes(a.id)).map(a=>option(a,id)).join('')+
    (extra.length?'<optgroup label="更多 Poppy 动作">'+extra.map(a=>option(a,id)).join('')+'</optgroup>':'')+
    '</select></label>').join('')+'</div>';
}
function changeBeatSlot(el) {
  const row=Number(el.dataset.row), beat=Number(el.dataset.beatSlot);
  if (classroom || !d.lines[row] || !Number.isInteger(beat) || beat<0 || beat>3) return;
  const slots=M.beatSlots(d,row);
  if (el.value && slots.some((id,index)=>index!==beat && id===el.value)) {
    el.value=slots[beat];
    toast('这一句已使用该动作，请选择其他动作',true);
    return;
  }
  if(el.value && !M.moverLibrary(d).actions.includes(el.value))M.setMoverLibrary(d,'actions',[...M.moverLibrary(d).actions,el.value]);
  slots[beat]=el.value;
  M.writeBeatSlots(d,row,slots); mark(); refreshMoverWorkspace('[data-beat-slot="'+beat+'"][data-row="'+row+'"]');
}
function moverBeatStrip(row=currentLyricIndex()){
  const slots=M.beatSlots(d,row), char=M.moverCharacter(d);
  return '<div class="mover-beat-strip" data-beat-row="'+row+'" aria-label="四拍动作"'+(slots.some(Boolean)?'':' hidden')+'>'+slots.map((id,i)=>
    '<span data-beat-circle="'+i+'">'+(id?roleImage(char,id):'')+'<b>'+E(id?actionName(id):'—')+'</b></span>').join('')+'</div>';
}
function syncBeatCircles(){
  if (!classroom || stage !== 'mover') return;
  const row = moverClassView === 'arrange' ? moverClassRow : currentLyricIndex();
  const strip = app.querySelector('[data-beat-row]');
  if (strip && Number(strip.dataset.beatRow) !== row) strip.outerHTML = moverBeatStrip(row);
  const start = d.lines[row]?.time || 0, end = d.lines[row]?.end ?? d.lines[row+1]?.time ?? M.songDuration(d);
  const beat = playing && playSeconds >= start && playSeconds < end ? Math.floor(4*(playSeconds-start)/(end-start)) : -1;
  app.querySelectorAll('[data-beat-circle]').forEach(node=>node.classList.toggle('on',Number(node.dataset.beatCircle)===beat));
}
