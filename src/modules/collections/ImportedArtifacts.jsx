import { useEffect, useRef, useState } from 'react';
import { Download, FileCode2, FolderOpen, Play, RotateCcw, Upload, X } from 'lucide-react';
import api from '../../services/api';
import './collections.css';

const endpoint = '/api/imported-artifacts';
const maxSize = 10 * 1024 * 1024;
const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline' blob:; font-src data:; form-action 'none'; base-uri 'none'">`;

function HtmlPlayer({ record, close }) {
  const { title, content: { value } } = record;
  const [run, setRun] = useState(0);
  const download = useRef(null);
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([value], { type: 'text/html;charset=utf-8' }));
    download.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [value]);
  // Keep standards mode, with the policy ahead of all imported content.
  const document = '<!doctype html>' + policy + value.replace(/^\s*<!doctype\s+html\s*>/i, '');
  return <div className="collection-player" role="dialog" aria-modal="true" aria-label={title}>
    <header><strong>{title}</strong><div className="collection-actions">
      <button data-wb-button="secondary" onClick={() => setRun(id => id + 1)}><RotateCcw size={16}/>重新运行</button>
      <a ref={download} download={title + '.html'} data-wb-button="secondary"><Download size={16}/>下载原件</a>
      <button data-wb-button="primary" onClick={close}><X size={16}/>返回列表</button>
    </div></header>
    <iframe key={run} sandbox="allow-scripts" referrerPolicy="no-referrer" title={title} srcDoc={document}/>
  </div>;
}

export function ImportedArtifacts() {
  const [entries,setEntries] = useState([]);
  const [title,setTitle] = useState('');
  const [code,setCode] = useState('');
  const [player,setPlayer] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api.request(endpoint).then(({data}) => {
      if (active) setEntries(data.filter(item => item.type === 'html'));
    }).catch(e => { if (active) setError(e.message); });
    const back = () => setPlayer(null);
    window.addEventListener('wellbeing:nav-same-route', back);
    return () => { active = false; window.removeEventListener('wellbeing:nav-same-route', back); };
  }, []);
  async function run(task) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  async function save(title, value) {
    if (new Blob([value]).size > maxSize) throw Error('HTML 文件不能超过 10 MB。');
    const {data} = await api.request(endpoint, {method:'POST', body:JSON.stringify({title, type:'html', value})});
    setEntries(prev => [data,...prev]);
    setPlayer({title:data.title,content:{value}});
  }
  function paste() {
    const block = code.trim().match(/^```(?:html?)?\s*\n([\s\S]*?)\n```$/i);
    return run(async () => {
      const value = block?.[1] || code;
      const pageTitle = value.match(/<title(?:\s[^>]*)?>([^<]+)<\/title>/i)?.[1].trim();
      await save((title.trim() || pageTitle || '未命名作品').slice(0,120), value);
      setTitle(''); setCode('');
    });
  }
  function upload(file) {
    if (!file) return;
    return run(async () => {
      if (!/\.html?$/i.test(file.name)) throw Error('仅支持 .html 或 .htm 文件。');
      if (!file.size || file.size > maxSize) throw Error('请选择 10 MB 以内的非空 HTML 文件。');
      await save((file.name.replace(/\.html?$/i,'').trim() || '未命名作品').slice(0,120),await file.text());
    });
  }
  function remove(item) {
    if (!window.confirm('删除「'+item.title+'」？')) return;
    run(async () => {
      await api.request(endpoint+'?id='+item.id,{method:'DELETE'});
      setEntries(prev => prev.filter(row => row.id !== item.id));
    });
  }
  return <main className="works-page collection-page">
    <header className="wb-library-header"><h1><FileCode2 size={24}/>导入 AI 作品</h1></header>
    <p>导入 ChatGPT、Gemini 等生成的单文件 HTML，直接在这里运行。请将脚本、样式和素材放进同一文件，运行时不会加载外部资源。</p>
    {error && <p role="alert" className="wb-notice warning">{error}</p>}
    <div className="collection-columns">
      <section>
        <label className="collection-upload" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();upload(e.dataTransfer.files[0]);}}>
          <Upload size={26}/><strong>选择或拖入 HTML 文件</strong>
          <small>.html / .htm · 最大 10 MB · 导入后自动运行</small>
          <input type="file" disabled={busy} accept=".html,.htm" onChange={e=>{upload(e.target.files[0]);e.target.value='';}}/>
        </label>
        <h2>粘贴 HTML 代码</h2>
        <input className="collection-name" aria-label="作品名称" placeholder="作品名称（选填，默认使用网页标题）" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/>
        <textarea aria-label="HTML 代码" placeholder="在这里粘贴完整的 HTML 代码…" value={code} onChange={e=>setCode(e.target.value)}/>
        <button data-wb-button="primary" onClick={paste} disabled={busy||!code.trim()}><Play size={16}/>{busy?'处理中…':'保存并运行'}</button>
      </section>
      <section><h2>已导入 · {entries.length}</h2>
        {!entries.length && <div className="collection-empty"><FolderOpen size={34}/><p>导入后可以随时再次运行作品。</p></div>}
        {entries.map(item=><div key={item.id} className="collection-row">
          <div className="collection-title"><strong>{item.title}</strong></div>
          <button data-wb-button="secondary" disabled={busy} onClick={()=>run(async()=>setPlayer((await api.request(endpoint+'?id='+item.id)).data))}><Play size={15}/>运行</button>
          <button disabled={busy} onClick={()=>remove(item)}>删除</button>
        </div>)}
      </section>
    </div>
    {player && <HtmlPlayer record={player} close={()=>setPlayer(null)}/>}
  </main>;
}
