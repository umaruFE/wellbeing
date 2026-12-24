import { useEffect, useRef, useState } from 'react';
import { Download, FileCode2, FolderOpen, Play, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { forgetPreview, readPreview, rememberPreview } from './artifactPreviewCache';
import './collections.css';

const endpoint = '/api/imported-artifacts';
const maxMB = 100;
const partSize = 8 * 1024 * 1024;

async function uploadHtml(file, progress) {
  let uploadId = '';
  for (let offset = 0; offset < file.size; offset += partSize) {
    const body = new FormData();
    const end = Math.min(offset + partSize, file.size);
    if (file.size <= partSize) {
      body.append('file', file);
    } else {
      body.append('part', file.slice(offset, end), file.name);
      body.append('uploadId', uploadId);
      body.append('offset', String(offset));
      body.append('size', String(file.size));
    }
    const { data } = await api.request(endpoint, { method:'POST', body });
    if (end === file.size && data?.id && data.size === file.size) return data;
    if (!data?.uploadId || data.received !== end || (uploadId && uploadId !== data.uploadId)) break;
    uploadId = data.uploadId;
    progress(Math.floor(end / file.size * 100));
  }
  throw Error('文件尚未完整上传，请重新导入。');
}
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

// Create the lesson URL inside a fresh opaque data: origin, never on the workbench
// origin. Nested srcdoc pages can then share their lesson's scripts and blob media.
const previewShell = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline' data: blob:; script-src 'unsafe-inline' blob:; font-src data: blob:; frame-src blob: data:; connect-src blob: data:; form-action 'none'; base-uri 'none'">
<style>body{margin:0}iframe{display:block;border:0;width:100vw;height:100vh}</style>
<iframe title="作品内容" allow="fullscreen; autoplay"></iframe>
<script>
  window.onmessage = event => {
    if (event.source !== parent || !(event.data instanceof Blob)) return;
    window.onmessage = null;
    const file = new Blob([event.data], {type:'text/html;charset=utf-8'});
    document.querySelector('iframe').src = URL.createObjectURL(file);
  };
</script>`);

function HtmlPlayer({ record, owner, close }) {
  const { title, filename, size } = record;
  const [file, setFile] = useState(record.file);
  const [percent, setPercent] = useState(0);
  const [problem, setProblem] = useState('');
  const [run, setRun] = useState(0);
  const dialog = useRef(null);
  const download = useRef(null);
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    if (file) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const cached = await readPreview(owner, record);
      if (signal.aborted) return;
      if (cached) return setFile(cached);
      let progress = 0;
      const original = await api.request(endpoint + '?id=' + record.id + '&download=1', {
        responseType: 'blob', signal,
        onDownloadProgress: size ? bytes => {
          const next = Math.min(99, Math.floor(100 * bytes / size));
          if (next > progress && !signal.aborted) {
            progress = next;
            setPercent(next);
          }
        } : undefined,
      });
      if (signal.aborted) return;
      if (!original.size || (size && size !== original.size)) throw Error('作品下载不完整，请重试。');
      setFile(original);
      void rememberPreview(owner, record, original);
    }
    load().catch(e => { if (!signal.aborted) setProblem(e.message); });
    return () => controller.abort();
  }, [file, owner, record, run, size]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(new Blob([file], { type: 'application/octet-stream' }));
    download.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function restart() {
    setProblem('');
    setPercent(0);
    setRun(id => id + 1);
  }

  return <dialog ref={dialog} className="collection-player artifact-player" aria-label={title} onCancel={close}>
    <header><strong>{title}</strong><div className="collection-actions">
      {(file || problem) && <button data-wb-button="secondary" onClick={restart}><RotateCcw/>{problem ? '重试' : '重新预览'}</button>}
      {file && <a ref={download} download={filename || title + '.html'} data-wb-button="secondary"><Download/>下载原件</a>}
      <button data-wb-button="primary" onClick={close}><X/>返回列表</button>
    </div></header>
    {!file && <div className="artifact-loading" role={problem ? 'alert' : 'status'}>
      {problem || <><span>{percent ? `正在加载作品 ${percent}%` : '正在打开作品…'}</span>
        <progress max="100" value={percent || undefined} aria-label="作品加载进度"/></>}
    </div>}
    {file && <iframe key={run} src={previewShell} title={title} sandbox="allow-scripts allow-same-origin"
      allow="fullscreen; autoplay" referrerPolicy="no-referrer" onLoad={({ currentTarget }) => {
        if (currentTarget.dataset.sent) return;
        currentTarget.dataset.sent = 'true';
        currentTarget.contentWindow.postMessage(file, '*');
      }}/>}
  </dialog>;
}

export function ImportedArtifacts() {
  const { user } = useAuth();
  return <ArtifactLibrary key={user?.id} owner={user?.id}/>;
}

function ArtifactLibrary({ owner }) {
  const picker = useRef(null);
  const [entries, setEntries] = useState([]);
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('loading');
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let active = true;
    api.request(endpoint).then(({ data }) => {
      if (active) setEntries(data.filter(item => item.type === 'html'));
    }).catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setBusy(''); });
    const back = () => setPlayer(null);
    window.addEventListener('wellbeing:nav-same-route', back);
    return () => { active = false; window.removeEventListener('wellbeing:nav-same-route', back); };
  }, []);

  async function run(action, task) {
    if (busy) return;
    setBusy(action);
    setError('');
    try { await task(); } catch (e) { setError(e.message); } finally { setBusy(''); }
  }

  function upload(file) {
    if (!file) return;
    run('import', async () => {
      if (!/\.html?$/i.test(file.name)) throw Error('请选择 .html 或 .htm 文件。');
      if (!file.size || file.size > maxMB * 1024 * 1024) throw Error(`请选择 ${maxMB} MB 以内的非空 HTML 文件。`);
      setProgress(0);
      const data = await uploadHtml(file, setProgress);
      setEntries(prev => [data, ...prev]);
      setPlayer({ ...data, file });
      void rememberPreview(owner, data, file);
    });
  }

  function remove(item) {
    if (!window.confirm('删除「' + item.title + '」？')) return;
    run('delete', async () => {
      await api.request(endpoint + '?id=' + item.id, { method: 'DELETE' });
      void forgetPreview(owner, item);
      setEntries(prev => prev.filter(row => row.id !== item.id));
    });
  }

  return <section className="wb-standard-page artifact-library"
    onDragOver={e => e.preventDefault()}
    onDrop={e => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}>
    <header className="wb-library-header">
      <h1>导入 AI 作品</h1>
      <input hidden ref={picker} type="file" accept=".html,.htm" aria-label="选择 HTML 文件"
        onChange={e => { upload(e.target.files[0]); e.target.value = ''; }}/>
      <button data-wb-button="primary" disabled={!!busy} onClick={() => picker.current.click()}>
        <Upload/>{busy === 'import' ? (progress ? `导入中 ${progress}%` : '导入中…') : '导入作品'}
      </button>
    </header>
    {error && <p role="alert" className="wb-notice warning">{error}</p>}
    <section className="wb-surface-panel artifact-panel" aria-label="已导入作品" aria-busy={!!busy}>
      <header><h2>已导入作品 <span>{entries.length}</span></h2>
        <small>单文件 HTML（.html / .htm）· 最大 {maxMB} MB</small>
      </header>
      {busy === 'loading' ? <p role="status">正在加载作品…</p> :
        !entries.length && !error && <div className="collection-empty">
          <FolderOpen size={38}/><strong>还没有导入作品</strong>
          <p>点击右上角「导入作品」或拖入 HTML 文件，导入后自动预览。</p>
        </div>}
      <ul>
        {entries.map(item => <li key={item.id}>
          <span className="artifact-icon"><FileCode2 size={22}/></span>
          <div className="collection-title"><strong>{item.title}</strong>
            <small>{item.size ? formatSize(item.size) + ' · ' : ''}{dateFormat.format(new Date(item.updated_at))} 导入</small>
          </div>
          <button data-wb-button="secondary" disabled={!!busy} onClick={() => setPlayer(item)}>
            <Play/>预览
          </button>
          <button data-wb-button="quiet" disabled={!!busy} aria-label={'删除「' + item.title + '」'} title="删除" onClick={() => remove(item)}>
            <Trash2/>
          </button>
        </li>)}
      </ul>
    </section>
    {player && <HtmlPlayer key={player.id} record={player} owner={owner} close={() => setPlayer(null)}/>}
  </section>;
}

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
}
