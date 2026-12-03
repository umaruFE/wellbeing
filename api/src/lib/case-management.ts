import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient, QueryResult } from 'pg';
import { authenticate } from './auth';
import { withAuthorWorkWrite } from './author-work-write';

export const canDeleteCase = (role?: string) => role === 'super_admin' || role === 'org_admin';

export async function removePublishedCase(request: NextRequest, remove: (client: PoolClient) => Promise<QueryResult>) {
  const user = authenticate(request).user;
  if (!user) return NextResponse.json({ error: '请重新登录。' }, { status: 401 });
  const denied = () => NextResponse.json({ error: '只有管理员可以删除案例。' }, { status: 403 });
  if (!canDeleteCase(user.role)) return denied();
  return withAuthorWorkWrite(async client => {
    const { rows } = await client.query('SELECT role FROM users WHERE id=$1 FOR SHARE', [user.id]);
    if (!canDeleteCase(rows[0]?.role)) return denied();
    const result = await remove(client);
    return result.rowCount ? NextResponse.json({ success: true }) : NextResponse.json({ error: '案例已不存在。' }, { status: 404 });
  }, process.env.WELLBEING_PREVIEW_ACTIVITY_WRITES === 'true' || process.env.WELLBEING_PREVIEW_AUTHOR_WRITES === 'true');
}
