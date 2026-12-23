"""Apply the old platform services to the frozen song and music controllers."""

from pathlib import Path
import json
import re


def replace(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Expected one song/music integration anchor: {old[:130]}")
    return text.replace(old, new, 1)


def script(text, source, update):
    pattern = rf'(<script\b[^>]*data-build-source="{re.escape(source)}"[^>]*>)(.*?)(</script>)'
    result, count = re.subn(pattern, lambda p: p[1] + update(p[2]) + p[3], text, flags=re.S)
    if count != 1:
        raise ValueError(f"Expected one embedded script for {source}")
    return result


def song(text):
    text = replace(text, 'let autoSaveTimer=null,saveChain=Promise.resolve();', '''let autoSaveTimer=null,saveChain=Promise.resolve(),songGeneration;
const songServices=window.WBSongMusicBackend;
const songBackend=songServices?.createCollection('song',KEY,(row,id)=>songServices.hydrateSong(M,row,id),()=>syncSaveState());
const pendingSongDraft=id=>M.loadLibrary(storage,KEY,{legacyKey:LEGACY_KEY}).items.find(item=>item.id===id);
function syncSongBackend(){return songBackend?.flush(pendingSongDraft)??Promise.resolve(true);}
async function startSongBackend(){
 try{
  await songServices.loadMelodies(M,A);
 }catch(e){toast('后台曲库加载失败：'+e.message);}
 try{
  if(loaded.error)throw Error(loaded.error);
  const next=await songBackend.load(items),write=M.saveLibrary(storage,KEY,next);
  if(!write.ok)throw Error(write.error);
  loaded=M.loadLibrary(storage,KEY,{legacyKey:LEGACY_KEY});items=loaded.items;
  await syncSongBackend();
 }catch(e){storageError=e.message;}
 render();
}''')
    text = replace(text, "dirty?'保存中…':'已保存';}", "dirty?'保存中…':songBackend?.error?'后台同步失败':songBackend?.pending?'正在同步后台…':songBackend?'已同步后台':'已保存';}")
    text = replace(text, "message.textContent=storageError||'';", "message.textContent=storageError||songBackend?.error||'';")
    text = replace(text, "retry.hidden=ui.saveState!=='error';", "retry.hidden=ui.saveState!=='error'&&!songBackend?.error;")
    text = replace(text, "function saveDraft(ready=false,goHome=false,automatic=false){", "async function saveDraft(ready=false,goHome=false,automatic=false){")
    text = replace(text, "ui.saveState='saved';ui.saveConflict=null;\n if(goHome)", '''ui.saveState='saved';ui.saveConflict=null;
 if(songBackend){
  try{songBackend.queue(draft);if(!await syncSongBackend())throw Error(songBackend.error);}
  catch(e){storageError=e.message;ui.saveState='error';syncSaveState();if(!automatic)toast(e.message);return false;}
 }
 if(goHome)''')
    text = replace(text, " if(ui.session){if(!persistClassroom())", " if(songGeneration)return false;\n if(ui.session){if(!persistClassroom())")
    text = replace(text, " return true;\n}\nasync function switchModule", " return syncSongBackend();\n}\nasync function switchModule")
    text = replace(text, "function close(){stopReviewMedia();ui.generation=null;", "function close(){songGeneration?.abort();songGeneration=null;stopReviewMedia();ui.generation=null;")
    text = replace(text, "function propose(operation='optimize'){", "async function propose(operation='optimize'){")
    text = replace(text, "const c=ui.candidate;dialog(operation===", '''const original=ui.candidate;let c=original;
 if(songBackend){
  const controller=new AbortController();songGeneration?.abort();songGeneration=controller;
  dialog('正在调整歌词','<p role="status">正在调用后台生成调整候选…</p>',B('取消调整','close'));
  try{c=await songServices.rewriteSong(M,draft,original,controller.signal);}
  catch(e){if(songGeneration===controller){close();toast(e.message);}return;}
  if(songGeneration!==controller||draft?.id!==c.draftId||draft.revision!==c.baseRevision)return;
  songGeneration=null;ui.candidate=c;
 }
 dialog(operation===''')
    text = replace(text, "'<p class=\"hint\">本地示例 · 未接入真实 AI</p>'", "(songBackend?'<p class=\"hint\">后台生成候选，采用前可编辑。</p>':'<p class=\"hint\">本地示例 · 未接入真实 AI</p>')")
    text = replace(text, "if(hasPendingChanges()){e.preventDefault();", "if(hasPendingChanges()||songBackend?.pending){e.preventDefault();")
    text = replace(text, "else if(a==='delete-activity-confirm'){const result=", "else if(a==='delete-activity-confirm'){if(songBackend)await songBackend.remove(ui.deleteActivity);const result=")
    text = replace(text, "return word.image.kind==='upload'?", "return ['upload','remote'].includes(word.image.kind)?")
    text = replace(text, "function upload(file){if(!file)return;", "async function upload(file){if(!file)return;")
    text = replace(text, "&&wordBy(wordId,wordEditDraft());const reader=new FileReader();", '''&&wordBy(wordId,wordEditDraft());
 if(songBackend){
  try{
   const value=await window.WBWorkbenchApi.upload(file,'song-writing');
   if(!active())return;
   stageWord(M.upsertWord(wordEditDraft(),{...wordBy(wordId,wordEditDraft()),image:{kind:'remote',value}}));
   pictureDialog(wordId);toast('图片已上传，保存修改后生效');
  }catch(e){if(active())toast(e.message);}
  return;
 }
 const reader=new FileReader();''')
    text = replace(text, "const audio=A.createPlayer({", "const audio=(options=>songServices?.audioPlayer(A,options,()=>songPlaybackMode())??A.createPlayer(options))({")
    text = replace(text, "const libraryAudio=A.createPlayer({", "const libraryAudio=(options=>songServices?.audioPlayer(A,options,()=>ui.library?.mode||'accompaniment')??A.createPlayer(options))({")
    text = replace(text, "return mode==='accompaniment'&&['twinkle','row','mary','frere','london','macdonald'].includes(id);", "return !!songServices?.songAudioSource(id,mode)||(mode==='accompaniment'&&['twinkle','row','mary','frere','london','macdonald'].includes(id));")
    text = replace(text, "const playLabel=vocal?U('原曲示唱音频待接入'):available?", "const playLabel=vocal&&!available?U('原曲示唱音频待接入'):available?")
    text = replace(text, "${vocal?'原曲示唱 · 音频待接入':available?'伴奏模式 · 合成旋律参考':U('伴奏音频待接入')}", "${songServices?.songAudioSource(d.melodyId,songPlaybackMode())?(vocal?'原曲示唱':'伴奏'):vocal?'原曲示唱 · 音频待接入':available?'伴奏模式 · 合成旋律参考':U('伴奏音频待接入')}")
    text = replace(text, "</p>':vocal?'<p class=\"song-audio-notice\"", "</p>':vocal&&!available?'<p class=\"song-audio-notice\"")
    text = replace(text, "${vocal?'<p class=\"song-audio-notice\" role=\"status\">演唱模式", "${vocal&&!available?'<p class=\"song-audio-notice\" role=\"status\">演唱模式")
    text = replace(text, "render();\n// Explicit preview links", "if(songBackend)void startSongBackend();else render();\n// Explicit preview links")
    return text


def music(text):
    text = replace(text, "let navigationExpanded=false,hunterView='edit';", '''const musicServices=window.WBSongMusicBackend;
const musicBackend=musicServices?.createCollection('music',WORKS,(row,id)=>musicServices.hydrateMusic(M,row,id),()=>syncSaveState());
const musicLibrary=new Map();
const pendingMusicDraft=id=>L.load(localStorage,WORKS,KEY).items.find(item=>item.activityId===id);
function syncMusicBackend(){return musicBackend?.flush(pendingMusicDraft)??Promise.resolve(true);}
async function startMusicBackend(){
 try{
  if(libraryError)throw Error(libraryError);
  const next=await musicBackend.load(works.items);
  works=L.normalize({...works,items:next,lastId:next.some(item=>item.activityId===works.lastId)?works.lastId:next[0]?.activityId||null});
  localStorage.setItem(WORKS,JSON.stringify(works));
  await syncMusicBackend();
 }catch(e){libraryError=e.message;}
 render();
}
let remoteSongJob=null,remoteQuestionJob=null,backingPlayer=null,backingSource='',backingOwner=null;
function sourceForCurrentTrack(){return d.backendAudio&&d.media?.[track]?.src;}
function syncBackedPlayback(){
 const source=sourceForCurrentTrack();
 if(!source||!playing){backingPlayer?.pause();return;}
 if(!backingPlayer){
  backingPlayer=new Audio();
  backingPlayer.addEventListener('timeupdate',()=>{if(playing&&backingOwner===d){playSeconds=backingPlayer.currentTime;syncPlayback();}});
  backingPlayer.addEventListener('ended',()=>{if(backingOwner===d){playing=false;syncPlayback();}});
 }
 if(backingSource!==source||backingOwner!==d){
  backingOwner=d;backingSource=source;backingPlayer.src=source;
 }
 if(Math.abs(backingPlayer.currentTime-playSeconds)>.3)backingPlayer.currentTime=playSeconds;
 if(backingPlayer.paused)void backingPlayer.play().catch(e=>{
  if(e.name!=='AbortError'&&backingOwner===d&&playing){playing=false;syncPlayback();toast('歌曲音频无法播放，请重试。');}
 });
}
let navigationExpanded=false,hunterView='edit';''')
    text = replace(text, "B('生成歌曲（演示）','ai-generate','primary')", "B(musicBackend?'生成歌曲':'生成歌曲（演示）','ai-generate','primary')")
    text = replace(text, "candidate=M.createDraft('sunny'),coverage=", "candidate=d.generatedPreview.song||M.createDraft('sunny'),coverage=")
    text = replace(text, '<span class="badge">预设演示歌曲</span>', '''<span class="badge">${d.generatedPreview.song?'后台生成歌曲':'预设演示歌曲'}</span>''')
    text = replace(text, '    <div class="result-player"><div class="row between">${B(', '''    ${d.generatedPreview.song?`<div class="result-player result-player-tracks"><label class="result-track-row"><span>原曲示唱</span><audio controls preload="metadata" src="${E(candidate.media.vocal.src)}"></audio></label>${candidate.media.backing?`<label class="result-track-row"><span>伴奏</span><audio controls preload="metadata" src="${E(candidate.media.backing.src)}"></audio></label>`:''}</div>`:`<div class="result-player"><div class="row between">${B(''')
    text = replace(text, '<small>模拟播放 · 暂无真实音频</small></div></div>\n', '<small>模拟播放 · 暂无真实音频</small></div></div>`}\n')
    text = replace(text, '<p class="notice">样例实际时长 00:48；本次目标 ${E(c.duration)}。当前用固定样例演示，重新生成仍返回该样例。</p>', '''<p class="notice">${d.generatedPreview.song?`整曲实际时长 ${time(M.songDuration(candidate))}；请听唱核对歌词与逐句时间。`:`样例实际时长 00:48；本次目标 ${E(c.duration)}。`}</p>''')
    text = replace(text, "dialog.dataset.creationPhase!=='result'||!dialog.open)return;", "dialog.dataset.creationPhase!=='result'||!dialog.open||d.generatedPreview?.song)return;")
    text = replace(text, "function generateSong(repeat=false) {", "async function generateSong(repeat=false) {")
    text = replace(text, '<p class="notice">生成过程演示 · 不调用真实服务</p>', '''<p class="notice" data-remote-song-status>${musicBackend?'正在调用后台歌曲生成服务…':'生成过程演示'}</p>''')
    text = replace(text, "  setTimeout(()=>{if(run!==creationRun||!dialog.open||dialog.dataset.creationPhase!=='generating')return;", '''  if(musicBackend){
    const controller=new AbortController();remoteSongJob?.abort();remoteSongJob=controller;
    try{
      const song=await musicServices.createMusicCandidate(M,d,conditions,{signal:controller.signal,onProgress:message=>{
        if(run===creationRun)dialog.querySelector('[data-remote-song-status]')?.replaceChildren(message);
      }});
      if(run!==creationRun||!dialog.open)return;
      d.generatedPreview={conditions:clone(conditions),song};mark();render();showCreationResult();
    }catch(e){if(run===creationRun&&dialog.open)modal('歌曲生成未完成',`<p role="alert">${E(e.message)}</p>`,B('返回创作条件','ai','primary'));}
    finally{if(remoteSongJob===controller)remoteSongJob=null;}
    return;
  }
  setTimeout(()=>{if(run!==creationRun||!dialog.open||dialog.dataset.creationPhase!=='generating')return;''')
    text = replace(text, "dirty?'保存中…':'已保存';}", "dirty?'保存中…':musicBackend?.error?'后台同步失败':musicBackend?.pending?'正在同步后台…':musicBackend?'已同步后台':'已保存';}")
    text = replace(text, "msg.textContent=libraryError;", "msg.textContent=libraryError||musicBackend?.error||'';")
    text = replace(text, "retry.hidden=saveState!=='error';", "retry.hidden=saveState!=='error'&&!musicBackend?.error;")
    text = replace(text, "    if(next==='new')startNew();", "    if(musicBackend){musicBackend.queue(saved);void syncMusicBackend();}\n    if(next==='new')startNew();")
    text = replace(text, "case 'retry-save':dialog.close();save(retrySaveNext,retrySaveStatus);break;", "case 'retry-save':dialog.close();if(musicBackend?.error&&!dirty)void syncMusicBackend();else save(retrySaveNext,retrySaveStatus);break;")
    text = replace(text, "window.WBPrepareModuleSwitch=()=>withWriteLock(()=>{if(openStarlightPreview.active)", "window.WBPrepareModuleSwitch=()=>withWriteLock(async()=>{if(remoteSongJob||remoteQuestionJob)return false;if(openStarlightPreview.active)")
    text = replace(text, "return !dirty||classroom||save(null,null,true);});", "return (!dirty||classroom||save(null,null,true))&&await syncMusicBackend();});")
    text = replace(text, "works=L.persist(localStorage,WORKS,KEY,saved,{expected:renameBaseline});if(d.activityId", "works=L.persist(localStorage,WORKS,KEY,saved,{expected:renameBaseline});if(musicBackend){musicBackend.queue(saved);void syncMusicBackend();}if(d.activityId")
    text = replace(text, "function openSongLibrary(){\n  modal('从曲库选择',`<div class=\"song-list\">${songChoices.map", '''async function openSongLibrary(){
  if(musicBackend){
    modal('从曲库选择','<p role="status">正在读取后台曲库…</p>',B('返回','close'));
    const request=Symbol();openSongLibrary.request=request;
    try{
      const entries=await musicServices.songLibrary();
      if(openSongLibrary.request!==request||!dialog.open)return;
      musicLibrary.clear();
      for(const entry of entries){if(/^[a-z0-9_-]+$/i.test(String(entry.id))&&entry.lyrics)musicLibrary.set(`library-${entry.id}`,entry);}
    }catch(e){if(!dialog.open||openSongLibrary.request!==request)return;modal('曲库暂不可用',`<p role="alert">${E(e.message)}</p>`,B('返回','close')+B('重试','song-library','primary'));return;}
  }
  const choices=musicBackend?[...musicLibrary].map(([id,entry])=>({id,title:entry.name,desc:entry.description||entry.melody_type||''})).concat(songChoices):songChoices;
  modal('从曲库选择',`<div class="song-list">${choices.map''')
    text = replace(text, "<strong>${s.title}</strong><p>${s.desc}</p>", "<strong>${E(s.title)}</strong><p>${E(s.desc)}</p>")
    text = replace(text, "aria-label=\"${current?'当前使用':'使用'} ${s.title}\"", "aria-label=\"${current?'当前使用':'使用'} ${E(s.title)}\"")
    text = replace(text, "曲库与 AI 创作均使用演示素材。</p>", "${musicBackend?'可从后台曲库选歌，也可按教学目标生成。':'曲库与 AI 创作均使用演示素材。'}</p>")
    text = replace(text, "const description=generated?`${d.lines.length} 行歌词 · 样例时长 48 秒`:", "const description=d.backendAudio?`${d.lines.length} 行歌词 · ${time(M.songDuration(d))}`:generated?`${d.lines.length} 行歌词 · 样例时长 48 秒`:")
    text = replace(text, "${generated?'AI 创作 · 演示':'曲库歌曲'}", "${generated?(d.backendAudio?'AI 创作':'AI 创作 · 演示'):'曲库歌曲'}")
    text = replace(text, "${E(songChoices.find(s=>s.id===el.dataset.song)?.title)}", "${E(musicLibrary.get(el.dataset.song)?.name||songChoices.find(s=>s.id===el.dataset.song)?.title)}")
    text = replace(text, "d=L.replaceSong(previous,M.createDraft(id));", "const entry=musicLibrary.get(id);let song;try{song=entry?musicServices.libraryMusic(M,previous,entry):M.createDraft(id);}catch(e){toast(e.message);return;}d=L.replaceSong(previous,song);")
    text = replace(text, "M.useGeneratedSong(d,pendingCreation));chosenSong", "(d.generatedPreview?.song||M.useGeneratedSong(d,pendingCreation)));chosenSong")
    text = replace(text, "toast(d._workspace?.songReplacementUndo?'已使用演示歌曲，可在歌曲准备中撤销替换':'已使用演示歌曲',true)", "toast(d._workspace?.songReplacementUndo?'已使用歌曲，可在歌曲准备中撤销替换':'已使用歌曲',true)")
    text = replace(text, "case 'result-line':resultPlayback.seconds=", "case 'result-line':if(d.generatedPreview?.song){const audio=dialog.querySelector('audio');audio.currentTime=d.generatedPreview.song.lines[Number(el.dataset.resultLine)].time;void audio.play().catch(e=>toast(e.message));break;}resultPlayback.seconds=")
    text = replace(text, "function generateCurrentQuestion(line){", "async function generateCurrentQuestion(line){")
    text = replace(text, "modal('正在生成调整候选 · 演示'", "modal(musicBackend?'正在生成调整候选':'正在生成调整候选 · 演示'")
    text = replace(text, "  setTimeout(()=>{\n    if(token!==questionRun", "  const complete=async()=>{\n    if(token!==questionRun")
    text = replace(text, "      const next=M.generateListeningQuestion(d,old,line);", '''      let next;
      if(musicBackend){
        const controller=new AbortController();remoteQuestionJob?.abort();remoteQuestionJob=controller;
        try{
          const id=await musicBackend.idForDraft(d);
          next=await musicServices.musicListeningQuestion(id,d,old,line,controller.signal);
        }finally{if(remoteQuestionJob===controller)remoteQuestionJob=null;}
      }else next=M.generateListeningQuestion(d,old,line);
      if(token!==questionRun||!dialog.open||d!==source||d.lines[line]?.text!==lyric)return;''')
    text = replace(text, '<p class="notice">本地规则演示</p>', '''<p class="notice">${musicBackend?'后台生成，请试听核对正确答案。':'本地规则演示'}</p>''')
    text = replace(text, "}catch(error){questionCandidate=null;modal('选项准备未完成'", "}catch(error){if(token!==questionRun||!dialog.open)return;questionCandidate=null;modal('选项准备未完成'")
    text = replace(text, "  },700);\n}\nfunction questionCandidateSummary", "  };\n  if(musicBackend)void complete();else setTimeout(complete,700);\n}\nfunction questionCandidateSummary")
    text = replace(text, "'title=\"本地规则演示，未连接 AI 服务\"'", "musicBackend?'title=\"调用后台生成听音题\"':'title=\"本地规则演示\"'")
    text = text.replace("if(dialog.dataset.creationPhase==='generating')creationRun++;", "if(dialog.dataset.creationPhase==='generating'){creationRun++;remoteSongJob?.abort();}remoteQuestionJob?.abort();")
    text = replace(text, "case 'close':{if(view==='preview'", "case 'close':{openSongLibrary.request=null;if(view==='preview'")
    text = replace(text, "function syncPlayback(){\n", "function syncPlayback(){\n  syncBackedPlayback();\n")
    text = replace(text, "  if(!playing)return;playSeconds++;", "  if(!playing)return;if(sourceForCurrentTrack()){if(classroom)persistClassSession();return;}playSeconds++;")
    text = replace(text, "window.addEventListener('pagehide',()=>{persistClassSession();stopQuestionAudio();", "window.addEventListener('pagehide',()=>{backingPlayer?.pause();persistClassSession();stopQuestionAudio();")
    text = replace(text, "if(document.hidden)stopQuestionAudio();", "if(document.hidden){playing=false;backingPlayer?.pause();stopQuestionAudio();}")
    text = replace(text, "const data=canvas.toDataURL('image/webp',.82);M.setHint", '''const data=musicBackend?await window.WBWorkbenchApi.upload(file,'music-hints'):canvas.toDataURL('image/webp',.82);
if(hintPickerSession!==session||!dialog.open||d!==draft||!d.questions.includes(question))return;M.setHint''')
    text = replace(text, "if((dirty&&!classroom)||classReturn?.dirty||", "if(musicBackend?.pending||(dirty&&!classroom)||classReturn?.dirty||")
    text = replace(text, "render();\nif(directClassroom&&directClassData)", "if(musicBackend&&!directClassroom)void startMusicBackend();else render();\nif(directClassroom&&directClassData)")
    return text


def live_catalog(module, text):
    marker = '/* workbench-server-catalog */'
    if marker in text:
        # Existing packages may still carry the rule that hid the case library.
        if module == 'song' and "${songBackend?'':B(`案例库" in text:
            text = replace(text, "async function startSongBackend(){\n ui.tab='mine';", "async function startSongBackend(){")
            text = replace(text, "${songBackend?'':B(`案例库", "${B(`案例库")
        if module == 'music' and "${musicBackend?'':B(`案例库" in text:
            text = replace(text, "async function startMusicBackend(){\n homeTab='mine';", "async function startMusicBackend(){")
            text = replace(text, "${musicBackend?'':B(`案例库", "${B(`案例库")
            text = replace(text, "(musicBackend?'':B('浏览案例库','home-tab','small','data-tab=\"library\"'))",
                           "B('浏览案例库','home-tab','small','data-tab=\"library\"')")
        return text
    if module == 'song':
        text = replace(text, "if(loaded.error)throw Error(loaded.error);\n  const next=await songBackend.load(items),write=M.saveLibrary(storage,KEY,next);", """const readOnly=window.WBWorkbenchApi.readOnly;
  if(loaded.error&&!readOnly)throw Error(loaded.error);
  const next=await songBackend.load(items);
  if(readOnly){items=next;render();return;}
  const write=M.saveLibrary(storage,KEY,next);""")
        text = replace(text, "}catch(e){storageError=e.message;}\n render();\n}", "}catch(e){storageError=e.message;if(window.WBWorkbenchApi.readOnly)items=[];}\n render();\n}")
        text = replace(text, 'function saveDraft(ready=false,goHome=false,automatic=false){', """function saveDraft(ready=false,goHome=false,automatic=false){
 if(songBackend&&window.WBWorkbenchApi.readOnly){if(!automatic)toast('当前连接只读后台，无法保存活动。');return false;}""")
        text = replace(text, "return !!songServices?.songAudioSource(id,mode)||(mode===", "return songBackend?!!songServices.songAudioSource(id,mode):(mode===")
        text = replace(text, "return M.melodies.filter(m=>!m.legacy&&", "return M.melodies.filter(m=>!m.legacy&&(!songBackend||songServices.songAudioSource(m.id,'vocal')||songServices.songAudioSource(m.id,'accompaniment'))&&")
    else:
        text = replace(text, 'if(libraryError)throw Error(libraryError);\n  const next=await musicBackend.load(works.items);', """const readOnly=window.WBWorkbenchApi.readOnly;
  if(libraryError&&!readOnly)throw Error(libraryError);
  const next=await musicBackend.load(works.items);""")
        text = replace(text, "  localStorage.setItem(WORKS,JSON.stringify(works));\n  await syncMusicBackend();", "  if(!readOnly){localStorage.setItem(WORKS,JSON.stringify(works));await syncMusicBackend();}")
        text = replace(text, "}catch(e){libraryError=e.message;}\n render();\n}", "}catch(e){libraryError=e.message;if(window.WBWorkbenchApi.readOnly)works=L.normalize({...works,items:[],lastId:null});}\n render();\n}")
        text = replace(text, ".concat(songChoices):songChoices", ":songChoices")
        text = replace(text, 'function save(next,completion=null,automatic=false){', """function save(next,completion=null,automatic=false){
  if(musicBackend&&window.WBWorkbenchApi.readOnly){if(!automatic)toast('当前连接只读后台，无法保存活动。');return false;}""")
    return marker + text


def database_cases(module, text):
    marker = '/* workbench-database-cases */'
    if marker in text:
        return text
    if module == 'song':
        text = replace(text, 'const pendingSongDraft=', """const caseLibrary=window.WBWorkbenchApi?.caseLibrary?.('song');
const caseEntries=()=>caseLibrary?.items??M.templates;
function caseDraft(id){
  if(caseLibrary)return caseLibrary.find(id)?.draft;
  return id==='feelings'?createWorkspaceDraft():M.createDraft({templateId:id});
}
const pendingSongDraft=""")
        text = replace(text, 'async function startSongBackend(){', 'async function startSongBackend(){\n await caseLibrary?.load();')
        text = replace(text, 'const list=cases?M.templates.map(t=>({d:t.id===\'feelings\'?createWorkspaceDraft():M.createDraft({templateId:t.id}),template:t.id}))',
                       'const list=cases?caseEntries().map(t=>({d:caseDraft(t.id),template:t.id}))')
        text = replace(text, " const cases=ui.tab==='cases';\n const list=", """ const cases=ui.tab==='cases';
 if(cases&&caseLibrary?.message)return `<p class="lh-empty" role="status">${E(caseLibrary.message)}</p>`;
 const list=""")
        text = replace(text, '案例库 <span>${M.templates.length}', '案例库 <span>${caseEntries().length}')
        text = replace(text, """else if(a==='case-preview')startSession(b.dataset.template==='feelings'?createWorkspaceDraft():M.createDraft({templateId:b.dataset.template}),'case');""",
                       """else if(a==='case-preview'){const data=caseDraft(b.dataset.template);if(data)startSession(data,'case');}
else if(a==='publish-case'){if(await caseLibrary?.publish(b.dataset.id)){ui.tab='cases';ui.query='';ui.filter='all';render();toast('已发布到平台案例库。');}}""")
        text = replace(text, "+B('继续修改','open',d.lines.length?'secondary':'primary',attrs)+B('⋯','more',",
                       "+B('继续修改','open',d.lines.length?'secondary':'primary',attrs)+(d._publication&&caseLibrary?.canPublish?B('发布为案例','publish-case','secondary',attrs):'')+B('⋯','more',")
    else:
        text = replace(text, 'const musicLibrary=new Map();', """const musicLibrary=new Map();
const caseLibrary=window.WBWorkbenchApi?.caseLibrary?.('music');
const caseEntries=()=>caseLibrary?.items??L.presets;""")
        text = replace(text, 'async function startMusicBackend(){', 'async function startMusicBackend(){\n await caseLibrary?.load();')
        text = replace(text, 'function templateDraft(id){const p=L.presets.find',
                       'function templateDraft(id){if(caseLibrary)return caseLibrary.find(id)?.draft;const p=L.presets.find')
        text = replace(text, "const p=L.presets.find(x=>x.id===(source==='mine'?data.originId:id)),meta=L.metadata(data,M);",
                       "const p=source==='library'&&caseLibrary?caseLibrary.find(id)?.meta:L.presets.find(x=>x.id===(source==='mine'?data.originId:id)),meta=L.metadata(data,M);")
        text = replace(text, "goal:source==='library'?p.goal:", "goal:source==='library'?p?.goal:")
        text = replace(text, "targets:source==='library'?p.targets:", "targets:source==='library'?p?.targets:")
        text = replace(text, 'L.presets.map(p=>({data:templateDraft(p.id),id:p.id,source:', 'caseEntries().map(p=>({data:templateDraft(p.id),id:p.id,source:')
        text = replace(text, '案例库 <span>${L.presets.length}', '案例库 <span>${caseEntries().length}')
        text = replace(text, '${visible.map(e=>homeCard(e.data,e.source,e.id)).join(\'\')||',
                       '${homeTab===\'library\'&&caseLibrary?.message?`<p class="lh-empty" role="status">${E(caseLibrary.message)}</p>`:visible.map(e=>homeCard(e.data,e.source,e.id)).join(\'\')||')
        text = replace(text, "return ready&&!changed?teach+edit:edit+teach;",
                       "return (ready&&!changed?teach+edit:edit+teach)+(ready&&caseLibrary?.canPublish?B('发布为案例','publish-case','secondary'+size,attrs):'');")
        text = replace(text, "case 'entry-copy':", """case 'publish-case':void caseLibrary?.publish(el.dataset.entry).then(ok=>{
  if(ok){homeTab='library';query='';filter='all';homeFilters={age:'',level:''};render();toast('已发布到平台案例库。');}
}).catch(error=>toast(error.message));break;
case 'entry-copy':""")
    return marker + text


def case_presentation(module, text):
    # Accept frozen and already packaged labels, leaving personal duplicate actions alone.
    text = re.sub(r"(B\('预览案例','(?:case-preview|entry-preview)',[^)]+\)\+B\(')[^']+(','(?:copy|entry-copy)',)",
                  r"\g<1>加入我制作的\2", text)
    text = re.sub(r"可以从案例库[^，。]+，也可以从一首新歌开始。", "可以从案例库加入活动，也可以从一首新歌开始。", text)
    if module == 'music':
        text = re.sub(r"B\('[^']+','entry-copy','primary',(?=`data-entry=[^`]+ data-source=\"mine\")",
                      "B('制作副本','entry-copy','primary',", text)
        text = re.sub(r"预览案例 → [^→<]+ → 编辑和预览", "预览案例 → 加入我制作的 → 编辑和预览", text)
    marker = '/* workbench-case-presentation */'
    if marker in text:
        return text
    if module == 'song':
        grid, card, cover, body, actions = (
            'cards lh-grid', 'card lh-card', 'unified-card-cover lh-cover', 'card-body lh-card-body', 'actions lh-card-actions',
        )
        case = "cases"
        context, preview, copy = 'primary', 'case-preview', 'copy'
        copy_context = 'secondary'
    else:
        grid, card, cover, body, actions = (
            'home-cards lh-grid', 'home-card lh-card', 'home-cover-button lh-cover',
            'home-card-body lh-card-body', 'home-card-actions lh-card-actions',
        )
        case = "source==='library'"
        context, preview, copy = 'primary small', 'entry-preview', 'entry-copy'
        copy_context = 'small secondary'
    for original, shared in (
        (grid, "wb-case-grid"),
        (card, "wb-case-card"),
        (cover, "wb-case-cover"),
        (body, "wb-case-body"),
        ("lh-card-heading", "wb-case-title"),
        (actions, "wb-case-actions"),
    ):
        condition = "homeTab==='library'" if module == 'music' and original == grid else case
        text = replace(text, f'class="{original}"', f'class="{original}${{{condition}?\' {shared}\':\'\'}}"')
    text = replace(text,
                   f"B('预览案例','{preview}','{context}',attrs)+B('加入我制作的','{copy}','{copy_context}',attrs)",
                   f"""B('预览案例','{preview}','primary',attrs+' data-wb-button="primary"')+B('加入我制作的','{copy}','secondary',attrs+' data-wb-button="secondary"')""")
    for element in ('header', 'tabs', 'search'):
        text = replace(text, f'class="lh-{element}"', f'class="lh-{element} wb-library-{element}"')
    if module == 'music':
        text = replace(text,
                       "B('预览案例','entry-preview','primary',attrs)+B('加入我制作的','entry-copy','',attrs)",
                       """B('预览案例','entry-preview','primary',attrs+' data-wb-button="primary"')+B('加入我制作的','entry-copy','secondary',attrs+' data-wb-button="secondary"')""")
    return marker + text


def library_empty_controls(module, text):
    if 'data-wb-clear-search' in text:
        return text
    text = replace(text, '<p class="lh-empty" role="status">${E(caseLibrary.message)}</p>',
                   '<div class="wb-library-empty" role="status">${E(caseLibrary.message)}</div>')
    source = 'list' if module == 'song' else 'entries'
    reset = '''B('清除筛选','filter','secondary','data-filter="all"')''' if module == 'song' else "B('清除筛选','home-clear','secondary')"
    return replace(text, '''<p class="lh-empty" role="status">${filtered?'未找到匹配的活动。':cases?'暂无已发布的案例。':'暂无我制作的活动。'}</p>''',
                   '''<div class="wb-library-empty"><p role="status">${filtered&&SOURCE.length?'未找到匹配的活动。':cases?'暂无已发布的案例。':'暂无我制作的活动。'}</p>${filtered&&SOURCE.length?(query?'<button type="button" data-wb-button="secondary" data-wb-clear-search>清除搜索</button>':RESET):''}</div>'''.replace('SOURCE', source).replace('RESET', reset))


def library_controls(module, text):
    marker = '/* workbench-library-controls */'
    if marker in text:
        return library_empty_controls(module, text)
    text = replace(text, 'class="lh-library-head"', 'class="lh-library-head wb-library-tools"')
    text = replace(text, 'class="lh-tabs wb-library-tabs" role="group"', 'class="lh-tabs wb-library-tabs" role="tablist"')
    text = replace(text, '<span aria-hidden="true">⌕</span><input type="search"',
                   '${window.WBUI?.icon(\'search\')??\'\'}<input type="search"')
    if module == 'song':
        text = replace(text, "B('＋ 新建编唱活动','new','primary')", "B('新建活动','new','primary','data-icon=\"plus\"')")
        text = replace(text, 'aria-label="搜索编唱活动" placeholder="搜索活动、歌曲、主题或词汇"', 'aria-label="搜索活动" placeholder="搜索活动"')
        for tab in ('cases', 'mine'):
            text = replace(text, f'''data-tab="{tab}" aria-pressed="${{ui.tab==='{tab}'}}"''',
                           f'''data-tab="{tab}" role="tab" id="library-tab-{tab}" aria-controls="results" aria-selected="${{ui.tab==='{tab}'}}" tabindex="${{ui.tab==='{tab}'?0:-1}}"''')
        text = replace(text, '''<section id="results" aria-label="${ui.tab==='cases'?'案例活动':'我制作的活动'}">''',
                       '''<section id="results" role="tabpanel" aria-labelledby="library-tab-${ui.tab}">''')
        text = replace(text, "const visible=list.filter(({d})=>(!ui.query||", "const query=ui.query.trim().toLowerCase();\n const filtered=!!query||(!cases&&ui.filter!=='all');\n const visible=list.filter(({d})=>(!query||")
        text = replace(text, "d.melodyId)?.chineseTitle,...d.words.map(w=>w.text)].join(' ').toLowerCase().includes(ui.query.toLowerCase())",
                       "d.melodyId)?.chineseTitle,...M.languageGoals(d.settings),...d.words.map(w=>w.text)].join(' ').toLowerCase().includes(query)")
        text = replace(text, "B('继续修改','open',d.lines.length?'secondary':'primary',attrs)",
                       "B(window.WBWorkbenchApi?.readOnly?'查看备课':'继续备课','open',d.lines.length?'secondary':'primary',attrs)")
        text = replace(text, '''共 ${visible.length} 个${cases?'案例':'活动'}''', '''共 ${visible.length} 项''')
        text = replace(text, '''`<div class="empty lh-empty"><h2>${ui.query||ui.filter!=='all'?'没有找到相关活动':'从一首熟悉的旋律开始'}</h2><p>${ui.query||ui.filter!=='all'?'试试其他关键词或清除筛选。':'制作自己的填词模板，让每个班唱出不同的歌词。'}</p>${B(ui.query||ui.filter!=='all'?'清除筛选':'新建编唱活动',ui.query||ui.filter!=='all'?'clear-filter':'new','primary')}</div>`''',
                       '''`<p class="lh-empty" role="status">${filtered?'未找到匹配的活动。':cases?'暂无已发布的案例。':'暂无我制作的活动。'}</p>`''')
        text = replace(text, "else if(a==='clear-filter'){ui.query='';ui.filter='all';render();}\n", '')
    else:
        text = replace(text, "B('玩法说明','home-guide','quiet')}${B('＋ 新建音乐活动','new','primary')", "B('新建活动','new','primary','data-icon=\"plus\"')")
        text = replace(text, 'placeholder="搜索活动、歌曲或教学目标"', 'placeholder="搜索活动"')
        text = replace(text, '''<div class="lh-search wb-library-search">''', '''<label class="lh-search wb-library-search">''')
        text = replace(text, '''data-input="search" value="${E(query)}"></div></div>''', '''data-input="search" value="${E(query)}"></label></div>''')
        for tab in ('library', 'mine'):
            text = replace(text, f"""'data-tab="{tab}" aria-pressed="'+(homeTab==='{tab}')+'"'""",
                           f'''`data-tab="{tab}" role="tab" id="library-tab-{tab}" aria-controls="activity-library-results" aria-selected="${{homeTab==='{tab}'}}" tabindex="${{homeTab==='{tab}'?0:-1}}"`''')
        text = replace(text, "B('继续修改','entry-edit',(!ready||changed?'primary':'secondary')+size,attrs)",
                       "B(window.WBWorkbenchApi?.readOnly?'查看备课':'继续备课','entry-edit',(!ready||changed?'primary':'secondary')+size,attrs)")
        text = replace(text, '''function library(){
  const recent=L.recentDraft(works.items,M),recentMeta=recent?L.metadata(recent,M):null;
  const entries=''', '''function musicLibraryResults(){
  const entries=''')
        text = replace(text, "filtered=!!(query||filter", "filtered=!!(query.trim()||filter")
        text = replace(text, '''  return `<div class="music-home library-home">''', '''  const cases=homeTab==='library';
  if(cases&&caseLibrary?.message)return `<p class="lh-empty" role="status">${E(caseLibrary.message)}</p>`;
  const cards=visible.map(entry=>homeCard(entry.data,entry.source,entry.id)).join('');
  return `<div class="lh-results-head"><span role="status" aria-live="polite">共 ${visible.length} 项</span></div><div class="home-cards lh-grid${cases?' wb-case-grid':''}">${cards||`<p class="lh-empty" role="status">${filtered?'未找到匹配的活动。':cases?'暂无已发布的案例。':'暂无我制作的活动。'}</p>`}</div>`;
}
function library(){
  return `<div class="music-home library-home">''')
        text = replace(text, '''  ${homeTab==='mine'&&recent?`<section class="lh-resume" aria-label="继续备课"><div><span>继续上次备课</span><strong>${E(recentMeta.title)}</strong><small>${{song:'歌曲准备',type:'选择活动',edit:'活动编辑',preview:'核对授课版'}[L.resumeView(recent)]} · ${savedTime(recent.savedAt)}</small></div>${B('继续编辑 →','entry-edit','quiet',`data-entry="${E(recent.activityId)}" data-source="mine"`)}</section>`:''}
  <div class="home-results-head lh-results-head"><span aria-live="polite">${visible.length} 个活动</span></div>
  <div class="home-cards lh-grid${homeTab==='library'?' wb-case-grid':''}">${homeTab==='library'&&caseLibrary?.message?`<p class="lh-empty" role="status">${E(caseLibrary.message)}</p>`:visible.map(e=>homeCard(e.data,e.source,e.id)).join('')||`<section class="home-empty lh-empty"><span aria-hidden="true">♫</span><h2>${filtered?'没有找到匹配的活动':'还没有自己的音乐活动'}</h2><p>${filtered?'试试其他关键词，或清除筛选条件。':'可以从案例库加入活动，也可以从一首新歌开始。'}</p>${filtered?B('清除筛选','home-clear','small'):B('浏览案例库','home-tab','small','data-tab="library"')+B('新建音乐活动','new','small primary')}</section>`}</div>''',
                       '''  <section id="activity-library-results" role="tabpanel" aria-labelledby="library-tab-${homeTab}">${musicLibraryResults()}</section>''')
        text = replace(text, "case 'home-tab':homeTab=el.dataset.tab;homeStatus='all';query='';",
                       "case 'home-tab':homeTab=el.dataset.tab;homeStatus='all';")
        text = replace(text, "case 'home-clear':homeStatus='all';query='';", "case 'home-clear':homeStatus='all';")
        text = replace(text, "if(k==='search'){const at=el.selectionStart;query=el.value;render();const search=app.querySelector('[data-input=\"search\"]');search.focus();try{search.setSelectionRange(at,at);}catch{}}",
                       "if(k==='search'){query=el.value;const results=document.getElementById('activity-library-results');if(results)results.innerHTML=musicLibraryResults();return;}")
    return marker + library_empty_controls(module, text)


def music_library_guide(text):
    guide = '''${B('玩法说明','home-guide','quiet small','aria-haspopup="dialog"')}'''
    if guide in text:
        return text
    old_guide = "${B('玩法说明','home-guide','quiet small')}"
    if old_guide in text:
        text = replace(text, old_guide, '')
    return replace(text, '<div><h1>星光音乐棚</h1></div>',
                   '<div class="row"><h1>星光音乐棚</h1>' + guide + '</div>')


def compact_library_buttons(module, text):
    if 'data-wb-create' in text:
        return text
    text = replace(text, """B('新建活动','new','primary','data-icon="plus"')""",
                   """B('新建活动','new','primary','data-wb-create data-icon="plus"')""")
    options = ('data-filter="${id}"',) if module == 'song' else ('data-filter="${s.id}"', 'data-status="${status}"')
    for attribute in options:
        text = replace(text, attribute + ' aria-pressed=', 'data-wb-filter ' + attribute + ' aria-pressed=')
    if module == 'music':
        text = replace(text, """'home-filters','small flat')""",
                       """'home-filters','small','data-wb-button="secondary" data-wb-size="sm" aria-haspopup="dialog"')""")
    return text


def activity_covers(module, text):
    if "/* activity-library-covers */" in text:
        return text
    if module == "music":
        text = replace(text, "${homeCover(meta)}</button>", """${homeCover(meta)}${window.WBWorkbenchApi?.cover?.('music',source==='library'?id:musicBackend?.serverId(id),source==='library'?'case':'work')||''}</button>""")
    else:
        pattern = r"(?m)^function cover\(type\)\{const words=type==='animals'.*$"
        function = """function songLibraryCover(d,template){
  if(template==='feelings'||template==='animals'){
    return `<img src="/activity-covers/song-${template}.webp" alt="" style="width:100%;height:100%;object-fit:cover;display:block">`;
  }
  const words=[...new Set([...(d.settings?.vocabulary||[]),...d.words.map(word=>word.text)].filter(Boolean))].slice(0,3);
  const examples=words.map(word=>`<span class="tile">${illustration(word,word,true)}<small>${E(word)}</small></span>`).join('');
  const fallback=`<div class="cover"><span class="note" aria-hidden="true">♫</span>${examples||`<strong>${E(d.settings?.theme||d.title||'')}</strong>`}</div>`;
  const id=template||songBackend?.serverId(d.id);
  return fallback+(window.WBWorkbenchApi?.cover?.('song',id,template?'case':'work')||'');
}"""
        text, count = re.subn(pattern, lambda _: function, text, count=1)
        if count != 1:
            raise ValueError("Missing original song cover renderer")
        text = replace(text, "cover((template==='animals'||/动物/.test(d.settings.theme))?'animals':'feelings')", "songLibraryCover(d,template)")
    return "/* activity-library-covers */" + text


def targeted_work(module, text):
    text = activity_covers(module, text)
    manager = 'songBackend' if module == 'song' else 'musicBackend'
    if 'const readOnly=window.WBWorkbenchApi.readOnly;' in text:
        text = replace(text, '  const readOnly=window.WBWorkbenchApi.readOnly;\n', '')
        # The list response advertises whether this authenticated session can save.
        load = 'const next=await songBackend.load(items);' if module == 'song' else 'const next=await musicBackend.load(works.items);'
        check = 'if(loaded.error&&!readOnly)throw Error(loaded.error);' if module == 'song' else 'if(libraryError&&!readOnly)throw Error(libraryError);'
        text = replace(text, '  ' + check + '\n', '')
        text = replace(text, load, load + '\n  const readOnly=' + manager + '.readOnly;\n  ' + check)
    text = text.replace('\n  \n  \n  const next=await', '\n  const next=await')
    text = text.replace('window.WBWorkbenchApi?.readOnly', manager + '?.readOnly')
    if module == 'song':
        text = text.replace('草稿自动保存在此浏览器，已确认的授课版独立保留。',
                            '草稿自动保存，已确认的授课版独立保留。')
        text = text.replace('小星星伴奏为合成旋律参考，其他一期曲目的伴奏与全部原曲示唱音频待接入。AI 生成和调整提供可编辑的本地示例，未接入真实 AI。',
                            '可在曲库试听旋律，也可生成歌词。采用生成结果前，请先核对语言目标和节奏。')
    elif module == 'music':
        text = text.replace('修改草稿自动保存在当前浏览器。', '修改草稿会自动保存。')
        text = text.replace("homeTab==='library'?'<p class=\"home-footnote\">整曲播放与录制为演示",
                            "homeTab==='library'&&!musicBackend?'<p class=\"home-footnote\">整曲播放与录制为演示")
    if module == 'music' and 'async function launch(data,' not in text:
        text = replace(text, "function launch(data,label='授课版'){", '''async function launch(data,label='授课版'){
 if(musicBackend?.pending && !await syncMusicBackend()){toast(musicBackend.error||'保存失败，请重试后开始授课。');return;}
''')
        text = replace(text, "if(view==='preview'&&save(null,'ready'))closeMusicReview();", "if(view==='preview'&&save(null,'ready'))void syncMusicBackend().then(ok=>{if(ok)closeMusicReview();else toast(musicBackend.error);});")
    if 'function openRequestedWork()' in text:
        return text

    if module == 'song':
        text = replace(text, 'if(readOnly){items=next;render();return;}', 'if(readOnly){items=next;render();openRequestedWork();return;}')
        return replace(text, 'if(window.WBWorkbenchApi.readOnly)items=[];}\n render();\n}', """if(window.WBWorkbenchApi.readOnly)items=[];}
 render();if(!storageError)openRequestedWork();
}
function openRequestedWork(){
 const params=new URLSearchParams(location.search),work=params.get('work');
 if(!work)return;
 const draftId=songBackend.idForWork(work),item=items.find(item=>item.id===draftId);
 if(!item){toast('该作品已不存在或当前账号无法访问。');return;}
 if(params.get('action')!=='teach'){openDraft(item);return;}
 if(item._publication?.draft?.lines?.length)void requestClassroom(item._publication.draft,'授课 · 已确认 V'+item._publication.version);
 else toast('请先确认授课版。');
}""")
    return replace(text, 'if(window.WBWorkbenchApi.readOnly)works=L.normalize({...works,items:[],lastId:null});}\n render();\n}', """if(window.WBWorkbenchApi.readOnly)works=L.normalize({...works,items:[],lastId:null});}
 render();if(!libraryError)openRequestedWork();
}
function openRequestedWork(){
 const params=new URLSearchParams(location.search),work=params.get('work');
 if(!work)return;
 const id=musicBackend.idForWork(work),item=works.items.find(item=>item.activityId===id);
 if(!item){toast('该作品已不存在或当前账号无法访问。');return;}
 if(params.get('action')!=='teach'){openActivity(item);return;}
 if(item._publication?.draft)launch(item._publication.draft,'授课版 V'+item._publication.version);
 else toast('请先确认授课版。');
}""")


def music_case_preview(text):
    adapter = (Path(__file__).parent / "music/case-preview.js").read_text().strip()
    start = text.index("// Project the saved activity" if "function starlightCasePreview(" in text else "// Preview receives only selected activities")
    end = text.index("\nlet renderedView=", start)
    text = text[:start] + adapter + text[end:]
    guard = "if(classroom&&classReturn&&(!classReturn.preview||!musicBackend||classReturn.view==='library')){openStarlightPreview"
    inline_guard = "if(classroom&&classReturn&&(!classReturn.preview||classReturn.previewTrigger!=='mover-line-preview')){openStarlightPreview"
    if guard not in text and inline_guard not in text:
        text, count = re.subn(r"if\(classroom&&classReturn\?\.preview[^\n{]*\)\{openStarlightPreview", guard, text, count=1)
        if count != 1:
            raise ValueError("Missing music classroom renderer")
    old_switch = "if(openStarlightPreview.active){openStarlightPreview.active.requestExit();return false;}"
    library_switch = "if(openStarlightPreview.active){if(classReturn?.view==='library')openStarlightPreview.active.close();else{openStarlightPreview.active.requestExit();return false;}}"
    teaching_switch = "if(openStarlightPreview.active){if(classReturn.preview&&classReturn.view!=='library'){openStarlightPreview.active.requestExit();return false;}openStarlightPreview.active.close();if(classroom)return false;}"
    text = text.replace(old_switch, teaching_switch).replace(library_switch, teaching_switch)
    if "openStarlightPreview.active?.dispose();" not in text:
        text = replace(text, "const source=classReturn;classReturn=null;", "openStarlightPreview.active?.dispose();const source=classReturn;classReturn=null;")
        text = replace(text, "enterClass(pending.data,false,pending.label)", "enterClass(pending.data,false,pending.label,{resume,gameState:resume?pending.session?.gameState:null})")
        text = replace(text, "classSession=preview?null:{id:", "classSession=preview?null:{resuming:options.resume,gameState:options.gameState,id:")
        text = replace(text, "recSeconds=0;resetAnswer();render();window.scrollTo", "recSeconds=0;resetAnswer();if(!options.resume)render();window.scrollTo")
        text = replace(text, "sessions[classSession.id]={...progress,updatedAt:", "sessions[classSession.id]={...progress,gameState:classSession.gameState,updatedAt:")
    return text


def seekable_music_audio(text):
    if "response.headers.get('accept-ranges')" in text:
        return text
    return replace(text, "    const data=await response.blob();", """    if(response.headers.get('accept-ranges')?.toLowerCase()==='bytes'){
      // Native seeking can start at the selected lyric without downloading the entire song.
      void response.body?.cancel().catch(()=>{});
      return {src:response.url||src};
    }
    const data=await response.blob();""")


def initial_lyrics(text):
    source = (Path(__file__).parent / "song/initial-lyrics.js").read_text().strip()
    start = re.search(r"^(?:function openInitialLyrics|(?:async )?function generate)\(", text, re.M).start()
    text = text[:start] + source + "\n" + text[text.index("function beginWordEdit(", start):]
    if "else if(a==='initial-lyrics')openInitialLyrics();" in text:
        return text
    start = text.index("else if(a==='initial-lyrics'){" if "else if(a==='initial-lyrics'){" in text else "else if(a==='generate')generate();")
    end = text.index("else if(a==='save')", start)
    text = text[:start] + """else if(a==='initial-lyrics')openInitialLyrics();
else if(a==='initial-lyrics-use')useInitialLyrics();
else if(a==='generate')await generate();
else if(a==='local-example')showLocalExample();
else if(a==='generation-apply'){
 const g=ui.generation;
 if(!g||g.draftId!==draft.id||g.revision!==draft.revision)throw new Error('草稿已变化，请重新生成候选。');
 enterSongRehearsal(g.candidate);
}
""" + text[end:]
    if "B('填写歌词','initial-lyrics','secondary')" not in text:
        text = replace(text, "${publicationNote()}${B('重试保存'", "${publicationNote()}${ui.step===1&&!draft.lines.length?B('填写歌词','initial-lyrics','secondary'):''}${B('重试保存'")
    text = replace(text, "'进入编词与排练':'生成填词示例'", "'进入编词与排练':songBackend?'AI 生成歌词':'生成填词示例'")
    text = replace(text, "?'整理词库':'准备歌词'", "?'整理词库':draft.lines.some(line=>line.text.trim())?'编辑歌词':'填写歌词'")
    text = replace(text, "function fixReviewIssue(target){", "function fixReviewIssue(target){if(target.target==='lyrics'&&!draft.lines.some(line=>line.text.trim())){openInitialLyrics();return;}")
    text = replace(text, "/共创空位|歌词模板/", "/共创空位|至少一句歌词/")
    text = replace(text, "function hasPendingChanges(){", "function hasPendingChanges(){const input=$('#dialog[open] #initial-lyrics');if(input&&input.value!==input.defaultValue)return true;")
    return text


def song_activity_language(text):
    if "e.data?.type==='wellbeing:language'" in text:
        return text

    start = text.index("function activityLanguageControls()")
    end = text.index("function classroomControlIcon(", start)
    text = text[:start] + """function setActivityLanguage(language){
 if(!['zh','en'].includes(language)||language===activityLanguage())return;
 ui.language=language;
 for(const state of Object.values(ui.activityInteraction||{})){state.message='';clearTimeout(state.messageTimer);}
 if(ui.session||(ui.page==='editor'&&ui.prepView==='trial'))renderClass(document.hasFocus());
}
""" + text[end:]
    text = replace(text, "${activityLanguageControls()}", "")
    text = replace(text, "instrumentLanguage:activityLanguage(),", "")
    text = replace(text, " if(action==='activity-language'){setActivityLanguage(button.dataset.id);return;}\n", "")
    start = text.index(" if(action==='activity-instrument-language'){")
    end = text.index("if(action==='activity-bank'){", start)
    text = text[:start] + " " + text[end:]
    text = replace(text, "function renderClass(){", "function renderClass(restoreFocus=true){")
    text = replace(text, "render();restoreActionFocus(previous,'[data-action=\"session-mode\"]",
                   "render();if(restoreFocus)restoreActionFocus(previous,'[data-action=\"session-mode\"]")
    text = replace(text, "restoreSingingScroll(previousScroll);restoreActionFocus(previousFocus,ui.mode",
                   "restoreSingingScroll(previousScroll);if(restoreFocus)restoreActionFocus(previousFocus,ui.mode")
    return replace(text, "if(e.data?.type==='wellbeing:visibility'",
                   "if(e.data?.type==='wellbeing:language')setActivityLanguage(e.data.language);else if(e.data?.type==='wellbeing:visibility'")


def music_work_removal(text):
    if "case 'entry-delete':" in text:
        return text
    text = replace(text, """B('重命名','entry-rename','',`data-entry="${E(id)}"`)""",
                   """(musicBackend?.readOnly?'':B('删除作品','entry-delete','danger',`data-entry="${E(id)}"`))+B('重命名','entry-rename','',`data-entry="${E(id)}"`)""")
    return replace(text, "case 'entry-more':", """case 'entry-delete':{
  const id=el.dataset.entry,item=entryData(id,'mine');
  if(!item||musicBackend?.readOnly||!window.confirm('确定删除「'+L.name(item,M)+'」及其授课版？'))break;
  el.disabled=true;
  (async()=>{
    if(musicBackend)await musicBackend.remove(item);
    const latest=L.load(localStorage,WORKS,KEY);
    latest.items=latest.items.filter(work=>work.activityId!==id);
    if(latest.lastId===id)latest.lastId=latest.items[0]?.activityId||null;
    localStorage.setItem(WORKS,JSON.stringify(latest));works=latest;
    dialog.close();render();
  })().catch(error=>{el.disabled=false;toast(error.message);});
  break;
}
case 'entry-more':""")


def case_removal(module, text):
    if "caseLibrary?.remove(" in text:
        return text.replace("(caseLibrary?.canDelete?B('删除案例','delete-case','danger',attrs):'')", "(caseLibrary?.deleteButton(attrs)||'')")
    action = "copy" if module == "song" else "entry-copy"
    copy = f"""B('加入我制作的','{action}','secondary',attrs+' data-wb-button="secondary"')"""
    # The music detail dialog shares this copy button. Add management only to the library card.
    suffix = ":personalEntryActions(data,attrs,true)" if module == "music" else ":(d.lines.length?"
    text = replace(text, copy + suffix, copy + "+(caseLibrary?.deleteButton(attrs)||'')" + suffix)
    if module == "song":
        return replace(text, "else if(a==='publish-case')", "else if(a==='delete-case'){if(await caseLibrary?.remove(b.dataset.template))render();}\nelse if(a==='publish-case')")
    return replace(text, "case 'publish-case':", "case 'delete-case':void caseLibrary?.remove(el.dataset.entry).then(ok=>{if(ok)render();}).catch(error=>toast(error.message));break;\ncase 'publish-case':")


MUSIC_UI = Path(__file__).parent / 'music'
SONG_UI = Path(__file__).parent / 'song'


def section(text, start, end, new):
    begin = text.index(start)
    return text[:begin] + new + '\n' + text[text.index(end, begin):]


def song_case_actions(text):
    text = section(text, 'function newDraft(', 'function moduleMessageOrigin(',
                   (SONG_UI / 'case-actions.js').read_text().rstrip())
    text = section(text, "else if(a==='copy')", "else if(a==='open')",
                   "else if(a==='copy')await addSongCase(b);")
    return text.replace('return `<article class="card lh-card', 'return `<article data-work-id="${E(d.id)}" class="card lh-card', 1)


def beat_model(text):
    text = section(text, '  function creationConditions(', '  function useGeneratedSong(', (MUSIC_UI / 'song-conditions.js').read_text())
    start = '  // Older activities may have one shared' if '  // Older activities may have one shared' in text else '  const model='
    text = section(text, start, '  const model=', (MUSIC_UI / 'beat-model.js').read_text())
    if 'beatSlots,writeBeatSlots,arrangeSongActions,' in text:
        return text
    text = replace(text, 'const model={', 'const model={beatSlots,writeBeatSlots,arrangeSongActions,')
    text = replace(text, 'current[key]=normalizeMoverSelection', """if(type==='action' && d.placements?.[line]?.beatActions){
      const slots=beatSlots(d,line).map(id=>values.includes(id)?id:'');
      for(const id of values.filter(id=>!slots.includes(id))){
        const free=slots.indexOf('');
        if(free===-1)throw Error('四拍已填满，请直接更换对应拍的动作。');
        slots[free]=id;
      }
      writeBeatSlots(d,line,slots);return;
    }
    current[key]=normalizeMoverSelection""")
    text = replace(text, 'return {stage,qIndex:index,moverPlacements,', """moverPlacements.forEach((p,i)=>{if(source?.[i]?.beatActions)p.beatActions=[...source[i].beatActions];});
    return {stage,qIndex:index,moverPlacements,""")
    text = replace(text,'// Keep legacy single/full identities',"""if(ids.includes('mover') && d.placements?.some(p=>p?.beatActions))content.beatActions=d.lines.map((_,i)=>beatSlots(d,i));
    // Keep legacy single/full identities""")
    return text.replace('storedMoverPlacement(d.placements?.[index])]', 'storedMoverPlacement(d.placements?.[index]),beatSlots(d,index)]').replace('storedMoverPlacement(before.placements?.[index]):undefined]', 'storedMoverPlacement(before.placements?.[index]):undefined,before?beatSlots(before,index):undefined]')


def poppy_model(text):
    if 'arrangeSongActions,arrangementActionIds,' not in text:
        text = replace(text, 'writeBeatSlots,arrangeSongActions,', 'writeBeatSlots,arrangeSongActions,arrangementActionIds,')
    if 'const sharedActions=' not in text:
        text = replace(text, 'const actionCatalog=', 'const sharedActions=')
    start = '  const poppyActions =' if '  const poppyActions =' in text else '  const instrumentCatalog='
    data = (MUSIC_UI / 'poppy-actions.json').read_text().strip()
    text = section(text, start, '  const instrumentCatalog=', '  const poppyActions = ' + data + ';\n' + (MUSIC_UI / 'poppy-model.js').read_text())
    for condition in ("if(type==='action' && d.placements?.[line]?.beatActions){",
                      "if(type==='action' && (d.placements?.[line]?.beatActions || moverSelection(d.placements?.[line],'actions').length<=4)){"):
        text = text.replace(condition, "if(type==='action'){")
    text = text.replace("    const values=value===null?[]:Array.isArray(value)?value:current[key].includes",
                        "    if(type==='action')current.actions=beatSlots(d,line).filter(Boolean);\n    const values=value===null?[]:Array.isArray(value)?value:current[key].includes") if "current.actions=beatSlots(d,line)" not in text else text
    if 'const model={moverActions,' in text:
        return text
    text = replace(text, 'const model={', 'const model={moverActions,')
    text = replace(text, '    d.moverCharacterId=id;', '    switchPoppyMoves(d,id);\n    d.moverCharacterId=id;')
    text = text.replace('const catalog={actions:actionCatalog.map(a=>a.id)', 'const catalog={actions:moverActions(d).map(a=>a.id)')
    text = replace(text, 'const used=(d?.placements||[])', """if(type==='actions' && !d?.moverCatalogVersion && moverCharacter(d)==='poppy' &&
          Array.isArray(selection) && selection.length===sharedActions.length && sharedActions.every(a=>selection.includes(a.id)))return [type,[...ids]];
      const used=(d?.placements||[])""")
    text = replace(text, 'd.moverLibrary=moverLibrary(d);d.schemaVersion=3;', 'd.moverLibrary=moverLibrary(d);d.moverCatalogVersion=2;d.schemaVersion=3;')
    text = replace(text, 'schemaVersion:3,moverCharacterId:', 'schemaVersion:3,moverCatalogVersion:2,moverCharacterId:')
    return replace(text, 'd.moverLibrary={...current,[type]:next};', 'd.moverLibrary={...current,[type]:next};d.moverCatalogVersion=2;')


def poppy_catalog(text):
    mappings = {}
    for item in json.loads((MUSIC_UI / 'poppy-actions.json').read_text()):
        if item['id'] == 'Wave':
            continue
        slug = item['id'].lower().replace(' ', '-')
        asset = 'assets/poppy-poses/' + slug + '.webp'
        if not (MUSIC_UI / 'poppy-poses' / (slug + '.webp')).is_file():
            raise ValueError('Missing Poppy pose: ' + slug)
        mappings['poppy:' + item['id']] = asset + ('?v=2' if item['id'] == 'Sit' else '')
    text = re.sub(r'/\* poppy poses \*/.*?/\* end poppy poses \*/', '', text, flags=re.S)
    entries = json.dumps(mappings, ensure_ascii=False, indent=2)[1:-1]
    return replace(text, 'characters:{},actions:{', 'characters:{},actions:{/* poppy poses */' + entries + ',/* end poppy poses */')


def poppy_editor(text):
    for after in ("if(!inlineRemove)", "moverClassRow=row"):
        text = text.replace("M.assign(d,row,type,value);" + after,
                            "if(!assignMoverFromUi(row,type,value))return;" + after)
    text = text.replace("moverBeatStrip()+window.WBMoverClassroom.render({draft:d,",
                        "(moverClassView==='arrange'?moverBeatStrip(moverClassRow):'')+window.WBMoverClassroom.render({draft:d,renderActionSlots:moverBeatStrip,")
    text = text.replace("${beatSlotEditor(i)}${!d.placements?.[i]?.beatActions && placement.actions.length>4?slot('action'):''}", "${beatSlotEditor(i)}")
    for old in ("整首按 ABAB 填入四拍，相邻两行使用不同动作", "每句四拍使用四个不同动作，相邻两句的动作也不同"):
        text = text.replace(old, "整首歌曲使用同一对动作，每句按 1、2、1、2 排列")
    text = text.replace("isDuplicate:(row,type,value)=>M.moverPlacements(d)[row]?.[type==='action'?'actions':'instruments'].includes(value),onDrop:(row,type,value)=>applyPreparedPlacement({dataset:{row:String(row),type,value}},false,false,true)",
                        "isDuplicate:(row,type,value)=>type==='instrument' && M.moverPlacements(d)[row]?.instruments.includes(value),onDrop:dropMoverPlacement")
    text = text.replace("choices=library[key],managing=", "choices=type==='action' && character==='poppy' ? [...library[key]].sort((a,b)=>Number(!!actions.find(item=>item.id===b)?.description)-Number(!!actions.find(item=>item.id===a)?.description)) : library[key],managing=")
    text = text.replace('<h2 id="mover-score-heading">歌词</h2>', '<h2 id="mover-score-heading">歌词与动作</h2>')
    text = text.replace("B('一键添加动作','fill-beat-slots','small primary',d.lines.length?'':'disabled')",
                        "B('一键添加动作','fill-beat-slots','small primary',(d.lines.length?'':'disabled ')+'title=\"整首歌曲使用同一对动作，每句按 1、2、1、2 排列\"')")
    if "const availableActions=()=>M.moverActions(d);" in text:
        return text
    text = replace(text, 'const actions=M.actionCatalog,', 'const availableActions=()=>M.moverActions(d);\nconst actions=M.actionCatalog,')
    text = text.replace('choices=isAction?actions:', 'choices=isAction?availableActions():')
    text = text.replace("==='actions'?actions.length:", "==='actions'?availableActions().length:")
    text = text.replace("==='actions'?actions.map(x=>x.id):", "==='actions'?availableActions().map(x=>x.id):")
    text = text.replace('character:M.moverCharacter(d),actions,instruments,roleImage', 'character:M.moverCharacter(d),actions:availableActions(),instruments,roleImage')
    text = replace(text, "modal(isAction?characterName(character)+' · '+actionName(value):value,", """const details=isAction && character==='poppy' && actions.find(a=>a.id===value)?.description;
  modal(isAction?characterName(character)+' · '+actionName(value):value,""")
    text = replace(text, "${isAction?roleImage(character,value):instrumentImage(value)}</div>", """${isAction?roleImage(character,value):instrumentImage(value)}</div>${details?'<p class="mover-pose-description"><strong>'+E(value)+'</strong> · '+E(details)+'</p>':''}""")
    text = replace(text, "${d.placements?.[i]?.beatActions || d.beatCount || d.moverSlots ? beatSlotEditor(i) : slot('action')}", "${beatSlotEditor(i)}")
    return text


def music_recording_review(text):
    if 'function showUnrecordedLyrics(' in text:
        return text
    text = replace(text, 'async function generateSong(repeat=false) {', '''function showUnrecordedLyrics() {
  const preview=d.generatedPreview, draft=preview.lyricDraft;
  modal('歌词已生成，演唱音频未完成',`<h2>${E(draft.title)}</h2><p role="alert">${E(preview.recordingError)}</p><ol>${draft.song.lyrics.map(line=>`<li>${E(line.text)}</li>`).join('')}</ol>`,
    B('返回创作条件','ai')+B('保留歌词，重新演唱','ai-retry-recording','primary'),'creation-dialog');
}
async function generateSong(repeat=false,retryRecording=false) {''')
    text = replace(text, 'M,d,conditions,{signal:controller.signal,onProgress:',
                   'M,d,conditions,{lyricDraft:retryRecording?d.generatedPreview.lyricDraft:undefined,signal:controller.signal,onProgress:')
    text = replace(text, "if(run===creationRun&&dialog.open)modal('歌曲生成未完成'", """if(run!==creationRun||!dialog.open)return;
      if(e.lyricDraft){d.generatedPreview={conditions:clone(conditions),lyricDraft:e.lyricDraft,recordingError:e.message};mark();render();showUnrecordedLyrics();}
      else modal('歌曲生成未完成'""")
    text = replace(text, 'if(!d.generatedPreview)return;\n  const c=pendingCreation=',
                   'if(!d.generatedPreview)return;\n  if(d.generatedPreview.lyricDraft){showUnrecordedLyrics();return;}\n  const c=pendingCreation=')
    text = replace(text, "case 'ai-regenerate':generateSong(true);break;", "case 'ai-regenerate':generateSong(true);break;\ncase 'ai-retry-recording':generateSong(true,true);break;")
    text = replace(text, "<h3>完整歌词</h3>", """<h3>${candidate.recordingReview?'AI 演唱识别歌词':'完整歌词'}</h3>""")
    text = replace(text, '<div class="result-lyrics">', '''${candidate.recordingReview?`<div class="notice"><strong>这版 AI 演唱建议先试听核对</strong><p>AI 演唱时的个别唱词或断句与歌词原稿略有出入，下方已按实际演唱音频分句（应用后仍可在「校正歌词」中微调文字和时间点）。</p>${candidate.recordingReview.differences.length?`<ul>${candidate.recordingReview.differences.map(row=>`<li>第 ${row.line} 句 · 原稿「${E(row.expected)}」 · 实唱识别「${E(row.heard)}」</li>`).join('')}</ul>`:''}</div>`:''}<div class="result-lyrics">''')
    return replace(text, "B(chosenSong?'使用并替换当前歌曲':'使用这首歌','use-generated','primary')",
                   "B(candidate.recordingReview?(chosenSong?'试听确认并替换当前歌曲':'试听确认并使用这首歌'):(chosenSong?'使用并替换当前歌曲':'使用这首歌'),'use-generated','primary')")


def music_names(text):
    if 'next.useSongTitle' in text:
        return text
    text = replace(text, 'const replacement=keepIdentity(next,previous);', '''const replacement=keepIdentity(next,previous);
    if(next.useSongTitle){replacement.activityName=next.title;delete next.useSongTitle;}''')
    text = replace(text, 'const restored=keepIdentity(copy(prior),current);', '''const restored=keepIdentity(copy(prior),current);
    if(current._workspace.songReplacementUndo.generatedTitle===current.activityName)restored.activityName=prior.activityName;''')
    text = replace(text, '    return replacement;', '''    if(previous.song && next.creationConditions)replacement._workspace.songReplacementUndo.generatedTitle=replacement.activityName;
    return replacement;''')
    return text.replace("level:c?.level||(d.song?", "level:c?.level||(d.song&&!c?")


def fixed_beats(text):
    text = text.replace("coverage=M.targetCoverage(candidate.lines,c)", "coverage=M.targetCoverage(candidate.lines,candidate.teachingTargets?.length?{languageGoals:candidate.teachingTargets}:c)")
    text = text.replace("label==='特殊要求'?'无':label===", "label===")
    text = text.replace("backingPlayer.addEventListener('timeupdate',", """let frame;
  const syncFrame=()=>{
    if(!playing || backingPlayer.paused || backingOwner!==d)return;
    const previous=currentLyricIndex();
    playSeconds=backingPlayer.currentTime;
    if(currentLyricIndex()!==previous)syncPlayback();else syncBeatCircles();
    frame=requestAnimationFrame(syncFrame);
  };
  backingPlayer.addEventListener('playing',()=>{cancelAnimationFrame(frame);syncFrame();});
  backingPlayer.addEventListener('pause',()=>cancelAnimationFrame(frame));
  backingPlayer.addEventListener('timeupdate',""", 1) if 'const syncFrame=' not in text else text
    # Rebuild the maintained blocks for both frozen and already-packaged inputs.
    form = (MUSIC_UI / 'creation-form.js').read_text()
    start = 'function targetFieldBody(' if 'function targetFieldBody(' in text else 'function readCreationValues('
    # Newer editors keep the uploaded-song correction tools inside this block.
    if 'function syncCorrectionDraftFromDom(' in text:
        correction = text[text.index('function syncCorrectionDraftFromDom('):text.index('function openCreation(')]
        form = replace(form, 'function openCreation(', correction + 'function openCreation(')
    text = section(text, start, 'function highlightedLyric(', form)
    source = (MUSIC_UI / 'beat-slots.js').read_text()
    if 'let beatArrangementUndo;' in text:
        text = section(text, 'let beatArrangementUndo;', 'function moverClassroomBody(', source)
        if "case 'mover-beat-remove':" in text:
            return text
        return text.replace("case 'mover-prep-remove':applyPreparedPlacement(el,false,true);break;", "case 'mover-prep-remove':applyPreparedPlacement(el,false,true);break;\ncase 'mover-beat-remove':clearMoverBeat(Number(el.dataset.row),Number(el.dataset.beat));break;")
    existing = 'function beatSlots(character)' in text
    if existing:
        text = section(text, 'function beatSlots(character)', 'function moverClassroomBody(', source)
        text = text.replace('characterControl+beatSlotEditor(character)','characterControl')
        text = re.sub(r"if\(el.hasAttribute\('data-beat-slot'\)\).*?mark\(\);return;}", '', text, count=1)
    else:
        text = replace(text, 'function moverClassroomBody(){', source + '\nfunction moverClassroomBody(){')
        text = replace(text, "return window.WBMoverClassroom.render({draft:d,", "return '<div data-beat-layout>'+moverBeatStrip()+window.WBMoverClassroom.render({draft:d,")
        text = replace(text, "character:M.moverCharacter(d),actions,instruments,roleImage,instrumentImage,B,E,actionName,characterName});", "character:M.moverCharacter(d),actions,instruments,roleImage,instrumentImage,B,E,actionName,characterName})+'</div>';")
        text = replace(text, "const workspace=app.querySelector('[data-mover-classroom]');","const workspace=app.querySelector('[data-beat-layout]');")
        text = replace(text, "function syncPlayback(){","function syncPlayback(){\n  syncBeatCircles();")
        text = replace(text, "case 'toggle-mover-character':", "case 'fill-beat-slots':void fillBeatSlots(el);break;\ncase 'toggle-mover-character':")
        text = replace(text,"async function generateSong(repeat=false) {","async function generateSong(repeat=false) {\n  if(!musicBackend){toast('请登录并连接后台后生成歌曲。');return;}")
    text = replace(text,'function input(e){const el=e.target,k=el.dataset.input;',"""function input(e){const el=e.target,k=el.dataset.input;
if(el.hasAttribute('data-beat-slot')){changeBeatSlot(el);return;}""")
    text = replace(text, 'case \'fill-beat-slots\':void fillBeatSlots(el);break;', """case 'fill-beat-slots':fillBeatSlots();break;
case 'undo-beat-slots':if(beatArrangementUndo?.draft===d && JSON.stringify(d.placements)===beatArrangementUndo.after){d.placements=beatArrangementUndo.previous;beatArrangementUndo=null;mark();refreshMoverWorkspace();}break;""")
    text = replace(text, '<h2 id="mover-score-heading">歌词</h2>', '''<h2 id="mover-score-heading">歌词</h2><div class="beat-tools">${beatArrangementUndo?.draft===d && JSON.stringify(d.placements)===beatArrangementUndo.after?B('撤销编排','undo-beat-slots','small flat'):''}${B('一键添加动作','fill-beat-slots','small primary',d.lines.length?'':'disabled')}</div>''')
    text = replace(text, "${slot('action')}${slot('instrument')}", "${d.placements?.[i]?.beatActions || d.beatCount || d.moverSlots ? beatSlotEditor(i) : slot('action')}${slot('instrument')}")
    text = text.replace('clone(M.moverPlacements(data))','clone(data.placements||[])')
    text = section(text, "case 'target-add':", "case 'target-cancel':", '').replace("case 'target-cancel':cancelTargetEdit(el.dataset.key);break;",'')
    text = section(text,"dialog.addEventListener('input',handleTargetInput);","dialog.addEventListener('change',e=>{if(e.target.matches('[data-creation]'))", '')
    text = text.replace(',creationTags=null','').replace('creationTags=null;','')
    text = re.sub(r"  const rows=\[\['学生年龄'.*?;", "  const rows=[['学生年龄',c.age],['语言目标',c.languageGoals.join('；')]];",text,count=1)
    text = text.replace("${E(c.age)} · ${E(c.level)}</p><p>${E(c.style)} · 目标 ${E(c.duration)}", "${E(c.age)}</p><p>${E(M.goalItems(c).join('；'))}")
    text = re.sub(r"const labels=\{age:'学生年龄'.*?};", "const labels={age:'学生年龄',languageGoals:'语言目标'};",text,count=1)
    text = text.replace('根据学生情况、教学目标和音乐设置准备歌曲','根据学生年龄和语言目标创作歌曲').replace('后生成定拍歌曲','后生成歌曲')
    text = text.replace('repeat?clone(d.generatedPreview.conditions):collectCreation()', 'repeat?M.creationConditions(d.generatedPreview.conditions):collectCreation()')
    text = text.replace('if(pendingCreation){d=L.replaceSong', 'if(pendingCreation){if(d.generatedPreview?.song)d.generatedPreview.song.useSongTitle=true;d=L.replaceSong')
    text = text.replace("add('action','动作',p.actions.map(actionName).join('、')||'自由动作',p.actions);", """const beats=M.beatSlots(draft,item.line);if(beats.some(Boolean))add('beats','四拍动作',beats.map(id=>id?actionName(id):'待填').join(' · '),beats);
    add('action','动作',p.actions.map(actionName).join('、')||'自由动作',p.actions);""")
    return text


def song_english_titles_and_blanks_model(text):
    marker = '/* workbench-song-english-titles-model */'
    if marker in text:
        return text
    text = replace(text, "text = String(text).replace(/_{5,}/g, '____');", "text = String(text).replace(/_{2,}/g, '____');")
    text = replace(text, "if (!draft?.lines?.length) return '未命名歌曲';", "if (!draft?.lines?.length) return 'Untitled Song';")
    text = replace(text, """  function songTitle(draft) {
    return (typeof draft?.songTitle === 'string' && draft.songTitle.trim()) || exampleSongTitle(draft);
  }""", """  function songTitle(draft) {
    const value = typeof draft?.songTitle === 'string' ? draft.songTitle.trim() : '';
    if (value && /[a-z]/i.test(value) && !/[\\u4e00-\\u9fff]/.test(value)) return value;
    return exampleSongTitle(draft);
  }""")
    text = replace(text, "if (value.length > 80) fail('歌曲名称最多 80 个字符。');",
                   "if (value.length > 80) fail('歌曲名称最多 80 个字符。');\n    if (!/[a-z]/i.test(value) || /[\\u4e00-\\u9fff]/.test(value)) fail('歌曲名称请使用英文。');")
    return marker + text


def song_plain_lyric_text(text):
    marker = '/* workbench-song-plain-lyric-text */'
    if marker in text:
        return text
    text = replace(
        text,
        "output += own(wordSymbols, part.toLowerCase()) ? cueHTML(part, { filled: false, karaoke }) : '<span class=\"lyric-word' + (Array.from(part).length > 18 ? ' lyric-long-token' : '') + '\">' + (karaoke ? karaokeText(part) : escape(part)) + '</span>';",
        "output += '<span class=\"lyric-word' + (Array.from(part).length > 18 ? ' lyric-long-token' : '') + '\">' + (karaoke ? karaokeText(part) : escape(part)) + '</span>';",
    )
    return marker + text


def song_fixed_lyric_app(text):
    marker = '/* workbench-song-fixed-timings-app */'
    if marker in text:
        return text
    text = replace(text,
                   "function singingTimeline(){\n const d=experienceSession().draft;return L.timelineFor(d,hasSongAudio(d.melodyId)?A.duration(d.melodyId):0);\n}",
                   "function singingTimeline(){\n const d=experienceSession().draft,mode=songPlaybackMode(),st=audio.getState();const dur=hasSongAudio(d.melodyId,mode)?((st.id===d.melodyId&&Number.isFinite(st.duration)&&st.duration>0)?st.duration:A.duration(d.melodyId)):0;return L.timelineFor(d,dur);\n}")
    text = replace(text,
                   " const index=L.indexAt(timeline,state.position);if(index<0){syncSingingProgress();return;}\n const advanced=!instant&&state.state==='playing'&&index===ui.line+1&&state.position-(ui.singingLastTime??state.position)<1;",
                   " const index=L.indexAt(timeline,state.position);if(index<0){if(state.state==='playing'&&timeline.starts.length&&state.position<timeline.starts[0]&&ui.line!==0)updateSingingLine(0,false,false);syncSingingProgress();ui.singingLastTime=state.position;return;}\n const lineCount=experienceSession().draft.lines.length;\n const advanced=!instant&&state.state==='playing'&&(index===ui.line+1||(index===0&&ui.line===lineCount-1))&&state.position-(ui.singingLastTime??state.position)<1;")
    text = replace(text,
                   "const active=playing?(scope.index===null?Math.min(draft.lines.length-1,Math.floor(s.position/s.duration*draft.lines.length)):scope.index):-1;",
                   "const active=playing?(scope.index===null?L.indexAt(L.timelineFor(draft,s.duration||A.duration(draft.melodyId)),s.position):scope.index):-1;")
    text = replace(text,
                   "  const p=$('#audio-progress');if(p){p.value=vocal?0:s.position;p.disabled=vocal;}\n  const time=$('#audio-time');",
                   "  const p=$('#audio-progress');if(p){if(!vocal&&s.duration>0)p.max=s.duration;p.value=vocal?0:s.position;p.disabled=vocal;}\n  const time=$('#audio-time');")
    text = replace(text,
                   "  const p=$('#audio-progress');if(p){p.value=vocal?0:s.position;p.disabled=vocal;}\n  const rate=$('#audio-rate');",
                   "  const p=$('#audio-progress');if(p){if(!vocal&&s.duration>0)p.max=s.duration;p.value=vocal?0:s.position;p.disabled=vocal;}\n  const rate=$('#audio-rate');")
    return marker + text


def song_singing_viewport_app(text):
    marker = '/* workbench-song-singing-viewport-app */'
    if marker in text:
        return text
    text = replace(
        text,
        '<div class="scene-follow-instruments" aria-label="${U(\'乐器演奏提示\')}" data-playing="false">${singingInstrumentsHTML()}</div>',
        '<div class="scene-follow-instruments" aria-label="${U(\'乐器演奏提示\')}" data-playing="false" data-has-instruments="${d.lines.some(l=>l.instruments?.length)}" data-line-instruments="${!!(d.lines[ui.line]?.instruments?.length||d.lines[ui.line+1]?.instruments?.length)}">${singingInstrumentsHTML()}</div>',
    )
    text = replace(
        text,
        "const instruments=$('.scene-follow-instruments');if(instruments&&changed){instruments.innerHTML=singingInstrumentsHTML();syncSingingControls();}",
        "const instruments=$('.scene-follow-instruments');if(instruments&&changed){instruments.dataset.hasInstruments=String(d.lines.some(l=>l.instruments?.length));instruments.dataset.lineInstruments=String(!!(d.lines[index]?.instruments?.length||d.lines[index+1]?.instruments?.length));instruments.innerHTML=singingInstrumentsHTML();syncSingingControls();}",
    )
    return marker + text


def song_english_titles_and_blanks_app(text):
    marker = '/* workbench-song-english-titles-app */'
    if marker in text:
        return text
    text = replace(text, "<strong>${E(m?.chineseTitle||'未选歌曲')}</strong>",
                   "<strong>${E((draft.lines?.length||draft.songTitle)?M.songTitle(draft):(m?.title||'Select a song'))}</strong>")
    text = replace(text, "const songName=id=>M.melodies.find(item=>item.id===id)?.chineseTitle||id||'未选歌曲';",
                   "const songName=id=>M.melodies.find(item=>item.id===id)?.title||id||'未选歌曲';")
    text = replace(text,
                   "const melody=M.melodies.find(m=>m.id===d.melodyId),title=melody?.[chineseTitle&&(!minimal||activityLanguage()==='zh')?'chineseTitle':'title']||U('歌曲'),duration=d.melodyId?A.duration(d.melodyId):0;",
                   "const melody=M.melodies.find(m=>m.id===d.melodyId),title=(d.lines?.length||d.songTitle)?M.songTitle(d):(melody?.title||'Song'),duration=d.melodyId?A.duration(d.melodyId):0;")
    text = replace(text,
                   "const title=E(M.melodies.find(m=>m.id===d.melodyId)?.[chineseTitle?'chineseTitle':'title']||'歌曲');",
                   "const title=E((d.lines?.length||d.songTitle)?M.songTitle(d):(M.melodies.find(m=>m.id===d.melodyId)?.title||'Song'));")
    text = replace(text,
                   "<div class=\"track\"><strong>${E(M.melodies.find(m=>m.id===d.melodyId)?.[chineseTitle?'chineseTitle':'title']||'歌曲')}</strong>",
                   "<div class=\"track\"><strong>${E((d.lines?.length||d.songTitle)?M.songTitle(d):(M.melodies.find(m=>m.id===d.melodyId)?.title||'Song'))}</strong>")
    return marker + text


def patch(module, document):
    marker = '/* workbench-song-music-backend */'
    if module == 'song':
        if marker not in document:
            document = script(document, 'song/model.js', lambda body: replace(body, "(image.kind === 'upload' &&", "(image.kind === 'remote' && !!window.WBSongMusicBackend?.resourceUrl(image.value)) ||\n       (image.kind === 'upload' &&"))
        document = script(document, 'song/model.js', song_english_titles_and_blanks_model)
        document = script(document, 'song/audio.js', lambda body: body.replace(
            "function duration(id){if(['sunshine'", "function duration(id){if(!id)return 0;if(['sunshine'"))
        document = script(document, 'song/lyric-timeline.js', lambda _: '\n' + (SONG_UI / 'lyric-timeline.js').read_text())
        document = script(document, 'song/activity-themes.js', song_plain_lyric_text)
        cue_style = '<style data-song-cue-layout>\n' + (SONG_UI / 'cue-layout.css').read_text() + '\n</style>'
        if 'data-song-cue-layout' in document:
            document = re.sub(r'<style data-song-cue-layout>.*?</style>', lambda _: cue_style, document, count=1, flags=re.S)
        else:
            document = document.replace('</head>', cue_style + '</head>', 1)
        document = document.replace("请先准备歌词模板。", "先添加至少一句歌词。可以自己填写，也可以让系统生成。")
        document = script(document, 'song/app.js', lambda body: targeted_work(module, compact_library_buttons(module, library_controls(module, case_presentation(module, database_cases(module, live_catalog(module, body if marker in body else marker + song(body))))))).replace('window.WBWorkbenchApi.readOnly','songBackend.readOnly'))
        document = script(document, 'song/app.js', initial_lyrics)
        document = script(document, 'song/app.js', song_case_actions)
        if 'WBExampleSearchText' not in document:
            document = script(document, 'song/app.js', lambda body: replace(body, "list.filter(({d})=>(!query||[d.title,",
                "list.filter(({d,template})=>(!query||[cases?window.WBExampleSearchText?.('template',template,d.title):'',d.title,"))
        return script(document, 'song/app.js', lambda body: song_singing_viewport_app(song_fixed_lyric_app(song_english_titles_and_blanks_app(case_removal(module, song_activity_language(body))))))
    if module == 'music':
        document = script(document, 'mover-prep-drag.js', lambda _: '\n' + (MUSIC_UI / 'mover-prep-drag.js').read_text())
        document = script(document,'model.js',lambda body: poppy_model(beat_model(body)))
        document = script(document,'catalog.js',poppy_catalog)
        document = script(document,'library.js',music_names)
        document = script(document, 'mover-classroom.js', lambda text: text.replace(
            'const values=valuesFor(index,kind),title=titleFor(kind);',
            "const beats=kind==='action' && placements[index]?.beatActions;\n        const values=beats||valuesFor(index,kind),title=titleFor(kind);").replace(
            '${assetFor(kind,value)}</span><span class="mover-score-name">${E(labelFor(kind,value))}', """${value?assetFor(kind,value):''}</span><span class="mover-score-name">${E(value?labelFor(kind,value):'待填')}"""))
        document = script(document, 'mover-classroom.js', lambda text: text.replace(
            "const media=(index,kind)=>{\n        const beats=",
            "const media=(index,kind)=>{\n        if(kind==='action' && options.renderActionSlots)return options.renderActionSlots(index);\n        const beats=").replace(
            "${performanceGroup('action')}${performanceGroup('instrument')}",
            "${options.renderActionSlots?options.renderActionSlots(row):performanceGroup('action')}${performanceGroup('instrument')}"))
        document = script(document,'version-core.js',lambda text: text.replace(
            'const library=Object.fromEntries(Object.entries(catalog)', 'const library=globalThis.WB?.moverLibrary ? globalThis.WB.moverLibrary(result) : Object.fromEntries(Object.entries(catalog)').replace(
            'delete result.moverLibrary;\n', 'delete result.moverLibrary;delete result.moverCatalogVersion;delete result.poppyLibrarySelection;\n').replace(
            '(_,line)=>placement(result.placements?.[line])', '(_,line)=>({...placement(result.placements?.[line]),...(result.placements?.[line]?.beatActions && {beatActions:result.placements[line].beatActions})})'))
        style = '<style data-beat-styles>' + (MUSIC_UI / 'beat-slots.css').read_text() + '</style>'
        if 'data-beat-styles' in document:
            document = re.sub(r'<style data-beat-styles>.*?</style>', lambda _: style, document, count=1, flags=re.S)
        else:
            document = document.replace('</head>',style+'</head>',1)
        document = script(document, 'lyric-audio.js', seekable_music_audio)
        document = script(document, 'app.js', lambda body: targeted_work(module, compact_library_buttons(module, music_library_guide(library_controls(module, case_presentation(module, database_cases(module, live_catalog(module, body if marker in body else marker + music(body)))))))).replace('window.WBWorkbenchApi.readOnly','musicBackend.readOnly'))
        if 'WBExampleSearchText' not in document:
            document = script(document, 'library.js', lambda body: replace(body, "(!query.trim()||[meta.title,",
                "(!query.trim()||[meta.source==='library'?root.WBExampleSearchText?.('entry',meta.id,meta.title,meta.goal,meta.kindName):'',meta.title,"))
        document = script(document, 'app.js', lambda body: poppy_editor(fixed_beats(music_work_removal(case_removal(module, music_case_preview(body))))))
        return script(document, 'app.js', music_recording_review)
    raise ValueError(f"Unsupported song/music module: {module}")
