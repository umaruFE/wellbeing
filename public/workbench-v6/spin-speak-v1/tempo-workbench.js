/* Workbench content can be longer than the approved visual-study passage. */
(()=>{
  const text=document.querySelector('#line'),board=text?.closest('.line');
  if(!text||!board)return;
  const fitPassage=()=>{
    // Keep the approved 33px type when it fits; retain scrolling for very long input.
    board.style.paddingBottom='0px';
    text.style.fontSize='33px';
    const reserve=text.scrollHeight>board.clientHeight?24:0;
    board.style.paddingBottom=reserve+'px';
    for(let size=33;size>=22;size--){
      text.style.fontSize=size+'px';
      if(text.scrollHeight<=board.clientHeight-reserve&&text.scrollWidth<=board.clientWidth)break;
    }
  };
  fitPassage();
  document.fonts.ready.then(fitPassage);
  addEventListener('resize',fitPassage);
})();

// Audition a backing track without changing the wheel result.
(()=>{
  const bar=document.createElement('div');
  bar.className='tempo-auditions';
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label','伴奏试听');
  el.stage.append(bar);
  let audition, timer;
  function stopSample(){
    clearTimeout(timer);
    audition?.pause();
    audition=null;
    for(const button of bar.children)button.setAttribute('aria-pressed','false');
  }
  SPEEDS.forEach(({k},i)=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=['慢速','中速','快速'][i];
    button.title=button.textContent+'试听';
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed','false');
    button.onclick=()=>{
      const playing=button.getAttribute('aria-pressed')==='true';
      stopSample();
      if(playing || rolling)return;
      if(beatAudio){beatAudio.pause();if(!finished)el.beat.textContent='▶ PLAY THE BEAT';}
      const sample=audition=new Audio(BEAT_AUDIO[k]);
      button.setAttribute('aria-pressed','true');
      sample.onended=()=>{if(audition===sample)stopSample();};
      sample.play().catch(()=>{if(audition===sample){stopSample();setTip('无法播放伴奏，请重试。');}});
      timer=setTimeout(stopSample,10000);
    };
    bar.append(button);
  });
  [el.spin,el.beat,el.done].forEach(b=>b.addEventListener('click',stopSample,true));
  SS_LIFECYCLE.subscribe(({paused})=>{if(paused)stopSample();});
})();
