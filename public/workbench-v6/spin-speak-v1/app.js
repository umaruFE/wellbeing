(()=>{'use strict';
const M=SpeakModel,$=s=>document.querySelector(s),E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY=('wellbeing-web-three-v1-'+window.WB_WEB_SCOPE+'-external-speak-'+"wellbeing-prep-six-modules-v1-speak");let lastStored=null,platformVisible=true;const sessionOwners=new Map();let saved=[],draft=M.initial(),view='home',tab='cases',error='',storageError='',generation=null,session=0,toastTimer;
let cloud, ready=false, query='', publishing=false, lastReleasePhase='', validationStep=0, previewRequest=null;
const generationTimeout=225000;
const caseLibrary=window.WBWorkbenchApi?.caseLibrary?.('spin-speak');
const cases=()=>caseLibrary?.items??M.games;
const readOnlyActions = new Set([
  'module', 'platform-return', 'home', 'tab', 'mine', 'resume', 'edit', 'case-preview', 'publish-case', 'delete-case', 'clear-search',
  'step', 'back', 'preview-large', 'review-ready', 'teach', 'teach-current', 'export',
]);
const isReadOnly = () => cloud?.readOnly === true;
const canUseAction = action => !isReadOnly() || readOnlyActions.has(action);

function persist(){
  if (isReadOnly()) return true;
  const current = saved.findIndex(item => item.id === draft.id);
  if (current >= 0) saved[current] = M.clone(draft);
  if (storageError) return false;
  try {
    const value = JSON.stringify({ draft, items: saved });
    if (value !== lastStored) {
      (cloud?.storage || localStorage).setItem(KEY, value);
      lastStored = value;
    }
    return true;
  } catch {
    storageError = '保存失败，当前内容仍在页面中。请导出备份后再重试。';
    const warning = $('#storage-warning');
    if (warning) {
      warning.hidden = false;
      warning.querySelector('.storage-message').textContent = storageError;
    }
    return false;
  }
}
const B=(text,action,style='',attrs='')=>`<button type="button" class="btn wb-button ${style}" data-ui="button" ${style.split(' ').includes('primary')?'data-ui-variant="primary"':''} ${style.split(' ').includes('small')?'data-ui-size="sm"':''} data-action="${action}" ${attrs}>${text}</button>`;
const uiIcon=name=>`<svg class="speak-ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({'back':'<path d="m12 5-7 7 7 7M5 12h14"/>','check':'<path d="m5 12 4 4L19 6"/>','play':'<path d="m8 5 11 7-11 7z"/>','plus':'<path d="M12 5v14M5 12h14"/>','menu':'<path d="M4 6h16M4 12h16M4 18h16"/>'})[name]||''}</svg>`;
const hasDraftContent=()=>!!(draft.input?.trim()||draft.pack||(draft.title?.trim()&&draft.title!=='未命名口语活动'));
function stashDraft(){if(!isReadOnly()&&hasDraftContent()){const i=saved.findIndex(d=>d.id===draft.id);if(i<0)saved.push(M.clone(draft));else saved[i]=M.clone(draft);}}
const game=()=>M.games.find(g=>g.id===draft.game);
function syncSteps(){document.querySelectorAll('[data-step]').forEach(b=>b.disabled=!canStep(+b.dataset.step));$('#save-status')?.classList.remove('ready');}
function notify(text){$('#toast').textContent=text;$('#toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('on'),2600);}
const posterText={tempo:['SPIN','THE BEAT','节奏唱片铺'],volume:['TURN','IT UP!','声音广播站'],energy:['CHARGE','& SAY','情绪充电花园'],words:['READ.','MOVE!','动作冒险营地'],role:['PICK','A VOICE','声音小剧场'],silly:['MIX IT.','SAY IT.','奇妙组合游乐铺'],flip:['FLIP','& FIND','答案发现博物馆']};
function art(id){return SpeakArt(id);}
function chrome(content){return `<div class="shell">${WBPlatform.navigation('speak')}<div class="workspace"><header class="topbar"><div class="row"><button class="btn library-navigation-toggle" aria-controls="speak-navigation" aria-expanded="false" aria-label="打开模块导航">${uiIcon('menu')}</button><span>创作工坊 / 口语互动</span></div><div class="row">${B('返回上个模块','platform-return','small')}<span class="avatar">教师</span></div></header><div class="notice wb-notice error" role="alert" id="storage-warning" ${storageError?'':'hidden'}><span class="storage-message">${E(storageError)}</span> ${B('导出当前内容','export','small')} ${B('重试保存','retry-save','small')}</div>${content}</div></div>`;}

function personalCover(item,g){
 const id=g?.id||'tempo';
 const source=cases().find(c=>c.id===item.sourceCaseId && (c.game||c.id)===id)
    ||cases().find(c=>(c.game||c.id)===id);
 const cover=source?.game ? window.WBWorkbenchApi?.cover?.('spin-speak',source.id,'case') : '';
 return `<div class="game-art speak-work-art">
   <div class="poster-copy"><span>${posterText[id][2]}</span><strong>${posterText[id][0]}<br>${posterText[id][1]}</strong></div>
   <div class="poster-prop">${art(id)}</div>${cover||''}
   </div>`;
}
function personalEntries(){
  const entries = saved.map((item, index) => ({item, index}));
  if (hasDraftContent() && !saved.some(item => item.id === draft.id)) {
    entries.unshift({item:draft, index:-1});
  }
  return entries;
}
function libraryResults(){
  const readOnly = isReadOnly();
  const keyword = query.trim().toLowerCase();
  const matches = (...values) => values.join(' ').toLowerCase().includes(keyword);
  const empty = (source, message) => `<div class="wb-library-empty"><p role="status">${source.length?'未找到匹配的活动。':message}</p>${source.length?B('清除搜索','clear-search','secondary'):''}</div>`;
  if (tab === 'cases') {
    if(caseLibrary?.message)return `<div class="wb-library-empty" role="status">${E(caseLibrary.message)}</div>`;
    const allCases = cases();
    const cards = allCases.flatMap(example => {
      const game=M.games.find(item=>item.id===(example.game||example.id));
      if(!game||!matches(window.WBExampleSearchText?.('game',example.id,example.title,example.name,game.name,example.description,game.description,posterText[game.id][2]),example.title, example.name, game.name, game.en, example.description, game.description, example.input))return [];
      return `<article class="game-tile wb-case-card" data-theme="${game.id}">
      <div class="game-art wb-case-cover">
        <div class="poster-copy"><span>${posterText[game.id][2]}</span><strong>${posterText[game.id][0]}<br>${posterText[game.id][1]}</strong></div>
        <div class="poster-prop">${art(game.id)}</div>
        ${example.game ? window.WBWorkbenchApi?.cover?.('spin-speak',example.id,'case')||'' : ''}
      </div>
      <div class="game-body wb-case-body">
        <h3 class="wb-case-title">${E(example.game?example.title:example.name)}</h3><div class="en">${E(game.en)}</div><p>${E(example.description||game.description)}</p>
        <div class="row game-actions wb-case-actions">
          ${B('<span class="case-score-zh">预览案例</span><span class="case-score-en" lang="en">Preview example</span>', 'case-preview', 'primary', `data-game="${E(example.id)}" data-wb-button="primary"`)}
          ${B('加入我制作的', 'use-case', 'secondary', `data-game="${E(example.id)}" data-wb-button="secondary"`)}
          ${caseLibrary?.deleteButton(`data-game="${E(example.id)}"`) || ''}
        </div>
      </div>
    </article>`;});
    return cards.length ? `<div class="game-library wb-case-grid">${cards.join('')}</div>` : empty(allCases,'暂无已发布的案例。');
  }
  const entries=personalEntries();
  const cards=entries.flatMap(({item, index})=>{
      const activityGame=M.games.find(game=>game.id===item.game);
      if(!matches(item.title, item.input, activityGame?.name, activityGame?.en))return [];
      const awaiting=item.id===draft.id&&draft.finalized&&releasePhase()!=='saved';
      const version = awaiting ? '授课版待同步' : item.published
        ? '授课版 V' + (item.history?.length || 1)
        : '草稿';
      const topic=window.WBSpeakingTopic?.(item.title,item.pack?.unit,item.input?.slice(0,160));
      const attrs = `data-index="${index}"`;
      return `<article data-work-id="${E(item.id)}" class="lh-card game-tile" data-theme="${E(activityGame?.id)}">${personalCover(item,activityGame)}<div class="lh-card-body wb-work-body">
        <div class="speak-work-title"><h3>${E(item.title||'未命名活动')}</h3>${topic?`<img width="46" height="46" src="${E(topic)}" alt="">`:''}</div><div class="lh-metadata"><span>${E(activityGame?.name||'口语翻翻乐')}</span><span>${version}</span></div>
        <div class="lh-card-actions">
        ${B(readOnly ? '查看备课' : '继续备课', item.id===draft.id ? 'resume' : 'edit', 'secondary', attrs)}
        ${item.published&&!awaiting ? B('开始授课', 'teach', 'primary', attrs) : ''}
        ${!readOnly ? B('删除作品','delete-work','danger',`data-id="${E(item.id)}"`) : ''}
        ${item.published&&!awaiting&&index>=0&&caseLibrary?.canPublish ? B('发布为案例','publish-case','',attrs) : ''}
        </div></div></article>`;
  });
  return cards.length ? `<div class="lh-grid wb-work-grid">${cards.join('')}</div>` : empty(entries,'暂无我制作的活动。');
}
function home(){
  const sources=[['cases','案例库',cases().length],['mine','我制作的',personalEntries().length]];
  return `<main class="library-home library-main speak-library">
    <header class="lh-header wb-library-header">
      <div><h1>口语翻翻乐</h1><p>选择一个活动，跟随游戏里的提示开口读英语。</p></div>
      <div class="lh-header-actions">${B(uiIcon('plus')+'新建活动','new','primary','data-wb-create')}</div>
    </header>
    <div class="lh-library-head wb-library-tools"><div class="lh-tabs wb-library-tabs" role="tablist" aria-label="活动来源">
      ${sources.map(([id,label,count])=>`<button type="button" data-ui="tab" id="wb-${id}-tab" role="tab" aria-selected="${tab===id}" aria-controls="library-results" tabindex="${tab===id?0:-1}" data-action="tab" data-tab="${id}">${label} <span>${count}</span></button>`).join('')}
    </div><label class="lh-search wb-library-search"><input id="library-search" type="search" aria-label="搜索活动" placeholder="搜索活动" value="${E(query)}"></label></div>
    <section id="library-results" role="tabpanel" aria-labelledby="wb-${tab}-tab">${libraryResults()}</section>
  </main>`;
}
const labels=['输入目标语言','确认操练语言','确认玩法','预览游戏界面','确认授课版'];
function canStep(n){return n===1||(!generation&&((n===2&&draft.pack)||(n===3&&draft.confirmed)||(n===4&&draft.preview)||(n===5&&draft.preview&&draft.reviewed&&!draft.previewDirty)));}
function releasePhase(){
 if(!draft.finalized)return '';
 if(publishing||cloud?.status==='pending')return 'sending';
 return cloud?.dirty?'retry':'saved';
}
function statusText(){if(publishing)return '正在保存授课版…';if(storageError)return '保存未完成';if(isReadOnly())return '';if(cloud?.status==='pending')return '正在同步后台…';if(cloud?.dirty)return '待同步后台';if(draft.finalized)return '授课版 '+draft.history.length+' 已保存';if(draft.confirmed)return '操练语言已确认';return cloud&&lastStored?'草稿已同步后台':'草稿自动保存';}
function updateStatus(){const label=$('#save-status');if(label){label.textContent=statusText();label.hidden=!label.textContent;}
 if(ready&&draft.finalized&&lastReleasePhase!==releasePhase()&&(view==='home'||draft.step===5)){
   // Replacing only the feedback keeps focus and caret in the activity title.
   lastReleasePhase=releasePhase();
   if(view==='home'){const list=$('#library-results');if(list){list.innerHTML=libraryResults();if(isReadOnly())applyReadOnlyControls(list);}}
   else if($('#release-feedback')){
     $('#release-feedback').innerHTML=doneStep();
     const actions=$('.wb-authoring-footer');if(actions)actions.outerHTML=footer();
   }
 }
}
function editor(){
 const n=draft.step;
 const saveLabel=statusText();
 return `<main class="main wb-authoring speak-authoring"><div class="wb-authoring-heading">${B(uiIcon('back')+'<span>返回活动库</span>','home','quiet speak-back')}<header class="wb-authoring-header"><input class="title-input wb-authoring-title" aria-label="活动名称" id="activity-title" value="${E(draft.title)}"><div class="wb-authoring-status"><span class="status wb-status ${storageError?'is-error':draft.confirmed?'ready':''}" id="save-status" role="status" ${saveLabel ? '' : 'hidden'}>${saveLabel}</span>${draft.published&&!draft.finalized?`<span>授课版 ${draft.history.length} 已保留</span>`:''}</div></header></div><nav class="wb-authoring-steps" aria-label="备课步骤">${labels.map((l,i)=>`<button type="button" class="wb-authoring-step ${n===i+1?'active':i+1<n?'complete':''}" data-action="step" data-step="${i+1}" ${canStep(i+1)?'':'disabled'} ${n===i+1?'aria-current="step"':''}><span class="wb-step-number" aria-hidden="true">${i+1<n?uiIcon('check'):i+1}</span><span class="wb-step-label">${l}</span></button>`).join('')}</nav><div class="editor wb-authoring-body ${n===3||n===4?'wide':''}">${error?`<div class="notice wb-notice error" id="editor-error" role="alert">${E(error)}</div>`:''}${n===5?'<div id="release-feedback">'+doneStep()+'</div>':[null,inputStep,languageStep,activityStep,previewStep][n]()}</div></main>${footer()}`;
}
function inputStep(){return `<section class="work-panel wb-authoring-panel"><div class="intro wb-panel-heading"><h2>输入目标语言</h2><p>输入词汇、短语、句型、语法点、主题或对话。生成后可以逐条修改。</p></div><label class="wb-field" for="source"><span>目标语言</span><textarea class="source-input" id="source" ${generation?'disabled':''} placeholder="例如：We play football together every weekend.">${E(draft.input)}</textarea></label><div class="preset-row"><span class="muted">试试这些内容</span>${Object.entries(M.samples).map(([k,s])=>B(s.title,'preset','small',`data-preset="${k}" ${generation?'disabled':''}`)).join('')}</div>${generation?'<div class="notice wb-notice" role="status">正在通过后台生成操练语言…</div>':''}</section>`;}
function languageStep(){const p=draft.pack;return `<section class="work-panel wb-authoring-panel"><div class="intro wb-panel-heading"><h2>确认本课要用的操练语言</h2><p>勾选要练的句子和问答，直接改写文字。确认后，AI 会根据你勾选的内容推荐玩法。</p></div><h3 class="section-label">句子</h3>${['main','full'].map((k,i)=>`<div class="language-row ${p.sel[k]?'':'off'}"><input type="checkbox" data-select="${k}" aria-label="使用${i?'完整表达':'核心句'}" ${p.sel[k]?'checked':''}><label class="wb-field"><span>${i?'完整表达':'核心句'}</span><textarea rows="2" data-field="${k}" aria-label="${i?'完整表达':'核心句'}">${E(p.sentences[k])}</textarea></label></div>`).join('')}<label class="wb-field speak-action-pool"><span>可替换的动作词组（每行一个）</span><textarea id="speak-action-pool" rows="3">${E((p.pools?.acts||[]).join('\n'))}</textarea></label><h3 class="section-label">问答</h3>${p.dialog.map((d,i)=>`<div class="language-row ${p.sel.d[i]?'':'off'}"><input type="checkbox" data-select="d${i}" aria-label="使用第 ${i+1} 组问答" ${p.sel.d[i]?'checked':''}><div class="qa-fields wb-form-grid"><label class="wb-field"><span>问题 ${i+1}</span><textarea rows="2" data-field="q" data-index="${i}" aria-label="问题 ${i+1}">${E(d.q)}</textarea></label><label class="wb-field"><span>回答 ${i+1}</span><textarea rows="2" data-field="a" data-index="${i}" aria-label="回答 ${i+1}">${E(d.a)}</textarea></label></div></div>`).join('')}<div class="status wb-status warning language-status" id="language-status" role="status">${draft.confirmed?'已确认；修改后需要重新确认。':'请确认语言准确、难度适合本班。'}</div></section>`;}
function selectedPack(){
  return M.activePack(draft.pack);
}
function singleLineGame(){return draft.game==='volume'||draft.game==='role';}
function chosenLine(pack){
  const line=draft.chosenLines?.[draft.game] || draft.preview?.line;
  return pack.lines.find(value=>M.plain(value)===M.plain(line)) || pack.lines[0];
}
function linePicker(pack){
  if(!singleLineGame()||!pack.lines.length)return '';
  return `<label class="wb-field speak-line-picker"><span>本轮练习句</span><select id="speak-line-choice">${pack.lines.map(value=>
    `<option value="${E(value)}" ${value===chosenLine(pack)?'selected':''}>${E(M.plain(value))}</option>`).join('')}</select></label>`;
}
function previewSignature(){
  const pack=selectedPack();
  const context=draft.game==='tempo'?[draft.input, draft.pack.tempoEdits || {}, 'four-beat-lines']:singleLineGame()?chosenLine(pack):null;
  return JSON.stringify([draft.game,pack,context]);
}
// Retain the teacher's last preview separately for each activity type.
function rememberPreview(){
  if(!draft.preview||!draft.pack)return;
  draft.previousPreviews ||= {};
  draft.previousPreviews[draft.game]={
    signature:previewSignature(), content:M.clone(draft.preview),
    edits:M.clone(draft.previewEdits||{}), edited:!!draft.previewEdited, dirty:!!draft.previewDirty
  };
}
function discardCurrentPreview(){
  draft.preview=null;draft.reviewed=false;draft.finalized=false;
  draft.previewEdits={};draft.previewDirty=false;draft.previewEdited=false;
}
function restorePreview(previous){
  draft.preview=M.clone(previous.content);draft.previewEdits=M.clone(previous.edits);
  draft.previewEdited=previous.edited;draft.previewDirty=previous.dirty;draft.reviewed=false;draft.finalized=false;
}
let recommendationRequest=null, recommendationFailed=false;
function cancelRecommendation(){
  recommendationRequest?.abort();
  recommendationRequest=null;
  recommendationFailed=false;
}
function selectGame(id){
  if(draft.game===id)return;
  rememberPreview();draft.game=id;discardCurrentPreview();
}
async function recommendGame(){
  const pack=selectedPack(), signature=JSON.stringify(pack);
  if(isReadOnly()||draft.recommendation?.signature===signature)return;
  const candidates=M.games.filter(g=>!M.requirement(g.id,pack)).map(g=>g.id);
  if(!candidates.length)return;
  const request=recommendationRequest=new AbortController();
  const owner=draft;
  recommendationFailed=false;render();
  try{
    const {data}=await window.WBWorkbenchApi.request('/api/ai/generate-speaking-language',{
      method:'POST',signal:request.signal,timeout:24000,
      body:{mode:'recommend',lines:pack.lines,dialog:pack.dialog,acts:pack.pools.acts,candidates}
    });
    if(recommendationRequest!==request||draft!==owner||view!=='edit'||draft.step!==3||signature!==JSON.stringify(selectedPack()))return;
    if(!candidates.includes(data?.game)||!data.reason)throw Error('推荐结果不可用');
    draft.recommendation={signature,game:data.game,reason:data.reason};
    if(!draft.preview&&!draft.published&&!draft.sourceCaseId)selectGame(data.game);
    persist();
  }catch{
    if(recommendationRequest===request)recommendationFailed=true;
  }finally{
    if(recommendationRequest===request){recommendationRequest=null;render();}
  }
}
function recommendationNote(pack){
  if(recommendationRequest)return 'AI 正在分析操练语言，你也可以直接选择玩法。';
  if(recommendationFailed)return 'AI 暂时无法推荐，你可以手动选择玩法。';
  const rec=draft.recommendation;
  const match=rec?.signature===JSON.stringify(pack)&&M.games.find(g=>g.id===rec.game);
  return match?`<strong>AI 推荐 · ${E(match.name)}</strong> ${E(rec.reason)}`:'选择适合这节课的玩法。';
}
function activityStep(){
 const pack=selectedPack(), missing=M.requirement(draft.game,pack);
 const previous=draft.previousPreviews?.[draft.game];
 const changed=previous&&(previous.edited||previous.dirty)&&!draft.preview&&previous.signature!==previewSignature();
 return `<section class="work-panel wb-authoring-panel speak-activity-panel"><div class="intro wb-panel-heading"><h2>确认玩法</h2><p class="speak-recommend" role="status">${recommendationNote(pack)}</p></div><div class="choose-grid" role="radiogroup" aria-label="活动类型">${M.games.map(g=>`<button type="button" class="choice ${draft.game===g.id?'active':''}" role="radio" aria-checked="${draft.game===g.id}" data-action="choose" data-game="${g.id}"><span class="thumb" data-theme="${g.id}">${art(g.id)}</span><span class="choice-copy"><strong>${g.name}</strong><small>${g.description}</small><span class="requirement">${g.need}</span></span><span class="radio" aria-hidden="true"></span></button>`).join('')}</div>${linePicker(pack)}${missing?`<p class="notice wb-notice warning" role="status">${E(missing)} ${B('修改操练语言','step','small','data-step="2"')}</p>`:''}${changed?`<div class="notice wb-notice warning">操练语言已更改。重新生成将替换这个玩法上次修改的课堂内容。 ${B('沿用上次改稿','keep-edits','small')}</div>`:''}${previewRequest?'<p class="notice wb-notice" role="status">正在生成'+(draft.game==='tempo'?'四行四拍跟读练习':'本课的情绪答句')+'…</p>':''}</section>`;}
function offlineExample(id){
  const p=M.activePack(M.buildLanguage(M.samples.family.input));
  // The Energy case keeps the reviewed dinner dialogue; preparation generation stays independent.
  const c=id==='energy'?{question:'Do you want to join our family dinner?',answers:[
   {label:'SUPER!',text:"Yes! I'd love to!"},{label:'HAPPY',text:'Yes! That sounds so fun!'},
   {label:'READY',text:"OK! I can't wait!"},{label:'SO-SO',text:'Maybe next time.'},
   {label:'TIRED',text:"No, thanks. I'm tired."},{label:'EMPTY',text:"Sorry, I can't come today."}
  ]}:id==='tempo'?M.generate('tempo',p,{tempo:{beats:['dad','mum','sister','father'].map(person=>['My '+person,'and I','cook','together.'])}}):M.generate(id,p);
  if(id==='volume')c.line=p.lines[0];
  return {id,title:'My Family · '+M.games.find(g=>g.id===id).name,input:M.samples.family.input,pack:M.buildLanguage(M.samples.family.input),preview:c};
}
function releaseSession(owner){const key=sessionOwners.get(owner);if(key){try{sessionStorage.removeItem(key);}catch(e){}sessionOwners.delete(owner);}}
function sessionURL(id,content,owner){releaseSession(owner);const token='s'+Date.now()+'-'+(++session);try{const key=('wellbeing-web-three-v1-'+window.WB_WEB_SCOPE+'-external-speak-'+"wellbeing-six-modules-v1-speak-session:")+token;sessionStorage.setItem(key,JSON.stringify(content));sessionOwners.set(owner,key);}catch(e){throw Error('无法创建试玩快照，请检查浏览器存储后重试。');}return 'games/'+(['volume','energy'].includes(id)?id+'-v3':id)+'.html?session='+token+(id==='tempo'?'&v=153':id==='volume'?'&v=24':id==='energy'?'&v=16':'');}
function derivedFields(){const c=draft.preview;let fields=[];if(draft.game==='energy'){fields=[['问句','question',c.question],...c.answers.map((a,i)=>[a.label,'answer-'+i,a.text])];}else if(draft.game==='flip'){fields=c.qa.flatMap((q,i)=>[['提示 '+(i+1),'hint-'+i,q.hint]]).concat([['揭晓句','reveal',c.reveal]]);}else if(draft.game==='words'){fields=c.acts.filter(a=>!a.own).map((a,i)=>['候选词 '+(i+1),'act-'+i,a.text]);}else if(draft.game==='silly'){fields=c.poolA.map((a,i)=>['动作 '+(i+1),'poolA-'+i,a.text]);}else return '';return `<div class="content-review wb-authoring-panel"><details ${draft.game==='energy'?'open':''}><summary>${draft.game==='energy'?'核对 6 档情绪答句':'调整游戏内容'}</summary><div class="wb-form-stack speak-derived-fields">${fields.map(([l,k,v])=>`<label class="derived-field wb-field"><span>${E(l)}</span><input class="text-input" data-derived="${k}" value="${E(draft.previewEdits?.[k]??v)}"></label>`).join('')}</div><div class="row speak-derived-actions">${B('应用修改并重新预览','apply-preview')}<span class="status wb-status" id="derived-status">${draft.previewDirty?'修改待应用':''}</span></div></details></div>`;}
function previewStep(){let url='';try{url=sessionURL(draft.game,draft.preview,'inline');}catch(e){error=e.message;}return `<section class="speak-preview-step"><div class="intro wb-panel-heading"><h2>试玩一下，再带进课堂</h2><p>${game().name} · ${game().en}</p></div><div class="preview-layout"><div class="preview-column"><dialog open class="speak-preview-window" aria-label="${E(game().name)}试玩"><div class="preview-stage"><iframe src="${E(url)}" id="inline-game" title="${game().name}预览" allow="microphone"></iframe></div><div class="preview-toolbar"><span class="muted">预览中的操作不会写入授课版</span>${B('放大试玩','preview-large','', 'aria-expanded="false"' + (new URLSearchParams(location.search).get('embedded') === '1' ? ' hidden' : ''))}</div></dialog>${derivedFields()}</div><aside class="review-panel wb-authoring-panel"><div class="wb-panel-heading"><h2>授课前核对</h2></div><ul class="speak-review-points"><li>目标语言是否正确？</li><li>抽取、翻牌和完成是否符合预期？</li><li>${draft.game==='energy'?'逐条确认情绪答句与问题匹配。':'让学生要说的内容保持清晰。'}</li></ul><label class="review-check"><input type="checkbox" id="reviewed" ${draft.reviewed?'checked':''} ${draft.previewDirty?'disabled':''}><span>我已核对内容，可以用于本课</span></label>${draft.published?'<div class="notice wb-notice">之前的授课版仍保留，确认后会新增一个版本。</div>':''}</aside></div></section>`;}
function finalContent(){const c=draft.preview;switch(draft.game){case 'tempo':return c.lines;case 'volume':case 'role':return [c.line];case 'words':return [c.words.join(' '),'候选：'+c.acts.map(a=>a.text).join(' · ')];case 'energy':return [c.question,...c.answers.map(a=>a.label+' · '+a.text)];case 'silly':return [c.question,'We like ___ with ___.','动作池：'+c.poolA.map(a=>a.text).join(' · ')];default:return [...c.qa.map(q=>q.q+' → '+q.a),c.reveal];}}
function doneStep(){
 const phase=releasePhase();
 if(phase==='sending'||phase==='retry'){
   const message=phase==='sending'?'正在保存授课版…':'授课版尚未同步到后台';
   return `<section class="work-panel wb-authoring-panel" role="status"><h2>${message}</h2><p>${E(draft.title)} · 授课版 ${draft.history.length}</p>${phase==='retry'&&cloud?.status!=='conflict'?B('重试保存授课版','retry-release','primary'):''}</section>`;
 }
 if(!draft.finalized)return `<section class="work-panel final-review wb-authoring-panel"><div class="intro wb-panel-heading"><h2>确认本次授课内容</h2><p>保存后生成一个独立版本，课堂从新的一轮开始。</p></div><div class="notice wb-notice success">${E(game().name)} · 已完成内容核对</div><h3>${E(draft.title)}</h3><div class="speak-final-content">${finalContent().map(line=>`<p class="final-line">${E(M.plain(line))}</p>`).join('')}</div><p class="muted speak-version-note">下一版本：${draft.history.length+1}${draft.published?' · 之前的授课版继续保留':''}</p></section>`;return `<section class="done-panel wb-authoring-panel"><div class="speak-complete-heading"><span class="done-symbol">${uiIcon('check')}</span><div class="wb-panel-heading"><h2>授课版已准备好</h2><p>${E(draft.title)} · ${game().name}</p></div></div><p class="muted speak-version-note">授课版 ${draft.history.length}，保存于 ${new Date(draft.published.createdAt).toLocaleString('zh-CN',{hour12:false})}</p></section>`;}
function footer(){const n=draft.step;let prev=n>1?B('上一步','back'):'';let main='';if(n===1)main=generation?B('取消生成','cancel'):B('生成操练语言','generate','primary');if(n===2)main=B('确认，查看推荐玩法','confirm','primary');if(n===3)main=previewRequest?B('取消生成','cancel-preview'):B(draft.preview?'继续预览':'生成预览界面','generate-preview','primary',draft.preview||!M.requirement(draft.game,selectedPack())?'':'disabled');if(n===4)main=B('下一步，确认授课版','review-ready','primary',draft.reviewed&&!draft.previewDirty?'':'disabled');if(n===5&&['sending','retry'].includes(releasePhase())){
  prev='';main=releasePhase()==='sending'?B('正在保存…','publish','primary','disabled'):'';
 }else if(n===5){prev=draft.finalized?B('返回我制作的','mine')+B('继续修改草稿','modify'):B('返回试玩','back');main=draft.finalized?B('开始授课','teach-current','primary'):B('确认并保存授课版','publish','primary');}return `<footer class="footer wb-authoring-footer"><div class="wb-footer-meta"><span class="hint">${n===1?'支持直接输入或从案例开始':n===2?'任何文字或勾选变动，都需要重新确认':n===3?'当前选择：'+game().name:n===4?'确认后保存为独立的授课版':draft.finalized?statusText():'保存后生成独立授课版，之前的版本继续保留'}</span></div><div class="wb-footer-actions">${prev}${main}</div></footer>`;}
function applyReadOnlyControls(app){
  for (const button of app.querySelectorAll('button[data-action]')) {
    if (canUseAction(button.dataset.action)) continue;
    button.disabled = true;
  }
  for (const field of app.querySelectorAll('.speak-authoring input, .speak-authoring textarea, .speak-authoring select')) {
    if (field.matches('input:not([type]), input[type="text"], textarea')) field.readOnly = true;
    else field.disabled = true;
  }
}

function render(){
  lastReleasePhase=releasePhase();
  releaseSession('inline');
  document.querySelectorAll('iframe').forEach(frame => { if (frame.id === 'inline-game') frame.src = 'about:blank'; });
  const app = $('#app');
  app.innerHTML = chrome(view === 'home' ? home() : editor());
  if (isReadOnly()) applyReadOnlyControls(app);
  if (publishing) {
    for(const control of app.querySelectorAll('.speak-authoring button,.speak-authoring input,.speak-authoring textarea,.speak-authoring select'))control.disabled=true;
  }
  bindGameFrames();
}
function sourceError(){
 const input=draft.input.trim();
 if(!input)return '先输入本课要练的目标语言。';
 if(!/[a-z\u3400-\u9fff]/i.test(input))return '请输入本课的目标语言、主题或语法点。';
 return input.length>6000?'目标语言最多可输入 6000 个字符。':'';
}
function languageError(){
 const p=selectedPack();
 if(!p.lines.length&&!p.dialog.length)return '至少保留一条操练语言。';
 if(p.dialog.some(d=>!d.q.trim()||!d.a.trim())||['main','full'].some(k=>draft.pack.sel[k]&&!M.plain(draft.pack.sentences[k])))return '勾选的句子或问答不能为空，请补充后确认。';
 return '';
}
function validateEditedField(){
 if(!validationStep)return;
 error=validationStep===1?sourceError():languageError();
 const notice=$('#editor-error');
 if(!error){notice?.remove();validationStep=0;}
 else if(notice)notice.textContent=error;
}
function cancelGeneration(){
 const current=generation;
 generation=null;
 current?.abort();
}
function cancelPreview(){
 if(previewRequest){previewRequest.abort();previewRequest=null;}
}
function togglePreviewSize(){
 const panel=$('.speak-preview-window');
 if(!panel)return;
 const expand=!panel.matches(':modal');
 panel.close();
 if(expand)panel.showModal();else panel.show();
 const toggle=panel.querySelector('[data-action="preview-large"]');
 toggle.textContent=expand?'退出放大':'放大试玩';
 toggle.setAttribute('aria-expanded',String(expand));toggle.focus();
}
$('#app').addEventListener('cancel',event=>{
 if(event.target.matches('.speak-preview-window:modal')){event.preventDefault();togglePreviewSize();}
},true);
function move(n){cancelPreview();validationStep=0;error='';draft.step=n;persist();render();window.scrollTo({top:0});}
function openPlayer(id,content,title,mode){
  try {
    const teaching=mode==='teach';
    $('#player-title').textContent=(teaching?'授课版 · ':'试玩 · ')+title;
    $('#player-close').textContent=teaching?'结束授课':'退出试玩';
    const url=sessionURL(id,M.clone(content),'player');
    $('#player-frame').src=mode==='case'?url+'&practice=case':url;
    $('#player').showModal();
    forwardVisibility();
  } catch(e) { notify(e.message); }
}
function closePlayer(){$('#player-frame').src='about:blank';releaseSession('player');$('#player').close();forwardVisibility();}
$('#player-close').onclick=closePlayer;$('#player').addEventListener('cancel',e=>{e.preventDefault();closePlayer();});
$('#app').addEventListener('input',e=>{
 const t=e.target;
 if(t.id==='library-search'){
  query=t.value;
  $('#library-results').innerHTML=libraryResults();
  if(isReadOnly())applyReadOnlyControls($('#library-results'));
  return;
 }
 if(isReadOnly()||publishing)return;
 if(t.id==='activity-title'){draft.title=t.value;persist();return;}
 if(t.id==='source'){rememberPreview();draft.input=t.value;draft.pack=null;M.invalidate(draft);draft.step=1;validateEditedField();syncSteps();persist();return;}
 if(t.id==='speak-action-pool'){
   rememberPreview();draft.pack.pools.acts=[...new Set(t.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
   M.invalidate(draft);validateEditedField();syncSteps();persist();return;
 }
 if(t.dataset.field){rememberPreview();const k=t.dataset.field;if(['q','a'].includes(k))draft.pack.dialog[+t.dataset.index][k]=t.value;else draft.pack.sentences[k]=t.value;draft.pack.tempoEdits||={};draft.pack.tempoEdits[k+(t.dataset.index||'')]=t.value;M.invalidate(draft);validateEditedField();$('#language-status').textContent='已修改，待确认。';$('#save-status').textContent='已修改，待确认';syncSteps();persist();}
 if(t.dataset.derived){draft.previewEdits=draft.previewEdits||{};draft.previewEdits[t.dataset.derived]=t.value;draft.previewDirty=true;draft.reviewed=false;$('#reviewed').checked=false;$('#reviewed').disabled=true;document.querySelector('[data-action=review-ready]').disabled=true;$('#derived-status').textContent='修改待应用';persist();}
});
$('#app').addEventListener('change',e=>{
 if(isReadOnly()||publishing)return;
 const t=e.target;
 if(t.id==='speak-line-choice'){
   if(chosenLine(selectedPack())===t.value)return;
   cancelRecommendation();
   rememberPreview();(draft.chosenLines||={})[draft.game]=t.value;discardCurrentPreview();persist();render();return;
 }
 if(t.id==='reviewed'){if(draft.previewDirty){t.checked=false;return;}draft.reviewed=t.checked;document.querySelector('[data-action=review-ready]').disabled=!draft.reviewed;persist();}
 if(t.dataset.select){const k=t.dataset.select,p=draft.pack;if(!t.checked&&M.count(p)<=1){t.checked=true;notify('至少要勾选一条，游戏才有内容可说');return;}rememberPreview();if(k.startsWith('d'))p.sel.d[+k.slice(1)]=t.checked;else p.sel[k]=t.checked;M.invalidate(draft);validateEditedField();persist();render();}
});
$('#app').addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b)return;e.preventDefault();const a=b.dataset.action;
 if(!canUseAction(a)||publishing)return;
 if(a!=='generate-preview')cancelPreview();
 cancelRecommendation();
 validationStep=0;error='';
 if(a==='module'){navigate(b.dataset.module);return;}
 if(a==='platform-return'){if(window.parent!==window)window.parent.postMessage({type:'wellbeing:return'},location.origin);else navigate('music');return;}
 if(a==='home'){cancelGeneration();view='home';tab='mine';query='';persist();render();return;}
 if(a==='tab'){tab=b.dataset.tab;render();$('#wb-'+tab+'-tab')?.focus({preventScroll:true});return;}
 if(a==='clear-search'){query='';render();$('#library-search').focus({preventScroll:true});return;}
 if(a==='mine'){tab='mine';view='home';render();return;}
 if(a==='new'){stashDraft();draft=M.initial();view='edit';persist();render();return;}
 if(a==='resume'){view='edit';render();return;}
 if(a==='preset'){rememberPreview();draft.input=M.samples[b.dataset.preset].input;draft.pack=null;M.invalidate(draft);draft.step=1;persist();render();return;}
 if(a==='delete-case'){
  try { if(await caseLibrary?.remove(b.dataset.game)) render(); } catch(e) { notify(e.message); }
  return;
 }
 if(a==='delete-work'){
  const id=b.dataset.id;
  if(!window.confirm('确定删除这份口语作品及其授课版？'))return;
  const previous=saved,previousDraft=draft;
  saved=saved.filter(item=>item.id!==id);
  if(draft.id===id)draft=M.initial();
  if(!persist()){saved=previous;draft=previousDraft;}
  render();
  return;
 }
 if(a==='publish-case'){
  const item=saved[+b.dataset.index];
  try{if(item&&await caseLibrary?.publish(item.id)){tab='cases';query='';render();notify('已发布到平台案例库。');}}catch(e){notify(e.message);}
  return;
 }
 if(a==='use-case'){
  const example=cases().find(item=>item.id===b.dataset.game);
  if(!example)return;
  try{
   const owner=M.copyCase(caseLibrary?example:offlineExample(example.id));
   owner.sourceCaseId=example.id;
   stashDraft();draft=owner;
   if(!persist()){render();return;}
   view='home';tab='mine';query='';render();
   window.WBWorkbenchApi?.highlightWork?.(owner.id);
  }catch(e){notify(e.message);}
  return;
 }
 if(a==='case-preview'){
  const item=caseLibrary?caseLibrary.find(b.dataset.game):offlineExample(b.dataset.game);
  if(item)openPlayer(item.game||item.id,item.preview,item.title,'case');
  return;
 }
 if(a==='step'){const n=+b.dataset.step;if(canStep(n))move(n);return;}
 if(a==='back'){move(draft.step-1);return;}
 if(a==='cancel'){cancelGeneration();render();$('#source').focus();return;}
 if(a==='generate'){
  const input=draft.input.trim();
  error=sourceError();if(error){validationStep=1;render();$('#source').focus();return;}
  const request=new AbortController();
  generation=request;
  render();
  try{
   const api=window.WBWorkbenchApi;
   if(!api)throw Error('请在已连接后台的平台内生成操练语言。');
   const {data:pack}=await api.request('/api/ai/generate-speaking-language',{
    method:'POST',body:{input},timeout:generationTimeout,signal:request.signal
   });
   if(generation!==request)return;
   if(!pack?.unit||!pack.sentences||!Array.isArray(pack.dialog)||!Array.isArray(pack.pools?.acts)||!pack.sel){
    throw Error('后台返回的操练语言不完整，请重试。');
   }
   generation=null;
   rememberPreview();draft.pack=pack;
   M.invalidate(draft);
   if(draft.title==='未命名口语活动')draft.title=pack.unit+' · 口语练习';
   move(2);
  }catch(e){
   if(generation!==request)return;
   generation=null;
   error=e.message||'未能生成操练语言，请稍后重试。';
   render();
  }
  return;
 }
 if(a==='confirm'){
  error=languageError();if(error){validationStep=2;render();return;}
  draft.confirmed=true;move(3);void recommendGame();return;
 }
 if(a==='choose'){selectGame(b.dataset.game);persist();render();return;}
 if(a==='keep-edits'){
   const previous=draft.previousPreviews?.[draft.game];
   if(previous){restorePreview(previous);move(4);}return;
 }
 if(a==='cancel-preview'){render();return;}
 if(a==='generate-preview'){
  if(previewRequest)return;
  if(draft.preview){move(4);return;}
  const pack=selectedPack(), previous=draft.previousPreviews?.[draft.game];
  if(previous&&previous.signature===previewSignature()){restorePreview(previous);move(4);return;}
  const missing=M.requirement(draft.game,pack);
  if(missing){error=missing;render();return;}
  let request;
  try{
    let content;
    if(draft.game==='energy'||draft.game==='tempo'){
      request=new AbortController();previewRequest=request;render();
      const api=window.WBWorkbenchApi;
      if(!api)throw Error('请连接后台后生成本课的练习。');
      const energy=draft.game==='energy';
      const pair=energy?M.energyPair(pack):null;
      const body=energy?{mode:'energy',question:pair.q,answer:pair.a}:{
        mode:'tempo',source:draft.input,lines:pack.lines,dialog:pack.dialog,edited:Object.values(draft.pack.tempoEdits||{})
      };
      const {data}=await api.request('/api/ai/generate-speaking-language',{
        method:'POST',body,timeout:generationTimeout,signal:request.signal
      });
      if(previewRequest!==request)return;
      if(energy){
        if(data?.question!==pair.q||!Array.isArray(data.answers)||data.answers.length!==6||data.answers.some(a=>!a?.text?.trim()))throw Error('后台未返回完整的情绪答句，请重试。');
        content=data;
      }else content=M.generate('tempo',pack,{tempo:data});
    }else content=M.generate(draft.game,pack,{line:chosenLine(pack)});
    previewRequest=null;discardCurrentPreview();draft.preview=content;move(4);
  }catch(e){
    if(request&&previewRequest!==request)return;
    previewRequest=null;error=e.message||'生成预览失败，请重试。';render();
  }
  return;
 }
 if(a==='preview-large'){togglePreviewSize();return;}
 if(a==='apply-preview'){
  let invalid=false;document.querySelectorAll('[data-derived]').forEach(input=>{if(!input.value.trim())invalid=true;});if(invalid){notify('游戏内容不能为空，请补充后应用');return;}
  document.querySelectorAll('[data-derived]').forEach(input=>{const key=input.dataset.derived,v=input.value.trim();if(key.startsWith('answer-'))draft.preview.answers[+key.split('-')[1]].text=v;else if(key.startsWith('hint-'))draft.preview.qa[+key.split('-')[1]].hint=v;else if(key.startsWith('act-')){const item=draft.preview.acts[+key.split('-')[1]];if(item.text!==v)item.em='💬';item.text=v;}else if(key.startsWith('poolA-')){const item=draft.preview.poolA[+key.split('-')[1]];if(item.text!==v)item.em='💬';item.text=v;}else draft.preview[key]=v;});draft.previewEdited=true;draft.finalized=false;draft.previewDirty=false;draft.previewEdits={};draft.reviewed=false;persist();render();notify('修改已应用，请重新核对');return;
 }
 if(a==='review-ready'){if(draft.reviewed&&!draft.previewDirty)move(5);return;}
 if(a==='publish'||a==='retry-release'){
  if(!draft.title.trim()){notify('请填写活动名称');$('#activity-title').focus();return;}
  publishing=true;
  try{
    if(!draft.finalized){
      const next=M.snapshot(draft),before=draft,priorItems=saved;
      draft={...draft,published:next,finalized:true,history:[...draft.history,next],step:5};
      saved=saved.some(item=>item.id===draft.id)?saved.map(item=>item.id===draft.id?M.clone(draft):item):[...saved,M.clone(draft)];
      if(!persist()){draft=before;saved=priorItems;return;}
    }
    render();
    if(cloud)await cloud.flush();
  }catch(e){notify(e.message);}
  finally{publishing=false;render();window.scrollTo({top:0});}
  return;
 }
 if(a==='modify'){draft.finalized=false;draft.step=2;view='edit';persist();render();return;}
 if(a==='edit'){const entry=saved[+b.dataset.index];if(!entry)return;stashDraft();draft=M.clone(entry);draft.step=canStep(draft.step)?draft.step:draft.pack?2:1;view='edit';persist();render();return;}
 if(a==='teach'||a==='teach-current'){const d=a==='teach'&&+b.dataset.index>=0?saved[+b.dataset.index]:draft;if(d?.published&&!(d.id===draft.id&&draft.finalized&&releasePhase()!=='saved'))openPlayer(d.published.game,d.published.content,d.published.title,'teach');return;}
 if(a==='export'){const blob=new Blob([JSON.stringify({draft,items:saved},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),link=document.createElement('a');link.href=u;link.download='口语翻翻乐-备份.json';link.click();URL.revokeObjectURL(u);return;}
 if(a==='retry-save'){storageError='';persist();render();return;}
});
window.WBReturnToLibrary=async()=>{
 if(!ready||publishing||!await window.WBPrepareModuleSwitch())return;
 if($('#player').open)closePlayer();
 view='home';tab=personalEntries().length?'mine':'cases';query='';render();window.scrollTo(0,0);
};
async function navigate(module){
 if(module==='speak')return window.WBReturnToLibrary();
 if(!['song','music','yoga','doodle','move-match'].includes(module))return;
 if(window.parent!==window)window.parent.postMessage({type:'wellbeing:module',module},location.origin);
 else if(await window.WBPrepareModuleSwitch())location.href='../prep-workbench-six-modules-v1/latest.html#'+module;
}
function prepareLocalLeave(){
 if(!ready||isReadOnly())return true;
 if(previewRequest||recommendationRequest){cancelPreview();cancelRecommendation();render();}
 if(generation){notify('正在生成操练语言，请稍后再切换模块。');return false;}
 if(storageError){notify('保存尚未成功，请先重试保存；也可先导出备份保护内容。');return false;}
 if(!hasDraftContent()&&!saved.length&&lastStored===null)return true;
 return persist();
}
window.WBPrepareModuleSwitch=async()=>prepareLocalLeave()&&(!cloud||await cloud.flush());
function forwardVisibility(){
 const visible=platformVisible&&!document.hidden,playerOpen=$('#player').open;
 for(const frame of document.querySelectorAll('#inline-game,#player-frame')){
  const active=visible&&(frame.id==='player-frame'?playerOpen:!playerOpen);
  frame.contentWindow?.postMessage({type:'wellbeing:visibility',visible:!!active},location.origin);
 }
}
function bindGameFrames(){for(const frame of document.querySelectorAll('#inline-game,#player-frame')){if(!frame.dataset.visibilityBound){frame.dataset.visibilityBound='true';frame.addEventListener('load',forwardVisibility);}}forwardVisibility();}
window.WBPauseForModuleSwitch=()=>{platformVisible=false;forwardVisibility();};
window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.origin!==location.origin||event.data?.type!=='wellbeing:visibility'||typeof event.data.visible!=='boolean')return;
 platformVisible=event.data.visible;forwardVisibility();
});
document.addEventListener('visibilitychange',forwardVisibility);
window.addEventListener('pagehide',event=>{platformVisible=false;forwardVisibility();if(!event.persisted)for(const owner of [...sessionOwners.keys()])releaseSession(owner);});
window.addEventListener('pageshow',()=>{platformVisible=true;forwardVisibility();});
window.addEventListener('beforeunload',event=>{if(!prepareLocalLeave()||cloud?.dirty){event.preventDefault();event.returnValue='';}});
function initialize(){
 try{
  lastStored=(cloud?.storage||localStorage).getItem(KEY);
  const data=JSON.parse(lastStored||'null');
  if(data){
   if(!data.draft||!Array.isArray(data.items))throw Error('活动数据格式有误。');
   saved=data.items;draft=data.draft.id ? data.draft : M.initial();
   cloud?.importLocal();
  }
 }catch(e){storageError='已有内容未能读取，当前编辑不会覆盖原记录。';}
 ready=true;
 const link=window.location?.search ? new URLSearchParams(window.location.search) : null;
 const id=link?.get('work');
 if(!id){render();return;}
 // A link only selects a work from the snapshot loaded for this account.
 const savedItem=saved.find(entry=>entry.id===id);
 const item=id===draft.id&&(savedItem||hasDraftContent()||draft.published)?draft:savedItem;
 tab='mine';
 if(!item){render();notify('此活动已不存在或当前账号无法访问。');return;}
 if(link.get('action')==='teach'){
   render();
   if(item.published)openPlayer(item.published.game,item.published.content,item.published.title,'teach');
   else notify('这份活动还没有已保存的授课版。');
   return;
 }
 if(item.id!==draft.id){
   stashDraft();
   draft=M.clone(item);
 }
 draft.step=canStep(draft.step)?draft.step:draft.pack?2:1;
 view='edit';render();
}
function backendLoadError(e){
 $('#app').innerHTML=`<main class="library-home" data-workbench-load-error><h1>暂时无法读取口语活动</h1><p role="alert">${E(e.message)}</p><button type="button" id="retry-load">重试</button></main>`;
 $('#retry-load').onclick=()=>location.reload();
}
try{
 cloud=window.WBWorkbenchApi?.activityStore('spin-speak',KEY,updateStatus);
 if(cloud||caseLibrary)Promise.all([cloud?.load(),caseLibrary?.load()]).then(initialize,backendLoadError);else initialize();
}catch(e){backendLoadError(e);}
})();
