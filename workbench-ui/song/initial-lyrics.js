function openInitialLyrics(){
 flushTags();
 close();
 const original=songServices?.originalLyrics(draft.melodyId)||[];
 dialog('填写歌词',`<label for="initial-lyrics">每行一句歌词</label><textarea id="initial-lyrics" name="initial-lyrics" rows="8" required>${E(original.join('\n'))}</textarea><p class="hint">${original.length?'已带入原曲歌词，可以直接采用，也可以逐行修改。':'输入或粘贴至少一句要唱的歌词。'}</p>`,B('取消','close')+B('进入编词与排练','initial-lyrics-use','primary'));
 $('#initial-lyrics').focus();
}

function useInitialLyrics(){
 const field=$('#initial-lyrics');
 const lines=field.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 if(!lines.length){
  field.setCustomValidity('请至少填写一句歌词。');
  field.reportValidity();
  field.setCustomValidity('');
  return;
 }
 const next=M.setSongLines(draft,lines.map(text=>({text})));
 const melodyTitle=M.melodies.find(m=>m.id===draft.melodyId)?.title||'';
 if(!next.songTitle||!/[a-z]/i.test(next.songTitle)||/[\u4e00-\u9fff]/.test(next.songTitle)||(melodyTitle&&next.songTitle.trim().toLowerCase()===melodyTitle.trim().toLowerCase())){
  next.songTitle=M.songTitle({...next,songTitle:''});
 }
 enterSongRehearsal(next);
}

function enterSongRehearsal(next){
 changed(next);ui.scoreEdit=null;ui.step=2;ui.row=0;ui.blankId=row()?.blanks[0]?.id;
 close();render();window.scrollTo(0,0);focusScoreLine();
}

function reviewInitialLyrics(next,source,errorMessage){
 const melody=M.melodies.find(item=>item.id===draft.melodyId);
 const context=[melody?.title,draft.settings.theme,...M.languageGoals(draft.settings)].filter(Boolean).map(E).join(' · ');
 ui.generation={draftId:draft.id,revision:draft.revision,candidate:next};
 dialog(source==='ai'?'核对 AI 生成的歌词':'核对内置填词示例',
  `${errorMessage?`<p role="alert">AI 未能生成歌词。${E(errorMessage)} 下面是可直接使用的内置示例。</p>`:''}${context?`<p class="hint">${context}</p>`:''}<h3>${E(M.songTitle(next))}</h3>${next.lines.map(line=>`<p>${E(line.text)}</p>`).join('')}<p>候选词库：${next.words.map(word=>E(word.text)).join(' / ')}</p><p class="hint">采用后可逐句修改歌词、设置填空并试唱。</p>`,
  (errorMessage?B('填写歌词','initial-lyrics')+B('重试 AI 生成','generate'):B('返回','close'))+B('采用并进入编词与排练','generation-apply','primary'));
}

function showLocalExample(){
 flushTags();close();reviewInitialLyrics(M.generateExample(draft),'local');
}

async function generate(){
 if(!songBackend){showLocalExample();return;}
 flushTags();
 const {id,revision}=draft,controller=new AbortController();
 songGeneration?.abort();songGeneration=controller;
 const alternatives=B('填写歌词','initial-lyrics')+B('使用内置示例','local-example');
 dialog('正在生成歌词','<p role="status">AI 正在根据本课设置创作歌词和词库。等待时也可以改用内置示例或自己填写。</p>',alternatives+B('取消生成','close'));
 let next;
 try{
  next=await songServices.composeSong(M,draft,controller.signal);
 }catch(error){
  if(songGeneration!==controller)return;
  songGeneration=null;
  const reason=/超时|timeout/i.test(error.message)?'等待歌词超时。':error.status===401?'登录已过期。':error.status===403?'当前账号或预览没有生成权限。':'生成服务暂时没有返回可用的歌词。';
  reviewInitialLyrics(M.generateExample(draft),'local',reason);
  return;
 }
 if(songGeneration!==controller)return;
 songGeneration=null;
 if(draft?.id!==id||draft.revision!==revision){
  dialog('本课设置已更新','<p>请按最新设置重新生成歌词。</p>',B('返回','close')+B('重新生成','generate','primary'));
  return;
 }
 reviewInitialLyrics(next,'ai');
}
