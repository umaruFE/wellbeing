import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { collection, json, fail, uuid } from '@/lib/teacher-collections';
import { publishedCase } from '@/lib/workbench-cases';
import { bookTextPosition } from '@/lib/picture-book-lettering';
import { libraryIllustration } from '@/lib/activity-cover-source';

const moduleIds = new Map([
  ['song-writing','song'],['music-star-quest','music'],['interactive-yoga','yoga'],
  ['spin-speak','spin-speak'],['move-match','move-match'],['doodle','doodle'],['picture-books','picture-books'],
]);

function imageUrl(value: unknown) {
  return typeof value === 'string' && /^(https?:\/\/|\/(?!\/))/.test(value) ? value : null;
}

// Only packs need a thumbnail even for unfinished work. Never save a
// placeholder back to the activity or use it as a library cover.
function packThumbnail(key: string, payload: any) {
  switch (key) {
    case 'picture-books':
      return imageUrl(payload?.pages?.find((page:any)=>page?.image)?.image) || '/activity-covers/picture-book.webp';
    case 'yoga':
      return imageUrl(payload?.state?.draft?.pages?.[0]?.backgroundUrl) || '/activity-covers/yoga-forest.webp';
    case 'move-match':
      return imageUrl(payload?.items?.find((item:any)=>item?.imageUrl)?.imageUrl) || '/activity-covers/move-default.webp';
    case 'doodle':
      return imageUrl(payload?.words?.find((item:any)=>item?.imageUrl)?.imageUrl) || '/activity-covers/doodle-animals.webp';
    case 'song': return '/activity-covers/song-feelings.webp';
    case 'music': return '/activity-covers/music-sunny-move.webp';
    default: return null;
  }
}

// The older editors render local identifiers. Resolve them in the current
// account before comparing with the database IDs stored in packs.
async function studioWorkId(client: PoolClient, userId: string, moduleId: string, localId: string) {
  if (moduleId === 'song-writing') {
    const result = await client.query(`SELECT id FROM song_writing_works WHERE user_id=$1
      AND COALESCE(NULLIF(work_data#>>'{workbench,id}',''),'server-song-'||id::text)=$2`, [userId,localId]);
    return result.rowCount === 1 ? String(result.rows[0].id) : null;
  }
  if (moduleId === 'music-star-quest' || moduleId === 'interactive-yoga') {
    const result = await client.query(`SELECT id FROM creative_works WHERE user_id=$1 AND module_id=$2
      AND (parameters->>'workbenchMusicCandidate') IS DISTINCT FROM 'true'
      AND CASE WHEN module_id='music-star-quest'
        THEN COALESCE(NULLIF(parameters#>>'{workbench,activityId}',''),'server-music-'||id::text)
        ELSE COALESCE(NULLIF(parameters#>>'{workbenchYoga,id}',''),'creative-yoga-'||id::text)
      END=$3`, [userId,moduleId,localId]);
    return result.rowCount === 1 ? String(result.rows[0].id) : null;
  }
  return localId;
}

async function readSource(client:PoolClient,userId:string, moduleId:string,id:string) {
  const key=moduleIds.get(moduleId);
  if(!key)return null;
  if(key==='picture-books'){
    const {rows}=await client.query(`SELECT title,cover_url,book_data FROM picture_books WHERE user_id=$1 AND id::text=$2
      AND NOT (COALESCE(book_data,'{}'::jsonb) ? '_caseSourceId')`,[userId,id]);
    if(!rows.length)return null;
    const {title,book_data:book}=rows[0];
    const pages=(Array.isArray(book?.pages)?book.pages:[]).flatMap((page:any)=>{
      const image=page?.imageUrl||page?.img||'';
      const text=String(page?.text||page?.subtitle||page?.englishText||'').trim();
      const lettering=typeof page?.imageText==='string' && page.imageText.trim()?{imageText:page.imageText}:{};
      const textPosition=bookTextPosition(page);
      const placement=textPosition?{textPosition}:{};
      return image||text?[{image,text,...lettering,...placement}]:[];
    });
    return {title,coverUrl:imageUrl(rows[0].cover_url),
      payload:pages.length?{pages,music:book?.backgroundMusic?.url?{url:book.backgroundMusic.url}:null}:null};
  }
  let row;
  if (key==='song'){
    row=(await client.query("SELECT title,cover_url,work_data->'workbench' AS work FROM song_writing_works WHERE user_id=$1 AND id::text=$2",[userId,id])).rows[0];
  } else if(key==='music'||key==='yoga'){
    row=(await client.query(`SELECT title,parameters->$4::text AS work FROM creative_works WHERE user_id=$1 AND id::text=$2
      AND module_id=$3 AND (parameters->>'workbenchMusicCandidate') IS DISTINCT FROM 'true'`,
      [userId,id,moduleId,key==='music'?'workbench':'workbenchYoga'])).rows[0];
  } else {
    row=(await client.query(`SELECT entry AS work FROM workbench_activities a JOIN users u ON u.id=a.user_id
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN a.module_id='spin-speak' THEN jsonb_build_array(a.snapshot->'draft') ELSE '[]'::jsonb END ||
        COALESCE(a.snapshot->$4::text,'[]'::jsonb)
      ) WITH ORDINALITY AS t(entry,ord)
      WHERE a.user_id=$1 AND a.module_id=$3 AND a.organization_key=COALESCE(u.organization_id::text,'')
        AND entry->>'id'=$2 ORDER BY ord LIMIT 1`,[userId,id,moduleId,key==='move-match'?'activities':'items'])).rows[0];
  }
  if(!row)return null;
  const work=row.work || {};
  const title=work.activityName||work.title||work.displayTitle||work.draft?.lesson?.title||work.state?.draft?.title||row.title;
  const coverUrl=libraryIllustration(key,id,work.draft?.sourceCaseId||work.draft?.originId||work.sourceCaseId||work.originId||work.templateId,work.game)
    || imageUrl(row.cover_url);
  // A legacy draft may have a published version from a now hidden music activity.
  // Do not publish a lesson the current studio cannot launch.
  if (key==='music') {
    const music=work._publication?.draft || work;
    const supportsMover=music.selectedStages?.length ? music.selectedStages.includes('mover')
      : music.mode==='full'||!music.stage||music.stage==='mover';
    if (!supportsMover) return {title,coverUrl,payload:null};
  }
  const payload=publishedCase(key,randomUUID(),work);
  return {title,coverUrl,payload};
}

const handle=collection('pack',async(request,client,user)=>{
  if(request.method==='GET'){
    const share=request.nextUrl.searchParams.get('share');
    if(share!==null){
      if(!uuid(share))return fail('活动包链接无效。');
      const row=(await client.query("SELECT edition FROM teacher_collections WHERE kind='pack' AND share_id=$1",[share])).rows[0];
      if (!row?.edition) return fail('活动包不存在或已撤回。',404);
      // Old shares predate cover snapshots. Never look up the author's private
      // drafts using the viewer's account or expose the original work IDs.
      for (const lesson of row.edition.lessons) {
        const payload=lesson.payload;
        const key=moduleIds.get(lesson.moduleId) || '';
        lesson.coverUrl ||= libraryIllustration(key,payload.id || lesson.title,
          payload.draft?.originId || payload.draft?.sourceCaseId || payload.sourceCaseId, payload.game) || packThumbnail(key,payload);
      }
      return json(row.edition);
    }
    const studio=request.nextUrl.searchParams.get('studio');
    let workId;
    if (studio) {
      const localId=request.nextUrl.searchParams.get('workId');
      if (!moduleIds.has(studio) || !localId || localId.length>160) return fail('活动编号无效。');
      if (user.role==='viewer' && studio==='song-writing') return fail('当前角色无法使用这个活动。',403);
      workId=await studioWorkId(client,user.id,studio,localId);
      if (!workId) return fail('尚未找到已同步的活动，请保存活动后重试。',409);
    }
    const rows=await client.query(`SELECT id,title,content AS items,share_id AS "shareId",updated_at FROM teacher_collections
      WHERE owner_id=$1 AND kind='pack' ORDER BY updated_at DESC`,[user.id]);
    return json(studio ? {packs:rows.rows,workId} : rows.rows);
  }
  const body=await request.json().catch(()=>null);
  if(!body || (body.id!=null&&!uuid(body.id)))return fail('活动包编号无效。');
  if(body.action==='withdraw'){
    const result=await client.query("UPDATE teacher_collections SET share_id=NULL,edition=NULL,updated_at=now() WHERE kind='pack' AND owner_id=$1 AND id=$2",[user.id,body.id]);
    return result.rowCount?json(true):fail('找不到活动包。',404);
  }
  const append=body.action==='append';
  const title=String(body.title||'').trim();
  if (append) {
    if(!body.id || !Array.isArray(body.items) || body.items.length!==1) return fail('请选择一个活动和目标活动包。');
  } else if(!title||title.length>120||!Array.isArray(body.items)||!body.items.length||body.items.length>100)return fail('请填写包名并选择 1 至 100 个活动。');
  const publish=body.action==='publish';
  const seen=new Set(),items=[],lessons=[];
  for(const ref of body.items){
    const moduleId=ref?.moduleId,id=String(ref?.id||'');
    if(!moduleIds.has(moduleId)||!id||id.length>160||seen.has(moduleId+':'+id))return fail('活动无效或重复。');
    if(user.role==='viewer'&&['picture-books','song-writing'].includes(moduleId))return fail('当前角色无法使用这个活动。',403);
    seen.add(moduleId+':'+id);
    const source=await readSource(client,user.id,moduleId,id);
    if(!source)return fail('有活动已删除或无法访问，请重新选择。',409);
    const name=source.title||'未命名活动';
    const key=moduleIds.get(moduleId)!;
    const thumbnail=source.coverUrl || packThumbnail(key,source.payload);
    items.push({moduleId,id,title:name,coverUrl:thumbnail});
    if(publish){
      if(!source.payload)return fail('请先完成「'+name+'」的授课版。',409);
      const payload=source.payload as any;
      const coverUrl=moduleId==='spin-speak' ? libraryIllustration(moduleId,id,null,payload.game) : thumbnail;
      lessons.push({moduleId,title:payload.title||payload.meta?.name||payload.meta?.title||name,coverUrl,payload});
    }
  }
  if(append){
    // Lock only the destination. Concurrent additions keep their order and
    // never replace a publication, its link, or another teacher's changes.
    const pack=(await client.query(`SELECT title,content FROM teacher_collections
      WHERE owner_id=$1 AND id=$2 AND kind='pack' FOR UPDATE`,[user.id,body.id])).rows[0];
    if(!pack)return fail('找不到活动包，请重新选择。',404);
    const item=items[0];
    if(pack.content.some((ref:{moduleId:string,id:string})=>ref.moduleId===item.moduleId&&String(ref.id)===item.id))
      return fail('该活动已在此活动包中。',409);
    if(pack.content.length>=100)return fail('活动包已满，最多可添加 100 个活动。',409);
    await client.query(`UPDATE teacher_collections SET content=content || $3::jsonb,updated_at=now()
      WHERE owner_id=$1 AND id=$2 AND kind='pack'`,[user.id,body.id,JSON.stringify(items)]);
    return json({id:body.id,title:pack.title});
  }
  const values=[body.id||randomUUID(),user.id,title,JSON.stringify(items),publish?randomUUID():null,publish?JSON.stringify({title,lessons}):null];
  const result=await client.query(`INSERT INTO teacher_collections(id,owner_id,kind,title,content,share_id,edition)
    VALUES($1,$2,'pack',$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET title=$3,content=$4,updated_at=now(),
    share_id=COALESCE($5,teacher_collections.share_id),edition=COALESCE($6,teacher_collections.edition)
    WHERE teacher_collections.owner_id=$2 AND teacher_collections.kind='pack'
    RETURNING id,title,content AS items,share_id AS "shareId"`,values);
  return result.rowCount?json(result.rows[0]):fail('无法更新此活动包。',403);
});
export {handle as GET,handle as POST,handle as DELETE};
