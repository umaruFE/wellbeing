(function(root){
  'use strict';
  const SOURCE='button[data-mover-source]',ROW='li[data-mover-row]',THRESHOLD=6;

  function install({app,isEnabled,onDrop,isDuplicate=()=>false}){
    if(!app||typeof isEnabled!=='function'||typeof onDrop!=='function')throw new TypeError('拖拽编排需要 app、isEnabled 和 onDrop');
    const doc=app.ownerDocument,win=doc.defaultView;
    let drag=null,suppressClick=null,disposed=false,feedback=null;
    const listeners=[];
    const listen=(target,type,handler,options)=>{target.addEventListener(type,handler,options);listeners.push(()=>target.removeEventListener(type,handler,options));};
    const enabled=()=>!disposed&&isEnabled();
    const validSource=source=>source&&app.contains(source)&&source.isConnected&&!source.disabled&&source.getAttribute('aria-disabled')!=='true'&&!source.closest('[inert]')&&['action','instrument'].includes(source.dataset.type)&&!!source.dataset.value;
    const validDrag=value=>enabled()&&validSource(value.source)&&value.source.dataset.type===value.type&&value.source.dataset.value===value.value;
    const inViewport=(x,y)=>x>=0&&y>=0&&x<win.innerWidth&&y<win.innerHeight;

    function clearTarget(value){
      const target=value.target;if(!target)return;
      target.row.classList.remove('mover-drop-target','mover-drop-duplicate');target.cell?.classList.remove('mover-drop-target');
      if(target.ownMessage)target.message.remove();else target.message.textContent='';
      value.target=null;
    }
    function rowAt(x,y){
      if(!inViewport(x,y))return null;
      const row=doc.elementFromPoint(x,y)?.closest(ROW);
      const index=Number(row?.dataset.moverRow);
      return row&&app.contains(row)&&row.isConnected&&!row.closest('[inert]')&&row.dataset.moverRow!==''&&Number.isInteger(index)&&index>=0?row:null;
    }
    function beatAt(value, x, y) {
      return value.type === 'action' ? doc.elementFromPoint(x,y)?.closest('[data-drop-beat]') : null;
    }
    function updateTarget(value){
      const row=rowAt(value.x,value.y),line=row?Number(row.dataset.moverRow):null;
      const duplicate=!!row&&isDuplicate(line,value.type,value.value);
      const beat = row && beatAt(value, value.x, value.y);
      if(value.target?.row===row&&value.target?.duplicate===duplicate&&value.target?.beat===beat)return;
      clearTarget(value);
      const hint=value.ghost?.querySelector('small');
      if(value.ghost)value.ghost.dataset.state=row?(duplicate?'duplicate':'target'):'moving';
      if(hint)hint.textContent=row?(duplicate?'本句已添加，无需重复':(beat ? `松开，放入动作位 ${Number(beat.dataset.dropBeat)+1}` : `松开，添加到第 ${line+1} 句`)):'拖到歌词行 · Esc 取消';
      if(!row)return;
      const cell=beat || row.querySelector(`[data-mover-kind="${value.type}"]`);
      let message=row.querySelector('.mover-drop-message'),ownMessage=false;
      if(!message){message=doc.createElement('span');message.className='mover-drop-message lyric-drop-message';message.setAttribute('aria-hidden','true');row.append(message);ownMessage=true;}
      message.textContent=duplicate?`${value.name} 已在本句中`:`松开，添加 ${value.name}`;
      row.classList.add(duplicate?'mover-drop-duplicate':'mover-drop-target');
      if(!duplicate)cell?.classList.add('mover-drop-target');
      value.target={row,beat,cell,message,ownMessage,duplicate};
    }
    function positionGhost(value){
      value.ghost.style.left=Math.max(8,Math.min(value.x+16,win.innerWidth-180))+'px';
      value.ghost.style.top=Math.max(8,Math.min(value.y+14,win.innerHeight-70))+'px';
    }
    function velocity(y,top,bottom){
      const edge=Math.min(44,(bottom-top)/3);
      return y<top+edge?-Math.min(18,Math.ceil((top+edge-y)/3)):y>bottom-edge?Math.min(18,Math.ceil((y-bottom+edge)/3)):0;
    }
    function autoScroll(value){
      if(!inViewport(value.x,value.y))return;
      const list=app.querySelector('[data-mover-scroll="lyrics"]');if(!list)return;
      const rect=list.getBoundingClientRect();if(value.x<rect.left||value.x>rect.right)return;
      const footer=app.querySelector('.preparation-actions'),bottom=Math.min(win.innerHeight,footer?footer.getBoundingClientRect().top:win.innerHeight);
      const top=Math.max(0,rect.top),end=Math.min(bottom,rect.bottom);let moved=false;
      if(end>top&&value.y>=top&&value.y<=end&&list.scrollHeight>list.clientHeight+1){
        const before=list.scrollTop,speed=velocity(value.y,top,end);
        if(speed)list.scrollTop=Math.max(0,Math.min(list.scrollHeight-list.clientHeight,before+speed));
        moved=list.scrollTop!==before;
      }
      if(!moved&&value.y<=bottom){const speed=velocity(value.y,0,bottom);if(speed)win.scrollBy(0,speed);}
    }
    function frame(){
      const value=drag;if(!value?.active)return;
      if(!validDrag(value)){cancel();return;}
      autoScroll(value);updateTarget(value);value.frame=win.requestAnimationFrame(frame);
    }
    function start(value){
      value.active=true;value.source.classList.add('mover-dragging');doc.body.classList.add('mover-prep-dragging');
      const ghost=doc.createElement('div');ghost.className='mover-drag-ghost';ghost.setAttribute('aria-hidden','true');
      ghost.style.pointerEvents='none';ghost.style.position='fixed';
      const image=value.source.querySelector('img');if(image){const clone=image.cloneNode(true);clone.removeAttribute('id');clone.alt='';clone.draggable=false;ghost.append(clone);}
      const text=doc.createElement('div'),label=doc.createElement('strong'),hint=doc.createElement('small');label.textContent=value.name;hint.textContent='拖到歌词行 · Esc 取消';text.append(label,hint);ghost.append(text);doc.body.append(ghost);value.ghost=ghost;
      value.source.setPointerCapture?.(value.pointerId);
      value.frame=win.requestAnimationFrame(frame);
    }
    function finish(){
      const value=drag;if(!value)return null;drag=null;
      if(value.frame!=null)win.cancelAnimationFrame(value.frame);
      value.ghost?.remove();value.source.classList.remove('mover-dragging');doc.body.classList.remove('mover-prep-dragging');clearTarget(value);
      if(value.source.hasPointerCapture?.(value.pointerId))value.source.releasePointerCapture(value.pointerId);
      if(value.active)suppressClick={pointerId:value.pointerId,until:Date.now()+600};
      return value;
    }
    function clearFeedback(){
      if(!feedback)return;
      win.clearTimeout(feedback.timer);feedback.row.classList.remove('mover-drop-success','mover-drop-duplicate');
      feedback=null;
    }
    function showFeedback(line,value,added){
      clearFeedback();
      const row=app.querySelector(`[data-mover-row="${line}"]`),message=row?.querySelector('.mover-drop-message');
      if(!row||!message)return;
      row.classList.add(added?'mover-drop-success':'mover-drop-duplicate');
      message.textContent=added?`已添加 ${value.name}`:`${value.name} 已在本句中`;
      const current={row,timer:null};feedback=current;
      current.timer=win.setTimeout(()=>{if(feedback===current)clearFeedback();},2600);
    }
    function cancel(){finish();clearFeedback();}
    function pointerDown(event){
      suppressClick=null;
      if(drag||event.button!==0||event.isPrimary===false||!enabled())return;
      const source=event.target.closest?.(SOURCE);if(!validSource(source)||(event.pointerType==='touch'&&source.dataset.type!=='action'))return;
      clearFeedback();
      drag={source,type:source.dataset.type,value:source.dataset.value,name:source.dataset.name||source.textContent.trim(),pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,active:false,target:null};
    }
    function pointerMove(event){
      const value=drag;if(!value||event.pointerId!==value.pointerId)return;
      if(!validDrag(value)){cancel();return;}
      value.x=event.clientX;value.y=event.clientY;
      if(!value.active&&Math.hypot(value.x-value.startX,value.y-value.startY)<THRESHOLD)return;
      if(!value.active)start(value);
      positionGhost(value);updateTarget(value);event.preventDefault();
    }
    function pointerUp(event){
      const value=drag;if(!value||event.pointerId!==value.pointerId)return;
      const row=value.active&&validDrag(value)?rowAt(event.clientX,event.clientY):null;
      const beat = row && beatAt(value,event.clientX,event.clientY);
      finish();
      if(row){event.preventDefault();const line=Number(row.dataset.moverRow),added=onDrop(line,value.type,value.value,beat ? Number(beat.dataset.dropBeat) : null);if(added===true||added===false)showFeedback(line,value,added);}
    }
    listen(doc,'pointerdown',pointerDown,true);
    listen(doc,'pointermove',pointerMove,{capture:true,passive:false});
    listen(doc,'pointerup',pointerUp,true);
    listen(doc,'pointercancel',event=>{if(drag?.pointerId===event.pointerId)cancel();},true);
    listen(doc,'lostpointercapture',event=>{if(drag?.pointerId===event.pointerId)cancel();},true);
    listen(doc,'keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();cancel();}},true);
    listen(win,'blur',cancel);
    listen(doc,'visibilitychange',()=>{if(doc.hidden)cancel();});
    listen(doc,'dragstart',event=>{if(enabled()&&validSource(event.target.closest?.(SOURCE)))event.preventDefault();},true);
    listen(doc,'click',event=>{
      if(!suppressClick||Date.now()>suppressClick.until){suppressClick=null;return;}
      if(event.detail===0||event.pointerId!=null&&event.pointerId!==suppressClick.pointerId)return;
      suppressClick=null;event.preventDefault();event.stopImmediatePropagation();
    },true);
    return {cancel,destroy(){cancel();disposed=true;listeners.forEach(remove=>remove());suppressClick=null;}};
  }
  const api={install};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.WBMoverPrepDrag=api;
})(typeof globalThis!=='undefined'?globalThis:this);
