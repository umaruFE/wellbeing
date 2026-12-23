import { useEffect, useRef, useState } from 'react';
import { Download, FileUp, FolderOpen, X } from 'lucide-react';
import api from '../../services/api';
import './collections.css';

const endpoint='/api/imported-artifacts';
const formats=['html','md','txt','json','svg','pdf','png','jpeg','webp','gif'];
const binary=['pdf','png','jpeg','webp','gif'];
const extensions={htm:'html',jpg:'jpeg',markdown:'md'};
const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'">`;

function ArtifactPreview({record,close}){
  const {title,content:{value,type}}=record;
  const file=binary.includes(type);
  const download=useRef(null);
  const media=useRef(null);
  useEffect(()=>{
    const blob=file?new Blob([Uint8Array.from(atob(value),c=>c.charCodeAt(0))],{type:type==='pdf'?'application/pdf':'image/'+type}):new Blob([value],{type:'text/plain;charset=utf-8'});
    const objectUrl=URL.createObjectURL(blob);
    download.current.href=objectUrl;
    if(media.current)media.current.src=objectUrl;
    return ()=>URL.revokeObjectURL(objectUrl);
  },[value,type,file]);
  return <div className="collection-player" role="dialog" aria-modal="true">
    <header><strong>{title}</strong><div className="collection-actions">
      <a ref={download} download={title+'.'+type} data-wb-button="secondary"><Download size={16}/> 下载原件</a>
      <button data-wb-button="secondary" onClick={close}><X size={16}/>关闭</button></div></header>
    {type==='html'?<iframe sandbox="allow-scripts" referrerPolicy="no-referrer" title={title} srcDoc={policy+value}/>:
      type==='svg'?<img alt={title} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(value)}/>:
      type==='pdf'?<iframe ref={media} title={title}/>:file?<img ref={media} alt={title}/>:<pre>{value}</pre>}
  </div>;
}

export function ImportedArtifacts(){
  const [entries,setEntries]=useState([]);
  const [title,setTitle]=useState('');
  const [content,setContent]=useState('');
  const [type,setType]=useState('html');
  const [preview,setPreview]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    api.request(endpoint).then(({data})=>{if(active)setEntries(data);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[]);
  async function run(task){
    setBusy(true);setError('');
    try{await task();}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function save(item){
    if(item.type==='json')JSON.parse(item.value);
    const {data}=await api.request(endpoint,{method:'POST',body:JSON.stringify(item)});
    setEntries(prev=>[data,...prev]);
    setPreview({title:data.title,content:item});
  }
  function paste(){
    const code=content.trim().match(/^```(html|svg|json|md|markdown|txt)?\s*\n([\s\S]*?)\n```$/i);
    const language=code?.[1]?.toLowerCase();
    return run(async()=>{
      await save({title:title.trim(),value:code?code[2]:content,type:extensions[language]||language||type});
      setContent('');setTitle('');
    });
  }
  function upload(file){
    if(!file)return;
    return run(async()=>{
      if(!file.size||file.size>10*1024*1024)throw Error('请选择 10 MB 以内的非空文件。');
      const ext=file.name.split('.').pop().toLowerCase();
      const type=extensions[ext]||ext;
      if(!formats.includes(type))throw Error('暂不支持这种文件格式。');
      const value=binary.includes(type)?await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(Error('无法读取这个文件。'));
        reader.readAsDataURL(file);
      }):await file.text();
      await save({title:(file.name.replace(/\.[^.]*$/,'')||'未命名').slice(0,120),type,value});
    });
  }
  function remove(item){
    if(!window.confirm('从资料库删除「'+item.title+'」？'))return;
    run(async()=>{
      await api.request(endpoint+'?id='+item.id,{method:'DELETE'});
      setEntries(prev=>prev.filter(row=>row.id!==item.id));
    });
  }
  return <main className="works-page collection-page">
    <header className="wb-library-header"><h1><FileUp size={24}/> 导入 AI 作品</h1></header>
    <p>保存 ChatGPT、Gemini 等工具生成的内容，随时打开演示或下载原件。HTML 请使用自带脚本和素材的单文件，预览时不加载外部资源。</p>
    {error&&<p className="wb-notice warning" role="alert">{error}</p>}
    <div className="collection-columns">
      <section>
        <label className="collection-upload" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)upload(e.dataTransfer.files[0]);}}>
          <FileUp size={28}/><strong>选择文件或拖到这里</strong>
          <small>HTML、SVG、Markdown、TXT、JSON、PDF、PNG、JPG、WebP、GIF · 最大 10 MB</small>
          <input type="file" disabled={busy} accept=".html,.htm,.md,.markdown,.txt,.json,.svg,.pdf,.png,.jpg,.jpeg,.webp,.gif"
            onChange={e=>{upload(e.target.files[0]);e.target.value='';}}/>
        </label>
        <h2>粘贴内容</h2>
        <div className="collection-actions">
          <input aria-label="作品名称" placeholder="作品名称" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/>
          <select aria-label="内容格式" value={type} onChange={e=>setType(e.target.value)}>
            {formats.filter(f=>!binary.includes(f)).map(f=><option key={f} value={f}>{f.toUpperCase()}</option>)}
          </select>
        </div>
        <textarea aria-label="作品内容" placeholder="粘贴生成的代码或文本…" value={content} onChange={e=>setContent(e.target.value)}/>
        <p>互动 HTML 请使用单文件版本，预览时无法加载外部资源。</p>
        <button data-wb-button="primary" onClick={paste} disabled={busy||!content.trim()||!title.trim()}>{busy?'处理中…':'保存并预览'}</button>
      </section>
      <section><h2>已导入 · {entries.length}</h2>
        {!entries.length&&<div className="collection-empty"><FolderOpen size={34}/><p>导入的作品会保存在这里</p></div>}
        {entries.map(item=><div key={item.id} className="collection-row">
          <div className="collection-title"><small>{item.type.toUpperCase()}</small><strong>{item.title}</strong></div>
          <button data-wb-button="secondary" disabled={busy} onClick={()=>run(async()=>setPreview((await api.request(endpoint+'?id='+item.id)).data))}>预览</button>
          <button disabled={busy} onClick={()=>remove(item)}>删除</button>
        </div>)}
      </section>
    </div>
    {preview&&<ArtifactPreview record={preview} close={()=>setPreview(null)}/>}
  </main>;
}
