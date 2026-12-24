import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { authenticate, type AuthUser } from './auth';
import { withAuthorWorkWrite } from './author-work-write';

export const json = (data:unknown,status=200) => NextResponse.json({data},{status,headers:{'Cache-Control':'no-store'}});
export const fail = (error:string,status=400) => NextResponse.json({error},{status});
export const uuid = (id:unknown): id is string => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);

let initialized: Promise<void> | undefined;
function initialize() {
  if (!initialized) initialized = withAuthorWorkWrite(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('teacher-collections-v1'))");
    await client.query(`CREATE TABLE IF NOT EXISTS teacher_collections (
      id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind text NOT NULL, title text NOT NULL, content jsonb NOT NULL,
      share_id uuid UNIQUE, edition jsonb, updated_at timestamptz NOT NULL DEFAULT now());
      CREATE INDEX IF NOT EXISTS teacher_collections_owner ON teacher_collections(owner_id,kind,updated_at DESC);
      CREATE TABLE IF NOT EXISTS teacher_artifact_files (
        id uuid PRIMARY KEY REFERENCES teacher_collections(id) ON DELETE CASCADE,
        html text NOT NULL)`);
  }).catch(error => { initialized=undefined; throw error; });
  return initialized;
}

export function collection(kind:'pack'|'artifact', handle:(request:NextRequest, client:PoolClient, user:AuthUser)=>Promise<NextResponse>) {
  return async (request:NextRequest) => {
    const {user} = authenticate(request);
    if (!user) return fail('请先登录。',401);
    try {
      await initialize();
      return await withAuthorWorkWrite(async client=>{
        if(request.method==='DELETE'){
          const id=request.nextUrl.searchParams.get('id');
          if(!uuid(id))return fail('记录编号无效。');
          const result=await client.query('DELETE FROM teacher_collections WHERE owner_id=$1 AND kind=$2 AND id=$3',[user.id,kind,id]);
          return result.rowCount ? json(true) : fail('找不到记录。',404);
        }
        return handle(request,client,user);
      });
    } catch(error) {
      console.error('teacher collection',kind,(error as {code?:string}).code);
      return fail('暂时无法访问个人资料库，请稍后重试。',503);
    }
  };
}
