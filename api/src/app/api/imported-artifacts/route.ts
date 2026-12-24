import { randomUUID } from 'node:crypto';
import { collection, json, fail, uuid } from '@/lib/teacher-collections';

// Allow complete documents and runnable HTML fragments, including leading comments.
const htmlStart = /^<(?:!doctype\s+html|html|head|body|meta|title|link|main|article|section|header|footer|nav|div|span|p|h[1-6]|ul|ol|table|button|form|input|canvas|script|style|video|img|audio)\b[^>]*>/i;

function isHtml(value: string) {
  let start = value.search(/\S/);
  while (start !== -1 && value.startsWith('<!--', start)) {
    const end = value.indexOf('-->', start + 4);
    if (end === -1) return false;
    start = end + 3;
    while (start < value.length && /\s/.test(value[start])) start++;
  }
  return start >= 0 && htmlStart.test(value.slice(start));
}

const handle=collection('artifact',async(request,client,user)=>{
  if(request.method==='GET'){
    const id=request.nextUrl.searchParams.get('id');
    if(id!==null){
      if(!uuid(id))return fail('文件编号无效。');
      const result=await client.query("SELECT title,content FROM teacher_collections WHERE kind='artifact' AND content->>'type'='html' AND owner_id=$1 AND id=$2",[user.id,id]);
      return result.rowCount?json(result.rows[0]):fail('找不到文件。',404);
    }
    return json((await client.query(`SELECT id,title,content->>'type' AS type,updated_at FROM teacher_collections
      WHERE owner_id=$1 AND kind='artifact' AND content->>'type'='html' ORDER BY updated_at DESC`,[user.id])).rows);
  }
  if(Number(request.headers.get('content-length'))>15000000)return fail('文件太大，请选择 10 MB 以内的文件。',413);
  const {title,type,value}=await request.json().catch(()=>({}))||{};
  if (typeof title !== 'string' || !title.trim() || title.length > 120) return fail('请填写 120 字以内的作品名称。');
  if (type !== 'html' || typeof value !== 'string' || !isHtml(value)) {
    return fail('仅支持 HTML 作品，请导入完整的 HTML 代码。');
  }
  if (Buffer.byteLength(value, 'utf8') > 10 * 1024 * 1024) return fail('HTML 文件不能超过 10 MB。',413);
  const id=randomUUID();
  await client.query("INSERT INTO teacher_collections(id,owner_id,kind,title,content) VALUES($1,$2,'artifact',$3,$4)",[id,user.id,title.trim(),JSON.stringify({type,value})]);
  return json({id,title:title.trim(),type});
});
export {handle as GET,handle as POST,handle as DELETE};
