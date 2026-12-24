import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { collection, json, fail, uuid } from '@/lib/teacher-collections';
import { publishedCase } from '@/lib/workbench-cases';
import { bookTextPosition } from '@/lib/picture-book-lettering';

const moduleIds = new Map([
  ['song-writing','song'],['music-star-quest','music'],['interactive-yoga','yoga'],
  ['spin-speak','spin-speak'],['move-match','move-match'],['doodle','doodle'],['picture-books','picture-books'],
]);

// Library links use database row IDs for the three legacy studios, and
// account-scoped activity IDs for the three game workspaces.
async function readSource(client:PoolClient,userId:string, moduleId:string,id:string) {
  const key=moduleIds.get(moduleId);
  if(!key)return null;
  if(key==='picture-books'){
    const {rows}=await client.query(`SELECT title,book_data FROM picture_books WHERE user_id=$1 AND id::text=$2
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
    return {title,payload:pages.length?{pages,music:book?.backgroundMusic?.url?{url:book.backgroundMusic.url}:null}:null};
  }
  let work;
  if (key==='song'){
    work=(await client.query("SELECT work_data->'workbench' AS work FROM song_writing_works WHERE user_id=$1 AND id::text=$2",[userId,id])).rows[0]?.work;
  } else if(key==='music'||key==='yoga'){
    work=(await client.query(`SELECT parameters->$4::text AS work FROM creative_works WHERE user_id=$1 AND id::text=$2
      AND module_id=$3 AND (parameters->>'workbenchMusicCandidate') IS DISTINCT FROM 'true'`,
      [userId,id,moduleId,key==='music'?'workbench':'workbenchYoga'])).rows[0]?.work;
  } else {
    work=(await client.query(`SELECT entry AS work FROM workbench_activities a JOIN users u ON u.id=a.user_id
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN a.module_id='spin-speak' THEN jsonb_build_array(a.snapshot->'draft') ELSE '[]'::jsonb END ||
        COALESCE(a.snapshot->$4::text,'[]'::jsonb)
      ) WITH ORDINALITY AS t(entry,ord)
      WHERE a.user_id=$1 AND a.module_id=$3 AND a.organization_key=COALESCE(u.organization_id::text,'')
        AND entry->>'id'=$2 ORDER BY ord LIMIT 1`,[userId,id,moduleId,key==='move-match'?'activities':'items'])).rows[0]?.work;
  }
  if(!work)return null;
  // A legacy draft may have a published version from a now hidden music activity.
  // Do not publish a lesson the current studio cannot launch.
  if (key==='music') {
    const music=work._publication?.draft || work;
    const supportsMover=music.selectedStages?.length ? music.selectedStages.includes('mover')
      : music.mode==='full'||!music.stage||music.stage==='mover';
    if (!supportsMover) return {title:work.activityName||work.title,payload:null};
  }
  const payload=publishedCase(key,randomUUID(),work);
  return {title:work.activityName||work.title||work.displayTitle||work.draft?.lesson?.title||work.state?.draft?.title,payload};
}

const handle=collection('pack',async(request,client,user)=>{
  if(request.method==='GET'){
    const share=request.nextUrl.searchParams.get('share');
    if(share!==null){
      if(!uuid(share))return fail('活动包链接无效。');
      const row=(await client.query("SELECT edition FROM teacher_collections WHERE kind='pack' AND share_id=$1",[share])).rows[0];
      return row?.edition ? json(row.edition) : fail('活动包不存在或已撤回。',404);
    }
    const rows=await client.query(`SELECT id,title,content AS items,share_id AS "shareId",updated_at FROM teacher_collections
      WHERE owner_id=$1 AND kind='pack' ORDER BY updated_at DESC`,[user.id]);
    return json(rows.rows);
  }
  const body=await request.json().catch(()=>null);
  if(!body || (body.id!=null&&!uuid(body.id)))return fail('活动包编号无效。');
  if(body.action==='withdraw'){
    const result=await client.query("UPDATE teacher_collections SET share_id=NULL,edition=NULL,updated_at=now() WHERE kind='pack' AND owner_id=$1 AND id=$2",[user.id,body.id]);
    return result.rowCount?json(true):fail('找不到活动包。',404);
  }
  const title=String(body.title||'').trim();
  if(!title||title.length>120||!Array.isArray(body.items)||!body.items.length||body.items.length>100)return fail('请填写包名并选择 1 至 100 个活动。');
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
    items.push({moduleId,id,title:name});
    if(publish){
      if(!source.payload)return fail('请先完成「'+name+'」的授课版。',409);
      const payload=source.payload as any;
      lessons.push({moduleId,title:payload.title||payload.meta?.name||payload.meta?.title||name,payload});
    }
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
