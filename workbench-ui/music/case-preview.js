// Project the saved activity into the original stage's line, question and role IDs.
function starlightCasePreview(draft) {
  const lines = draft.lines.map((line, i) => ({id:'l' + (i + 1), text:line.text}));
  const questions = M.selectedStageIds(draft).includes('hunter') ? draft.questions.map((item, index) => {
    const q = {id:'q-' + index, type:item.type === 'blank' ? 'fill' : item.type, line:item.line};
    const text = lines[item.line].text;
    if (q.type === 'order') {
      q.tokens = M.words(text).map((word, i) => ({id:String(i), text:word}));
      q.bank = M.wordOrder(draft, item).map(i => q.tokens[i]);
    } else {
      q.options = item.options.map(option => option.text);
      q.answer = item.options.find(option => option.id === item.correct).text;
      if (q.type === 'fill') {
        const word = Array.from(text.matchAll(/\S+/g))[item.word];
        const end = word.index + word[0].length;
        q.before = text.slice(0, word.index);
        q.after = (word[0].match(/[.,!?]+$/)?.[0] || '') + text.slice(end);
        q.hint = item.hint;
      }
    }
    return q;
  }) : [];

  const character = M.moverCharacter(draft);
  const library = M.moverLibrary(draft);
  const assets = window.WBAssets;
  const actionArt = {'Arms Circle':'circle','Make A Heart':'heart',Jump:'jump','Arms up':'arms','Knee Pat':'knees','Chest Pat':'chest',Stomp:'stamp',Wave:'wave'};
  const instrumentArt = {'沙锤':'maraca','响板':'castanet','鼓':'drum','手铃':'bell','铃鼓':'tambourine','木琴':'xylophone','三角铁':'triangle','木鱼':'woodblock'};
  const actionIds = M.arrangementActionIds(draft);
  const actions = M.moverActions(draft).filter(a => actionIds.includes(a.id)).map(a => ({
    id:a.id, label:a.name, en:a.id, art:character === 'poppy' ? actionArt[a.id] : null, src:assets.actions[character + ':' + a.id]
  }));
  const instruments = library.instruments.map(id => ({id, label:id, en:'', art:instrumentArt[id], src:assets.instruments[id]}));
  const placements = M.moverPlacements(draft);
  const composer = {initialized:true, character:M.characters.find(c => c.id === character).name, lines:{}};
  const masks = {};
  const groups = lines.map((_, i) => M.singerIds(draft.groups?.[i]));
  const roles = M.characters.filter(c => groups.some(ids => ids.includes(c.id))).map((c, i) => ({
    id:'role-' + (i + 1), name:c.name, avatar:{kind:'preset', id:c.id}
  }));
  const assignments = {};
  lines.forEach((line, i) => {
    composer.lines[line.id] = ['action','instrument'].flatMap(type => placements[i][type + 's'].map((id, n) => ({
      uid:line.id + '-' + type + '-' + n, type, id
    })));
    assignments[line.id] = roles.filter(r => groups[i].includes(r.avatar.id)).map(r => r.id);
  });
  for (const key of draft.masks || []) {
    const [row, word] = key.split(':').map(Number);
    if (lines[row]) (masks[lines[row].id] ||= []).push(word);
  }

  const tracks = {};
  for (const key of ['vocal','backing']) {
    const media = draft.media?.[key];
    const src = typeof media === 'string' ? media : media?.src;
    if (src) tracks[key] = {url:src, name:draft.title + (key === 'vocal' ? ' · 原唱' : ' · 伴奏')};
  }
  const clips = draft.lines.map((line, i) => line.audio?.src && line.audio.kind === 'song-vocal'
    ? {src:line.audio.src, start:0, end:null} : window.WBLyricAudio.excerpt(draft, {line:i}));
  return {
    title:draft.title, name:draft.activityName || draft.title, lines, questions, actions, instruments, tracks, clips,
    beatScore:{count:draft.beatCount,bpm:draft.bpm,rows:draft.lines.map((line,i)=>({start:line.time,end:line.end??draft.lines[i+1]?.time??M.songDuration(draft),slots:M.beatSlots(draft,i)}))},
    state:{composer, echo:{masks, firstLetter:true, mode:'prepare', current:0}, star:{roles, assignments, current:0, mirror:true, source:'teacher'}},
    playLine(row, callbacks) {
      const player = window.WBLyricAudio.createPlayer({onChange:({status, error}) => {
        if (status === 'ended') callbacks.onend();
        else if (status === 'error' || status === 'unavailable') callbacks.onerror(error);
      }});
      player.play(clips[row]);
      return player;
    }
  };
}

function openStarlightPreview(data){
  if(openStarlightPreview.active)return;
  stopQuestionAudio();playing=false;
  const overlay=document.createElement('dialog');
  overlay.className='music-reference-preview';
  overlay.setAttribute('aria-labelledby','music-reference-title');
  overlay.innerHTML='<header class="music-reference-bar"><div><strong id="music-reference-title">A Sunny Day · 示例预览</strong><span>本次试玩进度仅在预览中保留</span></div><button type="button" class="music-reference-exit">退出预览</button></header><div class="music-reference-content"><p class="music-reference-loading" role="status">正在打开活动预览…</p><div class="music-reference-error" role="alert" hidden><p>活动预览暂时无法打开</p><button type="button">重新加载</button></div><iframe title="星光音乐棚活动示例预览" allow="camera \'self\'; fullscreen" allowfullscreen></iframe></div>';
  const frame=overlay.querySelector('iframe'),loading=overlay.querySelector('.music-reference-loading'),error=overlay.querySelector('.music-reference-error');
  if(classReturn.view==='library'){
    frame.starlightCase=starlightCasePreview(data);
    overlay.querySelector('#music-reference-title').textContent=frame.starlightCase.name+' · 案例预览';
    frame.title=frame.starlightCase.name+' · 活动舞台';
  }
  const routes={hunter:'lyrics',mover:'composer',echo:'echo',studio:'star'};
  const selected=M.selectedStageIds(data),route=selected.length===1?routes[selected[0]]:'map';
  const token=crypto.randomUUID();let timeout=null,closed=false;
  const previousOverflow=document.body.style.overflow;
  function failed(){clearTimeout(timeout);loading.hidden=true;error.hidden=false;frame.hidden=true;}
  function cleanupFrame(){
    try{frame.contentWindow?.StarlightPreview?.dispose();}catch(error){console.warn('预览清理未完成',error);}
  }
  function close(){
    if(closed)return;closed=true;clearTimeout(timeout);window.removeEventListener('message',message);cleanupFrame();
    const returnPosition=classReturn?.position;
    frame.remove();overlay.close();overlay.remove();document.body.style.overflow=previousOverflow;openStarlightPreview.active=null;exitClass();
    // Reassert after the original page has laid out again; scroll anchoring can otherwise shift the restored position.
    if(returnPosition)window.requestAnimationFrame?.(()=>{if(!classroom)window.scrollTo(returnPosition.x,returnPosition.y);});
  }
  function showStage(){
    const child=frame.contentWindow;
    if(!child?.StarlightPreview?.ready||(frame.starlightCase&&child.Starlight?.caseActivity!==frame.starlightCase))return false;
    clearTimeout(timeout);loading.hidden=true;error.hidden=true;frame.hidden=false;
    return true;
  }
  function message(event){
    if(closed||event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.token!==token)return;
    if(event.data.type==='music-preview-ready')showStage();
    if(event.data.type==='music-preview-exit')close();
  }
  function load(){
    cleanupFrame();loading.hidden=false;error.hidden=true;frame.hidden=true;clearTimeout(timeout);
    const url=new URL('starlight-preview.html',document.baseURI);if(frame.starlightCase)url.searchParams.set('case','1');url.searchParams.set('route',route||'map');url.searchParams.set('stages',selected.map(id=>routes[id]).join(','));url.searchParams.set('previewToken',token);
    // A fresh document is a fresh preview, including after retry.
    url.searchParams.set('run',crypto.randomUUID());frame.src=url.href;timeout=setTimeout(failed,12000);
  }
  frame.addEventListener('load',()=>{
    if(closed)return;
    try{if(frame.contentWindow.location.href!=='about:blank'&&!showStage())failed();}catch{failed();}
  });
  frame.addEventListener('error',failed);
  overlay.addEventListener('cancel',event=>{event.preventDefault();close();});
  overlay.querySelector('.music-reference-exit').addEventListener('click',close);
  error.querySelector('button').addEventListener('click',load);
  window.addEventListener('message',message);document.body.append(overlay);document.body.style.overflow='hidden';
  openStarlightPreview.active={close,requestExit(){overlay.querySelector('.music-reference-bar span').textContent='请先退出预览，再切换模块。';overlay.querySelector('.music-reference-exit').focus();}};overlay.showModal();load();overlay.querySelector('.music-reference-exit').focus();
}
