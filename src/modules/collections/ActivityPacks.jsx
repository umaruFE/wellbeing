import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, Copy, Package, Play, Plus, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { PackCover } from './PackActivity';
import { packEndpoint as endpoint, savePack as send } from './packApi';
import { gameModules, getLibraryWorks, getCreativeWorks } from '../creative-workshop/workshopStorage';
import { INTEGRATED_MODULES } from '../integrated-workbench/bridge.mjs';
import { PictureBookPresentation } from '../picture-book/PictureBookPresentation';
import '../picture-book/PictureBookStudioPage.css';
import './collections.css';

const modules = {
  'picture-books':{title:'艺术表达',path:'/picture-books'},
  'song-writing':INTEGRATED_MODULES.song, 'music-star-quest':INTEGRATED_MODULES.music,
  'interactive-yoga':INTEGRATED_MODULES.yoga, 'spin-speak':INTEGRATED_MODULES.speak,
  doodle:INTEGRATED_MODULES.doodle, 'move-match':INTEGRATED_MODULES['move-match'],
};
const key = item => item.moduleId+':'+item.id;

function PackedLesson({lesson,close}) {
  const player=useRef(null);
  useEffect(()=>{
    const frame=player.current;
    if(!frame)return;
    frame.wbPackedCase=lesson.payload;
    frame.src='/workbench-v6/'+modules[lesson.moduleId].entry+'?embedded=1&scope=pack-'+lesson.payload.id;
    let observer;
    const launch=()=>{
      const doc=frame.contentDocument;
      const play=()=>{
        const start=doc?.querySelector('.wb-case-actions [data-action="example"], .wb-case-actions [data-action="entry-preview"], .wb-case-actions [data-action="case-preview"]');
        if(start){observer.disconnect();start.click();}
      };
      observer=new MutationObserver(play);
      observer.observe(doc.body,{subtree:true,childList:true});
      play();
    };
    frame.addEventListener('load',launch);
    return ()=>{observer?.disconnect();frame.removeEventListener('load',launch);};
  },[lesson]);
  if(lesson.moduleId==='picture-books')return <PictureBookPresentation {...lesson.payload} title={lesson.title} onExit={close}/>;
  return <div className="collection-player" role="dialog" aria-modal="true">
    <header><strong>{lesson.title}</strong><button data-wb-button="secondary" onClick={close}>返回活动包 <X size={16}/></button></header>
    <iframe ref={player} title={lesson.title} allow="microphone; camera; fullscreen"/>
  </div>;
}

function PublishedPack({share}) {
  const [edition,setEdition]=useState(null);
  const [playing,setPlaying]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    api.request(endpoint+'?share='+encodeURIComponent(share)).then(({data})=>{if(active)setEdition(data);})
      .catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[share]);
  return <main className="works-page collection-page">
    <Link to="/workshop/activity-packs">← 我的活动包</Link>
    <h1>{edition?.title || error || '正在打开活动包…'}</h1>
    {edition?.lessons.map((lesson,i)=><article className="collection-row" key={i}>
      <span className="collection-number">{i+1}</span>
      <PackCover item={lesson}/>
      <div className="collection-title"><small>{modules[lesson.moduleId].title}</small><strong>{lesson.title}</strong></div>
      <button data-wb-button="primary" onClick={()=>setPlaying(lesson)}><Play size={16}/> 开始活动</button>
    </article>)}
    {playing && <PackedLesson lesson={playing} close={()=>setPlaying(null)}/>}
  </main>;
}

function PackEditor({pack,close,saved}){
  const {user}=useAuth();
  const [title,setTitle]=useState(pack.title||'');
  const [selected,setSelected]=useState(pack.items||[]);
  const [works,setWorks]=useState([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [moduleId,setModule]=useState('');
  const [search,setSearch]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const sources=user.role==='viewer'?gameModules:[...gameModules,'picture-books','song-writing'];
    Promise.allSettled([getCreativeWorks(),...sources.map(getLibraryWorks)]).then(results=>{
      if(!active)return;
      const found=results.flatMap(result=>result.status==='fulfilled'?result.value:[]).filter(item=>Object.hasOwn(modules,item.moduleId))
        .map(item=>({moduleId:item.moduleId,id:String(item.activityId??item.id),title:item.title||'未命名活动',canTeach:item.canTeach}));
      setWorks(found);
      if(results.some(result=>result.status==='rejected'))setError('部分活动未能加载，稍后可重新打开活动包。');
      setLoading(false);
    });
    return ()=>{active=false;};
  },[user.role]);
  useEffect(()=>{
    const back = () => {
      if (busy) return;
      const changed = title !== (pack.title || '') || selected.map(key).join() !== (pack.items || []).map(key).join();
      if (!changed || window.confirm('当前活动包有未保存的修改，确定返回列表吗？')) close();
    };
    window.addEventListener('wellbeing:nav-same-route',back);
    return ()=>window.removeEventListener('wellbeing:nav-same-route',back);
  },[busy,close,pack,selected,title]);
  const items=selected.map(item=>works.find(row=>key(row)===key(item))||item);
  const unfinished=items.filter(item=>!item.canTeach);
  const move=(i,delta)=>{
    const next=items.slice();
    next.splice(i+delta,0,...next.splice(i,1));
    setSelected(next);
  };
  async function submit(action){
    setBusy(true);setError('');
    try{
      const {data}=await send({id:pack.id,action,title,items:items.map(({moduleId,id})=>({moduleId,id}))});
      saved(data,action);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const visible=works.filter(item=>(!moduleId||item.moduleId===moduleId)&&item.title.toLowerCase().includes(search.trim().toLowerCase()));
  const disabled=busy||loading||!title.trim()||!items.length;
  return <>
    <header className="wb-library-header"><h1>{pack.id?'编辑活动包':'新建活动包'}</h1>
      <div className="collection-actions">
        <button data-wb-button="secondary" disabled={busy} onClick={close}>取消</button>
        <button data-wb-button="secondary" disabled={disabled} onClick={()=>submit('save')}>保存草稿</button>
        <button data-wb-button="primary" disabled={disabled||!!unfinished.length} onClick={()=>submit('publish')}>{busy?'保存中…':'发布活动包'}</button>
      </div>
    </header>
    {error&&<p className="wb-notice warning" role="alert">{error}</p>}
    <div className="collection-columns">
      <section>
        <h2>从我制作的活动中选择</h2>
        <div className="collection-actions">
          <select aria-label="活动类型" value={moduleId} onChange={e=>setModule(e.target.value)}>
            <option value="">全部类型</option>
            {Object.entries(modules).map(([id,m])=><option key={id} value={id}>{m.title}</option>)}
          </select>
          <input type="search" aria-label="搜索活动" placeholder="搜索活动名称" value={search} onChange={e=>setSearch(e.target.value)}/>
        </div>
        {loading?'正在读取活动…':!visible.length?<p>暂无匹配的活动</p>:visible.map(item=>{
          const checked=items.some(row=>key(row)===key(item));
          return <button className="collection-row" key={key(item)} aria-pressed={checked}
            onClick={()=>setSelected(checked?items.filter(row=>key(row)!==key(item)):[...items,item])}>
            <span className="collection-number">{checked?<Check size={18}/>:<Plus size={18}/>}</span>
            <PackCover item={item}/>
            <span className="collection-title"><strong>{item.title}</strong><small>{modules[item.moduleId].title} · {item.canTeach?'可授课':'草稿'}</small></span>
          </button>;
        })}
      </section>
      <section>
        <h2>活动顺序 · {items.length}</h2>
        <input className="collection-name" placeholder="给活动包起个名字" aria-label="活动包名称" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/>
        {!items.length&&<p>选择一个或多个英语+融合活动，再调整授课顺序。</p>}
        {items.map((item,i)=><div key={key(item)} className="collection-row">
          <span className="collection-number">{i+1}</span>
          <PackCover item={item}/>
          <div className="collection-title"><strong>{item.title}</strong><small>{modules[item.moduleId].title}
            {!loading&&!item.canTeach&&<Link to={modules[item.moduleId].path+'?work='+encodeURIComponent(item.id)} target="_blank"> · 去完成授课版 ↗</Link>}</small></div>
          <div className="pack-order-controls">
          <button aria-label="上移" disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={16}/></button>
          <button aria-label="下移" disabled={i===items.length-1} onClick={()=>move(i,1)}><ArrowDown size={16}/></button>
          <button aria-label="移除" onClick={()=>setSelected(items.filter((_,n)=>i!==n))}><X size={16}/></button>
          </div>
        </div>)}
        <p>{unfinished.length&&!loading?'含未完成的活动，可以先保存草稿。':'发布后，拿到链接的已登录用户可以按顺序开展活动。'}{pack.shareId?'保存草稿会保留当前发布版，重新发布将替换链接。':''}</p>
      </section>
    </div>
  </>;
}

export function ActivityPacks(){
  const [params]=useSearchParams();
  const share=params.get('share');
  const [packs,setPacks]=useState(null);
  const [editing,setEditing]=useState(null);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    if(share)return;
    let active=true;
    api.request(endpoint).then(({data})=>{if(active)setPacks(data);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[share]);
  if(share)return <PublishedPack key={share} share={share}/>;
  function saved(data,action){
    setPacks(current=>[data,...(current||[]).filter(p=>p.id!==data.id)]);
    setEditing(null);setNotice(action==='publish'?'活动包已发布，链接可复制。':'草稿已保存。');
  }
  async function operate(pack,action){
    setError('');setNotice('');
    try{
      if(action==='copy'){
        const url=location.origin+'/workshop/activity-packs?share='+pack.shareId;
        try { await navigator.clipboard.writeText(url);setNotice('活动包链接已复制。'); }
        catch { setNotice(url); }
        return;
      }
      if(!window.confirm(action==='withdraw'?'撤回后，已分享的链接会失效。确定撤回？':'删除活动包及其发布版？原活动会保留。'))return;
      if(action==='withdraw')await send({action,id:pack.id});
      else await api.request(endpoint+'?id='+pack.id,{method:'DELETE'});
      setPacks(packs.flatMap(p=>p.id!==pack.id?[p]:action==='withdraw'?[{...p,shareId:null}]:[]));
    }catch(e){setError(e.message);}
  }
  const edit=pack=>{setEditing(pack);setError('');setNotice('');};
  return <main className="works-page collection-page">
    {editing?<PackEditor pack={editing} close={()=>setEditing(null)} saved={saved}/>:<>
      <header className="wb-library-header"><h1><Package size={24}/> 活动包</h1>
        <button data-wb-button="primary" onClick={()=>edit({})}><Plus size={16}/> 新建活动包</button>
      </header>
      {notice&&<p role="status">{notice}</p>}{error&&<p className="wb-notice warning" role="alert">{error}</p>}
      {!packs&&!error&&<p>正在读取活动包…</p>}
      {packs?.length===0&&<div className="collection-empty"><Package size={42}/><h2>把几项活动排成一节课</h2><p>从“我制作的”中选择活动，排好顺序后发布并分享。</p></div>}
      {packs?.map(pack=><article className="collection-row pack-summary" key={pack.id}>
        <div className="pack-summary-header">
        <div className="collection-title"><small>{pack.shareId?'已发布':'草稿'} · {pack.items.length} 个活动</small><strong>{pack.title}</strong></div>
        <div className="collection-actions">
          {pack.shareId&&<><Link data-wb-button="primary" to={'?share='+pack.shareId}>打开发布版</Link>
            <button data-wb-button="secondary" onClick={()=>operate(pack,'copy')}><Copy size={15}/>复制链接</button>
            <button onClick={()=>operate(pack,'withdraw')}>撤回</button></>}
          <button data-wb-button="secondary" onClick={()=>edit(pack)}>编辑</button>
          <button onClick={()=>operate(pack,'delete')}>删除</button>
        </div>
        </div>
        <ol className="pack-sequence" aria-label="活动顺序">
          {pack.items.map((item,i)=><li key={key(item)} title={item.title}>
            <PackCover item={item}/><span className="pack-step">{i+1}</span>
            <strong>{item.title}</strong>
          </li>)}
        </ol>
      </article>)}
    </>}
  </main>;
}
