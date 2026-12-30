import { useEffect, useState } from 'react';
import { Modal, message } from 'antd';
import { Check, PackagePlus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ActivityCover from '../../components/ActivityCover';
import { packEndpoint, savePack } from './packApi';
import api from '../../services/api';
import './collections.css';

const fallback = {
  'song-writing':'song-feelings', 'music-star-quest':'music-sunny-move', 'interactive-yoga':'yoga-forest',
  'picture-books':'picture-book', doodle:'doodle-animals', 'move-match':'move-default',
};

// Speaking posters are composed of a scene and an illustrated game prop.
// Only add the prop over the original bundled scenes, never over custom art.
function speakingProp(src) {
  const game = src?.match(/\/(?:library-covers|scenes-v7)\/(tempo|energy|volume|words|role|flip|silly)(?:-v2)?\.(?:jpg|png)$/)?.[1];
  if (!game || !window.SpeakArt) return null;
  const svg = window.SpeakArt(game).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  return <img className="pack-speaking-prop" alt="" src={'data:image/svg+xml,'+encodeURIComponent(svg)} />;
}

export function PackCover({item}) {
  const {moduleId, id, title} = item;
  const defaultImage = moduleId === 'spin-speak'
    ? '/workbench-v6/spin-speak-v1/assets/library-covers/tempo-v2.jpg'
    : '/activity-covers/' + fallback[moduleId] + '.webp';
  // Drafts can contain an old stock illustration. Prefer the original artwork
  // when available, without starting generation just by opening a pack.
  const stock = id && moduleId !== 'spin-speak' && item.coverUrl?.startsWith('/activity-covers/');
  return <ActivityCover module={moduleId} workId={id} title={title} interactive={false} create={false}
    className="pack-cover" imageUrl={stock ? undefined : item.coverUrl} renderOverlay={moduleId==='spin-speak' ? speakingProp : undefined}>
    <img src={stock ? item.coverUrl : defaultImage} alt="" loading="lazy" />
  </ActivityCover>;
}

function PackChooser({moduleId, workId, title, studio, close}) {
  const {t} = useTranslation();
  const [packs,setPacks] = useState(null);
  const [id,setId] = useState(String(workId));
  const [target,setTarget] = useState('');
  const [name,setName] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [attempt,retry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    const query = studio ? '?' + new URLSearchParams({studio:moduleId,workId}) : '';
    api.request(packEndpoint+query,{signal:controller.signal}).then(({data})=>{
      if (controller.signal.aborted) return;
      const rows = studio ? data.packs : data;
      if (!Array.isArray(rows) || (studio && !data.workId)) throw Error(t('packPicker.loadFailed'));
      if (studio) setId(String(data.workId));
      setPacks(rows);
      if (!rows.length) setTarget('new');
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[moduleId,workId,studio,attempt,t]);

  const creating = target === 'new';
  const selected = packs?.find(p=>p.id===target);
  const disabled = busy || !packs || (creating ? !name.trim() : !selected);
  async function submit(){
    if (disabled) return;
    setBusy(true);
    setError('');
    try {
      const items = [{moduleId,id}];
      const {data} = await savePack(creating ? {action:'save',title:name.trim(),items}
        : {action:'append',id:target,items});
      message.success(t('packPicker.added',{title:data.title}));
      close();
    } catch(e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return <Modal open centered title={t('packPicker.add')} onCancel={close} onOk={submit}
    cancelText={t('common.cancel')} okText={t(creating?'packPicker.createAndAdd':'packPicker.confirm')}
    confirmLoading={busy} okButtonProps={{disabled}} cancelButtonProps={{disabled:busy}}
    closable={!busy} maskClosable={!busy} keyboard={!busy} className="pack-picker">
    <div className="pack-current"><PackCover item={{moduleId,id:studio && !packs?undefined:id,title}}/><strong>{title}</strong></div>
    {error && <p role="alert">{error} {!packs && <button data-wb-button="secondary" onClick={()=>{setError('');retry(n=>n+1);}}>{t('common.retry')}</button>}</p>}
    {!packs && !error && <p role="status">{t('packPicker.loading')}</p>}
    {packs && <>
      {packs.length>0 && <div className="pack-targets" role="group" aria-label={t('packPicker.select')}>
        {packs.map(pack=>{
          const included=pack.items.some(item=>item.moduleId===moduleId && String(item.id)===id);
          const full=pack.items.length>=100;
          return <button key={pack.id} type="button" disabled={busy||included||full} aria-pressed={target===pack.id}
            onClick={()=>{setTarget(pack.id);setError('');}}>
            <span><strong>{pack.title}</strong><small>{t(pack.shareId?'packPicker.published':'packPicker.draft',{count:pack.items.length})}</small></span>
            {included||full ? <small>{t(included?'packPicker.included':'packPicker.full')}</small> : target===pack.id && <Check size={18}/>}
          </button>;
        })}
      </div>}
      {selected?.shareId && <p className="pack-hint">{t('packPicker.draftOnly')}</p>}
      {creating ? <label className="pack-new">{t('packPicker.new')}
        <input type="text" autoFocus maxLength={120} value={name} disabled={busy}
          placeholder={t('packPicker.name')} onChange={e=>setName(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}/>
      </label> : <button type="button" data-wb-button="quiet" disabled={busy} onClick={()=>{setTarget('new');setError('');}}>
        <Plus size={16}/>{t('packPicker.new')}
      </button>}
    </>}
  </Modal>;
}

export function AddToPackButton(props){
  const {t} = useTranslation();
  const [open,setOpen] = useState(false);
  return <>
    <button type="button" data-wb-button="secondary" data-wb-size="sm" data-pack-add=""
      aria-haspopup="dialog" onClick={event=>{event.stopPropagation();setOpen(true);}}>
      <PackagePlus size={16} aria-hidden="true"/>{t('packPicker.add')}
    </button>
    {open && <PackChooser {...props} close={()=>setOpen(false)} />}
  </>;
}
