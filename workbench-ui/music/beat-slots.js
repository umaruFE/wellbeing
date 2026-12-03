function beatSlots(character){return d.moverSlots?.[character] || ['','','',''];}
function beatSlotEditor(character){
 const slots=beatSlots(character);
 return '<fieldset class="mover-beat-editor"><legend>四拍动作</legend><div>'+slots.map((id,i)=>
   '<label>第 '+(i+1)+' 拍<select data-beat-slot="'+i+'"><option value="">待填</option>'+M.actionCatalog.map(a=>
   '<option value="'+E(a.id)+'"'+(a.id===id?' selected':'')+'>'+E(a.name)+'</option>').join('')+'</select></label>').join('')+'</div>'+
   B('AI 填充四格','fill-beat-slots','small')+'</fieldset>';
}
async function fillBeatSlots(el){
 const owner=d, character=M.moverCharacter(d);
 el.disabled=true; el.textContent='正在生成…';
 try{
   const c=d.creationConditions||{};
   const {data}=await window.WBWorkbenchApi.request('/api/ai/beat-song',{method:'POST',timeout:150000,
     body:{...musicServices.musicParameters(d,c),theme:c.topic||d.title||'',keywords:[],beatCount:d.beatCount||4,actionsOnly:true}});
   if(d!==owner || M.moverCharacter(d)!==character)return;
   d.moverSlots={...d.moverSlots,[character]:data.actions[character]};
   mark();refreshMoverWorkspace();
 }catch(error){toast(error.message);}finally{el.disabled=false;el.textContent='AI 填充四格';}
}
function moverBeatStrip(){
 const char=M.moverCharacter(d), slots=beatSlots(char);
 if(!slots.some(Boolean))return '';
 return '<div class="mover-beat-strip" aria-label="四拍动作">'+slots.map((id,i)=>
   '<span data-beat-circle="'+i+'">'+(id?roleImage(char,id):'')+'<b>'+E(id?actionName(id):'—')+'</b></span>').join('')+'</div>';
}
function syncBeatCircles(){
 if(!classroom||stage!=='mover')return;
 const beat=playing?Math.floor(playSeconds*(d.bpm||96)/60)%4:-1;
 app.querySelectorAll('[data-beat-circle]').forEach(node=>node.classList.toggle('on',Number(node.dataset.beatCircle)===beat));
}
