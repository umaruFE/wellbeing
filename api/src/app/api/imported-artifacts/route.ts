import { randomUUID } from 'node:crypto';
import { collection, json, fail, uuid } from '@/lib/teacher-collections';

const handle=collection('artifact',async(request,client,user)=>{
  if(request.method==='GET'){
    const id=request.nextUrl.searchParams.get('id');
    if(id!==null){
      if(!uuid(id))return fail('文件编号无效。');
      const result=await client.query("SELECT title,content FROM teacher_collections WHERE kind='artifact' AND owner_id=$1 AND id=$2",[user.id,id]);
      return result.rowCount?json(result.rows[0]):fail('找不到文件。',404);
    }
    return json((await client.query(`SELECT id,title,content->>'type' AS type,updated_at FROM teacher_collections
      WHERE owner_id=$1 AND kind='artifact' ORDER BY updated_at DESC`,[user.id])).rows);
  }
  if(Number(request.headers.get('content-length'))>15000000)return fail('文件太大，请选择 10 MB 以内的文件。',413);
  const {title,type,value}=await request.json().catch(()=>({}))||{};
  if(typeof title!=='string'||!title.trim()||title.length>120||typeof value!=='string'||!value.trim()||value.length>14000000||
    !['html','svg','json','md','txt','pdf','png','jpeg','webp','gif'].includes(type))return fail('请检查名称、文件内容和格式。');
  const id=randomUUID();
  await client.query("INSERT INTO teacher_collections(id,owner_id,kind,title,content) VALUES($1,$2,'artifact',$3,$4)",[id,user.id,title.trim(),JSON.stringify({type,value})]);
  return json({id,title:title.trim(),type});
});
export {handle as GET,handle as POST,handle as DELETE};
