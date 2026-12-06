/* Shared classroom affordances; business state belongs to each original game. */
(()=>{
 const names={tempo:'节奏挑战',volume:'音量挑战',energy:'情绪应答',words:'动作挑战',role:'角色扮演',silly:'离谱问答机',flip:'翻牌问答'};
 const game=document.body.dataset.game;
 const scenes={tempo:'节奏唱片铺',volume:'声音广播站',energy:'情绪充电花园',words:'动作冒险营地',role:'声音小剧场',silly:'奇妙组合游乐铺',flip:'答案发现博物馆'};
 if(game==='tempo'){document.getElementById('spres').textContent='';document.getElementById('tip').textContent='R = SPIN　·　SPACE = COMPLETE';}
 const tempoBeats=game==='tempo'&&SS_DATA?.beats;
 if(Array.isArray(tempoBeats)&&tempoBeats.length===4&&tempoBeats.every(row=>Array.isArray(row)&&row.length===4)){
   const board=document.getElementById('line');
   const style=document.createElement('style');
   style.textContent='#line .tempo-row{display:block}#line .tempo-beat{display:inline-block;white-space:nowrap}#line .tempo-beat+.tempo-beat{margin-left:.2em}';
   document.head.append(style);
   board.replaceChildren();
   for(const row of tempoBeats){
     const line=document.createElement('span');line.className='tempo-row';
     row.forEach((group,i)=>{
       const beat=document.createElement('span');beat.className='tempo-beat';beat.textContent=group;
       if(i)line.append(' ');
       line.append(beat);
     });
     board.append(line,' ');
   }
 }
 if(game==='silly')document.getElementById('ftip').textContent='R = RE-SPIN　·　SPACE = COMPLETE';
 function fitStage(){const stage=document.getElementById('stage');if(stage)stage.style.transform='scale('+Math.min(innerWidth/1280,innerHeight/720)+')';}
 addEventListener('resize',fitStage);fitStage();
 const title=document.querySelector('.badge,.mv-title,.title h1');
 if(title){const en={tempo:'Tempo Challenge',volume:'Volume Challenge',energy:'Energy Response',words:'Words in Motion',role:'Role Play',silly:'Silly Machine',flip:'Flip & Answer'};title.dataset.number=String(Object.keys(names).indexOf(game)+1).padStart(2,'0');title.textContent=en[game];const sub=document.createElement('span');sub.className='game-cn';sub.textContent=scenes[game];title.append(sub);}
 const help=document.querySelector('#helpBtn');if(help){help.textContent='玩法';help.setAttribute('aria-label','查看玩法');}
 document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[role="button"]')){e.preventDefault();e.target.click();}if(e.key==='Escape')document.querySelector('.notes')?.classList.remove('on');});
 const notes=document.querySelector('.notes'); if(notes){notes.setAttribute('role','dialog');notes.setAttribute('aria-label','玩法说明');}
 if(game==='flip'){document.querySelectorAll('.mdec').forEach(el=>el.remove());document.querySelector('.rv-sub').textContent='Three answers collected — now read the whole introduction.';document.querySelector('.rv-badge').textContent='ALL ANSWERS FOUND · 3/3';}
 if(game==='volume'){
  setMode('teacher');
  document.querySelector('button[data-mode="teacher"]').textContent='教师判断';document.querySelector('button[data-mode="mic"]').textContent='麦克风辅助';
  const prior=setMode;setMode=function(m){suspendRecording();rec=null;recordingPaused=false;prior(m);};
 }
 function stopAudio(){
  if(typeof beatAudio!=='undefined'&&beatAudio){beatAudio.pause();if(game==='tempo'&&!finished)el.beat.textContent='▶ PLAY THE BEAT';}
  if('speechSynthesis' in window)speechSynthesis.cancel();
  if(typeof suspendRecording==='function')suspendRecording();
  else if(typeof ac!=='undefined'&&ac){try{ac.close()?.catch(()=>{});}catch{}ac=null;}
 }
 SS_LIFECYCLE.subscribe(({paused})=>{if(paused)stopAudio();});
 if(SS_DATA && game!=='role'){
   const generic={tempo:'抽取速度，跟着节拍读完屏幕上的内容。',volume:'抽取音量档，用目标音量朗读。',energy:'抽取情绪，用对应语气回答问题。',words:'选择词组或自己说一个词组，跟着动作朗读整句。',silly:'等两个滚轮停下，读出动作和角色组成的整句。',flip:'翻到匹配的卡片后朗读本题答句，集齐三张再朗读完整介绍。'};
   const panel=notes?.querySelector('.cardn,.card'); if(panel){panel.innerHTML='<h3>'+names[game]+' · 怎么玩</h3><p>'+generic[game]+'</p><p style="margin-top:16px">点「开始朗读」后开口，读完稍停会自动评分。</p><button class="close" id="closeNotes">知道了</button>';panel.querySelector('button').onclick=()=>notes.classList.remove('on');}
 }
})();
